/** Quita acentos y pasa a mayúsculas ("Málaga" → "MALAGA"). */
export function normalizeName(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
