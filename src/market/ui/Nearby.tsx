// What local stores have in stock for the cards no stall could supply.
import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { normName } from '../lib/files';
import { STORES, type Stock, type StockWant, type Store } from '../lib/stores';
import { cad, CondTag, FIN, errText, front, money, plural, useMarket } from './bits';

/** Whole decks are a lot to ask of a small shop's site, so there's a limit and the cards go in small batches. */
const MOST = 100, BATCH = 6;
const seen = new Map<string, Stock | null>();
const key = (s: Store, w: StockWant) => [s.id, normName(w.name), w.finish, w.min, w.set, w.cn].join('|');
const and = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);
export type StockNeed = StockWant & { q: number };
export type Nearby = ReturnType<typeof useNearby>;

export function useNearby(needs: StockNeed[], on: boolean) {
  const { api, me } = useMarket(), [, tick] = useState(0), [err, setErr] = useState<Record<string, string>>({}), [again, setAgain] = useState(0);
  const picked = STORES.filter((s) => (me.stores || STORES.map((x) => x.id)).includes(s.id)), stores = picked.filter((s) => !s.link_only), list = needs.slice(0, MOST);
  const dep = on ? stores.flatMap((s) => list.map((w) => key(s, w))).join('\n') : '';
  useEffect(() => {
    if (!dep) return;
    let live = true; setErr({});
    const scan = async (s: Store) => {
      try {
        for (;;) {
          const todo = list.filter((w) => !seen.has(key(s, w))).slice(0, BATCH); if (!live || !todo.length) return;
          const got = await api.storeStock(s.id, todo.map(({ q, ...w }) => w)); if (!got.length) throw new Error(`${s.name} didn't answer.`);
          got.forEach((h, i) => seen.set(key(s, todo[i]), h)); if (live) tick((n) => n + 1);
        }
      } catch (e) { if (live) setErr((v) => ({ ...v, [s.id]: errText(e) })); }
    };
    const t = setTimeout(() => stores.forEach(scan), 500); // options can change quickly
    return () => { live = false; clearTimeout(t); };
  }, [dep, again]); // eslint-disable-line react-hooks/exhaustive-deps
  const hits = (w: StockWant) => stores.flatMap((s) => { const h = seen.get(key(s, w)); return h ? [{ s, h }] : []; }).sort((a, b) => a.h.price - b.h.price);
  const checked = list.filter((w) => stores.every((s) => seen.has(key(s, w)) || err[s.id])).length;
  return { picked, stores, list, hits, checked, done: on && checked === list.length, err, over: needs.length - list.length, retry: () => setAgain((n) => n + 1) };
}

export function LocalStores({ n, signed }: { n: Nearby; signed: boolean }) {
  const { go, signIn } = useMarket(), links = n.picked.filter((s) => s.link_only);
  if (!n.stores.length) return null;
  const names = and(n.stores.map((s) => s.name)), rows = n.list.map((w) => ({ w, l: n.hits(w) })).filter((r) => r.l.length);
  if (!signed) return <section className="gg-block gg-stack"><h2>At local stores</h2><p>Sign in to check whether {names} {n.stores.length > 1 ? 'have' : 'has'} these in stock.</p><div><button className="gg-btn" onClick={signIn}>Sign in</button></div></section>;
  const failed = n.stores.filter((s) => n.err[s.id]);
  return <section className="gg-block"><h2>At local stores</h2>
    <div role="status" style={{ margin: '4px 0 10px' }}>{!n.done ? <p className="gg-num">Checking {names}: {n.checked} of {plural(n.list.length, 'card')}<progress max={n.list.length} value={n.checked} aria-label="Cards checked" style={{ marginTop: 8 }} /></p>
      : rows.length ? <p className="gg-num"><b>{rows.length} of {plural(n.list.length, 'card')} in stock</b>, {cad(rows.reduce((t, r) => t + r.l[0].h.price * r.w.q, 0))} at the lowest prices.</p>
        : failed.length < n.stores.length && <p>None of these are in stock at {and(n.stores.filter((s) => !n.err[s.id]).map((s) => s.name))} right now.</p>}</div>
    {rows.map(({ w, l }) => <div className="gg-item gg-shops" key={[w.name, w.set, w.cn].join('|')}><b>{w.q > 1 && `${w.q} × `}{front(w.name)}</b>
      {l.map(({ s, h }) => <a key={s.id} href={h.url} target="_blank" rel="noopener noreferrer"><span><u>{s.name}</u><ExternalLink size={14} aria-hidden="true" /><br /><span className="gg-dim gg-small">{[h.set_name, h.note, FIN[h.finish]].filter(Boolean).join(', ')} <CondTag c={h.cond} />{!!h.left && h.left < w.q && ` only ${h.left} left`}</span></span><b className="gg-num">{money(h.price)}</b></a>)}</div>)}
    {failed.length > 0 && <div className="gg-note gg-row gg-between" style={{ marginTop: 14 }}><span>{failed.map((s) => n.err[s.id]).join(' ')}</span><button className="gg-btn sm" onClick={n.retry}>Try again</button></div>}
    <p className="gg-dim gg-small" style={{ marginTop: 14 }}>{n.over > 0 && `Only the first ${MOST} cards are checked. `}Stock can be up to an hour old, and there's no dibs at a store. {links.map((s) => <span key={s.id}>{s.name} can't be checked from here, but you can <a className="gg-link" href={`https://${s.host}/`} target="_blank" rel="noopener noreferrer">look on their site</a>. </span>)}<button className="gg-link" onClick={() => go('/sell')}>Change my stores</button></p>
  </section>;
}
