import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ImageIcon, MapPin, MessageSquare, Plus } from 'lucide-react';
import { cad, front, glow, PriceButton, Art, Banner, COND, CondTag, Empty, Field, Loading, Mana, Rules, Sheet, Stepper, day, errText, money, plural, printing, useBusy, useLoad, useMarket } from '../ui/bits';
import type { About } from '../api/types';
import { Crest } from '../ui/Crest';
import { BannerEditor } from '../ui/BannerEditor';
import { CardBrowser, toEntries, type StallEntry } from '../ui/CardBrowser';

export const priceText = (e: StallEntry) => (e.r.est && e.r.override == null ? (e.cad ? '~' : '') : '') + (e.cad || e.r.override != null ? money(e.cad) : 'Ask');
export const Price = ({ e }: { e: StallEntry }) => (priceText(e) === 'Ask' ? <span className="gg-dim gg-num">Ask for price</span> : <span className="gg-price gg-num">{priceText(e)}</span>);
export const whoText = (e: StallEntry) => (e.who.length ? `Dibs by ${e.who.slice(0, 2).join(' and ')}${e.who.length > 2 ? ` and ${e.who.length - 2} more` : ''}` : '');
export const f2fUrl = (e: StallEntry) => 'https://facetofacegames.com/' + (e.r.handle ? 'products/' + e.r.handle : 'search?q=' + encodeURIComponent(e.c.n.split(' // ')[0]));

export const aboutItem = (r: { id?: string | null; card_id: string; name: string; set: string; cn: string; finish: About['finish'] }, slug?: string | null): About => ({ card_id: r.card_id, name: r.name, set: r.set, cn: r.cn, finish: r.finish, slug: slug || undefined, item: (slug && r.id) || undefined });
const state = (e: StallEntry) => (e.r.qty > 1 ? `${e.free} of ${e.r.qty} left` : e.free ? '' : e.taken ? '' : 'In a deck');
type SlotProps = { e: StallEntry; open: () => void; /** For the owner: tap the price to change it. */ onPrice?: () => void; children?: React.ReactNode };
const Cost = ({ e, onPrice }: { e: StallEntry; onPrice?: () => void }) => (onPrice ? <PriceButton label={`Change the price of ${e.c.n}`} onClick={onPrice}>{priceText(e) === 'Ask' ? <span className="gg-dim">Set a price</span> : <Price e={e} />}</PriceButton> : <Price e={e} />);
export function Slot({ e, open, onPrice, children }: SlotProps) {
  const gone = e.taken > 0 && !e.free;
  return <article data-r={glow(e.r)} className={'gg-slot' + (gone ? ' gone' : '')}>
    <button className="gg-art" onClick={open} aria-label={`${e.c.n}, details`}><Art id={e.r.card_id} card={e.c.t ? e.c : undefined} name={e.c.n} /></button>
    {gone && <span className="gg-dibs">{whoText(e)}</span>}
    <div className="nm">{front(e.c.n)}</div>
    <div className="mt"><span>{printing(e.r)}</span><CondTag c={e.r.cond} proxy={e.r.proxy} />{e.used > 0 && <span className="gg-tag deck">In deck</span>}</div>
    <div className="ft"><div className="gg-num"><Cost e={e} onPrice={onPrice} />{state(e) && <div className="gg-dim gg-small">{state(e)}</div>}</div>{children}</div>
  </article>;
}
export function ListRow({ e, open, onPrice, children }: SlotProps) {
  const gone = e.taken > 0 && !e.free;
  return <div data-r={glow(e.r)} className={'gg-lrow' + (gone ? ' gone' : '')}><Art id={e.r.card_id} name={e.c.n} tiny />
    <div style={{ minWidth: 0 }}><button className="gg-link" onClick={open}>{front(e.c.n)}</button><div className="gg-dim gg-small gg-row" style={{ gap: 7 }}><span>{printing(e.r)}</span><CondTag c={e.r.cond} proxy={e.r.proxy} />{e.used > 0 && <span className="gg-tag deck">In deck</span>}{gone ? <b>{whoText(e)}</b> : e.r.qty > 1 && <span>{state(e)}</span>}</div></div>
    <span className="ty gg-dim gg-small">{e.c.t} <Mana s={e.c.m} /></span><Cost e={e} onPrice={onPrice} /><span>{children}</span></div>;
}

export function CardFacts({ e, own, children }: { e: StallEntry; own?: boolean; children?: React.ReactNode }) {
  const { c, r } = e, two = !!c.b;
  const facts: [string, string | false | undefined][] = [['Set', `${c.sn} (${printing(r)})`], ['Condition', COND[r.cond]], ['Language', r.lang.toUpperCase()], ['Rarity', c.r && c.r[0].toUpperCase() + c.r.slice(1)], ['Artist', c.a], ['Copies', r.qty > 1 ? `${r.qty}, ${e.free} available` : e.free ? '1, available' : '1'], ['Dibs', whoText(e).replace('Dibs by ', '')], ['Extras', [r.signed && 'Signed', r.altered && 'Altered', r.misprint && 'Misprint', r.proxy && 'Proxy', c.g && 'Game changer', c.rl && 'Reserved list'].filter(Boolean).join(', ')], ['Added', own && r.added && day(r.added)]];
  return <div className="gg-detail" data-r={glow(r)}>
    <div className={'pics' + (two ? ' two' : '')}><Art id={r.card_id} card={c} />{two && <Art id={r.card_id} card={c} back />}</div>
    <div className="gg-stack">
      <div><span style={{ fontSize: 28 }}><Price e={e} /></span><div className="gg-dim gg-small">{r.override != null ? 'Price set by the seller. ' : ''}{r.proxy ? 'This is a proxy, not a real copy, so there is no Face to Face price. ' : r.value > 0 ? r.est ? `Worth about ${cad(r.value)}, estimated from US prices until Face to Face has one. ` : `Face to Face value for ${COND[r.cond].toLowerCase()}: ${cad(r.value)}. ` : 'No market price found. '}{!r.proxy && <a href={f2fUrl(e)} target="_blank" rel="noopener noreferrer">See it at Face to Face</a>}</div></div>
      {c.t && <div className="gg-row" style={{ gap: 8 }}><b>{c.t}</b><Mana s={c.m} />{c.p && <b className="gg-num">{c.p}/{c.tf}</b>}</div>}
      {c.x && <p style={{ whiteSpace: 'pre-line' }}><Rules s={c.x} /></p>}
      <dl className="gg-facts">{facts.filter((x) => x[1]).map(([a, b]) => [<dt key={a}>{a}</dt>, <dd key={a + 'd'}>{b}</dd>])}</dl>
      {children}
    </div>
  </div>;
}

const saved = { get(k: string): [string, number][] { try { return JSON.parse(sessionStorage.getItem(k) || '[]'); } catch { return []; } }, set(k: string, v: unknown) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };

export function Stall({ slug, card }: { slug: string; card?: string }) {
  const { api, user, go, signIn, toast, dm } = useMarket(), [art, setArt] = useState(false), key = 'gg-basket-' + slug;
  const l = useLoad(async () => { const d = await api.stall(slug); return d && { d, cards: await api.cards(d.items.map((i) => i.card_id)) }; }, [api, slug, user?.id]);
  const entries = useMemo(() => (l.data ? toEntries(l.data.d, l.data.cards) : []), [l.data]);
  const [basket, setBasket] = useState(() => new Map(saved.get(key))), [open, setOpen] = useState<string | null>(card || null), [review, setReview] = useState(false), [note, setNote] = useState(''), [short, setShort] = useState<{ name: string; want: number; got: number }[] | null>(null);
  const { busy, run } = useBusy();
  const by = useMemo(() => new Map(entries.map((e) => [e.r.id, e])), [entries]);
  const picks = [...basket].map(([id, q]) => ({ e: by.get(id)!, q: Math.min(q, by.get(id)?.free || 0) })).filter((x) => x.e && x.q > 0);
  const n = picks.reduce((t, x) => t + x.q, 0), sum = (picks.some((x) => x.e.r.est && x.e.r.override == null) ? '~' : '') + money(picks.reduce((t, x) => t + x.q * x.e.cad, 0));
  useEffect(() => saved.set(key, [...basket]), [basket, key]);
  const shut = () => { setOpen(null); if (card) go('/s/' + slug); };
  useEffect(() => { if (card) setOpen(card); }, [card]);
  useEffect(() => { if (card && l.data && !by.has(card)) { toast('That card is no longer on display.'); go('/s/' + slug); } }, [card, l.data]);
  const put = (id: string, q: number) => setBasket((b) => { const m = new Map(b); if (q > 0) m.set(id, q); else m.delete(id); return m; });
  useEffect(() => { document.querySelector('.gg-market')?.classList.toggle('has-tray', n > 0); return () => document.querySelector('.gg-market')?.classList.remove('has-tray'); }, [n]);
  if (l.data === null) return <Empty title="No stall here" action={<button className="gg-btn main" onClick={() => go('/')}>See open stalls</button>}>It may be closed, or the address may have changed.</Empty>;
  if (!l.data) return <Loading error={l.error} retry={l.reload} />;
  const { stall } = l.data.d, cur = open ? by.get(open) : undefined, q = cur ? basket.get(cur.r.id) || 0 : 0;
  const call = async () => {
    if (!user) return signIn();
    await run(async () => {
      const r = await api.dibs(picks.map((x) => ({ id: x.e.r.id, qty: x.q })), note);
      setBasket(new Map()); setReview(false); if (r.short.length) setShort(r.short); if (r.placed) toast(`Dibs on ${plural(r.placed, 'card')}`);
      await l.reload();
    });
  };
  const top = [...entries].filter((e) => e.free && e.c.t).sort((a, b) => b.r.value - a.r.value)[0] || entries[0];
  const show = (e: StallEntry) => () => setOpen(e.r.id);
  const pick = (e: StallEntry) => { const k = Math.min(basket.get(e.r.id) || 0, e.free); return !stall.mine && e.free > 0 && <button className={'gg-pick gg-num' + (k ? ' on' : '')} aria-label={k ? `${k} of ${e.c.n} in basket. Add or clear` : `Add ${e.c.n} to basket`} onClick={() => put(e.r.id, k >= e.free ? 0 : k + 1)}>{k || <Plus size={19} />}</button>; };
  return <><header className="gg-hero"><Banner id={top?.r.card_id} art={stall.banner} />{stall.mine && <button className="gg-btn sm gg-banner-edit" onClick={() => setArt(true)}><ImageIcon size={17} />Edit banner</button>}<div className="gg-wrap"><div className="hd"><Crest crest={stall.crest} size={74} /><div className="gg-grow" style={{ minWidth: 220 }}><h1 className="gg-title">{stall.name}</h1><div className="gg-facts-row" style={{ marginTop: 6 }}><span>Kept by <b>{stall.owner}</b></span><span className="gg-num"><b>{plural(entries.reduce((t, e) => t + e.r.qty, 0), 'card')}</b></span><span className="gg-num"><b>{stall.pct}%</b> of Face to Face, CAD</span>{stall.area && <span className="gg-place"><MapPin size={15} aria-hidden="true" />Pickup in <b>{stall.area}</b></span>}</div></div>
</div>
      <div className="gg-row" style={{ marginBottom: 14 }}>{stall.mine ? <button className="gg-btn" onClick={() => go('/mine/cards')}>Manage my cards</button> : <button className="gg-btn" onClick={() => (user ? go('/trades/new/' + slug) : signIn())}><ArrowLeftRight size={18} />Propose a trade</button>}{!stall.mine && <button className="gg-btn" onClick={() => dm(stall.owner_id)}><MessageSquare size={18} />Message {stall.owner}</button>}</div>
      {stall.blurb && <p>{stall.blurb}</p>}{(stall.banner || top?.c.a) && <p className="gg-credit" style={{ marginTop: 4 }}>Banner: {front(stall.banner?.name || top!.c.n)}, art by {stall.banner?.artist || top!.c.a}</p>}</div></header>
  <div className="gg-wrap">
    {!entries.length ? <Empty title="Nothing listed yet">Check back soon.</Empty> :
      <CardBrowser side entries={entries} total={stall.mine} tile={(e) => <Slot key={e.r.id} e={e} open={show(e)}>{pick(e)}</Slot>} row={(e) => <ListRow key={e.r.id} e={e} open={show(e)}>{pick(e)}</ListRow>} />}
    {n > 0 && !review && <div className="gg-tray"><div className="gg-wrap"><div><b>{plural(n, 'card')} in your basket</b><div className="gg-num">{sum} CAD</div></div><button className="gg-btn main" onClick={() => setReview(true)}>Review dibs</button></div></div>}
    {cur && <Sheet wide title={cur.c.n} onClose={shut} foot={stall.mine ? undefined : cur.free ? q ? <><Stepper n={q} max={cur.free} set={(x) => put(cur.r.id, x)} label={cur.c.n} /><button className="gg-btn main" onClick={shut}>Done</button></> : <button className="gg-btn main" onClick={() => put(cur.r.id, 1)}>Add to basket</button> : <button className="gg-btn main" disabled>{cur.taken ? whoText(cur) : 'In a deck'}</button>}><CardFacts e={cur} own={stall.mine}>{!stall.mine && <button className="gg-btn" onClick={() => dm(stall.owner_id, aboutItem(cur.r, slug))}><MessageSquare size={18} />Ask about this card</button>}</CardFacts></Sheet>}
    {art && <BannerEditor stall={stall} entries={entries} close={() => setArt(false)} saved={l.reload} />}
    {review && n > 0 && <Sheet title="Your basket" onClose={() => setReview(false)} foot={<button className="gg-btn main" disabled={busy} onClick={call}>{user ? `Call dibs, ${sum} CAD` : 'Sign in to call dibs'}</button>}>
      <div>{picks.map(({ e, q }) => <div className="gg-item" key={e.r.id}><Art id={e.r.card_id} card={e.c} tiny /><div><b>{front(e.c.n)}</b><div className="gg-dim gg-small">{printing(e.r)} <CondTag c={e.r.cond} proxy={e.r.proxy} /></div><Price e={e} /></div><Stepper n={q} max={e.free} set={(x) => put(e.r.id, x)} label={e.c.n} /></div>)}</div>
      <Field label={`Note for ${stall.owner} (optional)`}><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Can grab these Thursday" /></Field>
      <p className="gg-dim">Nothing is charged here. {stall.owner} puts the cards aside for 14 days and you settle up in person{stall.area && ` (${stall.area})`}. Your name shows on the cards you claim.</p>
    </Sheet>}
    {short && <Sheet title="Someone beat you to it" onClose={() => setShort(null)} foot={<button className="gg-btn main" onClick={() => setShort(null)}>OK</button>}>{short.map((s) => <p key={s.name}><b>{s.name}</b>: you got {s.got} of {s.want}.</p>)}</Sheet>}
  </div></>;
}
export { errText };
