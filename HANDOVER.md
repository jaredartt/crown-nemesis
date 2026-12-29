# Handover: finish the card scores (written 2026-12-29 on the Mac)

For the Claude session that continues this on the owner's PC. Delete this file before merging into `main`. Nothing on this branch is published yet; a push to `main` publishes.

## What the owner asked

- A score from 0 to 10 and up for every card: how much it does for what it costs, moving live in the Workshop as a card is edited, with a button to test an ability in matches. Every published card should score 8.5 to 10.
- Fix a score with cost first (1 to 8 fragments; stronger cards may cost more), then life or attack in steps of 5.
- "Make sure it translates into the scoring so I always know if a card is actually good or not."
- **A turn now brings 3 fragments, not 2** (decided 2026-12-29). Already changed here, with the saved-rules upgrade.
- The owner likes short, plain answers.

## Where it stands

Built and working: `src/engine/{worth,fit,lab}.ts`, `src/bot/values.ts`, `src/ui/Values.tsx`, the tools in `tools/`, `docs/card-values.md`, `tests/worth.test.ts`.

Everything measured was measured with **2** fragments, so `src/data/worth.json`, the new costs in `src/data/cards.ts` and the 0.52 changelog entry are out of date. Measure again, rebalance again, rewrite that entry (and mention the 3 fragments).

## Run the measurements

```bash
npm ci
node tools/measure.mjs field 16000
node tools/measure.mjs mirror 200
node tools/measure.mjs values
node tools/measure.mjs check 60
```

Stop the computer from sleeping while these run. On the Mac (M3 Max, 14 cores) with 2 fragments: field about 80 minutes; mirror matches are about 6 times slower each than field ones (200 pairs is about 12,000 matches, some 4 to 5 hours); check about an hour.

## The problem still to solve

The last step on the Mac was `check`: each card against a plain stand-in of the same cost that the formula calls exactly fair. A fair card should win about half. It did not for several (2 fragments, about 55 to 80 matches each):

| Card | Score | Won |
| --- | --- | --- |
| Wuzu (cost 2) | 9.5 | 96% |
| Cheneus (cost 3) | 9.6 | 91% |
| Nara | 10.0 | 74% |
| Mako, Marin, Himanta | 9.5 to 9.9 | 68 to 71% |
| Staccata, Lium, Veyl | 8.5 to 9.0 | 36 to 40% |

Score and win rate only moved together at 0.67, and cards won 58% on average. So **do not publish costs on the fit alone.** The likely reasons: an ability's value was measured at one cost and assumed to be the same at another (Wuzu and Cheneus got much cheaper, and both abilities add up turn after turn), and plain stand-ins may be a little weak.

What to do: make the head-to-head part of the score. After `values`, run `check`, and for each card add the difference it shows to what the card is worth, in points: `log(share / (1 - share)) / (kappa * delivered(dear, cost))` (see `measured` in `worth.ts`). Store it in `worth.json` by card, so the Workshop score uses it while the card is as measured, and says it is an estimate once the card is changed. Then rebalance, and run `check` again (into an empty `.lab/check`) until cards are close to half.

## Then publish

`npm test`, `npx tsc --noEmit -p .`, `npm run build`, the server test (`server/e2e.ts` against `wrangler dev`), merge into `main`, push, check the deploy run, and deploy the server (`cd server && npm run deploy`; the repository has no Cloudflare secret, so CI skips it, and the PC has to be signed in to the owner's Cloudflare account).
