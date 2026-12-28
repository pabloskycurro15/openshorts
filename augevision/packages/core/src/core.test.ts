import { expect, test } from "vitest";
import { altaPaciente, cumplimiento, describirFrecuencia, dias, diaSemana, fechaClinica, iris, previstas, situacionHoy, sumarDias, tratamiento, errores, type Pauta, type Plan } from "./index";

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
