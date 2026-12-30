/** Runs tools/heal.ts on all but one core: node tools/heal.mjs <pairs> */
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';

const pairs = Number(process.argv[2]) || 150;
const bundle = '.lab/build/heal.mjs';
await build({ entryPoints: ['tools/heal.ts'], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning' });
const run = (args) =>
  new Promise((done, fail) => spawn(process.execPath, [bundle, ...args.map(String)], { stdio: 'inherit' }).on('exit', (code) => (code ? fail(new Error(`stopped with ${code}`)) : done())));
mkdirSync('.lab/heal', { recursive: true });
const workers = Math.max(1, availableParallelism() - 1);
await Promise.all(Array.from({ length: workers }, (_, w) => run(['play', w, workers, pairs])));
await run(['report']);
