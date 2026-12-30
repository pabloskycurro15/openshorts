type Respuesta = { error: unknown; status: number };
/**
 * Si el servidor está lleno, espera un poco y vuelve a pedirlo antes de molestar a nadie. Las esperas son
 * distintas en cada móvil para que no vuelvan todos a la vez. Solo para lo que se puede repetir sin contarlo dos veces.
 */
export async function conCalma<R extends Respuesta>(pedir: () => PromiseLike<R>, sinRed = 0): Promise<R> {
  for (let n = 0; ; n++) {
    const r = await pedir(), lleno = r.status === 429 || r.status >= 500;
    if (!r.error || n >= (lleno ? 3 : r.status ? 0 : sinRed)) return r;
    await new Promise((sigue) => setTimeout(sigue, (1 + Math.random()) * 1000 * 2 ** n));
  }
}
