import { expect, test } from "vitest";
import { diasCompletos, esPremio, horaCorta, LISTA_PREMIOS, moverHora, proximosAvisos, siguientePremio, ETAPAS, etapa, fuerza, mascota, mesDe, nombreMes, racha, apartados, aSlug, bloques, coincide, contenido, cuestionario, datosClinica, enlaceTelefono, fragmento, momentoClinica, peticionCita, reloj, altaPaciente, cumplimiento, describirFrecuencia, dias, diaSemana, fechaClinica, iris, modoPractica, previstas, situacionHoy, sumarDias, tratamiento, errores, type Pauta, type Plan } from "./index";

const plan = (x: Partial<Plan> = {}): Plan => ({ id: "t", estado: "activo", fecha_inicio: "2026-03-02", fecha_fin: null, pausas: [], ...x });
const pauta = (x: Partial<Pauta> = {}): Pauta => ({ id: "e", tratamiento_id: "t", dias_semana: [1, 3, 5], veces_dia: 2, desde: "2026-03-02", retirado_en: null, ...x });

test("usa la fecha de la clínica, no la del dispositivo ni UTC", () => {
  expect(fechaClinica("2026-06-30T22:30:00Z")).toBe("2026-07-01");
  expect(fechaClinica("2026-12-31T22:30:00Z")).toBe("2026-12-31");
});
test("suma días a través del cambio de hora y de año", () => {
  expect(sumarDias("2026-03-28", 2)).toBe("2026-03-30");
  expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
  expect(diaSemana("2026-03-02")).toBe(1);
  expect(diaSemana("2026-03-08")).toBe(7);
});
test("solo exige los días pautados, dentro del plan", () => {
  expect(previstas(pauta(), plan(), "2026-03-02")).toBe(2);
  expect(previstas(pauta(), plan(), "2026-03-03")).toBe(0);
  expect(previstas(pauta(), plan({ fecha_fin: "2026-03-03" }), "2026-03-04")).toBe(0);
  expect(previstas(pauta({ desde: "2026-03-05" }), plan(), "2026-03-04")).toBe(0);
  expect(previstas(pauta({ retirado_en: "2026-03-04T10:00:00Z" }), plan(), "2026-03-04")).toBe(0);
  expect(previstas(pauta(), plan({ estado: "borrador" }), "2026-03-02")).toBe(0);
  expect(previstas(pauta(), undefined, "2026-03-02")).toBe(0);
});
test("los días en pausa no cuentan como incumplidos", () => {
  const p = plan({ pausas: [{ desde: "2026-03-04", hasta: "2026-03-06" }] });
  expect(previstas(pauta(), p, "2026-03-04")).toBe(0);
  expect(previstas(pauta(), p, "2026-03-06")).toBe(2);
  expect(previstas(pauta(), plan({ pausas: [{ desde: "2026-03-04", hasta: null }] }), "2026-04-01")).toBe(0);
});
test("el cumplimiento no compensa un día con otro", () => {
  const h = [1, 2, 3, 4].map(() => ({ ejercicio_id: "e", fecha: "2026-03-02" }));
  const ds = dias([pauta()], [plan()], h, "2026-03-02", "2026-03-04");
  expect(ds.map((d) => d.previstas)).toEqual([2, 0, 2]);
  expect(cumplimiento(ds)).toBe(50);
  expect(cumplimiento([])).toBeNull();
});
test("situación de hoy", () => {
  const h = { ejercicio_id: "e", fecha: "2026-03-02" };
  expect(situacionHoy(pauta(), plan(), [h], "2026-03-02")).toEqual({ total: 2, hecho: 1, situacion: "pendiente" });
  expect(situacionHoy(pauta(), plan(), [h, h], "2026-03-02").situacion).toBe("hecho");
  expect(situacionHoy(pauta(), plan({ estado: "pausado" }), [], "2026-03-02").situacion).toBe("descanso");
});
test("describe la frecuencia en español", () => {
  expect(describirFrecuencia([1, 2, 3, 4, 5, 6, 7], 1)).toBe("Una vez al día");
  expect(describirFrecuencia([5, 1, 3], 2)).toBe("2 veces al día: lunes, miércoles y viernes");
  expect(describirFrecuencia([1, 2, 3, 4, 5], 1)).toBe("Una vez al día, de lunes a viernes");
});
test("el iris es determinista y se ilumina con el progreso", () => {
  expect(iris({ lado: 100 })).toEqual(iris({ lado: 100 }));
  expect(iris({ lado: 100, progreso: 0 }).every((t) => !t.encendido)).toBe(true);
  expect(iris({ lado: 100, progreso: 1 }).every((t) => t.encendido)).toBe(true);
});
test("valida el alta y el tratamiento", () => {
  const alta = { nombre: "Ana", apellidos: "Ruiz", correo: " ANA@Ejemplo.es ", clave: "unaclavelarga1", titular: "adulto", privacidad: true };
  expect(altaPaciente.parse(alta).correo).toBe("ana@ejemplo.es");
  expect(altaPaciente.safeParse({ ...alta, privacidad: false }).success).toBe(false);
  expect(altaPaciente.safeParse({ ...alta, clave: "corta1" }).success).toBe(false);
  const r = tratamiento.safeParse({ paciente_id: crypto.randomUUID(), titulo: "x", fecha_inicio: "2026-02-02", fecha_fin: "2026-02-01", asignar: false, ejercicios: [] });
  expect(errores(r.error!)).toHaveProperty("ejercicios");
});
test("lee el marcado de los contenidos sin interpretar HTML", () => {
  const b = bloques("Hola\n\n## Tipos\r\n- Uno\n- Dos\n> Ojo\n### Detalle\n<script>alert(1)</script>");
  expect(b).toEqual([{ t: "texto", x: "Hola" }, { t: "titulo", x: "Tipos" }, { t: "lista", items: ["Uno", "Dos"] }, { t: "aviso", x: "Ojo" }, { t: "subtitulo", x: "Detalle" }, { t: "texto", x: "<script>alert(1)</script>" }]);
  expect(apartados("Intro\n## A\nx\n## B").map((a) => a.titulo)).toEqual([null, "A", "B"]);
  expect(cuestionario("> Consulta\n## Lejos\n- Borroso\n## Cerca\n- Dolor\n- Doble")).toEqual({ grupos: [{ titulo: "Lejos", opciones: ["Borroso"] }, { titulo: "Cerca", opciones: ["Dolor", "Doble"] }], orientacion: "Consulta", total: 3 });
});
test("busca sin acentos y muestra dónde aparece", () => {
  expect(coincide("Ambliopía u ojo vago", "OJO ambliopia")).toBe(true);
  expect(coincide("Ambliopía", "estrabismo")).toBe(false);
  expect(fragmento(`${"a ".repeat(60)}La visión binocular mejora. ${"b ".repeat(90)}`, "vision")).toMatch(/^…a.*visión binocular.*…$/);
  expect(aSlug("¿Qué es la miopía?")).toBe("que-es-la-miopia");
});
test("valida contenidos, contacto y citas", () => {
  const c = { seccion: "blog", titulo: "x", resumen: "", cuerpo: "", imagen: "", orden: "10", publicado: true };
  expect(contenido.parse(c)).toMatchObject({ imagen: null, orden: 10 });
  expect(contenido.safeParse({ ...c, imagen: "../../etc/passwd" }).success).toBe(false);
  expect(contenido.safeParse({ ...c, seccion: "cuestionarios" }).success).toBe(false);
  expect(contenido.safeParse({ ...c, seccion: "cuestionarios", cuerpo: "- a\n- a" }).success).toBe(false);
  const d = { direccion: "Calle 1", telefono: "951 00 00 00", movil: "", correo: "a@b.es", web: "", facebook: "", instagram: "", mapa: "" };
  expect(datosClinica.parse(d).movil).toBeNull();
  expect(datosClinica.safeParse({ ...d, web: "javascript:alert(1)" }).success).toBe(false);
  expect(peticionCita.safeParse({ motivo: "examen", franja: "tarde", telefono: "600", comentario: "" }).success).toBe(false);
  expect(enlaceTelefono("+34 951 35 19 64")).toBe("tel:+34951351964");
});
test("la hora de una cita es la de la clínica, en verano y en invierno", () => {
  expect(momentoClinica("2026-07-01T10:30")?.toISOString()).toBe("2026-07-01T08:30:00.000Z");
  expect(momentoClinica("2026-12-28T10:30")?.toISOString()).toBe("2026-12-28T09:30:00.000Z");
  expect(momentoClinica("2026-03-29T03:15")?.toISOString()).toBe("2026-03-29T01:15:00.000Z");
  expect(momentoClinica("mañana")).toBeNull();
});
test("con una repetición se cronometra y con más se cuentan", () => {
  expect(modoPractica({ repeticiones: 1 })).toBe("tiempo");
  expect(modoPractica({ repeticiones: 10 })).toBe("repeticiones");
  expect([reloj(300), reloj(59.2), reloj(5), reloj(-1)]).toEqual(["5:00", "1:00", "0:05", "0:00"]);
});
test("la racha cuenta días completos, salta los de descanso y no castiga el día en curso", () => {
  const d = (previstas: number, hechas: number) => ({ fecha: "", previstas, hechas });
  expect(racha([d(2, 1), d(2, 2), d(0, 0), d(1, 1), d(3, 0)])).toBe(2);
  expect(racha([d(1, 1), d(1, 0), d(1, 1)])).toBe(1);
  expect(racha([d(1, 1), d(1, 0), d(0, 0)])).toBe(0);
  expect([mesDe("2026-12-28"), mesDe("2026-12-31", 1), mesDe("2026-01-15", -1), nombreMes("2026-12-01")]).toEqual(["2026-12-01", "2027-01-01", "2025-12-01", "Diciembre de 2026"]);
});
test("la mascota gana fuerza con cada día completo y baja una etapa, no a cero, si se salta uno", () => {
  const d = (previstas: number, hechas: number) => ({ fecha: "", previstas, hechas }), bien = (n: number) => Array.from({ length: n }, () => d(2, 2)), hoy = d(2, 0);
  expect([0, 1, 2, 3, 6, 11, 17, 90].map(etapa)).toEqual([0, 1, 1, 2, 3, 4, 5, 5]);
  expect(fuerza([...bien(4), d(0, 0), d(2, 1), hoy])).toBe(4); // Descanso, a medias y el día en curso no cuentan.
  expect(fuerza([...bien(12), d(2, 0), hoy])).toBe(ETAPAS[3].dias); // De «Con capa» a «En forma».
  expect(fuerza([d(1, 1), d(1, 0), d(1, 0), hoy])).toBe(0);
  expect(mascota([...bien(10), hoy])).toMatchObject({ etapa: 3, racha: 10, faltan: 1, estrena: "estrena la capa", subeHoy: false });
  expect(mascota(bien(11))).toMatchObject({ etapa: 4, faltan: 6, parte: 0, subeHoy: true });
  expect(mascota(bien(40))).toMatchObject({ etapa: 5, faltan: 0, parte: 1, subeHoy: false });
  expect(mascota([])).toMatchObject({ etapa: 0, racha: 0, faltan: 1, subeHoy: false });
});
test("los premios de Auge se ganan con días completos y no se pierden", () => {
  const d = (previstas: number, hechas: number) => ({ fecha: "2026-03-02", previstas, hechas });
  expect(diasCompletos([d(2, 2), d(2, 1), d(0, 0), d(0, 1), d(1, 2), d(2, 0)])).toBe(2);
  expect(LISTA_PREMIOS.map((p) => p.dias)).toEqual([...LISTA_PREMIOS.map((p) => p.dias)].sort((a, b) => a - b));
  expect(siguientePremio(0)!.id).toBe("gorra");
  expect(siguientePremio(2)!.id).toBe("mar");
  expect(siguientePremio(60)).toBeNull();
  expect([esPremio("gorra", "accesorio"), esPremio("gorra", "color"), esPremio("toString", "color"), esPremio(null, "color")]).toEqual([true, false, false, false]);
});
test("el recordatorio avisa solo los días con ejercicios por hacer, a la hora del móvil", () => {
  const dia = (n: number, previstas: number, hechas = 0) => ({ fecha: `2026-03-0${n}`, previstas, hechas }), ahora = new Date(2026, 2, 2, 17, 0);
  const semana = [dia(2, 2), dia(3, 0), dia(4, 1), dia(5, 1)], cuando = (...a: Parameters<typeof proximosAvisos>) => proximosAvisos(...a).map((x) => `${x.paciente} ${x.cuando.getDate()} ${x.cuando.getHours()}:${x.cuando.getMinutes()}`);
  expect(cuando([{ paciente: "a", hora: "18:30:00", dias: semana }], ahora)).toEqual(["a 2 18:30", "a 4 18:30", "a 5 18:30"]);
  // La hora de hoy ya ha pasado, o ya está todo hecho.
  expect(cuando([{ paciente: "a", hora: "09:00:00", dias: semana }], ahora)).toEqual(["a 4 9:0", "a 5 9:0"]);
  expect(cuando([{ paciente: "a", hora: "18:30:00", dias: [dia(2, 2, 2), dia(4, 1)] }], ahora)).toEqual(["a 4 18:30"]);
  expect(cuando([{ paciente: "a", hora: null, dias: semana }], ahora)).toEqual([]);
  // Dos hermanos: en orden, sin repetir el aviso si coincide la hora y con un tope.
  expect(cuando([{ paciente: "a", hora: "20:00:00", dias: semana }, { paciente: "b", hora: "19:00:00", dias: [dia(2, 1)] }], ahora)).toEqual(["b 2 19:0", "a 2 20:0", "a 4 20:0", "a 5 20:0"]);
  expect(cuando([{ paciente: "a", hora: "20:00:00", dias: semana }, { paciente: "b", hora: "20:00:00", dias: semana }], ahora)).toHaveLength(3);
  expect(cuando([{ paciente: "a", hora: "20:00:00", dias: semana }], ahora, 2)).toEqual(["a 2 20:0", "a 4 20:0"]);
});
test("la hora del recordatorio da la vuelta y no admite cosas raras", () => {
  expect(horaCorta("18:30:00")).toBe("18:30");
  expect([horaCorta(null), horaCorta("25:00"), horaCorta("ab")]).toEqual([null, null, null]);
  expect(moverHora("23:45", 1, 0)).toBe("00:45");
  expect(moverHora("00:00", -1, -15)).toBe("23:45");
});
