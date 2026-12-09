import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ShipLayout } from '../../content/shipLayout';
import { buildBoxesGeometry } from './boxesGeometry';
import { sharedEdge } from './layoutGeometry';
import { frameStations, sideOpenings } from './frames';
import { gameConfig } from '../../config/gameConfig';
import plateUrl from './commandDeckPlate.svg';

// A moulded rubber repeat. The fine ribs end at a wider joint so the mats
// still read as separate pieces when their fine detail enters a lower mip.
function treadTexture(): THREE.DataTexture {
  const size = 128;
  const bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const border = Math.min(x, size - 1 - x);
      const rib = (y + Math.floor(Math.abs(x - 63.5) / 2)) % 12;
      let tone = rib === 0 ? 86 : rib < 4 ? 56 : 74;
      if (border < 6) tone = border === 3 ? 100 : 59;
      if (y < 2 || y === size - 1) tone = 45;
      bytes.set([tone, tone - 3, tone - 6, 255], (y * size + x) * 4);
    }
  }
  const map = new THREE.DataTexture(bytes, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 8;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** Bevels project a few centimetres from the original bulkhead; its door clearance is retained. */
export function buildCommandDeckHall(layout: ShipLayout) {
  const bridge = layout.rooms.find((room) => room.id === 'bridge');
  const hall = layout.rooms.find((room) => room.id === 'corridor');
  if (
    !bridge ||
    !hall ||
    !layout.doors.some((door) => door.rooms.includes('bridge') && door.rooms.includes('corridor'))
  )
    return;
  const edge = sharedEdge(bridge, hall);
  if (!edge || edge.axis !== 'x' || edge.at !== hall.minZ) return;
  const center = (edge.span.start + edge.span.end) / 2;
  const face = edge.at + layout.wallThickness / 2;
  const half = layout.doorWidth / 2;
  const height = layout.doorHeight;
  const frame: THREE.BufferGeometry[] = [],
    gaskets: THREE.BufferGeometry[] = [],
    enamel: THREE.BufferGeometry[] = [];
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  function part(points: number[][], depth: number, bevel: number) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 1,
    });
    geo.clearGroups();
    return geo;
  }
  function collar(
    width: number,
    top: number,
    band: number,
    depth: number,
    bevel: number,
    z: number,
  ) {
    const cut = 0.13;
    return part(
      [
        [-width, 0],
        [-width, top - cut],
        [-width + cut, top],
        [width - cut, top],
        [width, top - cut],
        [width, 0],
        [width - band, 0],
        [width - band, top - cut - 0.02],
        [width - cut - 0.02, top - band],
        [-width + cut + 0.02, top - band],
        [-width + band, top - cut - 0.02],
        [-width + band, 0],
      ],
      depth,
      bevel,
    ).translate(center, 0, z);
  }
  gaskets.push(collar(half + 0.16, height + 0.15, 0.18, 0.045, 0.009, face + 0.014));
  frame.push(collar(half + 0.12, height + 0.11, 0.112, 0.052, 0.018, face + 0.062));

  // Removable service covers facing the drone on either side of the hatch.
  const panel = (w: number, h: number) => [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2 - 0.06],
    [w / 2 - 0.06, h / 2],
    [-w / 2 + 0.06, h / 2],
    [-w / 2, h / 2 - 0.06],
  ];
  const coversX = (half + 0.16 + (edge.span.end - edge.span.start - layout.wallThickness) / 2) / 2;
  const coverWidth = Math.max(0.08, (coversX - half - 0.16) * 2 - 0.04);
  const lamps: THREE.BufferGeometry[] = [];
  const lampPositions = [];
  for (const side of [-1, 1]) {
    const x = center + side * coversX;
    gaskets.push(part(panel(coverWidth, 1.22), 0.018, 0.006).translate(x, 1.41, face + 0.005));
    enamel.push(
      part(panel(coverWidth - 0.025, 1.19), 0.028, 0.009).translate(x, 1.41, face + 0.026),
    );
    for (const dy of [-0.48, 0.48]) {
      const stud = new THREE.CylinderGeometry(0.023, 0.023, 0.013, 8).toNonIndexed();
      frame.push(stud.rotateX(Math.PI / 2).translate(x, 1.41 + dy, face + 0.063));
    }
    for (let row = 0; row < 4; row++) {
      gaskets.push(
        new THREE.BoxGeometry(coverWidth * 0.64, 0.018, 0.012)
          .toNonIndexed()
          .translate(x, 1.17 + row * 0.042, face + 0.06),
      );
    }
    // A narrow diffuser with a protective lip, mounted on the removable cover.
    gaskets.push(part(panel(0.116, 0.37), 0.035, 0.008).translate(x, 1.65, face + 0.058));
    lamps.push(
      new THREE.BoxGeometry(0.067, 0.278, 0.018).toNonIndexed().translate(x, 1.65, face + 0.1),
    );
    for (const y of [1.55, 1.65, 1.75]) {
      frame.push(
        new THREE.BoxGeometry(0.108, 0.012, 0.025).toNonIndexed().translate(x, y, face + 0.114),
      );
    }
    lampPositions.push({ x, y: 1.65, z: face + 0.29 });
  }
  const stations = frameStations(
    { start: hall.minZ, end: hall.maxZ },
    gameConfig.interior.frameSpacing,
  );
  for (const side of ['west', 'east'] as const) {
    const openings = sideOpenings(layout, hall, side);
    const inward = side === 'west' ? 1 : -1;
    const wall =
      side === 'west' ? hall.minX + layout.wallThickness / 2 : hall.maxX - layout.wallThickness / 2;
    for (let i = 1; i < stations.length; i++) {
      const start = stations[i - 1]! + 0.21,
        end = stations[i]! - 0.21;
      if (
        end - start < 0.5 ||
        openings.some((gap) => start < gap.end + 0.08 && end > gap.start - 0.08)
      )
        continue;
      const y = 1.05,
        x = wall + inward * 0.095;
      // The return bends and collars share the door's brushed-metal draw call.
      const path = new THREE.CurvePath<THREE.Vector3>();
      const p = (z: number, offset: number) => new THREE.Vector3(wall + inward * offset, y, z);
      path.add(
        new THREE.QuadraticBezierCurve3(p(start, 0.018), p(start, 0.095), p(start + 0.09, 0.095)),
      );
      path.add(new THREE.LineCurve3(p(start + 0.09, 0.095), p(end - 0.09, 0.095)));
      path.add(new THREE.QuadraticBezierCurve3(p(end - 0.09, 0.095), p(end, 0.095), p(end, 0.018)));
      frame.push(new THREE.TubeGeometry(path, 24, 0.019, 8, false).toNonIndexed());
      for (const z of [start, end]) {
        gaskets.push(
          new THREE.BoxGeometry(0.038, 0.091, 0.106)
            .toNonIndexed()
            .translate(wall + inward * 0.019, y, z),
        );
      }
      const grip = new THREE.CylinderGeometry(0.024, 0.024, end - start - 0.26, 12).toNonIndexed();
      gaskets.push(grip.rotateX(Math.PI / 2).translate(x, y, (end + start) / 2));
    }
  }
  function batch(
    name: string,
    parts: THREE.BufferGeometry[],
    color: number,
    roughness: number,
    metalness: number,
  ) {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color, roughness, metalness }),
    );
    mesh.name = 'hallway:' + name;
    meshes.push(mesh);
  }
  batch('machined-collar', frame, 0x8b8980, 0.36, 0.62);
  batch('recessed-seals', gaskets, 0x302e2b, 0.92, 0.01);
  batch('enamel-covers', enamel, 0xb5aa92, 0.47, 0.13);
  const lenses = new THREE.Mesh(
    mergeGeometries(lamps),
    new THREE.MeshStandardMaterial({
      color: 0xbc8c4a,
      emissive: 0xffc174,
      emissiveIntensity: 0.74,
      roughness: 0.52,
    }),
  );
  lenses.name = 'hallway:marker-lamps';
  for (const lamp of lamps) lamp.dispose();
  meshes.push(lenses);

  const label = new THREE.TextureLoader().load(plateUrl);
  label.colorSpace = THREE.SRGBColorSpace;
  label.anisotropy = 8;
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.65, 0.284, 8, 2),
    new THREE.MeshStandardMaterial({ map: label, roughness: 0.68 }),
  );
  sign.position.set(center, height + 0.36, face + 0.014);
  sign.name = 'hallway:command-deck-plate';
  meshes.push(sign);

  const tread = treadTexture();
  const width = Math.min(1.12, layout.doorWidth * 0.75);
  const start = hall.minZ + layout.wallThickness / 2 + 0.04;
  const end = hall.maxZ - layout.wallThickness / 2 - 0.04;
  const mat = buildBoxesGeometry(
    [
      {
        center: { x: center, y: 0.005, z: (end + start) / 2 },
        size: { x: width, y: 0.006, z: end - start },
      },
    ],
    width,
    { faces: 'top', maxCell: 0.28 },
  );
  const uv = mat.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) - center / width + 0.5);
  const runner = new THREE.Mesh(
    mat,
    new THREE.MeshStandardMaterial({ map: tread, roughness: 0.95, metalness: 0.015 }),
  );
  runner.name = 'hallway:rubber-tread';
  meshes.push(runner);
  return { meshes, textures: [tread, label], lenses, lampPositions };
}
