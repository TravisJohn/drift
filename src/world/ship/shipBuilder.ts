/**
 * shipBuilder - turns the ship layout data into renderable meshes and
 * physics colliders (D4: content is data, not code).
 *
 * Meshes and colliders are generated from the same box list, so visuals and
 * collision cannot drift apart. Structure is merged into one panel-textured
 * mesh per surface kind, then dressed with trim (see trim.ts) and structural
 * frames (see frames.ts). Walls are built once per shared edge (with a
 * door opening when one is declared) and per exterior span (with window
 * openings); windows are real holes in the hull - the space scene (M4) will
 * show through them.
 */
import * as THREE from 'three';
import type { PropKind, RoomSpec, ShipLayout } from '../../content/shipLayout';
import { type BoxCollider, boxFromCenterSize } from '../../physics/colliders';
import { type Vec3, vec3 } from '../../physics/vec3';
import { disposeObject3D } from '../../rendering/dispose';
import { limitGlowNearCamera } from '../../rendering/nearGlow';
import {
  type Interval,
  type WallOpening,
  exteriorSpans,
  segmentWall,
  sideGeometry,
  sharedEdge,
} from './layoutGeometry';
import { validateLayout } from './validateLayout';
import { buildPropVisual, type GlowPulse } from './propVisuals';
import { gameConfig } from '../../config/gameConfig';
import type { ArtSurface } from '../../content/artManifest';
import type { SurfaceArt } from '../../art/surfaceArt';
import {
  PANEL_FINISH,
  type PanelTextures,
  createPanelTextures,
} from '../../rendering/panelTextures';
import { buildBoxesGeometry, disjointDeckBoxes } from './boxesGeometry';
import {
  type BakeLight,
  bakeVertexLight,
  setBakedLight,
  useBakedLight,
  worldVertices,
} from './bakedLighting';
import { type TrimBox, type TrimRole, buildTrimBoxes } from './trim';
import { type FrameGlow, buildFrames } from './frames';
import { WARM_RETRO, type BridgeThemeId, type InteriorTheme } from '../../config/interiorThemes';
import { buildLearningStation } from './learningStation';
import { buildCommandDeckHall } from './commandDeckHall';
import type { AtmosphereSettings } from '../../state/shipAtmosphere';
import { atmosphereUniforms, updateAtmosphereUniforms, roomBrightness } from './atmosphereLighting';

/** One axis-aligned box with a material role. */
export interface ShipBox {
  readonly center: Vec3;
  readonly size: Vec3;
  readonly role: 'floor' | 'ceiling' | 'wall' | PropKind;
}

type SurfaceKind = 'floor' | 'ceiling' | 'wall';

/**
 * How each structural surface is finished. `color` tints the panel texture
 * (which is grey); `tileSize` is the world metres one texture repeat spans.
 */
const SURFACES: Record<
  SurfaceKind,
  { readonly color: number; readonly tileSize: number; readonly faces: 'all' | 'top' | 'bottom' }
> = {
  floor: { color: 0x596372, tileSize: 2, faces: 'top' },
  ceiling: { color: 0x4a5462, tileSize: 2.4, faces: 'bottom' },
  // Wall tile = ceiling height: the bulkhead runs floor to ceiling once.
  // White, because the wall texture is already painted.
  wall: { color: 0xffffff, tileSize: 3.2, faces: 'all' },
};

/** Per-room ceiling light colors - first mood pass, refined in M6. */
const ROOM_LIGHT: Record<string, number> = {
  bridge: 0x9fc0e8,
  corridor: 0xcfd8e3,
  lab: 0xd8e6d8,
  cargo: 0xe8d8b8,
  cryo: 0x7fd4e8,
  engineering: 0xffb070,
};

/** The colour of a room's ceiling light (the exterior's windows glow with it). */
export function roomLightColor(roomId: string): number {
  return ROOM_LIGHT[roomId] ?? 0xcfd8e3;
}

/**
 * Each room's own colour of light: its guide lights, the strips in its
 * ribs and the glow they throw on the walls. Stronger than the ceiling
 * light's tint on purpose - this is what tells the rooms apart.
 */
const ROOM_ACCENT: Record<string, number> = {
  bridge: 0x4f9dff,
  corridor: 0x5cc8e0,
  lab: 0x58e0b0,
  cargo: 0xffc04d,
  cryo: 0x86ecff,
  engineering: 0xff8a3d,
};
const DEFAULT_ACCENT = 0x5cc4dc;
/** Current rollout: the bridge, hallway and first learning room. */
const THEMED_ROOMS = new Set(['bridge', 'corridor', 'lab']);

const ROOM_LIGHT_INTENSITY = 11;
const AMBIENT_INTENSITY = 0.3;
/** Emissive level of the ceiling strips: above 1 so they bloom. */
const STRIP_GLOW = 1.8;

/** A light fixture: glows from across a room, but not when right beside the camera. */
function fixtureMaterial(emissive: number, emissiveIntensity: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: 0x0c1116, emissive, emissiveIntensity });
  limitGlowNearCamera(material);
  return material;
}

function createTrimMaterial(
  role: TrimRole,
  roomId: string | undefined,
  theme?: InteriorTheme,
): THREE.Material {
  const accent = theme?.accent ?? ROOM_ACCENT[roomId ?? ''] ?? DEFAULT_ACCENT;
  switch (role) {
    case 'baseboard':
    case 'cove':
    case 'frame':
    case 'rib':
      return new THREE.MeshStandardMaterial({
        color: theme?.trim ?? 0x20252d,
        roughness: theme ? 0.82 : 0.45,
        metalness: theme ? 0.12 : 0.75,
      });
    case 'guideLight':
      // A faint line at ankle height: guides the eye down long rooms.
      return fixtureMaterial(accent, gameConfig.interior.guideLightLevel);
    case 'accent':
      return fixtureMaterial(accent, gameConfig.interior.ribLightLevel);
    case 'doorLight':
      return fixtureMaterial(theme?.light ?? 0x8fe6ff, 1.5);
    case 'glass':
      // Barely there: a cool tint and a reflection, so a window reads as
      // glazed instead of as a hole in the wall.
      return new THREE.MeshPhysicalMaterial({
        color: 0xa8d4ee,
        transparent: true,
        opacity: 0.1,
        roughness: 0.04,
        metalness: 0,
        envMapIntensity: 2.5,
        depthWrite: false,
      });
  }
}

/** Pure part: compute every box of the ship from the layout. */
export function buildShipBoxes(layout: ShipLayout): ShipBox[] {
  const boxes: ShipBox[] = [];
  const t = layout.wallThickness;
  const H = layout.ceilingHeight;

  // --- Floors and ceilings, per room ---
  for (const room of layout.rooms) {
    const w = room.maxX - room.minX;
    const d = room.maxZ - room.minZ;
    const cx = (room.minX + room.maxX) / 2;
    const cz = (room.minZ + room.maxZ) / 2;
    boxes.push({ center: vec3(cx, -t / 2, cz), size: vec3(w + t, t, d + t), role: 'floor' });
    boxes.push({ center: vec3(cx, H + t / 2, cz), size: vec3(w + t, t, d + t), role: 'ceiling' });
  }

  // --- Interior walls: one per shared edge, with a door when declared ---
  const doorKey = (a: string, b: string): string => [a, b].sort().join('|');
  const doors = new Set(layout.doors.map((d) => doorKey(d.rooms[0], d.rooms[1])));

  const emitWall = (axis: 'x' | 'z', at: number, span: Interval, openings: WallOpening[]): void => {
    for (const piece of segmentWall(span, H, openings)) {
      const mid = (piece.start + piece.end) / 2;
      const len = piece.end - piece.start;
      const height = piece.top - piece.bottom;
      const y = piece.bottom + height / 2;
      boxes.push(
        axis === 'x'
          ? { center: vec3(mid, y, at), size: vec3(len, height, t), role: 'wall' }
          : { center: vec3(at, y, mid), size: vec3(t, height, len), role: 'wall' },
      );
    }
  };

  for (let i = 0; i < layout.rooms.length; i++) {
    for (let j = i + 1; j < layout.rooms.length; j++) {
      const a = layout.rooms[i] as RoomSpec;
      const b = layout.rooms[j] as RoomSpec;
      const edge = sharedEdge(a, b);
      if (!edge) continue;
      const openings: WallOpening[] = [];
      if (doors.has(doorKey(a.id, b.id))) {
        openings.push({
          center: (edge.span.start + edge.span.end) / 2,
          width: layout.doorWidth,
          bottom: 0,
          top: layout.doorHeight,
        });
      }
      emitWall(edge.axis, edge.at, edge.span, openings);
    }
  }

  // --- Hull walls: exterior spans per room side, with windows ---
  const sides = ['north', 'south', 'east', 'west'] as const;
  for (const room of layout.rooms) {
    for (const side of sides) {
      const spans = exteriorSpans(room, side, layout.rooms);
      if (spans.length === 0) continue;
      const axis = side === 'north' || side === 'south' ? 'x' : 'z';
      const at =
        side === 'north'
          ? room.minZ
          : side === 'south'
            ? room.maxZ
            : side === 'west'
              ? room.minX
              : room.maxX;
      const windows = layout.windows.filter((w) => w.roomId === room.id && w.side === side);
      for (const span of spans) {
        const openings: WallOpening[] = windows
          .filter((w) => w.center > span.start && w.center < span.end)
          .map((w) => ({
            center: w.center,
            width: w.width,
            bottom: layout.windowBottom,
            top: layout.windowTop,
          }));
        emitWall(axis, at, span, openings);
      }
    }
  }

  // --- Props ---
  for (const prop of layout.props) {
    boxes.push({ center: prop.center, size: prop.size, role: prop.kind });
  }

  return boxes;
}

export interface ShipWorld {
  readonly group: THREE.Group;
  readonly colliders: readonly BoxCollider[];
  readonly sealedColliders: readonly BoxCollider[];
  readonly spawn: Vec3;
  /**
   * Brightness multiplier of the wavering lights (engineering's tired
   * fixture): 1 is nominal. Shared with every baked-light material.
   */
  readonly lightWaver: { readonly value: number };
  /**
   * Replace a surface's generated look with author-supplied art. The
   * baked lighting is untouched, so the art is lit exactly as the
   * generated panels were.
   */
  applySurfaceArt(surface: ArtSurface, art: SurfaceArt): void;
  /** Animate breathing glows and light flicker. `elapsed` is seconds. */
  update(
    elapsed: number,
    roomLevel?: number,
    reducedMotion?: boolean,
    atmosphere?: AtmosphereSettings,
  ): void;
  dispose(): void;
}

/** Linear RGB of a colour at a given intensity, as the bake wants it. */
function lightColor(hex: number, intensity: number): readonly [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r * intensity, c.g * intensity, c.b * intensity];
}

/** The room lights as data: one per room, three along a long corridor. */
export function buildRoomLights(layout: ShipLayout, theme?: InteriorTheme): BakeLight[] {
  const lights: BakeLight[] = [];
  const y = layout.ceilingHeight - 0.5;
  for (const room of layout.rooms) {
    const cx = (room.minX + room.maxX) / 2;
    const cz = (room.minZ + room.maxZ) / 2;
    const w = room.maxX - room.minX;
    const d = room.maxZ - room.minZ;
    const base = {
      color: lightColor(
        THEMED_ROOMS.has(room.id) && theme ? theme.light : (ROOM_LIGHT[room.id] ?? 0xcfd8e3),
        ROOM_LIGHT_INTENSITY * (theme && room.id === 'corridor' ? 0.73 : 1),
      ),
      distance: Math.max(w, d) * 1.5,
      decay: 1.5,
      softRadius: 1.4,
      // Engineering's fixture is old and tired: it wavers, slightly (M6).
      wavers: room.id === 'engineering',
    };
    lights.push({ ...base, position: vec3(cx, y, cz) });
    // The long corridor needs more than one light to avoid a dark middle.
    if (d > 12) {
      lights.push({ ...base, position: vec3(cx, y, room.minZ + d * 0.2) });
      lights.push({ ...base, position: vec3(cx, y, room.maxZ - d * 0.2) });
    } else if (w > 12) {
      lights.push({ ...base, position: vec3(room.minX + w * 0.2, y, cz) });
      lights.push({ ...base, position: vec3(room.maxX - w * 0.2, y, cz) });
    }
  }
  return lights;
}

/**
 * The glow each rib's light strip throws on the wall and floor around it:
 * small, short-range lights in the room's colour, baked like the rest.
 */
export function buildAccentLights(glows: readonly FrameGlow[], theme?: InteriorTheme): BakeLight[] {
  const cfg = gameConfig.interior;
  return glows.map((glow) => ({
    position: glow.position,
    color: lightColor(
      THEMED_ROOMS.has(glow.roomId) && theme
        ? theme.accent
        : (ROOM_ACCENT[glow.roomId] ?? DEFAULT_ACCENT),
      cfg.ribGlowIntensity,
    ),
    distance: cfg.ribGlowReach,
    decay: 2,
    softRadius: 0.6,
    wavers: false,
  }));
}

/** Build the renderable ship. Throws on invalid layout content (fail loud). */
export function buildShip(layout: ShipLayout, bridgeTheme: BridgeThemeId = 'classic'): ShipWorld {
  const problems = validateLayout(layout);
  if (problems.length > 0) {
    throw new Error(`Ship layout is invalid:\n- ${problems.join('\n- ')}`);
  }

  const cfg = gameConfig.rendering;
  const theme = bridgeTheme === 'warm-retro' ? WARM_RETRO : undefined;
  const bridge = layout.rooms.find((room) => room.id === 'bridge');
  const themedRooms = layout.rooms.filter((room) => THEMED_ROOMS.has(room.id));
  const inThemedRoom = (point: Vec3, margin = 0): boolean =>
    themedRooms.some(
      (room) =>
        point.x > room.minX - margin &&
        point.x < room.maxX + margin &&
        point.z > room.minZ - margin &&
        point.z < room.maxZ + margin,
    );
  // Test which room a face sees, not which room its wall box belongs to.
  // Side rooms keep their own wall finish on the reverse of shared bulkheads.
  const themedFace = (center: Vec3, normal: Vec3): boolean =>
    inThemedRoom({
      x: center.x + normal.x * 0.2,
      y: center.y,
      z: center.z + normal.z * 0.2,
    });
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const textures: PanelTextures[] = [];
  const propTextures: THREE.Texture[] = [];
  const instrumentUpdates: ((
    elapsed: number,
    roomLevel: number,
    reducedMotion: boolean,
    consoleGlow?: number,
  ) => void)[] = [];
  const pulses: GlowPulse[] = [];
  const cabinFixtures = new Map<THREE.MeshStandardMaterial, number>();
  const fixtureRooms = new Map<THREE.MeshStandardMaterial, string>();
  const guideFixtures = new Set<THREE.MeshStandardMaterial>();
  const atmosphereLights = atmosphereUniforms(layout.rooms);
  const cabinLevel = { value: 1 };
  const lightWaver = { value: 1 };
  const frames = buildFrames(layout, gameConfig.interior.frameSpacing);
  const roomLights = [...buildRoomLights(layout, theme), ...buildAccentLights(frames.glows, theme)];
  const practicals =
    theme && bridge
      ? [-1, 1].map((side) =>
          vec3(
            (bridge.minX + bridge.maxX) / 2 + side * (bridge.maxX - bridge.minX) * 0.37,
            layout.ceilingHeight * 0.57,
            bridge.minZ + layout.wallThickness / 2 + 0.13,
          ),
        )
      : [];
  for (const position of practicals)
    roomLights.push({
      position,
      color: lightColor(theme!.light, 3),
      distance: 3.6,
      decay: 2,
      softRadius: 0.35,
      wavers: false,
    });

  /** Light a mesh from the room lights, shadowed by the ship's own boxes. */
  const patched = new Set<THREE.Material>();
  const bakedGeometries = new Set<THREE.BufferGeometry>();
  const bake = (mesh: THREE.Mesh, ownCollider = -1): void => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (!material.isMeshStandardMaterial) return;
    // Each placement needs its own light values, so no shared geometry.
    if (bakedGeometries.has(mesh.geometry)) mesh.geometry = mesh.geometry.clone();
    bakedGeometries.add(mesh.geometry);
    const { positions, normals } = worldVertices(mesh);
    setBakedLight(
      mesh.geometry,
      bakeVertexLight(positions, normals, roomLights, colliders, ownCollider),
    );
    if (!patched.has(material)) {
      useBakedLight(material, lightWaver, cabinLevel, atmosphereLights);
      patched.add(material);
    }
  };

  // Colliders come from the full box list (the source of truth). Structure
  // boxes are merged into one textured mesh per surface kind; props get
  // detailed visuals (M6) that stay inside the same collider footprint.
  const structure: Record<SurfaceKind, ShipBox[]> = { floor: [], ceiling: [], wall: [] };
  const propColliderIndex: number[] = [];
  for (const box of buildShipBoxes(layout)) {
    if (box.role === 'floor' || box.role === 'ceiling' || box.role === 'wall') {
      structure[box.role].push(box);
    } else {
      propColliderIndex.push(colliders.length); // props follow in layout order
    }
    colliders.push(boxFromCenterSize(box.center, box.size));
  }

  const lit: THREE.Mesh[] = [];
  const surfaceMaterials = new Map<ArtSurface, THREE.MeshStandardMaterial>();
  (Object.keys(structure) as SurfaceKind[]).forEach((kind, index) => {
    const surface = SURFACES[kind];
    const panels = createPanelTextures(
      kind,
      kind === 'wall' ? cfg.wallTextureSize : cfg.panelTextureSize,
      101 + index,
      // The wall's belt lines follow the window sill and head.
      {
        sill: layout.windowBottom / SURFACES.wall.tileSize,
        head: layout.windowTop / SURFACES.wall.tileSize,
      },
    );
    textures.push(panels);
    const surfaceBoxes = kind === 'wall' ? structure[kind] : disjointDeckBoxes(structure[kind]);
    for (const themed of theme && themedRooms.length ? [false, true] : [false]) {
      let maps = panels;
      if (themed && kind === 'wall') {
        maps = createPanelTextures(
          kind,
          cfg.wallTextureSize,
          101 + index,
          {
            sill: layout.windowBottom / SURFACES.wall.tileSize,
            head: layout.windowTop / SURFACES.wall.tileSize,
          },
          theme!.wallPaint,
        );
        textures.push(maps);
      }
      const geometry = buildBoxesGeometry(surfaceBoxes, surface.tileSize, {
        maxCell: cfg.lightCellSize,
        faces: surface.faces,
        ...(theme && themedRooms.length
          ? { includeFace: (center: Vec3, normal: Vec3) => themedFace(center, normal) === themed }
          : {}),
      });
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
          color: themed
            ? kind === 'floor'
              ? theme!.floor
              : kind === 'ceiling'
                ? theme!.ceiling
                : 0xffffff
            : surface.color,
          map: maps.map,
          normalMap: maps.normalMap,
          roughness: themed ? theme!.wallRoughness : PANEL_FINISH[kind].roughness,
          metalness: themed ? theme!.wallMetalness : PANEL_FINISH[kind].metalness,
        }),
      );
      mesh.name = `surface:${kind}:${themed ? 'warm-retro' : 'classic'}`;
      group.add(mesh);
      lit.push(mesh);
      if (!themed) surfaceMaterials.set(kind, mesh.material);
    }
  });

  // Extend each seal outward so a collision with nearby equipment cannot
  // push the sphere through thin glass and out of the cabin in one step.
  const sealedColliders = [...colliders];
  for (const window of layout.windows) {
    const room = layout.rooms.find((room) => room.id === window.roomId)!;
    const { axis, at } = sideGeometry(room, window.side);
    const sign = window.side === 'west' || window.side === 'north' ? -1 : 1;
    const depth = layout.wallThickness + 2 * gameConfig.drone.radius;
    const middle = at + sign * gameConfig.drone.radius;
    const y = (layout.windowBottom + layout.windowTop) / 2;
    const height = layout.windowTop - layout.windowBottom;
    sealedColliders.push(
      axis === 'x'
        ? boxFromCenterSize(vec3(window.center, y, middle), vec3(window.width, height, depth))
        : boxFromCenterSize(vec3(middle, y, window.center), vec3(depth, height, window.width)),
    );
  }

  // --- Trim and frames: baseboards, coves, door and window frames, ribs,
  // beams, lights, glass. One mesh per look; coloured lights are per room.
  const BAKED_TRIM: readonly TrimRole[] = ['baseboard', 'cove', 'frame', 'rib'];
  const PER_ROOM_TRIM: readonly TrimRole[] = ['guideLight', 'accent'];
  interface TrimGroup {
    readonly role: TrimRole;
    readonly roomId: string | undefined;
    readonly boxes: TrimBox[];
    readonly themed: boolean;
  }
  const trimGroups = new Map<string, TrimGroup>();
  for (const box of [...buildTrimBoxes(layout, structure.wall), ...frames.boxes]) {
    const themed =
      !!theme && (box.roomId ? THEMED_ROOMS.has(box.roomId) : inThemedRoom(box.center, 0.01));
    const roomId = PER_ROOM_TRIM.includes(box.role) ? box.roomId : undefined;
    const key = `${box.role}|${roomId ?? ''}|${themed}`;
    const entry: TrimGroup = trimGroups.get(key) ?? { role: box.role, roomId, boxes: [], themed };
    entry.boxes.push(box);
    trimGroups.set(key, entry);
  }
  for (const { role, roomId, boxes, themed } of trimGroups.values()) {
    const material = createTrimMaterial(role, roomId, themed ? theme : undefined);
    const mesh = new THREE.Mesh(
      buildBoxesGeometry(boxes, 1, { maxCell: cfg.lightCellSize * 2 }),
      material,
    );
    mesh.name = roomId ? `trim:${role}:${roomId}` : `trim:${role}${themed ? ':warm-retro' : ''}`;
    group.add(mesh);
    if (BAKED_TRIM.includes(role)) lit.push(mesh);
    if (
      (role === 'accent' || role === 'guideLight' || role === 'doorLight') &&
      material instanceof THREE.MeshStandardMaterial
    ) {
      cabinFixtures.set(material, material.emissiveIntensity);
      if (roomId) fixtureRooms.set(material, roomId);
      if (role === 'guideLight') guideFixtures.add(material);
    }
    if (role === 'accent' && roomId === 'cryo') {
      // The cryo bay's rib lights breathe with the pods.
      pulses.push({
        material: material as THREE.MeshStandardMaterial,
        base: gameConfig.interior.ribLightLevel,
        amplitude: 0.3,
        frequency: 0.16,
        phase: 0.8,
      });
    }
  }
  if (theme && practicals.length) {
    const housings = new THREE.Mesh(
      buildBoxesGeometry(
        practicals.map((position) => ({
          center: { ...position, z: position.z - 0.06 },
          size: vec3(0.25, 0.43, 0.13),
        })),
        1,
      ),
      new THREE.MeshStandardMaterial({ color: theme.trim, roughness: 0.8, metalness: 0.15 }),
    );
    housings.name = 'bridge:practical-housings';
    group.add(housings);
    lit.push(housings);
    const lenses = fixtureMaterial(theme.light, 1.3);
    const lensMesh = new THREE.Mesh(
      buildBoxesGeometry(
        practicals.map((position) => ({
          center: position,
          size: vec3(0.15, 0.3, 0.035),
        })),
        1,
      ),
      lenses,
    );
    lensMesh.name = 'bridge:practical-lenses';
    cabinFixtures.set(lenses, 1.3);
    fixtureRooms.set(lenses, 'bridge');
    group.add(lensMesh);
  }
  const hallFinish = theme && buildCommandDeckHall(layout);
  if (hallFinish) {
    for (const position of hallFinish.lampPositions) {
      roomLights.push({
        position,
        color: lightColor(0xffc174, 1.35),
        distance: 1.6,
        decay: 2,
        softRadius: 0.32,
        wavers: false,
      });
    }
    cabinFixtures.set(hallFinish.lenses.material, hallFinish.lenses.material.emissiveIntensity);
    fixtureRooms.set(hallFinish.lenses.material, 'corridor');
    group.add(...hallFinish.meshes);
    lit.push(...hallFinish.meshes);
    propTextures.push(...hallFinish.textures);
  }
  for (const mesh of lit) bake(mesh);

  layout.props.forEach((prop, index) => {
    const visual = buildPropVisual(
      prop.kind,
      prop.size,
      index * 1.7,
      prop.instrument,
      THEMED_ROOMS.has(prop.roomId) ? theme : undefined,
    );
    propTextures.push(...(visual.textures ?? []));
    if (visual.update) instrumentUpdates.push(visual.update);
    visual.group.name = `prop:${prop.roomId}:${prop.id ?? index}`;
    visual.group.position.set(prop.center.x, prop.center.y, prop.center.z);
    group.add(visual.group);
    visual.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      // A prop sits inside its own collider; that box must not shadow it.
      if (mesh.isMesh) bake(mesh, propColliderIndex[index] ?? -1);
    });
    pulses.push(...visual.pulses);
  });

  const learningTerminal = layout.props.find((prop) => prop.id === 'terminal-lab');
  if (learningTerminal) {
    const station = buildLearningStation();
    station.group.position.set(
      learningTerminal.center.x,
      learningTerminal.center.y,
      learningTerminal.center.z,
    );
    group.add(station.group);
    cabinFixtures.set(station.glow, 0.8);
    fixtureRooms.set(station.glow, 'lab');
  }

  // A dim base so nothing is ever pure black; all other room light is baked.
  group.add(new THREE.AmbientLight(0x1c2432, AMBIENT_INTENSITY));

  // --- Ceiling light strips: the visible source of each room's glow ---
  for (const room of layout.rooms) {
    const cx = (room.minX + room.maxX) / 2;
    const cz = (room.minZ + room.maxZ) / 2;
    const w = room.maxX - room.minX;
    const d = room.maxZ - room.minZ;
    const along = d >= w ? 'z' : 'x';
    const stripLength = (along === 'z' ? d : w) * 0.55;
    const stripMaterial = new THREE.MeshStandardMaterial({
      color: 0x10151c,
      emissive:
        THEMED_ROOMS.has(room.id) && theme ? theme.light : (ROOM_LIGHT[room.id] ?? 0xcfd8e3),
      emissiveIntensity: STRIP_GLOW,
      roughness: 0.4,
    });
    limitGlowNearCamera(stripMaterial);
    const strip = new THREE.Mesh(
      along === 'z'
        ? new THREE.BoxGeometry(0.22, 0.05, stripLength)
        : new THREE.BoxGeometry(stripLength, 0.05, 0.22),
      stripMaterial,
    );
    strip.position.set(cx, layout.ceilingHeight - 0.03, cz);
    strip.name = `fixture:${room.id}`;
    cabinFixtures.set(stripMaterial, STRIP_GLOW);
    fixtureRooms.set(stripMaterial, room.id);
    group.add(strip);
    if (room.id === 'cryo') {
      // The cryo bay's strip breathes with the pods.
      pulses.push({
        material: stripMaterial,
        base: STRIP_GLOW,
        amplitude: 0.4,
        frequency: 0.16,
        phase: 0.8,
      });
    }
  }

  const fixtureColors = new Map(
    [...cabinFixtures.keys()].map((material) => [material, material.emissive.clone()]),
  );
  return {
    group,
    colliders,
    sealedColliders,
    spawn: layout.spawn,
    lightWaver,
    applySurfaceArt(surface, art) {
      const material = surfaceMaterials.get(surface);
      if (!material) throw new Error(`Ship has no "${surface}" surface to dress`);
      // Geometry UVs are in units of the generated texture's tile; scale
      // the supplied picture to the tile size configured for art.
      const repeat = SURFACES[surface].tileSize / gameConfig.art.tileSize[surface];
      for (const texture of [art.map, art.normalMap, art.emissiveMap]) {
        texture?.repeat.set(repeat, repeat);
      }
      material.map = art.map;
      material.normalMap = art.normalMap;
      // The picture carries its own colours: stop tinting it.
      material.color.set(0xffffff);
      if (art.emissiveMap) {
        material.emissiveMap = art.emissiveMap;
        material.emissive.set(0xffffff);
        material.emissiveIntensity = gameConfig.art.emissiveLevel;
      }
      material.needsUpdate = true;
    },
    update(elapsed: number, roomLevel = 1, reducedMotion = false, atmosphere?: AtmosphereSettings) {
      updateAtmosphereUniforms(atmosphereLights, atmosphere);
      for (const update of instrumentUpdates)
        update(elapsed, roomLevel, reducedMotion, atmosphere?.consoleGlow ?? 1);
      cabinLevel.value = roomLevel;
      for (const [material, base] of cabinFixtures) {
        const brightness = roomBrightness(atmosphere, fixtureRooms.get(material));
        const zone = ['bridge', 'corridor', 'lab'].indexOf(fixtureRooms.get(material) ?? '') + 1;
        const tint = atmosphereLights.tint.value[zone]!;
        material.emissive.copy(fixtureColors.get(material)!);
        material.emissive.r *= tint.x / brightness;
        material.emissive.g *= tint.y / brightness;
        material.emissive.b *= tint.z / brightness;
        material.emissiveIntensity =
          base *
          (guideFixtures.has(material)
            ? atmosphere?.guides === false
              ? 0
              : Math.max(0.35, brightness)
            : brightness * roomLevel);
      }
      for (const p of pulses) {
        const glow =
          p.base +
          (atmosphere?.steady || reducedMotion
            ? 0
            : p.amplitude * Math.sin(2 * Math.PI * p.frequency * elapsed + p.phase));
        // Cryo fixtures breathe with the room. Equipment retains its standby glow.
        p.material.emissiveIntensity =
          glow *
          (cabinFixtures.has(p.material)
            ? roomLevel * roomBrightness(atmosphere, fixtureRooms.get(p.material))
            : (0.55 + 0.45 * roomLevel) * (atmosphere?.consoleGlow ?? 1));
      }
      // Two incommensurate sines read as organic waver, stay deterministic.
      lightWaver.value =
        atmosphere?.steady || reducedMotion
          ? 1
          : 1 + 0.05 * Math.sin(elapsed * 9.7) + 0.04 * Math.sin(elapsed * 23.3 + 1.3);
    },
    dispose() {
      disposeObject3D(group);
      for (const t of textures) t.dispose();
      for (const t of propTextures) t.dispose();
    },
  };
}
