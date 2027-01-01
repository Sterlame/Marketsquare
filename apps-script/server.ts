// The Google Sheet backend. Built into Code.gs by `npm run build:script`; don't edit Code.gs by hand.
// It answers the same calls as the Supabase backend (see src/market/api/types.ts), so either one can sit behind the app.
import { compactCard, conditionValue, usdOf, type Card, type Cond, type Finish } from '../src/market/lib/card';
import { normName } from '../src/market/lib/files';
import { askStock, askStore, STORES, type Stock, type Store, type StoreCard } from '../src/market/lib/stores';
import { fromProduct, fromSearch, productHandle, searchText, type Price, type Printing } from '../supabase/functions/market-sync/f2f';

declare const SpreadsheetApp: any, PropertiesService: any, LockService: any, CacheService: any, Utilities: any, UrlFetchApp: any, ContentService: any, ScriptApp: any;

const DAY = 864e5, HOLD = 14 * DAY, RECHECK = 14 * DAY, CELL = 45000;
/** A message meant for the person using the site. Anything else is reported as a fault. */
class Oops extends Error { oops = true; }
const no = (m: string): never => { throw new Oops(m); };
const iso = (t = Date.now()) => new Date(t).toISOString();
const uid = (n = 12) => { let s = ''; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const cents = (n: number) => Math.round(n * 100 + (n < 0 ? -1e-6 : 1e-6)) / 100;
const pick = <T extends string>(v: unknown, l: readonly T[], or: T): T => (l.includes(v as T) ? (v as T) : or);
const CONDS = ['NM', 'LP', 'MP', 'HP', 'DMG'] as const, FINISHES = ['normal', 'foil', 'etched'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const props = () => PropertiesService.getScriptProperties();

// ---------- storage: one tab per table, one row per record ----------
// Column A is the id, B is a label for people reading the sheet, and the record is JSON from C on, split over as
// many cells as it needs. Every piece starts with "~" so Sheets never mistakes it for a formula, number or date.
interface Rec { id: string }
class Table<T extends Rec> {
  private sh: any; private at = new Map<string, number>(); private was = new Map<string, string>(); private blank: number[] = []; private next = 2;
  rows = new Map<string, T>();
  constructor(book: any, private tab: string, private label: (r: T) => string) {
    this.sh = book.getSheetByName(tab);
    if (!this.sh) { this.sh = book.insertSheet(tab); this.sh.getRange(1, 1, 1, 3).setValues([['id', 'about', 'record (please leave these cells alone)']]); }
    const n = this.sh.getLastRow(); this.next = Math.max(2, n + 1);
    if (n > 1) this.sh.getRange(2, 1, n - 1, Math.max(3, this.sh.getLastColumn())).getValues().forEach((v: any[], i: number) => {
      if (!v[0]) { this.blank.push(i + 2); return; }
      let s = ''; for (let c = 2; c < v.length && v[c] !== ''; c++) s += String(v[c]).slice(1);
      const id = String(v[0]).slice(1); this.at.set(id, i + 2); this.was.set(id, s); this.rows.set(id, JSON.parse(s));
    });
  }
  get list() { return [...this.rows.values()]; }
  get(id: unknown) { return this.rows.get(String(id)); }
  put(r: T) { this.rows.set(r.id, r); return r; }
  drop(id: string) { this.rows.delete(id); }
  save() {
    let changed = false;
    for (const [id, row] of [...this.at]) if (!this.rows.has(id)) { this.sh.getRange(row, 1, 1, this.sh.getLastColumn()).clearContent(); this.at.delete(id); this.was.delete(id); this.blank.push(row); changed = true; }
    for (const [id, r] of this.rows) {
      const s = JSON.stringify(r).replace(/[\ud800-\udfff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16)); /* so a cell break can't split an emoji */ if (this.was.get(id) === s) continue;
      const parts: string[] = []; for (let i = 0; i < s.length; i += CELL) parts.push('~' + s.slice(i, i + CELL));
      const row = this.at.get(id) ?? this.blank.shift() ?? this.next++, need = parts.length + 2, max = this.sh.getMaxColumns(), wide = Math.max(need, this.sh.getLastColumn());
      if (wide > max) this.sh.insertColumnsAfter(max, wide - max);
      if (row > this.sh.getMaxRows()) this.sh.insertRowsAfter(this.sh.getMaxRows(), 200);
      this.sh.getRange(row, 1, 1, wide).setValues([['~' + id, '~' + text(this.label(r), 120), ...parts, ...Array(wide - need).fill('')]]);
      this.at.set(id, row); this.was.set(id, s); changed = true;
    }
    return changed;
  }
}

interface Person extends Rec { name: string; pass: string; v: number; reset?: { code: string; until: number }; seen: string[]; joined: string; /** leave their ISO posts up after they buy or trade for the card */ keepIso?: 1; /** local stores they switched on; all of them if missing */ stores?: string[] }
interface Stall extends Rec { name: string; slug: string; blurb: string; area: string; crest: any; pct: number; open: boolean; imported_at: string | null; banner?: any }
interface Item { id: string; card_id: string; name: string; set: string; set_name: string; cn: string; rarity: string; finish: Finish; cond: Cond; src: Cond; lang: string; signed: boolean; altered: boolean; misprint: boolean; proxy: boolean; hidden: boolean; /** the seller switched the proxy tag, so it differs from their import file */ flip: boolean; qty: number; in_deck: number; override: number | null; added: string; since: number; variant: number }
interface Pile extends Rec { s: Record<string, string>; i: any[][] }
interface Claim extends Rec { item: string; seller: string; buyer: string | null; buyer_name: string; qty: number; price: number; was?: number; est: boolean; status: string; done?: 1; trade?: string; /** ISO posts this sale settled, to put back if it's undone */ iso?: { w: Want; n: number }[]; note: string; card: any; at: string; updated: string; expires: string }
interface Deck extends Rec { owner: string; name: string; entries: any[]; updated_at: string }
interface Trade extends Rec { a: string; b: string | null; an: string; bn: string; give: any[]; get: any[]; give_total: number; get_total: number; cash: number; note: string; status: string; turn: string | null; updated: string }
interface Want extends Rec { owner: string; name: string; card_id: string; set: string; cn: string; finish: string; min_cond: Cond; max_price: number | null; note: string; at: string; /** 1 if missing */ qty?: number }
interface Have extends Rec { want: string; from: string; at: string }
/** One conversation. l holds [who wrote it, text, time, card]; n counts every line ever sent; ua and ub are unread for each side. */
interface Talk extends Rec { a: string; b: string; n: number; l: [0 | 1, string, string, any?][]; ua: number; ub: number }
interface CardPack extends Rec { at: number; cards: Card[] }
/** Per card: US prices, then [nm, played, handle (0 = the usual one), day checked] for normal, foil and etched. */
type Known = [[number, number, number] | 0, ...([number, number, string | 0, number] | 0)[]];
interface PriceShard extends Rec { c: Record<string, Known> }

const FLAGS = ['signed', 'altered', 'misprint', 'proxy', 'hidden', 'flip'] as const, SAME = ['card_id', 'finish', 'src', 'lang', 'signed', 'altered', 'misprint', 'proxy', 'flip'] as const;
const packItems = (id: string, l: Item[]): Pile => { const s: Record<string, string> = {}; return { id, i: l.map((r) => { s[r.set] = r.set_name; return [r.id, r.card_id, r.name, r.set, r.cn, r.rarity, FINISHES.indexOf(r.finish), CONDS.indexOf(r.cond), CONDS.indexOf(r.src), r.lang, FLAGS.reduce((n, f, i) => n + (r[f] ? 1 << i : 0), 0), r.qty, r.in_deck, r.override ?? '', r.added, r.since, r.variant]; }), s }; };
const openItems = (p?: Pile): Item[] => (p ? p.i.map((a) => ({ id: a[0], card_id: a[1], name: a[2], set: a[3], set_name: p.s[a[3]] || '', cn: a[4], rarity: a[5], finish: FINISHES[a[6]], cond: CONDS[a[7]], src: CONDS[a[8]], lang: a[9], signed: !!(a[10] & 1), altered: !!(a[10] & 2), misprint: !!(a[10] & 4), proxy: !!(a[10] & 8), hidden: !!(a[10] & 16), flip: !!(a[10] & 32), qty: a[11], in_deck: a[12], override: a[13] === '' ? null : a[13], added: a[14], since: a[15], variant: a[16] })) : []);

class Db {
  private book: any; private open: Record<string, Table<any>> = {}; private mine = new Map<string, Item[]>(); private heldBy: Map<string, number> | null = null; rate = Number(props().getProperty('RATE')) || 1.37;
  private table<T extends Rec>(tab: string, label: (r: T) => string): Table<T> { this.book = this.book || book(); return (this.open[tab] = this.open[tab] || new Table<T>(this.book, tab, label)); }
  get people() { return this.table<Person>('People', (r) => r.name); }
  get stalls() { return this.table<Stall>('Stalls', (r) => r.name); }
  get piles() { return this.table<Pile>('Collections', (r) => `${this.people.get(r.id)?.name}, ${r.i.length} printings`); }
  get claims() { return this.table<Claim>('Claims', (r) => `${r.status}: ${r.qty} ${r.card.name}, ${r.buyer_name || 'someone'} from ${this.people.get(r.seller)?.name}`); }
  get decks() { return this.table<Deck>('Decks', (r) => `${this.people.get(r.owner)?.name}`); }
  get trades() { return this.table<Trade>('Trades', (r) => `${r.status}: ${r.an} and ${r.bn}`); }
  get wants() { return this.table<Want>('ISO', (r) => `${this.people.get(r.owner)?.name}: ${r.name}`); }
  get haves() { return this.table<Have>('ISO replies', (r) => `${this.people.get(r.from)?.name}`); }
  get talks() { return this.table<Talk>('Messages', (r) => `${this.people.get(r.a)?.name} and ${this.people.get(r.b)?.name}`); }
  get packs() { return this.table<CardPack>('Card details', (r) => `${r.cards.length} cards`); }
  get shards() { return this.table<PriceShard>('Prices', (r) => `${Object.keys(r.c).length} cards`); }
  items(owner: string): Item[] { let l = this.mine.get(owner); if (!l) this.mine.set(owner, (l = openItems(this.piles.get(owner)))); return l; }
  /** Call after changing anyone's items. */
  touch(owner: string) { this.piles.put(packItems(owner, this.items(owner))); }
  setItems(owner: string, l: Item[]) { this.mine.set(owner, l); this.touch(owner); }
  known(card: string): Known | undefined { return this.shards.get(card[0])?.c[card]; }
  learn(card: string): Known { const s = this.shards.get(card[0]) || this.shards.put({ id: card[0], c: {} }); return (s.c[card] = s.c[card] || [0, 0, 0, 0]); }
  live(k: Claim) { return k.status === 'held' && Date.parse(k.expires) > Date.now(); }
  held(item: string, not?: string | null) { return not === undefined ? this.heldMap().get(item) || 0 : this.claims.list.reduce((t, k) => t + (k.item === item && this.live(k) && k.buyer !== not ? k.qty : 0), 0); }
  private heldMap() { if (!this.heldBy) { this.heldBy = new Map(); for (const k of this.claims.list) if (this.live(k)) this.heldBy.set(k.item, (this.heldBy.get(k.item) || 0) + k.qty); } return this.heldBy; }
  recount() { this.heldBy = null; }
  priced(r: Item, s: Stall): { value: number; est: boolean; price: number; checked: boolean; handle?: string } {
    if (r.proxy) return { value: 0, est: false, price: r.override ?? 0, checked: false };
    const k = this.known(r.card_id), p = k && (k[1 + FINISHES.indexOf(r.finish)] as [number, number, string | 0, number] | 0), u = k && k[0];
    const v = conditionValue(p ? p[0] : 0, p ? p[1] : 0, u ? usdOf({ u } as Card, r.finish) : 0, this.rate, r.cond);
    return { value: v.value, est: v.est, price: r.override ?? cents((v.value * s.pct) / 100), checked: !!p, handle: p && p[0] ? p[2] || productHandle(r) : undefined };
  }
  /** Messages have their own version, so a chat doesn't make everyone's browser fetch the stalls again. */
  save() { let c = false, m = false; for (const [k, t] of Object.entries(this.open)) if (t.save()) { if (k === 'Messages') m = true; else c = true; } if (c || m) SpreadsheetApp.flush(); if (c) bump(); if (m) bump('TREV'); }
}
const bump = (k = 'REV') => props().setProperty(k, uid(10));
const book = () => SpreadsheetApp.getActive() || SpreadsheetApp.openById(props().getProperty('SHEET'));
/** The flush at the start matters: Google hands a run its own earlier reads again until then, and saving from those would wipe out what other runs saved. */
const locked = <T>(f: () => T): T => { const l = LockService.getScriptLock(); if (!l.tryLock(25000)) no('The market is busy. Try again in a moment.'); try { SpreadsheetApp.flush(); return f(); } finally { l.releaseLock(); } };

// ---------- accounts ----------
// The browser stretches the password (PBKDF2) before sending it, so the real one never reaches this script or the sheet.
const hex = (b: number[]) => b.map((x) => ((x + 256) % 256).toString(16).padStart(2, '0')).join('');
const sign = (s: string) => hex(Utilities.computeHmacSha256Signature(s, props().getProperty('SECRET') || no('This market hasn’t been set up yet.')));
const same = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return d === 0; };
const token = (p: Person) => { const s = `${p.id}.${p.v}.${Date.now() + 60 * DAY}`; return { token: `${s}.${sign(s)}`, id: p.id }; };
function who(db: Db, t: unknown): Person | null {
  const p = String(t || '').split('.'); if (p.length !== 4 || !same(p[3], sign(p.slice(0, 3).join('.'))) || Number(p[2]) < Date.now()) return null;
  const r = db.people.get(p[0]); return r && r.v === Number(p[1]) ? r : null;
}
const tooMany = (key: string, max: number, say = 'Too many tries. Wait 10 minutes, then try again.') => { const c = CacheService.getScriptCache(), n = Number(c.get(key) || 0); if (n >= max) no(say); return () => c.put(key, String(n + 1), 600); };
const goodKey = (k: unknown) => (/^[0-9a-f]{64}$/.test(String(k)) ? String(k) : no('That password didn’t come through. Try again.'));
const byName = (db: Db, n: unknown) => db.people.list.find((p) => normName(p.name) === normName(String(n ?? '')));

type Fn = (db: Db, me: Person, ...a: any[]) => any;
const stallOf = (db: Db, me: Person) => db.stalls.get(me.id) || no('Set up your stall first.') as never;
const mine = (db: Db, me: Person, id: unknown) => db.items(me.id).find((r) => r.id === id) || no('That card isn’t in your stall.') as never;
const snap = (r: Item) => ({ card_id: r.card_id, name: r.name, set: r.set, cn: r.cn, finish: r.finish, cond: r.cond, proxy: r.proxy || undefined });
const take = (r: Item, n: number) => { r.qty = Math.max(0, r.qty - n); r.in_deck = Math.min(r.in_deck, r.qty); };
const addClaim = (db: Db, r: Item, seller: string, k: Partial<Claim>) => { const t = iso(); db.recount(); return db.claims.put({ id: uid(), item: r.id, seller, buyer: null, buyer_name: '', qty: 1, price: 0, est: false, status: 'held', note: '', card: snap(r), at: t, updated: t, expires: iso(Date.now() + HOLD), ...k }); };
const free = (db: Db, r: Item) => r.qty > r.in_deck + db.held(r.id);
const shown = (r: Item) => r.qty > 0 && !r.hidden;
const art = (b: any) => (b && UUID.test(b.id) ? { id: b.id, name: text(b.name, 200), artist: text(b.artist, 100), y: Math.min(100, Math.max(0, Math.round(Number(b.y)) || 0)) } : null);
const about = (x: any) => (x && UUID.test(x.card_id) ? { card_id: x.card_id, name: text(x.name, 200), set: text(x.set, 10), cn: text(x.cn, 12), finish: pick(x.finish, FINISHES, 'normal'), slug: text(x.slug, 60) || undefined, item: text(x.item, 40) || undefined } : undefined);
const pair = (a: string, b: string) => [a, b].sort().join('_');
const out = (db: Db, r: Item, s: Stall, own: boolean) => {
  const p = db.priced(r, s);
  return { id: r.id, card_id: r.card_id, name: r.name, set: r.set, set_name: r.set_name, cn: r.cn, rarity: r.rarity, finish: r.finish, cond: r.cond, lang: r.lang, signed: r.signed || undefined, altered: r.altered || undefined, misprint: r.misprint || undefined, proxy: r.proxy || undefined, hidden: r.hidden || undefined,
    qty: r.qty, in_deck: r.in_deck || undefined, held: db.held(r.id) || undefined, value: p.value, est: p.est || undefined, price: p.price, override: r.override ?? undefined, handle: p.handle, added: r.added || undefined, checked: own ? p.checked : undefined };
};
/** Is this the card a post asks for? Leaves out the price, which only matters before you buy. */
const covers = (w: Want, r: { name: string; set: string; cn: string; finish: Finish; cond: Cond; proxy?: boolean }) => !r.proxy && normName(r.name) === normName(w.name) && (!w.set || (w.set === r.set && (!w.cn || w.cn === r.cn))) && (w.finish === 'any' || (w.finish === 'normal') === (r.finish === 'normal')) && CONDS.indexOf(r.cond) <= CONDS.indexOf(w.min_cond);
const fits = (db: Db, w: Want, r: Item, s?: Stall) => r.qty > 0 && covers(w, r) && (!s || w.max_price == null || db.priced(r, s).price <= w.max_price);
const dropWant = (db: Db, id: string) => { db.wants.drop(id); db.haves.list.filter((h) => h.want === id).forEach((h) => db.haves.drop(h.id)); };
/** Someone got n copies of a card, so take that many off their ISO list, pickiest post first. Returns what changed. */
function settle(db: Db, person: string | null, card: any, n: number) {
  const p = person ? db.people.get(person) : null, did: NonNullable<Claim['iso']> = []; if (!p || p.keepIso) return undefined;
  const l = db.wants.list.filter((w) => w.owner === p.id && covers(w, card)).sort((a, b) => Number(!!b.set) - Number(!!a.set) || (a.at < b.at ? -1 : 1));
  for (const w of l) { if (!n) break; const have = w.qty || 1, k = Math.min(n, have); n -= k; did.push({ w: { ...w }, n: k }); if (k === have) dropWant(db, w.id); else w.qty = have - k; }
  return did.length ? did : undefined;
}
function unsettle(db: Db, k: Claim) { for (const { w, n } of k.iso || []) { const now = db.wants.get(w.id); if (now) now.qty = Math.min(999, (now.qty || 1) + n); else if (!db.wants.list.some((x) => x.owner === w.owner && normName(x.name) === normName(w.name) && x.set === w.set && x.cn === w.cn)) db.wants.put({ ...w, qty: n }); } delete k.iso; }

function lines(db: Db, l: any, owner: string | null): any[] {
  if (!Array.isArray(l) || l.length > 200) no('A trade can have up to 200 lines a side.');
  return l.map((x: any) => {
    const qty = Math.round(Number(x.qty)), value = Number(x.value), name = text(x.name, 200);
    if (!name || !(qty >= 1 && qty <= 999) || !(value >= 0 && value <= 1e6)) no('One of the trade lines is missing its name, count or value.');
    const own = x.item_id && owner ? db.items(owner).find((r) => r.id === x.item_id) : undefined; if (x.item_id && !own) no('One of those cards isn’t in that person’s stall any more.');
    return { item_id: x.item_id ? String(x.item_id) : undefined, card_id: text(x.card_id, 40), name, set: text(x.set, 10), cn: text(x.cn, 12), finish: pick(x.finish, FINISHES, 'normal'), cond: pick(x.cond, CONDS, 'NM'), qty, value: cents(value), est: x.est ? true : undefined, face: own ? db.priced(own, db.stalls.get(owner!)!).value : Number(x.face) >= 0 && Number(x.face) < 1e6 ? cents(Number(x.face)) : undefined, proxy: (own ? own.proxy : x.proxy) ? true : undefined };
  });
}
const sum = (l: any[]) => cents(l.reduce((t, x) => t + x.qty * x.value, 0));
/** Moves traded copies off one person's stall and writes both logs. */
function hand(db: Db, trade: string, l: any[], owner: string, to: string | null, toName: string) {
  const by = new Map<string, { qty: number; value: number; name: string }>();
  for (const x of l) if (x.item_id) { const o = by.get(x.item_id); by.set(x.item_id, { qty: (o?.qty || 0) + x.qty, value: Math.max(o?.value || 0, x.value), name: x.name }); }
  for (const [id, x] of by) {
    const r = db.items(owner).find((y) => y.id === id);
    if (!r || r.qty - db.held(id, to) < x.qty) { no(`${x.name} isn’t available any more. Change the trade and send it again.`); return; }
    let left = x.qty; // their own dibs on this card are settled by the trade
    if (to) for (const k of db.claims.list) if (left && k.item === id && k.buyer === to && db.live(k)) { if (k.qty <= left) { left -= k.qty; k.status = 'cleared'; } else { k.qty -= left; left = 0; } k.updated = iso(); }
    take(r, x.qty); db.touch(owner); addClaim(db, r, owner, { buyer: to, buyer_name: toName, qty: x.qty, price: x.value, status: 'traded', trade });
  }
}

const found = (db: Db, r: Item, s: Stall, me: Person | null) => ({ ...out(db, r, s, false), slug: s.slug, stall: s.name, area: s.area || undefined, crest: s.crest, mine: s.id === me?.id || undefined, dibs_by: db.held(r.id) ? [...new Set(db.claims.list.filter((c) => c.item === r.id && db.live(c)).map((c) => c.buyer_name))].join(', ') : undefined });
/** Reads. "open" ones work without an account, and then get a null me. */
const READ: Record<string, { open?: boolean; talk?: boolean; run: (db: Db, me: Person | null, ...a: any[]) => any }> = {
  row: { open: true, run: (db) => db.stalls.list.filter((s) => s.open).map((s) => {
    const l = db.items(s.id).filter(shown);
    const seen = new Set<string>(), best = l.filter((r) => free(db, r)).map((r) => [db.priced(r, s).value, r] as const).sort((a, b) => b[0] - a[0]).map((x) => x[1]).filter((r) => !seen.has(r.card_id) && seen.add(r.card_id)).slice(0, 30);
    return { slug: s.slug, name: s.name, blurb: s.blurb, area: s.area, crest: s.crest, pct: s.pct, banner: s.banner || undefined, owner: db.people.get(s.id)!.name, cards: l.reduce((t, r) => t + r.qty, 0), top: best.map((r) => r.card_id), items: best.map((r) => r.id) };
  }).sort((a, b) => b.cards - a.cards) },
  stall: { open: true, run: (db, me, slug: string) => {
    const s = db.stalls.list.find((x) => x.slug === String(slug).toLowerCase()), own = !!s && s.id === me?.id;
    if (!s || !(own || s.open)) return null;
    return { stall: { slug: s.slug, name: s.name, blurb: s.blurb, area: s.area, crest: s.crest, pct: s.pct, open: s.open, banner: s.banner || undefined, imported_at: s.imported_at, mine: own, owner: db.people.get(s.id)!.name, owner_id: s.id },
      items: db.items(s.id).filter((r) => (own ? r.qty > 0 : shown(r))).map((r) => out(db, r, s, own)),
      dibs: db.claims.list.filter((k) => k.seller === s.id && db.live(k)).sort((a, b) => (a.at < b.at ? -1 : 1)).map((k) => ({ item: k.item, qty: k.qty, who: (k.buyer && db.people.get(k.buyer)?.name) || k.buyer_name })) };
  } },
  cardData: { open: true, run: (db, _me, ids: string[]) => { const want = new Set((Array.isArray(ids) ? ids : []).slice(0, 20000)), l: Card[] = []; for (const p of db.packs.list) for (const c of p.cards) if (want.has(c.i)) l.push(c); return l; } },
  search: { open: true, run: (db, me, q: string) => {
    const k = normName(q); if (k.length < 2) return [];
    const l = db.stalls.list.filter((s) => s.open).flatMap((s) => db.items(s.id).filter((r) => shown(r) && normName(r.name).includes(k)).map((r) => found(db, r, s, me)));
    const rank = (x: (typeof l)[number]) => (normName(x.name) === k ? 0 : normName(x.name).startsWith(k) ? 1 : 2), open = (x: (typeof l)[number]) => (x.qty > (x.in_deck || 0) + (x.held || 0) ? 0 : 1);
    return l.sort((a, b) => rank(a) - rank(b) || open(a) - open(b) || a.name.localeCompare(b.name) || Number(!!a.proxy) - Number(!!b.proxy) || a.value - b.value).slice(0, 120);
  } },
  shop: { open: true, run: (db, me, names: string[]) => {
    const want = new Set((Array.isArray(names) ? names : []).slice(0, 500).map((n) => normName(String(n)))); want.delete('');
    return db.stalls.list.filter((s) => s.open && s.id !== me?.id).flatMap((s) => db.items(s.id).filter((r) => shown(r) && want.has(normName(r.name))).map((r) => found(db, r, s, me))).slice(0, 5000);
  } },
  board: { open: true, run: (db, me) => {
    const own = me && db.stalls.get(me.id) ? db.items(me.id) : [];
    return db.wants.list.map((w) => ({ id: w.id, who: db.people.get(w.owner)!.name, who_id: w.owner, mine: w.owner === me?.id || undefined, name: w.name, qty: w.qty || 1, card_id: w.card_id || undefined, set: w.set || undefined, cn: w.cn || undefined, finish: w.finish, min_cond: w.min_cond, max_price: w.max_price ?? undefined, note: w.note || undefined, at: w.at,
      have: (w.owner !== me?.id && own.reduce((t, r) => t + (fits(db, w, r) ? r.qty : 0), 0)) || undefined, told: db.haves.list.some((h) => h.want === w.id && h.from === me?.id) || undefined }))
      .sort((a, b) => Number(!!b.mine) - Number(!!a.mine) || (a.at < b.at ? 1 : -1)).slice(0, 1000);
  } },
  me: { open: true, run: (db, me) => ({ name: me?.name ?? null, slug: (me && db.stalls.get(me.id)?.slug) || null, iso_auto: me ? !me.keepIso : undefined, stores: me?.stores }) },
  claims: { run: (db, me) => db.claims.list.filter((k) => k.seller === me!.id || k.buyer === me!.id).map((k) => {
    const sell = k.seller === me!.id, s = db.stalls.get(k.seller), live = db.live(k), over = k.status === 'held' && !live;
    const r = sell && live ? db.items(me!.id).find((x) => x.id === k.item) : undefined;
    return { id: k.id, item: k.item, role: sell ? 'seller' : 'buyer', who: sell ? (k.buyer && db.people.get(k.buyer)?.name) || k.buyer_name || 'Someone' : db.people.get(k.seller)!.name, who_id: sell ? k.buyer : k.seller, slug: s?.slug ?? null, area: s?.area, qty: k.qty, price: k.price, was: k.was, est: k.est, status: over ? 'expired' : k.status, note: k.note, card: k.card, at: k.at, updated: over ? k.expires : k.updated, expires: k.expires, short: sell && live && (!r || r.qty - r.in_deck < db.held(k.item)) };
  }).sort((a, b) => (a.updated < b.updated ? 1 : -1)).slice(0, 3000) },
  decks: { run: (db, me) => db.decks.list.filter((d) => d.owner === me!.id).map(({ owner, ...d }) => d).sort((a, b) => a.name.localeCompare(b.name)) },
  people: { run: (db, me, q: string) => { const k = normName(q); return db.people.list.filter((p) => p.id !== me!.id && normName(p.name).startsWith(k)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8).map((p) => { const s = db.stalls.get(p.id); return { id: p.id, name: p.name, slug: s?.open ? s.slug : undefined }; }); } },
  trades: { run: (db, me) => db.trades.list.filter((t) => t.a === me!.id || t.b === me!.id).map((t) => {
    const m = t.a === me!.id;
    return { id: t.id, partner_id: m ? t.b : t.a, partner: m ? t.bn : t.an, give: m ? t.give : t.get, get: m ? t.get : t.give, give_total: m ? t.give_total : t.get_total, get_total: m ? t.get_total : t.give_total, cash: m ? t.cash : -t.cash || 0, note: t.note, status: t.status, my_turn: t.turn === me!.id, updated: t.updated };
  }).sort((a, b) => (a.updated < b.updated ? 1 : -1)).slice(0, 500) },
  threads: { talk: true, run: (db, me) => db.talks.list.filter((t) => (t.a === me!.id || t.b === me!.id) && t.l.length).map((t) => {
    const a = t.a === me!.id, o = a ? t.b : t.a, s = db.stalls.get(o), x = t.l[t.l.length - 1];
    return { id: o, who: db.people.get(o)?.name || 'Someone', slug: s?.open ? s.slug : undefined, last: x[1].slice(0, 140), at: x[2], mine: (x[0] === 0) === a, unread: a ? t.ua : t.ub };
  }).sort((a, b) => (a.at < b.at ? 1 : -1)) },
  messages: { talk: true, run: (db, me, other: string) => {
    const p = db.people.get(String(other)); if (!p || p.id === me!.id) no('That person isn’t here any more.');
    const t = db.talks.get(pair(me!.id, p!.id)), s = db.stalls.get(p!.id), a = t?.a === me!.id;
    return { who: p!.name, slug: s?.open ? s.slug : undefined, list: (t?.l || []).map((x, i) => ({ id: String(t!.n - t!.l.length + i), mine: (x[0] === 0) === a, body: x[1], at: x[2], about: x[3] || undefined })) };
  } },
  // Matches are worked out on the spot, so a hidden, dibbed or in-deck card never causes a false alarm.
  alerts: { run: (db, me) => alertsFor(db, me!).map((a) => ({ ...a, unseen: !me!.seen.includes(a.id) || undefined })) },
};
function alertsFor(db: Db, me: Person) {
  const wants = db.wants.list.filter((w) => w.owner === me.id); if (!wants.length) return [];
  const names = new Set(wants.map((w) => normName(w.name))), l: any[] = [];
  for (const h of db.haves.list) { const w = wants.find((x) => x.id === h.want), s = db.stalls.get(h.from); if (w) l.push({ id: h.id, kind: 'have', want_id: w.id, name: w.name, at: h.at, who: db.people.get(h.from)!.name, who_id: h.from, slug: s?.open ? s.slug : undefined, stall: s?.name, card_id: w.card_id || undefined }); }
  for (const s of db.stalls.list) if (s.open && s.id !== me.id) for (const r of db.items(s.id)) if (shown(r) && names.has(normName(r.name)) && free(db, r)) for (const w of wants) if (fits(db, w, r, s)) {
    const p = db.priced(r, s); l.push({ id: w.id + r.id, kind: 'match', want_id: w.id, name: w.name, at: iso(Math.max(r.since, Date.parse(w.at))), who: db.people.get(s.id)!.name, who_id: s.id, slug: s.slug, stall: s.name, item: r.id, card_id: r.card_id, set: r.set, cn: r.cn, finish: r.finish, cond: r.cond, est: (p.est && r.override == null) || undefined, price: p.price });
  }
  return l.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 200);
}

const WRITE: Record<string, Fn> = {
  saveSettings(_db, me, x) {
    if (x && 'iso_auto' in x) { if (x.iso_auto === false) me.keepIso = 1; else delete me.keepIso; }
    if (Array.isArray(x?.stores)) me.stores = STORES.map((s) => s.id).filter((i) => x.stores.includes(i));
  },
  saveStall(db, me, f) {
    const s = { name: text(f.name, 60), slug: text(f.slug, 60).toLowerCase(), blurb: text(f.blurb, 200), area: text(f.area, 60), pct: Math.round(Number(f.pct)), open: !!f.open }, c = f.crest || {};
    if (s.name.length < 2 || s.name.length > 40 || !/^[a-z0-9](-?[a-z0-9]){1,39}$/.test(s.slug) || !(s.pct >= 1 && s.pct <= 200)) no('Check the stall details. Names need 2 to 40 characters, and the address can only use letters, numbers and single dashes.');
    if (!['cape', 'shield', 'pennant', 'round', 'hex'].includes(c.shape) || !['plain', 'halves', 'stripe', 'sash', 'chevron', 'quarters', 'cross', 'border'].includes(c.pattern) || ![c.a, c.b, c.ink].every((x) => /^#[0-9a-f]{6}$/.test(x)) || !/^([a-z-]{2,20}|=.{1,2})$/u.test(c.icon) || (c.size != null && !(Number.isInteger(c.size) && c.size >= 50 && c.size <= 150))) no('Check the stall details. That crest can’t be used.');
    if (db.stalls.list.some((x) => x.id !== me.id && x.slug === s.slug)) no('That stall address is taken. Try another.');
    db.stalls.put({ id: me.id, ...s, crest: { shape: c.shape, pattern: c.pattern, a: c.a, b: c.b, ink: c.ink, icon: c.icon, size: c.size ?? undefined }, banner: f.banner === undefined ? db.stalls.get(me.id)?.banner ?? null : art(f.banner), imported_at: db.stalls.get(me.id)?.imported_at ?? null });
  },
  importItems(db, me, rows, keepSold) {
    const s = stallOf(db, me), key = (r: any) => [r.card_id, r.finish, r.src, r.lang, +!!r.signed, +!!r.altered, +!!r.misprint, +(!!r.proxy !== !!r.flip)].join('|'), inc = new Map<string, any>();
    if (!Array.isArray(rows) || !rows.length) no('The file had no cards in it.');
    if (rows.length > 20000) no('That file is too big. The limit is 20,000 rows.');
    for (const x of rows) {
      const qty = Math.round(Number(x.qty)), name = text(x.name, 200); if (!(qty > 0) || !name || !UUID.test(x.card_id)) continue;
      const cond = pick(x.cond, CONDS, 'NM'), r = { card_id: x.card_id, name, set: text(x.set, 10).toLowerCase(), set_name: text(x.set_name, 100), cn: text(x.cn, 12), rarity: text(x.rarity, 12), finish: pick(x.finish, FINISHES, 'normal'), cond, src: cond, lang: text(x.lang, 8) || 'en', signed: !!x.signed, altered: !!x.altered, misprint: !!x.misprint, proxy: !!x.proxy, qty, added: text(x.added, 30) };
      const o = inc.get(key(r)); if (o) { o.qty += qty; if (r.added && r.added < o.added) o.added = r.added; } else inc.set(key(r), r);
    }
    if (!inc.size) no('The file had no cards in it.');
    const have = db.items(me.id), groups = new Map<string, Item[]>(), sales = new Map<string, Claim[]>(); let kept = 0;
    for (const r of have) groups.set(key(r), [...(groups.get(key(r)) || []), r]);
    for (const k of db.claims.list) if (k.seller === me.id && (k.status === 'sold' || k.status === 'traded') && !k.done) sales.set(k.item, [...(sales.get(k.item) || []), k]);
    for (const [k, r] of inc) {
      const g = groups.get(k) || [], sold = g.flatMap((x) => sales.get(x.id) || []), n = sold.reduce((t, x) => t + x.qty, 0), cur = g.reduce((t, x) => t + x.qty, 0); let want = Math.min(9999, r.qty);
      // Sold cards still sitting in the file stay off the market until the file stops listing them.
      if (n && keepSold && want > cur) { const a = Math.min(n, want - cur); want -= a; kept += a; } else sold.forEach((x) => { x.done = 1; });
      for (const v of g.filter((x) => x.variant > 0).sort((a, b) => a.variant - b.variant)) { const p = Math.min(v.qty, want); want -= p; v.qty = p; }
      const base = g.find((x) => !x.variant);
      if (base) { if (!base.qty && want) base.since = Date.now(); Object.assign(base, { qty: want, name: r.name, set: r.set, set_name: r.set_name, cn: r.cn, rarity: r.rarity, added: r.added }); }
      else have.push({ ...r, id: uid(10), qty: want, in_deck: 0, override: null, hidden: false, flip: false, since: Date.now(), variant: 0 });
    }
    for (const [k, g] of groups) if (!inc.has(k)) g.forEach((r) => { r.qty = 0; (sales.get(r.id) || []).forEach((x) => { x.done = 1; }); });
    const used = new Set(db.claims.list.filter((k) => k.seller === me.id).map((k) => k.item)), l = have.filter((r) => r.qty > 0 || used.has(r.id)); l.forEach((r) => { r.in_deck = Math.min(r.in_deck, r.qty); });
    db.setItems(me.id, l); s.imported_at = iso();
    const on = l.filter((r) => r.qty > 0); return { rows: on.length, cards: on.reduce((t, r) => t + r.qty, 0), kept_sold: kept };
  },
  setCondition(db, me, id, c, n) {
    const r = mine(db, me, id), cond = pick(c, CONDS, r.cond), l = db.items(me.id), count = Math.round(Number(n));
    if (count >= r.qty) r.cond = cond;
    else {
      if (!(count >= 1) || count > r.qty - db.held(r.id)) no('Copies with dibs on them can’t be split off.');
      if (cond === r.cond) return;
      const same = l.find((x) => x.id !== r.id && x.cond === cond && SAME.every((k) => x[k] === r[k]));
      take(r, count); if (same) same.qty += count; else l.push({ ...r, id: uid(10), cond, qty: count, in_deck: 0, override: null, variant: Math.max(...l.filter((x) => x.card_id === r.card_id).map((x) => x.variant)) + 1 });
    }
    db.touch(me.id);
  },
  setItem(db, me, id, p) {
    const r = mine(db, me, id);
    if (p && 'hidden' in p) r.hidden = !!p.hidden;
    if (p && 'proxy' in p && !!p.proxy !== r.proxy) { r.proxy = !r.proxy; r.flip = !r.flip; r.since = Date.now(); for (const k of db.claims.list) if (k.item === r.id && k.status === 'held') k.card = { ...k.card, proxy: r.proxy || undefined }; }
    if (p && 'price_override' in p) { const v = p.price_override; if (v != null && !(Number(v) >= 0 && Number(v) < 1e6)) no('That price doesn’t look right.'); r.override = v == null ? null : cents(Number(v)); }
    db.touch(me.id);
  },
  sell(db, me, id, q, buyer, price) {
    const r = mine(db, me, id), f = r.qty - db.held(r.id), qty = Math.round(Number(q)), p = Number(price) || 0;
    if (!(qty >= 1) || qty > f) no(`Only ${Math.max(0, f)} free to sell. Clear or sell the dibs first.`);
    if (p < 0) no('The price can’t be negative.');
    addClaim(db, r, me.id, { buyer_name: text(buyer, 30), qty, price: cents(p), status: 'sold' }); take(r, qty); db.touch(me.id);
  },
  dibs(db, me, want, note) {
    if (!Array.isArray(want) || want.length < 1 || want.length > 300) no('Pick between 1 and 300 cards.');
    const by = new Map<string, number>(); for (const w of want) by.set(String(w.id), (by.get(String(w.id)) || 0) + Math.min(99, Math.max(0, Math.round(Number(w.qty)) || 0)));
    let placed = 0; const short: any[] = [];
    for (const [id, qty] of by) {
      if (!qty) continue;
      let r: Item | undefined, s: Stall | undefined; for (const x of db.stalls.list) { r = db.items(x.id).find((y) => y.id === id); if (r) { s = x; break; } }
      if (s?.id === me.id) no('You can’t call dibs on your own cards.');
      const n = r && s && s.open && shown(r) ? Math.min(qty, Math.max(0, r.qty - r.in_deck - db.held(r.id))) : 0;
      if (n) { const p = db.priced(r!, s!); addClaim(db, r!, s!.id, { buyer: me.id, buyer_name: me.name, qty: n, price: p.price, est: p.est && r!.override == null, note: text(note, 300) }); placed += n; }
      if (n < qty) short.push({ name: r?.name || 'A card that is gone', want: qty, got: n });
    }
    return { placed, short };
  },
  // Seller: held to sold or cleared, held again for 14 more days, sold back to held. Buyer: held to cancelled.
  setClaims(db, me, ids, to) {
    if (!['held', 'sold', 'cleared', 'cancelled'].includes(to)) no('Unknown status.');
    for (const id of Array.isArray(ids) ? ids : []) {
      const k = db.claims.get(id); if (!k || (k.status === 'held' && !db.live(k))) continue;
      if (to === 'cancelled' ? k.buyer !== me.id || k.status !== 'held' : k.seller !== me.id || !(k.status === 'held' || (k.status === 'sold' && to === 'held'))) continue;
      const r = db.items(k.seller).find((x) => x.id === k.item);
      if (to === 'sold') k.iso = settle(db, k.buyer, k.card, k.qty); else if (k.status === 'sold') unsettle(db, k);
      if (r && to === 'sold') { take(r, k.qty); db.touch(k.seller); } else if (r && k.status === 'sold') { r.qty += k.qty; db.touch(k.seller); }
      if (to === 'held') k.expires = iso(Date.now() + HOLD);
      k.status = to === 'held' && !k.buyer ? 'cleared' : to; k.updated = iso(); db.recount();
    }
  },
  setClaimPrice(db, me, id, v) {
    const k = db.claims.get(id), p = Number(v); if (!k || k.seller !== me.id || !(k.status === 'sold' || db.live(k))) { no('Those dibs are gone.'); return; }
    if (v === '' || v == null || !(p >= 0 && p < 1e6)) no('That price doesn’t look right.');
    const was = k.was ?? k.price; k.price = cents(p); k.was = was === k.price ? undefined : was; k.est = false;
  },
  send(db, me, other, body, x) {
    const p = db.people.get(String(other)), t = text(body, 1000), now = iso(); if (!p || p.id === me.id) { no('That person isn’t here any more.'); return; }
    if (!t) no('Write something first.');
    const count = tooMany('msg:' + me.id, 80, 'You’re sending a lot of messages. Wait 10 minutes, then carry on.');
    const id = pair(me.id, p.id), [a, b] = id.split('_'), k = db.talks.get(id) || db.talks.put({ id, a, b, n: 0, l: [], ua: 0, ub: 0 });
    k.l.push(about(x) ? [me.id === a ? 0 : 1, t, now, about(x)] : [me.id === a ? 0 : 1, t, now]); k.n++; if (k.l.length > 400) k.l = k.l.slice(-400);
    if (me.id === a) { k.ub++; k.ua = 0; } else { k.ua++; k.ub = 0; } count();
  },
  readThread(db, me, other) { const k = db.talks.get(pair(me.id, String(other))); if (k) { if (k.a === me.id) k.ua = 0; else k.ub = 0; } },
  saveDeck(db, me, d) {
    const name = text(d.name, 60); if (!name) no('Give the deck a name.');
    if (!Array.isArray(d.entries) || !d.entries.length || d.entries.length > 1000) no('A deck needs between 1 and 1,000 lines.');
    const old = d.id ? db.decks.get(d.id) : undefined; if (d.id && old?.owner !== me.id) no('That deck is gone.');
    const own = db.decks.list.filter((x) => x.owner === me.id); if (own.some((x) => x.id !== d.id && x.name === name)) no(`You already have a deck called ${name}.`);
    if (!old && own.length >= 200) no('You can keep up to 200 decks.');
    db.decks.put({ id: old?.id || uid(), owner: me.id, name, updated_at: iso(), entries: d.entries.map((e: any) => ({ q: Math.min(999, Math.max(1, Math.round(Number(e.q)) || 1)), n: text(e.n, 200), s: text(e.s, 10), cn: text(e.cn, 12), f: pick(e.f, FINISHES, 'normal') })) });
  },
  deleteDeck(db, me, id) { if (db.decks.get(id)?.owner === me.id) db.decks.drop(id); },
  saveInDeck(db, me, m) { for (const r of db.items(me.id)) r.in_deck = Math.min(r.qty, Math.max(0, Math.round(Number(m?.[r.id])) || 0)); if (db.stalls.get(me.id)) db.touch(me.id); },
  // give, get and cash arrive from the caller's side. Passing an id edits or counters an open offer.
  saveTrade(db, me, x) {
    const cash = cents(Number(x.cash) || 0), note = text(x.note, 300);
    if (!(x.give?.length + x.get?.length)) no('Add at least one card.');
    if (x.id) {
      const t = db.trades.get(x.id); if (!t || (t.a !== me.id && t.b !== me.id) || t.status !== 'proposed') { no('That trade has already been answered.'); return; }
      const m = t.a === me.id, give = lines(db, m ? x.give : x.get, t.a), get = lines(db, m ? x.get : x.give, t.b);
      Object.assign(t, { give, get, give_total: sum(give), get_total: sum(get), cash: m ? cash : -cash || 0, note, turn: m ? t.b : t.a, updated: iso() }); return;
    }
    const o = x.partner_id ? db.people.get(x.partner_id) : null, name = o?.name || text(x.partner, 30);
    if ((x.partner_id && !o) || o?.id === me.id || !name) no('Choose who you’re trading with.');
    const give = lines(db, x.give, me.id), get = lines(db, x.get, o?.id || null), id = uid();
    db.trades.put({ id, a: me.id, b: o?.id || null, an: me.name, bn: name, give, get, give_total: sum(give), get_total: sum(get), cash, note, status: o ? 'proposed' : 'done', turn: o?.id || null, updated: iso() });
    if (!o) { hand(db, id, give, me.id, null, name); get.forEach((x) => settle(db, me.id, x, x.qty)); }
  },
  answerTrade(db, me, id, yes) {
    const t = db.trades.get(id); if (!t || (t.a !== me.id && t.b !== me.id) || t.status !== 'proposed') { no('That trade has already been answered.'); return; }
    if (yes) { if (t.turn !== me.id) no('The other person has to accept this one.'); hand(db, t.id, t.give, t.a, t.b, t.bn); hand(db, t.id, t.get, t.b!, t.a, t.an); t.give.forEach((x) => settle(db, t.b, x, x.qty)); t.get.forEach((x) => settle(db, t.a, x, x.qty)); t.status = 'done'; } else t.status = t.turn === me.id ? 'declined' : 'cancelled';
    t.turn = null; t.updated = iso();
  },
  saveWants(db, me, l) {
    if (!Array.isArray(l) || l.length < 1 || l.length > 200) no('Post between 1 and 200 cards at a time.');
    for (const x of l) {
      const name = text(x.name, 200), set = text(x.set, 10).toLowerCase(), cn = text(x.cn, 12), max = x.max_price == null ? null : Number(x.max_price); if (!name) continue;
      if (max != null && !(max > 0 && max < 1e6)) no('That top price doesn’t look right.');
      const old = db.wants.list.find((w) => w.owner === me.id && normName(w.name) === normName(name) && w.set === set && w.cn === cn);
      db.wants.put({ id: old?.id || uid(), owner: me.id, name, card_id: UUID.test(x.card_id) ? x.card_id : old?.card_id || '', set, cn, finish: pick(x.finish, ['any', 'normal', 'foil'], 'any'), min_cond: pick(x.min_cond, CONDS, 'DMG'), max_price: max, note: text(x.note, 200), at: old?.at || iso(), qty: Math.min(999, Math.max(1, Math.round(Number(x.qty)) || 1)) });
    }
    if (db.wants.list.filter((w) => w.owner === me.id).length > 500) no('You can have up to 500 cards on your ISO list. Remove some first.');
  },
  deleteWant(db, me, id) { if (db.wants.get(id)?.owner === me.id) dropWant(db, id); },
  have(db, me, id) { const w = db.wants.get(id); if (!w) { no('That post is gone.'); return; } if (w.owner === me.id) no('That one is yours.'); if (!db.haves.list.some((h) => h.want === id && h.from === me.id)) db.haves.put({ id: uid(), want: w.id, from: me.id, at: iso() }); },
  seenAlerts(db, me) { me.seen = alertsFor(db, me).map((a) => a.id); },
};

/** Signing in and joining. */
const ACCOUNT: Record<string, (db: Db, x: any) => any> = {
  join(db, x) {
    const fail = tooMany('join', 40), name = text(x.name, 60).replace(/\s+/g, ' '), code = props().getProperty('INVITE') || '';
    if (code && text(x.invite, 40).toUpperCase() !== code) { fail(); no('That invite code isn’t right. Ask whoever told you about the market.'); }
    if (name.length < 2 || name.length > 30) no('Your name needs 2 to 30 characters.');
    if (byName(db, name)) no('Someone already uses that name. Try another.');
    const id = uid(); return token(db.people.put({ id, name, pass: sign(id + goodKey(x.key)), v: 1, seen: [], joined: iso() }));
  },
  signIn(db, x) { const fail = tooMany('in:' + normName(String(x.name)), 10), p = byName(db, x.name); if (!p || !same(p.pass, sign(p.id + goodKey(x.key)))) { fail(); no('That name and password don’t match.'); return; } return token(p); },
  reset(db, x) {
    const fail = tooMany('in:' + normName(String(x.name)), 10), p = byName(db, x.name);
    if (!p?.reset || p.reset.until < Date.now() || !same(p.reset.code, sign(p.id + text(x.code, 40).toUpperCase()))) { fail(); no('That code isn’t right, or it ran out. Ask for a new one.'); return; }
    p.pass = sign(p.id + goodKey(x.key)); p.v++; delete p.reset; return token(p);
  },
};

// ---------- card details and prices (slow, so they only hold the lock while saving) ----------
const web = (url: string, o: any = {}) => UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Accept: 'application/json' }, ...o });
class StoreBusy extends Error { constructor(public seconds: number, code: string) { super(`Face to Face returned an error (${code}). Prices will pick up again later.`); } }
function store(path: string) {
  Utilities.sleep(700); // please keep this pause: there is no public price API, so this reads ordinary product pages
  let r: any; try { r = web('https://facetofacegames.com' + path); } catch { throw new StoreBusy(3600, 'no answer'); }
  const c = r.getResponseCode(); if (c === 404) return null;
  if (c !== 200) throw new StoreBusy(Math.min(21600, Math.max(60, Number((r.getHeaders() || {})['Retry-After']) || 3600)), String(c));
  try { return JSON.parse(r.getContentText()); } catch { return null; }
}
const lookup = (p: Printing): Price | null => fromProduct(store(`/products/${encodeURIComponent(productHandle(p))}.js`)) || fromSearch(store(`/search/suggest.json?resources%5Btype%5D=product&resources%5Blimit%5D=10&q=${encodeURIComponent(searchText(p))}`)?.resources?.results?.products, p);
function scryfall(ids: string[]): Card[] {
  const r = web('https://api.scryfall.com/cards/collection', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ identifiers: ids.map((id) => ({ id })) }) });
  if (r.getResponseCode() !== 200) no('Scryfall is busy. Try again in a minute.');
  return JSON.parse(r.getContentText()).data.map(compactCard);
}
/** One save however many cards there are: opening and saving the sheet is the slow part. */
const saveCards = (l: Card[], pack?: string) => locked(() => {
  const db = new Db(), have = new Set(pack ? [] : db.packs.list.flatMap((p) => p.cards.map((c) => c.i))), add = l.filter((c) => !have.has(c.i));
  for (let i = 0; i < add.length; i += 75) db.packs.put({ id: pack || uid(), at: Date.now(), cards: add.slice(i, i + 75) });
  for (const c of l) db.learn(c.i)[0] = c.u; db.save();
});
/** Look up cards nobody has details for yet, one person's or everyone's. With none missing, refresh the oldest batch. */
function details(ms: number, owner?: string) {
  const end = Date.now() + ms, db = new Db(), have = new Set(db.packs.list.flatMap((p) => p.cards.map((c) => c.i)));
  const lost = db.packs.list.flatMap((p) => p.cards).filter((c) => !db.known(c.i)?.[0]); if (lost.length) saveCards(lost); // details without the prices that came with them
  const need = [...new Set((owner ? [owner] : db.stalls.list.map((s) => s.id)).flatMap((o) => db.items(o).filter((r) => r.qty > 0).map((r) => r.card_id)))].filter((i) => !have.has(i));
  if (!need.length) { const o = db.packs.list.find((p) => p.at < Date.now() - 45 * DAY); if (o) saveCards(scryfall(o.cards.map((c) => c.i)), o.id); return { done: 0, left: 0 }; }
  let at = 0; const got: Card[] = [];
  try { while (at < need.length && Date.now() < end) { if (at) Utilities.sleep(550); got.push(...scryfall(need.slice(at, at + 75))); at += 75; } } catch (e) { if (!got.length) throw e; } // keep what came before a hiccup
  if (got.length) saveCards(got);
  return { done: got.length, left: got.length ? Math.max(0, need.length - at) : 0 };
}
const savePrices = (l: { p: Printing & { card_id: string }; f: Price | null }[]) => locked(() => {
  const db = new Db(), day = Math.floor(Date.now() / DAY);
  // If a card drops off the store, keep the last price seen.
  for (const { p, f } of l) { const k = db.learn(p.card_id), i = 1 + FINISHES.indexOf(p.finish), o = k[i] as any; k[i] = f ? [f.nm, f.pl, f.handle === productHandle(p) ? 0 : f.handle, day] : [o ? o[0] : 0, o ? o[1] : 0, o ? o[2] : 0, day]; }
  db.save();
});
function rate() {
  const p = props(); if (Date.now() - Number(p.getProperty('RATE_AT') || 0) < DAY) return;
  p.setProperty('RATE_AT', String(Date.now())); // once a day, even if it fails
  try { const r = Number(JSON.parse(web('https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1').getContentText()).observations[0].FXUSDCAD.v); if (r > 0.8 && r < 2.5) p.setProperty('RATE', String(r)); } catch { /* keep yesterday's */ }
}
const blocked = () => Number(props().getProperty('BLOCKED') || 0) > Date.now();
const pause = (e: StoreBusy) => props().setProperty('BLOCKED', String(Date.now() + e.seconds * 1000));
/** Printings whose price is missing or old: never checked first, then dearest first. */
function queue(db: Db) {
  const m = new Map<string, Printing & { card_id: string; day: number; usd: number }>(), old = Math.floor((Date.now() - RECHECK) / DAY);
  for (const s of db.stalls.list) for (const r of db.items(s.id)) if (r.qty > 0 && !r.proxy && !m.has(r.card_id + r.finish)) {
    const k = db.known(r.card_id), p = k && (k[1 + FINISHES.indexOf(r.finish)] as any), day = p ? p[3] : 0;
    if (day <= old) m.set(r.card_id + r.finish, { card_id: r.card_id, name: r.name, cn: r.cn, set_name: r.set_name, finish: r.finish, day, usd: k && k[0] ? usdOf({ u: k[0] } as Card, r.finish) : 0 });
  }
  return [...m.values()].sort((a, b) => a.day - b.day || b.usd - a.usd);
}
function prices(ms: number) {
  rate(); const q = queue(new Db()), p = props();
  if (!q.length) return { done: 0, left: 0 };
  if (blocked()) return { left: q.length, stopped: 'Face to Face asked for a break. Prices will pick up again later.' };
  if (!locked(() => { if (Number(p.getProperty('LEASE') || 0) > Date.now()) return false; p.setProperty('LEASE', String(Date.now() + ms + 30000)); return true; })) return { left: q.length, busy: true };
  const end = Date.now() + ms, got: Parameters<typeof savePrices>[0] = []; let stopped: string | undefined;
  try { for (const c of q) { if (Date.now() > end) break; got.push({ p: c, f: lookup(c) }); } } catch (e) { if (!(e instanceof StoreBusy)) throw e; stopped = e.message; pause(e); } finally { if (got.length) savePrices(got); p.deleteProperty('LEASE'); }
  return { done: got.length, left: q.length - got.length, stopped };
}
/** One card at one local store. Answers are kept for an hour, so a busy evening doesn't mean a busy store site. */
function storeCards(me: Person, id: string, name: string, set_name: string): StoreCard[] {
  const s = STORES.find((x) => x.id === id), n = text(name, 200), set = text(set_name, 100), c = CacheService.getScriptCache(); if (!s || !n) { no('That store isn’t on the list.'); return []; }
  const k = `st:${s.id}:${hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, normName(n) + '|' + (s.kind === 'binder' ? set.toLowerCase() : ''), Utilities.Charset.UTF_8)).slice(0, 40)}`, old = c.get(k); if (old) return JSON.parse(old);
  notDown(s); tooMany('st:' + me.id, 90, 'That’s a lot of store lookups. Wait 10 minutes, then carry on.')();
  const l = read(s, askStore(s, n, set)), j = JSON.stringify(l); if (j.length < 90000) c.put(k, j, 3600);
  return l;
}
/** The cheapest copy in stock for a few cards at once. A whole deck comes here in small batches, and it stops early rather than keep a phone waiting. */
function storeStock(me: Person, id: string, wants: any[]): (Stock | null)[] {
  const s = STORES.find((x) => x.id === id), c = CacheService.getScriptCache(), end = Date.now() + 20000, out: (Stock | null)[] = []; if (!s || !Array.isArray(wants)) { no('That store isn’t on the list.'); return []; }
  for (const v of wants.slice(0, 8)) {
    if (out.length && Date.now() > end) break;
    const w = { name: text(v?.name, 200), finish: pick(v?.finish, ['any', 'normal', 'foil'] as const, 'any'), min: pick(v?.min, CONDS, 'DMG'), set: text(v?.set, 10).toLowerCase() || undefined, cn: text(v?.cn, 12) || undefined };
    if (!w.name) { out.push(null); continue; }
    const k = `sk:${s.id}:${hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, [normName(w.name), w.finish, w.min, w.set, w.cn].join('|'), Utilities.Charset.UTF_8)).slice(0, 40)}`, old = c.get(k); if (old) { out.push(JSON.parse(old)); continue; }
    try { notDown(s); tooMany('sk:' + me.id, 300, 'That’s a lot of cards to check. Wait 10 minutes, then carry on.')(); if (out.length) Utilities.sleep(300); const h = read(s, askStock(s, w)); c.put(k, JSON.stringify(h), 3600); out.push(h); }
    catch (e) { if (out.length) break; throw e; } // hand over what's done; the next call gets the message
  }
  return out;
}
const down = (s: Store) => `${s.name}’s site isn’t answering right now. Try again in a few minutes.`;
const notDown = (s: Store) => { if (CacheService.getScriptCache().get('down:' + s.id)) no(down(s)); };
/** Fetch the pages a store lookup asks for, one at a time. */
function read<T>(s: Store, run: Generator<string, T, any>): T {
  let x = run.next(), first = true;
  try {
    while (!x.done) {
      if (!first) Utilities.sleep(300); first = false; // please keep this pause: these are small shops' ordinary pages
      const r = web(x.value), code = r.getResponseCode(); if (code !== 200 && code !== 404) throw new Error('answered ' + code);
      x = run.next(code === 404 ? null : JSON.parse(r.getContentText()));
    }
  } catch (e: any) { console.error(s.id, e && e.message); CacheService.getScriptCache().put('down:' + s.id, '1', 300); no(down(s)); }
  return x.value as T;
}
const SLOW: Record<string, (me: Person, ...a: any[]) => any> = {
  storeCards, storeStock,
  syncCards(me) {
    rate(); return details(15000, me.id); // phones give up on an answer after about a minute
  },
  syncPrices: () => prices(20000),
  quote(_me, card_id, f) {
    rate(); const db = new Db(), finish = pick(f, FINISHES, 'normal'), i = 1 + FINISHES.indexOf(finish); if (!UUID.test(card_id)) no('That card could not be found.');
    let card = db.packs.list.flatMap((p) => p.cards).find((c) => c.i === card_id); if (!card) { [card] = scryfall([card_id]); if (!card) { no('That card could not be found.'); return; } }
    let p = (db.known(card_id)?.[i] || null) as any; const now = Math.floor((Date.now() - RECHECK) / DAY);
    if ((!p || p[3] <= now) && !blocked()) try { const q = { card_id, name: card.n, cn: card.cn, set_name: card.sn, finish }, r = lookup(q); savePrices([{ p: q, f: r }]); if (r) p = [r.nm, r.pl]; } catch (e) { if (!(e instanceof StoreBusy)) throw e; pause(e); }
    return { nm: p ? p[0] : 0, pl: p ? p[1] : 0, usd: usdOf(card, finish), rate: db.rate };
  },
};

// ---------- the web app ----------
interface Call { m: string; a?: any[]; /** the version of this answer the browser already holds */ r?: string }
export function answer(body: { token?: string; calls: Call[] }) {
  let db = new Db(), me: Person | null | undefined; const calls = body.calls.slice(0, 20), rev = (talk?: boolean) => `${talk ? 'T' + props().getProperty('TREV') : props().getProperty('REV')}:${Math.floor(Date.now() / 36e5)}`;
  const person = () => (me === undefined ? (me = who(db, body.token)) : me), need = () => person() || no('Sign in first.') as never;
  const fresh = () => { db = new Db(); me = undefined; };
  const run = () => calls.map((c): any => {
    const a = Array.isArray(c.a) ? c.a : [], own = <T>(o: Record<string, T>) => (Object.prototype.hasOwnProperty.call(o, c.m) ? o[c.m] : undefined);
    try {
      const read = own(READ), write = own(WRITE), account = own(ACCOUNT), slow = own(SLOW);
      if (read) { const r = rev(read.talk); if (c.r && c.r === r) return { ok: 1, same: 1 }; return { ok: 1, r, d: read.run(db, read.open ? person() : need(), ...a) ?? null }; }
      if (write) { const d = write(db, need(), ...a); db.save(); return { ok: 1, d: d ?? null }; }
      if (account) { const d = account(db, a[0] || {}); db.save(); return { ok: 1, d }; }
      if (slow) { const p = need(); const d = slow(p, ...a); fresh(); return { ok: 1, d }; }
      return { error: 'Unknown call.' };
    } catch (e: any) {
      fresh(); // forget half-made changes
      if (!e.oops) console.error(c.m, e && e.stack);
      return { error: e.oops ? e.message : 'Something went wrong in the market’s sheet. Try again.', out: e.message === 'Sign in first.' || undefined };
    }
  });
  const res = calls.some((c) => WRITE[c.m] || ACCOUNT[c.m]) ? locked(run) : run();
  return { res };
}
const reply = (o: unknown) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
export function doPost(e: any) { try { return reply(answer(JSON.parse(e.postData.contents))); } catch (x: any) { if (!x.oops) console.error(x && x.stack); return reply({ error: x.oops ? x.message : 'Something went wrong in the market’s sheet. Try again.' }); } }
export const doGet = () => reply({ market: 'Market Square', ready: !!props().getProperty('SECRET') });

// ---------- for whoever owns the sheet ----------
const code = (n: number) => { const L = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid()); return Array.from({ length: n }, (_, i) => L[((b[i] + 256) % 256) % L.length]).join(''); };
const say = (t: string) => { console.log(t); try { SpreadsheetApp.getUi().alert(t); } catch { /* run from the editor */ } };
export function setup() {
  const p = props(); p.setProperty('SHEET', SpreadsheetApp.getActive().getId());
  if (!p.getProperty('SECRET')) p.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (p.getProperty('INVITE') == null) p.setProperty('INVITE', code(6));
  if (!p.getProperty('REV')) bump();
  locked(() => { const d = new Db(); void [d.people, d.stalls, d.piles, d.claims, d.decks, d.trades, d.wants, d.haves, d.talks, d.packs, d.shards]; });
  if (!ScriptApp.getProjectTriggers().some((t: any) => t.getHandlerFunction() === 'keepPrices')) ScriptApp.newTrigger('keepPrices').timeBased().everyHours(1).create();
  say(`Market Square is ready. Your invite code is ${p.getProperty('INVITE')}. Friends need it once, when they create an account.\n\nNext: Deploy > New deployment > Web app.`);
}
/** Runs by itself every hour. Google allows about 90 minutes of this a day. */
export const keepPrices = () => { for (const f of [() => details(60000), () => prices(180000)]) try { f(); } catch (e: any) { console.error(e && e.stack); } };
export const onOpen = () => SpreadsheetApp.getUi().createMenu('Market Square').addItem('Set up', 'setup').addItem('Show invite code', 'showInvite').addItem('New invite code', 'newInvite').addItem('Help someone who forgot their password', 'helpSignIn').addToUi();
export const showInvite = () => say(`Invite code: ${props().getProperty('INVITE') || 'none, anyone can join'}`);
export const newInvite = () => { props().setProperty('INVITE', code(6)); showInvite(); };
export function helpSignIn() {
  const ui = SpreadsheetApp.getUi(), r = ui.prompt('Who forgot their password? Type their name.'); if (r.getSelectedButton() !== ui.Button.OK) return;
  const c = code(8), n = locked(() => { const db = new Db(), p = byName(db, r.getResponseText()); if (p) { p.reset = { code: sign(p.id + c), until: Date.now() + 2 * DAY }; db.save(); } return p?.name; });
  say(n ? `Give ${n} this code: ${c}\n\nThey choose “Forgot password?” on the sign-in page and type it in. It works once, for two days.` : 'Nobody has that name.');
}
