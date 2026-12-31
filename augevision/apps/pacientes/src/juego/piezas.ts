// Herramientas para levantar la clínica con formas sencillas, sin descargar modelos: todo se dibuja en el móvil.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type V3 = readonly [number, number, number];
type Tinta = string;
export const MATE = new THREE.MeshLambertMaterial({ vertexColors: true });
const DOBLE = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
export const cristal = new THREE.MeshLambertMaterial({ color: "#BFE3EA", transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });

/** Junta muchas piezas de colores en una sola malla: el móvil la pinta de una vez. */
export class Lote {
  private piezas: THREE.BufferGeometry[] = [];
  constructor(private doble = false) {}
  pon(geo: THREE.BufferGeometry, tinta: Tinta, [x, y, z]: V3 = [0, 0, 0], [rx, ry, rz]: V3 = [0, 0, 0]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(), c = new THREE.Color(tinta), n = g.attributes.position!.count, color = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.set([c.r, c.g, c.b], i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    g.setAttribute("color", new THREE.BufferAttribute(color, 3));
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    this.piezas.push(g); geo.dispose();
    return this;
  }
  caja(w: number, h: number, d: number, tinta: Tinta, en: V3, giro?: V3) { return this.pon(new THREE.BoxGeometry(w, h, d), tinta, en, giro); }
  suave(w: number, h: number, d: number, r: number, tinta: Tinta, en: V3, giro?: V3) { return this.pon(new RoundedBoxGeometry(w, h, d, 3, r), tinta, en, giro); }
  tubo(r: number, h: number, tinta: Tinta, en: V3, giro?: V3, r2 = r, lados = 12) { return this.pon(new THREE.CylinderGeometry(r2, r, h, lados), tinta, en, giro); }
  bola(r: number, tinta: Tinta, en: V3, escala: V3 = [1, 1, 1], detalle = 14) { return this.pon(new THREE.SphereGeometry(r, detalle, Math.ceil(detalle * 0.7)).scale(...escala), tinta, en); }
  /** Una barra entre dos puntos. */
  barra(a: V3, b: V3, r: number, tinta: Tinta, lados = 8) {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), largo = p.distanceTo(q);
    const g = new THREE.CylinderGeometry(r, r, largo, lados).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
    return this.pon(g, tinta, p.add(q).multiplyScalar(0.5).toArray() as unknown as V3);
  }
  malla(sombra = true) {
    const m = new THREE.Mesh(this.piezas.length ? mergeGeometries(this.piezas) : new THREE.BufferGeometry(), this.doble ? DOBLE : MATE);
    this.piezas.forEach((g) => g.dispose()); this.piezas = []; m.castShadow = sombra; m.receiveShadow = true;
    return m;
  }
}
export type Pincel = CanvasRenderingContext2D;
export function lienzo(w: number, h: number, dibujar: (c: Pincel, w: number, h: number) => void) {
  const el = document.createElement("canvas"); el.width = w; el.height = h;
  dibujar(el.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** Una lámina plana con un dibujo. `brilla` para pantallas y rótulos, que no dependen de la luz. */
export function lamina(w: number, h: number, mapa: THREE.Texture, brilla = false, calado = false) {
  const o = { map: mapa, transparent: calado, alphaTest: calado ? 0.05 : 0 };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), brilla ? new THREE.MeshBasicMaterial(o) : new THREE.MeshLambertMaterial(o));
  m.receiveShadow = !brilla; return m;
}
export const mover = <O extends THREE.Object3D>(o: O, x: number, y: number, z: number, giro = 0) => { o.position.set(x, y, z); o.rotation.y = giro; return o; };
/** Mechón de pelo: una cinta con volumen que sigue unos puntos, con la raíz y la punta más finas. */
export function mechon(puntos: V3[], ancho: number, grueso: number, raiz = 0.55, punta = 0.12) {
  const curva = new THREE.CatmullRomCurve3(puntos.map((p) => new THREE.Vector3(...p))), N = 12, L = 8, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = curva.getPoint(t), tan = curva.getTangent(t), fuera = new THREE.Vector3(p.x, 0.02, p.z).normalize();
    const lado = new THREE.Vector3().crossVectors(tan, fuera).normalize(), n = new THREE.Vector3().crossVectors(lado, tan).normalize();
    const g = t < 0.3 ? raiz + (1 - raiz) * Math.sin((t / 0.3) * Math.PI / 2) : t < 0.7 ? 1 : 1 - (1 - punta) * ((t - 0.7) / 0.3) ** 1.7;
    for (let j = 0; j < L; j++) { const a = (j / L) * Math.PI * 2, q = p.clone().addScaledVector(lado, Math.cos(a) * ancho * g).addScaledVector(n, Math.sin(a) * grueso * g); pos.push(q.x, q.y, q.z); }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < L; j++) { const a = i * L + j, b = i * L + ((j + 1) % L); idx.push(a, b, a + L, b, b + L, a + L); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export function redondo(c: Pincel, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, r); }
/** Libera de la memoria del móvil todo lo que se haya creado. */
export function vaciar(raiz: THREE.Object3D) {
  raiz.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; (o.geometry as THREE.BufferGeometry).dispose(); for (const m of [o.material].flat() as THREE.MeshLambertMaterial[]) { m.map?.dispose(); m.dispose(); } });
}
