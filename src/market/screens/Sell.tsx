// What the local stores pay for a card, side by side, and what each has on its shelf.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { conditionValue, type Card, type Cond, type Finish } from '../lib/card';
import { normName } from '../lib/files';
import { offer, samePrinting, STORES, type Store, type StoreCard } from '../lib/stores';
import { Art, cad, COND, CONDS, Field, FIN, money, NeedLogin, plural, PriceSheet, day, errText, useLoad, useMarket } from '../ui/bits';

const last: { name: string; card_id?: string; finish: Finish; cond: Cond } = { name: '', finish: 'normal', cond: 'NM' };
/** Open the screen on a card you're holding, then go to /sell. */
export const sellThis = (x: typeof last) => Object.assign(last, x);
/** Prices people copy down from stores that only show them after a login. Kept in this browser. */
const notes = { get(): Record<string, { v: number; at: string }> { try { return JSON.parse(localStorage.getItem('gg-offers') || '{}'); } catch { return {}; } }, set(o: object) { try { localStorage.setItem('gg-offers', JSON.stringify(o)); } catch { /* private mode */ } } };
const seen = new Map<string, StoreCard[]>();
type Look = { l?: StoreCard[]; err?: string };

export function Sell() {
  const { api, user, me, go, toast } = useMarket();
  const [name, setName] = useState(last.name), [picked, setPicked] = useState(!!last.name), [names, setNames] = useState<string[]>([]), [prints, setPrints] = useState<Card[]>([]), [id, setId] = useState(last.card_id || ''), [finish, setFinish] = useState(last.finish), [cond, setCond] = useState(last.cond);
  const [on, setOn] = useState<string[]>(me.stores || STORES.map((s) => s.id)), [look, setLook] = useState<Record<string, Look>>({}), [mine, setMine] = useState(notes.get), [write, setWrite] = useState<Store | null>(null);
  useEffect(() => { sellThis({ name: picked ? name : '', card_id: id || undefined, finish, cond }); }, [name, picked, id, finish, cond]);
  useEffect(() => { if (picked || !user) return; const t = setTimeout(() => api.suggest(name).then(setNames).catch(() => setNames([])), 230); return () => clearTimeout(t); }, [name, picked, api, user?.id]);
  useEffect(() => { if (!picked || !user) return; let live = true; setPrints([]); api.printings(name).then((l) => live && setPrints(l)).catch((e) => live && toast(errText(e))); return () => { live = false; }; }, [picked, name, api, user?.id]);
  // Back from a store that hides its prices: ask for the one they just saw.
  const trip = useRef<Store | null>(null);
  useEffect(() => { const back = () => { if (document.visibilityState === 'visible' && trip.current) { setWrite(trip.current); trip.current = null; } }; document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); }, []);
  const card = prints.find((c) => c.i === id), set = card?.sn || '', key = (s: Store) => [s.id, name, s.kind === 'binder' ? set : ''].join('|');
  const ready = !!user && picked && (!id || !!card);
  useEffect(() => {
    if (!ready) return;
    for (const s of STORES) { const k = key(s); if (s.link_only || !on.includes(s.id) || seen.has(k) || (look[k] && !look[k].err)) continue; setLook((v) => ({ ...v, [k]: {} })); api.storeCards(s.id, name, set).then((l) => { seen.set(k, l); setLook((v) => ({ ...v, [k]: { l } })); }).catch((e) => setLook((v) => ({ ...v, [k]: { err: errText(e) } }))); }
  }, [ready, name, set, on.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const quote = useLoad(async () => (card ? { id: card.i + finish, ...(await api.quote(card, finish)) } : null), [api, card?.i, finish]), q = quote.data, face = card && q?.id === card.i + finish ? conditionValue(q.nm, q.pl, q.usd, q.rate, cond) : null;
  const after = useLoad(async () => (user && picked ? (await api.board()).filter((w) => !w.mine && normName(w.name) === normName(name)) : []), [api, user?.id, picked, name]);
  const nkey = (s: Store) => [s.id, id || normName(name), finish, cond].join('|');
  const rows = useMemo(() => STORES.filter((s) => on.includes(s.id)).map((s) => {
    const k = key(s), a: Look = s.link_only ? { l: [] } : seen.has(k) ? { l: seen.get(k) } : look[k] || {}, one = card && a.l ? samePrinting(a.l, { card_id: card.i, set: card.s, cn: card.cn, set_name: card.sn, finish }) : null, n = mine[nkey(s)];
    return { s, a, one, n, pays: s.pays ? (one?.buy ? offer(s, one.buy, cond) : null) : n?.v ?? null };
  }), [on, look, card, finish, cond, mine, name]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = rows.every((r) => r.a.l || r.a.err), offers = rows.filter((r) => r.pays != null).sort((a, b) => b.pays! - a.pays!), best = offers.length > 1 && offers[0].pays! > offers[1].pays! ? offers[0].s.id : null;
  const shown = done ? [...offers, ...rows.filter((r) => r.pays == null)] : rows;
  if (!user) return <NeedLogin>Looking up store prices needs an account, so the stores' sites don't get flooded.</NeedLogin>;
  const flip = async (s: Store) => { const l = on.includes(s.id) ? on.filter((x) => x !== s.id) : [...on, s.id]; setOn(l); try { await api.saveSettings({ stores: l }); me.stores = l; } catch (e) { toast(errText(e)); setOn(on); } };
  const fins = card ? (['normal', 'foil', 'etched'] as Finish[]).filter((f, i) => card.u[i] > 0 || f === finish) : [];

  const shelf = (r: (typeof rows)[number]) => {
    const l = r.one ? r.one.shelf : card ? [] : (r.a.l || []).flatMap((x) => x.shelf), low = [...l].sort((a, b) => a[1] - b[1])[0];
    if (!low) return card && !r.one ? "This printing isn't on their site." : 'None on their shelf right now.';
    return card ? `On their shelf: ${[...r.one!.shelf].sort((a, b) => CONDS.indexOf(a[0]) - CONDS.indexOf(b[0])).map(([c, p, k]) => `${c} ${money(p)}${k ? ` (${k})` : ''}`).join(', ')}` : `On their shelf from ${cad(low[1])}`;
  };
  const buys = (l: StoreCard[]) => l.filter((x) => x.buy).sort((a, b) => b.buy! - a.buy!);
  const row = (r: (typeof rows)[number]) => { const { s, a, one } = r, list = s.pays && !card && a.l ? buys(a.l) : []; return <section className="gg-block" key={s.id}>
    <div className="gg-row gg-between" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}><div><h2>{s.name}{best === s.id && <> <span className="gg-badge">{rows.every((x) => x.pays != null) ? 'Pays most' : 'Best so far'}</span></>}</h2><div className="gg-dim gg-small">{s.where}</div></div>
      <div style={{ textAlign: 'right' }}>{r.pays != null ? <><b className="gg-price gg-num" style={{ fontSize: 22 }}>{money(r.pays)}</b>{s.pays ? <div className="gg-dim gg-small gg-num">or {money(r.pays * s.pays.credit)} store credit</div> : <div className="gg-dim gg-small">noted {day(r.n!.at)}</div>}</> : list.length ? <b className="gg-price gg-num">{list.length > 1 && list[0].buy !== list[list.length - 1].buy ? `${money(list[list.length - 1].buy!)} to ${money(list[0].buy!)}` : money(list[0].buy!)}</b> : !a.l && !a.err ? <span className="gg-dim" role="status">Looking</span> : null}</div></div>
    <div className="gg-stack" style={{ marginTop: 8 }}>
      {a.err ? <p className="gg-bad">{a.err}</p> : a.l && <div>
        {s.pays ? card ? r.pays == null && <p>{one?.bulk ? 'They only buy this one at their bulk rate.' : one ? "They aren't buying this one right now." : "They don't list this printing."}</p> : !list.length && <p>They aren't buying this card right now.</p> : r.pays == null && <p>They only show buy prices to people logged in on their site, and that login can't carry over to here. Look it up there, then note the price when you come back.</p>}
        {r.pays != null && face && face.value > 0 && <p className="gg-dim gg-num">{Math.round((r.pays / face.value) * 100)}% of Face to Face value</p>}
        {!s.link_only && <p className="gg-dim gg-small gg-num" style={{ marginTop: 4 }}>{shelf(r)}</p>}</div>}
      {list.length > 0 && <details><summary>By printing, near mint</summary>{list.map((x, i) => <button key={i} className="gg-item pick" style={{ gridTemplateColumns: '1fr auto' }} onClick={() => { if (x.card_id && prints.some((c) => c.i === x.card_id)) { setId(x.card_id); setFinish(x.finish); } }}><span><b>{x.set_name}</b><br /><span className="gg-dim gg-small">{[x.note, FIN[x.finish]].filter(Boolean).join(', ') || 'Regular'}</span></span><b className="gg-num">{money(x.buy!)}</b></button>)}</details>}
      <div className="gg-row">{!s.pays && <button className="gg-btn sm" onClick={() => setWrite(s)}>{r.n ? 'Change the price I noted' : 'Note their price'}</button>}<a className="gg-btn sm" href={s.pays ? one?.url || `https://${s.host}/store/search/${encodeURIComponent(name)}` : s.buylist} target="_blank" rel="noopener noreferrer" onClick={() => { if (!s.pays) trip.current = s; }}>{s.pays ? 'See it there' : 'Open their buylist'}<ExternalLink size={15} aria-hidden="true" /></a>{!s.pays && one && <a className="gg-btn sm quiet" href={one.url} target="_blank" rel="noopener noreferrer">See the card</a>}</div>
    </div></section>; };

  return <div className="gg-wrap gg-narrow">
    <div style={{ padding: '30px 0 18px' }}><h1 className="gg-title">Sell to a store</h1><p className="gg-dim" style={{ marginTop: 6 }}>See what each local store pays before you make the drive.</p></div>
    <div className="gg-stack">
      <div className="gg-row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 16 }}>{picked && prints[0] && <span style={{ width: 92, flex: 'none' }}><Art id={id || prints[0].i} name={name} /></span>}<div className="gg-grow gg-stack">
        <Field label="Card"><input type="search" value={name} onChange={(e) => { setName(e.target.value); setPicked(false); setId(''); setFinish('normal'); }} placeholder="Smothering Tithe" autoComplete="off" autoCapitalize="off" spellCheck={false} /></Field>
        {!picked && names.length > 0 && name.trim().length > 1 && <div>{names.map((n) => <button key={n} type="button" className="gg-item pick" style={{ gridTemplateColumns: '1fr' }} onClick={() => { setName(n); setPicked(true); setNames([]); }}><b>{n}</b></button>)}</div>}
        {picked && <Field label="Printing"><select value={id} onChange={(e) => { const c = prints.find((x) => x.i === e.target.value); setId(e.target.value); if (c && !c.u[['normal', 'foil', 'etched'].indexOf(finish)]) setFinish(c.u[0] ? 'normal' : c.u[1] ? 'foil' : c.u[2] ? 'etched' : 'normal'); }}><option value="">Every printing</option>{prints.map((p) => <option key={p.i} value={p.i}>{p.sn}, {p.cn}</option>)}</select></Field>}</div></div>
      {card && <div className="gg-row" style={{ gap: 18 }}>{fins.length > 1 && <div className="gg-chips" role="group" aria-label="Finish">{fins.map((f) => <button key={f} className="gg-chip" aria-pressed={finish === f} onClick={() => setFinish(f)}>{FIN[f] || 'Non-foil'}</button>)}</div>}<div className="gg-chips" role="group" aria-label="Condition">{CONDS.map((c) => <button key={c} className="gg-chip" title={COND[c]} aria-pressed={cond === c} onClick={() => setCond(c)}>{c}</button>)}</div></div>}
      <div><h3 style={{ marginBottom: 9 }}>My stores</h3><div className="gg-chips">{STORES.map((s) => <button key={s.id} className="gg-chip" aria-pressed={on.includes(s.id)} onClick={() => flip(s)}>{s.name}</button>)}</div></div>
      {ready && <p className="gg-num" aria-live="polite">{!card ? 'Pick your printing for exact offers.' : face ? face.value > 0 ? `Face to Face value for ${COND[cond].toLowerCase()}: ${face.est ? '~' : ''}${cad(face.value)}.` : 'No Face to Face price for this one.' : quote.error ? '' : 'Checking the Face to Face value.'}</p>}
      {!!after.data?.length && <div className="gg-note gg-row gg-between"><span><b>{after.data.length === 1 ? `${after.data[0].who} is after this card` : `${plural(new Set(after.data.map((w) => w.who)).size, 'person', 'people')} here are after this card`}</b>{after.data.some((w) => w.max_price) && ` for up to ${cad(Math.max(...after.data.map((w) => w.max_price || 0)))}`}.</span><button className="gg-btn sm" onClick={() => go('/iso')}>See the ISO board</button></div>}
    </div>
    {ready && (on.length ? shown.map(row) : <p className="gg-dim" style={{ marginTop: 24 }}>Switch on a store to see what it pays.</p>)}
    {ready && on.length > 0 && <p className="gg-dim gg-small" style={{ padding: '18px 0' }}>These come from each store's public site and can be up to an hour old. The store has the last word on condition and price.</p>}
    {write && <PriceSheet title={`${write.name} pays`} sub={`${name}${card ? `, ${card.s.toUpperCase()} ${card.cn}` : ''}${FIN[finish] && `, ${FIN[finish]}`}, ${cond}`} now={mine[nkey(write)]?.v} reset={mine[nkey(write)] ? 'Remove my note' : undefined} note="Only you see this, and only in this browser." close={() => setWrite(null)} save={(v) => { const m = { ...mine }, k = nkey(write); if (v == null) delete m[k]; else m[k] = { v, at: new Date().toISOString() }; setMine(m); notes.set(m); setWrite(null); }} />}
  </div>;
}
