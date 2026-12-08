/**
 * Secretos en la WEB. El navegador no tiene un almacén cifrado equivalente al
 * Keychain/Keystore: se guardan en localStorage de este navegador y origen.
 * Cualquier script que se ejecute en la página o cualquiera con acceso a este
 * navegador podría leerlos. La pantalla de Ajustes → Gemini lo advierte.
 * Nunca se envían a otro sitio que no sea el servicio configurado.
 */
export type SecretKey = 'gemini_api_key' | 'gemini_proxy_token' | 'jarvis_token' | 'session_token';

export interface SecretStore {
  get(key: SecretKey): Promise<string | null>;
  set(key: SecretKey, value: string): Promise<void>;
  remove(key: SecretKey): Promise<void>;
}

const PREFIX = 'recordatorios-ia.secret.';

export const secureSecretStore: SecretStore = {
  get: async (key) => window.localStorage.getItem(PREFIX + key),
  set: async (key, value) => window.localStorage.setItem(PREFIX + key, value),
  remove: async (key) => window.localStorage.removeItem(PREFIX + key),
};
