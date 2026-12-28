import { apartados, aSlug } from "@augevision/core";
/** Pinta el texto de un contenido. Todo pasa por React como texto: nunca hay HTML que interpretar. */
export function Cuerpo({ texto, nivel = 2 }: { texto: string; nivel?: 2 | 3 }) {
  const T = nivel === 2 ? "h2" : "h3", S = nivel === 2 ? "h3" : "h4";
  return (
    <div className="cuerpo">{apartados(texto).map((a, i) => (
      <section key={i} id={a.titulo ? aSlug(a.titulo) || undefined : undefined}>
        {a.titulo && <T>{a.titulo}</T>}
        {a.bloques.map((b, j) => b.t === "lista" ? <ul key={j}>{b.items.map((x, k) => <li key={k}>{x}</li>)}</ul> : b.t === "aviso" ? <p key={j} className="destacado">{b.x}</p> : b.t === "subtitulo" ? <S key={j}>{b.x}</S> : <p key={j}>{b.x}</p>)}
      </section>))}</div>
  );
}
