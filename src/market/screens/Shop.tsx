// Shop a whole decklist: every stall gets searched, you call dibs in one go, and the rest can go on your ISO list.
import { useEffect, useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import type { Found, WantFinish } from '../api/types';
import type { Cond } from '../lib/card';
import { deckText, normName, readDeck } from '../lib/files';
import { costOf, needsOf, planShop, SHOP, spare, type Choice, type Miss, type Pick, type ShopOptions } from '../lib/shop';
import { Crest } from '../ui/Crest';
import { Art, CONDS, COND, CondTag, Empty, Field, Loading, Sheet, front, money, plural, printing, useBusy, useLoad, useMarket } from '../ui/bits';
import { LocalStores, useNearby } from '../ui/Nearby';
import { postMany } from './Iso';

interface Kept { text: string; o: ShopOptions; own: boolean; on: boolean }
let mem: Kept | null = null;
const load = (): Kept => { if (!mem) { try { mem = JSON.parse(sessionStorage.getItem('gg-shop') || 'null'); } catch { /* private mode */ } mem = { text: '', own: true, on: false, ...mem, o: { ...SHOP, ...mem?.o } }; } return mem; };
const keep = (k: Kept) => { mem = k; try { sessionStorage.setItem('gg-shop', JSON.stringify(k)); } catch { /* private mode */ } };
/** Start with a list from somewhere else, then go to /shop. */
export const startShop = (text: string) => keep({ ...load(), text, on: true });

const cost = (l: { f: Found; q: number }[]) => { const ask = l.filter((p) => !isFinite(costOf(p.f))).reduce((t, p) => t + p.q, 0), sum = l.reduce((t, p) => t + (isFinite(costOf(p.f)) ? p.q * p.f.price : 0), 0); return (l.some((p) => p.f.est && p.f.override == null) ? '~' : '') + money(sum) + (ask ? ` and ${ask} to ask about` : ''); };
const Price = ({ f, q = 1 }: { f: Found; q?: number }) => (isFinite(costOf(f)) ? <b className="gg-num">{f.est && f.override == null && '~'}{money(f.price * q)}</b> : <span className="gg-dim">Ask</span>);
const WHY: Record<Miss['why'], string> = { none: 'Nobody has it listed', taken: 'All claimed or in decks', choice: 'Only copies outside your options' };

export function Shop() {
  const { api, user, me, go, signIn, toast } = useMarket(), { busy, run } = useBusy(), signed = !!(user && me.name);
  const [s, setS] = useState(load), up = (x: Partial<Kept>) => setS((v) => ({ ...v, ...x })), opt = (x: Partial<ShopOptions>) => up({ o: { ...s.o, ...x } }), { o } = s;
  const [choice, setChoice] = useState<Record<string, Choice>>({}), [swap, setSwap] = useState<Pick | null>(null), [review, setReview] = useState(false), [note, setNote] = useState(''), [short, setShort] = useState<{ name: string; want: number; got: number }[] | null>(null), [placed, setPlaced] = useState(0), [noIso, setNoIso] = useState(false);
  useEffect(() => keep(s), [s]);
  const list = useMemo(() => readDeck(s.text), [s.text]), total = list.entries.reduce((t, e) => t + e.q, 0), names = useMemo(() => [...new Set(list.entries.map((e) => normName(e.n)))].slice(0, 500), [list]);
  const decks = useLoad(async () => (signed ? api.decks() : []), [api, user?.id, me.name]);
  const mine = useLoad(async () => { const m = new Map<string, number>(), d = signed && me.slug ? await api.stall(me.slug) : null; d?.items.forEach((i) => { if (!i.proxy) m.set(normName(i.name), (m.get(normName(i.name)) || 0) + i.qty - (i.held || 0)); }); return m; }, [api, user?.id, me.slug]);
  const found = useLoad(async () => (s.on && names.length ? api.shop(names) : []), [api, user?.id, s.on, names.join('|')]);
  const board = useLoad(async () => (signed && s.on ? (await api.board()).filter((w) => w.mine) : []), [api, user?.id, me.name, s.on]);
  const { needs, owned, basics } = useMemo(() => needsOf(list.entries, o, s.own ? mine.data : undefined), [list, o, s.own, mine.data]);
  const { picks, misses, options } = useMemo(() => planShop(needs, found.data || [], o, choice), [needs, found.data, o, choice]);
  const n = picks.reduce((t, p) => t + p.q, 0), stalls = new Map<string, Pick[]>(); picks.forEach((p) => stalls.set(p.f.slug, [...(stalls.get(p.f.slug) || []), p]));
  const off = needs.filter((x) => choice[x.key]?.off), posted = new Set((board.data || []).map((w) => normName(w.name))), rest = misses.filter((m) => !posted.has(normName(m.need.name)));
  const ready = s.on && !!found.data && !!mine.data, tray = ready && n > 0 && !review;
  useEffect(() => { document.querySelector('.gg-market')?.classList.toggle('has-tray', tray); return () => document.querySelector('.gg-market')?.classList.remove('has-tray'); }, [tray]);
  // What no stall can supply, looked up at the local stores.
  const wanting = useMemo(() => misses.map((m) => ({ name: m.need.name, q: m.q, finish: m.need.s ? (m.need.f === 'normal' ? 'normal' as const : 'foil' as const) : o.finish, min: o.min_cond, set: m.need.s || undefined, cn: m.need.cn || undefined })), [misses, o]), near = useNearby(wanting, ready && signed && misses.length > 0);
  const lone = near.done ? rest.filter((m) => !near.hits(wanting[misses.indexOf(m)]).length) : rest, some = lone.length < rest.length;
  const set = (k: string, c: Choice) => setChoice((v) => ({ ...v, [k]: { ...v[k], ...c } }));
  const start = (text = s.text) => { setChoice({}); setPlaced(0); setNoIso(false); up({ text, on: true }); window.scrollTo(0, 0); };

  const call = () => run(async () => {
    const by = new Map<string, number>(); picks.forEach((p) => by.set(p.f.id, (by.get(p.f.id) || 0) + p.q));
    const r = await api.dibs([...by].map(([id, qty]) => ({ id, qty })), note), got = new Map<string, number>();
    // Cross off what was claimed, so the list left behind is what you still need.
    picks.forEach((p) => got.set(normName(p.need.name), (got.get(normName(p.need.name)) || 0) + p.q)); r.short.forEach((x) => got.set(normName(x.name), Math.max(0, (got.get(normName(x.name)) || 0) - (x.want - x.got))));
    const left = list.entries.flatMap((e) => { const k = normName(e.n), t = Math.min(e.q, got.get(k) || 0); got.set(k, (got.get(k) || 0) - t); return e.q > t ? [{ ...e, q: e.q - t }] : []; });
    setReview(false); setChoice({}); setPlaced(r.placed); up({ text: deckText(left) }); if (r.short.length) setShort(r.short); await found.reload(); window.scrollTo(0, 0);
  });
  const post = (l: Miss[]) => (signed ? run(async () => {
    await postMany(api, l.map((m) => ({ name: m.need.name, qty: m.q, set: m.need.s, cn: m.need.cn, finish: (m.need.s ? (m.need.f === 'normal' ? 'normal' : 'foil') : o.finish) as WantFinish, min_cond: o.min_cond }))); await board.reload();
  }, `${plural(l.length, 'card')} added to your ISO list`) : signIn());

  const by = <div className="gg-chips" role="group" aria-label="How to choose"><button className="gg-chip" aria-pressed={o.by === 'price'} onClick={() => { setChoice({}); opt({ by: 'price' }); }}>Lowest price</button><button className="gg-chip" aria-pressed={o.by === 'stalls'} onClick={() => { setChoice({}); opt({ by: 'stalls' }); }}>Fewest stalls</button></div>;
  const check = (on: boolean, f: (v: boolean) => void, t: string, d?: string) => <label className="gg-check"><input type="checkbox" checked={on} onChange={(e) => f(e.target.checked)} /><span><b>{t}</b>{d && <><br /><span className="gg-dim">{d}</span></>}</span></label>;
  const more = <div className="gg-stack"><div className="gg-cols"><Field label="Finish"><select value={o.finish} onChange={(e) => opt({ finish: e.target.value as ShopOptions['finish'] })}><option value="any">Any</option><option value="normal">Non-foil</option><option value="foil">Foil or etched</option></select></Field>
      <Field label="Condition"><select value={o.min_cond} onChange={(e) => opt({ min_cond: e.target.value as Cond })}>{CONDS.map((c) => <option key={c} value={c}>{c === 'DMG' ? 'Any' : c === 'NM' ? 'Near mint only' : COND[c] + ' or better'}</option>)}</select></Field></div>
    {me.slug && check(s.own, (own) => up({ own }), 'Leave out cards I already own', 'Counts your whole collection, decks included.')}
    {list.entries.some((e) => e.s) && check(o.exact, (exact) => opt({ exact }), 'Only the exact printings on my list')}
    {check(o.proxies, (proxies) => opt({ proxies }), 'Proxies are fine')}{check(o.basics, (b) => opt({ basics: b }), 'Shop for basic lands too')}</div>;

  if (!s.on) return <div className="gg-wrap gg-narrow"><div style={{ padding: '30px 0 18px' }}><h1 className="gg-title">Shop a decklist</h1><p className="gg-dim" style={{ marginTop: 6 }}>Paste your list. Every stall gets searched, and you can call dibs on the lot.</p></div>
    <div className="gg-stack">
      {!!decks.data?.length && <div><h3 style={{ marginBottom: 9 }}>My decks</h3><div className="gg-chips">{decks.data.map((d) => <button key={d.id} className="gg-chip" onClick={() => start(deckText(d.entries))}>{d.name}</button>)}</div></div>}
      <Field label="Decklist or buy list"><textarea value={s.text} onChange={(e) => up({ text: e.target.value })} placeholder={'1 Smothering Tithe\n1 Rhystic Study\n4 Lightning Bolt'} spellCheck={false} /></Field>
      <Field label="Or pick a file"><input type="file" accept=".txt,.csv,.dec,.dek,text/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) up({ text: await f.text() }); }} /></Field>
      {list.bad.length > 0 && <p className="gg-dim gg-small">{plural(list.bad.length, 'line')} couldn't be read: {list.bad.slice(0, 5).join(', ')}</p>}
      <div className="gg-row gg-between">{by}<button className="gg-btn main" disabled={!total} onClick={() => start()}>Search the stalls{total > 0 && ` for ${plural(total, 'card')}`}</button></div>
      <details><summary>More options</summary>{more}</details>
    </div></div>;

  const wanted = needs.reduce((t, x) => t + x.q, 0) - off.reduce((t, x) => t + x.q, 0);
  return <div className="gg-wrap gg-narrow">
    <div className="gg-row gg-between" style={{ padding: '30px 0 14px', gap: 14 }}><h1 className="gg-title">Shop a decklist</h1><button className="gg-btn" onClick={() => { setPlaced(0); up({ on: false }); }}><Pencil size={16} />Edit list</button></div>
    {placed > 0 && <div className="gg-note gg-row gg-between" role="status" style={{ marginBottom: 16 }}><span><b>Dibs called on {plural(placed, 'card')}.</b> They're off your list below.</span><button className="gg-btn sm" onClick={() => go('/dibs')}>See my dibs</button></div>}
    {!list.entries.length ? <Empty icon="chest" title={placed ? 'That was the whole list' : 'No cards on the list'} action={<button className="gg-btn main" onClick={() => { setPlaced(0); up({ on: false }); }}>Start another list</button>}>{placed ? 'Settle up with each seller in person.' : 'Paste one to get started.'}</Empty> : !ready ? <Loading error={found.error || mine.error} retry={() => { found.reload(); mine.reload(); }} what="Searching every stall" /> : <>
      <p className="gg-num" aria-live="polite"><b>{n.toLocaleString('en-CA')} of {plural(wanted, 'card')} found</b>{n > 0 && ` at ${plural(stalls.size, 'stall')}, ${cost(picks)} CAD`}.{owned > 0 && ` ${owned} you already own.`}{basics > 0 && ` ${plural(basics, 'basic land')} left out.`}</p>
      <div style={{ marginTop: 14 }}>{by}</div><details style={{ marginTop: 6 }}><summary>More options</summary>{more}</details>
      {[...stalls].map(([slug, l]) => <section className="gg-block" key={slug}><div className="gg-row" style={{ gap: 12, marginBottom: 12, flexWrap: 'nowrap' }}><Crest crest={l[0].f.crest} size={34} /><div className="gg-grow"><h2><button className="gg-link" onClick={() => go('/s/' + slug)}>{l[0].f.stall}</button></h2><div className="gg-dim gg-small gg-num">{plural(l.reduce((t, p) => t + p.q, 0), 'card')}{l[0].f.area && `, pickup in ${l[0].f.area}`}</div></div><b className="gg-num gg-cad" style={{ textAlign: 'right' }}>{cost(l)}</b></div>
        {l.map((p) => { const others = options.get(p.need.key)!.filter((f) => f.id !== p.f.id).length; return <div className="gg-item" key={p.need.key + p.f.id}><Art id={p.f.card_id} name={p.f.name} tiny /><div style={{ minWidth: 0 }}><b>{p.q > 1 && `${p.q} × `}{front(p.f.name)}</b><div className="gg-dim gg-small">{printing(p.f)} <CondTag c={p.f.cond} proxy={p.f.proxy} /></div><div className="gg-row" style={{ gap: 0 }}>{others > 0 && <button className="gg-btn quiet sm" style={{ paddingLeft: 0 }} onClick={() => setSwap(p)}>Swap, {plural(others, 'other')}</button>}<button className="gg-btn quiet sm" style={others ? undefined : { paddingLeft: 0 }} onClick={() => set(p.need.key, { off: true })}>Leave out</button></div></div><Price f={p.f} q={p.q} /></div>; })}</section>)}
      {off.length > 0 && <section className="gg-block"><h2 style={{ marginBottom: 8 }}>Left out</h2><div className="gg-chips">{off.map((x) => <button key={x.key} className="gg-chip" onClick={() => set(x.key, { off: false })}>{front(x.name)}, put back</button>)}</div></section>}
      {misses.length > 0 && <section className="gg-block"><h2>Not in the market</h2><p className="gg-dim gg-num" style={{ margin: '4px 0 10px' }}>{plural(misses.reduce((t, m) => t + m.q, 0), 'card')} still to find</p>
        {(Object.keys(WHY) as Miss['why'][]).map((w) => { const l = misses.filter((m) => m.why === w); return l.length > 0 && <p key={w} style={{ marginBottom: 8, maxWidth: 'none' }}><b>{WHY[w]}:</b> {l.map((m) => (m.q > 1 ? m.q + ' ' : '') + front(m.need.name) + (rest.length > 0 && posted.has(normName(m.need.name)) ? ' (on your ISO list)' : '')).join(', ')}</p>; })}</section>}
      {misses.length > 0 && <LocalStores n={near} signed={signed} />}
      {misses.length > 0 && <section className="gg-block">
        {rest.length > 0 && !noIso ? <div className="gg-panel gg-stack"><h3>{lone.length ? 'Would you like me to add the others to ISO?' : 'Stores have the rest. Want them on ISO too?'}</h3><p className="gg-dim">You'll get an alert when someone lists one.{me.iso_auto !== false && " Each comes off your list by itself once you've bought or traded for it."}</p><div className="gg-row">{lone.length > 0 && <button className="gg-btn main" disabled={busy} onClick={() => post(lone)}>Add {some ? `the ${lone.length} nobody has` : `${plural(lone.length, 'card')} to ISO`}</button>}{some && <button className="gg-btn" disabled={busy} onClick={() => post(rest)}>Add {lone.length ? `all ${rest.length}` : `${plural(rest.length, 'card')} to ISO`}</button>}<button className="gg-btn quiet" onClick={() => setNoIso(true)}>No thanks</button></div></div>
          : signed && board.data && !rest.length && <div className="gg-row gg-between gg-note"><span>These are all on your ISO list.</span><button className="gg-btn sm" onClick={() => go('/iso')}>See my list</button></div>}</section>}
    </>}
    {tray && <div className="gg-tray"><div className="gg-wrap"><div><b>{plural(n, 'card')} at {plural(stalls.size, 'stall')}</b><div className="gg-num">{cost(picks)} CAD</div></div><button className="gg-btn main" onClick={() => setReview(true)}>Call dibs</button></div></div>}
    {swap && <Sheet title={front(swap.need.name)} onClose={() => setSwap(null)}><div>{options.get(swap.need.key)!.map((f) => <button key={f.id} className="gg-item pick" aria-pressed={f.id === swap.f.id} onClick={() => { set(swap.need.key, { id: f.id }); setSwap(null); }}><Art id={f.card_id} name={f.name} tiny /><span><b>{f.stall}</b>{f.id === swap.f.id && <> <span className="gg-badge">Chosen</span></>}<br /><span className="gg-dim gg-small">{printing(f)} <CondTag c={f.cond} proxy={f.proxy} />{spare(f) > 1 && ` ${spare(f)} left`}</span></span><Price f={f} /></button>)}</div></Sheet>}
    {review && <Sheet title={`Call dibs at ${plural(stalls.size, 'stall')}`} onClose={() => setReview(false)} foot={<button className="gg-btn main" disabled={busy} onClick={() => (signed ? call() : signIn())}>{signed ? `Call dibs on ${plural(n, 'card')}` : 'Sign in to call dibs'}</button>}>
      <div>{[...stalls].map(([slug, l]) => <div className="gg-item" key={slug}><Crest crest={l[0].f.crest} size={40} /><div><b>{l[0].f.stall}</b><div className="gg-dim gg-small gg-num">{plural(l.reduce((t, p) => t + p.q, 0), 'card')}{l[0].f.area && `, ${l[0].f.area}`}</div></div><b className="gg-num gg-cad">{cost(l)}</b></div>)}</div>
      <Field label="Note for the sellers (optional)"><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Can grab these Thursday" /></Field>
      <p className="gg-dim">Nothing is charged here. Each seller puts your cards aside for 14 days and you settle up in person.</p></Sheet>}
    {short && <Sheet title="Someone beat you to it" onClose={() => setShort(null)} foot={<button className="gg-btn main" onClick={() => setShort(null)}>OK</button>}>{short.map((x) => <p key={x.name}><b>{x.name}</b>: you got {x.got} of {x.want}. It's still on your list.</p>)}</Sheet>}
  </div>;
}
