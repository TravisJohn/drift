import * as THREE from 'three';
import { disposeObject3D } from '../../rendering/dispose';
/** A modest blue marker above the real holo-table, visible only during orientation. */
export class FirstWatchBeacon {
  readonly group = new THREE.Group();
  private readonly glow = new THREE.MeshBasicMaterial({
    color: 0x9bdfff,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  constructor(private readonly at: { readonly x: number; readonly y: number; readonly z: number }) {
    this.group.position.set(at.x, at.y + 1.4, at.z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.012, 4, 40), this.glow);
    ring.rotation.x = Math.PI / 2;
    const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 4), this.glow);
    pointer.rotation.z = Math.PI;
    pointer.position.y = -0.24;
    this.group.add(ring, pointer);
    this.group.visible = false;
  }
  update(seconds: number, visible: boolean, reducedMotion: boolean): void {
    this.group.visible = visible;
    this.group.position.y = this.at.y + 1.4 + (reducedMotion ? 0 : Math.sin(seconds * 1.6) * 0.055);
  }
  dispose(): void {
    disposeObject3D(this.group);
    this.group.removeFromParent();
  }
}
