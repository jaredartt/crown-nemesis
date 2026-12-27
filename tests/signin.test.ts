import { afterEach, describe, expect, it, vi } from 'vitest';
import { identify } from '../server/src/signin';

const ids = { GOOGLE_CLIENT_ID: 'game.apps.googleusercontent.com', DISCORD_CLIENT_ID: '42' };
const b64 = (data: ArrayBuffer | string) =>
  btoa(String.fromCharCode(...new Uint8Array(typeof data === 'string' ? new TextEncoder().encode(data) : data)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const answer = (data: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data))));
afterEach(() => vi.unstubAllGlobals());

const pair = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
);
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };

async function idToken(claims: Record<string, unknown> = {}) {
  const head = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
  const body = b64(JSON.stringify({ iss: 'https://accounts.google.com', aud: ids.GOOGLE_CLIENT_ID, exp: Date.now() / 1000 + 600, nonce: 'n1', sub: '777', ...claims }));
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64(signature)}`;
}

describe('Google sign-in', () => {
  it('accepts a token Google signed for this game', async () => {
    answer({ keys: [jwk] });
    expect(await identify(ids, 'google', await idToken(), 'n1')).toBe('google:777');
  });

  it('refuses tokens for another app, stale, replayed or tampered with', async () => {
    answer({ keys: [jwk] });
    expect(await identify(ids, 'google', await idToken({ aud: 'someone-else' }), 'n1')).toBeNull();
    expect(await identify(ids, 'google', await idToken({ exp: 1 }), 'n1')).toBeNull();
    expect(await identify(ids, 'google', await idToken(), 'another-nonce')).toBeNull();
    const [head, , signature] = (await idToken()).split('.');
    const forged = b64(JSON.stringify({ iss: 'https://accounts.google.com', aud: ids.GOOGLE_CLIENT_ID, exp: 9e9, nonce: 'n1', sub: '1' }));
    expect(await identify(ids, 'google', `${head}.${forged}.${signature}`, 'n1')).toBeNull();
  });
});

describe('Discord sign-in', () => {
  it('accepts only tokens issued to this game', async () => {
    answer({ application: { id: '42' }, user: { id: '9' } });
    expect(await identify(ids, 'discord', 't', '')).toBe('discord:9');
    answer({ application: { id: '43' }, user: { id: '9' } });
    expect(await identify(ids, 'discord', 't', '')).toBeNull();
  });

  it('is off until the app is set up', async () => {
    expect(await identify({}, 'discord', 't', '')).toBeNull();
  });
});
