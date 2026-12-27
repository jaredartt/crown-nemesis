/** A short, paged walk through the rules. Opens by itself for a new player, and from the settings. */
import { IconArrowLeft, IconArrowRight, IconCheck, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useApp } from '../store/app';
import type { StatusDef } from '../engine/types';
import { describeStatus } from '../engine/describe';

export function Tutorial() {
  const { rules, openTutorial } = useApp();
  const [page, setPage] = useState(0);

  const pages: [string, string[]][] = [
    ['The goal', ['Defeat the enemy king or queen. That is the only way to win.', 'Your king starts on your front row. Drag your king onto the board to begin.']],
    [
      'Your cards',
      [
        `You gain ${rules.coinsPerTurn} coins every turn, and your hand refills to ${rules.handSize}. Coins you do not spend are kept.`,
        'Drag a card onto the board, or tap it and then a tile. New cards go next to one of yours, and most wait a turn before acting.',
        'To read a card, press and hold it. With a mouse, just point at it.',
        'Items can be used on any valid target, then return to your deck.',
        `You may swap ${rules.cyclesPerTurn === 1 ? 'one card' : `${rules.cyclesPerTurn} cards`} from your hand each turn: drag it onto Swap.`,
      ],
    ],
    [
      'Your units',
      [
        'Tap a unit, then where it should stand. A list of orders opens beside it.',
        'Each unit may move, then attack, use its ability, protect an ally next to it or wait.',
        'A protected ally takes less damage until your next turn. No card can protect itself.',
      ],
    ],
    [
      'Fighting',
      [
        'An attack deals the strength of the attacker.',
        ...(rules.variance ? [`Every hit and heal lands up to ${rules.variance} above or below its number.`] : []),
        'If the target can reach back, it counters with half its strength, rounded up.',
        `Any blow may be a critical hit (${Math.round(rules.critChance * 100)}% chance, +${Math.round(rules.critBonus * 100)}% strength).`,
        `An attack may be parried (${Math.round(rules.parryChance * 100)}% chance): it is blocked, and the defender counters if it can reach.`,
        'Tap an enemy to see the forecast before you commit.',
      ],
    ],
    ['Statuses', rules.statuses.map((s: StatusDef) => `${s.name}: ${describeStatus(s)}`)],
    [
      'Good to know',
      [
        'Defeated cards and used items return to your deck, and are unlikely to come back right away.',
        'You have one minute per turn. A bar appears for the last 15 seconds.',
        'A turn with nothing left to do ends by itself.',
      ],
    ],
  ];
  const last = page === pages.length - 1;
  const [title, lines] = pages[page];
  const close = () => openTutorial(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') setPage((p) => Math.min(pages.length - 1, p + 1));
      else if (e.key === 'ArrowLeft') setPage((p) => Math.max(0, p - 1));
      else return;
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  return (
    <div className="modal">
      <div className="sheet tutorial" role="dialog" aria-label="Tutorial">
        <header>
          <small>
            Tutorial · {page + 1} of {pages.length}
          </small>
          <button className="icon-btn" onClick={close} title="Close">
            <IconX />
          </button>
        </header>
        <div className="lesson" key={page}>
          <h2>{title}</h2>
          {lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
        <div className="dots" aria-hidden>
          {pages.map(([t], i) => (
            <i key={t} className={i === page ? 'on' : ''} />
          ))}
        </div>
        <div className="steps">
          <button className="btn small ghost" disabled={!page} onClick={() => setPage(page - 1)}>
            <IconArrowLeft /> Back
          </button>
          <button className="btn small primary" onClick={() => (last ? close() : setPage(page + 1))}>
            {last ? 'Play' : 'Next'} {last ? <IconCheck /> : <IconArrowRight />}
          </button>
        </div>
      </div>
    </div>
  );
}
