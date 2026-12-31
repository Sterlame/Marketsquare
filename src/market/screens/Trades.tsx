import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Plus } from 'lucide-react';
import type { Line, Person, Trade } from '../api/types';
import { conditionValue, type Card, type Cond, type Finish } from '../lib/card';
import { Icon } from '../ui/Icons';
import { cad, front, Art, COND, CONDS, CondTag, Empty, FIN, Field, Loading, NeedLogin, PriceButton, PriceSheet, Sheet, Stepper, day, errText, money, plural, printing, useBusy, useLoad, useMarket } from '../ui/bits';
import { CardBrowser, toEntries, type StallEntry } from '../ui/CardBrowser';

const total = (l: Line[]) => Math.round(l.reduce((t, x) => t + x.qty * x.value, 0) * 100) / 100;
const owes = (cash: number, who: string) => (cash > 0 ? `You owe ${who} ${cad(cash)}` : cash < 0 ? `${who} owes you ${cad(-cash)}` : 'Nobody owes anything');

/** Two offers side by side, in slots, the way an old trade window does it. Tap a card to see or change it. */
type Sel = { side: 'give' | 'get'; i: number } | null;
function Offers({ who, give, get, cash, sel, setSel, add, price, children }: { who: string; give: Line[]; get: Line[]; cash: number; sel: Sel; setSel: (s: Sel) => void; add?: (s: 'give' | 'get') => void; /** Tap a value to change it. */ price?: (s: 'give' | 'get', i: number) => void; children?: React.ReactNode }) {
  const gt = total(give), rt = total(get), m = gt + rt, p = m ? (gt / m) * 100 : 50;
  const side = (k: 'give' | 'get', l: Line[], t: number) => <section className="gg-side"><header><h3>{k === 'give' ? 'You give' : 'You get'}</h3><b className="gg-price gg-num">{money(t)}</b></header>
    <div className="gg-inv">{l.map((x, i) => { const on = sel?.side === k && sel.i === i; const v = <span className={'gg-num' + (changed(x) ? ' ch' : '')}>{x.est && '~'}{x.value ? money(x.value) : 'No price'}</span>; return <div key={i} className="gg-cellw"><button type="button" className="gg-cell" aria-pressed={on} aria-label={`${x.qty} ${x.name}, ${money(x.value)} each`} onClick={() => setSel(on ? null : { side: k, i })}>{x.qty > 1 && <span className="q gg-num">{x.qty}</span>}<Art id={x.card_id} name={x.name} />{x.proxy && <span className="px">Proxy</span>}</button>{price ? <PriceButton label={`Change the value of ${x.name}, ${money(x.value)}`} onClick={() => price(k, i)}>{v}</PriceButton> : v}</div>; })}{add && <button type="button" className="gg-cell add" aria-label={k === 'give' ? 'Add cards you give' : 'Add cards you get'} onClick={() => add(k)}><Plus size={22} /></button>}{!add && !l.length && <span className="gg-dim gg-small" style={{ padding: 8, gridColumn: '1/-1' }}>No cards</span>}</div></section>;
  return <div className="gg-window"><div className="top"><Icon name="scales" size={24} />Trading with {who}</div><div className="gg-sides">{side('give', give, gt)}{side('get', get, rt)}</div>{children}
    <div className="gg-sum"><strong className="gg-num" aria-live="polite">{owes(cash, who)}</strong><div className="gg-tilt" aria-hidden="true"><i style={{ left: `${Math.min(p, 50)}%`, width: `${Math.abs(p - 50)}%` }} /></div></div></div>;
}
/** Someone set this value by hand. Both sides can see what the market says. */
const changed = (x: Line) => x.face != null && Math.abs(x.face - x.value) >= 0.01;
const Face = ({ x }: { x: Line }) => (changed(x) ? <div className="gg-dim gg-small gg-num">{x.face ? `Market value ${cad(x.face!)}` : 'No market value'}</div> : null);
const LineInfo = ({ x, edit }: { x: Line; edit?: () => void }) => <div className="gg-edit"><div className="gg-row gg-between"><div><b>{front(x.name)}</b><div className="gg-dim gg-small">{printing(x)} <CondTag c={x.cond} proxy={x.proxy} /></div></div><b className="gg-price gg-num">{x.est && '~'}{money(x.value)}{x.qty > 1 && ` each`}</b></div><Face x={x} />{edit && <button className="gg-btn sm" onClick={edit}>Change this value</button>}</div>;
const STATUS = { proposed: 'Waiting', done: 'Done', declined: 'Declined', cancelled: 'Cancelled' };

export function Trades({ rest }: { rest: string[] }) {
  const { api, user, me, go, dm } = useMarket(), l = useLoad(async () => (user && me.name ? api.trades() : []), [api, user?.id, me.name]), [open, setOpen] = useState<string | null>(null), { busy, run } = useBusy(), [sel, setSel] = useState<Sel>(null);
  if (!user) return <NeedLogin>Trades are logged for both people, so you'll need an account.</NeedLogin>;
  if (!l.data) return <Loading error={l.error} retry={l.reload} what="Loading your trades" />;
  if (rest[0] === 'new') return <Table slug={rest[1]} done={() => { l.reload(); go('/trades'); }} />;
  if (rest[0] === 'edit') { const t = l.data.find((x) => x.id === rest[1]); if (t) return <Table old={t} start={rest[2]} done={() => { l.reload(); go('/trades'); }} />; }
  const cur = l.data.find((t) => t.id === open), wait = l.data.filter((t) => t.status === 'proposed'), past = l.data.filter((t) => t.status !== 'proposed');
  const row = (t: Trade) => <button className="gg-item pick" key={t.id} onClick={() => { setSel(null); setOpen(t.id); }} style={{ gridTemplateColumns: '1fr auto' }}><span><b>{t.partner}</b><br /><span className="gg-dim">{plural(t.give.reduce((n, x) => n + x.qty, 0), 'card')} for {t.get.reduce((n, x) => n + x.qty, 0)}, {day(t.updated)}</span></span><span style={{ textAlign: 'right' }}>{t.my_turn ? <span className="gg-badge" style={{ padding: '2px 9px' }}>Your turn</span> : <b>{STATUS[t.status]}</b>}<br /><span className="gg-num gg-dim">{t.cash ? (t.cash > 0 ? 'paid ' : 'got ') + cad(Math.abs(t.cash)) : 'even'}</span></span></button>;
  return <div className="gg-wrap gg-narrow">
    <div className="gg-row gg-between" style={{ padding: '24px 0 10px' }}><h1 className="gg-title">Trades</h1><button className="gg-btn main" onClick={() => go('/trades/new')}>New trade</button></div>
    {!l.data.length && <Empty icon="scales" title="No trades yet">Lay both sides out, and the table works out who owes what at Face to Face value.</Empty>}
    {wait.length > 0 && <section className="gg-block"><h2 style={{ marginBottom: 10 }}>On the table</h2>{wait.map(row)}</section>}
    {past.length > 0 && <section className="gg-block"><h2 style={{ marginBottom: 10 }}>Trade log</h2>{past.map(row)}</section>}
    {cur && <Sheet title="Trade offer" onClose={() => setOpen(null)} foot={cur.status !== 'proposed' ? undefined : cur.my_turn ? <><button className="gg-btn" disabled={busy} onClick={() => run(async () => { await api.answerTrade(cur.id, false); await l.reload(); setOpen(null); }, 'Trade declined')}>Decline</button><button className="gg-btn" onClick={() => { setOpen(null); go('/trades/edit/' + cur.id); }}>Counter</button><button className="gg-btn main" disabled={busy} onClick={() => run(async () => { await api.answerTrade(cur.id, true); await l.reload(); setOpen(null); }, 'Trade done')}>Accept</button></> : <><button className="gg-btn" disabled={busy} onClick={() => run(async () => { await api.answerTrade(cur.id, false); await l.reload(); setOpen(null); }, 'Trade called off')}>Call it off</button><button className="gg-btn main" onClick={() => { setOpen(null); go('/trades/edit/' + cur.id); }}>Change offer</button></>}>
      <Offers who={cur.partner} give={cur.give} get={cur.get} cash={cur.cash} sel={sel} setSel={setSel}>{sel && cur[sel.side][sel.i] && <LineInfo x={cur[sel.side][sel.i]} edit={cur.status === 'proposed' ? () => { setOpen(null); go(`/trades/edit/${cur.id}/${sel.side}-${sel.i}`); } : undefined} />}</Offers>
      {cur.partner_id && <button className="gg-btn sm" onClick={() => { setOpen(null); dm(cur.partner_id!); }}><MessageSquare size={16} />Message {cur.partner}</button>}
      <p className="gg-dim">{cur.status === 'proposed' ? (cur.my_turn ? 'Waiting for your answer.' : `Waiting for ${cur.partner}.`) : `${STATUS[cur.status]}, ${day(cur.updated)}.`}</p>
      {Math.abs(cur.get_total - cur.give_total - cur.cash) >= 0.01 && <p className="gg-dim gg-num">With cash counted, {cur.get_total - cur.give_total - cur.cash > 0 ? 'you come' : `${cur.partner} comes`} out {cad(Math.abs(cur.get_total - cur.give_total - cur.cash))} ahead.</p>}
      {cur.note && <p className="gg-dim">“{cur.note}”</p>}
      {cur.status === 'proposed' && cur.my_turn && <p className="gg-dim gg-small">Accepting takes the traded cards off both stalls and logs it for both of you.</p>}
    </Sheet>}
  </div>;
}

function Table({ slug, old, start, done }: { slug?: string; old?: Trade; start?: string; done: () => void }) {
  const [pricing, setPricing] = useState<Sel>(() => { const m = /^(give|get)-(\d+)$/.exec(start || ''); return m ? { side: m[1] as 'give' | 'get', i: Number(m[2]) } : null; });
  const { api, me } = useMarket(), { busy, run } = useBusy();
  const [who, setWho] = useState<Person | { id: null; name: string } | null>(old ? { id: old.partner_id as any, name: old.partner } : null), [q, setQ] = useState(''), [found, setFound] = useState<Person[]>([]);
  const [give, setGive] = useState<Line[]>(old?.give || []), [get, setGet] = useState<Line[]>(old?.get || []), [cash, setCash] = useState<number | null>(old && old.cash !== Math.round((old.get_total - old.give_total) * 100) / 100 ? old.cash : null), [note, setNote] = useState(old?.note || ''), [adding, setAdding] = useState<'give' | 'get' | null>(null), [sel, setSel] = useState<Sel>(null);
  const gt = total(give), rt = total(get), diff = Math.round((rt - gt) * 100) / 100, pay = cash ?? diff;
  // Cash agreed in the offer being countered stops applying once the cards change, unless you've typed your own.
  const was = useRef({ diff, cash });
  useEffect(() => { if (diff !== was.current.diff && cash !== null && cash === was.current.cash) setCash(null); }, [diff]);
  useEffect(() => { let on = true; const t = setTimeout(() => { api.people(q).then((p) => on && setFound(p)).catch(() => on && setFound([])); }, 200); return () => { on = false; clearTimeout(t); }; }, [q, api]);
  useEffect(() => { if (!who || (who as Person).slug || !who.id) return; api.people(who.name).then((p) => { const x = p.find((y) => y.id === who.id); if (x?.slug) setWho(x); }).catch(() => {}); }, [who, api]);
  useEffect(() => { if (slug) api.stall(slug).then((d) => d && !d.stall.mine && setWho({ id: d.stall.owner_id, name: d.stall.owner, slug })).catch(() => {}); }, [slug, api]);
  if (!who) return <div className="gg-wrap gg-narrow"><section className="gg-block gg-stack"><h1 className="gg-title">Who are you trading with?</h1><Field label="Name"><input value={q} onChange={(e) => setQ(e.target.value)} autoFocus maxLength={30} /></Field><div>{found.map((p) => <button key={p.id} className="gg-item pick" style={{ gridTemplateColumns: '1fr auto' }} onClick={() => setWho(p)}><b>{p.name}</b><span className="gg-dim">{p.slug ? 'Has a stall' : 'Member'}</span></button>)}{q.trim().length > 1 && !found.some((p) => p.name.toLowerCase() === q.trim().toLowerCase()) && <button className="gg-item pick" style={{ gridTemplateColumns: '1fr' }} onClick={() => setWho({ id: null, name: q.trim() })}><span><b>{q.trim()}</b> <span className="gg-dim">isn't a member. Just log it for me.</span></span></button>}</div></section></div>;
  const lines = { give, get }, sets = { give: setGive, get: setGet }, cur = sel && lines[sel.side][sel.i];
  const pl = pricing && lines[pricing.side][pricing.i];
  const up = (p: Partial<Line>) => sel && sets[sel.side](lines[sel.side].map((y, j) => (j === sel.i ? { ...y, ...p } : y)));
  return <div className="gg-wrap" style={{ maxWidth: 940 }}><div className="gg-row gg-between" style={{ padding: '26px 0 16px' }}><h1 className="gg-title">{old ? 'Counter-offer' : 'New trade'}</h1>{!old && <button className="gg-btn sm" onClick={() => { setWho(null); setGet([]); setSel(null); }}>Change person</button>}</div>
    <Offers who={who.name} give={give} get={get} cash={pay} sel={sel} setSel={setSel} add={setAdding} price={(side, i) => setPricing({ side, i })}>
      {cur && sel && <div className="gg-edit"><div><b>{front(cur.name)}</b><div className="gg-dim gg-small">{printing(cur)} <CondTag c={cur.cond} proxy={cur.proxy} /></div></div>
        <div className="gg-row gg-between"><Stepper n={cur.qty} min={1} max={99} set={(n) => up({ qty: n })} label={cur.name} /><PriceButton label={`Change the value of ${cur.name}`} onClick={() => setPricing(sel)}><b className="gg-price gg-num">{cur.est && '~'}{money(cur.value)}</b></PriceButton><button className="gg-btn sm" onClick={() => { sets[sel.side](lines[sel.side].filter((_, j) => j !== sel.i)); setSel(null); }}>Remove</button></div><Face x={cur} /></div>}
    </Offers>
    {pricing && pl && <PriceSheet title={pl.name} sub={<>{printing(pl)} <CondTag c={pl.cond} proxy={pl.proxy} /></>} now={pl.value || undefined} face={pl.face ?? (pl.est ? 0 : pl.value)} note={`${who.name} sees the value you set, and the market value beside it.`} close={() => setPricing(null)} save={(v) => { if (v != null) sets[pricing.side](lines[pricing.side].map((y, j) => (j === pricing.i ? { ...y, face: y.face ?? y.value, value: v, est: false } : y))); setPricing(null); }} />}
    <section className="gg-block gg-stack">{cash !== null && cash !== diff && <p className="gg-dim gg-num">The cards differ by {cad(Math.abs(diff))}. <button className="gg-btn quiet sm" onClick={() => setCash(null)}>Even it up</button></p>}
      <div className="gg-cols"><Field label="Cash you pay, CAD"><input type="number" step="0.01" min="0" inputMode="decimal" value={pay > 0 ? pay : ''} placeholder="0.00" onChange={(e) => setCash(Math.abs(Number(e.target.value)))} /></Field><Field label={`Cash ${who.name} pays, CAD`}><input type="number" step="0.01" min="0" inputMode="decimal" value={pay < 0 ? -pay : ''} placeholder="0.00" onChange={(e) => setCash(-Math.abs(Number(e.target.value)) || 0)} /></Field></div>
      <Field label="Note (optional)"><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="gg-row"><button className="gg-btn main gg-grow" disabled={busy || !(give.length + get.length)} onClick={() => run(async () => { await api.saveTrade({ id: old?.id, partner_id: who.id, partner: who.name, give, get, cash: pay, note }); done(); }, who.id ? `Offer sent to ${who.name}` : 'Trade logged')}>{who.id ? `Send to ${who.name}` : 'Log this trade'}</button><button className="gg-btn" onClick={done}>Cancel</button></div>
      <p className="gg-dim gg-small">{who.id ? `Nothing moves until ${who.name} accepts. Tap any price to change it. Values start at Face to Face, or at the price a seller has set.` : `Tap any price to change it. Values start at Face to Face, or at the price a seller has set. Cards from your stall come off the market now.`}</p></section>
    {adding && <Picker side={adding} slug={adding === 'give' ? me.slug || undefined : (who as Person).slug} name={adding === 'give' ? 'my stall' : `${who.name}'s stall`} have={adding === 'give' ? give : get} add={(x) => { const [l, set] = adding === 'give' ? [give, setGive] as const : [get, setGet] as const, i = l.findIndex((y) => x.item_id && y.item_id === x.item_id); set(i < 0 ? [...l, x] : l.map((y, j) => (j === i ? { ...y, qty: y.qty + 1 } : y))); }} close={() => setAdding(null)} />}
  </div>;
}

function Picker({ side, slug, name, have, add, close }: { side: 'give' | 'get'; slug?: string; name: string; have: Line[]; add: (l: Line) => void; close: () => void }) {
  const { api } = useMarket(), [mode, setMode] = useState<'stall' | 'any'>(slug ? 'stall' : 'any');
  const l = useLoad(async () => { const d = slug ? await api.stall(slug) : null; return d ? { d, cards: await api.cards(d.items.map((i) => i.card_id)) } : null; }, [api, slug]);
  const entries = useMemo(() => (l.data ? toEntries(l.data.d, l.data.cards) : []), [l.data]);
  const n = (e: StallEntry) => have.find((x) => x.item_id === e.r.id)?.qty || 0;
  return <Sheet title={side === 'give' ? 'What are you giving?' : 'What are you getting?'} onClose={close} foot={<button className="gg-btn main" onClick={close}>Done{have.length > 0 && `, ${plural(have.reduce((t, x) => t + x.qty, 0), 'card')}`}</button>}>
    {slug && <div className="gg-chips"><button className="gg-chip" aria-pressed={mode === 'stall'} onClick={() => setMode('stall')}>From {name}</button><button className="gg-chip" aria-pressed={mode === 'any'} onClick={() => setMode('any')}>Any card</button></div>}
    {mode === 'any' ? <AnyCard add={add} /> : l.data === undefined ? <Loading error={l.error} retry={l.reload} /> : <CardBrowser entries={entries} row={(e) => { const max = e.r.qty, k = n(e); return <button key={e.r.id} className="gg-item pick" disabled={k >= max} onClick={() => add({ item_id: e.r.id, card_id: e.r.card_id, name: e.c.n, set: e.r.set, cn: e.r.cn, finish: e.r.finish, cond: e.r.cond, qty: 1, value: e.r.override ?? e.r.value, face: e.r.value, est: e.r.override == null && e.r.est, proxy: e.r.proxy })}><Art id={e.r.card_id} card={e.c} tiny /><span><b>{front(e.c.n)}</b><br /><span className="gg-dim gg-small">{printing(e.r)} <CondTag c={e.r.cond} proxy={e.r.proxy} />{e.used > 0 && ' In deck'}{e.taken > 0 && ' Dibbed'}</span></span><span style={{ textAlign: 'right' }}><b className="gg-num gg-cad">{e.r.override != null ? money(e.r.override) : e.r.value ? (e.r.est ? '~' : '') + money(e.r.value) : 'Set a price'}</b><br /><span className="gg-small">{k ? `${k} added` : 'Add'}</span></span></button>; }} />}
  </Sheet>;
}
function AnyCard({ add }: { add: (l: Line) => void }) {
  const { api, toast } = useMarket(), [q, setQ] = useState(''), [names, setNames] = useState<string[]>([]), [prints, setPrints] = useState<Card[] | null>(null), [pick, setPick] = useState<Card | null>(null), [fin, setFin] = useState<Finish>('normal'), [cond, setCond] = useState<Cond>('NM'), [quote, setQuote] = useState<{ nm: number; pl: number; usd: number; rate: number } | null>(null), [busy, setBusy] = useState(false), run = useRef(0);
  useEffect(() => { if (prints) return; const t = setTimeout(() => api.suggest(q).then(setNames).catch(() => setNames([])), 250); return () => clearTimeout(t); }, [q, prints, api]);
  const choose = async (c: Card, f: Finish) => { const n = ++run.current; setPick(c); setFin(f); setQuote(null); try { const r = await api.quote(c, f); if (n === run.current) setQuote(r); } catch (e) { toast(errText(e)); if (n === run.current) setQuote({ nm: 0, pl: 0, usd: 0, rate: 1 }); } };
  if (pick) {
    const v = quote && conditionValue(quote.nm, quote.pl, quote.usd, quote.rate, cond), fins = (['normal', 'foil', 'etched'] as Finish[]).filter((f, i) => pick.u[i] || f === fin || (i < 2 && !pick.u.some(Boolean)));
    return <><div className="gg-detail"><div className="pics"><Art id={pick.i} card={pick} /></div></div><h3>{pick.n}</h3><p className="gg-dim">{pick.sn}, {pick.cn}</p>
      <div className="gg-chips">{fins.map((f) => <button key={f} className="gg-chip" aria-pressed={fin === f} onClick={() => choose(pick, f)}>{FIN[f] || 'Non-foil'}</button>)}</div><div className="gg-chips">{CONDS.map((c) => <button key={c} className="gg-chip" title={COND[c]} aria-pressed={cond === c} onClick={() => setCond(c)}>{c}</button>)}</div>
      <p role="status"><b className="gg-num" style={{ fontSize: 18 }}>{v ? (v.est ? '~' : '') + cad(v.value) : 'Checking Face to Face'}</b>{v?.est && <span className="gg-dim"> {v.value ? 'estimated from US prices' : 'No price found. You can type one in after adding.'}</span>}</p>
      <div className="gg-row"><button className="gg-btn main" disabled={!v} onClick={() => { add({ card_id: pick.i, name: pick.n, set: pick.s, cn: pick.cn, finish: fin, cond, qty: 1, value: v!.value, face: v!.value, est: v!.est }); toast(`${pick.n} added`); setPick(null); setPrints(null); setQ(''); }}>Add to trade</button><button className="gg-btn quiet" onClick={() => setPick(null)}>Back to printings</button></div></>;
  }
  if (prints) return <><button className="gg-btn sm" onClick={() => setPrints(null)}>Search again</button>{!prints.length && <p>No paper printings found.</p>}<div>{prints.map((c) => <button key={c.i} className="gg-item pick" style={{ gridTemplateColumns: '48px 1fr' }} onClick={() => choose(c, c.u[0] || !c.u[1] ? 'normal' : 'foil')}><Art id={c.i} card={c} tiny /><span><b>{c.sn}</b><br /><span className="gg-dim gg-small">{c.s.toUpperCase()} {c.cn}, {c.y.slice(0, 4)}</span></span></button>)}</div></>;
  return <><Field label="Card name"><input value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" /></Field><div>{names.map((n) => <button key={n} className="gg-item pick" style={{ gridTemplateColumns: '1fr' }} disabled={busy} onClick={async () => { setBusy(true); try { setPrints(await api.printings(n)); } catch (e) { toast(errText(e)); } setBusy(false); }}><b>{n}</b></button>)}</div></>;
}
