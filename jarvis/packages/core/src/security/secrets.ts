const PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}/, /\bAIza[A-Za-z0-9_-]{30,}/, /\bgh[pousr]_[A-Za-z0-9]{20,}/, /\bgithub_pat_\w{20,}/, /\bxox[baprs]-[\w-]{10,}/, /\bAKIA[0-9A-Z]{16}\b/, /\bGOCSPX-[\w-]{10,}/,
  /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  // «contraseña: hunter2», «la clave del wifi es Casa1234»… (el valor debe parecer una clave, no una frase)
  /\b(contrase[nñ]a|password|passwd|pwd|pin|token|api[ _-]?key|clave)\b[^\n.]{0,40}?(?::|=|\bes\b)\s*["'«]?(?=\S*\d)\S{4,}/i,
];
/** ¿El texto lleva una contraseña, un PIN o una clave? No debe guardarse en la memoria conversacional. */
export const looksLikeSecret = (text: string): boolean => PATTERNS.some((r) => r.test(text));
