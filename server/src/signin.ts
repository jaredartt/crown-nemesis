/**
 * Whose Google or Discord sign-in is this? The browser brings the token the provider handed it, and we
 * ask the provider (or check its signature) that it was made for this game. Neither needs a client secret.
 */
import type { Provider } from '../../src/net/protocol';

export interface ProviderIds {
  GOOGLE_CLIENT_ID?: string;
  DISCORD_CLIENT_ID?: string;
}

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const part = <T>(s: string) => JSON.parse(new TextDecoder().decode(bytes(s))) as T;

type Jwk = JsonWebKey & { kid: string };
let keys: { list: Jwk[]; until: number } | undefined;

async function googleKey(kid: string) {
  if (!keys || keys.until < Date.now() || !keys.list.some((k) => k.kid === kid)) {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
    if (!res.ok) return undefined;
    keys = { list: ((await res.json()) as { keys: Jwk[] }).keys, until: Date.now() + 3_600_000 };
  }
  return keys.list.find((k) => k.kid === kid);
}

async function google(clientId: string, token: string, nonce: string) {
  const [head, body, signature] = token.split('.');
  const header = part<{ kid: string; alg: string }>(head);
  if (header.alg !== 'RS256') return null;
  const jwk = await googleKey(header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(signature), new TextEncoder().encode(`${head}.${body}`)))) return null;
  const claims = part<{ iss: string; aud: string; exp: number; nonce?: string; sub?: string }>(body);
  const ours = (claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com') && claims.aud === clientId;
  return ours && claims.exp * 1000 > Date.now() && claims.nonce === nonce && claims.sub ? claims.sub : null;
}

async function discord(clientId: string, token: string) {
  const res = await fetch('https://discord.com/api/v10/oauth2/@me', {
    headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'crown-nemesis (https://crownnemesis.com, 1.0)' },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { application?: { id?: string }; user?: { id?: string } };
  // a token made for some other app must not open an account here
  return data.application?.id === clientId ? (data.user?.id ?? null) : null;
}

/** A lasting id such as `google:1234`, or null if the sign-in is not good. */
export async function identify(ids: ProviderIds, provider: Provider, token: string, nonce: string): Promise<string | null> {
  try {
    const clientId = provider === 'google' ? ids.GOOGLE_CLIENT_ID : provider === 'discord' ? ids.DISCORD_CLIENT_ID : '';
    if (!clientId || !token) return null;
    const who = provider === 'google' ? await google(clientId, token, nonce) : await discord(clientId, token);
    return who ? `${provider}:${who}` : null;
  } catch {
    return null;
  }
}
