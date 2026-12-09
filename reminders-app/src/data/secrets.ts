/**
 * Secretos (claves API, tokens) en el almacén cifrado del sistema:
 * Android Keystore / iOS Keychain mediante expo-secure-store.
 * NUNCA se guardan en SQLite, en las copias de seguridad ni en el código.
 */
import * as SecureStore from 'expo-secure-store';

export type SecretKey = 'gemini_api_key' | 'gemini_proxy_token' | 'jarvis_token' | 'session_token' | 'supabase_session';

export interface SecretStore {
  get(key: SecretKey): Promise<string | null>;
  set(key: SecretKey, value: string): Promise<void>;
  remove(key: SecretKey): Promise<void>;
}

export const secureSecretStore: SecretStore = {
  get: (key) => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
  remove: (key) => SecureStore.deleteItemAsync(key),
};
