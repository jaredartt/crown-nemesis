import { PLACEMENTS, rankOf } from '../net/mmr';

/** Your rank and division, or how far through the placement matches you are. */
export function RankLine({ mmr, played }: { mmr: number; played: number }) {
  if (played < PLACEMENTS)
    return (
      <p className="rank" style={{ ['--c' as string]: '#8c96a6' }}>
        <i /> Unranked <small>placement {played} of {PLACEMENTS}</small>
      </p>
    );
  const rank = rankOf(mmr);
  return (
    <p className="rank" style={{ ['--c' as string]: rank.color }}>
      <i /> {rank.name} {rank.division && <small>Division {rank.division}</small>}
    </p>
  );
}
