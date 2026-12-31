// Local game stores: what each one has on the shelf, and what it pays for cards.
// No imports, so the copy in supabase/functions/market-sync/stores.ts can stay identical; a test checks it.
type Finish = 'normal' | 'foil' | 'etched';
type Cond = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';

export interface Store {
  id: string; name: string; where: string; host: string;
  /** conduct: Conduct Commerce, one public feed with stock and buy prices. binder: Shopify with BinderPOS, public stock only. */
  kind: 'conduct' | 'binder';
  /** Where the store itself shows what it pays. */
  buylist: string;
  /** The store's terms don't allow reading its pages without written permission: link to it and fetch nothing. */
  link_only?: true;
  /** Has public buy prices. Without this the store wants a login first, and we don't go around that. */
  pays?: { grades: Record<Cond, number>; /** store credit, as a multiple of cash */ credit: number };
}
/** To add a store that runs on BinderPOS, read its terms of service first, then copy the House of Cards line and change the names and addresses. Use link_only if the terms rule out scraping. */
export const STORES: Store[] = [
  { id: 'bastion', name: 'Bastion Games', where: 'Chilliwack', host: 'shop.bastiongames.ca', kind: 'binder', link_only: true, buylist: 'https://shop.bastiongames.ca/#buylist' },
  { id: 'house', name: 'House of Cards', where: 'Abbotsford and Cloverdale', host: 'houseofcards.ca', kind: 'binder', buylist: 'https://houseofcards.ca/pages/sell-us-your-cards-for-cash-or-credit' },
  // Grades and credit are from the store's BuyList policies page.
  { id: 'stronghold', name: 'Magic Stronghold', where: 'Vancouver', host: 'www.magicstronghold.com', kind: 'conduct', buylist: 'https://www.magicstronghold.com/store/pages/BuyList%20-%20Store%20Policies', pays: { grades: { NM: 1, LP: 0.8, MP: 0.6, HP: 0.4, DMG: 0.1 }, credit: 1.25 } },
];

/** One printing in one finish at a store. */
export interface StoreCard {
  set_name: string; /** Extended art, promo and so on, as the store words it. */ note: string; finish: Finish; url: string;
  card_id?: string; set?: string; cn?: string;
  /** Cash for a near mint copy. */ buy?: number; /** Bought at a flat bulk rate instead. */ bulk?: boolean;
  /** Copies for sale now: condition, price, and how many if the store says. */ shelf: [Cond, number, number?][];
}

/** A card someone wants to buy. `min` is the worst condition they'd take. */
export interface StockWant { name: string; finish: 'any' | 'normal' | 'foil'; min: Cond; set?: string; cn?: string }
/** The cheapest copy a store has that fits. */
export interface Stock { price: number; cond: Cond; finish: Finish; set_name: string; note: string; url: string; left?: number }

const plain = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const key = (s: unknown) => plain(s).split(/\s*\/\/?\s*/)[0].toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const words = (s: unknown) => plain(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const num = (s: unknown) => String(s ?? '').toLowerCase().replace(/^0+(?=\d)/, '');
const GRADES: [RegExp, Cond][] = [[/^(nm|near|mint)/i, 'NM'], [/^(lp|light|sp\b|slight)/i, 'LP'], [/^(mp|moderate)/i, 'MP'], [/^(hp|heav|sleeve)/i, 'HP'], [/^(dmg|damaged|poor)/i, 'DMG']];
const grade = (s: unknown) => GRADES.find(([re]) => re.test(String(s)))?.[1];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/;

/** Titles read "Name - Foil Extended Art". The picture's file name carries the Scryfall ID, so matches are exact. */
export function fromConduct(listings: any, name: string, s: Store): StoreCard[] {
  return (Array.isArray(listings) ? listings : []).flatMap((x: any): StoreCard[] => {
    const [title, ...rest] = String(x?.inventoryName ?? '').split(' - '), note = rest.join(' '), f = x?.filterFields || {};
    if (key(title) !== key(name) || Number(x.productTypeID) !== 1 || /Graded|\bScan|Non English|Art Series/i.test(x.categoryName) || (f.Language && f.Language !== 'English')) return [];
    const buy = Number(x.buyPrice) || 0, bulk = !!x.isBulk || !!x.buyCPM;
    return [{
      set_name: String(x.categoryName ?? ''), note: note.replace(/\b(foil|etched)\b/gi, '').replace(/\s+/g, ' ').trim(), finish: /etched/i.test(note) ? 'etched' : f.Finish === 'Foil' || /\bfoil\b/i.test(note) ? 'foil' : 'normal',
      url: `https://${s.host}/store/item/${Number(x.inventoryID) || 0}`, card_id: UUID.exec(String(x.image))?.[0], set: /magic_singles\/([a-z0-9]+)\//i.exec(String(x.image))?.[1].toLowerCase(), buy: buy > 0 && !bulk ? buy : undefined, bulk: bulk || undefined,
      shelf: (x.variants || []).flatMap((v: any): StoreCard['shelf'] => { const c = grade(v.name), p = Number(v.price), q = Number(v.quantity); return c && p > 0 && q > 0 ? [[c, p, q]] : []; }),
    }];
  });
}
/** /products/<handle>.js: title "Name (Extended Art) [Set]", one variant per condition and finish, SKU "CMM-57-EN-NF-1", prices in cents. */
export function fromBinder(p: any, name: string, s: Store): StoreCard[] {
  const m = /^(.*?)((?:\s*\([^)]*\))*)\s*\[([^\]]*)\]\s*$/.exec(String(p?.title ?? '')); if (!m || key(m[1]) !== key(name) || !Array.isArray(p.variants)) return [];
  const note = [...m[2].matchAll(/\(([^)]*)\)/g)].map((x) => x[1]).filter((x) => !/^\d+$/.test(x)).join(', '), by = new Map<Finish, StoreCard>();
  for (const v of p.variants) {
    const c = grade(v.title), foil = /foil/i.test(v.title), finish: Finish = foil ? (/etched/i.test(note + v.title) ? 'etched' : 'foil') : 'normal'; if (!c) continue;
    const sku = /^([A-Z0-9]+)-(.+)-[A-Z]{2,3}-[A-Z]{2}-\d$/.exec(String(v.sku ?? ''));
    let r = by.get(finish); if (!r) by.set(finish, (r = { set_name: m[3], note, finish, url: `https://${s.host}/products/${encodeURIComponent(p.handle)}`, set: sku?.[1].toLowerCase(), cn: sku?.[2].toLowerCase(), shelf: [] }));
    if (v.available && Number(v.price) > 0) r.shelf.push([c, Number(v.price) / 100]);
  }
  return [...by.values()];
}

/** A BinderPOS store's search: up to 10 printings of one card, ones in stock first. */
function* singles(s: Store, name: string, t: string): Generator<string, any[], any> {
  const j = yield `https://${s.host}/search/suggest.json?resources%5Btype%5D=product&resources%5Blimit%5D=10&resources%5Boptions%5D%5Bunavailable_products%5D=last&q=${encodeURIComponent(t)}`;
  return (j?.resources?.results?.products || []).filter((p: any) => /single/i.test(p.type) && key(String(p.title).replace(/\s*[([].*$/, '')) === key(name));
}

/** Which web pages to read for one card. It hands back an address and gets the answer, so it runs the same in Apps Script and Deno. */
export function* askStore(s: Store, name: string, set_name = ''): Generator<string, StoreCard[], any> {
  if (s.link_only) return [];
  const q = encodeURIComponent, front = name.split(' // ')[0];
  if (s.kind === 'conduct') { const j = yield `https://api.conductcommerce.com/v1/getProductListings?host=${s.host}&productTypeID=1&search=${q(front)}`; if (!j?.success) throw new Error('refused'); return fromConduct(j.result?.listings, name, s); }
  const seen = new Map<string, any>(), look = function* (t: string): Generator<string, void, any> { for (const p of yield* singles(s, name, t)) seen.set(p.handle, p); };
  const wanted = (p: any) => !!set_name && words(/\[([^\]]*)\]\s*$/.exec(p.title)?.[1]) === words(set_name);
  yield* look(front);
  if (set_name && ![...seen.values()].some(wanted)) yield* look(`${front} ${set_name}`);
  const out: StoreCard[] = [];
  // Each product page has the real stock per condition. Read the asked-for set first, then others in stock.
  for (const p of [...seen.values()].filter((x) => x.available || wanted(x)).sort((a, b) => Number(wanted(b)) - Number(wanted(a))).slice(0, 6)) out.push(...fromBinder(yield `https://${s.host}/products/${q(p.handle)}.js`, name, s));
  return out;
}

const ORDER: Cond[] = ['NM', 'LP', 'MP', 'HP', 'DMG'];
export function cheapest(l: StoreCard[], w: StockWant): Stock | null {
  let r: Stock | null = null;
  for (const x of l) {
    if (w.finish !== 'any' && (w.finish === 'normal') !== (x.finish === 'normal')) continue;
    if (w.set && (x.set !== w.set.toLowerCase() || (w.cn && x.cn && num(x.cn) !== num(w.cn)))) continue;
    for (const [cond, price, left] of x.shelf) if (ORDER.indexOf(cond) <= ORDER.indexOf(w.min) && (!r || price < r.price)) r = { price, cond, finish: x.finish, set_name: x.set_name, note: x.note, url: x.url, left };
  }
  return r;
}
/** The cheapest copy in stock that fits, in as few pages as it takes: this runs for whole decks. Hands back addresses like askStore. */
export function* askStock(s: Store, w: StockWant): Generator<string, Stock | null, any> {
  if (s.link_only) return null;
  if (s.kind === 'conduct') return cheapest(yield* askStore(s, w.name), w);
  // Search results give a lowest price per printing, sold-out copies included. So read the cheapest printing first and stop once no other could beat it.
  const low = (p: any) => Number(p.price_min) || 0, l = (yield* singles(s, w.name, w.name.split(' // ')[0])).filter((p) => p.available).sort((a, b) => low(a) - low(b)); let r: Stock | null = null;
  for (const p of l.slice(0, 4)) {
    if (r && low(p) >= r.price) break;
    const x = cheapest(fromBinder(yield `https://${s.host}/products/${encodeURIComponent(p.handle)}.js`, w.name, s), w); if (x && (!r || x.price < r.price)) r = x;
  }
  return r;
}

/** The store's copy of one exact printing, or null when nothing is a sure match. */
export function samePrinting(l: StoreCard[], c: { card_id: string; set: string; cn: string; set_name: string; finish: Finish }): StoreCard | null {
  const fin = l.filter((x) => x.finish === c.finish || (x.finish !== 'normal' && c.finish !== 'normal' && !l.some((y) => y.finish === c.finish)));
  return fin.find((x) => x.card_id === c.card_id) || fin.find((x) => !x.card_id && !!x.cn && num(x.cn) === num(c.cn) && (x.set === c.set || words(x.set_name) === words(c.set_name))) || null;
}
/** Cash for a copy in this condition, by the store's own grading table. */
export const offer = (s: Store, nm: number, cond: Cond) => Math.round(nm * (s.pays?.grades[cond] ?? 1) * 100 + 1e-6) / 100;
