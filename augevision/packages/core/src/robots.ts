/** Aviso cuando el servidor no da por buena la comprobación de que hay una persona (captcha). */
export const ROBOTS = "No hemos podido comprobar que eres una persona. Espera un momento y vuelve a intentarlo.";
export const falloRobots = (e: { code?: string; message?: string } | null | undefined) => !!e && (e.code === "captcha_failed" || /captcha/i.test(e.message ?? ""));
