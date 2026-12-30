/** Resultado del captcha que añade `<Robots />` al formulario. Lo comprueba Supabase Auth, no esta aplicación. */
export const ficha = (f: FormData) => { const v = f.get("cf-turnstile-response"); return typeof v === "string" && v && v.length <= 2048 ? { captchaToken: v } : {}; };
