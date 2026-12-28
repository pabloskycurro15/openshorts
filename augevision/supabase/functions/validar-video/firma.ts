const texto = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

/** Reconoce el contenedor por su firma binaria; ni la extensión ni el tipo declarado son de fiar. */
export function comprobarArchivo(b: Uint8Array, tipo: string): boolean {
  if (b.length < 16) return false;
  if (tipo === "video/webm") return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 && texto(b, 0, Math.min(b.length, 64)).includes("webm");
  const caja = texto(b, 4, 4);
  if (tipo === "video/quicktime") return caja === "ftyp" ? texto(b, 8, 4) === "qt  " : ["moov", "mdat", "wide", "free"].includes(caja);
  // MP4: se excluyen imágenes y audio que comparten contenedor (HEIC, AVIF, M4A).
  return tipo === "video/mp4" && caja === "ftyp" && !/^(heic|heix|mif1|msf1|avif|avis|M4A |M4B )$/.test(texto(b, 8, 4));
}
