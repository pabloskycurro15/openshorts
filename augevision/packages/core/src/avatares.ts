/** Avatares que puede elegir el paciente. La base de datos solo admite estos (migración 10). */
export const AVATARES = { "ojo-azul": "Ojo azul", "ojo-morado": "Ojo morado", "ojo-lila": "Ojo lila", "ojo-noche": "Ojo noche", estrella: "Mirada de estrella", corazon: "Mirada de corazón", gato: "Gato", buho: "Búho", guino: "Guiño", gafas: "Gafas", lupa: "Lupa", letras: "Tabla de letras" } as const;
export type IdAvatar = keyof typeof AVATARES;
export const esAvatar = (x: string | null | undefined): x is IdAvatar => !!x && Object.hasOwn(AVATARES, x);
