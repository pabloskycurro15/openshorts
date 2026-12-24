import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export interface Palette { floor: string; floorOff: string; wall: string; hall: string; ground: string; wood: string; metal: string; dark: string; soft: string; glass: number; light: boolean }
export const DARK: Palette = { floor: '#24406e', floorOff: '#14233f', wall: '#2b4877', hall: '#0f1d36', ground: '#081122', wood: '#b9773f', metal: '#8fa3c4', dark: '#101b30', soft: '#dfe8f7', glass: 0.13, light: false };
export const LIGHT: Palette = { floor: '#dfe8f6', floorOff: '#c3cfe2', wall: '#f4f8ff', hall: '#aebdd6', ground: '#c9d6ea', wood: '#c98a52', metal: '#8496b4', dark: '#26344f', soft: '#ffffff', glass: 0.25, light: true };

type V3 = [number, number, number];
type Finish = { glow?: number; rough?: number; metal?: number; opacity?: number };
export const ORANGE = '#ff7a1a';

/** Piezas de construcción. Geometrías y materiales iguales se comparten: con tantas salas se nota. */
export class Kit {
  private geos = new Map<string, THREE.BufferGeometry>();
  private mats = new Map<string, THREE.Material>();
  private textures: THREE.Texture[] = [];
  constructor(readonly p: Palette) {}

  geo<G extends THREE.BufferGeometry>(key: string, make: () => G): G {
    let g = this.geos.get(key);
    if (!g) this.geos.set(key, (g = make()));
    return g as G;
  }
  mat(color: string, f: Finish = {}) {
    const key = `${color}|${f.glow ?? 0}|${f.rough ?? 0.7}|${f.metal ?? 0}|${f.opacity ?? 1}`;
    let m = this.mats.get(key);
    if (!m) this.mats.set(key, (m = this.newMat(color, f)));
    return m as THREE.MeshStandardMaterial;
  }
  /** Material propio, para lo que cambia de brillo por su cuenta. */
  own(color: string, f: Finish = {}) {
    const m = this.newMat(color, f);
    this.mats.set(`propio-${this.mats.size}`, m);
    return m;
  }
  private newMat(color: string, f: Finish) {
    return new THREE.MeshStandardMaterial({ color, roughness: f.rough ?? 0.7, metalness: f.metal ?? 0, emissive: f.glow ? color : '#000', emissiveIntensity: f.glow ?? 0, ...(f.opacity !== undefined ? { transparent: true, opacity: f.opacity, depthWrite: false } : {}) });
  }

  private put(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, at: V3) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...at);
    const solid = !m.transparent;
    mesh.castShadow = solid;
    mesh.receiveShadow = solid;
    parent.add(mesh);
    return mesh;
  }
  box(parent: THREE.Object3D, size: V3, at: V3, color: string | THREE.Material, f?: Finish) {
    const r = Math.min(0.07, Math.min(...size) / 3);
    return this.put(parent, this.geo(`b${size.join()}`, () => new RoundedBoxGeometry(...size, 2, r)), typeof color === 'string' ? this.mat(color, f) : color, at);
  }
  cyl(parent: THREE.Object3D, top: number, bottom: number, h: number, at: V3, color: string | THREE.Material, f?: Finish, sides = 24) {
    return this.put(parent, this.geo(`c${top},${bottom},${h},${sides}`, () => new THREE.CylinderGeometry(top, bottom, h, sides)), typeof color === 'string' ? this.mat(color, f) : color, at);
  }
  ball(parent: THREE.Object3D, r: number, at: V3, color: string | THREE.Material, f?: Finish) {
    return this.put(parent, this.geo(`s${r}`, () => new THREE.SphereGeometry(r, 20, 14)), typeof color === 'string' ? this.mat(color, f) : color, at);
  }
  ring(parent: THREE.Object3D, r: number, tube: number, at: V3, color: string | THREE.Material, f?: Finish, arc = Math.PI * 2) {
    return this.put(parent, this.geo(`t${r},${tube},${arc}`, () => new THREE.TorusGeometry(r, tube, 10, 40, arc)), typeof color === 'string' ? this.mat(color, f) : color, at);
  }
  group(parent: THREE.Object3D, at: V3 = [0, 0, 0], turn = 0) {
    const g = new THREE.Group();
    g.position.set(...at);
    g.rotation.y = turn;
    parent.add(g);
    return g;
  }
  /** Superficie dibujada: cuadros, pantallas y carteles. */
  picture(parent: THREE.Object3D, size: [number, number], at: V3, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, o: { glow?: number; opacity?: number } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.round((512 * size[1]) / size[0]);
    const c = canvas.getContext('2d');
    if (c) draw(c, canvas.width, canvas.height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    this.textures.push(map);
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.8, emissive: '#fff', emissiveMap: map, emissiveIntensity: o.glow ?? 0.25, transparent: true, opacity: o.opacity ?? 1 });
    this.mats.set(`foto-${this.mats.size}`, m);
    const mesh = new THREE.Mesh(this.geo(`p${size.join()}`, () => new THREE.PlaneGeometry(...size)), m);
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  }
  plant(parent: THREE.Object3D, at: V3, size = 1) {
    const g = this.group(parent, at);
    g.scale.setScalar(size);
    this.cyl(g, 0.24, 0.17, 0.36, [0, 0.18, 0], this.p.soft);
    for (const [x, y, z, r] of [[0, 0.72, 0, 0.3], [0.17, 0.54, 0.1, 0.2], [-0.17, 0.56, -0.05, 0.21]] as const) this.ball(g, r, [x, y, z], '#3f9d6b');
    return g;
  }
  dispose() {
    for (const x of [...this.geos.values(), ...this.mats.values(), ...this.textures]) x.dispose();
  }
}
