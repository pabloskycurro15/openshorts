/**
 * Gestión centralizada de errores. Cada capa lanza `AppError` con un código
 * estable; la UI solo necesita `toUserMessage` para mostrar un texto claro.
 */
export type ErrorCode =
  | 'validation'
  | 'not_found'
  | 'storage'
  | 'notifications_permission'
  | 'notifications_failed'
  | 'ai_not_configured'
  | 'ai_network'
  | 'ai_auth'
  | 'ai_rate_limited'
  | 'ai_bad_response'
  | 'ai_unavailable'
  | 'voice_unavailable'
  | 'voice_permission'
  | 'jarvis_disabled'
  | 'jarvis_not_configured'
  | 'jarvis_network'
  | 'jarvis_auth'
  | 'jarvis_protocol'
  | 'forbidden'
  | 'import_invalid'
  | 'sync_not_configured'
  | 'account_network'
  | 'account_auth'
  | 'sync_network'
  | 'sync_auth'
  | 'sync_server'
  | 'unknown';

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

const USER_MESSAGES: Record<ErrorCode, string> = {
  validation: 'Revisa los datos introducidos.',
  not_found: 'No se ha encontrado el recordatorio.',
  storage: 'No se han podido guardar los datos en el dispositivo.',
  notifications_permission: 'Las notificaciones están desactivadas. Actívalas en Ajustes para recibir avisos.',
  notifications_failed: 'El recordatorio se guardó, pero no se pudo programar su notificación.',
  ai_not_configured: 'La IA no está configurada. Puedes configurarla en Ajustes → Gemini.',
  ai_network: 'No hay conexión con el servicio de IA. Inténtalo de nuevo más tarde.',
  ai_auth: 'La clave o el token de Gemini no son válidos.',
  ai_rate_limited: 'Se ha alcanzado el límite de uso de Gemini. Espera un momento y vuelve a intentarlo.',
  ai_bad_response: 'La IA devolvió una respuesta que no se pudo interpretar.',
  ai_unavailable: 'El servicio de IA no está disponible ahora mismo.',
  voice_unavailable: 'El reconocimiento de voz no está disponible en este dispositivo.',
  voice_permission: 'Necesito permiso de micrófono y reconocimiento de voz.',
  jarvis_disabled: 'La integración con JARVIS está desactivada.',
  jarvis_not_configured: 'Falta configurar la URL o el token de JARVIS.',
  jarvis_network: 'No se pudo conectar con el servidor de JARVIS.',
  jarvis_auth: 'JARVIS ha rechazado las credenciales.',
  jarvis_protocol: 'JARVIS respondió con un formato o versión no compatible.',
  forbidden: 'Esta operación no está permitida.',
  import_invalid: 'El archivo de copia de seguridad no es válido.',
  sync_not_configured: 'La copia en tu cuenta está desactivada. Actívala en Ajustes → Cuenta.',
  sync_network: 'No se pudo conectar con el servidor. Se sincronizará cuando vuelva la conexión.',
  sync_auth: 'Tu sesión ha caducado. Vuelve a entrar en tu cuenta.',
  account_network: 'No hay conexión con el servidor de cuentas. Comprueba tu conexión a internet.',
  account_auth: 'Correo o contraseña incorrectos.',
  sync_server: 'El servidor de sincronización no está disponible ahora mismo. Se reintentará más tarde.',
  unknown: 'Ha ocurrido un error inesperado.',
};

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const message = err instanceof Error ? err.message : String(err);
  return new AppError('unknown', message, err);
}

export function toUserMessage(err: unknown): string {
  const e = toAppError(err);
  if ((e.code === 'validation' || e.code === 'import_invalid') && e.message) return e.message;
  return USER_MESSAGES[e.code];
}

type Listener = (err: AppError, context?: string) => void;
const listeners = new Set<Listener>();

/** Registro central: en desarrollo escribe en consola; la UI puede suscribirse. */
export function reportError(err: unknown, context?: string): AppError {
  const e = toAppError(err);
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(`[${context ?? 'app'}] ${e.code}: ${e.message}`);
  }
  listeners.forEach((l) => l(e, context));
  return e;
}

export function onError(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

declare const __DEV__: boolean;
