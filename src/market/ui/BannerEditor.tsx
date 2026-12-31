// Pick the card art behind a stall's name, and slide it into place.
import { useEffect, useMemo, useState } from 'react';
import type { BannerArt, StallForm, StallInfo } from '../api/types';
import type { Card } from '../lib/card';
import { Banner, Field, Sheet, front, useBusy, useMarket } from './bits';
import type { StallEntry } from './CardBrowser';

export const formOf = (s: StallForm): StallForm => ({ name: s.name, slug: s.slug, blurb: s.blurb, area: s.area, crest: s.crest, pct: s.pct, open: s.open, banner: s.banner ?? null });
const from = (c: Card): BannerArt => ({ id: c.i, name: c.n, artist: c.a, y: 38 });

export function BannerEditor({ stall, entries, close, saved }: { stall: StallInfo; entries: StallEntry[]; close: () => void; saved: () => Promise<void> }) {
  const { api } = useMarket(), { busy, run } = useBusy(), [b, set] = useState<BannerArt | null>(stall.banner ?? null), [q, setQ] = useState(''), [names, setNames] = useState<string[]>([]), [arts, setArts] = useState<Card[] | null>(null);
  // Your best cards first, one per picture.
  const own = useMemo(() => { const seen = new Set<string>(); return [...entries].sort((x, y) => y.r.value - x.r.value).map((e) => e.c).filter((c) => c.a && !seen.has(c.n + c.a) && seen.add(c.n + c.a)).slice(0, 12); }, [entries]);
  useEffect(() => { if (q.trim().length < 2) { setNames([]); setArts(null); return; } const t = setTimeout(() => api.suggest(q).then((l) => setNames(l.slice(0, 6))).catch(() => setNames([])), 250); return () => clearTimeout(t); }, [q, api]);
  const look = async (n: string) => { setNames([]); const seen = new Set<string>(), l = await api.printings(n).catch(() => [] as Card[]); setArts(l.filter((c) => c.a && !seen.has(c.a + c.fx.join()) && seen.add(c.a + c.fx.join())).slice(0, 24)); };
  const show = arts || own;
  return <Sheet wide title="Edit banner" onClose={close} foot={<button className="gg-btn main" disabled={busy} onClick={async () => { if (await run(async () => { await api.saveStall({ ...formOf(stall), banner: b }); await saved(); }, 'Banner saved')) close(); }}>Save banner</button>}>
    <div className="gg-banner-pv"><Banner id={own[0]?.i} art={b} /></div>
    {b ? <><Field label="Move the picture up or down"><input type="range" min={0} max={100} value={b.y} onChange={(e) => set({ ...b, y: Number(e.target.value) })} /></Field><div className="gg-row gg-between"><p className="gg-credit">{front(b.name)}, art by {b.artist}. The artist is always named under your banner.</p><button className="gg-btn sm" onClick={() => set(null)}>Use my dearest card</button></div></> : <p className="gg-dim">Right now it shows your dearest free card, and changes as you sell. Pick a picture to keep it fixed.</p>}
    <Field label="Search any card's art"><input value={q} onChange={(e) => { setQ(e.target.value); setArts(null); }} autoComplete="off" placeholder="Card name" /></Field>
    {names.length > 0 && !arts && <div>{names.map((n) => <button key={n} className="gg-item pick" style={{ gridTemplateColumns: '1fr' }} onClick={() => look(n)}><b>{n}</b></button>)}</div>}
    {arts && !arts.length ? <p>No art found for that card.</p> : <div className="gg-arts">{show.map((c) => <button key={c.i} type="button" aria-pressed={b?.id === c.i} aria-label={`${front(c.n)}, art by ${c.a}`} onClick={() => set(from(c))}><Banner id={c.i} lazy /><span>{front(c.n)}</span></button>)}</div>}
  </Sheet>;
}
