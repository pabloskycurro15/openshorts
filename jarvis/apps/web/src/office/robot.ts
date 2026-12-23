import * as THREE from 'three';
import type { Kit } from './kit';

/** El trabajador de cada sala. Solo mueve los brazos cuando su agente está trabajando de verdad. */
export class Robot {
  readonly root: THREE.Group;
  private head: THREE.Group;
  private arms: THREE.Group[] = [];
  private eyes: THREE.Mesh[] = [];
  private eyeMat: THREE.MeshStandardMaterial;
  private idea: THREE.Group;

  constructor(kit: Kit, parent: THREE.Object3D, at: [number, number, number], color: string) {
    this.root = kit.group(parent, at);
    const g = this.root;
    kit.cyl(g, 0.3, 0.42, 0.75, [0, 1.0, 0], kit.p.soft, { rough: 0.4 });
    kit.ball(g, 0.3, [0, 1.37, 0], kit.p.soft, { rough: 0.4 });
    kit.box(g, [0.34, 0.3, 0.08], [0, 1.08, 0.33], color, { glow: 0.35 });
    this.head = kit.group(g, [0, 1.62, 0]);
    kit.cyl(this.head, 0.09, 0.09, 0.16, [0, 0.04, 0], kit.p.metal);
    kit.box(this.head, [0.76, 0.58, 0.58], [0, 0.4, 0], kit.p.soft, { rough: 0.35 });
    kit.box(this.head, [0.62, 0.4, 0.06], [0, 0.4, 0.29], '#0b1426', { rough: 0.2 });
    kit.cyl(this.head, 0.02, 0.02, 0.2, [0, 0.77, 0], kit.p.metal);
    kit.ball(this.head, 0.07, [0, 0.89, 0], color, { glow: 0.8 });
    for (const x of [-0.4, 0.4]) kit.cyl(this.head, 0.12, 0.12, 0.08, [x, 0.4, 0], color, { glow: 0.2 }).rotation.z = Math.PI / 2;
    this.eyeMat = kit.own('#ffffff', { glow: 1 });
    for (const x of [-0.14, 0.14]) this.eyes.push(kit.box(this.head, [0.1, 0.17, 0.04], [x, 0.42, 0.325], this.eyeMat));
    for (const s of [-1, 1]) {
      const arm = kit.group(g, [0.4 * s, 1.24, 0.02]);
      kit.ball(arm, 0.11, [0, 0, 0], color, { glow: 0.15 });
      kit.cyl(arm, 0.075, 0.075, 0.55, [0, -0.1, 0.27], kit.p.soft, { rough: 0.4 }).rotation.x = Math.PI / 2 - 0.35;
      kit.ball(arm, 0.1, [0, -0.2, 0.54], kit.p.metal);
      this.arms.push(arm);
    }
    // Bombillas de «pensando con la IA»: solo se ven mientras espera su respuesta.
    this.idea = kit.group(g, [0, 3.05, 0]);
    for (let i = 0; i < 3; i++) kit.ball(this.idea, 0.13, [Math.cos((i * Math.PI * 2) / 3) * 0.34, 0, Math.sin((i * Math.PI * 2) / 3) * 0.34], '#ffd3a1', { glow: 1.4 });
    this.idea.visible = false;
  }

  /** k: cuánto trabaja (0 a 1). t: segundos de trabajo, no de reloj: parado es parado. */
  pose(t: number, k: number, mood: { awake: boolean; thinking: boolean; color: string }) {
    this.arms.forEach((a, i) => { a.rotation.x = k * (0.1 + Math.sin(t * 11 + i * Math.PI) * 0.17); });
    this.head.rotation.y = k * Math.sin(t * 1.1) * 0.22;
    this.head.rotation.x = mood.awake ? k * (mood.thinking ? -0.16 : 0.12) : 0.24;
    this.root.position.y = k * Math.abs(Math.sin(t * 5.5)) * 0.03;
    for (const e of this.eyes) e.scale.y = mood.awake ? 1 : 0.16;
    this.eyeMat.color.set(mood.color);
    this.eyeMat.emissive.set(mood.color);
    this.eyeMat.emissiveIntensity = mood.awake ? 1.3 : 0.25;
    this.idea.visible = mood.thinking;
    this.idea.rotation.y = t * 2.4;
  }
}
