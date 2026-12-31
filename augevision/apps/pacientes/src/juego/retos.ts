// Las ocho pruebas, dos por profesional. Ninguna se pierde: los fallos solo quitan estrellas.
import * as THREE from "three";
import type { Clinica } from "./clinica";
import type { Paciente, Reto } from "./datos";
import { alAzar, barajar, dibujo, h, icono, type Sonido } from "./dom";
import { lienzo, Lote } from "./piezas";
import type { Persona } from "./personas";

export type Contexto = {
  dificil: boolean; ficha: Paciente; el: Persona; yo: Persona; clinica: Clinica; escena: THREE.Scene; sonido: Sonido; ayuda: string; titulo: string;
  /** Tarjeta de abajo, con la escena a la vista por arriba. */
  tarjeta: (...n: (Node | string)[]) => HTMLElement; arriba: (...n: Node[]) => HTMLElement; suelta: (n: HTMLElement) => void;
  camara: (desde: [number, number, number], a: [number, number, number], ancho?: number) => void; acabar: (fallos: number) => void;
};
export type EnMarcha = { mover?: (dt: number, t: number) => void; toque?: (r: THREE.Raycaster) => void; fin?: () => void };
const azar = (a: number, b: number) => a + Math.random() * (b - a);
/** Avisa al poco, salvo que se cierre antes. */
function luego() { const l = new Set<ReturnType<typeof setTimeout>>(); return { en: (ms: number, f: () => void) => { const t = setTimeout(() => { l.delete(t); f(); }, ms); l.add(t); }, fin: () => l.forEach(clearTimeout) }; }

function ficha(c: Contexto): EnMarcha {
  const { en, fin } = luego(), p = c.ficha; let fallos = 0;
  const num = String(Math.floor(azar(1000, 9999))), cambia = (s: string) => { const i = Math.floor(Math.random() * 4), d = String((Number(s[i]) + 1 + Math.floor(Math.random() * 8)) % 10); return s.slice(0, i) + d + s.slice(i + 1); }, alReves = num.slice(0, 2) + num[3] + num[2];
  const parecidos = [...new Set([alReves, ...Array.from({ length: 14 }, () => cambia(num))])].filter((n) => n !== num).slice(0, c.dificil ? 7 : 5), nombres = [p.apellido, p.apellido, p.casi, p.apellido];
  const cartas = barajar([{ n: num, a: p.apellido, si: true }, ...parecidos.map((n, i) => ({ n, a: nombres[i % 4]!, si: false }))]);
  const hora = Math.floor(azar(9, 13)), min = alAzar([0, 15, 30, 45] as const), texto = (H: number, m: number) => `${H}:${String(m).padStart(2, "0")}`;
  const reloj = (H: number, m: number) => { const s = dibujo("0 0 100 100", ["circle", { cx: 50, cy: 50, r: 46, fill: "#fff", stroke: "#7CC4BC", "stroke-width": 7 }], ...Array.from({ length: 12 }, (_, i): [string, Record<string, number | string>] => ["circle", { cx: 50 + Math.sin(i * Math.PI / 6) * 35, cy: 50 - Math.cos(i * Math.PI / 6) * 35, r: i % 3 ? 1.8 : 3.4, fill: "#17394A" }]), ["line", { x1: 50, y1: 50, x2: 50 + Math.sin((H + m / 60) * Math.PI / 6) * 19, y2: 50 - Math.cos((H + m / 60) * Math.PI / 6) * 19, stroke: "#72246C", "stroke-width": 7, "stroke-linecap": "round" }], ["line", { x1: 50, y1: 50, x2: 50 + Math.sin(m * Math.PI / 30) * 31, y2: 50 - Math.cos(m * Math.PI / 30) * 31, stroke: "#17394A", "stroke-width": 4.5, "stroke-linecap": "round" }]); s.style.width = "74px"; s.style.display = "block"; s.style.margin = "0 auto"; return s; };
  const elegir = (rejilla: HTMLElement, opciones: { si: boolean; nodo: (Node | string)[]; lee?: string }[], sigue: () => void) => { let ya = false; for (const o of opciones) { const b = h("button", { class: "mv-carta", "aria-label": o.lee, onclick: () => { if (ya) return; if (o.si) { ya = true; b.classList.add("bien"); c.sonido.bien(); en(650, sigue); } else if (!b.classList.contains("mal")) { fallos++; b.classList.add("mal"); c.sonido.mal(); } } }, ...o.nodo); rejilla.append(b); } };
  c.camara([4.7, 2.0, 4.6], [2.9, 1.0, 2.3], 1.8);
  const r1 = h("div", { class: "mv-rejilla", style: "grid-template-columns:1fr 1fr" }); elegir(r1, cartas.map((k) => ({ si: k.si, nodo: [`${p.nombre} ${k.a}`, h("small", {}, `N.º ${k.n}`)] })), () => {
    const otras = barajar([[hora, (min + 30) % 60], [((hora + 3) % 12) || 12, min], [hora === 12 ? 11 : hora + 1, (min + 45) % 60]]).map(([H, m]) => ({ H: H!, m: m!, si: false })), r2 = h("div", { class: "mv-rejilla", style: "grid-template-columns:1fr 1fr" });
    elegir(r2, barajar([{ H: hora, m: min, si: true }, ...otras]).map((k) => ({ si: k.si, nodo: [reloj(k.H, k.m)], lee: `Reloj que marca las ${texto(k.H, k.m)}` })), () => c.acabar(fallos));
    c.tarjeta(h("p", { class: "sobre" }, "¿Qué reloj marca su cita?"), h("h2", {}, `Las ${texto(hora, min)}`), r2);
  });
  c.tarjeta(h("p", { class: "sobre" }, `${p.nombre} dice: «${p.dice}»`), h("h2", {}, `Busca a ${p.nombre} ${p.apellido}, n.º ${num}`), r1);
  return { fin };
}
const FORMAS = { cuadrado: "M12 12h76v76H12z", triangulo: "M50 10L92 88H8z", rombo: "M50 6L90 50 50 94 10 50z", medio: "M10 26h80a40 40 0 01-80 0z", ele: "M14 12h32v44h42v32H14z" } as const, NOMBRE_FORMA = { cuadrado: "cuadrado", triangulo: "triángulo", rombo: "rombo", medio: "medio círculo", ele: "ele" } as const;
const TINTAS = [["#D8413A", "rojo"], ["#2F7FC0", "azul"], ["#3C9A57", "verde"], ["#8A3FA0", "morado"], ["#EE8233", "naranja"]] as const;
type Pieza = { f: keyof typeof FORMAS; t: number; g: number };
const pintar = (p?: Pieza) => dibujo("0 0 100 100", ...(p ? [["path", { d: FORMAS[p.f], fill: TINTAS[p.t]![0], transform: `rotate(${p.g} 50 50)` }] as [string, Record<string, string>]] : []));
function figuras(c: Contexto): EnMarcha {
  const { en, fin } = luego(); let fallos = 0, ronda = 0;
  // El cuadrado y el rombo se ven igual al girarlos: siempre sin giro, para que no haya dos piezas idénticas y solo una buena
  const recta = (p: Pieza): Pieza => (p.f === "cuadrado" || p.f === "rombo" ? { ...p, g: 0 } : p), nueva = () => recta({ f: alAzar(Object.keys(FORMAS) as (keyof typeof FORMAS)[]), t: Math.floor(Math.random() * 5), g: 90 * Math.floor(Math.random() * 4) }), clave = (p: Pieza) => `${p.f}${p.t}${p.g}`;
  c.camara([15.9, 2.0, -3.0], [13.7, 0.85, -4.25], 1.9);
  const jugar = () => {
    const col = ronda ? 3 : 2, total = ronda ? 6 : 4, modelo = Array.from({ length: total }, nueva); let i = 0;
    const m = h("div", { class: "mv-tablero", style: `grid-template-columns:repeat(${col},1fr)`, role: "img", "aria-label": "Modelo" }, ...modelo.map((p) => pintar(p))), copia = h("div", { class: "mv-tablero", style: `grid-template-columns:repeat(${col},1fr)`, role: "img", "aria-label": "Tu copia" }, ...modelo.map(() => pintar())), bandeja = h("div", { class: "mv-rejilla", style: "grid-template-columns:repeat(4,1fr)" });
    const poner = () => {
      [...copia.children].forEach((e, k) => e.classList.toggle("toca", k === i)); bandeja.replaceChildren(); const buena = modelo[i]!, vistas = new Map([[clave(buena), buena]]);
      const casi: Pieza[] = [{ ...buena, t: (buena.t + 1 + Math.floor(Math.random() * 4)) % 5 }, { ...buena, g: (buena.g + 90) % 360 }, { ...buena, g: (buena.g + 180) % 360 }]; for (const p of [...casi, ...Array.from({ length: 12 }, nueva)]) { const q = recta(p); if (vistas.size < 4 && !vistas.has(clave(q))) vistas.set(clave(q), q); }
      for (const p of barajar([...vistas.values()])) { const s = pintar(p); s.style.width = "100%"; s.style.display = "block"; const b = h("button", { class: "mv-carta", style: "padding:6px!important", "aria-label": `${NOMBRE_FORMA[p.f]} ${TINTAS[p.t]![1]}${p.g ? `, girado ${p.g} grados` : ""}`, onclick: () => { if (p !== buena) { if (!b.classList.contains("mal")) { fallos++; b.classList.add("mal"); c.sonido.mal(); } return; } c.sonido.bien(); copia.replaceChild(pintar(p), copia.children[i]!); i++; if (i < total) poner(); else { bandeja.replaceChildren(); en(600, () => { if (++ronda < 2) jugar(); else c.acabar(fallos); }); } } }, s); bandeja.append(b); }
    };
    c.tarjeta(h("p", { class: "sobre" }, `${c.titulo}. Lámina ${ronda + 1} de 2`), h("p", {}, c.ayuda), h("div", { style: "display:grid;grid-template-columns:1fr 1fr;gap:12px" }, h("div", {}, h("b", {}, "Modelo"), m), h("div", {}, h("b", {}, "Tu copia"), copia)), bandeja); poner();
  };
  jugar(); return { fin };
}
function foroptero(c: Contexto): EnMarcha {
  const { en, fin } = luego(), PARTES = ["El ojo derecho", "El ojo izquierdo", "Los dos a la vez"], letras = () => barajar([..."ZKSNVOHDCR"]).slice(0, 4).join(""); let fallos = 0, r = 0;
  c.camara([4.6, 1.9, -5.5], [6.8, 1.12, -6.25], 1.5);
  const jugar = () => {
    const meta = azar(18, 82), dir = Math.random() < 0.5 ? -1 : 1, L = letras(); let ya = false;
    const a = h("div", {}, L.slice(0, 2)), b = h("div", {}, L.slice(2)), rueda = h("input", { type: "range", min: 0, max: 100, step: 0.5, value: meta > 50 ? 2 : 98, class: "mv-rueda", "aria-label": "Rueda de las lentes" });
    const ver = () => { const d = (Number(rueda.value) - meta) * dir, n = Math.min(11, Math.abs(d) * (c.dificil ? 0.42 : 0.33)); a.style.filter = `blur(${(n * (d > 0 ? 1.12 : 0.92)).toFixed(2)}px)`; b.style.filter = `blur(${(n * (d > 0 ? 0.92 : 1.12)).toFixed(2)}px)`; }; rueda.addEventListener("input", ver); ver();
    const dice = h("p", { "aria-live": "polite" }, c.ayuda), listo = h("button", { class: "mv-boton", onclick: () => { if (ya) return; const d = Math.abs(Number(rueda.value) - meta); if (d <= (c.dificil ? 4 : 6)) { ya = true; c.sonido.bien(); dice.textContent = `${c.ficha.nombre}: «¡Ahora sí! Veo ${[...L].join(", ")}».`; en(1100, () => { if (++r < 3) jugar(); else c.acabar(fallos); }); } else { fallos++; c.sonido.mal(); dice.textContent = `${c.ficha.nombre}: «${d > 25 ? "Lo veo muy borroso" : "Casi… un poco más"}».`; } } }, "Así se ve bien");
    c.tarjeta(h("p", { class: "sobre" }, `${c.titulo}. ${PARTES[r]}`), h("div", { class: "mv-pantalla" }, h("div", {}, a), h("div", {}, b)), dice, rueda, listo);
  };
  jugar(); return { fin };
}
function lampara(c: Contexto): EnMarcha {
  const { en, fin } = luego(), rueda = h("input", { type: "range", min: 0, max: 100, step: 0.5, value: 4, class: "mv-rueda", "aria-label": "Enfoque" }), aro = h("div", { class: "aro" }), dice = h("p", { "aria-live": "polite" }, c.ayuda), titulo = h("p", { class: "sobre" }); let fallos = 0, r = 0, x = 0, y = 0, meta = 50, bien = 0, t = 0, mal = 0, ya = false;
  const iris: [string, Record<string, string | number>][] = Array.from({ length: 28 }, (_, i) => ["line", { x1: 150 + Math.cos(i * 0.2244) * 21, y1: 100 + Math.sin(i * 0.2244) * 21, x2: 150 + Math.cos(i * 0.2244) * 45, y2: 100 + Math.sin(i * 0.2244) * 45, stroke: i % 2 ? "#C7986A" : "#6E4A30", "stroke-width": 3, opacity: 0.6 }]);
  const ojo = dibujo("0 0 300 200", ["rect", { width: 300, height: 200, fill: "#EBC3A6" }], ["path", { d: "M18 108Q150 -28 282 100Q160 214 18 108Z", fill: "#FBF6F3" }], ["path", { d: "M30 112q24-10 40-4M34 104q20 6 34-6M268 102q-20-12-36-4", fill: "none", stroke: "#E3A29C", "stroke-width": 1.5 }], ["circle", { cx: 150, cy: 100, r: 49, fill: "#5B3B26" }], ["circle", { cx: 150, cy: 100, r: 45, fill: "#8D6242" }], ...iris, ["circle", { cx: 150, cy: 100, r: 20, fill: "#0D0705" }], ["rect", { x: 136, y: 46, width: 7, height: 108, rx: 3, fill: "#EAF8FF", opacity: 0.75 }], ["circle", { cx: 166, cy: 84, r: 6, fill: "#fff" }], ["path", { d: "M18 108Q150 -28 282 100", fill: "none", stroke: "#33201A", "stroke-width": 8, "stroke-linecap": "round" }], ...Array.from({ length: 13 }, (_, i): [string, Record<string, string | number>] => ["line", { x1: 40 + i * 18.5, y1: 78 - Math.sin((i + 1) / 14 * Math.PI) * 40, x2: 26 + i * 20.8, y2: 56 - Math.sin((i + 1) / 14 * Math.PI) * 48, stroke: "#33201A", "stroke-width": 3, "stroke-linecap": "round" }]));
  const visor = h("div", { class: "mv-ocular", role: "application", tabindex: 0, "aria-label": "Visor. Mueve el ojo con el dedo o con las flechas" }, ojo, aro); let ant: [number, number] | null = null;
  const nuevo = () => { const a = Math.random() * 6.28; x = Math.cos(a) * 95; y = Math.sin(a) * 58; meta = azar(35, 88); rueda.value = "4"; bien = 0; mal = 0; ya = false; aro.classList.remove("bien"); titulo.textContent = `${c.titulo}. Foto ${r + 1} de ${c.dificil ? 3 : 2}`; };
  visor.addEventListener("pointerdown", (e) => { ant = [e.clientX, e.clientY]; visor.setPointerCapture(e.pointerId); }); visor.addEventListener("pointermove", (e) => { if (!ant) return; x = Math.max(-140, Math.min(140, x + e.clientX - ant[0])); y = Math.max(-90, Math.min(90, y + e.clientY - ant[1])); ant = [e.clientX, e.clientY]; }); for (const k of ["pointerup", "pointercancel"]) visor.addEventListener(k, () => { ant = null; });
  visor.addEventListener("keydown", (e) => { const d = ({ ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] } as Record<string, [number, number]>)[e.key]; if (d) { x += d[0]; y += d[1]; e.preventDefault(); e.stopPropagation(); } });
  c.camara([5.7, 1.85, -4.3], [6.1, 1.12, -6.4], 1.9); nuevo(); c.tarjeta(titulo, dice, visor, h("b", {}, "Enfoque"), rueda);
  return { fin, mover(dt) {
    t += dt; if (ya) return; const vx = x + Math.sin(t * 1.4) * 6, vy = y + Math.cos(t * 1.1) * 4, n = Math.abs(Number(rueda.value) - meta), centro = Math.hypot(vx, vy) < 19, foco = n < 6;
    ojo.style.transform = `translate(${vx.toFixed(1)}px,${vy.toFixed(1)}px)`; ojo.style.filter = `blur(${Math.min(9, n * 0.26).toFixed(2)}px)`; aro.classList.toggle("bien", centro && foco); mal += dt; if (mal > 18) { mal = 0; fallos++; }
    bien = centro && foco ? bien + dt : 0; dice.textContent = centro && foco ? "¡Quieto ahí!" : centro ? "Centrado. Ahora, enfoca con la rueda." : foco ? "Enfocado. Ahora, llévalo al centro." : c.ayuda;
    if (bien > 0.7) { ya = true; c.sonido.bien(); visor.animate([{ filter: "brightness(3)" }, { filter: "none" }], 350); dice.textContent = "¡Foto hecha!"; en(900, () => { if (++r < (c.dificil ? 3 : 2)) nuevo(); else c.acabar(fallos); }); }
  } };
}
function luces(c: Contexto): EnMarcha {
  const focos = c.clinica.luces, TONOS = ["#E23B9A", "#2F9BE8", "#35B565", "#8B4FE0"], total = c.dificil ? 16 : 12, dura = c.dificil ? 1.35 : 2.1; let fallos = 0, n = 0, i = -1, queda = 1.1, cazadas = 0;
  const cuenta = h("small", {}, c.ayuda), dice = h("div", { class: "mv-dice", "aria-live": "polite" }, "¡Preparados!", cuenta); c.arriba(dice); c.camara([16.3, 1.75, 3.35], [16.3, 1.42, 0], 1.85);
  const pon = (k: number, t: string, f: number) => { const m = focos[k]!.material as THREE.MeshLambertMaterial; m.color.set(t); m.emissive.set(t).multiplyScalar(f); focos[k]!.scale.setScalar(f ? 1.3 : 1); };
  const apagar = () => { if (i >= 0) pon(i, "#FFFFFF", 0); i = -1; }, texto = (s: string) => { dice.firstChild!.textContent = s; cuenta.textContent = `${cazadas} de ${total}`; };
  return { mover(dt) { queda -= dt; if (queda > 0) return; if (i >= 0) { apagar(); fallos++; c.sonido.mal(); texto("¡Uy, se apagó!"); queda = 0.35; return; } if (n >= total) { c.acabar(Math.floor(fallos / 1.5)); queda = 99; return; } let k = i; do k = Math.floor(Math.random() * focos.length); while (k === ult); ult = i = k; n++; pon(k, alAzar(TONOS), 0.95); queda = dura - (n / total) * 0.35; },
    toque(r) { if (i < 0) return; const o = focos[i]!, d = r.ray.distanceToPoint(o.getWorldPosition(new THREE.Vector3())); if (d < 0.17) { cazadas++; c.sonido.bien(); const lado = o.position.x > 16.3 ? 1 : 0; c.el.gesto = lado ? "senalar" : "celebrar"; apagar(); texto(alAzar(["¡Bien!", "¡Rápido!", "¡Eso es!", "¡Genial!"])); queda = 0.3; } else c.sonido.toque(); }, fin() { apagar(); focos.forEach((_, k) => pon(k, "#FFFFFF", 0)); } };
}
let ult = -1;
function cordon(c: Contexto): EnMarcha {
  const g = c.clinica.cuentas, l = new Lote(), B = [["Roja", "#E0322B"], ["Azul", "#2F7FD0"], ["Verde", "#2FA558"]] as const; g.clear(); g.visible = true;
  const altoEl = 1.545 * c.el.escala, a = new THREE.Vector3(c.el.x - 0.19 * c.el.escala, altoEl, 2.4), b = new THREE.Vector3(c.yo.x + 0.46, 1.33, 2.4); l.barra(a.toArray(), b.toArray(), 0.006, "#FFFFFF"); g.add(l.malla(false));
  const bolas = barajar([0, 1, 2]).map((k, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.062, 24, 18), new THREE.MeshLambertMaterial({ color: B[k]![1] })); m.position.lerpVectors(a, b, [0.24, 0.52, 0.8][i]!); m.castShadow = true; m.userData.k = k; g.add(m); return m; });
  const total = c.dificil ? 14 : 9; let fallos = 0, n = 0, pide = -1, espera = 0.9, plazo = 0; const cuenta = h("small", {}, c.ayuda), dice = h("div", { class: "mv-dice", "aria-live": "assertive" }, "¿Listos?", cuenta); c.arriba(dice);
  c.camara([14.1, 1.75, 4.55], [14.1, 1.22, 2.4], 2.35); const di = (s: string, tinta = "") => { dice.firstChild!.textContent = s; dice.style.color = tinta; };
  return { mover(dt, t) {
    bolas.forEach((m) => { m.position.y = THREE.MathUtils.lerp(a.y, b.y, (a.x - m.position.x) / (a.x - b.x)) + Math.sin(t * 2.2 + m.position.x) * 0.006; m.scale.setScalar(m.scale.x + (1 - m.scale.x) * Math.min(1, dt * 6)); });
    if (espera > 0) { espera -= dt; if (espera <= 0) { if (n >= total) { c.acabar(fallos); espera = 99; return; } let k = pide; while (k === pide) k = Math.floor(Math.random() * 3); pide = k; n++; plazo = c.dificil ? 2.2 : 5; di(`¡${B[k]![0]}!`, c.dificil ? "" : B[k]![1]); cuenta.textContent = `${n} de ${total}`; } return; }
    plazo -= dt; if (plazo < 0) { fallos++; c.sonido.mal(); di("¡Más rápido!"); espera = 0.6; }
  }, toque(r) { if (espera > 0) return; let mejor: THREE.Mesh | null = null, d = 0.17; for (const m of bolas) { const q = r.ray.distanceToPoint(m.getWorldPosition(new THREE.Vector3())); if (q < d) { d = q; mejor = m; } } if (!mejor) return; if (mejor.userData.k === pide) { mejor.scale.setScalar(1.7); c.sonido.bien(); di(alAzar(["¡Muy bien!", "¡Eso es!", "¡Perfecto!"])); espera = c.dificil ? 0.3 : 0.5; } else { fallos++; c.sonido.mal(); } }, fin() { g.visible = false; g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); g.clear(); } };
}
function pelota(c: Contexto): EnMarcha {
  const { en, fin } = luego(), palabras = c.dificil ? ["AUGE", "VISTA", "LUPAS"] : ["LUZ", "AUGE", "VISTA"], cuerda = c.clinica.colgantes[0]!, bola = c.clinica.letras, mapa0 = (bola.material as THREE.MeshLambertMaterial).map!; let fallos = 0, r = 0, i = 0, puestos: { l: string; u: number; v: number }[] = [], t0 = 0, parada = false;
  cuerda.userData.libre = true; bola.scale.setScalar(2.7); c.camara([12.9, 1.42, -0.75], [12.9, 1.36, -2.7]);
  const fila = h("div", { class: "mv-letras" }), dice = h("div", { class: "mv-dice" }, h("small", { style: "margin-bottom:8px" }, c.ayuda), fila); c.arriba(dice);
  const pinta = () => fila.replaceChildren(...[...palabras[r]!].map((l, k) => h("span", { class: k < i ? "ya" : k === i ? "toca" : "" }, l)));
  const preparar = () => {
    const w = palabras[r]!, extra = barajar([..."BCFHKNOPRXYQ"].filter((l) => !w.includes(l))).slice(0, 9 - w.length), sitios = Array.from({ length: 9 }, (_, k) => ({ u: 0.25 + ((k % 3) - 1) * 0.105 * (Math.floor(k / 3) === 1 ? 1.08 : 0.98), v: 0.5 + (Math.floor(k / 3) - 1) * 0.175 })); puestos = barajar([...w, ...extra]).map((l, k) => ({ l, ...sitios[k]! })); bola.userData.puestos = puestos; i = 0; pinta();
    const m = bola.material as THREE.MeshLambertMaterial; if (m.map !== mapa0) m.map?.dispose(); m.map = lienzo(1024, 512, (x) => { x.fillStyle = "#FDFDFB"; x.fillRect(0, 0, 1024, 512); x.fillStyle = "#C2273A"; x.textAlign = "center"; x.textBaseline = "middle"; for (const p of puestos) { x.save(); x.translate(p.u * 1024, (1 - p.v) * 512); x.font = "700 66px Arial, sans-serif"; x.fillText(p.l, 0, 0); x.restore(); } }); m.needsUpdate = true;
  }; preparar();
  return { mover(_, t) { t0 = t; const a = (c.dificil ? 0.3 : 0.2) * Math.min(1, r * 0.35 + 0.5); cuerda.rotation.z = Math.sin(t0 * (c.dificil ? 1.9 : 1.45)) * a; cuerda.rotation.x = Math.sin(t0 * 0.9) * 0.05; },
    toque(ray) { if (parada) return; const q = ray.intersectObject(bola)[0]?.uv; if (!q) return; const p = puestos.map((s) => ({ s, d: Math.hypot((s.u - q.x) * 2, s.v - q.y) })).sort((a, b) => a.d - b.d)[0]!; if (p.d > 0.13) return; if (p.s.l === palabras[r]![i]) { i++; c.sonido.bien(); pinta(); if (i === palabras[r]!.length) { parada = true; en(650, () => { parada = false; if (++r < palabras.length) preparar(); else c.acabar(fallos); }); } } else { fallos++; c.sonido.mal(); } },
    fin() { fin(); cuerda.userData.libre = false; bola.scale.setScalar(1); const m = bola.material as THREE.MeshLambertMaterial; if (m.map !== mapa0) { m.map?.dispose(); m.map = mapa0; m.needsUpdate = true; } } };
}
function barra(c: Contexto): EnMarcha {
  const x0 = 12.2, x1 = 14.95, dura = c.dificil ? 17 : 15; let fallos = 0, x = x0, lado = 0, vel = 0, viento = 0, cambia = 0, espera = 1.1, fin = false, empuje = 0;
  const cuenta = h("small", {}, c.ayuda), dice = h("div", { class: "mv-dice", "aria-live": "polite" }, "¡Arriba!", cuenta), avance = h("i"); c.arriba(dice, h("div", { class: "mv-barra", style: "width:200px;height:9px;background:#fff" }, avance));
  const pulsa = (s: number) => { empuje = s; c.sonido.toque(); }, boton = (s: number) => { const b = h("button", { "aria-label": s < 0 ? "Enderezar hacia la izquierda" : "Enderezar hacia la derecha" }, s < 0 ? icono.izquierda() : icono.derecha()); b.addEventListener("pointerdown", (e) => { e.preventDefault(); pulsa(s); }); b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") pulsa(s); }); return b; };
  c.suelta(h("div", { class: "mv-flechas" }, boton(-1), boton(1))); c.camara([17.2, 1.95, 5.75], [13.6, 0.95, 5.75]);
  const tecla = (e: KeyboardEvent) => { if (e.key === "ArrowLeft") pulsa(-1); if (e.key === "ArrowRight") pulsa(1); }; addEventListener("keydown", tecla); c.el.altura = 0.13 / c.el.escala; c.el.poner(x0, 5.75, Math.PI / 2);
  const di = (s: string) => { if (dice.firstChild!.textContent !== s) dice.firstChild!.textContent = s; };
  return { mover(dt) {
    if (fin) return; if (espera > 0) { espera -= dt; c.el.velocidad = 0; if (espera <= 0) { di("¡Despacio!"); cuenta.textContent = "Mira al frente y mantén el equilibrio."; } return; }
    cambia -= dt; if (cambia < 0) { cambia = azar(1.1, 2.1); viento = (Math.random() < 0.5 ? -1 : 1) * azar(0.35, c.dificil ? 0.95 : 0.7); }
    vel += (viento + lado * 1.15) * dt; if (empuje) { vel += empuje * 0.75; empuje = 0; } vel *= 1 - 0.9 * dt; lado += vel * dt; x += ((x1 - x0) / dura) * dt; avance.style.width = `${((x - x0) / (x1 - x0)) * 100}%`;
    // De frente a la cámara: la izquierda de la pantalla es la calle (z positiva)
    c.el.inclina = -lado * 0.42; c.el.velocidad = 0.5; c.el.poner(x, 5.75, Math.PI / 2); di(Math.abs(lado) > 0.62 ? "¡Cuidado!" : "¡Muy bien!");
    if (Math.abs(lado) > 1) { fallos++; c.sonido.mal(); lado = vel = 0; espera = 1; di("¡Arriba otra vez!"); }
    if (x >= x1) { fin = true; c.el.velocidad = 0; c.el.inclina = 0; c.acabar(fallos); }
  }, fin() { removeEventListener("keydown", tecla); c.el.altura = 0; c.el.inclina = 0; c.el.velocidad = 0; c.el.poner(15.4, 5.2); } };
}
export const JUGAR: Record<Reto, (c: Contexto) => EnMarcha> = { ficha, figuras, foroptero, lampara, luces, cordon, pelota, barra };
