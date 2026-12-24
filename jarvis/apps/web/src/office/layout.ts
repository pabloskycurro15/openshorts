/** Plano de la casa: qué sala va en cada sitio y por dónde se va de una a otra. Sin nada de dibujo, para poder probarlo. */
export const ROOM = { w: 6.4, d: 5.2 };
export const AISLE = 1.1;
export const HALL = 2;
/** De izquierda a derecha y de atrás hacia delante. El centro es de JARVIS. */
const GRID = [
  'research', 'contact-researcher', 'commerce', 'analysis', 'finance',
  'dev', 'design', 'jarvis', 'project-manager', 'quality',
  'marketing', 'email-writer', 'email-sender', 'client-support', 'reports',
] as const;
/** CityPulse no es un programa de este equipo: tiene su propio edificio detrás, unido por el pasillo. */
export const ANNEX = 'citypulse';
export const PLAN = [...GRID, ANNEX] as const;

/** En qué se basa cada sala. */
export const ABOUT: Record<string, string> = {
  research: 'Biblioteca: lee las fuentes y contesta citándolas.',
  'contact-researcher': 'Centralita: localiza teléfonos, correos y webs públicos.',
  commerce: 'Sala de ventas: puntúa oportunidades y prepara propuestas.',
  analysis: 'Laboratorio de datos: tablas, evolución y valores raros.',
  finance: 'Administración: apunta ingresos y gastos. No mueve dinero.',
  dev: 'Taller de webs: servidores, código y pantallas.',
  design: 'Estudio: colores, maquetas y piezas para redes.',
  'project-manager': 'Sala de planificación: tareas, fechas y responsables.',
  quality: 'Control de calidad: inspecciona y pide correcciones.',
  marketing: 'Agencia: campañas, textos y calendario. No publica sola.',
  'email-writer': 'Redacción: escribe los borradores. No envía.',
  'email-sender': 'Correos: solo sale lo aprobado por dos personas.',
  'client-support': 'Atención al cliente: clasifica consultas y prepara respuestas.',
  reports: 'Imprenta: reúne los resultados de todos en un informe.',
  citypulse: 'Observatorio: negocios y datos de cada municipio.',
};

export interface Spot { id: string; x: number; z: number; col: number; row: number }
export interface Plan { spots: Record<string, Spot>; cols: number; rows: number; width: number; depth: number;
  /** Lo que ocupa el anexo por detrás. */
  back: number }

/** En pantallas estrechas la casa se gira: tres salas de ancho y cinco de fondo. */
export function plan(narrow: boolean): Plan {
  const cols = narrow ? 3 : 5;
  const rows = GRID.length / cols;
  const spots: Record<string, Spot> = Object.fromEntries(GRID.map((id, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return [id, { id, col, row, x: (col - (cols - 1) / 2) * (ROOM.w + AISLE), z: (row - (rows - 1) / 2) * (ROOM.d + HALL) }];
  }));
  const back = ROOM.d + HALL;
  spots[ANNEX] = { id: ANNEX, col: (cols - 1) / 2, row: -1, x: 0, z: -((rows + 1) / 2) * back };
  return { spots, cols, rows, back, width: cols * ROOM.w + (cols - 1) * AISLE, depth: rows * (ROOM.d + HALL) };
}

export type Point = [x: number, z: number];
/** Camino por los pasillos, sin atravesar paredes. «persona» entra por la puerta principal. */
export function route(p: Plan, from: string, to: string): Point[] {
  const at = (id: string): { door: Point; inside: Point; col: number } => {
    const s = p.spots[id];
    const front = p.depth / 2 - HALL / 2;
    if (!s) return { door: [0, front], inside: [0, front + 2.2], col: (p.cols - 1) / 2 };
    return { door: [s.x, s.z + ROOM.d / 2 + HALL / 2], inside: [s.x, s.z + 0.9], col: s.col };
  };
  const a = at(from);
  const b = at(to);
  if (from === to) return [a.inside];
  const out: Point[] = [a.inside, a.door];
  if (a.door[1] !== b.door[1]) {
    // Entre fila y fila se cruza por el hueco que hay al lado de la sala de llegada.
    const side = a.door[0] < b.door[0] || (a.door[0] === b.door[0] && b.col === 0) ? (b.col === 0 ? 1 : -1) : (b.col === p.cols - 1 ? -1 : 1);
    const x = b.door[0] + side * (ROOM.w + AISLE) / 2;
    out.push([x, a.door[1]], [x, b.door[1]]);
  }
  out.push(b.door, b.inside);
  return out.filter((q, i) => !i || q[0] !== out[i - 1]![0] || q[1] !== out[i - 1]![1]);
}

/** Punto a una fracción (0 a 1) del recorrido, a velocidad constante. */
export function along(path: Point[], f: number): Point {
  const len = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i]![0], q[1] - path[i]![1]));
  let left = Math.min(1, Math.max(0, f)) * len.reduce((a, b) => a + b, 0);
  for (let i = 0; i < len.length; i++) {
    if (left <= len[i]!) { const k = len[i]! ? left / len[i]! : 0; const [a, b] = [path[i]!, path[i + 1]!]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
    left -= len[i]!;
  }
  return path.at(-1)!;
}
export const length = (path: Point[]) => path.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - path[i]![0], q[1] - path[i]![1]), 0);
