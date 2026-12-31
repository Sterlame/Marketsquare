import { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, MessageSquare } from 'lucide-react';
import type { Claim, Deck, StallForm } from '../api/types';
import { allocateDecks, deckText, readCollection, readDeck, type ImportRow } from '../lib/files';
import type { Cond } from '../lib/card';
import { cad, COND, CONDS, Empty, Field, Loading, NeedLogin, PriceSheet, Sheet, Stepper, day, errText, money, plural, printing, useBusy, useLoad, useMarket } from '../ui/bits';
import { CardBrowser, toEntries, type StallEntry } from '../ui/CardBrowser';
import { CardFacts, ListRow, Slot, aboutItem } from './Stall';
import { BannerEditor, formOf } from '../ui/BannerEditor';
import { ClaimRow, claimSum } from './MyDibs';
import { Crest, CrestEditor, randomCrest } from '../ui/Crest';
import { IsoAuto, postMany } from './Iso';
import { sellThis } from './Sell';
import { startShop } from './Shop';

type Load = { d: NonNullable<Awaited<ReturnType<ReturnType<typeof useMarket>['api']['stall']>>>; cards: Awaited<ReturnType<ReturnType<typeof useMarket>['api']['cards']>>; decks: Deck[]; claims: Claim[] };
type P = { data: Load; entries: StallEntry[]; decksFor: Record<string, string[]>; reload: () => Promise<void>; patch: (f: (d: Load) => Load) => void };
const TABS = [['dibs', 'Dibs'], ['cards', 'Cards'], ['decks', 'Decks'], ['log', 'Log'], ['setup', 'Setup']] as const;

/** Fetches missing card details while My stall is open, on any tab. A phone may drop a slow answer the sheet still finishes, so it waits and carries on. */
function useDetails(l: Load | null | undefined, reload: () => Promise<void>) {
  const { api } = useMarket(), [state, setState] = useState<'' | 'on' | 'failed'>(''), [again, setAgain] = useState(0), busy = useRef(false);
  const ids = useMemo(() => new Set(l?.d.items.map((i) => i.card_id)), [l]), left = l ? [...ids].filter((i) => !l.cards.has(i)).length : 0;
  useEffect(() => {
    if (!left || busy.current) return;
    let on = true; busy.current = true; setState('on');
    (async () => {
      let fails = 0, end: '' | 'failed' = '';
      while (on) {
        try { const r = await api.syncCards(); fails = 0; if (!on) return; await reload(); if (!r.left) break; }
        catch { if (++fails > 4) { end = 'failed'; break; } await new Promise((x) => setTimeout(x, 30000)); if (on) await reload(); }
      }
      if (on) { busy.current = false; setState(end); }
    })();
    return () => { on = false; busy.current = false; };
  }, [left > 0, l?.d.stall.imported_at, again]);
  return { state: left ? state : '', left, total: ids.size, retry: () => setAgain((n) => n + 1) };
}

export function MyStall({ tab, dibs }: { tab: string; dibs: number }) {
  const { api, user, me, go } = useMarket();
  const l = useLoad(async (): Promise<Load | null> => {
    if (!user || !me.slug) return null;
    const [d, decks, claims] = await Promise.all([api.stall(me.slug), api.decks(), api.claims()]);
    if (!d) return null;
    // Keep the "in deck" tags honest after any import, sale, trade or deck change.
    const a = allocateDecks(d.items, decks).inDeck;
    if (d.items.some((i) => (i.in_deck || 0) !== (a[i.id] || 0))) { await api.saveInDeck(a); d.items.forEach((i) => { i.in_deck = a[i.id] || 0; }); }
    return { d, decks, claims: claims.filter((k) => k.role === 'seller'), cards: await api.cards(d.items.map((i) => i.card_id)) };
  }, [api, user?.id, me.slug]);
  // The badge noticed dibs this page hasn't loaded yet.
  useEffect(() => { if (l.data && dibs !== l.data.claims.filter((k) => k.status === 'held').length) l.reload(); }, [dibs]);
  const more = useDetails(l.data, l.reload);
  const entries = useMemo(() => (l.data ? toEntries(l.data.d, l.data.cards) : []), [l.data]);
  const decksFor = useMemo(() => (l.data ? allocateDecks(l.data.d.items, l.data.decks).where : {}), [l.data]);
  if (!user) return <NeedLogin>Your stall, your decks and your log are private to your account.</NeedLogin>;
  if (!me.slug) return <div className="gg-wrap gg-narrow"><section className="gg-block"><h1 className="gg-title" style={{ marginBottom: 6 }}>Open a stall</h1><p className="gg-dim" style={{ marginBottom: 18 }}>Pick a name and colours. You'll add your collection next, and nobody sees it until you open.</p><StallSettings /></section></div>;
  if (!l.data) return <Loading error={l.error} retry={l.reload} what="Loading your stall" />;
  const p: P = { data: l.data, entries, decksFor, reload: l.reload, patch: (f) => l.patch((d) => d && f(d)) }, held = l.data.claims.filter((k) => k.status === 'held').length;
  const at = TABS.some((t) => t[0] === tab) ? tab : l.data.d.items.length ? 'dibs' : 'setup';
  return <div className="gg-wrap">
    <div className="gg-row" style={{ gap: 14, padding: '24px 0 10px' }}><Crest crest={l.data.d.stall.crest} /><div><h1 className="gg-title" style={{ fontSize: 27 }}>{l.data.d.stall.name}</h1><button className="gg-link gg-dim gg-small" onClick={() => go('/s/' + l.data!.d.stall.slug)}>See it as shoppers do</button></div></div>
    {entries.length > 0 && <p className="gg-num gg-private"><Lock size={15} aria-hidden="true" /><span>Collection value {l.data.d.items.some((i) => i.est && !i.proxy) && 'about '}<b>{cad(l.data.d.items.reduce((t, i) => t + (i.proxy ? 0 : i.value * i.qty), 0))}</b> at Face to Face. <span className="gg-dim">Only you can see this.</span></span></p>}
    <div className="gg-tabs gg-subtabs" role="navigation" aria-label="My stall">{TABS.map(([k, t]) => <button key={k} className="gg-tab" aria-current={at === k ? 'page' : undefined} onClick={() => go('/mine/' + k)}>{t}{k === 'dibs' && held > 0 && <span className="gg-badge">{held}</span>}</button>)}</div>
    {!l.data.d.stall.open && l.data.d.items.length > 0 && at !== 'setup' && <div className="gg-note gg-row gg-between" style={{ marginTop: 10 }}><span>Your stall is closed. Only you can see it.</span><button className="gg-btn sm" onClick={() => go('/mine/setup')}>Open it</button></div>}
    {more.state === 'on' && <div className="gg-note" role="status" style={{ marginTop: 10 }}><b className="gg-num">Looking up card details: {(more.total - more.left).toLocaleString('en-CA')} of {more.total.toLocaleString('en-CA')}</b><br />Cards without a price yet are waiting on this. Keep this page open.<progress max={more.total} value={more.total - more.left} aria-label="Card details found" style={{ marginTop: 8 }} /></div>}
    {more.state === 'failed' && <div className="gg-note err gg-row gg-between" style={{ marginTop: 10 }}><span>{plural(more.left, 'card')} still {more.left === 1 ? 'needs' : 'need'} details, and the lookup stopped answering.</span><button className="gg-btn sm" onClick={more.retry}>Try again</button></div>}
    {at === 'dibs' ? <Dibs {...p} /> : at === 'cards' ? <Cards {...p} /> : at === 'decks' ? <Decks {...p} /> : at === 'log' ? <Log {...p} /> : <Setup {...p} />}
  </div>;
}

function Dibs({ data, reload }: P) {
  const { api, go, toast, dm } = useMarket(), { busy, run } = useBusy(), [price, setPrice] = useState<Claim | null>(null), slug = data.d.stall.slug;
  const held = data.claims.filter((k) => k.status === 'held'), by = new Map<string, Claim[]>();
  held.forEach((k) => by.set(k.who, [...(by.get(k.who) || []), k]));
  const set = (ids: string[], s: 'held' | 'sold' | 'cleared', ok: string) => run(async () => { await api.setClaims(ids, s); await reload(); }, ok);
  if (!held.length) return <Empty icon="seal" title="No dibs right now" action={<button className="gg-btn main" onClick={() => go(data.d.items.length ? '/mine/setup' : '/mine/setup')}>{data.d.items.length ? 'Share my stall' : 'Add my collection'}</button>}>When someone claims a card, it shows up here under their name.</Empty>;
  return <div className="gg-narrow">{[...by].map(([who, l]) => <section className="gg-block" key={who}>
    <div className="gg-row gg-between"><h2>{who}</h2><b className="gg-price gg-num">{claimSum(l)}</b></div><p className="gg-num gg-dim" style={{ marginTop: 2 }}>{plural(l.reduce((t, k) => t + k.qty, 0), 'card')} to pull</p>
    {[...new Set(l.map((k) => k.note).filter(Boolean))].map((n) => <p key={n} className="gg-dim">“{n}”</p>)}
    <div className="gg-row" style={{ margin: '12px 0' }}><button className="gg-btn sm main" disabled={busy} onClick={() => set(l.map((k) => k.id), 'sold', `${plural(l.length, 'sale')} logged`)}>All sold</button><button className="gg-btn sm" onClick={async () => { try { await navigator.clipboard.writeText(`${who}: ${claimSum(l)} CAD\n` + [...l].sort((a, b) => a.card.name.localeCompare(b.card.name)).map((k) => `${k.qty} ${k.card.name} (${printing(k.card)}, ${k.card.cond}) ${cad(k.price * k.qty)}`).join('\n')); toast('Pull list copied'); } catch { toast("Your browser wouldn't let the list be copied."); } }}>Copy pull list</button>{l[0].who_id && <button className="gg-btn sm" onClick={() => dm(l[0].who_id!)}><MessageSquare size={16} />Message {who}</button>}</div>
    {l.map((k) => <ClaimRow key={k.id} k={k} onPrice={() => setPrice(k)} sub={<div className="gg-small gg-dim">Held until {day(k.expires)}{k.short && <div className="gg-bad">You also need this for a deck, or don't have enough copies.</div>}</div>}><button className="gg-btn sm main" disabled={busy} onClick={() => set([k.id], 'sold', 'Sold')}>Sold</button><button className="gg-btn sm" disabled={busy} onClick={() => set([k.id], 'cleared', 'Dibs cleared. Back on the market.')}>Clear dibs</button><button className="gg-btn sm quiet" disabled={busy} onClick={() => set([k.id], 'held', 'Held for another 14 days')}>+14 days</button>{k.who_id && <button className="gg-btn sm quiet" onClick={() => dm(k.who_id!, aboutItem({ ...k.card, id: k.item }, slug))}>Message about this</button>}</ClaimRow>)}
  </section>)}{price && <ClaimPrice k={price} close={() => setPrice(null)} reload={reload} />}</div>;
}

/** The buyer sees the new price, with the old one beside it. */
function ClaimPrice({ k, close, reload }: { k: Claim; close: () => void; reload: () => Promise<void> }) {
  const { api } = useMarket(), { run } = useBusy();
  return <PriceSheet title={k.card.name} sub={`${printing(k.card)}, for ${k.who}`} now={k.price} note={k.status === 'held' ? `${k.who} sees the new price and what it was before.` : 'This changes your sales log.'} close={close} save={async (v) => { close(); if (v != null) await run(async () => { await api.setClaimPrice(k.id, v); await reload(); }, 'Price changed'); }} />;
}

function Cards({ data, entries, decksFor, reload, patch }: P) {
  const { api, toast } = useMarket(), [price, setPrice] = useState<StallEntry | null>(null), pct = data.d.stall.pct;
  // Show the new price straight away and save it behind the scenes, so pricing a pile of cards stays quick.
  const save = async (e: StallEntry, v: number | null) => {
    setPrice(null); patch((x) => ({ ...x, d: { ...x.d, items: x.d.items.map((i) => (i.id === e.r.id ? { ...i, override: v ?? undefined, price: v ?? Math.round(i.value * pct) / 100 } : i)) } }));
    try { await api.setItem(e.r.id, { price_override: v }); toast(v == null ? 'Back to the stall price' : `${e.c.n.split(' // ')[0]} is now ${money(v)}`); } catch (x) { toast(errText(x)); reload(); }
  };
  const { go } = useMarket(), [id, setId] = useState<string | null>(null), cur = entries.find((e) => e.r.id === id);
  if (!entries.length) return <Empty icon="chest" title="No cards yet" action={<button className="gg-btn main" onClick={() => go('/mine/setup')}>Add my collection</button>}>Your ManaBox export goes in under Setup.</Empty>;
  return <><CardBrowser side entries={entries} total tile={(e) => <Slot key={e.r.id} e={e} open={() => setId(e.r.id)} onPrice={() => setPrice(e)}>{flag(e)}</Slot>} row={(e) => <ListRow key={e.r.id} e={e} open={() => setId(e.r.id)} onPrice={() => setPrice(e)}>{flag(e)}</ListRow>} />
    {price && <PriceSheet title={price.c.n} sub={`${printing(price.r)}, ${price.r.cond}`} now={price.r.price || undefined} face={price.r.value} reset={price.r.override != null ? (price.r.proxy ? 'Clear the price' : `Follow Face to Face (${pct}%, ${money(price.r.value * pct / 100)})`) : undefined} note={price.r.held ? 'Dibs already called keep their price. Change those under Dibs.' : undefined} close={() => setPrice(null)} save={(v) => save(price, v)} />}
    {cur && <Manage key={cur.r.id} e={cur} pct={data.d.stall.pct} decks={decksFor[cur.r.id] || []} close={() => setId(null)} reload={reload} />}</>;
}
const flag = (e: StallEntry) => e.r.hidden && <span className="gg-tag">Hidden</span>;
function Manage({ e, pct, decks, close, reload }: { e: StallEntry; pct: number; decks: string[]; close: () => void; reload: () => Promise<void> }) {
  const { api, go: nav } = useMarket(), { busy, run } = useBusy(), { r } = e, spare = r.qty - (r.held || 0);
  const [cond, setCond] = useState<Cond>(r.cond), [count, setCount] = useState(r.qty), [price, setPrice] = useState(r.override != null ? String(r.override) : ''), [selling, setSelling] = useState(false), [q, setQ] = useState(1), [who, setWho] = useState(''), [at, setAt] = useState(String(r.price));
  const go = (f: () => Promise<unknown>, ok: string, done = false) => run(async () => { await f(); await reload(); if (done) close(); }, ok);
  return <Sheet wide title={e.c.n} onClose={close}>
    <CardFacts e={e} own>
    {decks.length > 0 && <p><b>In deck:</b> {decks.join(', ')}. Shoppers only see "In deck".</p>}
    <section className="gg-panel gg-stack"><h3>Condition</h3><div className="gg-chips">{CONDS.map((c) => <button key={c} className="gg-chip" aria-pressed={cond === c} title={COND[c]} onClick={() => setCond(c)}>{c}</button>)}</div>
      {cond !== r.cond && <div className="gg-row">{r.qty > 1 && <><Stepper n={count} min={1} max={r.qty} set={setCount} label="copies" /><span>of {r.qty}</span></>}<button className="gg-btn main sm" disabled={busy} onClick={() => go(() => api.setCondition(r.id, cond, count), 'Condition saved', count < r.qty)}>Mark as {cond}</button></div>}</section>
    <section className="gg-panel gg-stack"><h3>Your price</h3><div className="gg-row" style={{ flexWrap: 'nowrap' }}><input className="gg-grow" type="number" min="0" step="0.01" inputMode="decimal" aria-label="Your price in CAD" value={price} onChange={(x) => setPrice(x.target.value)} placeholder={r.proxy ? 'Set a price' : `${(r.value * pct / 100).toFixed(2)} (${pct}% of Face to Face)`} /><button className="gg-btn sm" disabled={busy} onClick={() => go(() => api.setItem(r.id, { price_override: price === '' ? null : Number(price) }), price === '' ? 'Back to the stall price' : 'Price saved')}>Save</button></div><p className="gg-dim gg-small">{r.proxy ? 'Leave it empty and shoppers see "Ask for price".' : 'Leave it empty to follow Face to Face.'}</p></section>
    <label className="gg-check"><input type="checkbox" checked={!!r.proxy} disabled={busy} onChange={(x) => { const on = x.target.checked; go(() => api.setItem(r.id, { proxy: on }), on ? 'Tagged as a proxy' : 'Proxy tag removed'); }} /><span><b>This is a proxy</b><br /><span className="gg-dim">Shoppers see a Proxy tag on it everywhere, and you set the price yourself.</span></span></label>
    {!selling ? <div className="gg-row"><button className="gg-btn" disabled={spare < 1} onClick={() => setSelling(true)}>Mark as sold</button>{!r.proxy && <button className="gg-btn" onClick={() => { sellThis({ name: e.c.n, card_id: r.card_id, finish: r.finish, cond: r.cond }); nav('/sell'); }}>What stores pay</button>}<button className="gg-btn" disabled={busy} onClick={() => go(() => api.setItem(r.id, { hidden: !r.hidden }), r.hidden ? 'Back on display' : 'Hidden from shoppers')}>{r.hidden ? 'Show to shoppers' : 'Hide from shoppers'}</button></div> :
      <section className="gg-panel gg-stack"><h3>Mark as sold</h3>{spare > 1 && <Stepper n={q} min={1} max={spare} set={setQ} label="sold" />}<div className="gg-cols"><Field label="Price each, CAD"><input type="number" min="0" step="0.01" inputMode="decimal" value={at} onChange={(x) => setAt(x.target.value)} /></Field><Field label="Sold to (optional)"><input value={who} maxLength={30} onChange={(x) => setWho(x.target.value)} /></Field></div><div className="gg-row"><button className="gg-btn main" disabled={busy} onClick={() => go(() => api.sell(r.id, q, who, Number(at) || 0), 'Sold and logged', true)}>Log sale</button><button className="gg-btn quiet" onClick={() => setSelling(false)}>Never mind</button></div></section>}
    </CardFacts>
  </Sheet>;
}

function Decks({ data, reload }: P) {
  const { api, go } = useMarket(), { busy, run } = useBusy(), [edit, setEdit] = useState<Partial<Deck> | null>(null), [drop, setDrop] = useState<Deck | null>(null);
  const a = allocateDecks(data.d.items, data.decks);
  return <div className="gg-narrow"><section className="gg-block"><div className="gg-row gg-between"><h2>My decks</h2><button className="gg-btn main" onClick={() => setEdit({})}>Add a deck</button></div><p className="gg-dim" style={{ marginTop: 8 }}>Only you can see these. Your cards that are in them get an "In deck" tag and can't be claimed.</p></section>
    {data.decks.map((d) => { const n = d.entries.reduce((t, e) => t + e.q, 0), miss = a.missing[d.id]; return <section className="gg-block" key={d.id}><h3>{d.name}</h3><p className="gg-num" style={{ margin: '4px 0 8px' }}>{a.found[d.id]} of {plural(n, 'card')} tagged in your collection</p>
      {miss.length > 0 && <details><summary>{plural(miss.reduce((t, m) => t + m.q, 0), 'card')} not found in your collection</summary><p className="gg-dim">{miss.map((m) => (m.q > 1 ? m.q + ' ' : '') + m.n).join(', ')}</p><div className="gg-row" style={{ marginTop: 10 }}><button className="gg-btn sm main" onClick={() => { startShop(miss.map((m) => `${m.q} ${m.n}`).join('\n')); go('/shop'); }}>Shop for these</button><button className="gg-btn sm" disabled={busy} onClick={() => run(async () => { const by = new Map<string, number>(); miss.forEach((m) => by.set(m.n, (by.get(m.n) || 0) + m.q)); await postMany(api, [...by].map(([name, qty]) => ({ name, qty, note: '' }))); go('/iso'); }, 'Posted to the ISO board')}>Post these as ISO</button></div></details>}
      <div className="gg-row" style={{ marginTop: 8 }}><button className="gg-btn sm" onClick={() => setEdit(d)}>Update list</button><button className="gg-btn sm" onClick={() => setDrop(d)}>Delete</button></div></section>; })}
    {edit && <DeckForm deck={edit} close={() => setEdit(null)} reload={reload} />}
    {drop && <Sheet title={`Delete ${drop.name}?`} onClose={() => setDrop(null)} foot={<><button className="gg-btn" onClick={() => setDrop(null)}>Keep it</button><button className="gg-btn main" disabled={busy} onClick={() => run(async () => { await api.deleteDeck(drop.id); await reload(); setDrop(null); }, 'Deck deleted')}>Delete deck</button></>}><p>Its cards lose their "In deck" tag and go back on the market.</p></Sheet>}
  </div>;
}
function DeckForm({ deck, close, reload }: { deck: Partial<Deck>; close: () => void; reload: () => Promise<void> }) {
  const { api, toast } = useMarket(), { busy, run } = useBusy(), [name, setName] = useState(deck.name || ''), [text, setText] = useState(deck.entries ? deckText(deck.entries) : '');
  const { entries, bad } = readDeck(text);
  return <Sheet title={deck.id ? 'Update deck' : 'Add a deck'} onClose={close} foot={<button className="gg-btn main" disabled={busy || !name.trim() || !entries.length} onClick={() => run(async () => { await api.saveDeck({ id: deck.id, name: name.trim(), entries }); await reload(); close(); toast(bad.length ? `Deck saved. ${plural(bad.length, 'line')} couldn't be read.` : 'Deck saved'); })}>Save deck{entries.length > 0 && `, ${plural(entries.reduce((t, e) => t + e.q, 0), 'card')}`}</button>}>
    <Field label="Deck name"><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
    <Field label="Deck file"><input type="file" accept=".txt,.csv,.dec,.dek,text/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setText(await f.text()); if (!name) setName(f.name.replace(/\.\w+$/, '')); } }} /></Field>
    <Field label="Or paste the list"><textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={'1 Sol Ring (C21) 263\n1 Arcane Signet'} spellCheck={false} /></Field>
    <p className="gg-dim gg-small">Lists with set and number tag that exact printing. With names only, your dearest copy is tagged. Maybeboards are ignored.</p>
  </Sheet>;
}

function Log({ data, reload }: P) {
  const { api, go } = useMarket(), { busy, run } = useBusy(), [q, setQ] = useState(''), [price, setPrice] = useState<Claim | null>(null);
  const l = data.claims.filter((k) => (k.status === 'sold' || k.status === 'traded') && (k.card.name + ' ' + k.who).toLowerCase().includes(q.toLowerCase())), sold = l.filter((k) => k.status === 'sold');
  if (!l.length && !q) return <Empty icon="chest" title="Nothing sold yet">Cards you mark as sold or trade away leave the market and are kept here.</Empty>;
  return <div className="gg-narrow"><section className="gg-block"><h2>Sales log</h2><p className="gg-num" style={{ margin: '4px 0 12px' }}><b>{plural(sold.reduce((t, k) => t + k.qty, 0), 'card')} sold for {claimSum(sold)} CAD</b>{l.length > sold.length && `, ${plural(l.length - sold.length, 'card')} traded`}</p><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Card or person" aria-label="Search the log" style={{ marginBottom: 12 }} />
    {l.map((k) => <ClaimRow key={k.id} k={k} onPrice={k.status === 'sold' ? () => setPrice(k) : undefined} sub={<div className="gg-small"><b>{k.status === 'sold' ? 'Sold' : 'Traded'}</b> to {k.who}, {day(k.updated)}</div>}>{k.status === 'sold' ? <button className="gg-btn sm" disabled={busy} onClick={() => run(async () => { await api.setClaims([k.id], 'held'); await reload(); }, 'Sale undone')}>Undo sale</button> : <button className="gg-btn sm" onClick={() => go('/trades')}>See trades</button>}</ClaimRow>)}</section>{price && <ClaimPrice k={price} close={() => setPrice(null)} reload={reload} />}</div>;
}

function StallSettings({ data, reload }: Partial<P>) {
  const { api, me, refreshMe, go } = useMarket(), { busy, run } = useBusy(), s = data?.d.stall;
  const slugify = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const [f, setF] = useState<StallForm>(s ? formOf(s) : { name: `${me.name}'s Stall`.slice(0, 40), slug: slugify(me.name || ''), blurb: '', area: '', crest: randomCrest(me.name || 'M'), pct: 100, open: false });
  const up = (x: Partial<StallForm>) => setF({ ...f, ...x }), [design, setDesign] = useState(false);
  return <><form className="gg-stack" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.saveStall(f); await refreshMe(); if (reload) await reload(); else go('/mine/setup'); }, s ? 'Stall saved' : undefined); }}>
    <div className="gg-cols"><Field label="Stall name"><input required minLength={2} maxLength={40} value={f.name} onChange={(e) => up(s ? { name: e.target.value } : { name: e.target.value, slug: slugify(e.target.value) })} /></Field><Field label="Stall address"><input required value={f.slug} onChange={(e) => up({ slug: e.target.value.toLowerCase() })} autoCapitalize="off" spellCheck={false} /></Field></div>
    <Field label="Description (optional)"><input maxLength={200} value={f.blurb} onChange={(e) => up({ blurb: e.target.value })} placeholder="Commander staples. Pick up on Thursdays." /></Field>
    <Field label="Pickup area (optional)"><input maxLength={60} value={f.area} onChange={(e) => up({ area: e.target.value })} placeholder="Riverside" /><span className="gg-dim gg-small" style={{ display: 'block', fontWeight: 400, margin: '6px 0 0' }}>A town or a game store. Everyone can see this, so leave out your home address.</span></Field>
    <div className="gg-row" style={{ gap: 16 }}><Crest crest={f.crest} size={64} /><button type="button" className="gg-btn" onClick={() => setDesign(true)}>Design your crest</button></div>
    <Field label="Price cards at this % of Face to Face"><input type="number" required min={1} max={200} inputMode="numeric" value={f.pct || ''} onChange={(e) => up({ pct: Math.round(Number(e.target.value)) })} /></Field>
    {s && <label className="gg-check"><input type="checkbox" checked={f.open} onChange={(e) => up({ open: e.target.checked })} /><span><b>Open for business</b><br /><span className="gg-dim">Anyone with the link can look. Calling dibs needs an account.</span></span></label>}
    <button className="gg-btn main" disabled={busy}>{s ? 'Save stall' : 'Build my stall'}</button>
  </form>{design && <CrestEditor value={f.crest} name={f.name} close={() => setDesign(false)} save={(crest) => { setDesign(false); if (s) { run(async () => { await api.saveStall({ ...formOf(s), crest }); await reload!(); }, 'Crest saved'); } up({ crest }); }} />}</>;
}

function Setup({ data, entries, reload }: P) {
  const [art, setArt] = useState(false);
  const { api, toast } = useMarket(), s = data.d.stall, { busy, run } = useBusy();
  const [file, setFile] = useState<{ rows: ImportRow[]; bad: string[]; skip: Set<string> } | null>(null), [msg, setMsg] = useState<{ t: string; err?: boolean; list?: string[] } | null>(null), [work, setWork] = useState(''), [keep, setKeep] = useState(true), [pricing, setPricing] = useState(''), stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  const keys = new Set(data.d.items.filter((i) => !i.proxy).map((i) => i.card_id + i.finish)), checked = new Set(data.d.items.filter((i) => !i.proxy && i.checked).map((i) => i.card_id + i.finish));
  const read = async (f?: File) => { setMsg(null); setFile(null); if (!f) return; try { const r = readCollection(await f.text()); if (!r.rows.length) throw new Error('No cards found in that file.'); setFile({ ...r, skip: new Set(r.rows.filter((x) => /list|wish/.test(x.kind)).map((x) => x.binder)) }); } catch (e) { setMsg({ t: errText(e), err: true }); } };
  const load = async () => {
    if (!file) return; setWork('Adding your cards'); setMsg(null);
    try {
      const r = await api.importItems(file.rows.filter((x) => !file.skip.has(x.binder)), keep), bad = file.bad; setFile(null);
      await reload(); setMsg({ t: `${plural(r.cards, 'card')} on your stall.${r.kept_sold ? ` ${plural(r.kept_sold, 'sold card')} still in the file stayed off the market.` : ''}`, list: bad });
    } catch (e) { setMsg({ t: errText(e), err: true }); }
    setWork('');
  };
  const prices = async () => {
    if (pricing) { stop.current = true; return; }
    stop.current = false; setPricing('Checking prices');
    try { for (let i = 0; !stop.current; i++) { const r = await api.syncPrices(); if (r.stopped) { toast(r.stopped); break; } if (!r.left) { toast('Every price is up to date'); break; } setPricing(`${r.left.toLocaleString('en-CA')} left to check`); if (i % 3 === 2) await reload(); if (r.busy) await new Promise((x) => setTimeout(x, 15000)); } } catch (e) { toast(errText(e)); }
    await reload(); setPricing('');
  };
  const binders = file ? [...file.rows.reduce((m, r) => m.set(r.binder, (m.get(r.binder) || 0) + r.qty), new Map<string, number>())] : [];
  const link = location.href.split('#')[0] + '#/s/' + s.slug;
  return <div className="gg-narrow">
    <section className="gg-block gg-stack"><h2>Collection</h2>{s.imported_at ? <p className="gg-num"><b>{plural(data.d.items.reduce((t, i) => t + i.qty, 0), 'card')}</b>. Last updated {day(s.imported_at)}.</p> : null}
      <p>In ManaBox, open Collection, then the menu at the top right, and export as CSV.{s.imported_at && ' Bring a fresh export any time. It updates what changed and keeps your dibs, prices, conditions and log.'}</p>
      {!work && <Field label="ManaBox CSV"><input type="file" accept=".csv,text/*" onChange={(e) => read(e.target.files?.[0])} /></Field>}
      {file && !work && <div className="gg-panel gg-stack"><h3>{plural(file.rows.reduce((t, r) => t + r.qty, 0), 'card')} in this file</h3>
        {binders.length > 1 && <div className="gg-stack"><p>Which binders go on your stall?</p>{binders.map(([b, n]) => <label className="gg-check" key={b}><input type="checkbox" checked={!file.skip.has(b)} onChange={() => { const k = new Set(file.skip); if (!k.delete(b)) k.add(b); setFile({ ...file, skip: k }); }} /><span><b>{b || 'No binder'}</b> <span className="gg-dim gg-num">{plural(n, 'card')}</span></span></label>)}</div>}
        {file.rows.some((r) => r.proxy) && <p className="gg-dim">{plural(file.rows.filter((r) => r.proxy).reduce((t, r) => t + r.qty, 0), 'proxy', 'proxies')} will be listed with a Proxy tag. Hide any you don't want on show.</p>}
        {data.claims.some((k) => k.status === 'sold' || k.status === 'traded') && <label className="gg-check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /><span><b>Keep cards I've sold or traded off the market</b><br /><span className="gg-dim">In case you haven't removed them in ManaBox yet.</span></span></label>}
        <div className="gg-row"><button className="gg-btn main" onClick={load}>{s.imported_at ? 'Update my stall' : 'Add to my stall'}</button><button className="gg-btn quiet" onClick={() => setFile(null)}>Cancel</button></div></div>}
      {work && <div className="gg-panel" role="status"><b>{work}</b><progress style={{ marginTop: 10 }} aria-label="Working" /></div>}
      {msg && <div className={'gg-note' + (msg.err ? ' err' : '')} role="status">{msg.t}{!!msg.list?.length && <details><summary>{plural(msg.list.length, 'row')} skipped</summary>{msg.list.slice(0, 200).join(', ')}</details>}</div>}
    </section>
    {data.d.items.length > 0 && <section className="gg-block gg-stack"><h2>Prices</h2><p className="gg-num">{[...keys].filter((k) => checked.has(k)).length.toLocaleString('en-CA')} of {keys.size.toLocaleString('en-CA')} printings checked at Face to Face.</p><progress max={keys.size || 1} value={[...keys].filter((k) => checked.has(k)).length} aria-label="Printings checked" /><p className="gg-dim">Dearest cards go first, and each one is checked again every two weeks. Until then you'll see an estimate, marked with ~.</p><div className="gg-row"><button className="gg-btn" onClick={prices}>{pricing ? 'Stop' : 'Check prices now'}</button><span role="status" className="gg-num">{pricing}</span></div></section>}
    <section className="gg-block gg-stack"><h2>Stall</h2>{s.open && <div className="gg-row"><button className="gg-btn" disabled={busy} onClick={() => run(() => navigator.clipboard.writeText(link), 'Link copied')}>Copy link to my stall</button></div>}<div className="gg-row"><button className="gg-btn" onClick={() => setArt(true)}>Edit banner</button></div>{art && <BannerEditor stall={s} entries={entries} close={() => setArt(false)} saved={reload} />}<StallSettings data={data} reload={reload} /></section>
    <section className="gg-block gg-stack"><h2>ISO list</h2><IsoAuto /></section>
  </div>;
}
