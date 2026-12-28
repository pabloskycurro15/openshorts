// Tratamiento ficticio para la versión de pruebas: lo ve quien aún no tiene plan, sin tocar la base de datos.
import { Platform } from "react-native";
import { diaSemana, sumarDias } from "@augevision/core";
import type { Datos } from "./sesion";
export const CON_EJEMPLOS = Platform.OS === "web" && process.env.EXPO_PUBLIC_EJEMPLOS === "1";
// Se sube al cambiar los vídeos de muestra: así ningún móvil sigue enseñando los que tenía guardados.
const VERSION = 5;
const PLAN = "00000000-0000-4000-8000-000000000001";
const hechas: Datos["hechas"] = [], DIAS_ANTES = 19;
/** Un historial inventado para que el calendario de muestra no salga vacío: casi todo hecho, un día a medias y otro sin hacer. */
function pasado(hoy: string): Datos["hechas"] {
  return Array.from({ length: DIAS_ANTES }, (_, i) => i + 1).flatMap((n) => { const fecha = sumarDias(hoy, -n); return LISTA.flatMap((e, i) => (n === 9 || (n === 5 && i) || !(e.dias_semana as number[]).includes(diaSemana(fecha)) ? [] : [{ id: `p${n}-${i}`, ejercicio_id: `00000000-0000-4000-8000-00000000001${i}`, fecha, completado_en: `${fecha}T17:${10 + i * 7}:00Z` }])); });
}
export const esEjemplo = (id: string) => CON_EJEMPLOS && id.startsWith("00000000-0000-4000-8000-");
export const olvidarEjemplo = () => { hechas.length = 0; };
export const anotarEjemplo = (id: string, hoy: string) => { hechas.unshift({ id: `${id}-${hechas.length}`, ejercicio_id: id, fecha: hoy, completado_en: new Date().toISOString() }); };
const LISTA = [
  { titulo: "Cordón de Brock", video: "cordon-de-brock", repeticiones: 10, duracion_min: 2, dias_semana: [1, 2, 3, 4, 5, 6, 7], descripcion: "Necesitas: un cordón con tres bolas de colores.", indicaciones: "Empieza siempre por la bola más cercana.", instrucciones: "Sujeta un extremo del cordón en la punta de la nariz\nAta el otro extremo a la altura de tus ojos\nMira una bola cada vez, sin mover la cabeza" },
  { titulo: "Seguimiento en ocho", video: "seguimiento-en-ocho", repeticiones: 1, duracion_min: 1, dias_semana: [1, 2, 3, 4, 5, 6, 7], descripcion: "Necesitas: tu dedo pulgar.", indicaciones: "", instrucciones: "Siéntate con la espalda recta\nEstira el brazo y dibuja un ocho tumbado con el pulgar\nSigue el pulgar solo con los ojos" },
  { titulo: "Cerca y lejos", video: "cerca-y-lejos", repeticiones: 10, duracion_min: 2, dias_semana: [1, 2, 4, 5], descripcion: "Necesitas: una tarjeta con letras y una ventana.", indicaciones: "", instrucciones: "Sujeta la tarjeta a unos 30 cm\nElige algo lejano, a más de tres metros\nCambia la mirada de cerca a lejos, sin prisa" },
];
export function conEjemplo(d: Datos): Datos {
  if (!CON_EJEMPLOS || !d.paciente || d.planes.length) return d;
  const ejercicios = LISTA.map(({ video, ...e }, i) => ({ ...e, id: `00000000-0000-4000-8000-00000000001${i}`, tratamiento_id: PLAN, paciente_id: d.paciente!.id, video_id: null, veces_dia: 1, orden: i, desde: sumarDias(d.hoy, -DIAS_ANTES), retirado_en: null, videos: { ruta: `/ejemplos/${video}.mp4?v=${VERSION}`, duracion_s: 46 } }));
  return { ...d, planes: [{ id: PLAN, estado: "activo", titulo: "Convergencia y enfoque, fase 1", indicaciones: "Haz los ejercicios con buena luz y sin prisa. Si te mareas, para y descansa.", fecha_inicio: sumarDias(d.hoy, -DIAS_ANTES), fecha_fin: null, pausas: [] }], ejercicios: ejercicios as unknown as Datos["ejercicios"], hechas: [...hechas, ...pasado(d.hoy)] };
}
