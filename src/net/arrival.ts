/** The match link a visit was opened with. */
import { readMatchId } from './invite';

const KEY = 'crown-nemesis-invite';

/** The match link this visit was opened with, kept until it is used so that signing in does not lose it. */
export function arrivedBy(): string {
  const url = new URL(location.href);
  const fresh = readMatchId(url.searchParams.get('game') ?? '');
  if (url.searchParams.has('game')) {
    url.searchParams.delete('game');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  try {
    if (fresh) sessionStorage.setItem(KEY, fresh);
    return fresh || (sessionStorage.getItem(KEY) ?? '');
  } catch {
    return fresh;
  }
}

export function forgetArrival() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing was kept */
  }
}
