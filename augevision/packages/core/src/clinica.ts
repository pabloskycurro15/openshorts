import { z } from "zod";

/** Apartados con la información de la clínica, en el orden en que se muestran. */
export const SECCIONES = {
  optometria: { foto: "foroptero", titulo: "Optometría", corto: "Optometría", texto: "Qué es la visión, cómo se desarrolla y qué relación tiene con el aprendizaje y la postura." },
  problemas: { foto: "letras", titulo: "Problemas y síntomas", corto: "Síntomas", texto: "Signos que podrían indicar un problema visual y cómo los abordamos." },
  tratamientos: { foto: "cordon-de-brock", titulo: "Nuestros tratamientos", corto: "Tratamientos", texto: "Tras un examen optométrico completo, el tratamiento se adapta a cada persona." },
  cuestionarios: { foto: "ojo-medida", titulo: "Cuestionarios de signos", corto: "Cuestionarios", texto: "Listas de signos y síntomas para repasar antes de una evaluación. No son un diagnóstico." },
  preguntas: { foto: "ojo", titulo: "Preguntas frecuentes", corto: "Preguntas", texto: "Las dudas que más nos plantean, con su respuesta." },
  blog: { foto: "lentilla-reflejo", titulo: "Blog", corto: "Blog", texto: "Artículos sobre visión, lentes de contacto e higiene visual." },
  equipo: { foto: "equipo", titulo: "Nuestro equipo", corto: "Equipo", texto: "Tratamos todos los casos de forma global y colaboramos con otros especialistas." },
  instalaciones: { foto: "sala-de-espera", titulo: "Nuestras instalaciones", corto: "Instalaciones", texto: "Los espacios del centro de Málaga." },
} as const;
export type Seccion = keyof typeof SECCIONES;
export const seccionesOrden = Object.keys(SECCIONES) as Seccion[];
export const esSeccion = (s: string): s is Seccion => Object.hasOwn(SECCIONES, s);

export type Bloque = { t: "titulo" | "subtitulo" | "texto" | "aviso"; x: string } | { t: "lista"; items: string[] };
/** Lee el marcado por líneas: `##` título, `###` subtítulo, `-` lista, `>` destacado. Todo lo demás es texto literal. */
export function bloques(cuerpo: string): Bloque[] {
  const r: Bloque[] = [];
  for (const cruda of cuerpo.split(/\r?\n/)) {
    const l = cruda.trim(), ultimo = r.at(-1);
    if (!l) continue;
    if (l.startsWith("### ")) r.push({ t: "subtitulo", x: l.slice(4).trim() });
    else if (l.startsWith("## ")) r.push({ t: "titulo", x: l.slice(3).trim() });
    else if (l.startsWith("> ")) r.push({ t: "aviso", x: l.slice(2).trim() });
    else if (l.startsWith("- ")) { if (ultimo?.t === "lista") ultimo.items.push(l.slice(2).trim()); else r.push({ t: "lista", items: [l.slice(2).trim()] }); }
    else r.push({ t: "texto", x: l });
  }
  return r;
}
export type Apartado = { titulo: string | null; bloques: Bloque[] };
/** Agrupa los bloques en apartados, uno por cada `##`. */
export function apartados(cuerpo: string): Apartado[] {
  const r: Apartado[] = [];
  for (const b of bloques(cuerpo)) {
    if (b.t === "titulo") r.push({ titulo: b.x, bloques: [] });
    else { if (!r.length) r.push({ titulo: null, bloques: [] }); r.at(-1)!.bloques.push(b); }
  }
  return r.filter((a) => a.titulo || a.bloques.length);
}
/** Grupos de opciones de un cuestionario y la orientación de la clínica (líneas `>`). */
export function cuestionario(cuerpo: string) {
  const grupos = apartados(cuerpo).map((a) => ({ titulo: a.titulo ?? "", opciones: a.bloques.flatMap((b) => (b.t === "lista" ? b.items : [])) })).filter((g) => g.opciones.length);
  return { grupos, orientacion: bloques(cuerpo).flatMap((b) => (b.t === "aviso" ? [b.x] : [])).join(" "), total: grupos.reduce((n, g) => n + g.opciones.length, 0) };
}

const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Todas las palabras de la búsqueda, sin distinguir acentos ni mayúsculas. */
export function coincide(texto: string, busqueda: string): boolean {
  const t = plano(texto);
  return plano(busqueda).split(/\s+/).filter(Boolean).every((p) => t.includes(p));
}
/** Frase del texto donde aparece lo buscado. */
export function fragmento(cuerpo: string, busqueda: string, largo = 150): string {
  const texto = bloques(cuerpo).flatMap((b) => (b.t === "lista" ? b.items : [b.x])).join(" "), p = plano(busqueda).split(/\s+/).filter(Boolean)[0];
  // Se normaliza letra a letra para que las posiciones del texto original no se desplacen.
  const i = p ? [...texto].map((c) => plano(c)[0] ?? " ").join("").indexOf(p) : -1;
  if (i < 0) return "";
  const letras = [...texto], ini = Math.max(0, i - 50), fin = Math.min(letras.length, ini + largo);
  return `${ini ? "…" : ""}${letras.slice(ini, fin).join("").trim()}${fin < letras.length ? "…" : ""}`;
}
/** Páginas que hablan de los mismos signos que un cuestionario. */
export const CUESTIONARIO_DE: Record<string, string> = {
  "problemas/te-podemos-ayudar": "signos-visuales", "problemas/traumatismo": "traumatismo", "optometria/vision-y-aprendizaje": "aprendizaje", "optometria/vision-y-postura": "postura",
  "blog/aprende-a-ver": "test-escolar", "blog/ver-en-3d": "vision-3d",
};
export const aSlug = (s: string) => plano(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");

/** Fotografías disponibles para ilustrar contenidos (packages/core/fotos). */
export const FOTOS = {
  "foroptero": "Foróptero", "lentes-de-prueba": "Caja de lentes de prueba", "flippers": "Flippers de lentes", "fototerapia": "Equipo de fototerapia", "lentilla": "Lente de contacto junto al ojo", "lentilla-reflejo": "Lente de contacto entre los dedos",
  "lentilla-mano": "Limpieza de una lente", "ojo": "Ojo de cerca", "ojo-medida": "Ojo con medición digital", "postura": "Círculo de equilibrio", "postura-reticula": "Retícula postural", "cuaderno": "Cuaderno de formas", "letras": "Mural de letras", "letras-ambliopia": "Mural: ambliopía",
  "letras-estrabismo": "Mural: estrabismo", "cervical": "Dolor cervical", "gafas": "Gafas graduadas", "cordon-de-brock": "Cordón de Brock", "sala-de-espera": "Sala de espera", "sala-de-terapia": "Sala de terapia", "sala-amplia": "Espacio abierto", "barra-de-equilibrio": "Barra de equilibrio",
  "sala-acristalada": "Sala acristalada", "sala-de-postura": "Zona postural", "mesa-de-trabajo": "Mesa de trabajo", "fachada": "Fachada", "equipo": "El equipo", "equipo-1": "Equipo: retrato 1", "equipo-2": "Equipo: retrato 2", "equipo-3": "Equipo: retrato 3", "equipo-4": "Equipo: retrato 4",
} as const;
export type Foto = keyof typeof FOTOS;
export const esFoto = (s: string | null | undefined): s is Foto => !!s && Object.hasOwn(FOTOS, s);

const libre = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres`);
export const contenido = z.object({
  seccion: z.enum(seccionesOrden as [Seccion, ...Seccion[]], "Elige un apartado"), titulo: z.string().trim().min(1, "Pon un título").max(160, "Máximo 160 caracteres"),
  resumen: libre(600), cuerpo: libre(40000), imagen: z.string().transform((v) => v || null).pipe(z.string().refine(esFoto, "Elige una imagen de la lista").nullable()),
  orden: z.coerce.number("Escribe un número").int().min(0, "Mínimo 0").max(9999, "Máximo 9999"), publicado: z.boolean(),
}).superRefine((c, x) => {
  if (c.seccion !== "cuestionarios") return;
  const o = cuestionario(c.cuerpo).grupos.flatMap((g) => g.opciones);
  if (!o.length) x.addIssue({ code: "custom", path: ["cuerpo"], message: "Un cuestionario necesita opciones: líneas que empiecen por «- »" });
  else if (o.length > 80) x.addIssue({ code: "custom", path: ["cuerpo"], message: "Máximo 80 opciones" });
  else if (new Set(o).size !== o.length) x.addIssue({ code: "custom", path: ["cuerpo"], message: "Hay opciones repetidas" });
});

export const telefono = z.string().trim().regex(/^\+?[0-9 ]{9,20}$/, "Escribe un teléfono válido");
const enlace = z.string().trim().max(300, "Máximo 300 caracteres").transform((v) => v || null).pipe(z.string().regex(/^https:\/\/[^\s]+$/, "Debe empezar por https://").nullable());
export const datosClinica = z.object({
  direccion: z.string().trim().min(1, "Escribe la dirección").max(200, "Máximo 200 caracteres"), telefono, movil: z.string().trim().transform((v) => v || null).pipe(telefono.nullable()),
  correo: z.string().trim().toLowerCase().pipe(z.email("Escribe un correo válido").max(254)), web: enlace, facebook: enlace, instagram: enlace, mapa: enlace,
});

/** Las evaluaciones que la clínica ofrece en su web, más la revisión de un tratamiento en marcha. */
export const MOTIVO_CITA = {
  examen: "Examen optométrico", eficacia: "Evaluación de eficacia visual", procesamiento: "Evaluación de procesamiento visual", postura: "Evaluación de la visión en la postura", revision: "Revisión de mi tratamiento",
} as const;
export const FRANJA_CITA = { manana: "Por la mañana", tarde: "Por la tarde", indiferente: "Me da igual" } as const;
export const ESTADO_CITA = { pendiente: "Pendiente", confirmada: "Confirmada", descartada: "No disponible", anulada: "Anulada" } as const;
export const peticionCita = z.object({
  motivo: z.enum(Object.keys(MOTIVO_CITA) as [keyof typeof MOTIVO_CITA, ...(keyof typeof MOTIVO_CITA)[]], "Elige un motivo"),
  franja: z.enum(["manana", "tarde", "indiferente"], "Elige cuándo te viene mejor"), telefono, comentario: libre(500),
});
export const enlaceTelefono = (t: string) => `tel:${t.replace(/(?!^\+)\D/g, "")}`;
