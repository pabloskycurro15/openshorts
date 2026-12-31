// Quién hace qué, los pacientes inventados y las misiones del día. Los «¿Sabías que…?» salen de los textos de la clínica que ya están en la app.
import type { Aspecto, Gesto, Quien } from "./personas";

export type Reto = "ficha" | "figuras" | "foroptero" | "barra" | "lampara" | "luces" | "cordon" | "pelota";
export const FICHAS: Record<Quien, { nombre: string; cargo: string; hace: string; casa: [number, number, number]; arriba?: true }> = {
  esther: { nombre: "Esther", cargo: "Auxiliar", hace: "Recibe a cada paciente y prepara las mesas", casa: [2.9, 1.55, 0] },
  sonia: { nombre: "Sonia", cargo: "Óptica optometrista", hace: "Gradúa la vista y trabaja el equilibrio", casa: [4.7, -5.0, 0.6] },
  sagrario: { nombre: "Sagrario", cargo: "Directora clínica", hace: "Mira el ojo por dentro y entrena los reflejos", casa: [2.3, -6.6, 0.5] },
  trinidad: { nombre: "Trinidad", cargo: "Terapeuta visual", hace: "Dirige los ejercicios de terapia", casa: [11.2, -3.2, 0.3], arriba: true },
};
type Sitio = [x: number, z: number, giro: number];
export const RETOS: Record<Reto, { quien: Quien; titulo: string; donde: string; arriba?: true; pide: (p: string) => string; ayuda: string; yo: Sitio; el: Sitio; gesto: Gesto; suGesto: Gesto }> = {
  ficha: { quien: "esther", titulo: "Bienvenida", donde: "en recepción", pide: (p) => `Recibe a ${p} en recepción`, ayuda: "Busca su ficha y elige la hora de su cita.", yo: [2.9, 1.55, 0], el: [2.9, 3.35, Math.PI], gesto: "trabajar", suGesto: "saludar" },
  figuras: { quien: "esther", arriba: true, titulo: "Figuras de colores", donde: "arriba, en la sala de terapia", pide: (p) => `Haz las figuras de colores con ${p}`, ayuda: "Copia el modelo: toca la pieza que va en el hueco marcado.", yo: [13.7, -3.45, Math.PI], el: [13.7, -5.05, 0], gesto: "trabajar", suGesto: "sentada" },
  foroptero: { quien: "sonia", titulo: "Letras nítidas", donde: "en el gabinete", pide: (p) => `Gradúa la vista de ${p} en el gabinete`, ayuda: "Mueve la rueda hasta que las letras se vean claras.", yo: [6.7, -5.5, Math.PI], el: [6.9, -6.6, -Math.PI / 2], gesto: "sujetar", suGesto: "sentada" },
  barra: { quien: "sonia", arriba: true, titulo: "La barra de equilibrio", donde: "arriba, en la sala amplia", pide: (p) => `Acompaña a ${p} en la barra de equilibrio`, ayuda: "Si se inclina hacia un lado, toca la flecha del lado contrario.", yo: [13.6, 4.85, 0], el: [12.05, 5.3, Math.PI / 2], gesto: "senalar", suGesto: "equilibrio" },
  lampara: { quien: "sagrario", titulo: "La lámpara de hendidura", donde: "en el gabinete", pide: (p) => `Mira los ojos de ${p} con la lámpara`, ayuda: "Arrastra el ojo al centro del círculo y enfoca con la rueda.", yo: [5.35, -6.05, 1.9], el: [6.9, -6.6, -Math.PI / 2], gesto: "trabajar", suGesto: "sentada" },
  luces: { quien: "sagrario", arriba: true, titulo: "Caza las luces", donde: "arriba, en la sala amplia", pide: (p) => `Entrena los reflejos de ${p} con las luces`, ayuda: "Toca cada luz de la pared antes de que se apague.", yo: [15.35, 1.35, 1.7], el: [17.45, 1.05, -2.6], gesto: "tableta", suGesto: "senalar" },
  cordon: { quien: "trinidad", arriba: true, titulo: "El cordón de Brock", donde: "arriba, en la sala amplia", pide: (p) => `Haz el cordón de Brock con ${p}`, ayuda: "Toca la bola del color que dice Trinidad.", yo: [13.2, 2.4, Math.PI / 2], el: [15.0, 2.4, -Math.PI / 2], gesto: "sujetar", suGesto: "quieta" },
  pelota: { quien: "trinidad", arriba: true, titulo: "La pelota de letras", donde: "arriba, en la sala de terapia", pide: (p) => `Juega con ${p} a la pelota de letras`, ayuda: "Toca las letras en orden mientras la pelota se mueve.", yo: [11.75, -2.95, 1.2], el: [14.1, -2.35, -1.9], gesto: "senalar", suGesto: "quieta" },
};
export const LISTA_RETOS = Object.keys(RETOS) as Reto[];
const cara = { ancho: 0.96, barbilla: 0.3, largo: 1.04 };
export type Paciente = { nombre: string; apellido: string; casi: string; edad: number; motivo: string; dice: string; aspecto: Aspecto; pasos: [Reto, dificil?: true][] };
/** Personas inventadas: ni el nombre, ni el motivo, ni la cara son de nadie. */
export const PACIENTES: Paciente[] = [
  { nombre: "Leo", apellido: "Marín", casi: "Martín", edad: 8, motivo: "Se salta renglones al leer", dice: "¡Hola! Cuando leo, me pierdo de línea.", pasos: [["ficha"], ["foroptero"], ["cordon"]], aspecto: { piel: "#F2CDB0", pelo: "#6B3F22", reflejo: "#A0673A", peinado: "corto", ojos: "#3F6B4C", ceja: "#5A3520", cejaGrueso: 7, cejaArco: 7, labios: "#D07A74", sonrisa: 0.7, cara, pestañas: 0, nino: true, alto: 0.74, ropa: { arriba: "#2F8FA8", abajo: "#36506B", zapatos: "#E2622D", dibujo: "rayas" } } },
  { nombre: "Carmen", apellido: "Vidal", casi: "Vidales", edad: 67, motivo: "Quiere andar con más seguridad", dice: "Buenas, hija. Quiero caminar más tranquila.", pasos: [["ficha"], ["lampara"], ["barra"]], aspecto: { piel: "#EFC9AE", pelo: "#C9C6C4", reflejo: "#F1EFEE", peinado: "canas", ojos: "#4F6F86", ceja: "#A09A96", cejaGrueso: 5, cejaArco: 9, labios: "#C0586A", sonrisa: 0.6, cara: { ancho: 0.96, barbilla: 0.28, largo: 1.06 }, gafas: "#7A3A6E", pendientes: "#D7B4D3", arrugas: true, pestañas: 0.6, alto: 0.94, ropa: { arriba: "#6E9CB5", abajo: "#3C4654", zapatos: "#7A4C6E" } } },
  { nombre: "Vega", apellido: "Soler", casi: "Soles", edad: 10, motivo: "Se le cansan los ojos con los deberes", dice: "Hola. Con los deberes me escuecen los ojos.", pasos: [["figuras"], ["luces"], ["pelota"]], aspecto: { piel: "#C98F68", pelo: "#2B1A14", reflejo: "#54342A", peinado: "trenzas", ojos: "#4A2A18", ceja: "#2B1A14", cejaGrueso: 7, cejaArco: 9, labios: "#B8605E", sonrisa: 0.75, cara, pestañas: 0.8, nino: true, alto: 0.8, ropa: { arriba: "#E07A9B", abajo: "#4C4A7A", zapatos: "#FFFFFF", dibujo: "estrella" } } },
  { nombre: "Mateo", apellido: "Ríos", casi: "Rius", edad: 24, motivo: "Juega al baloncesto y quiere más reflejos", dice: "¡Buenas! Quiero ver venir antes el balón.", pasos: [["ficha", true], ["foroptero", true], ["luces", true], ["cordon", true]], aspecto: { piel: "#8E5A3C", pelo: "#17100D", reflejo: "#3A2820", peinado: "rizos", ojos: "#3A2114", ceja: "#17100D", cejaGrueso: 10, cejaArco: 7, labios: "#9A5650", sonrisa: 0.7, cara: { ancho: 0.95, barbilla: 0.24, largo: 1.1 }, pestañas: 0, alto: 1.09, ropa: { arriba: "#34657F", abajo: "#22303C", zapatos: "#E4572E", dibujo: "numero" } } },
];
export const FAMILIAR: Aspecto = { piel: "#E9BE9F", pelo: "#7A4A2C", reflejo: "#B07A4C", peinado: "media", ojos: "#5A6E50", ceja: "#6B4630", cejaGrueso: 6, cejaArco: 9, labios: "#C0686A", sonrisa: 0.4, cara: { ancho: 0.94, barbilla: 0.34, largo: 1.08 }, pestañas: 0.8, ropa: { arriba: "#C9DDE6", abajo: "#5A6B7C", zapatos: "#E8E2DA" } };
export const PASOS = PACIENTES.flatMap((p, i) => p.pasos.map(([reto, dificil], j) => ({ i, reto, dificil: !!dificil, primero: !j, ultimo: j === p.pasos.length - 1 })));
export const SABIAS = [
  "La vista ocurre solo en los ojos. La visión es el trabajo en equipo de los ojos, el cerebro y el resto del cuerpo.",
  "Nacemos con vista, pero la visión se aprende.",
  "La primera revisión visual se puede hacer a los 6 u 8 meses.",
  "Gateando, los bebés aprenden a controlar las distancias.",
  "Al leer o estudiar conviene descansar: 20 segundos cada 20 minutos, mirando a más de 6 metros.",
  "Una buena distancia para leer es la que hay entre el codo y la punta del pulgar.",
  "La terapia visual no tiene edad: también se puede hacer de adulto.",
  "Las lentillas no sustituyen a las gafas: quien las lleva debe tener también unas gafas.",
  "Leer acostado o ver la tele con la luz apagada son malos hábitos para la vista.",
  "Para estudiar, los pies en el suelo y la espalda tocando el respaldo.",
  "La miopía es no ver nítido de lejos.",
  "La visión y el equilibrio trabajan juntos para mantener la postura.",
  "Una habitación bien iluminada y sin sombras ayuda a cansarse menos.",
];
