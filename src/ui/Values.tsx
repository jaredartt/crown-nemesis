/** What each card is worth, in the Workbench: beside the card being edited, and all of them together. */
import { abilityPairs, CHECK_PAIRS, MORE_MATCHES, statusKey, TEST_PAIRS, useMeasures, useValues } from '../bot/values';
import { advise, price, scored, worthOf, type Change, type Part, type Worth } from '../engine/worth';
import type { CardDef, Ctx } from '../engine/types';
import { tr } from '../lang';
import { cardName } from '../lang/card';

const TRUST = {
  tested: 'Tested as it is.',
  polish: 'Estimate: a test would fine-tune it.',
  test: 'Needs a test: this value may be well off.',
};

const signed = (n: number) => `${n >= 0.5 ? '+' : n <= -0.5 ? '−' : ''}${Math.round(Math.abs(n))}`;
const count = (n: number) => n.toLocaleString('en-US');

/** What a card is worth in fragments, coloured by how that sits with its cost. */
export function Fragments({ w }: { w: Worth }) {
  return <b className={`score ${w.verdict}`}>{w.fragments.toFixed(2)}</b>;
}

/** The value of one card, small, for the list. */
export function CardScore({ card, ctx }: { card: CardDef; ctx: Ctx }) {
  const { measures, own } = useMeasures();
  return scored(card) ? <Fragments w={worthOf(measures, card, ctx.lib, own)} /> : null;
}

const PARTS: [Part, string][] = [['life', 'Life'], ['attack', 'Attack'], ['move', 'Move'], ['reach', 'Reach'], ['traits', 'Traits'], ['ability', 'Ability']];

const describe = (c: Change, card: CardDef) =>
  Object.entries(c.patch)
    .map(([k, v]) => (k === 'cost' ? `${tr('Cost')} ${v}` : `${{ life: tr('life'), strength: tr('attack'), speed: tr('move'), reach: tr('reach') }[k as 'life']} ${signed((v as number) - (card[k as 'life'] as number))}`))
    .join(', ');

/** Follows the card as it is edited. */
export function CardValue({ card, ctx, onChange }: { card: CardDef; ctx: Ctx; onChange: (c: CardDef) => void }) {
  const { measures, own } = useMeasures();
  const running = useValues((s) => s.running);
  const tests = useValues((s) => s.tests);
  if (!scored(card)) return null;
  const w = worthOf(measures, card, ctx.lib, own);
  const tips = advise(measures, card, ctx.lib, own);
  const testing = running && running.what === card.id ? running : null;
  const matches = 2 * (abilityPairs(card, ctx.lib, tests) + CHECK_PAIRS);
  const left = testing?.done ? Math.ceil((((Date.now() - testing.started) / testing.done) * (testing.total - testing.done)) / 60_000) : 0;
  const king = card.type === 'king';
  return (
    <>
      {/* the value stays on screen while the numbers under it are changed */}
      <section className="block value">
        <div className="value-head">
          <Fragments w={w} />
          <p>
            <strong>
              {king ? tr('Fragments · an average king is {n}', { n: w.due.toFixed(2) }) : tr('Fragments · suggested cost {n}', { n: w.suggested })}
              {w.trust === 'test' ? ' · needs a test' : ''}
            </strong>
            <span>
              {tr('Worth')}{' '}{Math.round(w.points)}{' '}{tr('points.')}{' '}{king ? '' : w.suggested === card.cost ? tr('It costs {n}, as suggested.', { n: card.cost }) : tr('It costs {n}.', { n: card.cost })}
            </span>
          </p>
          {!king && w.suggested !== card.cost && (
            <button className="btn small" onClick={() => onChange({ ...card, cost: w.suggested })}>
              {tr('Use')}{' '}{w.suggested}
            </button>
          )}
        </div>
      </section>
      <section className="block">
        <h3>{tr('Value')}</h3>
        <div>
        <dl className="value-parts">
          {(
            [
              [tr('Stats'), w.raw.stats],
              [tr('Ability'), w.raw.active],
              [tr('Passive'), w.raw.passive],
              [tr('Raw value'), w.raw.stats + w.raw.active + w.raw.passive],
            ] as const
          ).map(([label, points]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{Math.round(points)}</dd>
            </div>
          ))}
          <div>
            <dt>{tr('Adjustment')}</dt>
            <dd>{signed(w.adjustment)}</dd>
          </div>
          <div>
            <dt>{tr('Worth')}</dt>
            <dd>{Math.round(w.points)}</dd>
          </div>
        </dl>
        <p>
          {tr('Stats are')}{' '}
          {PARTS.filter(([part]) => part !== 'ability' && (Math.abs(w.parts[part]) >= 0.5 || part === 'life' || part === 'attack'))
            .map(([part, label]) => `${tr(label).toLowerCase()} ${Math.round(w.parts[part])}`)
            .join(', ')}
          {tr('. The adjustment is what matches showed that the formulas did not.')}
        </p>
        <div className="value-test">
          <p>
            {tr(TRUST[w.trust])}
            {w.played ? ` ${count(w.played)} matches of this card.` : ''}
          </p>
          {testing ? (
            <button className="btn small" onClick={useValues.getState().stop}>
              {tr('Stop (')}{testing.done} / {testing.total}{left ? `, about ${left} min left` : ''})
            </button>
          ) : (
            <button className={`btn small ${w.trust === 'tested' ? '' : 'primary'}`} disabled={!!running} onClick={() => useValues.getState().test(ctx, card)}>
              {tr('Test card (')}{count(matches)}{' '}{tr('matches)')}
            </button>
          )}
        </div>
        {tips.length > 0 && (
          <div className="value-tips">
            {tips.map((tip) => (
              <button key={describe(tip, card)} className="pill" onClick={() => onChange({ ...card, ...tip.patch })}>
                {describe(tip, card)} → {tip.fragments.toFixed(2)}
              </button>
            ))}
          </div>
        )}
        </div>
      </section>
    </>
  );
}

/** Every card in order of value, what each status is worth, and more matches to sharpen it all. */
export function ValuesPage({ ctx, open }: { ctx: Ctx; open: (id: string) => void }) {
  const { measures, own } = useMeasures();
  const running = useValues((s) => s.running);
  const added = useValues((s) => s.field.length);
  const rows = Object.values(ctx.lib)
    .filter((c) => scored(c) && !c.token)
    .map((c) => ({ c, w: worthOf(measures, c, ctx.lib, own) }))
    .sort((a, b) => b.w.fragments - a.w.fragments);
  const step = price(measures, 2) - price(measures, 1);
  const tests = useValues((s) => s.tests);
  const stale = (measures as { stale?: string[] }).stale ?? [];
  const playing = running?.what === 'field' ? running : null;
  return (
    <div className="editor rules values">
      <section className="block">
        <h3>{tr('How to read it')}</h3>
        <div>
          <p>
            {tr('Worth is counted in points: one point is what one more life is worth. A 1-fragment card should be worth')}{' '}{Math.round(price(measures, 1))}{' '}{tr('points, and each fragment more buys')}{' '}{Math.round(step)}.
          </p>
          <p>{tr('A card’s value in fragments is what its points would cost. The suggested cost rounds it, a half going up. You can always set another.')}</p>
          <p>
            {tr('Measured from')}{' '}{count(measures.matches)}{' '}{tr('matches of the computer at its hardest against itself. It shows what a card is worth in its hands, so a clever trick it does not see is worth more to you than the value says.')}
          </p>
          <div className="row">
            {playing ? (
              <button className="btn small" onClick={useValues.getState().stop}>
                {tr('Stop (')}{count(playing.done)} / {count(playing.total)})
              </button>
            ) : (
              <button className="btn small primary" disabled={!!running} onClick={() => useValues.getState().more(ctx)}>
                {tr('Play')}{' '}{count(MORE_MATCHES)}{' '}{tr('more matches')}
              </button>
            )}
            <button className="btn small ghost" disabled={!added && !Object.keys(own).length} onClick={useValues.getState().forget}>
              {tr('Forget this device’s matches')}
            </button>
          </div>
        </div>
      </section>
      <section className="block">
        <h3>{tr('Cards')}</h3>
        <div>
          <table>
            <thead>
              <tr>
                <th>{tr('Card')}</th>
                <th>{tr('Cost')}</th>
                <th>{tr('Points')}</th>
                <th>{tr('Fragments')}</th>
                <th>{tr('Suggested')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, w }) => (
                <tr key={c.id} onClick={() => open(c.id)}>
                  <td>
                    <button>{cardName(c)}</button>
                  </td>
                  <td>{c.type === 'king' ? tr('King') : c.cost}</td>
                  <td>{Math.round(w.points)}</td>
                  <td>
                    <Fragments w={w} />
                  </td>
                  <td>{c.type === 'king' ? '–' : w.suggested}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="block">
        <h3>{tr('What a status is worth')}</h3>
        <div>
          <p>
            {tr('What a card gains from “a hit also does this” (for Protected, shielding its neighbours every turn). Change a status under Rules, then test it here:')}{' '}{2 * TEST_PAIRS}{' '}{tr('matches a press, and more presses make it surer.')}
          </p>
          {ctx.rules.statuses.map((s) => {
            const tried = tests[statusKey(s)];
            const value = measures.statuses[s.id];
            const testing = running?.what === s.id ? running : null;
            return (
              <div className="value-test" key={s.id}>
                <p>
                  <strong>{tr(s.name)}</strong>
                  {value ? ` ${(value.points / step).toFixed(2)} fragments (${Math.round(value.points)} points, give or take ${(value.error / step).toFixed(2)} fragments)` : ' not measured'}
                  {tried ? `. ${count(tried.n * 2)} matches here.` : stale.includes(s.id) ? '. Measured before it last changed: test it.' : '.'}
                </p>
                {testing ? (
                  <button className="btn small" onClick={useValues.getState().stop}>
                    {tr('Stop (')}{testing.done} / {testing.total})
                  </button>
                ) : (
                  <button className="btn small" disabled={!!running} onClick={() => useValues.getState().testStatus(ctx, s)}>
                    {tr('Test')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
