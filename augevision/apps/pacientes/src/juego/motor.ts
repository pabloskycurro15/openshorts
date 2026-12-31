// «Misión Visión»: une la clínica, los personajes y las pruebas. No usa red ni guarda nada: al cerrar, desaparece.
import * as THREE from "three";
import { levantar, NOMBRE_SALA, pisada, PISO, plantaEn, type Imagenes, type Planta, type Punto } from "./clinica";
import { FAMILIAR, FICHAS, LISTA_RETOS, PACIENTES, PASOS, RETOS, SABIAS, type Paciente, type Reto } from "./datos";
import { alAzar, barajar, estrella, h, icono, Sonido } from "./dom";
import { ESTILO } from "./estilo";
import { EQUIPO, Persona, type Quien } from "./personas";
import { vaciar } from "./piezas";
import { JUGAR, type EnMarcha } from "./retos";

export type Opciones = { logo: string; simbolo: string; equipo: string; salir: () => void };
export type Juego = { parar: () => void; /** Para las pruebas automáticas. */ estado: () => Record<string, unknown> };
const cargar = (src: string) => new Promise<HTMLImageElement>((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error("imagen")); i.src = src; });
/** El símbolo de la marca en blanco, para bordados, rótulo y pantallas. */
function enBlanco(im: HTMLImageElement) { const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; const p = c.getContext("2d")!; p.drawImage(im, 0, 0); const d = p.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = Math.min(d.data[i + 3]!, (255 - Math.min(d.data[i]!, d.data[i + 1]!, d.data[i + 2]!)) * 2); d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; } p.putImageData(d, 0, 0); return c; }
/** Alguien que anda por la clínica. */
class Ente { planta: Planta = 0; ruta: Punto[] = []; fijo = false; llega?: () => void; atasco = 0; constructor(readonly p: Persona, readonly corre = 1.7) {} get punto(): Punto { return [this.p.x, this.p.z, this.planta]; } }
const QUIENES = Object.keys(FICHAS) as Quien[];

export async function iniciar(caja: HTMLElement, o: Opciones): Promise<Juego> {
  let parado = false; const quitar: (() => void)[] = [], raiz = h("div", { class: "mv" }), estilo = h("style", {}, ESTILO), carga = h("div", { class: "mv-carga", role: "status" }, "Abriendo la clínica…"); raiz.append(estilo, carga); caja.append(raiz);
  const oye = (en: EventTarget, que: string, f: (e: never) => void, op?: AddEventListenerOptions) => { en.addEventListener(que, f as EventListener, op); quitar.push(() => en.removeEventListener(que, f as EventListener, op)); };
  const fuera: Juego = { parar() { parado = true; quitar.splice(0).forEach((f) => f()); raiz.remove(); }, estado: () => ({}) };
  let r: THREE.WebGLRenderer; const lona = h("canvas", { class: "mv-3d", "aria-label": "Clínica Augevisión en tres dimensiones", tabindex: 0 });
  try { r = new THREE.WebGLRenderer({ canvas: lona, antialias: true, powerPreference: "high-performance" }); }
  catch { carga.replaceChildren(h("div", { style: "text-align:center;padding:24px" }, h("p", {}, "Este dispositivo no puede mostrar el juego en 3D."), h("button", { class: "mv-boton", onclick: o.salir }, "Volver"))); return fuera; }
  quitar.push(() => { r.dispose(); r.forceContextLoss(); });
  const [logo, simbolo, equipo] = await Promise.all([o.logo, o.simbolo, o.equipo].map(cargar)); await (document.fonts?.ready ?? null); if (parado) return fuera;
  const im: Imagenes = { logo: logo!, simbolo: simbolo!, blanco: enBlanco(simbolo!), equipo: equipo! };
  // Escena ------------------------------------------------------------------
  const escena = new THREE.Scene(); escena.background = new THREE.Color("#BFE0EE"); escena.fog = new THREE.Fog("#BFE0EE", 26, 60);
  const sol = new THREE.DirectionalLight("#FFF6E8", 1.5); sol.castShadow = true; sol.shadow.mapSize.set(1024, 1024); Object.assign(sol.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 }); sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.03;
  escena.add(new THREE.HemisphereLight("#FFFFFF", "#D8CBD6", 2.3), sol, sol.target); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const k = levantar(im); escena.add(k.raiz); quitar.push(() => vaciar(escena));
  const gente = Object.fromEntries(QUIENES.map((q) => [q, new Ente(new Persona(EQUIPO[q], im.blanco), 2.5)])) as Record<Quien, Ente>; for (const e of Object.values(gente)) escena.add(e.p.raiz);
  const aro = new THREE.Group(); { const a = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.04, 8, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#9A2F92" })), f = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.26, 20).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: "#9A2F92" })); a.position.y = 0.04; aro.add(a, f); aro.visible = false; escena.add(aro); }
  const flecha = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 4).rotateX(Math.PI / 2).scale(1, 0.25, 1), new THREE.MeshBasicMaterial({ color: "#34657F" })); flecha.visible = false; escena.add(flecha);
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 90), mira = new THREE.Vector3(8, 2.6, 7), sonido = new Sonido(); quitar.push(() => sonido.cerrar());
  let nitidez = Math.min(devicePixelRatio || 1, 2), ancho = 1, alto = 1;
  const medir = () => { ancho = raiz.clientWidth || 1; alto = raiz.clientHeight || 1; r.setPixelRatio(nitidez); r.setSize(ancho, alto, false); cam.aspect = ancho / alto; cam.updateProjectionMatrix(); };
  // Retratos de cada personaje, hechos con el propio 3D
  const retratar = (p: Persona) => { const e = new THREE.Scene(), l = new THREE.DirectionalLight("#fff", 1.4), c = new THREE.PerspectiveCamera(24, 1, 0.1, 9), padre = p.raiz.parent, pos = p.raiz.position.clone(), giro = p.raiz.rotation.y, s = p.escala; l.position.set(1, 2, 3); e.add(new THREE.HemisphereLight("#fff", "#E8D8E6", 2.4), l, p.raiz); p.raiz.position.set(0, 0, 0); p.raiz.rotation.y = 0.12; p.mover(0.016); r.shadowMap.enabled = false; r.setPixelRatio(1); r.setSize(192, 192, false); c.aspect = 1; c.updateProjectionMatrix(); c.position.set(0, 1.5 * s, 1.72); c.lookAt(0, 1.485 * s, 0); r.setClearColor(0, 0); r.render(e, c); const url = lona.toDataURL("image/png"); r.shadowMap.enabled = true; padre?.add(p.raiz); p.raiz.position.copy(pos); p.raiz.rotation.y = giro; return url; };
  const caras = Object.fromEntries(QUIENES.map((q) => [q, retratar(gente[q].p)])) as Record<Quien, string>; medir(); raiz.prepend(lona); if (typeof ResizeObserver !== "undefined") { const ob = new ResizeObserver(medir); ob.observe(raiz); quitar.push(() => ob.disconnect()); }

  // Estado ------------------------------------------------------------------
  let yo: Ente = gente.esther, quien: Quien = "esther", visita: Ente | null = null, visitaCara = "", modo: "portada" | "anda" | "charla" | "reto" | "fin" = "portada", libre = false, paso = 0, giroCam = 0, zoom = 1, enReto: EnMarcha | null = null, retoActual: Reto | null = null, toma: { desde: THREE.Vector3; a: THREE.Vector3; ancho?: number } | null = null, corte = true, total = 0, reloj = 0, cerca = false, salaVista = "", dibujos = 0;
  const saliendo: Ente[] = [], teclas = new Set<string>(), palo = { x: 0, y: 0 }, notas: number[] = [];
  const acompana = new Ente(new Persona(FAMILIAR)); acompana.p.raiz.visible = false; escena.add(acompana.p.raiz); let sabias = barajar(SABIAS);
  const situar = (e: Ente, x: number, z: number, planta: Planta, giro?: number) => { e.planta = planta; e.ruta = []; e.llega = undefined; e.p.velocidad = 0; e.p.poner(x, z, giro); e.p.raiz.position.y = pisada(x, z, planta); };
  const aCasa = (q: Quien) => { const f = FICHAS[q]; situar(gente[q], ...(f.casa.slice(0, 2) as [number, number]), f.arriba ? 1 : 0, f.casa[2]); gente[q].p.gesto = q === "esther" ? "saludar" : q === "sagrario" ? "tableta" : "quieta"; }; QUIENES.forEach(aCasa);
  const plantaDe = (x: Reto): Planta => (RETOS[x].arriba ? 1 : 0), pareja = (x: Reto) => ({ yo: [RETOS[x].yo[0], RETOS[x].yo[1], plantaDe(x)] as Punto, el: [RETOS[x].el[0], RETOS[x].el[1], plantaDe(x)] as Punto });
  const ir = (e: Ente, a: Punto, llega?: () => void) => { e.ruta = k.suelo.camino(e.punto, a).slice(1); e.llega = llega; e.fijo = false; e.p.gesto = "quieta"; if (!e.ruta.length) { e.llega = undefined; llega?.(); } return e.ruta.length > 0; };

  // Pantallas ---------------------------------------------------------------
  const capa = h("div"); capa.style.display = "contents"; raiz.append(capa); const pon = (...n: Node[]) => capa.replaceChildren(...n);
  const foco = (n: HTMLElement) => { const b = n.querySelector<HTMLElement>(".mv-boton,.mv-carta"); b?.focus({ preventScroll: true }); return n; };
  const boton = (t: string, f: () => void, suave = false) => h("button", { class: `mv-boton${suave ? " suave" : ""}`, onclick: () => { sonido.despertar(); sonido.toque(); f(); } }, t);
  const ventana = (...n: (Node | string)[]) => { const v = h("div", { class: "mv-capa mv-centro" }, h("div", { class: "mv-tarjeta", role: "dialog", "aria-modal": "true" }, ...n)); pon(v); foco(v); };
  const mudo = () => { const b = h("button", { class: "mv-redondo", "aria-label": "Sonido", "aria-pressed": String(!sonido.mudo), onclick: () => { sonido.mudo = !sonido.mudo; b.setAttribute("aria-pressed", String(!sonido.mudo)); b.replaceChildren(sonido.mudo ? icono.mudo() : icono.sonido()); } }, sonido.mudo ? icono.mudo() : icono.sonido()); return b; };
  const mision = h("div", { class: "mv-mision", "aria-live": "polite" }), acciones = h("div", { class: "mv-acciones" }), nudo = h("i"), palanca = h("div", { class: "mv-palanca", "aria-hidden": "true" }, nudo), avisos = h("div"); raiz.append(avisos);
  const avisar = (t: string) => { avisos.replaceChildren(h("div", { class: "mv-aviso", role: "status" }, t)); const u = avisos.firstChild; setTimeout(() => u === avisos.firstChild && avisos.replaceChildren(), 1900); };
  const salirDe = () => { if (modo === "reto" && retoActual) { cerrarReto(); colocarTrasReto(); return andar(); } portada(); };
  const cabecera = () => h("div", { class: "mv-hud" }, h("button", { class: "mv-redondo", "aria-label": "Salir", onclick: salirDe }, icono.cerrar()), mision, mudo());

  function portada() {
    modo = "portada"; cerrarReto(); toma = null; corte = true; libre = false; aro.visible = false; flecha.visible = false; despedir(true); QUIENES.forEach((q, i) => { situar(gente[q], 5.95 + i * 0.97, 8.35 + (i % 3 ? 0 : 0.25), 0, 0.1 - i * 0.06); gente[q].fijo = true; gente[q].p.gesto = i === 0 || i === 3 ? "saludar" : "quieta"; });
    pon(h("div", { class: "mv-capa mv-portada" }, h("img", { class: "logo", src: o.logo, alt: "Augevisión" }), h("h1", { class: "mv-titulo" }, h("span", {}, "MISIÓN"), h("span", {}, "VISIÓN")), h("p", { class: "mv-lema" }, "Un día en Augevisión"), h("div", { class: "mv-foto" }, h("img", { src: o.equipo, alt: "Sagrario, Trinidad, Esther y Sonia, el equipo de Augevisión" })),
      h("div", { class: "mv-botones" }, boton("Jugar", presentar), boton("Paseo libre", () => elegir(), true), boton("Salir", o.salir, true))));
  }
  const tarjetas = (f?: (q: Quien) => void) => h("div", { class: "mv-equipo" }, ...QUIENES.map((q) => { const n = [h("img", { src: caras[q], alt: "" }), h("b", {}, FICHAS[q].nombre), h("i", {}, FICHAS[q].cargo), h("small", {}, FICHAS[q].hace)]; return f ? h("button", { onclick: () => { sonido.despertar(); f(q); } }, ...n) : h("div", {}, ...n); }));
  function presentar() { ventana(h("h2", {}, "Hoy llevas tú la clínica"), h("p", {}, "Eres las cuatro. Atiende a cada paciente con la persona que toca."), tarjetas(), boton("Empezar el día", () => { QUIENES.forEach(aCasa); QUIENES.forEach((q) => { gente[q].fijo = false; }); libre = false; paso = 0; total = 0; notas.length = 0; sabias = barajar(SABIAS); tomar("esther", true); giroCam = 0; empezarPaso(); })); (capa.querySelector(".mv-tarjeta") as HTMLElement).classList.add("mv-ancha"); }
  function elegir() { ventana(h("h2", {}, "¿Con quién paseas?"), tarjetas((q) => { QUIENES.forEach(aCasa); QUIENES.forEach((x) => { gente[x].fijo = false; }); libre = true; tomar(q, true); giroCam = 0; andar(); avisar(NOMBRE_SALA[k.sala(yo.p.x, yo.p.z, yo.planta)]); })); (capa.querySelector(".mv-tarjeta") as HTMLElement).classList.add("mv-ancha"); }
  function tomar(q: Quien, deGolpe = false) { if (quien !== q) { const antes = gente[quien]; antes.ruta = []; antes.p.velocidad = 0; antes.p.gesto = "quieta"; } quien = q; yo = gente[q]; yo.ruta = []; yo.p.gesto = "quieta"; corte = deGolpe || yo.p.raiz.position.distanceTo(mira) > 9; }

  // El día ------------------------------------------------------------------
  const ficha = (): Paciente => PACIENTES[PASOS[Math.min(paso, PASOS.length - 1)]!.i]!;
  function despedir(ya = false) { if (visita) { const v = visita; visita = null; if (ya) quitarA(v); else { saliendo.push(v); v.p.gesto = "saludar"; v.fijo = false; setTimeout(() => { if (parado || !saliendo.includes(v)) return; ir(v, [7.4, 9.4, 0], () => borrar(v)); }, 900); } } if (ya) { saliendo.splice(0).forEach(quitarA); acompana.p.raiz.visible = false; } }
  const quitarA = (e: Ente) => { escena.remove(e.p.raiz); vaciar(e.p.raiz); e.p.liberar(); }, borrar = (e: Ente) => { const i = saliendo.indexOf(e); if (i >= 0) { saliendo.splice(i, 1); quitarA(e); } };
  function llega(p: Paciente) { const e = new Ente(new Persona(p.aspecto), 1.75); visitaCara = retratar(e.p); medir(); escena.add(e.p.raiz); situar(e, 7.4, 9.3, 0, Math.PI); visita = e; const nino = !!p.aspecto.nino; acompana.p.raiz.visible = nino; if (nino) { situar(acompana, 8, 0.62, 0, 0); acompana.p.gesto = "sentada"; acompana.fijo = true; } }
  function empezarPaso() {
    const s = PASOS[paso]!, R = RETOS[s.reto]; if (s.primero) { despedir(); llega(ficha()); } const cambia = quien !== R.quien; tomar(R.quien, paso === 0); const v = visita!;
    const sigue = () => { andar(); ir(v, pareja(s.reto).el, () => { v.p.mirarA(R.yo[0], R.yo[1]); }); };
    if (!cambia && !s.primero) return sigue();
    modo = "charla"; const p = ficha();
    ventana(...(cambia || paso === 0 ? [h("div", { class: "mv-fila" }, h("img", { src: caras[quien], alt: "" }), h("div", {}, h("p", { class: "sobre" }, "Ahora eres"), h("h2", {}, FICHAS[quien].nombre), h("p", {}, FICHAS[quien].cargo)))] : []), ...(s.primero ? [h("div", { class: "mv-fila" }, h("img", { src: visitaCara, alt: "" }), h("div", {}, h("p", { class: "sobre" }, "Paciente nuevo"), h("h2", {}, `${p.nombre}, ${p.edad} años`), h("p", {}, `${p.motivo}.`)))] : []), h("p", {}, `${R.pide(p.nombre)}.`), boton("Vamos", sigue));
  }
  const objetivo = (): Reto | null => { if (!libre) return PASOS[paso]?.reto ?? null; const m = LISTA_RETOS.filter((x) => RETOS[x].quien === quien).map((x) => ({ x, d: Math.hypot(yo.p.x - RETOS[x].yo[0], yo.p.z - RETOS[x].yo[1]) + (plantaDe(x) === yo.planta ? 0 : 50) })).sort((a, b) => a.d - b.d)[0]; return m && m.d < 1.5 ? m.x : null; };
  function pintarMision() {
    if (libre) mision.replaceChildren(h("img", { src: caras[quien], alt: "" }), h("div", {}, h("b", {}, FICHAS[quien].nombre), h("span", {}, NOMBRE_SALA[k.sala(yo.p.x, yo.p.z, yo.planta)])));
    else { const R = RETOS[PASOS[paso]!.reto]; const b = h("i"); b.style.width = `${(paso / PASOS.length) * 100}%`; mision.replaceChildren(h("img", { src: caras[quien], alt: "" }), h("div", { style: "flex:1;min-width:0" }, h("b", {}, R.pide(ficha().nombre)), h("span", {}, R.arriba && yo.planta === 0 ? "Sube por la escalera" : !R.arriba && yo.planta ? "Baja por la escalera" : `Eres ${FICHAS[quien].nombre}, ${FICHAS[quien].cargo.toLowerCase()}`), h("div", { class: "mv-barra", role: "progressbar", "aria-valuenow": paso, "aria-valuemax": PASOS.length, "aria-label": "Lo que llevas de día" }, b))); }
  }
  let ultimoBoton = "";
  function pintarAcciones() {
    const q = objetivo(), sitio = !!q && Math.hypot(yo.p.x - RETOS[q].yo[0], yo.p.z - RETOS[q].yo[1]) < 1.3 && plantaDe(q) === yo.planta; cerca = sitio; const clave = sitio ? `a${q}` : libre ? "nada" : yo.ruta.length ? "va" : "lleva"; if (clave === ultimoBoton) return; ultimoBoton = clave;
    acciones.replaceChildren(...(sitio ? [boton(libre ? `Practicar: ${RETOS[q!].titulo.toLowerCase()}` : "Atender", () => abrirReto(q!))] : libre ? [] : yo.ruta.length ? [boton("Parar", () => { yo.ruta = []; ultimoBoton = ""; }, true)] : [boton("Llévame", () => { ir(yo, pareja(PASOS[paso]!.reto).yo); ultimoBoton = ""; })])); if (sitio) sonido.toque();
  }
  function andar() { modo = "anda"; toma = null; ultimoBoton = ""; pintarMision(); acciones.replaceChildren(); pon(cabecera(), h("div", { class: "mv-pie" }, palanca, acciones)); }

  // Pruebas -----------------------------------------------------------------
  function abrirReto(x: Reto) {
    const R = RETOS[x], pl = plantaDe(x), dificil = !libre && PASOS[paso]!.dificil; if (libre) { despedir(true); llega(alAzar(PACIENTES)); if (visita) (visita as Ente).p.raiz.userData.i = 0; } const v = visita!, p = libre ? PACIENTES.find((q) => q.aspecto === v.p.aspecto)! : ficha();
    modo = "reto"; avisos.replaceChildren(); retoActual = x; yo.ruta = []; aro.visible = flecha.visible = false; situar(yo, R.yo[0], R.yo[1], pl, R.yo[2]); situar(v, R.el[0], R.el[1], pl, R.el[2]); yo.fijo = v.fijo = true; yo.p.gesto = R.gesto; v.p.gesto = R.suGesto;
    // Quien esté en medio se aparta
    for (const q of QUIENES) if (q !== quien && gente[q].planta === pl && Math.hypot(gente[q].p.x - R.el[0], gente[q].p.z - R.el[1]) < 1.6) aCasa(q);
    const zona = h("div", { class: "mv-reto" }), pie = h("div", { style: "display:contents" }); pintarMision(); pon(cabecera(), zona, pie); mision.replaceChildren(h("img", { src: caras[quien], alt: "" }), h("div", {}, h("b", {}, R.titulo), h("span", {}, `${FICHAS[quien].nombre} y ${p.nombre}`)));
    let hecho = false;
    enReto = JUGAR[x]({ dificil, ficha: p, el: v.p, yo: yo.p, clinica: k, escena, sonido, ayuda: R.ayuda, titulo: R.titulo,
      tarjeta: (...n) => { const t = h("div", { class: "mv-tarjeta" }, ...n); pie.replaceChildren(h("div", { class: "mv-capa mv-abajo mv-fluye" }, t)); return t; }, arriba: (...n) => { zona.replaceChildren(...n); return zona; }, suelta: (n) => pie.replaceChildren(n),
      camara: (d, a, ancho) => { toma = { desde: new THREE.Vector3(d[0], d[1] + pl * PISO, d[2]), a: new THREE.Vector3(a[0], a[1] + pl * PISO, a[2]), ancho }; corte = true; }, acabar: (f) => { if (!hecho) { hecho = true; premio(x, p, f <= 0 ? 3 : f <= 2 ? 2 : 1); } } });
  }
  function cerrarReto() { enReto?.fin?.(); enReto = null; retoActual = null; }
  function colocarTrasReto() { toma = null; corte = true; yo.fijo = false; yo.p.gesto = "quieta"; if (visita) { const v = visita; v.fijo = false; v.p.gesto = "quieta"; if (!k.suelo.cabe(v.p.x, v.p.z, v.planta)) { const c = k.suelo.camino(yo.punto, v.punto).at(-1); if (c) situar(v, c[0], c[1], c[2]); } v.p.mirarA(yo.p.x, yo.p.z); } }
  function premio(x: Reto, p: Paciente, n: number) {
    cerrarReto(); sonido.logro(); modo = "charla"; if (!libre) { total += n; notas.push(n); } yo.p.gesto = "celebrar"; if (visita && RETOS[x].suGesto !== "sentada") visita.p.gesto = "celebrar"; if (!sabias.length) sabias = barajar(SABIAS); const dato = sabias.pop()!, ultimo = !libre && PASOS[paso]!.ultimo;
    ventana(h("div", { class: "mv-estrellas", role: "img", "aria-label": `${n} de 3 estrellas` }, ...[0, 1, 2].map((i) => estrella(i < n, i))), h("h2", { style: "text-align:center" }, n === 3 ? "¡Perfecto!" : n === 2 ? "¡Muy bien!" : "¡Conseguido!"), ultimo ? h("p", { style: "text-align:center" }, `${p.nombre}: «¡Gracias, ${FICHAS[quien].nombre}! Hasta pronto».`) : "", h("div", { style: "background:#F2E6F1;border-radius:18px;padding:12px 14px" }, h("b", { class: "sobre" }, "¿Sabías que…?"), h("p", {}, dato)), boton(libre ? "Seguir paseando" : paso + 1 < PASOS.length ? "Seguir" : "Terminar el día", () => { colocarTrasReto(); if (libre) { despedir(); return andar(); } if (++paso < PASOS.length) empezarPaso(); else final(); }));
  }
  function final() {
    modo = "fin"; despedir(true); aro.visible = flecha.visible = false; const max = PASOS.length * 3; QUIENES.forEach((q, i) => { situar(gente[q], 5.7 + i * 1.05, 3.9, 0, 0); gente[q].fijo = true; gente[q].p.gesto = "celebrar"; }); toma = { desde: new THREE.Vector3(7.3, 2.5, 9.6), a: new THREE.Vector3(7.3, 1.05, 3.9), ancho: 3.9 }; corte = true; sonido.logro();
    pon(h("div", { class: "mv-capa mv-abajo mv-fluye" }, foco(h("div", { class: "mv-tarjeta", role: "dialog" }, h("p", { class: "sobre", style: "text-align:center" }, "Misión cumplida"), h("h2", { style: "text-align:center;font-size:34px" }, `${total} de ${max} estrellas`), h("p", { style: "text-align:center" }, total === max ? "¡Un día perfecto! Los cuatro pacientes se van encantados." : "Los cuatro pacientes se van contentos. ¡Gran equipo!"), h("div", { class: "mv-botones" }, boton("Jugar otra vez", presentar), boton("Salir", portada, true))))));
  }

  // Mandos ------------------------------------------------------------------
  const dedos = new Map<number, { x: number; y: number; x0: number; y0: number; t: number }>(); let pinza = 0; const rayo = new THREE.Raycaster(), apuntar = (x: number, y: number) => { const c = lona.getBoundingClientRect(); rayo.setFromCamera(new THREE.Vector2(((x - c.left) / c.width) * 2 - 1, 1 - ((y - c.top) / c.height) * 2), cam); };
  oye(lona, "pointerdown", (e: PointerEvent) => { sonido.despertar(); lona.setPointerCapture(e.pointerId); dedos.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }); if (modo === "reto") { apuntar(e.clientX, e.clientY); enReto?.toque?.(rayo); } });
  oye(lona, "pointermove", (e: PointerEvent) => { const d = dedos.get(e.pointerId); if (!d) return; if (modo === "anda") { if (dedos.size > 1) { const [a, b] = [...dedos.values()], q = Math.hypot(a!.x - b!.x, a!.y - b!.y); if (pinza) zoom = Math.max(0.62, Math.min(1.7, (zoom * pinza) / q)); pinza = q; } else giroCam -= (e.clientX - d.x) * 0.0075; } d.x = e.clientX; d.y = e.clientY; });
  const suelta = (e: PointerEvent) => { const d = dedos.get(e.pointerId); dedos.delete(e.pointerId); pinza = 0; if (!d || e.type !== "pointerup" || modo !== "anda" || performance.now() - d.t > 350 || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 9) return; apuntar(e.clientX, e.clientY); const q = rayo.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -yo.planta * PISO), new THREE.Vector3()); if (q && Math.abs(q.x - 11) < 15 && ir(yo, [q.x, q.z, yo.planta])) ultimoBoton = ""; }; oye(lona, "pointerup", suelta); oye(lona, "pointercancel", suelta);
  oye(lona, "wheel", (e: WheelEvent) => { if (modo === "anda") zoom = Math.max(0.62, Math.min(1.7, zoom * (1 + e.deltaY * 0.001))); }, { passive: true });
  let quienPalo = -1; const muevePalo = (e: PointerEvent) => { if (e.pointerId !== quienPalo) return; const c = palanca.getBoundingClientRect(); let x = (e.clientX - c.left) / 62 - 1, y = (e.clientY - c.top) / 62 - 1; const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; } palo.x = x; palo.y = y; nudo.style.transform = `translate(${x * 38}px,${y * 38}px)`; }, finPalo = () => { quienPalo = -1; palo.x = palo.y = 0; nudo.style.transform = ""; };
  oye(palanca, "pointerdown", (e: PointerEvent) => { sonido.despertar(); quienPalo = e.pointerId; palanca.setPointerCapture(e.pointerId); muevePalo(e); }); oye(palanca, "pointermove", muevePalo); for (const q of ["pointerup", "pointercancel", "lostpointercapture"]) oye(palanca, q, finPalo);
  oye(window, "keydown", (e: KeyboardEvent) => { if (modo !== "anda") return; if (/^Arrow|^[wasdqe]$/i.test(e.key)) { teclas.add(e.key.toLowerCase()); if (e.key.startsWith("Arrow")) e.preventDefault(); } if (e.key === "Enter" && cerca && !(document.activeElement instanceof HTMLButtonElement)) { const q = objetivo(); if (q) abrirReto(q); } }); oye(window, "keyup", (e: KeyboardEvent) => { teclas.delete(e.key.toLowerCase()); }); oye(window, "blur", () => { teclas.clear(); finPalo(); });
  oye(lona, "contextmenu", (e: Event) => e.preventDefault()); oye(lona, "webglcontextlost", (e: Event) => { e.preventDefault(); cancelAnimationFrame(bucle); raiz.append(h("div", { class: "mv-carga" }, h("div", { style: "text-align:center" }, h("p", {}, "El juego se ha detenido."), h("button", { class: "mv-boton", onclick: o.salir }, "Volver")))); });

  // Bucle -------------------------------------------------------------------
  function mueve(e: Ente, dt: number) {
    if (!e.p.raiz.visible) return;
    if (!e.fijo) {
      const m = e.ruta[0]; if (m) { const dx = m[0] - e.p.x, dz = m[1] - e.p.z, d = Math.hypot(dx, dz), v = e.corre * (d < 0.5 && e.ruta.length === 1 ? 0.75 : 1), s = Math.min(d, v * dt); e.p.velocidad = v; if (d > 0.001) { e.p.poner(e.p.x + (dx / d) * s, e.p.z + (dz / d) * s); e.p.girarHacia(Math.atan2(dx, dz), dt); } if (d - s < 0.02) { e.planta = m[2]; e.ruta.shift(); if (!e.ruta.length) { e.p.velocidad = 0; const f = e.llega; e.llega = undefined; f?.(); } } }
      const y = pisada(e.p.x, e.p.z, e.planta); e.p.raiz.position.y += (y - e.p.raiz.position.y) * Math.min(1, dt * 14);
    } e.p.mover(dt);
  }
  function mandar(dt: number) {
    let x = palo.x + (teclas.has("arrowright") || teclas.has("d") ? 1 : 0) - (teclas.has("arrowleft") || teclas.has("a") ? 1 : 0), y = palo.y + (teclas.has("arrowdown") || teclas.has("s") ? 1 : 0) - (teclas.has("arrowup") || teclas.has("w") ? 1 : 0); if (teclas.has("q")) giroCam -= dt * 1.8; if (teclas.has("e")) giroCam += dt * 1.8;
    let n = Math.hypot(x, y); if (n < 0.14) { if (!yo.ruta.length) yo.p.velocidad = 0; return; } if (n > 1) { x /= n; y /= n; n = 1; } yo.ruta = []; yo.llega = undefined; const v = 2.7 * n, c = Math.cos(giroCam), s = Math.sin(giroCam), dx = (x * c + y * s) / n, dz = (y * c - x * s) / n, nx = yo.p.x + dx * v * dt, nz = yo.p.z + dz * v * dt; let sx = yo.p.x, sz = yo.p.z;
    const cabe = (a: number, b: number) => k.suelo.cabe(a, b, plantaEn(a, b, yo.planta)); if (cabe(nx, sz)) sx = nx; if (cabe(sx, nz)) sz = nz; yo.p.velocidad = Math.hypot(sx - yo.p.x, sz - yo.p.z) / dt; yo.p.poner(sx, sz); yo.planta = plantaEn(sx, sz, yo.planta); yo.p.girarHacia(Math.atan2(dx, dz), dt);
  }
  let corrido = [0, 0]; const quiere = new THREE.Vector3(), aDonde = new THREE.Vector3();
  function camara(dt: number) {
    const estrecho = Math.max(0, 1 - cam.aspect);
    if (modo === "portada") { const a = Math.sin(reloj * 0.16) * 0.16; aDonde.set(7.4, 2.5 - estrecho * 1.2, 7); quiere.set(7.4 + Math.sin(a) * 9.5, 2.3, 7.6 + Math.cos(a) * (7 + estrecho * 2.6)); }
    else if (toma) { aDonde.copy(toma.a); quiere.copy(toma.desde).sub(toma.a); const l = quiere.length(); quiere.multiplyScalar(Math.max(1 + estrecho * 0.3, (toma.ancho ?? 0) / (0.933 * cam.aspect * l))).add(toma.a); }
    else { const p = yo.p.raiz.position, d = (5.4 + estrecho * 1.5) * zoom; aDonde.set(p.x, p.y + 0.95, p.z); quiere.set(p.x + Math.sin(giroCam) * d * 0.78, p.y + 0.95 + d * 0.66, p.z + Math.cos(giroCam) * d * 0.78); }
    const f = corte ? 1 : Math.min(1, dt * 7); mira.lerp(aDonde, f); cam.position.lerp(quiere, corte ? 1 : Math.min(1, dt * 5.5)); if (modo !== "portada") cam.position.z = Math.min(cam.position.z, 14.5); cam.lookAt(mira);
    // Paredes y plantas que se quitan de en medio
    // Con una tarjeta delante, la escena se centra en el hueco que queda libre
    if (dibujos % 8 === 0 || corte) { const t = toma ? capa.querySelector<HTMLElement>(".mv-abajo .mv-tarjeta") : null, w = t && ancho > alto ? t.offsetWidth / 2 : 0, y = t && ancho <= alto ? t.offsetHeight / 2 - 22 : 0; if (w !== corrido[0] || y !== corrido[1]) { corrido = [w, y]; if (w || y) cam.setViewOffset(ancho, alto, w, y, ancho, alto); else cam.clearViewOffset(); } }
    const c = cam.position, dentro = modo !== "portada", arriba = dentro && yo.planta === 1, sala = k.sala(mira.x, mira.z, arriba ? 1 : 0), calle = !arriba && mira.z > 6.9;
    const pisa = (x0: number, x1: number, z0: number, z1: number) => c.x > x0 && c.x < x1 && c.z > z0 && c.z < z1; k.alta.visible = arriba || !dentro || !(sala === "gabinete" || sala === "pasillo" || (c.y > 2.4 && (pisa(10.7, 22.3, -0.3, 7.3) || pisa(7.7, 22.3, -8.3, 0.3) || pisa(4.7, 11, -2.8, 0.3)))); k.tejado.visible = arriba || calle || !dentro; k.lados.visible = !dentro || (calle && c.x > 0.3 && c.x < 21.7);
    for (const m of k.muros) { const a = m.eje === "z" ? c.z : c.x, b = m.eje === "z" ? mira.z : mira.x, tapa = dentro && (a - m.en) * (b - m.en) < 0 && Math.abs(b - m.en) > 0.02, ob = tapa ? 0.03 : 1; m.grupo.scale.y += (ob - m.grupo.scale.y) * (corte ? 1 : Math.min(1, dt * 10)); m.grupo.visible = !(m.planta && m.grupo.scale.y < 0.08); }
    // La escalera no tapa el gabinete cuando la cámara lo mira desde recepción
    k.escalera.visible = !(sala === "gabinete" && c.z > -2.6);
    const puerta = k.muros[0]!.grupo.scale.y; k.puerta.scale.y = puerta; k.puerta.visible = puerta > 0.1;
    sol.target.position.set(mira.x, mira.y - 1, mira.z - 1); sol.position.set(mira.x + 5, mira.y + 13, mira.z + 7); corte = false;
  }
  let antes = 0, bucle = 0, lentos = 0, medidos = 0, pisadaAnt = 0;
  function cuadro(ahora: number) {
    if (parado) return; bucle = requestAnimationFrame(cuadro); const real = antes ? (ahora - antes) / 1000 : 0.016, dt = Math.min(0.05, real); antes = ahora; reloj += dt; dibujos++;
    // Si el teléfono va justo, primero menos nitidez y después sin sombras
    if (real < 0.4 && ++medidos > 20) { lentos += real > 0.036 ? 1 : -0.6; lentos = Math.max(0, lentos); if (lentos > 40) { lentos = 0; if (nitidez > 1) { nitidez = Math.max(1, nitidez - 0.5); medir(); } else if (sol.castShadow) sol.castShadow = false; else if (nitidez > 0.7) { nitidez = 0.7; medir(); } } }
    if (modo === "anda") {
      mandar(dt); const q = objetivo(); if (q && !libre) { const R = RETOS[q], pl = plantaDe(q), meta: Punto = pl === yo.planta ? [R.yo[0], R.yo[1], pl] : pl ? [1, -0.7, 0] : [4.9, -0.7, 1]; aro.visible = true; aro.position.set(meta[0], pisada(meta[0], meta[1], meta[2]), meta[1]); aro.children[1]!.position.y = 2.1 + Math.sin(reloj * 4) * 0.08; const dx = meta[0] - yo.p.x, dz = meta[1] - yo.p.z, l = Math.hypot(dx, dz); flecha.visible = l > 1.2; flecha.position.set(yo.p.x + (dx / l) * 0.62, yo.p.raiz.position.y + 0.06, yo.p.z + (dz / l) * 0.62); flecha.rotation.y = Math.atan2(dx, dz); } else aro.visible = flecha.visible = false;
      const sala = k.sala(yo.p.x, yo.p.z, yo.planta); if (sala !== salaVista) { salaVista = sala; avisar(NOMBRE_SALA[sala]); pintarMision(); } pintarAcciones(); if (yo.p.velocidad > 0.4 && reloj - pisadaAnt > 0.31) { pisadaAnt = reloj; sonido.paso(); }
    }
    enReto?.mover?.(dt, reloj); for (const e of Object.values(gente)) mueve(e, dt); if (visita) mueve(visita, dt); for (const e of [...saliendo]) mueve(e, dt); mueve(acompana, dt);
    k.puerta.userData.abrir = [yo, ...(visita ? [visita] : []), ...saliendo].some((e) => e.planta === 0 && Math.hypot(e.p.x - 7.4, e.p.z - 7) < 1.5) && modo !== "portada"; k.mover(dt, reloj); camara(dt); r.render(escena, cam);
  }
  portada(); carga.remove(); bucle = requestAnimationFrame(cuadro); quitar.push(() => cancelAnimationFrame(bucle));
  return { parar: fuera.parar, estado: () => ({ modo, inclina: visita?.p.inclina ?? 0, visita: visita && [...visita.punto, visita.ruta.length], quien, paso, total, notas: [...notas], reto: retoActual, x: yo.p.x, z: yo.p.z, y: yo.p.raiz.position.y, planta: yo.planta, ruta: yo.ruta.length, sala: salaVista, dibujos, nitidez, sombras: sol.castShadow, llamadas: r.info.render.calls, triangulos: r.info.render.triangles, proyecta: (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(cam); return [((v.x + 1) / 2) * ancho, ((1 - v.y) / 2) * alto]; }, clinica: k, luces: k.luces, tele: (x: number, z: number, p: Planta) => { situar(yo, x, z, p); corte = true; }, saltar: (n: number) => { paso = n; despedir(true); PASOS[n]!.primero || llega(ficha()); empezarPaso(); } }) };
}
