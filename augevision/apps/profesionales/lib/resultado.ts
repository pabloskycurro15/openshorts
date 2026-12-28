export type Estado = { ok?: boolean; dentro?: boolean; mensaje?: string; errores?: Record<string, string> };

/** Los códigos 22023 y P0002 llevan mensajes escritos por nosotros; el resto no se enseña. */
export function fallo(e: { code?: string; message: string } | null, generico = "No se ha podido guardar. Inténtalo de nuevo."): Estado {
  if (e?.code === "22023" || e?.code === "P0002") return { mensaje: e.message };
  if (e?.code === "23505") return { mensaje: "Ya existe uno igual." };
  if (e?.code === "23503") return { mensaje: "Está en uso y no se puede eliminar." };
  if (e) console.error("bd", e.code ?? "sin código");
  return { mensaje: generico };
}
