import { IconCrownFilled } from '@tabler/icons-react';
import { PLACEMENTS, rankOf } from '../net/mmr';
import { tr, rankName } from '../lang';

/** Your rank and division, or how far through the placement matches you are. */
export function RankLine({ mmr, played }: { mmr: number; played: number }) {
  if (played < PLACEMENTS)
    return (
      <p className="rank" style={{ ['--c' as string]: '#8c96a6' }}>
        <i />{' '}{tr('Unranked')}{' '}<small>{tr('placement {n} of {total}', { n: played, total: PLACEMENTS })}</small>
      </p>
    );
  const rank = rankOf(mmr);
  return (
    <p className="rank" style={{ ['--c' as string]: rank.color }}>
      <i /> {rankName(rank.name)} {rank.division && <small>{tr('Division')}{' '}{rank.division}</small>}
    </p>
  );
}

const label = (mmr: number) => `${rankName(rankOf(mmr).name)} ${rankOf(mmr).division}`;

/** The step of the ladder an MMR stands on: where it starts, where it ends and what comes next. */
function stepOf(mmr: number) {
  const here = label(mmr);
  let from = mmr;
  while (from > 0 && label(from - 1) === here) from--;
  let to = mmr + 1;
  while (to < mmr + 400 && label(to) === here) to++;
  const above = label(to);
  return { from, to, next: above === here ? null : above };
}

/** Your rank as the thing to look at: its badge, its name and how far the next one is. */
export function RankCrest({ mmr, played }: { mmr: number; played: number }) {
  const placed = played >= PLACEMENTS;
  const rank = rankOf(mmr);
  const tier = rank.name.match(/ (I+)$/)?.[1];
  const step = stepOf(mmr);
  return (
    <div className="crest" style={{ ['--c' as string]: placed ? rank.color : '#8c96a6' }}>
      <div className="badge" aria-hidden>
        <i />
        <i />
        <b>{!placed ? '?' : (tier ?? <IconCrownFilled />)}</b>
      </div>
      <h3>{placed ? rankName(rank.name.replace(/ I+$/, '')) : tr('Unranked')}</h3>
      {placed && (
        <p className="mmr">
          {mmr} <small>MMR</small>
        </p>
      )}
      {!placed ? (
        <>
          <div className="pips-row" role="img" aria-label={tr('{played} of {total} placement matches played', { played, total: PLACEMENTS })}>
            {Array.from({ length: PLACEMENTS }, (_, i) => (
              <i key={i} className={i < played ? 'on' : ''} />
            ))}
          </div>
          <small>
            {tr(PLACEMENTS - played === 1 ? '{n} placement to your first rank' : '{n} placements to your first rank', { n: PLACEMENTS - played })}
          </small>
        </>
      ) : (
        <>
          <div className="progress">
            <i style={{ width: step.next ? `${((mmr - step.from) / (step.to - step.from)) * 100}%` : '100%' }} />
          </div>
          <small>
            {rank.division && `Division ${rank.division}`}
            {step.next && ` · ${step.to - mmr} MMR to the next`}
          </small>
        </>
      )}
    </div>
  );
}
