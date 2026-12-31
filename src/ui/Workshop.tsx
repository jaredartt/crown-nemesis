/** The card builder: every property of every card (and the rules) is edited here as pills. */
import { useShared } from '../net/cards';
import { IconArrowBackUp, IconChevronLeft, IconCopy, IconDownload, IconEye, IconPhotoUp, IconPlus, IconRestore, IconTrash, IconUpload, IconX } from '@tabler/icons-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_LIBRARY } from '../data/cards';
import { describeOne, KEYWORDS, TRIGGERS, WHO } from '../engine/describe';
import { DEFAULT_RULES } from '../engine/rules';
import {
  type AbilityDef, type CardDef, type CardType, type Condition, type Crop, type Ctx, type Effect, type Keyword, type Rules, type StatusDef, type Trigger, type Who,
} from '../engine/types';
import { FX, NONE, SLOTS, cardDefault, cardKey, statusDefault, statusKey, type Slot } from '../data/fx';
import { useTraining } from '../bot/trainer';
import { saveConfig, useNet } from '../net/client';
import { DEFAULT_CONFIG, LIMITS, MAX_LEVEL, cleanConfig, type GameConfig, type Reward } from '../net/settings';
import { currentCtx, libraryWith, useApp } from '../store/app';
import { inLife, STEP } from '../store/migrate';
import { Art, CardFace } from './CardFace';
import { faceOf, KINGDOMS } from '../data/faces';
import { specialsOf } from '../engine/describe';
import { MOVE_ICONS, moveIcon } from './moveIcons';
import { FxField } from './FxPicker';
import { STATUS_ICONS } from './icons';
import { SongsEditor } from './SongsEditor';
import { words } from './Guide';
import { LESSONS, PRESS, TUTORIAL_CTX, tutorialLibrary } from '../store/tutorial';
import { ES } from '../lang/es';
import { CardScore, CardValue, ValuesPage } from './Values';
import { tr, spanish } from '../lang';
import { abilityName, cardName, flavorOf, moveNameOf } from '../lang/card';
import { Language } from './Language';
import type { CardEs } from '../engine/types';

const TYPES: CardType[] = ['king', 'unit', 'structure', 'item'];

export function Workshop() {
  const app = useApp();
  const ctx: Ctx = useMemo(() => ({ lib: libraryWith(app.edits), rules: app.rules }), [app.edits, app.rules]);
  const [tab, setTab] = useState<'cards' | 'values' | 'rules' | 'board' | 'effects' | 'season' | 'bots' | 'music' | 'tutorial'>('cards');
  const [id, setId] = useState('keidos');
  const [query, setQuery] = useState('');
  // on a phone the list and the editor each take the whole screen
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState(false);
  const card = ctx.lib[id] ?? ctx.lib.keidos;
  const file = useRef<HTMLInputElement>(null);
  const builtIn = !!DEFAULT_LIBRARY[card.id];
  const edited = !!app.edits[card.id];

  const duplicate = (blank: boolean) => {
    const newId = `custom-${Date.now().toString(36)}`;
    const copy: CardDef = blank
      ? { id: newId, name: tr('New card'), type: 'unit', tags: ['Knight'], cost: 3, speed: 2, reach: 1, life: 50, strength: 20, keywords: [], ability: null, art: structuredClone(card.art) }
      : { ...structuredClone(card), id: newId, name: `${card.name} copy` };
    app.saveCard(copy);
    setId(newId);
    setOpen(true);
  };

  const download = async () => {
    const save = new File([app.exportData()], 'crown-nemesis-cards.json', { type: 'application/json' });
    // phones get the share sheet (Save to Files, AirDrop...); computers a plain download
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [save] })) {
      await navigator.share({ files: [save] }).catch(() => {});
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(save);
    a.download = save.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  };

  return (
    <div className="page workshop">
      <header>
        <button className="btn ghost small" onClick={() => app.go('menu')} data-pad-back>
          <IconArrowBackUp />{' '}{tr('Menu')}
        </button>
        <h2>{tr('Workbench')}</h2>
        <nav className="pills">
          <button className={`pill ${tab === 'cards' ? 'on' : ''}`} onClick={() => setTab('cards')}>
            {tr('Cards')}
          </button>
          <button className={`pill ${tab === 'values' ? 'on' : ''}`} onClick={() => setTab('values')}>
            {tr('Values')}
          </button>
          <button className={`pill ${tab === 'rules' ? 'on' : ''}`} onClick={() => setTab('rules')}>
            {tr('Rules')}
          </button>
          <button className={`pill ${tab === 'board' ? 'on' : ''}`} onClick={() => setTab('board')}>
            {tr('Board')}
          </button>
          <button className={`pill ${tab === 'effects' ? 'on' : ''}`} onClick={() => setTab('effects')}>
            {tr('Effects')}
          </button>
          <button className={`pill ${tab === 'season' ? 'on' : ''}`} onClick={() => setTab('season')}>
            {tr('Season')}
          </button>
          <button className={`pill ${tab === 'bots' ? 'on' : ''}`} onClick={() => setTab('bots')}>
            {tr('Bots')}
          </button>
          <button className={`pill ${tab === 'music' ? 'on' : ''}`} onClick={() => setTab('music')}>
            {tr('Music')}
          </button>
          <button className={`pill ${tab === 'tutorial' ? 'on' : ''}`} onClick={() => setTab('tutorial')}>
            {tr('Tutorial')}
          </button>
        </nav>
        <div className="row end">
          <button className="btn small" onClick={download} title={tr('Save your cards, rules and kingdoms to a file')}>
            <IconDownload />{' '}{tr('Export')}
          </button>
          <button className="btn small" onClick={() => file.current?.click()}>
            <IconUpload />{' '}{tr('Import')}
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f && !app.importData(await f.text())) alert(tr('That file is not a Crown Nemesis export.'));
              e.target.value = '';
            }}
          />
        </div>
      </header>
      {app.storageFull && <p className="warn">{tr('Browser storage is full, so the latest change is not saved. Export your cards, then use smaller art.')}</p>}

      {tab === 'values' ? (
        <ValuesPage
          ctx={ctx}
          open={(cardId) => {
            setId(cardId);
            setOpen(true);
            setTab('cards');
          }}
        />
      ) : tab === 'rules' ? (
        <RulesEditor rules={app.rules} onChange={app.setRules} />
      ) : tab === 'board' ? (
        <BoardEditor />
      ) : tab === 'effects' ? (
        <EffectsEditor />
      ) : tab === 'season' ? (
        <SeasonEditor />
      ) : tab === 'bots' ? (
        <BotsEditor />
      ) : tab === 'music' ? (
        <SongsEditor />
      ) : tab === 'tutorial' ? (
        <TutorialEditor ctx={ctx} />
      ) : (
        <div className={`workshop-body ${open ? 'editing' : ''}`}>
          <div className="phone-bar">
            <button className="btn small ghost" onClick={() => setOpen(false)}>
              <IconChevronLeft />{' '}{tr('Cards')}
            </button>
            <Art card={card} crop={card.art.token} ratio={1} className="portrait" />
            <strong>{cardName(card)}</strong>
            <button className="btn small" onClick={() => setPeek(true)}>
              <IconEye />{' '}{tr('View')}
            </button>
          </div>
          <nav className="card-index">
            <input placeholder={tr('Search')} value={query} onChange={(e) => setQuery(e.target.value)} />
            <button className="btn small" onClick={() => duplicate(true)}>
              <IconPlus />{' '}{tr('New card')}
            </button>
            <ul>
              {Object.values(ctx.lib)
                .filter((c) => `${c.name} ${cardName(c)}`.toLowerCase().includes(query.toLowerCase()))
                .sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || cardName(a).localeCompare(cardName(b)))
                .map((c) => (
                  <li key={c.id}>
                    <button
                      className={c.id === card.id ? 'on' : ''}
                      onClick={() => {
                        setId(c.id);
                        setOpen(true);
                      }}
                    >
                      <Art card={c} crop={c.art.token} ratio={1} className="portrait" />
                      <span>{cardName(c)}</span>
                      <small>{tr(app.edits[c.id] ? 'edited' : c.type)}</small>
                      <CardScore card={c} ctx={ctx} />
                    </button>
                  </li>
                ))}
            </ul>
          </nav>

          <CardEditor key={card.id} card={card} ctx={ctx} onChange={app.saveCard} />

          <aside className="workshop-preview">
            <CardFace card={card} ctx={ctx} detail />
            <div className="row">
              <Art card={card} crop={card.art.token} ratio={1} className="token-preview" />
              <small>{tr('On the board')}</small>
            </div>
            <div className="row">
              <button className="btn small" onClick={() => duplicate(false)}>
                <IconCopy />{' '}{tr('Duplicate')}
              </button>
              {builtIn && edited && (
                <button className="btn small" onClick={() => app.resetCard(card.id)}>
                  <IconRestore />{' '}{tr('Reset')}
                </button>
              )}
              {!builtIn && (
                <button
                  className="btn small"
                  onClick={() => {
                    app.resetCard(card.id);
                    setId('keidos');
                    setOpen(false);
                  }}
                >
                  <IconTrash />{' '}{tr('Delete')}
                </button>
              )}
            </div>
            <SharedState />
          </aside>
          {peek && (
            <div className="peek" onClick={() => setPeek(false)}>
              <CardFace card={card} ctx={ctx} detail />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ───────────────────────── small controls

function Stepper({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  // life and strength only take multiples of five, typed ones included
  const set = (v: number) => onChange(Math.round(Math.min(max, Math.max(min, step === STEP ? Math.round(v / STEP) * STEP : v)) * 100) / 100);
  // what is being typed, kept apart so that "1" on the way to "104" isn't clamped mid-word
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== '' && !Number.isNaN(Number(draft))) set(Number(draft));
    setDraft(null);
  };
  return (
    <div className="stepper">
      <span>{tr(label)}</span>
      <div>
        <button type="button" onClick={() => set(value - step)} aria-label={`− ${tr(label)}`}>
          −
        </button>
        <input
          inputMode="decimal"
          aria-label={label}
          value={draft ?? value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <button type="button" onClick={() => set(value + step)} aria-label={`+ ${tr(label)}`}>
          +
        </button>
      </div>
    </div>
  );
}

function Select<T extends string>({ label, value, options, onChange }: { label?: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <label className="select">
      {label && <span>{tr(label)}</span>}
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {tr(text)}
          </option>
        ))}
      </select>
    </label>
  );
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="block">
    <h3>{tr(title)}</h3>
    <div>{children}</div>
  </section>
);

// ───────────────────────── card editor

const NEW_ABILITY: AbilityDef = { name: 'New ability', kind: 'ability', when: 'action', who: 'chosen', side: 'enemy', radius: 0, conditions: [], effects: [{ type: 'damage', amount: 10 }], cooldown: 0 };

function CardEditor({ card, ctx, onChange }: { card: CardDef; ctx: Ctx; onChange: (c: CardDef) => void }) {
  const set = (patch: Partial<CardDef>) => onChange({ ...card, ...patch });
  // with the game in Spanish, the words typed here are the card's Spanish; the English stays as it is
  const es = spanish();
  const setEs = (patch: CardEs) => set({ es: { ...card.es, ...patch } });
  const setSpecial = (i: number, patch: { name?: string; text?: string }) => {
    const all = Array.from({ length: Math.max(i + 1, card.es?.abilities?.length ?? 0) }, (_, at) => card.es?.abilities?.[at] ?? {});
    all[i] = { ...all[i], ...patch };
    setEs({ abilities: all });
  };
  const ab = card.ability;
  const setAb = (patch: Partial<AbilityDef>) => set({ ability: { ...ab!, ...patch } });
  const [tag, setTag] = useState('');
  const chance = (of: 'crit' | 'parry') => card[of] ?? Math.round((of === 'crit' ? ctx.rules.critChance : ctx.rules.parryChance) * 100);

  const upload = async (f: File) => {
    const bitmap = await createImageBitmap(f);
    const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const paint = canvas.getContext('2d')!;
    paint.fillStyle = '#d9d2d6';
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // Safari cannot write WebP and quietly hands back a huge PNG, too big to store
    let src = canvas.toDataURL('image/webp', 0.85);
    if (!src.startsWith('data:image/webp')) src = canvas.toDataURL('image/jpeg', 0.85);
    const centre = { x: 0.5, y: 0.5, zoom: 1 };
    set({ art: { src, w: canvas.width, h: canvas.height, card: centre, token: centre } });
  };

  return (
    <div className="editor">
      <Language />
      <CardValue card={card} ctx={ctx} onChange={onChange} />
      <Block title={tr('Identity')}>
        <input className="name-input" value={es ? (card.es?.name ?? cardName(card)) : card.name} maxLength={28} onChange={(e) => (es ? setEs({ name: e.target.value }) : set({ name: e.target.value }))} aria-label={tr('Name')} />
        <div className="pills">
          {TYPES.map((t) => (
            <button
              key={t}
              className={`pill ${card.type === t ? 'on' : ''}`}
              onClick={() => {
                if (t === 'item') set({ type: t, ability: { ...(ab ?? NEW_ABILITY), kind: 'ability', when: 'action', who: 'chosen' } });
                else
                  set({
                    type: t,
                    life: Math.max(1, card.life),
                    reach: Math.max(1, card.reach),
                    speed: t === 'structure' ? 0 : Math.max(1, card.speed),
                  });
              }}
            >
              {tr(t)}
            </button>
          ))}
          <button className={`pill ${card.token ? 'on' : ''}`} onClick={() => set({ token: !card.token })} title={tr('Only appears through abilities, never in a kingdom')}>
            {tr('summon-only')}
          </button>
        </div>
        <div className="pills">
          {card.tags.map((t) => (
            <button key={t} className="pill tag" onClick={() => set({ tags: card.tags.filter((x) => x !== t) })}>
              {tr(t)} <IconX />
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (tag.trim() && !card.tags.includes(tag.trim())) set({ tags: [...card.tags, tag.trim()] });
              setTag('');
            }}
          >
            <input className="tag-input" placeholder={tr('+ class')} value={tag} onChange={(e) => setTag(e.target.value)} />
          </form>
        </div>
      </Block>

      <Block title={tr('Stats')}>
        <div className="steppers">
          <Stepper label={tr('Fragments')} value={card.cost} min={0} max={10} onChange={(cost) => set({ cost })} />
          {card.type !== 'item' && (
            <>
              <Stepper label={tr('Life')} value={card.life} min={STEP} max={995} step={STEP} onChange={(life) => set({ life })} />
              <Stepper label={tr('Strength')} value={card.strength} min={0} max={995} step={STEP} onChange={(strength) => set({ strength })} />
              <Stepper label={tr('Speed')} value={card.speed} min={card.type === 'structure' ? 0 : 1} max={5} onChange={(speed) => set({ speed })} />
              <Stepper label={tr('Reach')} value={card.reach} min={1} max={5} onChange={(reach) => set({ reach })} />
              <Stepper label={tr('Critical hit %')} value={chance('crit')} min={0} max={100} onChange={(crit) => set({ crit })} />
              <Stepper label={tr('Parry %')} value={chance('parry')} min={0} max={100} onChange={(parry) => set({ parry })} />
              <Stepper label={tr('Attacks it takes a turn (0 = any)')} value={card.maxHits ?? 0} min={0} max={9} onChange={(maxHits) => set({ maxHits: maxHits || undefined })} />
            </>
          )}
        </div>
      </Block>

      {card.type !== 'item' && (
        <Block title={tr('Traits')}>
          <div className="pills">
            {(Object.keys(KEYWORDS) as Keyword[]).map((k) => (
              <button
                key={k}
                className={`pill ${card.keywords.includes(k) ? 'on' : ''}`}
                title={tr(KEYWORDS[k].text)}
                onClick={() => set({ keywords: card.keywords.includes(k) ? card.keywords.filter((x) => x !== k) : [...card.keywords, k] })}
              >
                {tr(KEYWORDS[k].name)}
              </button>
            ))}
            <button className={`pill ${card.walkable ? 'on' : ''}`} title={tr('Cards can end a move on it, which sets off its \'When stepped on\' passive.')} onClick={() => set({ walkable: !card.walkable || undefined })}>
              {tr('Can be stepped on')}
            </button>
            {card.walkable && (
              <button className={`pill ${card.oneUse ? 'on' : ''}`} onClick={() => set({ oneUse: !card.oneUse || undefined })}>
                {tr('Used up by a step')}
              </button>
            )}
          </div>
        </Block>
      )}

      <Block title={card.type === 'item' ? tr('What the item does') : tr('Ability or passive')}>
        {card.type !== 'item' && (
          <div className="pills">
            <button className={`pill ${!ab ? 'on' : ''}`} onClick={() => set({ ability: null })}>
              {tr('none')}
            </button>
            <button className={`pill ${ab?.kind === 'ability' ? 'on' : ''}`} onClick={() => set({ ability: { ...(ab ?? NEW_ABILITY), kind: 'ability', when: 'action' } })}>
              {tr('ability (used on its turn)')}
            </button>
            <button
              className={`pill ${ab?.kind === 'passive' ? 'on' : ''}`}
              onClick={() => set({ ability: { ...(ab ?? NEW_ABILITY), kind: 'passive', when: ab && ab.when !== 'action' ? ab.when : 'turnStart', who: !ab || ab.who === 'chosen' || ab.who === 'two' ? 'adjacent' : ab.who } })}
            >
              {tr('passive (works by itself)')}
            </button>
          </div>
        )}
        {ab && (
          <AbilityFields ctx={ctx} card={card} ab={ab} onChange={(ability) => set({ ability })}>
            <CardFx label={tr('Animation')} card={card} onPicked={() => ab.vfx && setAb({ vfx: undefined })} />
          </AbilityFields>
        )}
      </Block>

      {card.type !== 'item' &&
        (card.extra ?? []).map((more, i) => (
          <Block title={tr('Another passive')} key={i}>
            <button className="pill" onClick={() => set({ extra: card.extra!.filter((_, j) => j !== i) })}>
              <IconTrash />{' '}{tr('remove')}
            </button>
            <AbilityFields ctx={ctx} card={card} ab={more} onChange={(next) => set({ extra: card.extra!.map((x, j) => (j === i ? next : x)) })} />
          </Block>
        ))}
      {card.type !== 'item' && (
        <button className="pill add" onClick={() => set({ extra: [...(card.extra ?? []), { ...NEW_ABILITY, kind: 'passive', when: 'turnStart', who: 'adjacent' }] })}>
          <IconPlus />{' '}{tr('another passive')}
        </button>
      )}

      <Block title={tr('Printed on the card')}>
        <label>
          {tr('Number')}
          <input type="number" min={0} max={999} value={faceOf(card).number} onChange={(e) => set({ number: Math.max(0, Math.min(999, Math.round(Number(e.target.value) || 0))) })} />
        </label>
        <label>
          {tr('Flavor text')}
          <input value={es ? (card.es?.flavor ?? flavorOf(card, faceOf(card).flavor)) : faceOf(card).flavor} maxLength={40} onChange={(e) => (es ? setEs({ flavor: e.target.value }) : set({ flavor: e.target.value }))} />
        </label>
        <div className="pills">
          {KINGDOMS.map((k) => (
            <button key={k.id} className={`pill kingdom ${faceOf(card).kingdom === k.id ? 'on' : ''}`} style={{ ['--kingdom' as string]: k.color }} onClick={() => set({ kingdom: k.id })}>
              <img src={`${import.meta.env.BASE_URL}kingdoms/${k.id}.png`} alt="" />
              {k.name}
            </button>
          ))}
        </div>
        {specialsOf(ctx, card).map((p) => {
          const write = (text: string | undefined) => {
            if (es) {
              if (!p.ability) return setEs({ traitText: { ...card.es?.traitText, [p.key]: text ?? '' } });
              return setSpecial(Number(p.key), { text });
            }
            if (!p.ability) {
              const all = { ...card.traitText };
              if (text === undefined) delete all[p.key];
              else all[p.key] = text;
              return set({ traitText: all });
            }
            const next = { ...p.ability, text };
            if (card.ability && p.key === '0') set({ ability: next });
            else set({ extra: card.extra!.map((x, i) => (i === Number(p.key) - (card.ability ? 1 : 0) ? next : x)) });
          };
          return (
            <label className="select wide" key={p.key}>
              {es && p.ability && <input value={card.es?.abilities?.[Number(p.key)]?.name ?? p.name} maxLength={28} onChange={(e) => setSpecial(Number(p.key), { name: e.target.value })} aria-label={tr('Ability name')} />}
              <span>{tr('Card text:')}{' '}{p.name}</span>
              <textarea rows={3} value={p.written ?? p.text} onChange={(e) => write(e.target.value)} />
              {p.written !== undefined && (
                <button type="button" className="pill" onClick={() => write(undefined)}>
                  {tr('Back to the automatic text')}
                </button>
              )}
            </label>
          );
        })}
        <small>{tr('Break lines with Enter. low(20% life or less) prints only “low”; tapping it shows what is in the brackets.')}</small>
        <label>
          {tr('Move name')}
          <input value={es ? (card.es?.moveName ?? moveNameOf(card, faceOf(card).moveName)) : faceOf(card).moveName} maxLength={24} onChange={(e) => (es ? setEs({ moveName: e.target.value }) : set({ moveName: e.target.value }))} />
        </label>
        {(
          [
            [tr('Move icon'), 'moveIcon'],
            [tr('Special move icon'), 'specialIcon'],
          ] as const
        ).map(([label, key]) => (
          <div key={key}>
            <small>{label}</small>
            <div className="pills">
              {Object.keys(MOVE_ICONS).map((name) => {
                const Icon = moveIcon(name);
                return (
                  <button key={name} className={`pill ${faceOf(card)[key] === name ? 'on' : ''}`} title={name} aria-label={name} onClick={() => set({ [key]: name })}>
                    <Icon />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </Block>

      <Block title={tr('Art')}>
        <label className="btn small file">
          <IconPhotoUp />{' '}{tr('Upload picture')}
          <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        </label>
        <CropControls title={tr('Card crop')} crop={card.art.card} onChange={(c) => set({ art: { ...card.art, card: c } })} />
        <CropControls title={tr('Board crop')} crop={card.art.token} onChange={(c) => set({ art: { ...card.art, token: c } })} />
      </Block>
    </div>
  );
}

/** Everything about one ability or passive. `children` sits at the end of its first row. */
function AbilityFields({ ctx, card, ab, onChange, children }: { ctx: Ctx; card: CardDef; ab: AbilityDef; onChange: (a: AbilityDef) => void; children?: ReactNode }) {
  const set = (patch: Partial<AbilityDef>) => onChange({ ...ab, ...patch });
  const item = card.type === 'item';
  const when = (Object.keys(TRIGGERS) as Trigger[]).filter((t) => t !== 'action' && (t !== 'onStep' || card.walkable));
  return (
    <>
      {!item && <input value={ab.name} maxLength={28} onChange={(e) => set({ name: e.target.value })} aria-label={tr('Ability name')} />}
      <div className="sentence">
        {ab.kind === 'passive' && !item && <Select<Trigger> label={tr('When')} value={ab.when} options={when.map((t) => [t, TRIGGERS[t]])} onChange={(when) => set({ when })} />}
        <Select<Who> label={tr('Who')} value={ab.who} options={(item ? (['chosen'] as Who[]) : (Object.keys(WHO) as Who[]).filter((w) => ab.kind === 'ability' || (w !== 'two' && w !== 'chosen'))).map((w) => [w, WHO[w]])} onChange={(who) => set({ who })} />
        <Select label={tr('Side')} value={ab.side} options={[['ally', 'allies'], ['enemy', 'enemies'], ['any', 'anyone']]} onChange={(side) => set({ side })} />
        {!item && ['chosen', 'two', 'tile', 'within', 'around'].includes(ab.who) && <Stepper label={tr('Range (0 = reach)')} value={ab.radius} min={0} max={9} onChange={(radius) => set({ radius })} />}
        {!item && ab.kind === 'ability' && <Stepper label={tr('Rest turns')} value={ab.cooldown} min={0} max={9} onChange={(cooldown) => set({ cooldown })} />}
        {!item && <Stepper label={tr('Times a match (0 = any)')} value={ab.limit ?? 0} min={0} max={30} onChange={(limit) => set({ limit: limit || undefined })} />}
        {children}
      </div>
      <Conditions ctx={ctx} list={ab.conditions} onChange={(conditions) => set({ conditions })} />
      <Effects ctx={ctx} list={ab.effects} item={item} onChange={(effects) => set({ effects })} />
    </>
  );
}

function CropControls({ title, crop, onChange }: { title: string; crop: Crop; onChange: (c: Crop) => void }) {
  return (
    <div className="crop">
      <strong>{title}</strong>
      {(['x', 'y', 'zoom'] as const).map((k) => (
        <label key={k}>
          <span>{k === 'x' ? tr('Left ↔ right') : k === 'y' ? tr('Up ↕ down') : tr('Zoom')}</span>
          <input type="range" min={k === 'zoom' ? 1 : 0} max={k === 'zoom' ? 3.5 : 1} step={0.01} value={crop[k]} onChange={(e) => onChange({ ...crop, [k]: +e.target.value })} />
        </label>
      ))}
    </div>
  );
}

const EFFECT_NAMES: Record<Effect['type'], string> = {
  damage: 'Deal damage', heal: 'Heal', status: 'Give status', cleanse: 'Cure', stat: 'Change a stat', modifier: 'Aura bonus',
  silence: 'Silence', coins: 'Gain fragments', summon: 'Summon', push: 'Push away', refresh: 'Act again', draw: 'Draw cards',
  strike: 'Hit with its own strength', swap: 'Swap two cards', throw: 'Throw',
};

function blankEffect(ctx: Ctx, type: Effect['type']): Effect {
  switch (type) {
    case 'damage':
    case 'heal':
      return { type, amount: 10 };
    case 'coins':
    case 'draw':
      return { type, amount: 1 };
    case 'status':
      return { type, status: ctx.rules.statuses[0]?.id ?? '' };
    case 'stat':
      return { type, stat: 'strength', amount: 10, duration: 'turn' };
    case 'modifier':
      return { type, stat: 'strength', amount: 10 };
    case 'summon':
      return { type, cardId: Object.values(ctx.lib).find((c) => c.token)?.id ?? Object.keys(ctx.lib)[0] };
    case 'push':
      return { type, distance: 1 };
    case 'throw':
      return { type, distance: 3 };
    case 'strike':
      return { type, percent: 100 };
    default:
      return { type };
  }
}

function Effects({ ctx, list, item, onChange }: { ctx: Ctx; list: Effect[]; item: boolean; onChange: (l: Effect[]) => void }) {
  const statuses = ctx.rules.statuses.map((s) => [s.id, s.name] as [string, string]);
  const update = (i: number, e: Effect) => onChange(list.map((x, j) => (j === i ? e : x)));
  const types = (Object.keys(EFFECT_NAMES) as Effect['type'][]).filter((t) => !item || !['modifier', 'silence', 'summon', 'push', 'strike', 'swap', 'throw'].includes(t));
  return (
    <div className="rows">
      <strong>{tr('Does')}</strong>
      {list.map((e, i) => (
        <div className="effect" key={i}>
          <Select<Effect['type']> value={e.type} options={types.map((t) => [t, EFFECT_NAMES[t]])} onChange={(t) => update(i, blankEffect(ctx, t))} />
          {e.type === 'strike' && <Stepper label={tr('% of strength')} value={e.percent} min={10} max={500} step={10} onChange={(percent) => update(i, { ...e, percent })} />}
          {e.type === 'throw' && <Stepper label={tr('Tiles')} value={e.distance} min={1} max={6} onChange={(distance) => update(i, { ...e, distance })} />}
          {'amount' in e && <Stepper label={tr('Amount')} value={e.amount} min={-995} max={995} step={inLife(e) ? STEP : 1} onChange={(amount) => update(i, { ...e, amount })} />}
          {e.type === 'status' && <Select label={tr('Status')} value={e.status} options={statuses} onChange={(status) => update(i, { ...e, status })} />}
          {e.type === 'stat' && (
            <>
              <Select label={tr('Stat')} value={e.stat} options={[['strength', 'strength'], ['life', tr('life')], ['speed', 'speed'], ['reach', tr('reach')], ['crit', tr('critical %')]]} onChange={(stat) => update(i, { ...e, stat })} />
              <Select label={tr('For')} value={e.duration} options={[['turn', 'this turn'], ['game', 'the match']]} onChange={(duration) => update(i, { ...e, duration })} />
            </>
          )}
          {e.type === 'modifier' && (
            <>
              <Select
                label={tr('To')}
                value={e.stat}
                options={[['strength', 'strength'], ['speed', 'speed'], ['reach', tr('reach')], ['damageTaken', 'damage taken'], ['damageDealt', 'damage dealt'], ['damageTakenPct', tr('damage taken %')], ['crit', tr('critical %')]]}
                onChange={(stat) => update(i, { ...e, stat })}
              />
              <label className="select">
                <span>{tr('Only against class')}</span>
                <input value={e.vsTag ?? ''} placeholder={tr('any')} onChange={(x) => update(i, { ...e, vsTag: x.target.value || undefined })} />
              </label>
            </>
          )}
          {e.type === 'summon' && (
            <Select label={tr('Card')} value={e.cardId} options={Object.values(ctx.lib).filter((c) => c.type === 'unit' || c.type === 'structure').map((c) => [c.id, c.name])} onChange={(cardId) => update(i, { ...e, cardId })} />
          )}
          {e.type === 'push' && <Stepper label={tr('Tiles')} value={e.distance} min={1} max={4} onChange={(distance) => update(i, { ...e, distance })} />}
          <button className="icon-btn" onClick={() => onChange(list.filter((_, j) => j !== i))} title={tr('Remove effect')}>
            <IconX />
          </button>
          {(e.if || ['damage', 'heal', 'status', 'stat', 'strike'].includes(e.type)) && (
            <Conditions ctx={ctx} title={tr('This one only if')} list={e.if ?? []} onChange={(only) => update(i, { ...e, if: only.length ? only : undefined })} />
          )}
        </div>
      ))}
      <button className="pill add" onClick={() => onChange([...list, { type: 'damage', amount: 10 }])}>
        <IconPlus />{' '}{tr('effect')}
      </button>
    </div>
  );
}

const CONDITION_NAMES: Record<Condition['type'], string> = {
  status: 'target has status', tag: 'target is of class', cardType: 'target is a', notCardType: 'target is not a', lifeAtMost: 'target life at most',
  selfLifeAtMost: 'own life at most', damaged: 'target is hurt', selfLifePct: 'own life at most %', notStatus: 'target lacks status',
};

function Conditions({ ctx, list, onChange, title = tr('Only if') }: { ctx: Ctx; list: Condition[]; onChange: (l: Condition[]) => void; title?: string }) {
  const blank = (type: Condition['type']): Condition =>
    type === 'status' || type === 'notStatus'
      ? { type, status: ctx.rules.statuses[0]?.id ?? '' }
      : type === 'tag'
        ? { type, tag: 'Knight' }
        : type === 'cardType'
          ? { type, cardType: 'unit' }
          : type === 'notCardType'
            ? { type, cardType: 'king' }
            : type === 'damaged'
              ? { type }
              : { type, value: 40 };
  const update = (i: number, c: Condition) => onChange(list.map((x, j) => (j === i ? c : x)));
  return (
    <div className="rows">
      <strong>{title}</strong>
      {list.map((c, i) => (
        <div className="effect" key={i}>
          <Select<Condition['type']>
            value={c.type}
            options={(Object.keys(CONDITION_NAMES) as Condition['type'][]).map((t) => [t, CONDITION_NAMES[t]])}
            onChange={(t) => update(i, blank(t))}
          />
          {(c.type === 'status' || c.type === 'notStatus') && <Select value={c.status} options={ctx.rules.statuses.map((s) => [s.id, s.name])} onChange={(status) => update(i, { ...c, status })} />}
          {c.type === 'tag' && <input value={c.tag} onChange={(e) => update(i, { ...c, tag: e.target.value })} aria-label={tr('Class')} />}
          {(c.type === 'cardType' || c.type === 'notCardType') && <Select value={c.cardType} options={TYPES.map((t) => [t, t])} onChange={(cardType) => update(i, { ...c, cardType })} />}
          {'value' in c && <Stepper label={c.type === 'selfLifePct' ? tr('% of life') : tr('Life')} value={c.value} min={STEP} max={c.type === 'selfLifePct' ? 100 : 995} step={STEP} onChange={(value) => update(i, { ...c, value })} />}
          <button className="icon-btn" onClick={() => onChange(list.filter((_, j) => j !== i))} title={tr('Remove condition')}>
            <IconX />
          </button>
        </div>
      ))}
      <button className="pill add" onClick={() => onChange([...list, { type: 'damaged' }])}>
        <IconPlus />{' '}{tr('condition')}
      </button>
    </div>
  );
}

// ───────────────────────── the board, shared by everyone

/** Where a change made to cards or rules has got to. */
function SharedState() {
  const state = useShared((s) => s.state);
  const words = {
    idle: 'Changes save by themselves, for everyone.',
    saving: 'Saving for everyone…',
    saved: 'Saved for everyone. Matches already being played keep the old cards.',
    signin: 'Sign in as jaredartt to share your changes.',
    failed: 'Not shared yet: the server cannot be reached. It will try again.',
  };
  return <small className="note">{tr(words[state])}</small>;
}

/** A word on who sees a change made here. */
function Shared() {
  const me = useNet((s) => s.me);
  return (
    <p className="shared">
      {me?.admin ? tr('Changes here apply to everyone, from their next match.') : tr('Sign in as jaredartt to apply these to everyone. For now they stay on this device.')}
    </p>
  );
}

/** What Wuzu says in the tutorial, in both languages. */
function TutorialEditor({ ctx }: { ctx: Ctx }) {
  const lines = useApp((s) => s.lines);
  const setLine = useApp((s) => s.setLine);
  const names = words({ ...TUTORIAL_CTX, lib: tutorialLibrary(ctx.lib) });
  const holes: Record<string, string | number> = { ...names, it: tr('the card or move to tap') };
  const box = (key: string, lang: 'en' | 'es') => {
    const original = lang === 'en' ? key : (ES[key] ?? key);
    const own = lines[key]?.[lang];
    const unknown = [...(own ?? '').matchAll(/\{(\w+)\}/g)].map((m) => m[0]).filter((h) => !(h.slice(1, -1) in holes));
    return (
      <label className="wuzu-line">
        <small>{lang === 'en' ? 'English' : 'Español'}</small>
        <textarea rows={Math.ceil((own ?? original).length / 30) + 1} maxLength={600} value={own ?? original} onChange={(e) => setLine(key, lang, e.target.value === original ? null : e.target.value)} />
        {unknown.length > 0 && <small className="warn">{tr('These will not fill themselves in: {list}', { list: unknown.join(' ') })}</small>}
      </label>
    );
  };
  const row = (key: string, title: string) => (
    <Block key={key} title={title}>
      {box(key, 'en')}
      {box(key, 'es')}
      {lines[key] && (
        <button className="btn small ghost" onClick={() => (setLine(key, 'en', null), setLine(key, 'es', null))}>
          <IconRestore />{' '}{tr('Back to the original')}
        </button>
      )}
    </Block>
  );
  return (
    <div className="editor rules">
      <SharedState />
      <p>{tr('Words in {braces} fill themselves in with the names as they are now. An empty box shows the original.')}</p>
      <p className="holes">
        {Object.entries(holes).map(([key, value]) => (
          <small key={key}>{`{${key}}`} = {value}</small>
        ))}
      </p>
      {LESSONS.map((l, i) => row(l.text, tr('Step {n}', { n: i + 1 })))}
      <h3>{tr('What to press')}</h3>
      {Object.values(PRESS).map((key, i) => row(key, tr('Instruction {n}', { n: i + 1 })))}
    </div>
  );
}

/** Let the computer practise against itself, and put what it learns to use. */
function BotsEditor() {
  const t = useTraining();
  const config = useApp((s) => s.config);
  const learned = Object.keys(config.bot).length > 0;
  const use = (bot: Record<string, number>) => saveConfig(cleanConfig({ ...config, bot }));
  return (
    <div className="editor rules">
      <Block title={tr('Bot training')}>
        <p>
          {tr('The computer plays itself with slightly different priorities and keeps whatever wins more. It runs on this device only, so it costs nothing and uses none of the server\'s daily limit. Leave the game open; it waits while you play a match.')}
        </p>
        <dl className="record training">
          {(
            [
              [tr('Rounds'), t.rounds],
              [tr('Games played'), t.games],
              [tr('Improvements'), t.kept],
              [tr('Wins against the first bot'), t.score === null ? '–' : `${Math.round(t.score * 100)}%`],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="row">
          <button className="btn small primary" onClick={() => (t.running ? t.stop() : t.start(currentCtx()))}>
            {t.running ? tr('Stop training') : tr('Start training')}
          </button>
          <button className="btn small" disabled={!t.best} onClick={() => t.best && use({ ...t.best })}>
            {tr('Use what it learned')}
          </button>
          <button className="btn small ghost" disabled={!learned} onClick={() => use({})}>
            {tr('Back to the first bot')}
          </button>
          <button className="btn small ghost" disabled={!t.rounds} onClick={t.forget}>
            {tr('Start over')}
          </button>
        </div>
        <p>{learned ? tr('The bots are playing with what training learned.') : tr('The bots are playing with their built-in priorities.')}</p>
        <Shared />
      </Block>
    </div>
  );
}

function BoardEditor() {
  const config = useApp((s) => s.config);
  const set = (patch: Partial<GameConfig>) => saveConfig(cleanConfig({ ...config, ...patch }));
  const tiles = config.width * config.height;
  return (
    <div className="editor rules">
      <Block title={tr('Battlefield')}>
        <Shared />
        <div className="steppers">
          <Stepper label={tr('Tiles across')} value={config.width} min={LIMITS.width[0]} max={LIMITS.width[1]} onChange={(width) => set({ width })} />
          <Stepper label={tr('Tiles deep')} value={config.height} min={LIMITS.height[0]} max={LIMITS.height[1]} onChange={(height) => set({ height })} />
          <Stepper label={tr('Rocks, % of tiles (2 at most)')} value={config.obstacles} min={LIMITS.obstacles[0]} max={LIMITS.obstacles[1]} onChange={(obstacles) => set({ obstacles })} />
        </div>
        <div className="mini-board" style={{ gridTemplateColumns: `repeat(${config.width}, 1fr)`, width: `min(100%, ${config.width * 30}px)` }} aria-label={`${tiles} tiles`}>
          {Array.from({ length: tiles }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      </Block>
      <div className="row">
        <button className="btn small ghost" onClick={() => set({ width: DEFAULT_CONFIG.width, height: DEFAULT_CONFIG.height, obstacles: DEFAULT_CONFIG.obstacles })}>
          <IconRestore />{' '}{tr('Default board')}
        </button>
      </div>
    </div>
  );
}

/** One shared choice of animation, saved for everyone. */
function useFxChoice(key: string) {
  const value = useApp((s) => s.config.fx?.[key]);
  const set = (next: string | undefined) => {
    const config = useApp.getState().config;
    const fx = { ...config.fx };
    if (next) fx[key] = next;
    else delete fx[key];
    saveConfig(cleanConfig({ ...config, fx }));
  };
  return [value, set] as const;
}

const usual = (id: string) => ({ label: FX[id] ? tr('Usual: {name}', { name: FX[id].name }) : tr('Nothing (usual)'), id: id || undefined });

/** "No effect" where nothing is the usual anyway is not a choice worth keeping. */
const keep = (value: string | undefined, def: string) => (value === NONE && !def ? undefined : value);

function SlotFx({ slot }: { slot: Slot }) {
  const [value, set] = useFxChoice(slot.key);
  return <FxField label={slot.label} value={value} auto={usual(slot.def)} onChange={(v) => set(keep(v, slot.def))} />;
}

function StatusFx({ label, status }: { label: string; status: StatusDef }) {
  const [value, set] = useFxChoice(statusKey(status.id));
  const def = statusDefault(status);
  return <FxField label={label} value={value} auto={usual(def)} onChange={(v) => set(keep(v, def))} />;
}

function CardFx({ label, card, onPicked }: { label: string; card: CardDef; onPicked?: () => void }) {
  const [value, set] = useFxChoice(cardKey(card.id));
  const def = cardDefault(card);
  return (
    <FxField
      label={label}
      value={value}
      auto={usual(def)}
      onChange={(v) => {
        set(keep(v, def));
        onPicked?.();
      }}
    />
  );
}

/** What everything in a match plays, for everyone. */
function EffectsEditor() {
  const config = useApp((s) => s.config);
  const edits = useApp((s) => s.edits);
  const rules = useApp((s) => s.rules);
  const cards = Object.values(libraryWith(edits)).filter((c) => c.ability);
  const group = (name: Slot['group']) => SLOTS.filter((s: Slot) => s.group === name).map((s: Slot) => <SlotFx key={s.key} slot={s} />);
  return (
    <div className="editor rules">
      <Block title={tr('Healing and statuses')}>
        <Shared />
        <p className="shared">{tr('The same for everyone on the field, whoever causes it.')}</p>
        <div className="fx-slots">
          {group('Healing and stats')}
          {rules.statuses.map((s) => (
            <StatusFx key={s.id} label={tr(s.name)} status={s} />
          ))}
        </div>
      </Block>
      <Block title={tr('Abilities and passives')}>
        <p className="shared">{tr('Each card\'s own move. It plays first, then any healing or status it causes.')}</p>
        <div className="fx-slots">
          {cards.map((c) => (
            <CardFx key={c.id} card={c} label={`${cardName(c)} · ${abilityName(c, 0)}`} />
          ))}
        </div>
      </Block>
      {(['Fighting', 'Arriving and moving', 'Every ability', 'The island'] as const).map((name) => (
        <Block key={name} title={name}>
          <div className="fx-slots">{group(name)}</div>
        </Block>
      ))}
      <div className="row">
        <button className="btn small ghost" onClick={() => saveConfig(cleanConfig({ ...config, fx: {} }))}>
          <IconRestore />{' '}{tr('Usual effects')}
        </button>
      </div>
    </div>
  );
}

/** What each level of the season pass pays. */
function SeasonEditor() {
  const config = useApp((s) => s.config);
  const set = (rewards: Reward[]) => saveConfig(cleanConfig({ ...config, rewards }));
  const free = Array.from({ length: MAX_LEVEL - 1 }, (_, i) => i + 2).find((level) => !config.rewards.some((r) => r.level === level));
  return (
    <div className="editor rules">
      <Block title={tr('Season rewards')}>
        <Shared />
        <div className="rows">
          {config.rewards.map((r) => (
            <div key={r.level} className="steppers reward">
              <Stepper
                label={tr('Level')}
                value={r.level}
                min={2}
                max={MAX_LEVEL}
                onChange={(level) => {
                  // a level can only pay once
                  if (!config.rewards.some((o) => o !== r && o.level === level)) set(config.rewards.map((o) => (o === r ? { ...o, level } : o)));
                }}
              />
              <Stepper label={tr('Crowns')} value={r.crowns} min={LIMITS.crowns[0]} max={LIMITS.crowns[1]} onChange={(crowns) => set(config.rewards.map((o) => (o === r ? { ...o, crowns } : o)))} />
              <button className="icon-btn" onClick={() => set(config.rewards.filter((o) => o !== r))} title={tr('Remove')}>
                <IconX />
              </button>
            </div>
          ))}
        </div>
        {free !== undefined && (
          <button className="pill add" onClick={() => set([...config.rewards, { level: free, crowns: 1 }])}>
            <IconPlus />{' '}{tr('reward')}
          </button>
        )}
      </Block>
      <div className="row">
        <button className="btn small ghost" onClick={() => set(DEFAULT_CONFIG.rewards)}>
          <IconRestore />{' '}{tr('Default rewards')}
        </button>
      </div>
    </div>
  );
}

// ───────────────────────── rules

function RulesEditor({ rules, onChange }: { rules: Rules; onChange: (r: Rules) => void }) {
  const set = (patch: Partial<Rules>) => onChange({ ...rules, ...patch });
  const status = (i: number, patch: Partial<StatusDef>) => set({ statuses: rules.statuses.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  return (
    <div className="editor rules">
      <Block title={tr('Match')}>
        <div className="steppers">
          <Stepper label={tr('Fragments per turn')} value={rules.coinsPerTurn} min={0} max={10} onChange={(coinsPerTurn) => set({ coinsPerTurn })} />
          <Stepper label={tr('Hand size')} value={rules.handSize} min={1} max={6} onChange={(handSize) => set({ handSize })} />
          <Stepper label={tr('Kingdom size (+ king)')} value={rules.deckSize} min={4} max={25} onChange={(deckSize) => set({ deckSize })} />
          <Stepper label={tr('Counter strength')} value={rules.counterRatio} min={0} max={1} step={0.25} onChange={(counterRatio) => set({ counterRatio })} />
          <Stepper label={tr('Critical hit %')} value={Math.round(rules.critChance * 100)} min={0} max={100} onChange={(v) => set({ critChance: v / 100 })} />
          <Stepper label={tr('Critical bonus %')} value={Math.round(rules.critBonus * 100)} min={0} max={200} step={10} onChange={(v) => set({ critBonus: v / 100 })} />
          <Stepper label={tr('Parry %')} value={Math.round(rules.parryChance * 100)} min={0} max={100} onChange={(v) => set({ parryChance: v / 100 })} />
          <Stepper label={tr('Hits and heals vary by ±')} value={rules.variance} min={0} max={20} onChange={(variance) => set({ variance })} />
          <Stepper label={tr('Card swaps per turn')} value={rules.cyclesPerTurn} min={0} max={3} onChange={(cyclesPerTurn) => set({ cyclesPerTurn })} />
          <Stepper label={tr('Turn limit, most cards alive wins (0 = never)')} value={rules.turnLimit} min={0} max={100} onChange={(turnLimit) => set({ turnLimit })} />
        </div>
        <Select label={tr('Attacks and counters')} value={rules.blockedShots ? 'round' : 'over'} options={[['round', 'go round rocks and enemies'], ['over', 'pass over them']]} onChange={(v) => set({ blockedShots: v === 'round' })} />
        <Select label={tr('Protect gives')} value={rules.guardStatus} options={[['', tr('nothing (no Protect)')], ...rules.statuses.map((s) => [s.id, s.name] as [string, string])]} onChange={(guardStatus) => set({ guardStatus })} />
      </Block>
      {rules.statuses.map((s, i) => (
        <Block key={s.id} title={tr(s.name)}>
          <div className="sentence">
            <label className="select">
              <span>{tr('Name')}</span>
              <input value={s.name} maxLength={18} onChange={(e) => status(i, { name: e.target.value })} />
            </label>
            <Select label={tr('Icon')} value={s.icon} options={Object.keys(STATUS_ICONS).map((k) => [k, k])} onChange={(icon) => status(i, { icon })} />
            <label className="select">
              <span>{tr('Colour')}</span>
              <input type="color" value={s.color} onChange={(e) => status(i, { color: e.target.value })} />
            </label>
            <Select
              label={tr('Wears off')}
              value={s.expires}
              options={[['never', 'when cured'], ['ownerTurnStart', tr('at its owner\'s next turn')], ['ownerTurnEnd', tr('after its owner\'s turn')]]}
              onChange={(expires) => status(i, { expires })}
            />
            <StatusFx label={tr('Animation')} status={s} />
          </div>
          <div className="steppers">
            <Stepper label={tr('Damage each turn')} value={s.turnStartDamage} min={0} max={995} step={STEP} onChange={(turnStartDamage) => status(i, { turnStartDamage })} />
            <Stepper label={tr('Damage when it strikes')} value={s.strikeSelfDamage} min={0} max={995} step={STEP} onChange={(strikeSelfDamage) => status(i, { strikeSelfDamage })} />
            <Stepper label={tr('% of life each turn')} value={s.turnStartPct ?? 0} min={0} max={100} step={STEP} onChange={(turnStartPct) => status(i, { turnStartPct })} />
            <Stepper label={tr('% of life when it strikes')} value={s.strikeSelfPct ?? 0} min={0} max={100} step={STEP} onChange={(strikeSelfPct) => status(i, { strikeSelfPct })} />
            <Stepper label={tr('Extra damage taken')} value={s.bonusDamageTaken} min={0} max={995} step={STEP} onChange={(bonusDamageTaken) => status(i, { bonusDamageTaken })} />
            <Stepper label={tr('Damage multiplier')} value={s.damageTakenMultiplier} min={0} max={3} step={0.25} onChange={(damageTakenMultiplier) => status(i, { damageTakenMultiplier })} />
          </div>
          <div className="pills">
            <button className={`pill ${s.negative ? 'on' : ''}`} onClick={() => status(i, { negative: !s.negative })}>
              {tr('harmful (can be cured)')}
            </button>
            <button className={`pill ${s.blocksAction ? 'on' : ''}`} onClick={() => status(i, { blocksAction: !s.blocksAction })}>
              {tr('cannot act or counter')}
            </button>
            <button className={`pill ${s.basicOnly ? 'on' : ''}`} onClick={() => status(i, { basicOnly: !s.basicOnly })}>
              {tr('Basic attack only')}
            </button>
            <button className={`pill ${s.noCounter ? 'on' : ''}`} onClick={() => status(i, { noCounter: !s.noCounter })}>
              {tr('cannot counterattack')}
            </button>
            {!DEFAULT_RULES.statuses.some((d) => d.id === s.id) && (
              <button className="pill" onClick={() => set({ statuses: rules.statuses.filter((_, j) => j !== i) })}>
                <IconTrash />{' '}{tr('remove')}
              </button>
            )}
          </div>
        </Block>
      ))}
      <div className="row">
        <button
          className="btn small"
          onClick={() =>
            set({
              statuses: [...rules.statuses, { ...DEFAULT_RULES.statuses[0], id: `status-${Date.now().toString(36)}`, name: tr('New status'), icon: 'star', color: '#888888' }],
            })
          }
        >
          <IconPlus />{' '}{tr('New status')}
        </button>
        <button className="btn small ghost" onClick={() => onChange(DEFAULT_RULES)}>
          <IconRestore />{' '}{tr('Default rules')}
        </button>
      </div>
    </div>
  );
}
