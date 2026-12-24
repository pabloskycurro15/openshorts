import { core } from './api';

const enc = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Por qué este navegador no puede usar la huella (null = sí puede). Nunca se simula. */
export async function passkeyProblem(): Promise<string | null> {
  const { hostname } = window.location;
  if (/^[\d.]+$/.test(hostname) || hostname.startsWith('[')) return 'Los navegadores no permiten la huella o la cara en una dirección con números (IP). Funciona en «localhost» o en un dominio con https.';
  if (!window.isSecureContext || typeof PublicKeyCredential === 'undefined') return 'Este navegador solo permite la huella o la cara con conexión segura (https).';
  const ok = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
  return ok ? null : 'Este dispositivo no tiene huella, cara ni código configurados en su sistema.';
}

/** El dispositivo crea la clave y se queda la parte privada: aquí solo llega la pública. */
export async function registerPasskey(name: string) {
  const c = await core.passkeyRegisterChallenge();
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: dec(c.challenge), rp: { id: c.rpId, name: 'JARVIS' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'JARVIS', displayName: 'JARVIS' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      excludeCredentials: c.exclude.map((id) => ({ type: 'public-key' as const, id: dec(id) })), timeout: 90_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('No se ha creado la clave');
  const r = cred.response as AuthenticatorAttestationResponse;
  const key = r.getPublicKey();
  if (!key) throw new Error('Este dispositivo usa un tipo de clave no admitido');
  return core.passkeyRegister({ name, challenge: c.challenge, id: enc(cred.rawId), clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.getAuthenticatorData()), publicKey: enc(key), algorithm: r.getPublicKeyAlgorithm() });
}

export async function loginPasskey(): Promise<string> {
  const c = await core.passkeyLoginChallenge();
  const cred = (await navigator.credentials.get({ publicKey: { challenge: dec(c.challenge), rpId: c.rpId, userVerification: 'required', allowCredentials: c.ids.map((id) => ({ type: 'public-key' as const, id: dec(id) })), timeout: 90_000 } })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Cancelado');
  const r = cred.response as AuthenticatorAssertionResponse;
  return (await core.passkeyLogin({ challenge: c.challenge, id: enc(cred.rawId), clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature) })).session;
}

export const passkeyError = (e: unknown) => ((e as Error).name === 'NotAllowedError' ? 'No se ha reconocido o se ha cancelado. Inténtalo otra vez o usa tu PIN.' : (e as Error).name === 'InvalidStateError' ? 'Este dispositivo ya está registrado.' : (e as Error).message);
