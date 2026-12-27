/**
 * "Continue with Google / Discord". The browser is sent to the provider and comes back with a token in
 * the address, which the server checks. The ids are public; there is no secret anywhere.
 */
import type { Provider } from './protocol';

const env = import.meta.env;
const IDS: Record<Provider, string> = { google: env.VITE_GOOGLE_CLIENT_ID ?? '', discord: env.VITE_DISCORD_CLIENT_ID ?? '' };

/** Only the ones that have been set up. */
export const PROVIDERS = (['google', 'discord'] as const).filter((p) => IDS[p]);
export const NAMES: Record<Provider, string> = { google: 'Google', discord: 'Discord' };
export const DISCORD_INVITE: string = env.VITE_DISCORD_INVITE ?? '';

export interface SignInReturn {
  provider: Provider;
  token: string;
  nonce: string;
  link: boolean; // adding it to the account already signed in
}

const KEY = 'crown-nemesis-oauth';
const PATIENCE = 15 * 60_000;
const random = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');

export function startSignIn(provider: Provider, link: boolean) {
  const state = random();
  const nonce = random();
  // localStorage, because a phone may come back from the provider's app in a new tab
  localStorage.setItem(KEY, JSON.stringify({ provider, state, nonce, link, at: Date.now() }));
  const query = new URLSearchParams({ client_id: IDS[provider], redirect_uri: `${location.origin}/`, state });
  if (provider === 'google') {
    query.set('response_type', 'id_token');
    query.set('scope', 'openid');
    query.set('nonce', nonce);
    query.set('prompt', 'select_account');
    location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${query}`);
  } else {
    query.set('response_type', 'token');
    query.set('scope', 'identify');
    location.assign(`https://discord.com/oauth2/authorize?${query}`);
  }
}

/**
 * If the page was opened by a provider sending the player back, what it brought. Only answers to a
 * sign-in this browser started count, and the token is taken out of the address at once.
 */
export function takeReturn(): SignInReturn | null {
  const params = new URLSearchParams(location.hash.slice(1));
  const state = params.get('state');
  if (!state) return null;
  history.replaceState(null, '', location.pathname + location.search);
  let sent: { provider: Provider; state: string; nonce: string; link: boolean; at: number } | null = null;
  try {
    sent = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    /* treated as no sign-in in progress */
  }
  localStorage.removeItem(KEY);
  if (!sent || sent.state !== state || Date.now() - sent.at > PATIENCE) return null;
  const token = params.get(sent.provider === 'google' ? 'id_token' : 'access_token');
  return token ? { provider: sent.provider, token, nonce: sent.nonce, link: sent.link } : null; // none: they cancelled
}
