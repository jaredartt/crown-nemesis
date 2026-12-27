/**
 * Publishes the server once nobody is mid-match, so no game is cut off.
 *   npm run deploy            waits for running matches to end
 *   npm run deploy -- --now   publishes at once
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PATIENCE = 45 * 60_000;

const server = () => /VITE_SERVER=(\S+)/.exec(readFileSync(new URL('../.env.production', import.meta.url), 'utf8'))?.[1];

/** Resolves once the server reports no live matches. */
const quiet = () =>
  new Promise((done, fail) => {
    const ws = new WebSocket(`${server().replace(/^http/, 'ws')}/ws`, { headers: { Origin: 'https://crownnemesis.com' } });
    const giveUp = setTimeout(() => fail(new Error('Matches are still running. Try again later, or add --now.')), PATIENCE);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'list' }));
    ws.onerror = () => fail(new Error('Could not ask the server about running matches. Add --now to publish anyway.'));
    ws.onclose = () => fail(new Error('The server hung up while we waited. Run it again.'));
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.t !== 'matches') return;
      if (msg.list.length) return console.log(`Waiting for ${msg.list.length} running match(es) to end…`);
      clearTimeout(giveUp);
      ws.onclose = null;
      ws.close();
      done();
    };
  });

if (!process.argv.includes('--now')) {
  try {
    await quiet();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
process.exit(spawnSync('npx', ['wrangler', 'deploy'], { stdio: 'inherit' }).status ?? 1);
