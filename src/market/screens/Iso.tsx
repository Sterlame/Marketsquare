// In search of: post what you're after, get told when it turns up, see what others need.
import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { Alert, MarketApi, Want, WantFinish, WantForm } from '../api/types';
import type { Card, Cond } from '../lib/card';
import { normName, readDeck } from '../lib/files';
import { Art, COND, CONDS, CondTag, Empty, Field, Loading, Sheet, cad, day, front, plural, printing, useBusy, useLoad, useMarket } from '../ui/bits';

const terms = (w: { set?: string; cn?: string; finish?: WantFinish; min_cond?: Cond; max_price?: number | null }) => [w.set ? `${w.set.toUpperCase()} ${w.cn || ''}`.trim() + ' only' : 'Any printing', w.finish === 'foil' ? 'foil' : w.finish === 'normal' ? 'non-foil' : '', w.min_cond && w.min_cond !== 'DMG' ? `${w.min_cond} or better` : '', w.max_price ? `up to ${cad(w.max_price)}` : ''].filter(Boolean).join(', ');

/** Post a list of any length. Pictures are a nice extra, so a list still goes up without them. */
export async function postMany(api: MarketApi, l: WantForm[]) {
  let art = new Map<string, string>(); try { art = await api.artFor(l.map((w) => w.name)); } catch { /* no pictures */ }
  for (let i = 0; i < l.length; i += 200) await api.saveWants(l.slice(i, i + 200).map((w) => ({ ...w, card_id: w.card_id || art.get(normName(w.name)) })));
}
/** The setting for posts that come down by themselves. */
export function IsoAuto() {
  const { api, me, refreshMe } = useMarket(), { run } = useBusy(), [on, setOn] = useState(me.iso_auto !== false);
  useEffect(() => setOn(me.iso_auto !== false), [me.iso_auto]);
  return <label className="gg-check"><input type="checkbox" checked={on} onChange={async (e) => { const v = e.target.checked; setOn(v); if (await run(() => api.saveSettings({ iso_auto: v }), v ? 'Cards will come off your list by themselves' : 'Cards stay on your list until you remove them')) refreshMe(); else setOn(!v); }} /><span><b>Take cards off my ISO list when I get them</b><br /><span className="gg-dim">Once a seller marks your dibs sold, or a trade is done.</span></span></label>;
}

export function Iso() {
  const { api, user, me, go, signIn, toast, dm } = useMarket(), { busy, run } = useBusy(), [post, setPost] = useState<Partial<WantForm> | null>(null), [q, setQ] = useState(''), [mineOnly, setMineOnly] = useState(false);
  const l = useLoad(async () => { const signed = user && me.name, alerts = signed ? await api.alerts() : [], board = await api.board(); if (alerts.some((a) => a.unseen)) api.seenAlerts().catch(() => {}); return { alerts, board }; }, [api, user?.id, me.name]);
  if (!l.data) return <Loading error={l.error} retry={l.reload} />;
  const mine = l.data.board.filter((w) => w.mine), others = l.data.board.filter((w) => !w.mine), can = others.filter((w) => w.have).length;
  const shown = others.filter((w) => (!mineOnly || w.have) && (w.name + ' ' + w.who).toLowerCase().includes(q.toLowerCase()));
  const found = l.data.alerts.filter((a) => !a.gone), start = () => (user ? setPost({}) : signIn());
  const drop = (w: Want) => run(async () => { await api.deleteWant(w.id); await l.reload(); }, 'Removed');
  const alert = (a: Alert) => <div className="gg-item" key={a.id}><Art id={a.card_id || ''} name={a.name} tiny /><div><b>{front(a.name)}</b>{a.unseen && <> <span className="gg-badge">New</span></>}<div className="gg-dim gg-small">{a.kind === 'have' ? `${a.who} says they have this` : <>{printing({ set: a.set!, cn: a.cn!, finish: a.finish! })} <CondTag c={a.cond!} /> at {a.stall}</>}, {day(a.at)}</div></div><b className="gg-num">{a.kind === 'match' && (a.price ? (a.est ? '~' : '') + cad(a.price) : 'Ask')}</b>
    <div className="acts">{a.kind === 'match' ? <button className="gg-btn sm main" onClick={() => go(`/s/${a.slug}/${a.item}`)}>See the card</button> : a.slug && <button className="gg-btn sm main" onClick={() => go('/trades/new/' + a.slug)}>Propose a trade</button>}{a.kind === 'have' && a.slug && <button className="gg-btn sm" onClick={() => go('/s/' + a.slug)}>See their stall</button>}{a.who_id && <button className="gg-btn sm" onClick={() => dm(a.who_id!)}>Message {a.who}</button>}<button className="gg-btn sm" disabled={busy} onClick={() => run(async () => { await api.deleteWant(a.want_id); await l.reload(); }, 'Taken off your list')}>Got it, remove post</button></div></div>;
  return <div className="gg-wrap gg-narrow">
    <div className="gg-row gg-between" style={{ padding: '30px 0 14px', gap: 18 }}><div><h1 className="gg-title">In search of</h1><p className="gg-dim" style={{ marginTop: 6 }}>Post a card you're after and get an alert when anyone lists one.</p></div><button className="gg-btn main" onClick={start}><Plus size={18} />Post an ISO</button></div>
    {found.length > 0 && <section className="gg-block"><h2 style={{ marginBottom: 12 }}>Found for you</h2>{found.map(alert)}</section>}
    {mine.length > 0 && <section className="gg-block"><h2 style={{ marginBottom: 12 }}>My list</h2>{mine.map((w) => <div className="gg-item" key={w.id}><Art id={w.card_id || ''} name={w.name} tiny /><div><b>{w.qty > 1 && `${w.qty} × `}{front(w.name)}</b><div className="gg-dim gg-small">{terms(w)}{w.note && <><br />“{w.note}”</>}</div></div><span className="gg-row" style={{ gap: 2 }}><button className="gg-btn quiet sm" onClick={() => setPost(w)}>Edit</button><button className="gg-btn quiet sm" disabled={busy} onClick={() => drop(w)}>Remove</button></span></div>)}<div style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}><IsoAuto /></div></section>}
    <section className="gg-block"><h2>What people are after</h2>
      {!others.length ? <p className="gg-dim" style={{ marginTop: 8 }}>Nobody else has posted yet.</p> : <><div className="gg-row" style={{ margin: '12px 0' }}><input className="gg-grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Card or person" aria-label="Search posts" />{can > 0 && <button className="gg-chip" style={{ minHeight: 44 }} aria-pressed={mineOnly} onClick={() => setMineOnly(!mineOnly)}>I have {can.toLocaleString('en-CA')}</button>}</div>
        {shown.slice(0, 200).map((w) => <div className="gg-item" key={w.id}><Art id={w.card_id || ''} name={w.name} tiny /><div><b>{w.qty > 1 && `${w.qty} × `}{front(w.name)}</b><div className="gg-dim gg-small">{w.who}, {day(w.at)}<br />{terms(w)}{w.note && <><br />“{w.note}”</>}</div></div>{w.have ? w.told ? <span className="gg-dim gg-small" style={{ textAlign: 'right' }}>Told them<br />{w.who_id && <button className="gg-btn quiet sm" onClick={() => dm(w.who_id!)}>Message</button>}</span> : <button className="gg-btn sm" disabled={busy} onClick={() => run(async () => { await api.have(w.id); await l.reload(); }, `${w.who} will get an alert`)}>I have this</button> : <span />}</div>)}
        {!shown.length && <p className="gg-dim">Nothing matches.</p>}{shown.length > 200 && <p className="gg-dim" style={{ marginTop: 12 }}>Showing the newest 200. Search to narrow it down.</p>}</>}</section>
    {post && <WantSheet start={post} close={() => setPost(null)} saved={() => { setPost(null); l.reload(); toast('Posted. You\'ll get an alert here when one turns up.'); }} />}
  </div>;
}

export function WantSheet({ start, close, saved }: { start: Partial<WantForm> & { id?: string }; close: () => void; saved: () => void }) {
  const { api } = useMarket(), { busy, run } = useBusy(), [many, setMany] = useState(false), [text, setText] = useState('');
  const [name, setName] = useState(start.name || ''), [picked, setPicked] = useState(!!start.name && !!start.id), [names, setNames] = useState<string[]>([]), [prints, setPrints] = useState<Card[]>([]);
  const [f, setF] = useState<WantForm>({ finish: 'any', min_cond: 'DMG', max_price: null, note: '', ...start, name: start.name || '' }), up = (x: Partial<WantForm>) => setF({ ...f, ...x });
  useEffect(() => { if (picked) return; const t = setTimeout(() => api.suggest(name).then((l) => { setNames(l); const same = l.find((x) => normName(x) === normName(name)); if (same && start.name) choose(same); }).catch(() => setNames([])), 230); return () => clearTimeout(t); }, [name, picked, api]);
  useEffect(() => { if (!picked) return; let on = true; api.printings(name).then((l) => { if (!on) return; setPrints(l); setF((v) => (v.card_id || !l[0] ? v : { ...v, card_id: l[0].i })); }).catch(() => {}); return () => { on = false; }; }, [picked, name, api]);
  const choose = (n: string) => { setName(n); setPicked(true); setNames([]); up({ name: n, card_id: undefined, set: '', cn: '' }); };
  const list = useMemo(() => readDeck(text), [text]);
  const sendMany = () => run(async () => {
    const m = new Map<string, WantForm>(); for (const e of list.entries) { const k = normName(e.n), o = m.get(k); if (o) o.qty! += e.q; else m.set(k, { name: e.n, qty: e.q, finish: f.finish, min_cond: f.min_cond, note: f.note }); }
    await postMany(api, [...m.values()].slice(0, 200)); saved();
  });
  const sendOne = () => run(async () => { if (start.id) await api.deleteWant(start.id); await api.saveWants([{ ...f, name }]); saved(); });
  const key = f.set ? f.set + '|' + f.cn : '';
  return <Sheet title={start.id ? 'Edit your post' : 'Post an ISO'} onClose={close} foot={many ? <button className="gg-btn main" disabled={busy || !list.entries.length} onClick={sendMany}>Post {list.entries.length ? plural(list.entries.length, 'card') : 'list'}</button> : <button className="gg-btn main" disabled={busy || !picked} onClick={sendOne}>{start.id ? 'Save' : 'Post'}</button>}>
    {!start.id && <div className="gg-chips"><button className="gg-chip" aria-pressed={!many} onClick={() => setMany(false)}>One card</button><button className="gg-chip" aria-pressed={many} onClick={() => setMany(true)}>Paste a list</button></div>}
    {many ? <Field label="One card per line, up to 200"><textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={'Rhystic Study\n2 Dockside Extortionist'} spellCheck={false} /></Field> :
      <div className="gg-row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 16 }}>{picked && <span style={{ width: 92, flex: 'none' }}><Art id={f.card_id || ''} name={name} /></span>}<div className="gg-grow gg-stack">
        <Field label="Card"><input value={name} onChange={(e) => { setName(e.target.value); setPicked(false); }} autoComplete="off" /></Field>
        {!picked && names.length > 0 && <div>{names.map((n) => <button key={n} type="button" className="gg-item pick" style={{ gridTemplateColumns: '1fr' }} onClick={() => choose(n)}><b>{n}</b></button>)}</div>}
        {picked && <Field label="Printing"><select value={key} onChange={(e) => { const c = prints.find((p) => p.s + '|' + p.cn === e.target.value); up(c ? { set: c.s, cn: c.cn, card_id: c.i } : { set: '', cn: '', card_id: prints[0]?.i || f.card_id }); }}><option value="">Any printing</option>{key && !prints.some((p) => p.s + '|' + p.cn === key) && <option value={key}>{f.set!.toUpperCase()} {f.cn}</option>}{prints.map((p) => <option key={p.i} value={p.s + '|' + p.cn}>{p.sn}, {p.cn}</option>)}</select></Field>}
      </div></div>}
    <div className="gg-cols"><Field label="Finish"><select value={f.finish} onChange={(e) => up({ finish: e.target.value as WantFinish })}><option value="any">Any</option><option value="normal">Non-foil</option><option value="foil">Foil or etched</option></select></Field>
      <Field label="Condition"><select value={f.min_cond} onChange={(e) => up({ min_cond: e.target.value as Cond })}>{CONDS.map((c) => <option key={c} value={c}>{c === 'DMG' ? 'Any' : c === 'NM' ? 'Near mint only' : COND[c] + ' or better'}</option>)}</select></Field>
      {!many && <Field label="How many"><input type="number" min="1" max="999" inputMode="numeric" value={f.qty || ''} placeholder="1" onChange={(e) => up({ qty: Math.min(999, Math.max(0, Math.round(Number(e.target.value)) || 0)) || undefined })} /></Field>}
      {!many && <Field label="Most you'd pay each, CAD"><input type="number" min="0" step="0.01" inputMode="decimal" placeholder="Any price" value={f.max_price ?? ''} onChange={(e) => up({ max_price: Number(e.target.value) > 0 ? Number(e.target.value) : null })} /></Field>}</div>
    <Field label="Note (optional)"><input maxLength={200} value={f.note || ''} onChange={(e) => up({ note: e.target.value })} /></Field>
    <p className="gg-dim gg-small">Everyone can see your post and your name. Only you see your alerts.</p>
  </Sheet>;
}
