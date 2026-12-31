// Search, filter and sort any list of cards. Used by shoppers, the owner's stock list and the trade picker.
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LayoutGrid, List, Search, SlidersHorizontal } from 'lucide-react';
import type { Card } from '../lib/card';
import { compile, QueryError, sorter, type Entry } from '../lib/search';
import type { Item, StallData } from '../api/types';
import { COND, CONDS, Field, Sheet, Sym, cad, plural } from './bits';

export interface StallEntry extends Entry { r: Item; who: string[] }
const stub = (r: Item): Card => ({ i: r.card_id, n: r.name, m: '', v: 0, t: '', x: '', c: '', d: '', kw: [], p: '', tf: '', ly: '', r: r.rarity, s: r.set, sn: r.set_name || r.set, st: '', cn: r.cn, y: '', a: '', lg: [], bn: [], u: [0, 0, 0], bd: '', fr: '', fx: [], pr: '', er: 0, lay: '' });
export function toEntries(d: StallData, cards: Map<string, Card>): StallEntry[] {
  const who = new Map<string, string[]>();
  for (const k of d.dibs) { const l = who.get(k.item) || []; if (!l.includes(k.who)) l.push(k.who); who.set(k.item, l); }
  return d.items.map((r) => ({ r, c: cards.get(r.card_id) || stub(r), cad: r.price, used: r.in_deck || 0, taken: r.held || 0, free: Math.max(0, r.qty - (r.in_deck || 0) - (r.held || 0)), who: who.get(r.id) || [] }));
}

const blank = { cm: 'c>=', col: [] as string[], type: [] as string[], rar: [] as string[], cond: [] as string[], only: [] as string[], set: '', fmt: '', fin: '', lang: '', kw: '', artist: '', text: '', mv0: '', mv1: '', cad0: '', cad1: '', pow0: '', pow1: '', tou0: '', tou1: '' };
type F = typeof blank;
/** Every filter becomes a piece of search text, so the menu and the search box can never disagree. */
function toQuery(f: F) {
  const o: string[] = [], any = (l: string[], g: (x: string) => string) => { if (l.length) o.push(`(${l.map(g).join(' or ')})`); }, q = (s: string) => `"${s.replace(/"/g, '')}"`;
  const w = f.col.filter((c) => c !== 'C').join('').toLowerCase();
  if (f.col.length) o.push(`(${[w && f.cm + w, f.col.includes('C') && (f.cm === 'id<=' ? 'id:c' : 'c:c')].filter(Boolean).join(' or ')})`);
  any(f.type, (x) => 't:' + x); any(f.rar, (x) => 'r:' + x); any(f.cond, (x) => 'cond:' + x);
  f.only.forEach((x) => o.push('is:' + x));
  if (f.set) o.push('set=' + f.set);
  if (f.fmt) o.push('f:' + f.fmt);
  if (f.fin) o.push('finish:' + f.fin);
  if (f.lang) o.push('lang:' + f.lang);
  if (f.kw) o.push('kw:' + q(f.kw));
  if (f.artist) o.push('a:' + q(f.artist));
  if (f.text) o.push('o:' + q(f.text));
  for (const k of ['mv', 'cad', 'pow', 'tou'] as const) { if (f[`${k}0`] !== '') o.push(`${k}>=${f[`${k}0`]}`); if (f[`${k}1`] !== '') o.push(`${k}<=${f[`${k}1`]}`); }
  return o.join(' ');
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const SORTS = [['name', 'Name'], ['price', 'Price'], ['price-', 'Price, low first'], ['added', 'Newest added'], ['mv', 'Mana value'], ['color', 'Colour'], ['rarity', 'Rarity'], ['set', 'Set release'], ['edhrec', 'EDHREC rank'], ['qty', 'Copies']];

function FilterSet({ f, set, entries }: { f: F; set: (f: F) => void; entries: StallEntry[] }) {
  const opts = useMemo(() => {
    const u = (g: (e: StallEntry) => string[]) => [...new Set(entries.flatMap(g))].filter(Boolean).sort((a, b) => a.localeCompare(b));
    return { sets: [...new Map(entries.map((e) => [e.c.s, e.c.sn])).entries()].sort((a, b) => a[1].localeCompare(b[1])), fmt: u((e) => e.c.lg), kw: u((e) => e.c.kw), lang: u((e) => [e.r.lang]) };
  }, [entries]);
  type L = 'col' | 'type' | 'rar' | 'cond' | 'only';
  const flip = (k: L, v: string) => set({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const chips = (k: L, l: [string, ReactNode][]) => <div className="gg-chips">{l.map(([v, t]) => <button key={v} type="button" className="gg-chip" aria-pressed={f[k].includes(v)} onClick={() => flip(k, v)}>{t}</button>)}</div>;
  const sel = (k: 'set' | 'fmt' | 'fin' | 'lang' | 'kw', label: string, l: [string, string][]) => <Field label={label}><select value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })}><option value="">Any</option>{l.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>;
  const range = (k: 'mv' | 'cad' | 'pow' | 'tou', label: string) => <section><h3>{label}</h3><div className="gg-pair">{(['0', '1'] as const).map((n) => <input key={n} type="number" min="0" step="any" inputMode="decimal" aria-label={`${label} ${n === '0' ? 'from' : 'to'}`} placeholder={n === '0' ? 'From' : 'To'} value={f[`${k}${n}`]} onChange={(e) => set({ ...f, [`${k}${n}`]: e.target.value })} />)}</div></section>;
  const txt = (k: 'text' | 'artist', label: string) => <Field label={label}><input value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} /></Field>;
  return <div className="gg-fset">
    <section>{chips('only', [['free', 'Available'], ['commander', 'Commander'], ['gamechanger', 'Game changer'], ['reserved', 'Reserved list']])}</section>
    <section><h3>Colour</h3><div className="gg-pips" style={{ marginBottom: 10 }}>{(['W', 'U', 'B', 'R', 'G', 'C'] as const).map((c) => <button key={c} type="button" aria-pressed={f.col.includes(c)} aria-label={{ W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colourless' }[c]} onClick={() => flip('col', c)}><Sym s={c} /></button>)}</div>
      <select aria-label="How colours match" value={f.cm} onChange={(e) => set({ ...f, cm: e.target.value })}><option value="c>=">Includes these</option><option value="c=">Exactly these</option><option value="c<=">At most these</option><option value="id<=">Commander identity</option></select></section>
    <section><h3>Type</h3>{chips('type', ['creature', 'instant', 'sorcery', 'artifact', 'enchantment', 'planeswalker', 'land', 'battle', 'legendary'].map((t) => [t, cap(t)]))}</section>
    <section><h3>Rarity</h3>{chips('rar', ['common', 'uncommon', 'rare', 'mythic', 'special'].map((t) => [t, cap(t)]))}</section>
    {range('cad', 'Price in CAD')}{range('mv', 'Mana value')}
    <section><h3>Condition</h3>{chips('cond', CONDS.map((c) => [c, <span title={COND[c]}>{c}</span>]))}</section>
    <section className="gg-stack">{sel('set', 'Set', opts.sets)}{txt('text', 'Rules text contains')}{sel('kw', 'Keyword', opts.kw.map((x) => [x, x]))}{sel('fmt', 'Legal in', opts.fmt.map((x) => [x, cap(x)]))}</section>
    {range('pow', 'Power')}{range('tou', 'Toughness')}
    <section><h3>Printing</h3>{chips('only', [['fullart', 'Full art'], ['borderless', 'Borderless'], ['showcase', 'Showcase'], ['retro', 'Retro frame'], ['signed', 'Signed'], ['altered', 'Altered'], ['proxy', 'Proxy']])}</section>
    <section className="gg-stack">{sel('fin', 'Finish', [['nonfoil', 'Non-foil'], ['foil', 'Foil'], ['etched', 'Etched foil']])}{sel('lang', 'Language', opts.lang.map((x) => [x, x.toUpperCase()]))}{txt('artist', 'Artist')}</section>
    <section><details><summary>Search shortcuts</summary><p className="gg-dim gg-small" style={{ margin: '4px 0 12px' }}>Type these in the search box. Put <code>-</code> in front to leave something out, or <code>or</code> between two.</p>
      <div className="gg-syn">{[['t:goblin', 'Type'], ['o:"draw a card"', 'Rules text'], ['c:ur', 'Colours'], ['id<=esper', 'Fits an Esper commander'], ['mv<=2', 'Mana value'], ['pow>=4', 'Power, or tou'], ['cad<5', 'Price in CAD'], ['r>=rare', 'Rarity'], ['s:mh2', 'Set'], ['cond:lp', 'Condition'], ['kw:flying', 'Keyword'], ['f:modern', 'Format'], ['a:rush', 'Artist'], ['year<2003', 'Year printed'], ['is:foil', 'Also free, indeck, dibbed, commander, gc, reserved, signed, dfc']].map(([a, b]) => <FragmentPair key={a} a={a} b={b} />)}</div></details></section>
  </div>;
}
const FragmentPair = ({ a, b }: { a: string; b: string }) => <><code>{a}</code><span>{b}</span></>;

const view = { get(): 'grid' | 'list' { try { return localStorage.getItem('gg-view') === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } }, set(v: string) { try { localStorage.setItem('gg-view', v); } catch { /* private mode */ } } };

/** tile draws a card in the gallery; row draws it in the list. With only a row, there's no switch. */
export function CardBrowser({ entries, tile, row, total, side }: { entries: StallEntry[]; tile?: (e: StallEntry) => ReactNode; row: (e: StallEntry) => ReactNode; total?: boolean; side?: boolean }) {
  const [q, setQ] = useState(''), [f, setF] = useState(blank), [sort, setSort] = useState('name'), [open, setOpen] = useState(false), [shown, setShown] = useState(48), [mode, setMode] = useState(view.get);
  const dq = useDeferredValue(q), fq = toQuery(f), more = useRef<HTMLDivElement>(null), grid = !!tile && mode === 'grid';
  const { hits, error } = useMemo(() => {
    try { const a = compile(fq), b = compile(dq); return { hits: entries.filter((e) => a(e) && b(e)).sort(sorter(sort.replace('-', ''), sort.endsWith('-'))) as StallEntry[], error: '' }; }
    catch (e) { if (e instanceof QueryError) return { hits: [] as StallEntry[], error: e.message }; throw e; }
  }, [entries, fq, dq, sort]);
  useEffect(() => setShown(48), [fq, dq, sort]);
  useEffect(() => { const o = new IntersectionObserver((x) => { if (x[0].isIntersecting) setShown((n) => n + 48); }, { rootMargin: '900px' }); if (more.current) o.observe(more.current); return () => o.disconnect(); }, [hits.length > shown]);
  const on = Object.entries(f).filter(([k, v]) => k !== 'cm' && (v as any).length).length, copies = hits.reduce((t, e) => t + e.r.qty, 0), clear = () => { setF(blank); setQ(''); };
  return <div className={'gg-browse' + (side ? ' side' : '')}>
    {side && <aside className="gg-filters" aria-label="Filters"><div className="gg-row gg-between" style={{ minHeight: 44 }}><h2>Filters</h2>{on > 0 && <button className="gg-btn quiet sm" onClick={() => setF(blank)}>Clear</button>}</div><FilterSet f={f} set={setF} entries={entries} /></aside>}
    <div>
      <div className="gg-bar"><div className="gg-search gg-grow"><Search size={19} aria-hidden="true" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Card name, or t:goblin mv<=3" aria-label="Search cards" autoComplete="off" autoCapitalize="off" spellCheck={false} /></div><button className="gg-btn gg-fbtn" style={on ? { borderColor: 'var(--gold)', color: 'var(--gold)' } : undefined} onClick={() => setOpen(true)} aria-label={on ? `Filters, ${on} on` : 'Filters'}><SlidersHorizontal size={19} />{on || ''}</button></div>
      <div className="gg-meta"><span className="gg-num gg-dim" aria-live="polite">{error ? <span className="gg-bad">{error}</span> : <>{plural(copies, 'card')}{total && `, ${cad(hits.reduce((t, e) => t + e.cad * e.r.qty, 0))}`}</>}</span>
        <div className="gg-row" style={{ flexWrap: 'nowrap' }}><select value={sort} aria-label="Sort by" onChange={(e) => setSort(e.target.value)}>{SORTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>{tile && <div className="gg-view" role="group" aria-label="View">{([['grid', LayoutGrid, 'Gallery'], ['list', List, 'List']] as const).map(([k, I, t]) => <button key={k} aria-label={t} aria-pressed={mode === k} onClick={() => { setMode(k); view.set(k); }}><I size={18} /></button>)}</div>}</div></div>
      {!hits.length && !error ? <div className="gg-empty"><h2>Nothing matches</h2><p className="gg-dim">Try fewer filters or a shorter search.</p><button className="gg-btn" onClick={clear}>Clear search and filters</button></div> : <div className={grid ? 'gg-grid' : 'gg-list'}>{hits.slice(0, shown).map(grid ? tile! : row)}</div>}
      {hits.length > shown && <div ref={more} style={{ height: 1 }} />}
    </div>
    {open && <Sheet title="Filters" onClose={() => setOpen(false)} foot={<><button className="gg-btn" onClick={() => setF(blank)}>Clear</button><button className="gg-btn main" onClick={() => setOpen(false)}>Show {plural(copies, 'card')}</button></>}><FilterSet f={f} set={setF} entries={entries} /></Sheet>}
  </div>;
}
