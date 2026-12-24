import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { OfficeAgent, OfficeEvent, OfficeState } from '@jarvis/shared';
import { ANNEX, PLAN, ROOM, along, length, plan, route, type Plan, type Point } from './layout';
import { DARK, Kit, LIGHT, ORANGE } from './kit';
import { Robot } from './robot';
import { THEMES, type Animate } from './rooms';

const HEAD_MS = 2600;
const SPEED = 11;
const RED = '#ff4d4f';
const busy = (a: OfficeAgent | undefined) => a?.state === 'working' || a?.state === 'thinking' || a?.state === 'starting';

interface Room { id: string; group: THREE.Group; floor: THREE.MeshStandardMaterial; strip: THREE.MeshStandardMaterial; lamp: THREE.MeshStandardMaterial; screen: THREE.MeshStandardMaterial; lines: THREE.Mesh[]; robot: Robot; animate: Animate; color: string; t: number; k: number; until: number }
interface Courier { path: Point[]; len: number; mesh: THREE.Group; start: number; to: string; kind: OfficeEvent['kind'] }
export interface SceneOptions {
  light: boolean;
  /** 0 = sin movimiento: el estado se ve por el color y los rótulos. */
  motion: number;
  onSelect: (id: string | null) => void;
  /** Sitúa los rótulos (HTML) sobre la escena. */
  onLabels: (at: Record<string, { x: number; y: number; w: number; show: boolean }>) => void;
}

/**
 * La casa de la empresa. Solo enseña lo que dice /api/office: un robot trabaja mientras su agente tiene un encargo y un
 * mensajero cruza el pasillo cuando de verdad se ha dado o entregado algo. Si no pasa nada, no se dibuja nada nuevo.
 */
export class OfficeScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400);
  private controls: OrbitControls;
  private kit: Kit;
  private p: Plan;
  private rooms = new Map<string, Room>();
  private core!: { orb: THREE.Mesh; mat: THREE.MeshStandardMaterial; rings: THREE.Mesh[]; k: number; t: number };
  private couriers: Courier[] = [];
  private state: OfficeState | null = null;
  private seen = -1;
  private raf = 0;
  private last = 0;
  private dirty = true;
  private tween: { from: [THREE.Vector3, THREE.Vector3]; to: [THREE.Vector3, THREE.Vector3]; start: number } | null = null;
  private focused: string | null = null;
  private hover: string | null = null;
  private watch: ResizeObserver;
  private down: [number, number] = [0, 0];
  private touched = false;
  private dead = false;

  constructor(private host: HTMLElement, private o: SceneOptions) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = o.light ? 1.05 : 1.2;
    const el = this.renderer.domElement;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    host.prepend(el);
    this.kit = new Kit(o.light ? LIGHT : DARK);
    this.p = plan(host.clientWidth < host.clientHeight * 0.95);
    this.lights();
    this.building();
    for (const id of PLAN) if (id !== 'jarvis') this.room(id);
    this.atrium();
    this.controls = new OrbitControls(this.camera, el);
    Object.assign(this.controls, { enableDamping: o.motion > 0, dampingFactor: 0.12, minPolarAngle: 0.25, maxPolarAngle: 1.25, minAzimuthAngle: -1.1, maxAzimuthAngle: 1.1, zoomSpeed: 0.8 });
    this.controls.addEventListener('change', () => { this.wake(); });
    this.controls.addEventListener('start', () => { this.tween = null; this.touched = true; });
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointermove', this.onMove);
    document.addEventListener('visibilitychange', this.wake);
    this.watch = new ResizeObserver(() => { this.resize(); });
    this.watch.observe(host);
    this.resize();
  }

  // ── Construcción ──
  private lights() {
    const l = this.o.light;
    this.scene.add(new THREE.HemisphereLight(l ? '#ffffff' : '#a9c4f5', l ? '#b7c7df' : '#0a1428', l ? 2.1 : 1.5));
    const sun = new THREE.DirectionalLight(l ? '#fff6ea' : '#ffe4c8', l ? 2.4 : 2.1);
    sun.position.set(-14, 30, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const r = Math.max(this.p.width, this.p.depth + this.p.back * 2) * 0.66;
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 110 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);
  }

  private building() {
    const { kit, p } = this;
    const c = kit.p;
    const w = p.width + 2.4;
    const d = p.depth + 1.4;
    kit.box(this.scene, [w + 3.6, 0.3, d + 5.4], [0, -0.75, 1.6], c.ground);
    kit.box(this.scene, [w, 0.5, d], [0, -0.35, 0], c.hall);
    // Anexo de CityPulse, detrás, con su plaza.
    const aw = ROOM.w + 2.2;
    const az = -d / 2 - p.back / 2;
    kit.box(this.scene, [aw + 5, 0.3, p.back + 2.6], [0, -0.75, az - 0.5], c.ground);
    kit.box(this.scene, [aw, 0.5, p.back + 0.2], [0, -0.35, az], c.hall);
    // Canto encendido del edificio, camino y puerta principal.
    const edge = kit.mat(ORANGE, { glow: 0.9 });
    kit.box(this.scene, [w + 0.06, 0.07, 0.07], [0, -0.13, d / 2], edge);
    for (const s of [-1, 1]) {
      kit.box(this.scene, [0.07, 0.07, d], [(s * w) / 2, -0.13, 0], edge);
      kit.box(this.scene, [0.07, 0.07, p.back + 0.2], [(s * aw) / 2, -0.13, az], edge);
      kit.plant(this.scene, [s * (aw / 2 + 1.2), -0.6, az - 1.2], 1.9);
    }
    kit.box(this.scene, [3.2, 0.14, 3.7], [0, -0.55, d / 2 + 1.75], c.floor);
    const sign = kit.group(this.scene, [-w / 4 - 0.4, 0.05, d / 2 + 1.9]);
    sign.rotation.x = -0.75;
    kit.box(sign, [7.4, 1.35, 0.2], [0, 0, 0], '#0b1730');
    kit.box(sign, [7.4, 0.07, 0.24], [0, -0.66, 0], edge);
    kit.picture(sign, [7.1, 1.15], [0, 0.03, 0.12], (g, x, y) => { g.fillStyle = '#0b1730'; g.fillRect(0, 0, x, y); g.fillStyle = ORANGE; g.font = `800 ${y * 0.62}px Orbitron, sans-serif`; g.textAlign = 'center'; g.fillText('PF DIGITAL', x / 2, y * 0.72); }, { glow: 1 });
    for (const [x, s] of [[-w / 2 + 0.2, 1.8], [2.4, 1.5], [w / 4, 2], [w / 2 - 1.6, 1.6], [w / 2 - 0.2, 2.1]] as const) kit.plant(this.scene, [x, -0.6, d / 2 + 1.7 + (s - 1.8)], s);
  }

  private room(id: string) {
    const { kit } = this;
    const c = kit.p;
    const s = this.p.spots[id]!;
    const th = THEMES[id]!;
    const g = kit.group(this.scene, [s.x, 0, s.z]);
    g.userData.room = id;
    const floor = kit.own(c.floorOff, { rough: 0.85 });
    const strip = kit.own(th.color, { glow: 0.2 });
    const lamp = kit.own('#ffe9cf', { glow: 0 });
    const [w, d] = [ROOM.w, ROOM.d];
    kit.box(g, [w, 0.2, d], [0, -0.1, 0], floor);
    kit.box(g, [w, 2.85, 0.16], [0, 1.42, -d / 2 + 0.08], c.wall);
    kit.box(g, [w, 0.09, 0.2], [0, 2.88, -d / 2 + 0.08], strip);
    const glass = kit.mat(c.light ? '#9fc3f0' : '#8fb6ff', { opacity: c.glass, rough: 0.1 });
    for (const x of [-1, 1]) {
      kit.box(g, [0.06, 1.9, d - 0.2], [x * (w / 2 - 0.04), 0.95, 0], glass);
      kit.box(g, [0.09, 0.07, d - 0.1], [x * (w / 2 - 0.04), 1.92, 0], strip);
      kit.box(g, [0.1, 1.9, 0.1], [x * (w / 2 - 0.05), 0.95, d / 2 - 0.05], c.metal);
    }
    // Alfombra con el color de la sala, mesa, silla, lámpara y pantalla flotante.
    kit.box(g, [3.4, 0.03, 2.7], [-0.15, 0.015, 0.35], kit.mat(th.color, { opacity: 0.28 }));
    const desk = kit.group(g, [-0.35, 0, 0.75]);
    kit.box(desk, [2.1, 0.1, 0.95], [0, 0.9, 0], c.wood);
    for (const x of [-0.92, 0.92]) kit.box(desk, [0.1, 0.86, 0.8], [x, 0.43, 0], c.metal);
    kit.box(desk, [0.78, 0.04, 0.27], [0.1, 0.97, -0.12], c.dark);
    kit.cyl(desk, 0.09, 0.07, 0.17, [-0.78, 1.03, 0.2], ORANGE);
    kit.cyl(desk, 0.03, 0.12, 0.6, [0.86, 1.22, -0.2], c.metal);
    kit.cyl(desk, 0.1, 0.22, 0.2, [0.86, 1.56, -0.2], lamp);
    const pane = kit.group(desk, [-1.25, 1.75, -0.1], 0.42);
    const screen = kit.own(th.color, { glow: 0.15, opacity: 0.14 });
    kit.box(pane, [0.98, 0.72, 0.03], [0, 0, 0], screen);
    const lines = [0.2, 0.06, -0.08, -0.22].map((y, i) => { const l = kit.group(pane, [-0.38, y, 0.03]); const m = kit.box(l, [1, 0.055, 0.02], [0.5, 0, 0], i === 1 ? ORANGE : '#ffffff', { glow: 1 }); l.scale.x = 0.001; return Object.assign(m, { userData: { line: l } }); });
    kit.box(g, [0.8, 0.12, 0.7], [-0.35, 0.58, -0.22], c.dark);
    kit.box(g, [0.8, 0.9, 0.12], [-0.35, 1.05, -0.6], c.dark);
    const robot = new Robot(kit, g, [-0.35, -0.18, -0.12], th.color);
    const animate = th.build(kit, g);
    kit.plant(g, [-2.7, 0, 2.05], 0.8);
    this.rooms.set(id, { id, group: g, floor, strip, lamp, screen, lines, robot, animate, color: th.color, t: 0, k: 0, until: 0 });
  }

  private atrium() {
    const { kit } = this;
    const s = this.p.spots.jarvis!;
    const g = kit.group(this.scene, [s.x, 0, s.z]);
    g.userData.room = 'jarvis';
    kit.box(g, [ROOM.w, 0.2, ROOM.d], [0, -0.1, 0], kit.p.light ? '#cfdcf0' : '#16294b');
    for (const [r, h, y] of [[2.3, 0.16, 0.08], [1.75, 0.16, 0.24], [1.1, 0.5, 0.55]] as const) kit.cyl(g, r, r + 0.08, h, [0, y, 0], kit.p.wall, undefined, 48);
    for (const [r, y] of [[2.32, 0.17], [1.77, 0.33]] as const) kit.ring(g, r, 0.03, [0, y, 0], ORANGE, { glow: 1.1 }).rotation.x = Math.PI / 2;
    const mat = kit.own(ORANGE, { glow: 0.9, rough: 0.3 });
    const orb = kit.ball(g, 0.82, [0, 2.0, 0], mat);
    const rings = [1.1, 1.32, 1.54].map((r, i) => { const m = kit.ring(g, r, 0.028, [0, 2.0, 0], i === 1 ? '#ffd3a1' : ORANGE, { glow: 1.1 }); m.rotation.set(1.2 + i * 0.5, 0.4 * i, 0); return m; });
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) kit.plant(g, [x * 2.75, 0, z * 2.1], 1);
    this.core = { orb, mat, rings, k: 0, t: 0 };
  }

  // ── Estado ──
  update(state: OfficeState) {
    const first = this.state === null;
    this.state = state;
    const fresh = first ? [] : state.events.filter((e) => e.seq > this.seen);
    this.seen = Math.max(this.seen, ...state.events.map((e) => e.seq), 0);
    if (this.o.motion > 0) fresh.slice(-24).forEach((e, i) => { this.send(e, i); });
    this.wake();
  }

  private send(e: OfficeEvent, i: number) {
    const path = route(this.p, e.from, e.to);
    if (path.length < 2) return;
    const color = e.kind === 'visit' ? '#7cc4ff' : e.kind === 'order' ? ORANGE : !e.ok ? RED : e.kind === 'notice' ? '#ffcf5a' : '#3ddc97';
    const mesh = this.kit.group(this.scene);
    if (e.kind === 'visit') this.kit.ball(mesh, 0.17, [0, 0.5, 0], color, { glow: 1.5 });
    else {
      this.kit.box(mesh, [0.72, 0.46, 0.09], [0, 0.95, 0], '#fff4e4', { glow: 0.35 });
      this.kit.box(mesh, [0.2, 0.2, 0.12], [0, 0.95, 0], color, { glow: 1 });
      this.kit.ring(mesh, 0.36, 0.045, [0, 0.12, 0], color, { glow: 1.4 }).rotation.x = Math.PI / 2;
    }
    mesh.visible = false;
    this.couriers.push({ path, len: length(path), mesh, start: performance.now() + i * 160, to: e.to, kind: e.kind });
  }

  focus(id: string | null) {
    this.focused = id;
    const to = this.view(id);
    if (this.o.motion > 0) this.tween = { from: [this.camera.position.clone(), this.controls.target.clone()], to, start: performance.now() };
    else { this.camera.position.copy(to[0]); this.controls.target.copy(to[1]); this.controls.update(); }
    if (!id) this.touched = false;
    this.wake();
  }

  /** Zoom con los botones, para quien no usa rueda ni gestos. */
  zoom(factor: number) {
    this.tween = null;
    this.touched = true;
    const v = this.camera.position.clone().sub(this.controls.target);
    v.setLength(Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, v.length() * factor)));
    this.camera.position.copy(this.controls.target).add(v);
    this.wake();
  }

  private view(id: string | null): [THREE.Vector3, THREE.Vector3] {
    const s = id ? this.p.spots[id] : null;
    const target = s ? new THREE.Vector3(s.x, 0.7, s.z + 0.5) : new THREE.Vector3(0, 0, 1.6 - this.p.back / 2);
    const dir = s ? new THREE.Vector3(0.1, 0.95, 1).normalize() : new THREE.Vector3(0, 1.45, 1).normalize();
    const half: [number, number, number, number] = s ? [ROOM.w / 2 + 0.2, 3.6, -ROOM.d / 2, ROOM.d / 2 + 0.2] : [this.p.width / 2 + 1.3, 3.4, -this.p.depth / 2 - this.p.back, this.p.depth / 2 + 3.2];
    const cam = this.camera.clone();
    for (let d = 8; d < 160; d += 0.5) {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      let fits = true;
      for (const x of [-half[0], half[0]]) for (const y of [0, half[1]]) for (const z of [half[2], half[3]]) {
        const v = new THREE.Vector3((s?.x ?? 0) + x, y, (s?.z ?? 0) + z).project(cam);
        if (Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.96) fits = false;
      }
      if (fits) break;
    }
    return [cam.position.clone(), target];
  }

  // ── Dibujo: solo cuando hay algo que contar ──
  private wake = () => { this.dirty = true; if (!this.raf && !this.dead && !document.hidden) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } };

  private frame = (now: number) => {
    this.raf = 0;
    if (this.dead) return;
    const dt = Math.min(0.05, Math.max(0, now - this.last) / 1000);
    this.last = now;
    let moving = this.dirty;
    this.dirty = false;
    if (this.tween) {
      const f = Math.min(1, (now - this.tween.start) / 750);
      const e = 1 - (1 - f) ** 3;
      this.camera.position.lerpVectors(this.tween.from[0], this.tween.to[0], e);
      this.controls.target.lerpVectors(this.tween.from[1], this.tween.to[1], e);
      if (f === 1) this.tween = null;
      moving = true;
    }
    if (this.controls.update()) moving = true;
    if (this.move(now)) moving = true;
    if (this.paint(now, dt)) moving = true;
    this.renderer.render(this.scene, this.camera);
    this.place();
    if (moving && !document.hidden) this.raf = requestAnimationFrame(this.frame);
  };

  private move(now: number) {
    this.couriers = this.couriers.filter((c) => {
      const f = ((now - c.start) / 1000) * (SPEED / c.len) * this.o.motion;
      c.mesh.visible = f >= 0 && f < 1;
      if (f >= 1) {
        // Al llegar el encargo se ve al agente ponerse con él, aunque el de verdad ya haya terminado: tarda décimas.
        const r = this.rooms.get(c.to);
        if (r && (c.kind === 'order' || (c.kind === 'visit' && c.to === ANNEX))) r.until = now + HEAD_MS;
        c.mesh.removeFromParent();
        return false;
      }
      if (f >= 0) { const [x, z] = along(c.path, f); const [nx, nz] = along(c.path, Math.min(1, f + 0.01)); c.mesh.position.set(x, Math.abs(Math.sin(f * c.len * 2)) * 0.12, z); if (nx !== x || nz !== z) c.mesh.rotation.y = Math.atan2(nx - x, nz - z); }
      return true;
    });
    return this.couriers.length > 0;
  }

  private paint(now: number, dt: number) {
    const agents = new Map(this.state?.agents.map((a) => [a.id, a]));
    const pal = this.kit.p;
    const still = this.o.motion === 0;
    let live = false;
    const [on, off] = [new THREE.Color(pal.floor), new THREE.Color(pal.floorOff)];
    for (const r of this.rooms.values()) {
      const a = agents.get(r.id);
      const works = busy(a) || r.until > now;
      const goal = works ? 1 : 0;
      r.k = still ? goal : r.k + (goal - r.k) * Math.min(1, dt * 7);
      if (Math.abs(goal - r.k) < 0.004) r.k = goal;
      if (works || r.k !== goal) live = !still || live;
      if (!still && works) r.t += dt * this.o.motion;
      const awake = works || a?.state === 'ready' || a?.state === 'error';
      const error = a?.state === 'error' && !works;
      const hot = r.id === this.hover || r.id === this.focused;
      r.floor.color.copy(off).lerp(on, works ? 1 : awake ? 0.85 : 0.25);
      r.floor.emissive.set(error ? RED : r.color);
      r.floor.emissiveIntensity = error ? 0.2 : r.k * 0.2 + (hot ? 0.09 : 0);
      r.strip.color.set(error ? RED : r.color);
      r.strip.emissive.set(error ? RED : r.color);
      r.strip.emissiveIntensity = error ? 1.4 : (awake ? 0.45 : 0.08) + r.k * 1.1 + (hot ? 0.35 : 0);
      r.lamp.emissiveIntensity = awake ? 0.9 + r.k * 0.5 : 0;
      r.screen.opacity = 0.1 + r.k * 0.5;
      r.screen.emissiveIntensity = 0.1 + r.k * 0.55;
      r.lines.forEach((l, i) => { const f = still ? 1 : (r.t * (0.75 + i * 0.13) + i * 0.27) % 1; (l.userData.line as THREE.Group).scale.x = Math.max(0.001, r.k * (0.2 + 0.56 * Math.min(1, f * 1.6))); });
      const k = still ? 0 : r.k;
      r.robot.pose(r.t, k, { awake, thinking: a?.state === 'thinking', color: error ? RED : works ? ORANGE : '#8fd0ff' });
      r.animate(r.t, k);
    }
    // JARVIS se enciende cuando tiene una tarea o cuando es él quien ha encargado algo que sigue en marcha.
    const s = this.state;
    const down = !s || s.core.lockdown;
    const active = !down && (s.core.state === 'executing' || s.agents.some((a) => a.jobs.some((j) => j.from === 'jarvis')) || this.couriers.some((c) => c.to === 'jarvis' && c.mesh.visible));
    const c = this.core;
    c.k = still ? (active ? 1 : 0) : c.k + ((active ? 1 : 0) - c.k) * Math.min(1, dt * 6);
    if (Math.abs((active ? 1 : 0) - c.k) < 0.004) c.k = active ? 1 : 0;
    if (!still && (active || c.k > 0)) { live = true; c.t += dt * this.o.motion * c.k; }
    c.mat.color.set(down ? '#5b6b88' : ORANGE);
    c.mat.emissive.copy(c.mat.color);
    c.mat.emissiveIntensity = down ? 0.1 : 0.85 + c.k * (0.6 + Math.sin(c.t * 5) * 0.25);
    c.orb.scale.setScalar(1 + c.k * Math.sin(c.t * 5) * 0.03);
    c.rings.forEach((m, i) => { m.rotation.z = c.t * (1.2 + i * 0.5) * (i % 2 ? -1 : 1); m.rotation.x = 1.2 + i * 0.5 + c.t * 0.6; });
    return live;
  }

  private place() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const out: Parameters<SceneOptions['onLabels']>[0] = {};
    const v = new THREE.Vector3();
    for (const s of Object.values(this.p.spots)) {
      // El rótulo va encima de la pared del fondo de su propia sala.
      const z = s.z - ROOM.d / 2;
      const top = s.id === 'jarvis' ? 0.6 : 3.05;
      v.set(s.x, top, z).project(this.camera);
      const [x, y, deep] = [(v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h, v.z];
      v.set(s.x + ROOM.w / 2, top, z).project(this.camera);
      out[s.id] = { x, y, w: Math.abs((v.x * 0.5 + 0.5) * w - x) * 2, show: deep < 1 && x > -40 && x < w + 40 && y > 0 && y < h + 30 };
    }
    this.o.onLabels(out);
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const far = this.view(null)[0].length();
    this.controls.minDistance = 7;
    this.controls.maxDistance = far * 1.25;
    if (!this.touched && !this.tween) { const [pos, target] = this.view(this.focused); this.camera.position.copy(pos); this.controls.target.copy(target); this.controls.update(); }
    this.wake();
  }

  // ── Ratón y dedo ──
  private pick(e: PointerEvent): string | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    // Basta con saber en qué sala cae el puntero: cada una es una caja.
    let best: { id: string; d: number } | null = null;
    const hit = new THREE.Vector3();
    for (const s of Object.values(this.p.spots)) {
      const box = new THREE.Box3(new THREE.Vector3(s.x - ROOM.w / 2, 0, s.z - ROOM.d / 2), new THREE.Vector3(s.x + ROOM.w / 2, 1.9, s.z + ROOM.d / 2));
      if (ray.ray.intersectBox(box, hit)) { const d = hit.distanceTo(ray.ray.origin); if (!best || d < best.d) best = { id: s.id, d }; }
    }
    return best?.id ?? null;
  }
  private onDown = (e: PointerEvent) => { this.down = [e.clientX, e.clientY]; };
  private onUp = (e: PointerEvent) => { if (Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]) < 6) { const id = this.pick(e); if (id) this.o.onSelect(id); } };
  private onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const id = this.pick(e);
    if (id !== this.hover) { this.hover = id; this.renderer.domElement.style.cursor = id ? 'pointer' : 'grab'; this.wake(); }
  };

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    document.removeEventListener('visibilitychange', this.wake);
    this.controls.dispose();
    this.kit.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
