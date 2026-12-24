/**
 * Dictado largo: une los fragmentos que entrega el reconocedor. Cada motor lo
 * hace distinto: unos mandan solo lo nuevo y otros repiten todo desde el
 * principio (Chrome en Android), así que se evita duplicar.
 */
const norm = (s: string) => s.toLowerCase().replace(/[.,;:!?¡¿]/g, '').replace(/\s+/g, ' ').trim();

export function mergeTranscript(sofar: string, next: string): string {
  const a = sofar.trim();
  const b = next.trim();
  if (!a) return b;
  if (!b) return a;
  const na = norm(a);
  const nb = norm(b);
  if (nb === na || nb.startsWith(`${na} `)) return b;
  // Una repetición corta de lo último ("sí… sí") puede ser real: solo se descarta si es larga.
  if (nb.split(' ').length >= 3 && na.endsWith(` ${nb}`)) return a;
  return `${a} ${b}`;
}
