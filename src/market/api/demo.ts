// The whole market in memory, for trying it without a backend. Follows the same rules as the database.
import { conditionValue, usdOf, type Card, type Cond } from '../lib/card';
import { allocateDecks, normName, readDeck } from '../lib/files';
import { cheapest, STORES, type StoreCard } from '../lib/stores';
import { CARDS, ROWS } from './demoData';
import * as scryfall from './scryfall';
import type { About, Alert, Claim, Deck, Found, Item, Line, MarketApi, Message, StallForm, Trade, Want, WantFinish, WantForm } from './types';

type Row = Omit<Item, 'held' | 'price' | 'value' | 'est'> & { owner: string; nm: number; in_deck: number };
type K = Omit<Claim, 'role' | 'who' | 'slug'> & { seller: string; buyer: string | null; buyer_name: string };
type T = { id: string; a: string; b: string | null; an: string; bn: string; give: Line[]; get: Line[]; cash: number; note: string; status: Trade['status']; turn: string | null; updated: string };
const RATE = 1.37, uid = () => 'x' + Math.random().toString(36).slice(2, 10), copy = <X,>(x: X): X => JSON.parse(JSON.stringify(x)), now = () => new Date().toISOString();
const total = (l: Line[]) => Math.round(l.reduce((t, x) => t + x.qty * x.value, 0) * 100) / 100;
export const DEMO_USERS = [{ id: 'mira', name: 'Mira', label: 'a shopper' }, { id: 'rowan', name: 'Rowan', label: 'a seller' }];

const soon = () => new Date(Date.now() + 14 * 864e5).toISOString();
export function createDemoApi(current: () => string | null): MarketApi {
  const cards = new Map<string, Card>(CARDS.map((c) => [c.i, c]));
  const names: Record<string, string> = { rowan: 'Rowan', mira: 'Mira', torben: 'Torben', alex: 'Alex' };
  const stalls: Record<string, StallForm & { imported_at: string | null }> = {
    rowan: { name: "Rowan's Stall", slug: 'rowan', blurb: 'Commander staples, goblins and good intentions. Pick up on Thursdays.', area: 'Riverside', crest: { shape: 'cape', pattern: 'sash', a: '#b3451a', b: '#7a2a0d', ink: '#ffffff', icon: 'flame' }, pct: 80, open: true, imported_at: now() },
    mira: { name: 'The Green Ledger', slug: 'green-ledger', blurb: 'Ramp, elves and very large dinosaurs.', area: 'Old Town', crest: { shape: 'shield', pattern: 'chevron', a: '#1f4d3a', b: '#4b6d30', ink: '#f3ead6', icon: 'tree' }, pct: 90, open: true, imported_at: now() },
    torben: { name: 'Odds and Artifacts', slug: 'odds-and-artifacts', blurb: 'If it taps, I probably have two.', area: 'North Side', crest: { shape: 'hex', pattern: 'border', a: '#23375e', b: '#c98a1b', ink: '#f3ead6', icon: 'cog' }, pct: 75, open: true, imported_at: now() },
  };
  const items: Row[] = ROWS.map(([card_id, finish, qty, nm, added], n) => {
    const c = cards.get(card_id)!, owner = n < 27 ? 'rowan' : n < 32 ? 'mira' : 'torben';
    return { id: 'i' + n, owner, card_id, name: c.n, set: c.s, set_name: c.sn, cn: c.cn, rarity: c.r, finish, cond: n % 13 === 5 ? 'LP' : 'NM', lang: 'en', qty, in_deck: 0, nm, added, checked: n % 9 !== 7 };
  });
  let wants: (WantForm & { id: string; owner: string; finish: WantFinish; min_cond: Cond; at: string })[] = [], seen = new Set<string>();
  const alerts: { id: string; want: string; kind: 'match' | 'have'; item?: string; from?: string; at: string }[] = [], RANK = ['NM', 'LP', 'MP', 'HP', 'DMG'];
  let claims: K[] = [], decks: (Deck & { owner: string })[] = [], trades: T[] = [];
  const me = () => { const u = current(); if (!u || !names[u]) throw new Error('Sign in and choose a display name first.'); return u; };
  const held = (id: string, not?: string | null) => claims.filter((k) => k.item === id && k.status === 'held' && (not === undefined || k.buyer !== not)).reduce((t, k) => t + k.qty, 0);
  const priced = (r: Row): Item => {
    if (r.proxy) return { ...r, held: held(r.id), value: 0, est: false, price: r.override ?? 0, checked: false };
    const v = r.checked ? conditionValue(r.nm, r.nm * 0.8, 0, RATE, r.cond) : conditionValue(0, 0, usdOf(cards.get(r.card_id)!, r.finish), RATE, r.cond);
    return { ...r, held: held(r.id), value: v.value, est: v.est, price: r.override ?? Math.round(v.value * stalls[r.owner].pct) / 100 };
  };
  const snap = (r: Row) => ({ card_id: r.card_id, name: r.name, set: r.set, cn: r.cn, finish: r.finish, cond: r.cond, proxy: r.proxy });
  const mine = (id: string) => { const r = items.find((x) => x.id === id && x.owner === me()); if (!r) throw new Error("That card isn't in your stall."); return r; };
  const claim = (r: Row, buyer: string | null, buyer_name: string, qty: number, price: number, status: K['status'], note = ''): K => ({ id: uid(), item: r.id, seller: r.owner, buyer, buyer_name, qty, price, est: false, status, note, card: snap(r), at: now(), updated: now(), expires: soon() });
  const find = (n: string) => items.find((r) => r.name.startsWith(n))!;
  const line = (r: Row): Line => ({ item_id: r.id, ...snap(r), qty: 1, value: priced(r).value });
  const apply = (l: Line[], owner: string, to: string | null, toName: string) => {
    for (const x of l) if (x.item_id) { const r = items.find((y) => y.id === x.item_id); if (!r || r.qty - held(r.id, to) < x.qty) throw new Error(`${x.name} isn't available any more. Change the trade and send it again.`); }
    for (const x of l) if (x.item_id) {
      const r = items.find((y) => y.id === x.item_id)!;
      claims.filter((k) => k.item === r.id && k.status === 'held' && k.buyer === to).forEach((k) => { k.status = 'cleared'; });
      r.qty -= x.qty; r.in_deck = Math.min(r.in_deck, r.qty); claims.push(claim(r, to, toName, x.qty, x.value, 'traded'));
    }
  };
  // a lived-in market to look at
  for (const [name, list] of [['Goblin aggro', 'Kiki-Jiki, Mirror Breaker\nWarren Instigator\nImpact Tremors\nCoat of Arms\nGoblin Lackey'], ['Vampires', 'Edgar Markov\nExquisite Blood\nBlood Crypt\nRoaming Throne\nSanguine Bond']]) decks.push({ id: uid(), owner: 'rowan', name, entries: readDeck(list).entries });
  Object.entries(allocateDecks(items.filter((r) => r.owner === 'rowan').map((r) => ({ ...r, value: r.nm })), decks).inDeck).forEach(([id, n]) => { items.find((r) => r.id === id)!.in_deck = n; });
  const seed = (n: string, who: string, note = '') => { const r = find(n); claims.push(claim(r, who, names[who], 1, priced(r).price, 'held', note)); };
  seed('Smothering Tithe', 'alex', 'Can grab these Thursday'); seed('Sneak Attack', 'alex', 'Can grab these Thursday'); seed('Crypt Ghast', 'torben'); seed('Mindcrank', 'alex');
  { const r = find('Mystical Tutor'); r.qty = 0; claims.push(claim(r, null, 'Someone at game night', 1, 22, 'sold')); }
  trades.push({ id: uid(), a: 'torben', b: 'rowan', an: 'Torben', bn: 'Rowan', give: [line(find('Staff of Domination')), line(find("Urza's Incubator"))], get: [line(find('Mana Confluence'))], cash: 0, note: 'Straight swap?', status: 'proposed', turn: 'rowan', updated: now() });

  // One custom proxy with a price on it, a few lines of chat, and a stall that chose its own banner.
  items.push({ ...find('Gemstone Caverns'), id: 'proxy1', proxy: true, qty: 1, in_deck: 0, override: 6 });
  { const c = cards.get(find('Yavimaya, Cradle').card_id)!; stalls.rowan.banner = { id: c.i, name: c.n, artist: c.a, y: 45 }; }
  let talks: { from: string; to: string; body: string; at: string; about?: About; read?: boolean }[] = [];
  { const r = find('Smothering Tithe'), at = (m: number) => new Date(Date.now() - m * 60000).toISOString(); talks.push({ from: 'alex', to: 'rowan', body: 'Is this one still near mint? Any whitening on the back?', at: at(95), read: true, about: { ...snap(r), slug: 'rowan', item: r.id } }, { from: 'rowan', to: 'alex', body: 'Pack to sleeve. I can send a photo tonight.', at: at(80), read: true }, { from: 'alex', to: 'rowan', body: 'Perfect. See you Thursday, I also have the Mindcrank in my basket.', at: at(12) }); }
  const want = (owner: string, n: string, o: Partial<WantForm> = {}) => wants.push({ id: uid(), owner, name: cards.get(find(n).card_id)!.n, card_id: find(n).card_id, finish: 'any', min_cond: 'DMG', at: now(), ...o });
  want('rowan', 'Neheb', { max_price: 20, note: 'For the big red deck' }); want('rowan', 'Mindcrank'); want('mira', 'Gamble'); want('mira', 'Sneak Attack', { min_cond: 'LP' }); want('alex', 'Land Tax', { note: 'Any printing is fine' }); want('torben', 'Exquisite Blood', { max_price: 50 });
  const covers = (w: (typeof wants)[number], r: Pick<Row, 'name' | 'set' | 'cn' | 'finish' | 'cond' | 'proxy'>) => normName(r.name) === normName(w.name) && !r.proxy && (!w.set || (w.set === r.set && (!w.cn || w.cn === r.cn))) && (w.finish === 'any' || (w.finish === 'normal') === (r.finish === 'normal')) && RANK.indexOf(r.cond) <= RANK.indexOf(w.min_cond), fits = (w: (typeof wants)[number], r: Row) => r.qty > 0 && covers(w, r);
  const keepIso = new Set<string>(), chosen = new Map<string, string[]>(), settled = new Map<string, { w: (typeof wants)[number]; n: number }[]>();
  /** Someone got n copies, so take that many off their ISO list. */
  const settle = (u: string | null, card: Parameters<typeof covers>[1], n: number) => {
    if (!u || keepIso.has(u)) return [];
    return wants.filter((w) => w.owner === u && covers(w, card)).sort((a, b) => Number(!!b.set) - Number(!!a.set)).flatMap((w) => { const k = Math.min(n, w.qty || 1); if (!k) return []; n -= k; const was = { ...w }; if (k === (w.qty || 1)) wants = wants.filter((x) => x !== w); else w.qty = (w.qty || 1) - k; return [{ w: was, n: k }]; });
  };
  const listing = (r: Row): Found => ({ ...priced(r), slug: stalls[r.owner].slug, stall: stalls[r.owner].name, area: stalls[r.owner].area || undefined, crest: stalls[r.owner].crest, mine: r.owner === current(), dibs_by: [...new Set(claims.filter((c) => c.item === r.id && c.status === 'held').map((c) => c.buyer_name))].join(', ') || undefined });
  const open = (r: Row) => !r.hidden && stalls[r.owner]?.open && r.qty > r.in_deck + held(r.id);

  const api: MarketApi = {
    async search(q) {
      const k = normName(q); if (k.length < 2) return [];
      const l = items.filter((r) => r.qty > 0 && !r.hidden && stalls[r.owner]?.open && normName(r.name).includes(k)).map(listing);
      return copy(l.sort((a, b) => Number(normName(b.name) === k) - Number(normName(a.name) === k) || a.name.localeCompare(b.name) || Number(!!a.proxy) - Number(!!b.proxy) || a.value - b.value));
    },
    async shop(l) { const w = new Set(l.map(normName)); return copy(items.filter((r) => r.owner !== current() && r.qty > 0 && !r.hidden && stalls[r.owner]?.open && w.has(normName(r.name))).map(listing)); },
    async storeCards(id, name) { // made-up shelves, so the screen can be tried offline
      const s = STORES.find((x) => x.id === id)!; if (s.link_only) return []; const l = [...new Map(items.filter((r) => normName(r.name) === normName(name) && !r.proxy).map((r) => [r.card_id + r.finish, r])).values()], cut = { house: 1.12, stronghold: 0.98 }[id] || 1; await new Promise((r) => setTimeout(r, 350));
      return l.map((r): StoreCard => { const c = cards.get(r.card_id)!, nm = Math.round((r.nm || usdOf(c, r.finish) * RATE) * 100) / 100, p = Math.round(nm * cut * 10) / 10; return { set_name: c.sn, note: '', finish: r.finish, url: `https://${s.host}/`, card_id: r.card_id, set: c.s, cn: c.cn, buy: s.pays && nm >= 1 ? Math.round(nm * 0.65) : undefined, bulk: (s.pays && nm < 1) || undefined, shelf: (id.length + Math.round(nm)) % 3 ? [['NM', p, 2], ['LP', Math.round(p * 9) / 10, 1]] : [] }; });
    },
    async storeStock(id, l) { await new Promise((r) => setTimeout(r, 500)); return l.map((w) => { const c = [...cards.values()].find((x) => normName(x.n) === normName(w.name)), n = w.name.length + id.length; if (!c || STORES.find((s) => s.id === id)!.link_only || n % 3 === 0) return null; const p = Math.round(Math.max(0.5, usdOf(c, 'normal') * RATE) * (id === 'house' ? 112 : 104)) / 100; return cheapest([{ set_name: c.sn, note: '', finish: 'normal', url: `https://${STORES.find((s) => s.id === id)!.host}/`, set: c.s, cn: c.cn, shelf: [['NM', p, 1], ['LP', Math.round(p * 90) / 100]] }], w); }); },
    board: async () => { const u = current(); return copy(wants.map((w): Want => ({ ...w, qty: w.qty || 1, max_price: w.max_price ?? undefined, who: names[w.owner], who_id: w.owner, mine: w.owner === u, have: (u && w.owner !== u && items.filter((r) => r.owner === u && fits(w, r)).reduce((t, r) => t + r.qty, 0)) || undefined, told: alerts.some((a) => a.want === w.id && a.from === u) })).sort((a, b) => Number(b.mine) - Number(a.mine) || (a.at < b.at ? 1 : -1))); },
    async saveWants(l) { const u = me(); for (const x of l) { const i = wants.findIndex((w) => w.owner === u && normName(w.name) === normName(x.name) && (w.set || '') === (x.set || '') && (w.cn || '') === (x.cn || '')), w = { ...x, id: i < 0 ? uid() : wants[i].id, owner: u, finish: x.finish || 'any', min_cond: x.min_cond || 'DMG', at: now() } as const; if (i < 0) wants.push(w); else wants[i] = w; } },
    async deleteWant(id) { wants = wants.filter((w) => w.id !== id); },
    async have(id) { const u = me(); if (!alerts.some((a) => a.want === id && a.from === u)) alerts.push({ id: uid(), want: id, kind: 'have', from: u, at: now() }); },
    async alerts() {
      const u = me();
      for (const w of wants) if (w.owner === u) for (const r of items) if (r.owner !== u && open(r) && fits(w, r) && (!w.max_price || priced(r).price <= w.max_price) && !alerts.some((a) => a.want === w.id && a.item === r.id)) alerts.push({ id: uid(), want: w.id, kind: 'match', item: r.id, at: now() });
      return copy(alerts.flatMap((a): Alert[] => { const w = wants.find((x) => x.id === a.want && x.owner === u); if (!w) return []; const r = items.find((x) => x.id === a.item), p = r && priced(r), o = r?.owner || a.from!; return [{ id: a.id, kind: a.kind, want_id: w.id, name: w.name, at: a.at, unseen: !seen.has(a.id), who: names[o], who_id: o, slug: stalls[o]?.open ? stalls[o].slug : undefined, stall: stalls[o]?.name, item: r?.id, card_id: r?.card_id || w.card_id, set: r?.set, cn: r?.cn, finish: r?.finish, cond: r?.cond, est: p?.est, price: p?.price, gone: r && !open(r) }]; }).reverse());
    },
    async seenAlerts() { alerts.forEach((a) => seen.add(a.id)); },
    async artFor(l) { try { return await scryfall.artFor(l); } catch { return new Map([...cards.values()].map((c) => [normName(c.n), c.i])); } },
    row: async () => Object.entries(stalls).filter(([, s]) => s.open).map(([o, s]) => { const l = items.filter((r) => r.owner === o && r.qty > 0 && !r.hidden).map(priced), best = l.filter((r, i) => r.qty > (r.in_deck || 0) + (r.held || 0) && l.findIndex((x) => x.card_id === r.card_id) === i).sort((a, b) => b.value - a.value).slice(0, 30); return { banner: s.banner, slug: s.slug, name: s.name, blurb: s.blurb, area: s.area, crest: s.crest, pct: s.pct, owner: names[o], cards: l.reduce((t, r) => t + r.qty, 0), top: best.map((r) => r.card_id), items: best.map((r) => r.id) }; }).sort((a, b) => b.cards - a.cards),
    async stall(slug) {
      const e = Object.entries(stalls).find(([, s]) => s.slug === slug); if (!e) return null;
      const [o, s] = e, own = o === current(); if (!own && !s.open) return null;
      return copy({ stall: { ...s, owner: names[o], owner_id: o, mine: own }, items: items.filter((r) => r.owner === o && r.qty > 0 && (own || !r.hidden)).map(priced), dibs: claims.filter((k) => k.seller === o && k.status === 'held').map((k) => ({ item: k.item!, qty: k.qty, who: k.buyer_name })) });
    },
    cards: async () => cards,
    me: async () => { const u = current(); return { name: (u && names[u]) || null, slug: (u && stalls[u]?.slug) || null, iso_auto: !!u && !keepIso.has(u), stores: u ? chosen.get(u) : undefined }; },
    async saveSettings(x) { const u = me(); if (x.iso_auto) keepIso.delete(u); else if (x.iso_auto === false) keepIso.add(u); if (x.stores) chosen.set(u, x.stores); },
    async saveName(n) { names[current()!] = n; },
    async saveStall(f) { const u = me(); if (Object.entries(stalls).some(([o, s]) => o !== u && s.slug === f.slug)) throw new Error('That stall address is taken. Try another.'); stalls[u] = { ...f, banner: f.banner === undefined ? stalls[u]?.banner : f.banner, imported_at: stalls[u]?.imported_at ?? null }; },
    async importItems(rows, keepSold) {
      const u = me(); let kept = 0; const seen = new Set<Row>();
      for (const x of rows) {
        const c: Card = cards.get(x.card_id) || ({ i: x.card_id, n: x.name, m: '', v: 0, t: '', x: '', c: '', d: '', kw: [], p: '', tf: '', ly: '', r: x.rarity, s: x.set, sn: x.set_name, st: '', cn: x.cn, y: '', a: '', lg: [], bn: [], u: [0, 0, 0], bd: '', fr: '', fx: [], pr: '', er: 0, lay: '' } as Card);
        cards.set(c.i, c);
        let r = items.find((y) => y.owner === u && y.card_id === x.card_id && y.finish === x.finish && y.lang === x.lang && !!y.proxy === x.proxy), qty = x.qty;
        if (!r) items.push((r = { id: uid(), owner: u, card_id: x.card_id, name: x.name, set: x.set, set_name: x.set_name, cn: x.cn, rarity: x.rarity, finish: x.finish, cond: x.cond, lang: x.lang, proxy: x.proxy || undefined, signed: x.signed || undefined, altered: x.altered || undefined, misprint: x.misprint || undefined, qty: 0, in_deck: 0, nm: 0, added: x.added || undefined }));
        else if (seen.has(r)) qty += r.qty;
        else { const sold = claims.filter((k) => k.item === r!.id && (k.status === 'sold' || k.status === 'traded')).reduce((t, k) => t + k.qty, 0); if (keepSold && sold && qty > r.qty) { const a = Math.min(sold, qty - r.qty); qty -= a; kept += a; } }
        r.qty = qty; seen.add(r);
      }
      for (const r of items) if (r.owner === u && !seen.has(r)) r.qty = 0;
      stalls[u].imported_at = now();
      const l = items.filter((r) => r.owner === u && r.qty > 0);
      return { rows: l.length, cards: l.reduce((t, r) => t + r.qty, 0), kept_sold: kept };
    },
    async syncCards() { // works in the demo too when Scryfall can be reached
      const need = [...cards.values()].filter((c) => !c.t).slice(0, 75);
      if (!need.length) return { done: 0, left: 0 };
      try {
        const got = await scryfall.collection(need.map((c) => c.i)); for (const c of got) cards.set(c.i, c);
        if (got.length) return { done: got.length, left: [...cards.values()].filter((c) => !c.t).length };
      } catch { /* offline */ }
      return { done: 0, left: 0 };
    },
    syncPrices: async () => ({ left: 0, stopped: 'Live Face to Face prices start once the backend is set up.' }),
    async setCondition(id, cond, n) { const r = mine(id); if (n >= r.qty) { r.cond = cond; return; } if (n > r.qty - held(id)) throw new Error("Copies with dibs on them can't be split off."); r.qty -= n; r.in_deck = Math.min(r.in_deck, r.qty); items.push({ ...r, id: uid(), cond, qty: n, in_deck: 0 }); },
    async setItem(id, p) { const r = mine(id); if ('hidden' in p) r.hidden = p.hidden || undefined; if ('proxy' in p) { r.proxy = p.proxy || undefined; claims.filter((k) => k.item === id && k.status === 'held').forEach((k) => { k.card.proxy = r.proxy; }); } if ('price_override' in p) r.override = p.price_override ?? undefined; },
    async sell(id, q, buyer, price) { const r = mine(id), f = r.qty - held(id); if (q < 1 || q > f) throw new Error(`Only ${f} free to sell. Clear or sell the dibs first.`); claims.push(claim(r, null, buyer, q, price, 'sold')); r.qty -= q; r.in_deck = Math.min(r.in_deck, r.qty); },
    async dibs(want, note) {
      const u = me(); let placed = 0; const short: any[] = [];
      for (const w of want) {
        const r = items.find((x) => x.id === w.id); if (r?.owner === u) throw new Error("You can't call dibs on your own cards.");
        const n = r && !r.hidden ? Math.max(0, Math.min(w.qty, r.qty - r.in_deck - held(r.id))) : 0;
        if (n) { const p = priced(r!); claims.push({ ...claim(r!, u, names[u], n, p.price, 'held', note), est: !!p.est }); placed += n; }
        if (n < w.qty) short.push({ name: r?.name || 'A card that is gone', want: w.qty, got: n });
      }
      return { placed, short };
    },
    claims: async () => { const u = me(); return copy(claims.filter((k) => k.seller === u || k.buyer === u).map((k): Claim => { const r = items.find((x) => x.id === k.item); return { ...k, role: k.seller === u ? 'seller' : 'buyer', who: k.seller === u ? k.buyer_name || 'Someone' : names[k.seller], who_id: k.seller === u ? k.buyer : k.seller, slug: stalls[k.seller]?.slug ?? null, area: stalls[k.seller]?.area, short: k.seller === u && k.status === 'held' && (!r || r.qty - r.in_deck < held(r.id)) }; }).sort((a, b) => (a.updated < b.updated ? 1 : -1))); },
    async setClaims(ids, s) { const u = me(); for (const k of claims) if (ids.includes(k.id)) { const r = items.find((x) => x.id === k.item); if (s === 'cancelled' ? k.buyer !== u || k.status !== 'held' : k.seller !== u) continue; if (s === 'sold') settled.set(k.id, settle(k.buyer, k.card, k.qty)); else if (k.status === 'sold') { for (const { w, n } of settled.get(k.id) || []) { const o = wants.find((x) => x.id === w.id); if (o) o.qty = (o.qty || 1) + n; else wants.push({ ...w, qty: n }); } settled.delete(k.id); } if (s === 'sold' && r) { r.qty -= k.qty; r.in_deck = Math.min(r.in_deck, r.qty); } if (k.status === 'sold' && r) r.qty += k.qty; k.status = s === 'held' && !k.buyer ? 'cleared' : s; if (s === 'held') k.expires = soon(); k.updated = now(); } },
    async setClaimPrice(id, price) { const k = claims.find((x) => x.id === id && x.seller === me()); if (!k) throw new Error('Those dibs are gone.'); const was = k.was ?? k.price; k.price = price; k.was = was === price ? undefined : was; k.est = false; },
    async threads() { const u = me(), by = new Map<string, typeof talks>(); for (const t of talks) if (t.from === u || t.to === u) { const o = t.from === u ? t.to : t.from; by.set(o, [...(by.get(o) || []), t]); } return [...by].map(([id, l]) => { const x = l[l.length - 1]; return { id, who: names[id], slug: stalls[id]?.open ? stalls[id].slug : undefined, last: x.body, at: x.at, mine: x.from === u, unread: l.filter((t) => t.to === u && !t.read).length }; }).sort((a, b) => (a.at < b.at ? 1 : -1)); },
    async messages(o) { const u = me(); if (!names[o] || o === u) throw new Error("That person isn't here any more."); return copy({ who: names[o], slug: stalls[o]?.open ? stalls[o].slug : undefined, list: talks.filter((t) => (t.from === u && t.to === o) || (t.from === o && t.to === u)).map((t, i): Message => ({ id: String(i), mine: t.from === u, body: t.body, at: t.at, about: t.about })) }); },
    async send(o, body, about) { const u = me(); if (!body.trim()) throw new Error('Write something first.'); talks.push({ from: u, to: o, body: body.trim().slice(0, 1000), at: now(), about }); },
    async readThread(o) { const u = me(); talks.forEach((t) => { if (t.from === o && t.to === u) t.read = true; }); },
    decks: async () => copy(decks.filter((d) => d.owner === me())),
    async saveDeck(d) { const u = me(); if (decks.some((x) => x.owner === u && x.id !== d.id && x.name === d.name)) throw new Error(`You already have a deck called ${d.name}.`); const x = decks.find((y) => y.id === d.id); if (x) Object.assign(x, d); else decks.push({ ...d, id: uid(), owner: u }); },
    async deleteDeck(id) { decks = decks.filter((d) => d.id !== id); },
    async saveInDeck(m) { const u = me(); for (const r of items) if (r.owner === u) r.in_deck = Math.min(r.qty, m[r.id] || 0); },
    people: async (q) => Object.entries(names).filter(([id, n]) => id !== current() && n.toLowerCase().startsWith(q.toLowerCase())).map(([id, name]) => ({ id, name, slug: stalls[id]?.open ? stalls[id].slug : undefined })),
    trades: async () => { const u = me(); return copy(trades.filter((t) => t.a === u || t.b === u).map((t): Trade => { const m = t.a === u, give = m ? t.give : t.get, get = m ? t.get : t.give; return { id: t.id, partner_id: m ? t.b : t.a, partner: m ? t.bn : t.an, give, get, give_total: total(give), get_total: total(get), cash: m ? t.cash : -t.cash || 0, note: t.note, status: t.status, my_turn: t.turn === u, updated: t.updated }; }).sort((a, b) => (a.updated < b.updated ? 1 : -1))); },
    async saveTrade(x) {
      const u = me(), old = trades.find((t) => t.id === x.id);
      if (!x.give.length && !x.get.length) throw new Error('Add at least one card.');
      if (old) { const m = old.a === u; Object.assign(old, { give: m ? x.give : x.get, get: m ? x.get : x.give, cash: m ? x.cash : -x.cash, note: x.note, turn: m ? old.b : old.a, updated: now() }); return; }
      if (!x.partner_id) { apply(x.give, u, null, x.partner); x.get.forEach((l) => settle(u, l, l.qty)); }
      trades.push({ id: uid(), a: u, b: x.partner_id, an: names[u], bn: x.partner, give: x.give, get: x.get, cash: x.cash, note: x.note, status: x.partner_id ? 'proposed' : 'done', turn: x.partner_id, updated: now() });
    },
    async answerTrade(id, yes) { const u = me(), t = trades.find((x) => x.id === id)!; if (yes) { apply(t.give, t.a, t.b, t.bn); apply(t.get, t.b!, t.a, t.an); t.give.forEach((l) => settle(t.b, l, l.qty)); t.get.forEach((l) => settle(t.a, l, l.qty)); t.status = 'done'; } else t.status = t.turn === u ? 'declined' : 'cancelled'; t.turn = null; t.updated = now(); },
    async suggest(q) { try { return await scryfall.suggest(q); } catch { return [...cards.values()].map((c) => c.n).filter((n) => n.toLowerCase().includes(q.toLowerCase())).slice(0, 8); } },
    async printings(n) { try { return await scryfall.printings(n); } catch { return [...cards.values()].filter((c) => normName(c.n) === normName(n)); } },
    quote: async (c, f) => ({ nm: 0, pl: 0, usd: usdOf(c, f), rate: RATE }),
  };
  return api;
}
