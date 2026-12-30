/**
 * The shop: card backs sold for Crowns, the market where players sell each other the season rewards,
 * and the rewards you hold yourself.
 */
import { IconArrowRight, IconCheck, IconCrownFilled } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { connect, hasSession, send, useNet } from '../net/client';
import { CARD_BACKS } from '../net/backs';
import { online } from '../net/config';
import { PRICE_MAX, titleText, type Item } from '../net/ladder';
import { useApp } from '../store/app';
import { sfx } from '../audio/audio';
import { Back } from './Back';
import { Page } from './Pages';
import { Title } from './Title';
import { tr, heard, rankName } from '../lang';

type Tab = 'backs' | 'market' | 'yours';

export function Shop() {
  const go = useApp((s) => s.go);
  const me = useNet((s) => s.me);
  const notice = useNet((s) => s.notice);
  const [tab, setTab] = useState<Tab>('backs');
  const crowns = me?.purse.crowns ?? 0;

  useEffect(() => {
    if (online && hasSession()) connect();
  }, []);
  useEffect(() => {
    useNet.setState({ notice: '' });
    if (tab === 'market' && online) send({ t: 'market' });
  }, [tab]);

  return (
    <Page title={tr('Shop')}>
      <div className="empty shop">
        <div className="purse">
          <IconCrownFilled />
          <b>{crowns}</b>
          <small>{tr('Crowns')}</small>
        </div>
        <div className="shop-tabs" role="tablist">
          {(['backs', 'market', 'yours'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={`pill ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
              {t === 'backs' ? tr('Card backs') : t === 'market' ? tr('Market') : tr('Yours')}
            </button>
          ))}
        </div>
        {notice && <p className="notice">{notice}</p>}
        {tab === 'backs' ? <Backs crowns={crowns} /> : tab === 'market' ? <Market crowns={crowns} /> : <Yours />}
        {!me && online && !hasSession() && (
          <button className="btn primary" onClick={() => go('ranked')}>
            {tr('Sign in')}{' '}<IconArrowRight />
          </button>
        )}
      </div>
    </Page>
  );
}

/** A button that asks once more before spending. */
function Buy({ price, disabled, onBuy }: { price: number; disabled: boolean; onBuy: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button
      className={`btn small ${sure ? 'primary' : ''}`}
      disabled={disabled}
      onClick={() => {
        if (!sure) return setSure(true);
        setSure(false);
        sfx('coins');
        onBuy();
      }}
      onBlur={() => setSure(false)}
    >
      {sure ? tr('Buy?') : <IconCrownFilled />} {price}
    </button>
  );
}

function Backs({ crowns }: { crowns: number }) {
  const me = useNet((s) => s.me);
  return (
    <>
      <ul className="backs">
        {CARD_BACKS.map((back) => {
          const owned = !back.price || !!me?.backs.includes(back.id);
          return (
            <li key={back.id}>
              <Back id={back.id} />
              <h3>{heard(back.name)}</h3>
              {owned ? (
                <em>
                  <IconCheck />{' '}{tr('Owned')}
                </em>
              ) : (
                <Buy price={back.price} disabled={!me || crowns < back.price} onBuy={() => send({ t: 'buy', back: back.id })} />
              )}
            </li>
          );
        })}
      </ul>
      <p className="fine">{tr('Win ranked matches and level up to earn Crowns. Choose a back for each kingdom in Kingdoms.')}</p>
    </>
  );
}

/** What a season reward looks like. */
function Prize({ item }: { item: Pick<Item, 'kind' | 'key'> }) {
  return item.kind === 'back' ? (
    <>
      <Back id={item.key} />
      <h3>{tr('{title} back', { title: rankName(titleText(item.key)) })}</h3>
    </>
  ) : (
    <>
      <div className="title-card">
        <Title id={item.key} />
      </div>
      <h3>{tr('Title')}</h3>
    </>
  );
}

function Market({ crowns }: { crowns: number }) {
  const me = useNet((s) => s.me);
  const market = useNet((s) => s.market);
  return (
    <>
      {market.length ? (
        <ul className="backs">
          {market.map((l) => (
            <li key={l.id}>
              <Prize item={l} />
              <small>{l.seller}</small>
              {l.seller === me?.name ? (
                <button className="btn small ghost" onClick={() => send({ t: 'sell', item: l.id, price: null })}>
                  {tr('Take down')}
                </button>
              ) : (
                <Buy price={l.price} disabled={!me || crowns < l.price} onBuy={() => send({ t: 'take', item: l.id, price: l.price })} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="nothing">{tr('Nothing for sale yet.')}</p>
      )}
      <p className="fine">{tr('Season card backs and titles can only be won in their season. After that, this is the only way to get one.')}</p>
    </>
  );
}

function Yours() {
  const me = useNet((s) => s.me);
  return (
    <>
      {me?.items.length ? (
        <ul className="backs">
          {me.items.map((item) => (
            <li key={item.id}>
              <Prize item={item} />
              {item.kind === 'title' &&
                (me.title === item.key ? (
                  <button className="btn small primary" onClick={() => send({ t: 'wear', title: '' })}>
                    <IconCheck />{' '}{tr('Wearing')}
                  </button>
                ) : (
                  <button className="btn small" onClick={() => send({ t: 'wear', title: item.key })}>
                    {tr('Wear')}
                  </button>
                ))}
              <Sell item={item} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="nothing">{tr('No season rewards yet.')}</p>
      )}
      <p className="fine">{tr('What you put up for sale stays yours to use until someone buys it.')}</p>
    </>
  );
}

/** Ask what you like. */
function Sell({ item }: { item: Item }) {
  const [price, setPrice] = useState('');
  const asked = Number(price);
  const ok = Number.isInteger(asked) && asked >= 1 && asked <= PRICE_MAX;
  if (item.price !== null)
    return (
      <button className="btn small ghost" onClick={() => send({ t: 'sell', item: item.id, price: null })}>
        {tr('Selling for')}{' '}{item.price}{' '}{tr('· Stop')}
      </button>
    );
  return (
    <form
      className="sell"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) send({ t: 'sell', item: item.id, price: asked });
      }}
    >
      <input className="field" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder={tr('Price')} aria-label={tr('Asking price in Crowns')} maxLength={6} />
      <button className="btn small ghost" disabled={!ok}>
        {tr('Sell')}
      </button>
    </form>
  );
}
