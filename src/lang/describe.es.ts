/**
 * What a card does, said in Spanish from its data: the twin of `engine/describe.ts`. `low(…)` and the like
 * print the first word and keep the rest for its speech bubble.
 */
import type { AbilityDef, CardDef, Condition, Ctx, Effect, StatusDef, Trigger } from '../engine/types';
import { cardName } from './card';
import { tr } from './index';

const status = (ctx: Ctx, id: string) => tr(ctx.rules.statuses.find((s) => s.id === id)?.name ?? id).toLowerCase();
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const chance = (n: number, what: string) => `${n >= 0 ? 'más' : 'menos'}(${signed(n)}%) ${what}`;
const tiles = (n: number) => `${n} casilla${n === 1 ? '' : 's'}`;
const cap = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const low = (s: string) => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;
const STAT: Record<string, string> = { strength: 'fuerza', life: 'vida', speed: 'movimiento', reach: 'alcance', damageDealt: 'daño infligido' };
const CLASS = (tag: string) => tr(tag).toLowerCase();
const KIND: Record<string, string> = { king: 'un rey', unit: 'una unidad', structure: 'una estructura', item: 'un objeto' };
const KINDS: Record<string, string> = { king: 'los reyes', unit: 'las unidades', structure: 'las estructuras', item: 'los objetos' };

function condition(ctx: Ctx, c: Condition): string {
  switch (c.type) {
    case 'status':
      return `que esté ${status(ctx, c.status)}`;
    case 'tag':
      return `de clase ${CLASS(c.tag)}`;
    case 'cardType':
      return `que sea ${KIND[c.cardType]}`;
    case 'notCardType':
      return `excepto a ${KINDS[c.cardType]}`;
    case 'lifeAtMost':
      return `con ${c.value} de vida o menos`;
    case 'selfLifeAtMost':
      return `si le quedan ${c.value} de vida o menos`;
    case 'selfLifePct':
      return `si le queda poca(${c.value}% de vida o menos) vida`;
    case 'notStatus':
      return `que no esté ${status(ctx, c.status)}`;
    case 'damaged':
      return 'que esté herido';
  }
}

/** Who it falls on, and whether that is more than one. */
function target(ab: AbilityDef, item: boolean): [string, boolean] {
  const one = { ally: 'un aliado', enemy: 'un enemigo', any: 'una unidad' }[ab.side];
  const many = { ally: 'los aliados', enemy: 'los enemigos', any: 'las unidades' }[ab.side];
  const all = { ally: 'todos los aliados', enemy: 'todos los enemigos', any: 'todas las unidades' }[ab.side];
  const others = { ally: 'los demás aliados', enemy: 'los demás enemigos', any: 'las demás cartas' }[ab.side];
  const within = ab.radius ? ` a ${tiles(ab.radius)} o menos` : ' a su alcance';
  switch (ab.who) {
    case 'self':
      return ['sí misma', false];
    case 'chosen':
      return [`${one}${item ? '' : within}`, false];
    case 'tile':
      return [`una casilla vacía${within}`, false];
    case 'two':
      return [`dos ${{ ally: 'aliados', enemy: 'enemigos', any: 'cartas' }[ab.side]}${within}`, true];
    case 'adjacent':
      return [`${many} adyacentes`, true];
    case 'around':
      return [`${others}${within}`, true];
    case 'within':
      return [`${many}${within}`, true];
    case 'all':
      return [all, true];
    case 'king':
      return [ab.side === 'enemy' ? 'el rey enemigo' : 'tu rey', false];
    case 'foe':
      return [ab.when === 'onStep' ? 'quien la pise' : 'el otro combatiente', false];
  }
}

function effect(ctx: Ctx, e: Effect, to: string, many: boolean, self: boolean): string {
  const n = many ? 'n' : '';
  const a = `a ${to}`;
  // the card itself needs no naming as the one a thing happens to
  const who = self ? '' : `${to} `;
  // "it" and "them", for what a second effect does to the same ones: they go before the verb
  const it = to === 'él' || to === 'ellos';
  if (it && e.type === 'damage') return `le${many ? 's' : ''} inflige ${e.amount}`;
  if (it && e.type === 'heal') return `lo${many ? 's' : ''} cura ${e.amount}`;
  if (it && e.type === 'status') return `lo${many ? 's' : ''} deja ${status(ctx, e.status)}${many ? 's' : ''}`;
  if (it && e.type === 'cleanse') return `le${many ? 's' : ''} quita los estados`;
  const fem = /^(las |una |todas |dos cartas)/.test(to);
  switch (e.type) {
    case 'damage':
      return `inflige ${e.amount} ${a}`;
    case 'heal':
      return self ? `recupera ${e.amount} de vida` : `cura ${e.amount} ${a}`;
    case 'status':
      return self ? `queda ${status(ctx, e.status)}` : `deja ${fem ? status(ctx, e.status).replace(/o$/, 'a') : status(ctx, e.status)}${many ? 's' : ''} ${a}`;
    case 'cleanse':
      return self ? 'se quita los estados' : `quita los estados ${a}`;
    case 'strike':
      return `golpea ${a} con fuerza ${e.percent === 200 ? 'doble' : e.percent > 100 ? 'extra' : e.percent < 100 ? 'parcial' : 'total'}(${e.percent}% del ataque de esta carta)`;
    case 'swap':
      return `intercambia el sitio de ${to}`;
    case 'throw':
      return `lanza ${a} hasta ${tiles(e.distance)}, donde tú elijas`;
    case 'stat':
      return `${self ? 'gana' : `da ${a}`} ${e.stat === 'crit' ? `${chance(e.amount, 'probabilidad')} de crítico` : `${signed(e.amount)} de ${STAT[e.stat] ?? e.stat}`}${e.duration === 'turn' ? ' este turno' : ''}`;
    case 'modifier': {
      const vs = e.vsTag ? ` contra la clase ${CLASS(e.vsTag)}` : '';
      if (e.stat === 'damageTaken') return `${who}recibe${n} ${Math.abs(e.amount)} ${e.amount < 0 ? 'menos' : 'más'} de daño${vs}`;
      if (e.stat === 'damageTakenPct') {
        const from = e.vsTag ? ` de la clase ${CLASS(e.vsTag)}` : '';
        if (e.amount <= -100) return `${who}no recibe${n} daño${from}`;
        return `${who}recibe${n} ${e.amount < 0 ? 'menos' : 'más'}(${Math.abs(e.amount)}%) daño${from}`;
      }
      if (e.stat === 'crit') return `${who}tiene${n} ${chance(e.amount, 'probabilidad')} de crítico${vs}`;
      return `${who}gana${n} ${signed(e.amount)} de ${STAT[e.stat] ?? e.stat}${vs}`;
    }
    case 'silence':
      return `${who}pierde${n} sus habilidades y pasivas`;
    case 'coins':
      return `ganas ${e.amount} fragmento${e.amount === 1 ? '' : 's'}`;
    case 'summon':
      return `invoca ${ctx.lib[e.cardId] ? cardName(ctx.lib[e.cardId]) : e.cardId} en ${to}`;
    case 'push':
      return `empuja ${a} ${tiles(e.distance)}`;
    case 'refresh':
      return self ? 'puede actuar otra vez' : `deja actuar otra vez ${a}`;
    case 'draw':
      return `robas ${e.amount} carta${e.amount === 1 ? '' : 's'}`;
  }
}

const WHEN: Record<Trigger, string> = {
  action: 'Usar', summon: 'Al ser invocada', turnStart: 'Al empezar tu turno', turnEnd: 'Al terminar tu turno', aura: 'Siempre',
  onHit: 'Cuando acierta un golpe', onHurt: 'Cuando la golpean', onKill: 'Cuando derrota a una unidad', onParried: 'Cuando le paran el golpe',
  onStep: 'Cuando la pisan', onDeath: 'Al ser derrotada', onAllyDeath: 'Cuando derrotan a un aliado',
};

export function describeOneEs(ctx: Ctx, type: CardDef['type'], ab: AbilityDef): string {
  const item = type === 'item';
  let [to, many] = target(ab, item);
  const gate = ab.conditions.find((c) => c.type === 'selfLifeAtMost' || c.type === 'selfLifePct');
  const except = ab.conditions.filter((c) => c.type === 'notCardType');
  const conds = ab.conditions.filter((c) => c !== gate && c.type !== 'notCardType').map((c) => condition(ctx, c)).join(' y ');
  if (conds) to += ` ${conds}`;
  const self = ab.who === 'self';
  const again = self ? to : many ? 'ellos' : 'él';
  const parts = ab.effects.map((e, i) => {
    const said = effect(ctx, e, i === 0 || ab.who === 'tile' ? to : again, many, self);
    const only = e.if ?? [];
    if (!only.length) return said;
    const before = ab.effects[i - 1]?.if?.[0];
    const [first] = only;
    if (only.length === 1 && first.type === 'status' && before?.type === 'notStatus' && before.status === first.status) return `si ya lo está, ${said}`;
    if (only.length === 1 && first.type === 'notStatus' && e.type === 'status' && e.status === first.status) return said;
    return `${said}, solo ${only.map((c) => condition(ctx, c).replace(/^que /, 'si ')).join(' y ')}`;
  });
  let body = parts.join(ab.effects.some((e) => e.if) ? '; ' : ', y después ');
  if (gate) body = `${condition(ctx, gate)}, ${body}`;
  body = cap(body);
  if (!item && ab.kind === 'passive' && ab.when !== 'aura') body = `${WHEN[ab.when]}: ${low(body)}`;
  for (const c of except) body += `, ${condition(ctx, c)}`;
  if (ab.cooldown) body += `. Después descansa ${ab.cooldown} turno${ab.cooldown === 1 ? '' : 's'}`;
  if (ab.limit) body += ab.limit === 1 ? '. Una vez por partida' : `. Como mucho ${ab.limit} veces por partida`;
  return `${body}.`.replace(/\ba el\b/g, 'al').replace(/\bde el\b/g, 'del');
}

export function describeStatusEs(d: StatusDef): string {
  const parts: string[] = [];
  if (d.turnStartDamage) parts.push(`recibe ${d.turnStartDamage} de daño al empezar su turno`);
  if (d.turnStartPct) parts.push(`pierde el ${d.turnStartPct}% de su vida al empezar su turno`);
  if (d.strikeSelfDamage) parts.push(`recibe ${d.strikeSelfDamage} de daño cuando ataca`);
  if (d.strikeSelfPct) parts.push(`pierde el ${d.strikeSelfPct}% de su vida tras atacar o usar su habilidad`);
  if (d.bonusDamageTaken) parts.push(`recibe ${d.bonusDamageTaken} de daño extra`);
  if (d.damageTakenMultiplier !== 1)
    parts.push(d.damageTakenMultiplier === 0.5
      ? 'recibe la mitad de daño'
      : `recibe un ${Math.round(Math.abs(d.damageTakenMultiplier - 1) * 100)}% ${d.damageTakenMultiplier > 1 ? 'más' : 'menos'} de daño`);
  if (d.blocksAction) parts.push('no puede moverse ni actuar');
  if (d.basicOnly) parts.push('solo puede usar su ataque básico');
  if (d.noCounter) parts.push('no puede contraatacar');
  let body = parts.join(', ') || (d.negative ? 'una maldición' : 'una bendición');
  if (d.expires === 'ownerTurnStart') body += ' hasta su próximo turno';
  if (d.expires === 'ownerTurnEnd') body += ' hasta que acabe su turno';
  return `${cap(body)}.`;
}
