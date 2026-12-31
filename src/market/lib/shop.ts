// Shopping a whole list at once: which copies to take, from which stalls.
import type { Found } from '../api/types';
import type { Cond, Finish } from './card';
import { cnum, normName, type DeckEntry } from './files';

/** One line of a shopping list. The same card on two lines is one need, unless exact printings are asked for. */
export interface Need { key: string; name: string; q: number; s: string; cn: string; f: Finish }
export interface ShopOptions { finish: 'any' | 'normal' | 'foil'; min_cond: Cond; proxies: boolean; /** Only the printings the list names. */ exact: boolean; basics: boolean; by: 'price' | 'stalls' }
export const SHOP: ShopOptions = { finish: 'any', min_cond: 'DMG', proxies: false, exact: false, basics: false, by: 'price' };
/** What the shopper changed by hand: leave a card out, or take a certain copy first. */
export type Choice = { off?: boolean; id?: string };
export interface Pick { need: Need; f: Found; q: number }
/** none: nobody lists it. taken: every copy is claimed or in a deck. choice: only copies outside the options. */
export interface Miss { need: Need; q: number; why: 'none' | 'taken' | 'choice' }

const RANK = ['NM', 'LP', 'MP', 'HP', 'DMG'], BASIC = /^(snow-covered )?(plains|island|swamp|mountain|forest|wastes)$/;
export const isBasic = (n: string) => BASIC.test(normName(n));
export const spare = (f: Found) => Math.max(0, f.qty - (f.in_deck || 0) - (f.held || 0));
/** No price means "ask the seller", which goes after everything with one. */
export const costOf = (f: Found) => (f.price > 0 || f.override != null ? f.price : Infinity);

export function needsOf(entries: DeckEntry[], o: ShopOptions, own?: Map<string, number>): { needs: Need[]; owned: number; basics: number } {
  const m = new Map<string, Need>(), have = new Map(own); let owned = 0, basics = 0;
  for (const e of entries) {
    if (!o.basics && isBasic(e.n)) { basics += e.q; continue; }
    const n = normName(e.n), mine = Math.min(have.get(n) || 0, e.q); if (mine) { have.set(n, have.get(n)! - mine); owned += mine; }
    if (e.q === mine) continue;
    const exact = o.exact && !!e.s, key = exact ? [n, e.s, cnum(e.cn), e.f].join('|') : n, old = m.get(key);
    if (old) old.q += e.q - mine; else m.set(key, { key, name: e.n, q: e.q - mine, s: exact ? e.s : '', cn: exact ? e.cn : '', f: exact ? e.f : 'normal' });
  }
  return { needs: [...m.values()], owned, basics };
}

const suits = (n: Need, f: Found, o: ShopOptions) => (o.proxies || !f.proxy) && RANK.indexOf(f.cond) <= RANK.indexOf(o.min_cond)
  && (n.s ? f.set === n.s && (!n.cn || cnum(f.cn) === cnum(n.cn)) && f.finish === n.f : o.finish === 'any' || (o.finish === 'normal') === (f.finish === 'normal'));

export function planShop(needs: Need[], found: Found[], o: ShopOptions, choices: Record<string, Choice> = {}): { picks: Pick[]; misses: Miss[]; options: Map<string, Found[]> } {
  const by = new Map<string, Found[]>(); for (const f of found) { const k = normName(f.name); by.get(k)?.push(f) ?? by.set(k, [f]); }
  const left = new Map(found.map((f) => [f.id, spare(f)])), options = new Map<string, Found[]>(), want = new Map<string, number>(), picks: Pick[] = [];
  for (const n of needs) {
    options.set(n.key, (by.get(normName(n.name)) || []).filter((f) => spare(f) && suits(n, f, o)).sort((a, b) => costOf(a) - costOf(b) || RANK.indexOf(a.cond) - RANK.indexOf(b.cond) || (a.id < b.id ? -1 : 1)));
    if (!choices[n.key]?.off) want.set(n.key, n.q);
  }
  const take = (n: Need, f: Found) => {
    const q = Math.min(want.get(n.key) || 0, left.get(f.id) || 0); if (!q) return;
    left.set(f.id, left.get(f.id)! - q); want.set(n.key, want.get(n.key)! - q);
    const p = picks.find((x) => x.need === n && x.f === f); if (p) p.q += q; else picks.push({ need: n, f, q });
  };
  // Copies chosen by hand come first, so nothing else on the list can use them up. Then exact printings, then the rest.
  const order = [...needs].sort((a, b) => Number(!!b.s) - Number(!!a.s));
  for (const n of order) { const f = choices[n.key]?.id && options.get(n.key)!.find((x) => x.id === choices[n.key].id); if (f) take(n, f); }
  if (o.by === 'stalls') for (;;) {
    // Visit the stall that covers the most of what's left, the cheaper one if two tie, until nobody has any more.
    const sums = new Map<string, { q: number; cost: number }>();
    for (const n of order) { const seen = new Map<string, number>(); for (const f of options.get(n.key)!) { const need = (want.get(n.key) || 0) - (seen.get(f.slug) || 0), q = Math.min(need, left.get(f.id) || 0); if (q > 0) { seen.set(f.slug, (seen.get(f.slug) || 0) + q); const s = sums.get(f.slug) || { q: 0, cost: 0 }; s.q += q; s.cost += q * Math.min(costOf(f), 1e5); sums.set(f.slug, s); } } }
    // Stalls already being visited cost no extra trip.
    const been = new Set(picks.map((p) => p.f.slug)), best = [...sums].sort((a, b) => Number(been.has(b[0])) - Number(been.has(a[0])) || b[1].q - a[1].q || a[1].cost - b[1].cost || (a[0] < b[0] ? -1 : 1))[0];
    if (!best) break;
    for (const n of order) for (const f of options.get(n.key)!) if (f.slug === best[0]) take(n, f);
  }
  for (const n of order) for (const f of options.get(n.key)!) take(n, f);
  const misses = needs.flatMap((n): Miss[] => { const q = want.get(n.key) || 0; if (!q) return []; const all = (by.get(normName(n.name)) || []); return [{ need: n, q, why: !all.length ? 'none' : all.some(spare) && !options.get(n.key)!.length ? 'choice' : 'taken' }]; });
  return { picks, misses, options };
}
