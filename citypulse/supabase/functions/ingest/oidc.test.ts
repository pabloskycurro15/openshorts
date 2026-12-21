import { beforeAll, describe, expect, it } from 'vitest';
import { CITYPULSE_OIDC_AUDIENCE, GITHUB_OIDC_ISSUER, type Jwk, OidcError, OSM_PUSH_POLICY, verifyGithubOidc } from './oidc.ts';

const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
let keys: CryptoKeyPair;
let jwk: Jwk;
const NOW = new Date('2026-12-21T12:00:00Z');
const t = Math.floor(NOW.getTime() / 1000);
const GOOD = {
  iss: GITHUB_OIDC_ISSUER, aud: CITYPULSE_OIDC_AUDIENCE, iat: t - 10, nbf: t - 10, exp: t + 300,
  repository: 'pabloskycurro15/openshorts', repository_id: '1464063326', ref: 'refs/heads/main', event_name: 'schedule',
  workflow_ref: 'pabloskycurro15/openshorts/.github/workflows/citypulse-osm.yml@refs/heads/main',
};

async function sign(claims: Record<string, unknown>, kid = 'k1', key = keys.privateKey) {
  const head = `${enc({ alg: 'RS256', typ: 'JWT', kid })}.${enc(claims)}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head));
  return `${head}.${Buffer.from(sig).toString('base64url')}`;
}
const deps = () => ({ jwks: async () => [jwk], now: () => NOW });

beforeAll(async () => {
  keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)) as Jwk, kid: 'k1' };
});

describe('token OIDC de GitHub Actions', () => {
  it('acepta el flujo semanal de OSM de main de este repositorio', async () => {
    await expect(verifyGithubOidc(await sign(GOOD), deps())).resolves.toMatchObject({ ref: 'refs/heads/main' });
    await expect(verifyGithubOidc(await sign({ ...GOOD, event_name: 'workflow_dispatch' }), deps())).resolves.toBeTruthy();
  });

  const bad: [string, Record<string, unknown>, string][] = [
    ['otro emisor', { iss: 'https://evil.example' }, 'Emisor'],
    ['otra audiencia', { aud: 'sts.amazonaws.com' }, 'Audiencia'],
    ['caducado', { exp: t - 3600 }, 'caducado'],
    ['un fork (mismo nombre, otro id)', { repository_id: '999' }, 'Repositorio'],
    ['otra rama', { ref: 'refs/heads/claude/x', workflow_ref: 'pabloskycurro15/openshorts/.github/workflows/citypulse-osm.yml@refs/heads/claude/x' }, 'Rama'],
    ['otro flujo del repositorio', { workflow_ref: 'pabloskycurro15/openshorts/.github/workflows/citypulse-ci.yml@refs/heads/main' }, 'Flujo'],
    ['una pull request', { event_name: 'pull_request' }, 'Evento'],
  ];
  for (const [name, patch, msg] of bad) {
    it(`rechaza ${name}`, async () => {
      await expect(verifyGithubOidc(await sign({ ...GOOD, ...patch }), deps())).rejects.toThrow(msg);
    });
  }

  it('rechaza firmas falsas, claves desconocidas, alg distinto y basura', async () => {
    const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    await expect(verifyGithubOidc(await sign(GOOD, 'k1', other.privateKey), deps())).rejects.toThrow('Firma');
    await expect(verifyGithubOidc(await sign(GOOD, 'k2'), deps())).rejects.toThrow('desconocida');
    const [, p, s] = (await sign(GOOD)).split('.');
    await expect(verifyGithubOidc(`${enc({ alg: 'none', kid: 'k1' })}.${p}.${s}`, deps())).rejects.toThrow('Algoritmo');
    await expect(verifyGithubOidc('a.b', deps())).rejects.toBeInstanceOf(OidcError);
    await expect(verifyGithubOidc('%%%.%%%.%%%', deps())).rejects.toBeInstanceOf(OidcError);
  });

  it('la política apunta al flujo semanal de OSM en main', () => {
    expect(OSM_PUSH_POLICY.workflowPath).toBe('.github/workflows/citypulse-osm.yml');
    expect(OSM_PUSH_POLICY.ref).toBe('refs/heads/main');
  });
});
