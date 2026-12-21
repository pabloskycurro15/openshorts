/**
 * Verificación del token OIDC de GitHub Actions: un envío «push» sin secretos compartidos.
 *
 * GitHub firma, para cada ejecución de un flujo, un JWT (RS256) que dice qué repositorio,
 * rama y flujo lo pidieron. La función `ingest` comprueba la firma con las claves públicas de
 * GitHub y exige que venga del flujo semanal de OSM, en `main`, de ESTE repositorio (por id,
 * que no cambia aunque se renombre). Un fork o una rama de pruebas reciben un token distinto
 * y quedan fuera. El secreto `x-citypulse-push` sigue valiendo como alternativa.
 *
 * Puro y con dependencias inyectadas (claves y reloj) para poder probarlo sin red.
 */

export const GITHUB_OIDC_ISSUER = 'https://token.actions.githubusercontent.com';
export const GITHUB_OIDC_JWKS_URL = `${GITHUB_OIDC_ISSUER}/.well-known/jwks`;
export const CITYPULSE_OIDC_AUDIENCE = 'citypulse-ingest';

export interface OidcPolicy {
  repositoryId: string;
  repository: string;
  ref: string;
  /** Ruta del flujo dentro del repositorio, p. ej. `.github/workflows/citypulse-osm.yml`. */
  workflowPath: string;
  events: readonly string[];
}

/** Quién puede enviar datos de OpenStreetMap: el flujo semanal de `main` de este repositorio. */
export const OSM_PUSH_POLICY: OidcPolicy = {
  repositoryId: '1464063326',
  repository: 'pabloskycurro15/openshorts',
  ref: 'refs/heads/main',
  workflowPath: '.github/workflows/citypulse-osm.yml',
  events: ['schedule', 'workflow_dispatch'],
};

export interface Jwk { kid?: string; kty: string; n?: string; e?: string; alg?: string; use?: string }

export class OidcError extends Error {}

const b64urlToBytes = (s: string): Uint8Array<ArrayBuffer> => {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const decodeJson = (part: string): Record<string, unknown> => {
  try {
    const v = JSON.parse(new TextDecoder().decode(b64urlToBytes(part))) as unknown;
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* abajo */ }
  throw new OidcError('Token mal formado');
};

/** Devuelve los claims si el token es válido para la política; si no, lanza OidcError. */
export async function verifyGithubOidc(
  token: string,
  deps: { jwks: () => Promise<Jwk[]>; now: () => Date },
  policy: OidcPolicy = OSM_PUSH_POLICY,
): Promise<Record<string, unknown>> {
  const parts = token.split('.');
  if (parts.length !== 3 || token.length > 8192) throw new OidcError('Token mal formado');
  const [h, p, s] = parts as [string, string, string];
  const header = decodeJson(h);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new OidcError('Algoritmo no admitido');
  const jwk = (await deps.jwks()).find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) throw new OidcError('Clave de firma desconocida');
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new OidcError('Firma no válida');

  const c = decodeJson(p);
  const now = Math.floor(deps.now().getTime() / 1000);
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  const checks: [boolean, string][] = [
    [c.iss === GITHUB_OIDC_ISSUER, 'Emisor no válido'],
    [aud.includes(CITYPULSE_OIDC_AUDIENCE), 'Audiencia no válida'],
    [typeof c.exp === 'number' && c.exp > now - 60, 'Token caducado'],
    [typeof c.nbf !== 'number' || c.nbf <= now + 60, 'Token aún no válido'],
    [String(c.repository_id) === policy.repositoryId && c.repository === policy.repository, 'Repositorio no autorizado'],
    [c.ref === policy.ref, 'Rama no autorizada'],
    [typeof c.workflow_ref === 'string' && c.workflow_ref === `${policy.repository}/${policy.workflowPath}@${policy.ref}`, 'Flujo no autorizado'],
    [typeof c.event_name === 'string' && policy.events.includes(c.event_name), 'Evento no autorizado'],
  ];
  for (const [pass, msg] of checks) if (!pass) throw new OidcError(msg);
  return c;
}
