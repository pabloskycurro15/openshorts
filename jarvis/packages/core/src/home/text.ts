/** Clave de comparación: sin tildes, minúsculas y singular aproximado («Tomates» = «tomate»). */
export function productKey(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').trim().split(/\s+/)
    .filter((w) => !['de', 'del', 'la', 'el', 'los', 'las'].includes(w))
    .map((w) => (w.length > 4 && /[^aeiou]es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
    .map((w) => (w.length > 4 && w.endsWith('e') ? w.slice(0, -1) : w))
    .join(' ');
}

export type BaseUnit = 'g' | 'ml' | 'ud';
const UNITS: Record<string, [BaseUnit, number]> = {
  g: ['g', 1], gr: ['g', 1], gramo: ['g', 1], gramos: ['g', 1], kg: ['g', 1000], kilo: ['g', 1000], kilos: ['g', 1000],
  ml: ['ml', 1], cl: ['ml', 10], l: ['ml', 1000], litro: ['ml', 1000], litros: ['ml', 1000],
  ud: ['ud', 1], uds: ['ud', 1], u: ['ud', 1], unidad: ['ud', 1], unidades: ['ud', 1], '': ['ud', 1],
};

/** Convierte a gramos, mililitros o unidades. null = medida que no se puede comparar («paquete», «pizca»…). */
export function toBase(quantity: number, unit: string): { value: number; unit: BaseUnit } | null {
  const u = UNITS[unit.toLowerCase().trim().replace(/\.$/, '')];
  return u ? { value: quantity * u[1], unit: u[0] } : null;
}

export function fromBase(value: number, unit: BaseUnit): { quantity: number; unit: string } {
  const r = (n: number) => Math.round(n * 1000) / 1000;
  if (unit === 'g' && value >= 1000) return { quantity: r(value / 1000), unit: 'kg' };
  if (unit === 'ml' && value >= 1000) return { quantity: r(value / 1000), unit: 'l' };
  return { quantity: r(value), unit };
}

/** Palabras habituales que delatan un alérgeno. Ayuda, no garantía: las etiquetas mandan. */
const ALLERGENS: Record<string, string[]> = {
  gluten: ['harina', 'trigo', 'pan', 'pasta', 'macarron', 'espagueti', 'fideo', 'cebada', 'centeno', 'cuscus', 'cerveza', 'galleta', 'hojaldre', 'pizza', 'lasana', 'rebozado', 'bizcocho', 'seitan', 'semola', 'tallarin', 'noodle', 'empanada'],
  lacteo: ['leche', 'queso', 'nata', 'mantequilla', 'yogur', 'mozzarella', 'parmesano', 'requeson', 'bechamel', 'crema', 'kefir', 'burrata', 'mascarpone'],
  huevo: ['huevo', 'mayonesa', 'tortilla', 'merengue', 'alioli'],
  'fruto seco': ['almendra', 'nuez', 'nueces', 'avellana', 'pistacho', 'anacardo', 'pinon', 'praline', 'mazapan', 'pesto', 'turron'],
  cacahuete: ['cacahuete', 'mani'],
  marisco: ['gamba', 'langostino', 'cigala', 'langosta', 'cangrejo', 'mejillon', 'almeja', 'calamar', 'sepia', 'pulpo', 'marisco', 'chipiron'],
  pescado: ['pescado', 'merluza', 'atun', 'salmon', 'bacalao', 'sardina', 'anchoa', 'boqueron', 'dorada', 'lubina', 'trucha', 'caballa', 'surimi'],
  soja: ['soja', 'tofu', 'tempeh', 'miso', 'edamame', 'tamari'],
  sesamo: ['sesamo', 'tahini', 'tahina', 'hummus'],
  mostaza: ['mostaza'], apio: ['apio'],
};
const ALIAS: Record<string, string> = { lactosa: 'lacteo', lacteo: 'lacteo', lech: 'lacteo', leche: 'lacteo', celiaco: 'gluten', celiaca: 'gluten', celiaquia: 'gluten', trigo: 'gluten', nuez: 'fruto seco', nuec: 'fruto seco', almendra: 'fruto seco', crustaceo: 'marisco', molusco: 'marisco', huevo: 'huevo', fruto: 'fruto seco', 'proteina lech': 'lacteo' };

/** ¿Este plato choca con la alergia? Mira los alérgenos declarados, los ingredientes y el título. */
export function conflictsWith(allergy: string, recipe: { title: string; allergens: string[] | null; ingredients: { name: string }[] }): boolean {
  const key = productKey(allergy);
  if (!key) return false;
  const family = ALIAS[key] ?? key;
  const canon = (s: string) => { const k = productKey(s); return ALIAS[k] ?? k; };
  if ((recipe.allergens ?? []).some((a) => canon(a) === family)) return true;
  const words = [...(ALLERGENS[family] ?? []).map(productKey), key];
  // «Harina sin gluten» vale para quien no toma gluten; «leche sin lactosa» solo si la alergia es a la lactosa, no a la leche.
  const free = [` sin ${key} `, ...(family === 'gluten' ? [' sin gluten '] : [])];
  return [recipe.title, ...recipe.ingredients.map((i) => i.name)].map((t) => ` ${productKey(t)} `)
    .some((t) => !free.some((f) => t.includes(f)) && words.some((w) => t.includes(` ${w} `)));
}
