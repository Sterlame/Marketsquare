import { readFileSync, existsSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { allocateDecks, readCollection, readDeck, type Copy } from '../src/market/lib/files';
import { compactCard, conditionValue } from '../src/market/lib/card';
import { compile, QueryError, type Entry } from '../src/market/lib/search';
import { needsOf, planShop, SHOP } from '../src/market/lib/shop';
import { askStock, askStore, fromBinder, fromConduct, offer, samePrinting, STORES } from '../src/market/lib/stores';
import type { Found } from '../src/market/api/types';
import { fromProduct, fromSearch, productHandle, slug } from '../supabase/functions/market-sync/f2f';

const HEAD = 'Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,ManaBox ID,Scryfall ID,Purchase price,Misprint,Altered,Signed,Condition,Language,Proxy,Purchase price currency,Added\n';
const ID = '5358b87a-1a29-426d-b165-40c97da2c14d';
it('the worker uses the same card code as the app', () => expect(readFileSync('supabase/functions/market-sync/card.ts', 'utf8')).toBe(readFileSync('src/market/lib/card.ts', 'utf8')));
it('and the same store code', () => expect(readFileSync('supabase/functions/market-sync/stores.ts', 'utf8')).toBe(readFileSync('src/market/lib/stores.ts', 'utf8')));

describe('files', () => {
  it('reads a ManaBox export', () => {
    const r = readCollection(HEAD + `"Anowon, the Ruin Thief",ZNC,Zendikar Rising Commander,1,foil,mythic,2,54726,${ID},0.66,false,false,true,light_played,ja,true,CAD,2026-11-25T05:19:54.670Z\nBad,X,X,1,normal,rare,1,1,nope,1,,,,near_mint,en,false,CAD,\n`);
    expect(r.rows[0]).toMatchObject({ name: 'Anowon, the Ruin Thief', set: 'znc', cn: '1', finish: 'foil', qty: 2, signed: true, altered: false, proxy: true, cond: 'LP', lang: 'ja' });
    expect(r.bad).toEqual(['Bad']);
    expect(() => readCollection('hello')).toThrow(/ManaBox/);
  });
  const real = process.env.REAL_CSV || '';
  it.runIf(existsSync(real))('reads a real collection in full', () => {
    const r = readCollection(readFileSync(real, 'utf8'));
    console.log('real file:', r.rows.length, 'rows', r.rows.reduce((t, x) => t + x.qty, 0), 'cards', r.bad.length, 'bad', r.rows.filter((x) => x.proxy).length, 'proxy');
    expect(r.bad).toEqual([]);
    const items = r.rows.map((x, i) => ({ id: String(i), name: x.name, set: x.set, cn: x.cn, finish: x.finish, qty: x.qty, proxy: x.proxy }));
    const t = Date.now(), a = allocateDecks(items, Array.from({ length: 12 }, (_, k) => ({ id: 'd' + k, name: 'D' + k, entries: items.slice(k * 100, k * 100 + 100).map((x) => ({ q: 1, n: x.name, s: x.set, cn: x.cn, f: x.finish })) })));
    console.log('12 decks tagged in', Date.now() - t, 'ms'); expect(Object.values(a.found)).toEqual(Array(12).fill(100));
  });
  it('reads decklists', () => {
    const r = readDeck('// COMMANDER\n1 Saruman, the White Hand (LTR) 230 *F*\n\nDeck\n1x Fire // Ice\n10 Island\nSol Ring\n1 Kediss, Emberclaw Familiar (CMR) 573 *E*\n1 +2 Mace (AFR) 1\nSB: 1 Pyroblast\n1 Bolt (PLST) CMR-395\nMaybeboard\n1 Black Lotus');
    expect(r.entries.map((e) => [e.q, e.n, e.s, e.cn, e.f].join('|'))).toEqual(['1|Saruman, the White Hand|ltr|230|foil', '1|Fire // Ice|||normal', '10|Island|||normal', '1|Sol Ring|||normal', '1|Kediss, Emberclaw Familiar|cmr|573|etched', '1|+2 Mace|afr|1|normal', '1|Pyroblast|||normal', '1|Bolt|plst|CMR-395|normal']);
  });
});
describe('deck tags', () => {
  const c = (id: string, name: string, qty: number, o: Partial<Copy> = {}): Copy => ({ id, name, set: 'pcy', cn: '45', finish: 'normal', qty, ...o }), d = (id: string, ...e: any[]) => ({ id, name: id, entries: e.map((x) => ({ q: 1, s: '', cn: '', f: 'normal' as const, ...x })) });
  it('claims exact printings first, never more than you own', () => {
    const a = allocateDecks([c('x', 'Sol Ring', 1, { set: 'c21', cn: '263' }), c('y', 'Sol Ring', 1, { set: 'lea', cn: '270', value: 900 })], [d('loose', { n: 'sol ring' }), d('exact', { n: 'Sol Ring', s: 'lea', cn: '270' }), d('third', { n: 'Sol Ring' })]);
    expect(a.where).toEqual({ y: ['exact'], x: ['loose'] }); expect(a.missing.third).toEqual([{ q: 1, n: 'Sol Ring' }]);
  });
  it('uses a proxy before a real copy, and undibbed copies before dibbed ones', () => {
    expect(allocateDecks([c('real', 'Mana Crypt', 1, { value: 300 }), c('fake', 'Mana Crypt', 1, { proxy: true })], [d('a', { n: 'Mana Crypt' })]).inDeck).toEqual({ fake: 1 });
    expect(allocateDecks([c('x', 'Opt', 1, { held: 1, value: 9 }), c('y', 'Opt', 1)], [d('a', { n: 'Opt' })]).inDeck).toEqual({ y: 1 });
  });
  it('matches double-faced cards by front name', () => expect(allocateDecks([c('x', 'Delver of Secrets // Insectile Aberration', 1)], [d('a', { n: 'Delver of Secrets' })]).inDeck).toEqual({ x: 1 }));
});
describe('Face to Face', () => {
  const H = (name: string, cn: string, set_name: string, finish: any) => productHandle({ name, cn, set_name, finish });
  it('builds real product addresses', () => expect([H('Rhystic Study', '45', 'Prophecy', 'normal'), H('Sol Ring', '2', 'Foundations Commander', 'foil'), H('+2 Mace', '1', 'Adventures in the Forgotten Realms', 'foil'), H('Kediss, Emberclaw Familiar', '573', 'Commander Legends', 'etched'), H('Delver of Secrets // Insectile Aberration', '51', 'Innistrad', 'normal'), H('Counterspell', 'CMR-395', 'The List', 'normal'), H('Rilsa Rael, Kingpin', '550', "Commander Legends: Battle for Baldur's Gate", 'etched')])
    .toEqual(['rhystic-study-45-prophecy-non-foil', 'sol-ring-2-foundations-commander-foil', '2-mace-1-adventures-in-the-forgotten-realms-foil', 'kediss-emberclaw-familiar-573-commander-legends-etched-foil', 'delver-of-secrets-insectile-aberration-51-innistrad-non-foil', 'counterspell-cmr-395-the-list-non-foil', 'rilsa-rael-kingpin-550-commander-legends-battle-for-baldurs-gate-etched-foil']));
  it('picks the right printing from search, or none', () => {
    const P = (title: string, lo: string, hi: string) => ({ vendor: 'Magic', title, price_min: lo, price_max: hi, handle: slug(title) });
    const L = [P('Lightning Bolt [0083] [Full Art] [Mountain, Go] [Secret Lair Drop] [Foil]', '7.99', '9.99'), P('Hadoken - Lightning Bolt [0675] [Borderless] [Street Fighter] [Secret Lair Drop] [Non-Foil]', '8.24', '10.99'), P('Delver of Secrets // Insectile Aberration [47] [Innistrad: Double Feature] [Foil]', '7.19', '8.99'), P('Delver of Secrets // Insectile Aberration [47] [Innistrad: Midnight Hunt] [Foil]', '1', '2')];
    const g = (name: string, cn: string, set_name: string, finish: any) => fromSearch(L, { name, cn, set_name, finish })?.nm ?? null;
    expect([g('Lightning Bolt', '83', 'Secret Lair Drop', 'foil'), g('Lightning Bolt', '83', 'Secret Lair Drop', 'normal'), g('Lightning Bolt', '675', 'Secret Lair Drop', 'normal'), g('Delver of Secrets // Insectile Aberration', '47', 'Innistrad: Midnight Hunt', 'foil'), g('Lightning Bolt', '83', 'Magic 2010', 'foil')]).toEqual([9.99, null, 10.99, 2, null]);
  });
  it('reads a product and steps prices down by condition', () => {
    expect(fromProduct({ vendor: 'Magic', handle: 'h', variants: [{ title: 'NM', price: 10999 }, { title: 'PL', price: 8799 }] })).toEqual({ nm: 109.99, pl: 87.99, handle: 'h' });
    expect((['NM', 'LP', 'MP', 'HP', 'DMG'] as const).map((c) => conditionValue(100, 80, 0, 1.37, c).value)).toEqual([100, 80, 68, 52, 32]);
    expect(conditionValue(0, 0, 10, 1.37, 'NM')).toEqual({ value: 13.7, est: true });
  });
});
describe('search', () => {
  const S = (o: any) => compactCard({ id: 'x', name: 'X', cmc: 0, type_line: '', oracle_text: '', colors: [], color_identity: [], rarity: 'common', set: 'abc', set_name: 'Alpha Beta', collector_number: '1', released_at: '2020-01-01', artist: '', image_uris: {}, ...o });
  const E = (c: any, o: any = {}): Entry => ({ c, r: { qty: 1, finish: 'normal', cond: 'NM', lang: 'en', value: 5 }, cad: 5, free: 1, used: 0, taken: 0, ...o });
  const cards = [
    E(S({ name: 'Krenko, Mob Boss', cmc: 4, mana_cost: '{2}{R}{R}', type_line: 'Legendary Creature — Goblin', colors: ['R'], color_identity: ['R'], power: '3', toughness: '3', rarity: 'rare', legalities: { commander: 'legal' }, oracle_text: 'Create goblins.' })),
    E(S({ name: 'Baleful Strix', cmc: 2, mana_cost: '{U}{B}', type_line: 'Artifact Creature — Bird', colors: ['U', 'B'], color_identity: ['U', 'B'], power: '1', toughness: '1', keywords: ['Flying'], oracle_text: 'Draw a card.' }), { cad: 2, free: 0, used: 1, r: { qty: 1, finish: 'foil', cond: 'LP', lang: 'en', value: 2 } }),
    E(S({ name: 'Sol Ring', cmc: 1, mana_cost: '{1}', type_line: 'Artifact', rarity: 'uncommon', set: 'c21', set_name: 'Commander 2021' })),
    E(S({ name: 'Delver of Secrets // Insectile Aberration', image_uris: undefined, cmc: 1, color_identity: ['U'], colors: undefined, type_line: 'Creature // Creature', oracle_text: undefined, card_faces: [{ colors: ['U'], oracle_text: 'Look at the top card.', mana_cost: '{U}', power: '1', toughness: '1', image_uris: {} }, { colors: ['U'], oracle_text: 'Flying', power: '3', toughness: '2', image_uris: {} }] })),
  ];
  const q = (s: string) => { const f = compile(s); return cards.map((c, i) => (f(c) ? i : '')).join(''); };
  it.each(Object.entries({ '': '0123', krenko: '0', '"mob boss"': '0', 't:goblin or t:bird': '01', '(t:goblin or t:bird) mv<=2': '1', '-(t:goblin or t:bird)': '23', 't:artifact -t:creature': '2', 'c:u': '13', 'c=u': '3', 'c<=u': '23', 'c:c': '2', 'id<=dimir': '123', 'c:m': '1', 'pow>=3': '0', 'mv=1': '23', 'r>=rare': '0', 's:c21': '2', 'set="c21"': '2', 'cad<5': '1', 'is:free': '023', 'is:indeck': '1', 'is:commander': '0', 'kw:flying': '1', 'o:"draw a card"': '1', 'is:dfc': '3', 'm:{r}{r}': '0', 'cond:lp': '1', 'cond:nm is:nonfoil': '023', 'is:foil': '1', 'year>=2021': '' }))('%s', (s, want) => expect(q(s)).toBe(want));
  it('explains mistakes and survives half-typed searches', () => {
    for (const b of ['mv:abc', 'c:xyz', 'foo:bar', 'is:nope']) expect(() => compile(b)).toThrow(QueryError);
    for (const b of ['(', ')', '-', 'or', '"', 't:', '(t:goblin', 'c>=', 'o:/[/']) try { compile(b)(cards[0]); } catch (e) { expect(e).toBeInstanceOf(QueryError); }
  });
});

describe('shopping a list', () => {
  const F = (id: string, name: string, slug: string, price: number, o: Partial<Found> = {}): Found => ({ id, card_id: id, name, set: 'tst', set_name: 'Test', cn: '1', rarity: 'rare', finish: 'normal', cond: 'NM', lang: 'en', qty: 1, value: price, price, slug, stall: slug, crest: {} as any, ...o });
  const plan = (text: string, f: Found[], o = {}, c = {}, own?: Map<string, number>) => { const p = { ...SHOP, ...o }, n = needsOf(readDeck(text).entries, p, own), r = planShop(n.needs, f, p, c); return { ...n, take: r.picks.map((x) => `${x.q} ${x.f.id}`).sort(), miss: r.misses.map((x) => `${x.q} ${x.need.name}: ${x.why}`) }; };
  const l = [F('a1', 'Opt', 'ann', 2), F('b1', 'Opt', 'bob', 1, { qty: 3 }), F('a2', 'Gamble', 'ann', 9), F('c1', 'Gamble', 'cat', 8, { cond: 'HP' }), F('b2', 'Fire // Ice', 'bob', 3, { held: 1 }), F('c2', 'Land Tax', 'cat', 5, { proxy: true })];
  it('takes the cheapest copies, across stalls', () => expect(plan('4 Opt\n1 Gamble', l).take).toEqual(['1 a1', '1 c1', '3 b1']));
  it('says why something is missing', () => expect(plan('5 Opt\nfire\nLand Tax\nBlack Lotus\n9 Island', l)).toMatchObject({ basics: 9, miss: ['1 Opt: taken', '1 fire: taken', '1 Land Tax: choice', '1 Black Lotus: none'] }));
  it('follows the options', () => { expect(plan('Gamble', l, { min_cond: 'LP' }).take).toEqual(['1 a2']); expect(plan('Land Tax', l, { proxies: true }).take).toEqual(['1 c2']); expect(plan('Opt', l, { finish: 'foil' }).miss).toEqual(['1 Opt: choice']); });
  it('fewest stalls', () => expect(plan('1 Opt\n1 Gamble', l, { by: 'stalls' }).take).toEqual(['1 a1', '1 a2']));
  it('exact printings only when asked', () => { const x = [F('x', 'Opt', 'ann', 1), F('y', 'Opt', 'bob', 4, { set: 'xln', cn: '065', finish: 'foil' })]; expect(plan('1 Opt (XLN) 65 *F*', x).take).toEqual(['1 x']); expect(plan('1 Opt (XLN) 65 *F*', x, { exact: true }).take).toEqual(['1 y']); });
  it('leaves out what you own, and what you wave off', () => { expect(plan('3 Opt', l, {}, {}, new Map([['opt', 2]]))).toMatchObject({ owned: 2, take: ['1 b1'] }); expect(plan('1 Opt\n1 Gamble', l, {}, { opt: { off: true }, gamble: { id: 'a2' } }).take).toEqual(['1 a2']); });
  it('never promises a copy twice', () => expect(plan('2 Opt (TST) 1\n3 Opt', l, { exact: true })).toMatchObject({ take: ['1 a1', '1 b1', '2 b1'], miss: ['1 Opt: taken'] }));
});

describe('local stores', () => {
  const [bastion, house, hold] = STORES, tithe = { card_id: '7af082fa-86a3-4f7b-966d-2be1f1d0c0bc', set: 'rna', cn: '22', set_name: 'Ravnica Allegiance', finish: 'normal' as const };
  const x = (o: object) => ({ inventoryID: 59899, categoryName: 'Ravnica Allegiance', inventoryName: 'Smothering Tithe', image: 'magic_singles/rna/7af082fa-86a3-4f7b-966d-2be1f1d0c0bc_1584830010.jpg', productTypeID: 1, buyPrice: 65, isBulk: 0, buyCPM: 0, filterFields: { Finish: 'Regular', Language: 'English' }, variants: [{ price: 85.5, quantity: 0, name: 'NM/Mint' }, { price: 59.85, quantity: 2, name: 'Sleeve Playable' }], ...o });
  const feed = [x({}), x({ inventoryID: 59900, inventoryName: 'Smothering Tithe - Foil', buyPrice: 60, filterFields: { Finish: 'Foil', Language: 'English' } }), x({ inventoryName: 'Smothering Tithe - Foil Etched', image: 'own.jpg', filterFields: { Finish: 'Foil' }, buyPrice: 0.05, isBulk: 1 }), x({ inventoryName: 'Smothering Tithe Playmat', productTypeID: 9 }), x({ categoryName: 'Graded Cards' })];
  const page = (o: object = {}) => ({ title: 'Smothering Tithe (0057) (Extended Art) [Commander Masters]', handle: 'smothering-tithe-commander-masters', variants: [{ title: 'Near Mint', sku: 'CMM-57-EN-NF-1', available: true, price: 9950 }, { title: 'Damaged', sku: 'CMM-57-EN-NF-5', available: false, price: 3980 }, { title: 'Near Mint Foil', sku: 'CMM-57-EN-FO-1', available: false, price: 10190 }], ...o });
  it('reads what Magic Stronghold pays and has', () => {
    const l = fromConduct(feed, 'smothering tithe', hold); expect(l.map((c) => [c.finish, c.note, c.buy, c.bulk])).toEqual([['normal', '', 65, undefined], ['foil', '', 60, undefined], ['etched', '', undefined, true]]);
    expect(l[0]).toMatchObject({ card_id: tithe.card_id, shelf: [['HP', 59.85, 2]], url: 'https://www.magicstronghold.com/store/item/59899' });
    expect(samePrinting(l, tithe)!.buy).toBe(65); expect(samePrinting(l, { ...tithe, finish: 'foil' })!.buy).toBe(60); expect(samePrinting(l, { ...tithe, card_id: 'other', set: 'cmm' })).toBe(null); expect(offer(hold, 65, 'LP')).toBe(52); expect(offer(hold, 65, 'DMG')).toBe(6.5);
  });
  it('reads a BinderPOS product page', () => {
    const l = fromBinder(page(), 'Smothering Tithe', house); expect(l).toHaveLength(2); expect(l[0]).toMatchObject({ finish: 'normal', note: 'Extended Art', set: 'cmm', cn: '57', shelf: [['NM', 99.5]] }); expect(l[1].shelf).toEqual([]);
    expect(samePrinting(l, { ...tithe, set: 'cmm', cn: '57' })!.shelf).toHaveLength(1); expect(fromBinder(page({ title: 'Smothering [X]' }), 'Smothering Tithe', house)).toEqual([]);
  });
  it('asks for few pages, the wanted set first', () => {
    const p = (set: string, available = true, name = 'Sol Ring') => ({ title: `${name} [${set}]`, handle: set, type: 'MTG Single', available }), asked: string[] = [], run = askStore(house, 'Sol Ring', 'Commander Masters'); let r = run.next();
    while (!r.done) { const u = decodeURIComponent(r.value); asked.push(u); r = run.next(u.includes('suggest') ? { resources: { results: { products: u.includes('Masters') ? [p('Commander Masters'), p('Commander Masters', true, 'Wrath of God')] : [p('a'), p('b', false), p('c')] } } } : { title: `Sol Ring [${/products\/(.*)\.js/.exec(u)![1]}]`, handle: 'h', variants: [{ title: 'Near Mint', available: true, price: 200 }] }); }
    expect(asked.map((u) => u.replace(/.*(q=|products\/)/, ''))).toEqual(['Sol Ring', 'Sol Ring Commander Masters', 'Commander Masters.js', 'a.js', 'c.js']); expect(r.value.map((c) => c.set_name)).toEqual(['Commander Masters', 'a', 'c']);
  });
  it('fetches nothing from a link-only store', () => expect(askStore(bastion, 'Sol Ring', 'Commander Masters').next()).toEqual({ done: true, value: [] }));
  it('finds the cheapest copy in stock without reading more pages than it needs', () => {
    const go = (s: typeof house, w: object, answer: (u: string) => any) => { const asked: string[] = [], run = askStock(s, { name: 'Sol Ring', finish: 'any', min: 'DMG', ...w }); let r = run.next(); while (!r.done) { const u = decodeURIComponent(r.value); asked.push(u.replace(/.*(q=|products\/)/, '')); r = run.next(answer(u)); } return { asked, hit: r.value }; };
    const p = (set: string, price_min: string, available = true) => ({ title: `Sol Ring [${set}]`, handle: set, type: 'MTG Single', available, price_min }), v = (title: string, price: number, available = true) => ({ title, price, available, sku: 'AAA-7-EN-NF-1' });
    const pages: Record<string, any[]> = { a: [v('Near Mint', 300), v('Damaged', 100, false)], b: [v('Near Mint Foil', 900), v('Lightly Played', 250)], c: [v('Near Mint', 400)] };
    const shop = (u: string) => (u.includes('suggest') ? { resources: { results: { products: [p('c', '4.00'), p('a', '1.00'), p('b', '2.50'), p('gone', '0.10', false)] } } } : { title: `Sol Ring [${/products\/(.*)\.js/.exec(u)![1]}]`, handle: 'h', variants: pages[/products\/(.*)\.js/.exec(u)![1]] });
    expect(go(house, {}, shop)).toMatchObject({ asked: ['Sol Ring', 'a.js', 'b.js'], hit: { price: 2.5, cond: 'LP', set_name: 'b' } }); expect(go(house, { min: 'NM' }, shop).hit).toMatchObject({ price: 3 }); expect(go(house, { finish: 'foil' }, shop).hit).toMatchObject({ price: 9, finish: 'foil' });
    expect(go(house, { set: 'zzz' }, shop).hit).toBe(null); expect(go(house, {}, () => null)).toEqual({ asked: ['Sol Ring'], hit: null }); expect(go(bastion, {}, shop)).toEqual({ asked: [], hit: null });
    const c = askStock(hold, { name: 'Smothering Tithe', finish: 'any', min: 'DMG', set: 'RNA' }); c.next(); expect(c.next({ success: true, result: { listings: feed } }).value).toMatchObject({ price: 59.85, cond: 'HP', left: 2 });
  });
  it('every login-only store says so', () => expect(STORES.filter((s) => !s.pays).map((s) => s.id)).toEqual(['bastion', 'house']));
});
