/**
 * Runs the card-value measurements on any computer, using all but one of its cores. Each stage picks up
 * where it left off, so it can be stopped with Ctrl+C and started again. See docs/card-values.md.
 *
 *   node tools/measure.mjs field 16000    matches between made-up cards: what each number is worth
 *   node tools/measure.mjs mirror 200     mirror pairs for every ability and status
 *   node tools/measure.mjs values         writes src/data/worth.json and prints the scores
 *   node tools/measure.mjs check 60       pairs of each card against a fair stand-in, then the report
 *   node tools/measure.mjs apply          puts the check's results into the scores
 */
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';

const [stage, count, only] = process.argv.slice(2); // only: mirror probes whose names start with this
if (!['field', 'mirror', 'values', 'check', 'apply'].includes(stage) || (!['values', 'apply'].includes(stage) && !Number(count))) {
  console.error('usage: node tools/measure.mjs field|mirror|check <count>, or: node tools/measure.mjs values');
  process.exit(1);
}

const bundle = `.lab/build/${stage}.mjs`;
await build({ entryPoints: [`tools/${stage === 'apply' ? 'check' : stage}.ts`], bundle: true, platform: 'node', format: 'esm', outfile: bundle, logLevel: 'warning' });
const run = (args) =>
  new Promise((done, fail) => spawn(process.execPath, [bundle, ...args], { stdio: 'inherit' }).on('exit', (code) => (code ? fail(new Error(`stopped with ${code}`)) : done())));

if (stage === 'values') await run(['.lab/field', '.lab/mirror']);
else if (stage === 'apply') await run(['apply', '.lab/check']);
else {
  mkdirSync(`.lab/${stage}`, { recursive: true });
  const workers = Math.max(1, availableParallelism() - 1);
  console.log(`${stage}: ${count}, in ${workers} processes`);
  const started = Date.now();
  await Promise.all(
    Array.from({ length: workers }, (_, w) => {
      const args = [w, workers, count, `.lab/${stage}/${w}.txt`, ...(only ? [only] : [])].map(String);
      return run(stage === 'check' ? ['play', ...args] : args);
    }),
  );
  console.log(`${stage} done in ${Math.round((Date.now() - started) / 60000)} minutes`);
  if (stage === 'check') await run(['report', '.lab/check']);
}
