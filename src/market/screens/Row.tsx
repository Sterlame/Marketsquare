import { Art, Banner, Empty, Loading, plural, useLoad, useMarket } from '../ui/bits';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, Search } from 'lucide-react';
import type { Card } from '../lib/card';
import type { Found, StallCard } from '../api/types';
import { Crest } from '../ui/Crest';
import { Icon } from '../ui/Icons';
import { CondTag, front, glow, money, printing } from '../ui/bits';
import { WantSheet } from './Iso';

const last = { get: () => { try { return sessionStorage.getItem('gg-find') || ''; } catch { return ''; } }, set: (q: string) => { try { sessionStorage.setItem('gg-find', q); } catch { /* private mode */ } } };

/** Every open stall's copies of a card. */
function Results({ q, done }: { q: string; done: () => void }) {
  const { api, go, user, signIn } = useMarket(), [r, setR] = useState<{ q: string; l?: Found[]; err?: boolean } | null>(null), [iso, setIso] = useState(false), n = useRef(0);
  useEffect(() => { const k = ++n.current, t = setTimeout(() => api.search(q).then((l) => k === n.current && setR({ q, l })).catch(() => k === n.current && setR({ q, err: true })), 220); return () => clearTimeout(t); }, [q, api]);
  const post = <button className="gg-btn main" onClick={() => (user ? setIso(true) : signIn())}>Post an ISO</button>;
  if (r?.err) return <Empty title="The search didn't go through">Check your connection and try again.</Empty>;
  if (!r?.l) return <div className="gg-empty gg-dim" role="status">Searching</div>;
  const free = (f: Found) => f.qty - (f.in_deck || 0) - (f.held || 0) > 0, stalls = new Set(r.l.filter(free).map((f) => f.slug)).size;
  return <>
    <div className="gg-meta"><span className="gg-dim" aria-live="polite">{r.l.length ? stalls ? `Available at ${plural(stalls, 'stall')}` : 'All claimed or in decks right now' : ''}</span>{r.l.length > 0 && <button className="gg-btn sm" onClick={() => (user ? setIso(true) : signIn())}>Post an ISO</button>}</div>
    {!r.l.length ? <Empty icon="spyglass" title={`Nobody has “${r.q}” right now`} action={post}>Post an ISO and you'll get an alert when one turns up.</Empty> :
      <div className="gg-grid">{r.l.map((f) => { const ok = free(f), why = f.dibs_by && !ok ? `Dibs by ${f.dibs_by}` : ''; return <button key={f.id} data-r={glow(f)} className={'gg-slot find' + (why ? ' gone' : '')} onClick={() => go(`/s/${f.slug}/${f.id}`)}><Art id={f.card_id} name={f.name} />{why && <span className="gg-dibs">{why}</span>}
        <span className="nm">{front(f.name)}</span><span className="mt"><span>{printing(f)}</span><CondTag c={f.cond} proxy={f.proxy} />{!!f.in_deck && <span className="gg-tag deck">In deck</span>}</span>
        <span className="ft">{f.price || f.override != null ? <span className="gg-price gg-num">{f.est && f.override == null && '~'}{money(f.price)}</span> : <span className="gg-dim">Ask</span>}</span><span className="by"><Crest crest={f.crest} size={20} /><span>{f.mine ? 'Your stall' : f.stall}{f.area && !f.mine && `, ${f.area}`}</span></span></button>; })}</div>}
    {iso && <WantSheet start={{ name: r.l[0] && r.l.every((f) => f.name === r.l![0].name) ? r.l[0].name : q }} close={() => setIso(false)} saved={() => { done(); go('/iso'); }} />}
  </>;
}

/** How far along each stall's cards you were, so coming back from a card doesn't start you over. */
const spots = new Map<string, number>();
/** A stall's best cards in a line: swipe on a phone, arrows with a mouse. */
function Strip({ s, cards }: { s: StallCard; cards: Map<string, Card> }) {
  const { go } = useMarket(), box = useRef<HTMLDivElement>(null), [at, setAt] = useState({ l: false, r: false });
  const look = () => { const b = box.current; if (b) { spots.set(s.slug, b.scrollLeft); setAt({ l: b.scrollLeft > 4, r: b.scrollLeft < b.scrollWidth - b.clientWidth - 4 }); } };
  useEffect(() => { const b = box.current; if (!b) return; b.scrollLeft = spots.get(s.slug) || 0; look(); const o = new ResizeObserver(look); o.observe(b); return () => o.disconnect(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (d: number) => box.current?.scrollBy({ left: d * box.current.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  if (!s.top.length) return null;
  return <div className="gg-strip"><div className="in" ref={box} onScroll={look} role="group" aria-label={`Cards at ${s.name}`}>
      {s.top.map((id, i) => <button key={id} aria-label={front(cards.get(id)?.n || 'Card')} onClick={() => go('/s/' + s.slug + (s.items?.[i] ? '/' + s.items[i] : ''))}><Art id={id} card={cards.get(id)} /></button>)}
      {s.cards > s.top.length && <button className="all" onClick={() => go('/s/' + s.slug)}>See all {plural(s.cards, 'card')}</button>}</div>
    {at.l && <button className="go" aria-label="Back" onClick={() => move(-1)}><ChevronLeft /></button>}{at.r && <button className="go r" aria-label="More cards" onClick={() => move(1)}><ChevronRight /></button>}</div>;
}

export function Row() {
  const { api, go, me, user, signIn } = useMarket(), [q, setQ] = useState(last.get), find = q.trim().length > 1;
  useEffect(() => last.set(q), [q]);
  const l = useLoad(async () => { const row = await api.row(); return { row, cards: await api.cards(row.flatMap((s) => s.top)).catch(() => new Map<string, Card>()) }; }, [api, user?.id]);
  const mine = <button className="gg-btn main" onClick={() => (user ? go('/mine') : signIn())}>{me.slug ? 'Run my stall' : 'Open a stall'}</button>;
  return <div className="gg-wrap">
    <div className="gg-row gg-between" style={{ padding: '30px 0 20px', gap: 18 }}><div><h1 className="gg-title">The market</h1><p className="gg-dim" style={{ marginTop: 6 }}>Browse players' collections, call dibs, and settle up in person.</p></div>{l.data?.row.length ? mine : null}</div>
    <div className="gg-search big"><Search size={21} aria-hidden="true" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search every stall for a card" aria-label="Search every stall for a card" autoComplete="off" autoCapitalize="off" spellCheck={false} /></div>
    {!find && <div className="gg-row" style={{ margin: '-10px 0 24px' }}><button className="gg-btn" onClick={() => go('/shop')}><Icon name="chest" size={20} />Shop a decklist</button><button className="gg-btn" onClick={() => go('/sell')}><Icon name="scales" size={20} />Sell to a store</button></div>}
    {find ? <Results q={q.trim()} done={() => setQ('')} /> : !l.data ? <Loading error={l.error} retry={l.reload} /> : !l.data.row.length ? <Empty icon="stall" title="No stalls yet" action={mine}>Bring your ManaBox export and be the first one open.</Empty> :
      <div className="gg-stalls">{l.data.row.map((s) => { const c = l.data!.cards.get(s.top[0]); return <article key={s.slug} className="gg-stall"><button className="gg-stall-in" onClick={() => go('/s/' + s.slug)}>
        <Banner id={s.top[0]} art={s.banner} />
        <div className="bd"><Crest crest={s.crest} /><div><h2>{s.name}</h2><div className="gg-dim gg-small gg-num">{plural(s.cards, 'card')}, {s.pct === 100 ? 'Face to Face price' : `${s.pct}% of Face to Face`}</div>{s.area && <div className="gg-dim gg-small gg-place"><MapPin size={14} aria-hidden="true" />{s.area}</div>}</div><div className="bl">{s.blurb && <p>{s.blurb}</p>}<div className="gg-credit" style={{ marginTop: 6 }}>Kept by {s.owner}.{(s.banner?.artist || (!s.banner && c?.a)) && ` Banner art by ${s.banner?.artist || c!.a}.`}</div></div></div>
      </button><Strip s={s} cards={l.data!.cards} /></article>; })}</div>}
  </div>;
}
