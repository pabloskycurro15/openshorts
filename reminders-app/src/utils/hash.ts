import * as Crypto from 'expo-crypto';

/** SHA-256 en hexadecimal (Web Crypto en la web; nativo en el móvil). */
export function sha256Hex(text: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text, { encoding: Crypto.CryptoEncoding.HEX });
}
