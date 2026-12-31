import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Minus, Pencil, Plus, X } from 'lucide-react';
import type { Card, Cond, Finish } from '../lib/card';
import type { About, BannerArt, MarketApi } from '../api/types';
import { Icon, type IconName } from './Icons';

export interface MarketUser { id: string }
export interface Ctx { api: MarketApi; user: MarketUser | null; me: { name: string | null; slug: string | null }; path: string; go: (to: string) => void; signIn: () => void; toast: (t: string) => void; /** Open a conversation, optionally about a card. */ dm: (person: string, about?: About) => void; /** Refresh the badges. */ poke: () => void; refreshMe: () => Promise<void> }
export const MarketCtx = createContext<Ctx>(null as any);
export const useMarket = () => useContext(MarketCtx);

export const money = (n: number) => '$' + Number(n || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const plural = (n: number, w: string, p = w + 's') => `${n.toLocaleString('en-CA')} ${n === 1 ? w : p}`;
export const day = (d: string) => new Date(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
/** Amounts in CAD. Text on its own uses cad(); .gg-price and .gg-cad add the label in CSS. */
export const cad = (n: number) => money(n) + ' CAD';
export const FIN: Record<Finish, string> = { normal: '', foil: 'Foil', etched: 'Etched foil' };
export const COND: Record<Cond, string> = { NM: 'Near mint', LP: 'Light played', MP: 'Moderately played', HP: 'Heavily played', DMG: 'Damaged' };
export const CONDS = Object.keys(COND) as Cond[];
/** Double-faced cards go by their front in lists; the full name is on the detail page. */
export const front = (n: string) => n.split(' // ')[0];
/** Cards worth at least this much (Face to Face value in CAD, for their condition) get the rarity glow. A seller's own price doesn't count. */
export const GLOW_FROM = 25;
export const glow = (r: { rarity: string; value: number; proxy?: boolean }) => (r.value >= GLOW_FROM && !r.proxy ? r.rarity : undefined);
export const printing = (r: { set: string; cn: string; finish: Finish }) => [r.set.toUpperCase() + ' ' + r.cn, FIN[r.finish]].filter(Boolean).join(', ');
export const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

const TINT: Record<string, string> = { W: '#efe6b8', U: '#6fb3d9', B: '#8b7f86', R: '#dc7a5c', G: '#6fae7d' };
/** An image that tries twice, then gets out of the way of whatever is drawn behind it. */
function Img({ src, lazy = true }: { src: string; lazy?: boolean }) {
  const [state, set] = useState(0); // 0 first try, 1 waiting, 2 second try, 3 gave up
  useEffect(() => set(0), [src]);
  useEffect(() => { if (state === 1) { const t = setTimeout(() => set(2), 2500); return () => clearTimeout(t); } }, [state]);
  return state === 0 || state === 2 ? <img src={src} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" onError={() => set((s) => s + 1)} /> : null;
}
export const Sym = ({ s }: { s: string }) => <span className={'gg-sym ' + (/^[WUBRG]/.test(s) ? s[0] : '')} aria-hidden="true">{s}<Img src={`https://svgs.scryfall.io/card-symbols/${s.replace('/', '')}.svg`} /></span>;
export const Mana = ({ s }: { s: string }) => <span className="gg-mana" aria-label={s}>{(s.match(/\{[^}]+\}/g) || []).map((x, i) => <Sym key={i} s={x.slice(1, -1)} />)}</span>;
export const Rules = ({ s }: { s: string }) => <>{s.split(/(\{[^}]+\})/).map((p, i) => (p[0] === '{' ? <Mana key={i} s={p} /> : p))}</>;
/** Card images come straight from Scryfall. window.ggCardArt can supply local copies for offline previews. */
const imgUrl = (id: string, kind: string, side = 'front') => (side === 'front' && (window as any).ggCardArt?.[kind === 'art_crop' ? id + '|crop' : id]) || `https://cards.scryfall.io/${kind}/${side}/${id[0]}/${id[1]}/${id}.jpg`;
/** Card art over a plain stand-in, so a slow or missing image still says which card it is. */
export function Art({ id, card, name, back, tiny }: { id: string; card?: Card; name?: string; back?: boolean; tiny?: boolean }) {
  return <span className={'gg-art' + (tiny ? ' gg-tiny' : '')}>
    <span className="gg-face" style={{ ['--fc' as any]: card && card.c.length > 1 ? '#d9b45c' : TINT[card?.c || ''] || '#a39a8c' }}><b>{card?.n || name}</b>{card && <><Mana s={card.m} /><i>{card.t}</i></>}</span>
    {id && <Img src={imgUrl(id, tiny ? 'small' : 'normal', back ? 'back' : 'front')} />}
  </span>;
}
export const Banner = ({ id, art, lazy = false }: { id?: string; art?: BannerArt | null; lazy?: boolean }) => <div className="gg-banner" style={art ? { ['--y' as any]: art.y + '%' } : undefined}>{(art?.id || id) && <Img src={imgUrl(art?.id || id!, 'art_crop')} lazy={lazy} />}</div>;
/** Condition, and the proxy tag wherever a proxy is shown. */
export const CondTag = ({ c, proxy }: { c: Cond; proxy?: boolean }) => <><span className={'gg-tag ' + c} title={COND[c]}>{c}</span>{proxy && <> <span className="gg-tag proxy" title="Not a real copy">Proxy</span></>}</>;

export function Sheet({ title, onClose, children, foot, wide }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => { const x = d.current!; if (!x.open) x.showModal(); return () => x.close(); }, []);
  return <dialog ref={d} className={'gg-dlg' + (wide ? ' wide' : '')} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === d.current) onClose(); }}>
    <div className="h"><h2>{title}</h2><button className="gg-x" onClick={onClose} aria-label="Close"><X /></button></div>
    <div className="b gg-stack">{children}</div>
    {foot && <div className="f">{foot}</div>}
  </dialog>;
}
export const Stepper = ({ n, min = 0, max, set, label }: { n: number; min?: number; max: number; set: (n: number) => void; label: string }) => <span className="gg-step"><button type="button" className="gg-pick" disabled={n <= min} onClick={() => set(n - 1)} aria-label={`One fewer ${label}`}><Minus size={18} /></button><output className="gg-num">{n}</output><button type="button" className="gg-pick" disabled={n >= max} onClick={() => set(n + 1)} aria-label={`One more ${label}`}><Plus size={18} /></button></span>;
export const Empty = ({ title, children, action, icon = 'lantern' }: { title: string; children?: ReactNode; action?: ReactNode; icon?: IconName }) => <div className="gg-empty"><Icon name={icon} size={60} /><h2>{title}</h2><p className="gg-dim">{children}</p>{action}</div>;
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="gg-field"><span>{label}</span>{children}</label>;

/** Set one price by hand. save gets null for "follow Face to Face". */
export function PriceSheet({ title, sub, now, face = 0, reset, note, close, save }: { title: string; sub?: ReactNode; now?: number; face?: number; reset?: string; note?: string; close: () => void; save: (v: number | null) => unknown }) {
  const [v, set] = useState(now != null ? String(now) : ''), n = Number(v), ok = v.trim() !== '' && n >= 0 && n < 1e6, box = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.focus(); box.current?.select(); }, []);
  return <Sheet title="Set the price" onClose={close} foot={<><button className="gg-btn main" disabled={!ok} onClick={() => save(Math.round(n * 100) / 100)}>{ok ? `Save ${money(n)}` : 'Save'}</button></>}>
    <div><b>{title}</b>{sub && <div className="gg-dim gg-small">{sub}</div>}</div>
    <form onSubmit={(e) => { e.preventDefault(); if (ok) save(Math.round(n * 100) / 100); }}><Field label="Price each, CAD"><input ref={box} type="number" min="0" step="0.01" inputMode="decimal" value={v} onChange={(e) => set(e.target.value)} /></Field></form>
    {face > 0 && <div className="gg-stack"><p className="gg-dim gg-num">Market value {cad(face)}</p><div className="gg-chips">{[100, 90, 80, 70, 60].map((p) => <button key={p} type="button" className="gg-chip gg-num" aria-pressed={ok && Math.abs(n - Math.round(face * p) / 100) < 0.005} onClick={() => set((Math.round(face * p) / 100).toFixed(2))}>{p}%</button>)}</div></div>}
    {reset && <button type="button" className="gg-btn" onClick={() => save(null)}>{reset}</button>}
    {note && <p className="gg-dim gg-small">{note}</p>}
  </Sheet>;
}
/** A price you can tap to change. */
export const PriceButton = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => <button type="button" className="gg-pbtn" aria-label={label} onClick={onClick}>{children}<Pencil size={13} aria-hidden="true" /></button>;

/** Load something, with a reload that keeps the old data on screen. */
export function useLoad<T>(f: () => Promise<T>, deps: unknown[]) {
  const [s, set] = useState<{ data?: T; error?: string }>({}), run = useRef(0);
  const load = async () => { const n = ++run.current; try { const data = await f(); if (n === run.current) set({ data }); } catch (e) { if (n === run.current) set((o) => ({ ...o, error: errText(e) })); } };
  useEffect(() => { set({}); load(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...s, reload: load, patch: (fn: (d: T) => T) => set((o) => (o.data ? { ...o, data: fn(o.data) } : o)) };
}
/** Buttons that call the backend: disabled while running, errors go to a toast. */
export function useBusy() {
  const { toast } = useMarket(), [busy, set] = useState(false);
  return { busy, run: async (f: () => Promise<unknown>, ok?: string) => { set(true); try { await f(); if (ok) toast(ok); return true; } catch (e) { toast(errText(e)); return false; } finally { set(false); } } };
}
export const Loading = ({ error, retry, what = 'Loading' }: { error?: string; retry?: () => void; what?: string }) => error ? <Empty title="That didn't load" action={<button className="gg-btn main" onClick={retry}>Try again</button>}>{error}</Empty> : <div role="status"><Empty title={what}>One moment.</Empty></div>;
export function NeedLogin({ children }: { children: ReactNode }) {
  const { signIn } = useMarket();
  return <Empty title="Sign in first" action={<button className="gg-btn main" onClick={signIn}>Sign in</button>}>{children}</Empty>;
}
