import { describe, expect, it } from 'vitest';
import { apply } from '../src/engine/game';
import type { Action, GameState } from '../src/engine/types';
import { LESSONS, TUTORIAL_CTX, tutorialStart } from '../src/store/tutorial';

const id = (s: GameState, cardId: string) => s.units.find((u) => u.cardId === cardId)!.uid;

/** What a learner does at each step that asks for something: a move first where it is needed. */
const ANSWERS: ((s: GameState) => Action[])[] = [
  () => [{ type: 'placeKing', x: 1 }],
  () => [{ type: 'summon', cardId: 'mako', x: 1, y: 3 }],
  () => [{ type: 'endTurn' }],
  (s) => [{ type: 'move', uid: id(s, 'mako'), x: 1, y: 2 }, { type: 'attack', uid: id(s, 'mako'), target: id(s, 'cheneus') }],
  () => [{ type: 'summon', cardId: 'marin', x: 0, y: 4 }],
  () => [{ type: 'endTurn' }],
  (s) => [{ type: 'move', uid: id(s, 'marin'), x: 0, y: 2 }, { type: 'ability', uid: id(s, 'marin'), target: id(s, 'mako') }],
  (s) => [{ type: 'attack', uid: id(s, 'dereo'), target: 90 }],
  (s) => [{ type: 'attack', uid: id(s, 'mako'), target: id(s, 'cheneus') }],
  () => [{ type: 'endTurn' }],
  (s) => [{ type: 'defend', uid: id(s, 'marin'), target: id(s, 'mako') }],
  () => [{ type: 'endTurn' }],
  (s) => [{ type: 'cycle', cardId: s.players[0].hand[0] }],
  (s) => [{ type: 'move', uid: id(s, 'mako'), x: 1, y: 1 }, { type: 'attack', uid: id(s, 'mako'), target: id(s, 'aurelle') }],
];

describe('tutorial', () => {
  it('starts with nobody on the board but the rival queen', () => {
    expect(tutorialStart().units.map((u) => u.cardId)).toEqual(['aurelle']);
  });

  it('can be played through exactly as written, and is won at the end', () => {
    let s = tutorialStart();
    let next = 0;
    const run = (a: Action) => {
      const step = apply(TUTORIAL_CTX, s, a);
      expect(step.state, JSON.stringify(a)).not.toBe(s);
      s = step.state;
    };
    for (const lesson of LESSONS) {
      if (!lesson.wants) continue;
      const actions = ANSWERS[next++](s);
      expect(lesson.wants(actions[actions.length - 1], s), lesson.text).toBe(true);
      actions.forEach(run);
      lesson.rival?.(s).forEach(run);
    }
    expect(next).toBe(ANSWERS.length);
    expect([s.phase, s.winner]).toEqual(['over', 0]);
    expect(s.obstacles).toHaveLength(0);
  });
});
