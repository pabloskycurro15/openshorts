import { z } from "zod";

// Sin compilación en caliente: usaría `new Function`, que la CSP de la PWA prohíbe.
z.config({ jitless: true });

export const VERSION_PRIVACIDAD = "borrador-2026-12-3";
const texto = (max: number, falta: string) => z.string().trim().min(1, falta).max(max, `Máximo ${max} caracteres`);
const libre = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres`).default("");
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige una fecha");

export const correo = z.string().trim().toLowerCase().pipe(z.email("Escribe un correo válido").max(254));
export const claveNueva = z.string().min(8, "Usa al menos 8 caracteres").max(72, "Máximo 72 caracteres")
  .regex(/\p{L}/u, "Incluye alguna letra").regex(/\d/, "Incluye algún número");
export const codigo = z.string().trim().regex(/^\d{6}$/, "Son 6 cifras");
export const uuid = z.uuid();

export const nombre = texto(80, "Escribe el nombre");
export const apellidos = texto(120, "Escribe los apellidos");
export const altaPaciente = z.object({
  nombre, apellidos, correo, clave: claveNueva,
  titular: z.enum(["adulto", "representante"], "Indica quién crea la cuenta"),
  privacidad: z.literal(true, "Necesitamos tu consentimiento para crear la cuenta"),
});
/** Otra persona dentro de una cuenta que ya existe. */
export const altaPersona = z.object({
  nombre, apellidos,
  representante: z.literal(true, "Solo puedes añadir a alguien que esté a tu cargo"),
  privacidad: z.literal(true, "Necesitamos tu consentimiento para guardar sus datos"),
});

export const video = z.object({
  titulo: texto(120, "Pon un título"), descripcion: libre(2000),
  categoria_id: z.union([uuid, z.literal("").transform(() => null), z.null()]),
});
export const TIPOS_VIDEO = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" } as const;
export const MAX_VIDEO = 500 * 1024 * 1024;
export const archivoVideo = video.extend({
  tipo_mime: z.enum(["video/mp4", "video/webm", "video/quicktime"], "Sube un vídeo MP4, WebM o MOV"),
  tamano_bytes: z.number().int().min(1, "El archivo está vacío").max(MAX_VIDEO, "El vídeo supera los 500 MB"),
  duracion_s: z.number().int().min(1).max(7200, "El vídeo dura más de 2 horas").nullable(),
});

export const ejercicio = z.object({
  id: uuid.optional(), video_id: uuid.nullable(),
  titulo: texto(120, "Pon un título al ejercicio"), descripcion: libre(2000), instrucciones: libre(4000), indicaciones: libre(2000),
  duracion_min: z.number("Indica los minutos").int().min(1, "Mínimo 1 minuto").max(120, "Máximo 120 minutos"),
  repeticiones: z.number("Indica las repeticiones").int().min(1, "Mínimo 1").max(200, "Máximo 200"),
  dias_semana: z.array(z.number().int().min(1).max(7)).min(1, "Elige al menos un día").max(7),
  veces_dia: z.number("Indica las veces").int().min(1, "Mínimo 1").max(6, "Máximo 6"),
});
export const tratamiento = z.object({
  id: uuid.optional(), paciente_id: uuid, titulo: texto(120, "Pon un título al tratamiento"), indicaciones: libre(4000),
  observaciones: libre(8000), fecha_inicio: fecha, fecha_fin: fecha.nullable(), asignar: z.boolean(),
  ejercicios: z.array(ejercicio).min(1, "Añade al menos un ejercicio").max(30, "Máximo 30 ejercicios"),
}).refine((t) => !t.fecha_fin || t.fecha_fin >= t.fecha_inicio, { path: ["fecha_fin"], message: "Termina antes de empezar" });
export type Tratamiento = z.input<typeof tratamiento>;
export type Ejercicio = z.input<typeof ejercicio>;

export const solicitud = z.object({
  tipo: z.enum(["acceso", "rectificacion", "supresion", "limitacion", "portabilidad", "oposicion"]), detalle: libre(2000),
});
export const TIPO_SOLICITUD = {
  acceso: "Obtener una copia de mis datos", rectificacion: "Corregir mis datos", supresion: "Eliminar mi cuenta y mis datos",
  limitacion: "Limitar el uso de mis datos", portabilidad: "Llevar mis datos a otro sitio", oposicion: "Oponerme a un uso de mis datos",
} as const;

/** Primer mensaje de error de cada campo, con la ruta unida por puntos. */
export function errores(e: z.ZodError): Record<string, string> {
  const r: Record<string, string> = {};
  for (const i of e.issues) r[i.path.join(".")] ??= i.message;
  return r;
}
