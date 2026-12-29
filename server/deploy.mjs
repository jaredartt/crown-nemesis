/**
 * Publishes the server once nobody is mid-match, so no game is cut off. Does nothing if the code that
 * would be published is already running. A push to main runs this too (.github/workflows/deploy.yml).
 *   npm run deploy              waits for running matches to end
 *   npm run deploy -- --now     publishes at once
 *   npm run deploy -- --force   publishes even if nothing changed
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
// run with this Node: Windows cannot start `npx` without a shell
const WRANGLER = join(HERE, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const wrangler = (args, stdio) => spawnSync(process.execPath, [WRANGLER, ...args], { cwd: HERE, stdio });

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

/** Changes when the bundled code or its settings do; screens and styles don't reach it. */
function stamp() {
  const out = mkdtempSync(join(tmpdir(), 'crown-server-'));
  const built = wrangler(['deploy', '--dry-run', '--outdir', out], 'pipe');
  if (built.status !== 0) {
    console.error(String(built.stderr));
    process.exit(1);
  }
  return createHash('sha256').update(readFileSync(join(out, 'index.js'))).update(readFileSync(join(HERE, 'wrangler.jsonc'))).digest('hex').slice(0, 16);
}

const build = stamp();
const running = await fetch(`${server()}/version`)
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);
if (running?.build === build && !process.argv.includes('--force')) {
  console.log('The server is already up to date.');
  process.exit(0);
}

if (!process.argv.includes('--now')) {
  try {
    await quiet();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
process.exit(wrangler(['deploy', '--var', `BUILD:${build}`], 'inherit').status ?? 1);
