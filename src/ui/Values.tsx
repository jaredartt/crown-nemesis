/** What each card is worth, in the Workshop: beside the card being edited, and all of them together. */
import { TEST_PAIRS, MORE_MATCHES, useMeasures, useValues } from '../bot/values';
import { advise, FAIR_FROM, FAIR_TO, PAR, price, scored, verdict, worthOf, type Change, type Part } from '../engine/worth';
import type { CardDef, Ctx } from '../engine/types';

const signed = (n: number) => `${n >= 0.5 ? '+' : n <= -0.5 ? '−' : ''}${Math.round(Math.abs(n))}`;
const count = (n: number) => n.toLocaleString('en-US');

export function Score({ score }: { score: number }) {
  return <b className={`score ${verdict(score)}`}>{score.toFixed(1)}</b>;
}

/** The score of one card, small, for the list. */
export function CardScore({ card, ctx }: { card: CardDef; ctx: Ctx }) {
  const { measures, own } = useMeasures();
  return scored(card) ? <Score score={worthOf(measures, card, ctx.lib, own).score} /> : null;
}

const PARTS: [Part, string][] = [['life', 'Life'], ['attack', 'Attack'], ['move', 'Move'], ['reach', 'Reach'], ['traits', 'Traits'], ['ability', 'Ability']];

const describe = (c: Change, card: CardDef) =>
  Object.entries(c.patch)
    .map(([k, v]) => (k === 'cost' ? `cost ${v}` : `${{ life: 'life', strength: 'attack', speed: 'move', reach: 'reach' }[k as 'life']} ${signed((v as number) - (card[k as 'life'] as number))}`))
    .join(', ');

/** Follows the card as it is edited. */
export function CardValue({ card, ctx, onChange }: { card: CardDef; ctx: Ctx; onChange: (c: CardDef) => void }) {
  const { measures, own } = useMeasures();
  const running = useValues((s) => s.running);
  if (!scored(card)) return null;
  const w = worthOf(measures, card, ctx.lib, own);
  const tips = advise(measures, card, ctx.lib, own);
  const testing = running && w.ability && running.what === w.ability.key ? running : null;
  const kind = verdict(w.score);
  return (
    <>
      {/* the score stays on screen while the numbers under it are changed */}
      <section className="block value">
        <div className="value-head">
          <Score score={w.score} />
          <p>
            <strong>{kind === 'fair' ? 'Fair for its cost' : kind === 'weak' ? 'Too weak for its cost' : 'Too strong for its cost'}</strong>
            <span>
              Worth {Math.round(w.points)}. {card.type === 'king' ? 'An average king is' : `A ${card.cost}-fragment card should be`} {Math.round(w.price)}. Value {signed(w.value)}.
            </span>
          </p>
        </div>
      </section>
      <section className="block">
        <h3>Value</h3>
        <div>
        <dl className="value-parts">
          {PARTS.filter(([part]) => Math.abs(w.parts[part]) >= 0.5 || part === 'life' || part === 'attack').map(([part, label]) => (
            <div key={part}>
              <dt>{label}</dt>
              <dd>{Math.round(w.parts[part])}</dd>
            </div>
          ))}
        </dl>
        {tips.length > 0 && (
          <div className="value-tips">
            {tips.map((tip) => (
              <button key={describe(tip, card)} className="pill" onClick={() => onChange({ ...card, ...tip.patch })}>
                {describe(tip, card)} → {tip.score.toFixed(1)}
              </button>
            ))}
          </div>
        )}
        {w.ability && (
          <div className="value-test">
            <p>
              {w.ability.matches
                ? `Its ability was measured in ${count(w.ability.matches)} matches: ${signed(w.ability.points)}, give or take ${Math.max(1, Math.round('error' in w.ability ? w.ability.error : 0))}.`
                : `Its ability has not been tested as it is now. ${signed(w.ability.points)} is a rough guess.`}
            </p>
            {testing ? (
              <button className="btn small" onClick={useValues.getState().stop}>
                Stop ({testing.done} / {testing.total} pairs)
              </button>
            ) : (
              <button className={`btn small ${w.ability.matches ? '' : 'primary'}`} disabled={!!running} onClick={() => useValues.getState().test(ctx, card)}>
                {w.ability.matches ? `Test ${count(TEST_PAIRS * 2)} more matches` : `Test it (${count(TEST_PAIRS * 2)} matches)`}
              </button>
            )}
          </div>
        )}
        </div>
      </section>
    </>
  );
}

/** Every card in order of score, what each status is worth, and more matches to sharpen it all. */
export function ValuesPage({ ctx, open }: { ctx: Ctx; open: (id: string) => void }) {
  const { measures, own } = useMeasures();
  const running = useValues((s) => s.running);
  const added = useValues((s) => s.field.length);
  const rows = Object.values(ctx.lib)
    .filter((c) => scored(c) && !c.token)
    .map((c) => ({ c, w: worthOf(measures, c, ctx.lib, own) }))
    .sort((a, b) => b.w.score - a.w.score);
  const playing = running?.what === 'field' ? running : null;
  return (
    <div className="editor rules values">
      <section className="block">
        <h3>How to read it</h3>
        <div>
          <p>
            A score of {PAR} means a card does exactly what its cost should buy. From {FAIR_FROM} to {FAIR_TO} is fair. Below that it is too weak; above it
            is a bargain that should cost more. Worth is counted in points: one point is what one more life is worth.
          </p>
          <p>
            A 1-fragment card should be worth {Math.round(price(measures, 1))}, and each fragment more should buy {Math.round(price(measures, 2) - price(measures, 1))}{' '}
            more. So a stronger card is fine as long as it costs more.
          </p>
          <p>
            Measured from {count(measures.matches)} matches of the computer at its hardest against itself. It shows what a card is worth in its hands, so a clever
            trick it does not see is worth more to you than the score says.
          </p>
          <div className="row">
            {playing ? (
              <button className="btn small" onClick={useValues.getState().stop}>
                Stop ({count(playing.done)} / {count(playing.total)})
              </button>
            ) : (
              <button className="btn small primary" disabled={!!running} onClick={() => useValues.getState().more(ctx)}>
                Play {count(MORE_MATCHES)} more matches
              </button>
            )}
            <button className="btn small ghost" disabled={!added && !Object.keys(own).length} onClick={useValues.getState().forget}>
              Forget this device’s matches
            </button>
          </div>
        </div>
      </section>
      <section className="block">
        <h3>Cards</h3>
        <div>
          <table>
            <thead>
              <tr>
                <th>Card</th>
                <th>Cost</th>
                <th>Worth</th>
                <th>Value</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, w }) => (
                <tr key={c.id} onClick={() => open(c.id)}>
                  <td>
                    <button>{c.name}</button>
                  </td>
                  <td>{c.type === 'king' ? 'King' : c.cost}</td>
                  <td>{Math.round(w.points)}</td>
                  <td>{signed(w.value)}</td>
                  <td>
                    <Score score={w.score} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="block">
        <h3>What a status is worth</h3>
        <div>
          <p>Points added to a card by giving it “a hit also does this”.</p>
          <dl className="value-parts">
            {ctx.rules.statuses
              .filter((s) => measures.statuses[s.id])
              .sort((a, b) => measures.statuses[b.id].points - measures.statuses[a.id].points)
              .map((s) => (
                <div key={s.id}>
                  <dt>{s.name}</dt>
                  <dd>{signed(measures.statuses[s.id].points)}</dd>
                </div>
              ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
