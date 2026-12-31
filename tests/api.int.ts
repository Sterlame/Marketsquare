// Drives the real Supabase client against a real Postgres + PostgREST. Started by tests/api.sh.
import { createClient } from '@supabase/supabase-js';
import { createHmac } from 'crypto';
import assert from 'assert';
import { readFileSync, existsSync } from 'fs';
import { createSupabaseApi } from '../src/market/api/supabase';
import { allocateDecks, readCollection, readDeck } from '../src/market/lib/files';
const b = (o: any) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub: string) => { const h = b({ alg: 'HS256', typ: 'JWT' }) + '.' + b({ role: 'authenticated', sub, exp: 4e9 }); return h + '.' + createHmac('sha256', process.env.SECRET!).update(h).digest('base64url'); };
const as = (sub: string | null) => {
  const db = createClient('http://localhost:' + process.env.PORT, 'anon', { auth: { persistSession: false }, global: { fetch: (u: any, i: any) => { const h = new Headers(i.headers); h.delete('authorization'); h.delete('apikey'); if (sub) h.set('Authorization', 'Bearer ' + jwt(sub)); return fetch(String(u).replace('/rest/v1', ''), { ...i, headers: h }); } } });
  (db.auth as any).getSession = async () => ({ data: { session: sub ? { user: { id: sub } } : null } });
  return createSupabaseApi(db);
};
const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`, ok = (t: string) => console.log('ok   ' + t);
const S = as(id(1)), A = as(id(2)), anon = as(null);
{ const m = await S.me(); assert(m.name === null && m.slug === null); }
await S.saveName('Rowan'); await A.saveName('Alex'); await assert.rejects(A.saveName('rowan'), /already uses/);
await S.saveStall({ name: "Rowan's Stall", slug: 'rowan', blurb: '', area: 'Riverside', crest: { shape: 'cape', pattern: 'halves', a: '#b3451a', b: '#8f3410', ink: '#ffffff', icon: '=S' }, pct: 80, open: true });
{ const m = await S.me(); assert(m.name === 'Rowan' && m.slug === 'rowan'); }; ok('accounts and stalls');
const real = process.env.REAL_CSV || '';
const rows = existsSync(real) ? readCollection(readFileSync(real, 'utf8')).rows : readCollection('Name,Set code,Set name,Collector number,Foil,Quantity,Scryfall ID,Condition,Language\n' + ['Smothering Tithe', 'Gamble', 'Land Tax'].map((n, i) => `${n},CMM,Commander Masters,${i + 1},normal,2,10000000-0000-0000-0000-00000000000${i},near_mint,en`).join('\n')).rows;
let t = Date.now(); const r = await S.importItems(rows, true); ok(`import over the API: ${r.cards} cards in ${Date.now() - t} ms`);
await S.saveDeck({ name: 'Brew', entries: readDeck('1 Smothering Tithe').entries }); await assert.rejects(S.saveDeck({ name: 'Brew', entries: readDeck('1 Gamble').entries }), /already have/);
let d = (await S.stall('rowan'))!; await S.saveInDeck(allocateDecks(d.items, await S.decks()).inDeck); assert.equal((await A.decks()).length, 0); ok('decks are private');
t = Date.now(); d = (await anon.stall('rowan'))!; ok(`a visitor loads the stall: ${d.items.length} rows in ${Date.now() - t} ms`);
assert.equal((await anon.row()).length, 1); await assert.rejects(anon.dibs([{ id: d.items[0].id, qty: 1 }], ''));
await S.saveStall({ ...d.stall, banner: { id: d.items[0].card_id, name: 'X', artist: 'Y', y: 10 } }); assert.equal((await anon.row())[0].banner?.y, 10); await A.send(id(1), 'Hi', { card_id: d.items[0].card_id, name: 'X', set: 'a', cn: '1', finish: 'normal' }); assert.equal((await S.threads())[0].unread, 1); assert.equal((await S.messages(id(2))).list[0].body, 'Hi'); await S.readThread(id(2)); assert.equal((await S.threads())[0].unread, 0); await assert.rejects(anon.threads()); await S.setItem(d.items[0].id, { proxy: true }); assert.equal((await anon.stall('rowan'))!.items.find((i) => i.id === d.items[0].id)!.proxy, true); await S.setItem(d.items[0].id, { proxy: false }); ok('banner, messages and proxy tag over the API');
const g = d.items.find((i) => i.name === 'Gamble')!, lt = d.items.find((i) => i.name === 'Land Tax')!;
assert(d.items.some((i) => i.name === 'Smothering Tithe' && i.in_deck === 1));
assert.equal((await A.dibs([{ id: g.id, qty: 1 }], 'hi')).placed, 1);
assert.equal((await anon.stall('rowan'))!.dibs[0].who, 'Alex');
let k = await S.claims(); assert.deepEqual([k[0].role, k[0].who, k[0].note], ['seller', 'Alex', 'hi']); await S.setClaims([k[0].id], 'cleared'); assert.equal((await anon.stall('rowan'))!.dibs.length, 0); ok('dibs, sticker name, clear');
await S.setItem(g.id, { price_override: 12.5 }); await S.setCondition(lt.id, 'LP', 99); await A.setItem(g.id, { hidden: true });
d = (await anon.stall('rowan'))!; assert.equal(d.items.find((i) => i.id === g.id)!.price, 12.5); assert.equal(d.items.find((i) => i.id === lt.id)!.cond, 'LP'); ok('price, condition, and nobody else can edit');
await S.sell(g.id, 1, 'Joe', 10); assert.equal((await S.claims())[0].status, 'sold'); ok('sale logged');
assert.equal((await A.people('row'))[0].slug, 'rowan');
await A.saveTrade({ partner_id: id(1), partner: 'Rowan', give: [{ card_id: 'x', name: 'Opt', set: 'xln', cn: '65', finish: 'normal', cond: 'NM', qty: 2, value: 1 }], get: [{ item_id: lt.id, card_id: lt.card_id, name: lt.name, set: lt.set, cn: lt.cn, finish: 'normal', cond: 'LP', qty: 1, value: 20 }], cash: 18, note: '' });
let tr = (await S.trades())[0]; assert.deepEqual([tr.partner, tr.my_turn, tr.cash, tr.give_total, tr.get_total], ['Alex', true, -18, 20, 2]); await S.answerTrade(tr.id, true);
assert.equal((await A.trades())[0].status, 'done'); assert((await A.claims()).some((c) => c.status === 'traded' && c.role === 'buyer')); ok('trade agreed and logged for both');

const spare = (await anon.stall('rowan'))!.items.find((i) => i.qty > (i.in_deck || 0) + (i.held || 0))!;
await A.saveWants([{ name: 'Smothering Tithe', max_price: null }, { name: spare.name, finish: 'any', min_cond: 'DMG' }]);
let al = await A.alerts(); assert(al.length >= 1 && al.every((x) => x.unseen && x.slug === 'rowan' && Number(x.price) >= 0)); await A.seenAlerts(); assert(!(await A.alerts()).some((x) => x.unseen));
const w = (await S.board()).find((x) => x.name === 'Smothering Tithe')!; assert(w.have! >= 1 && w.who === 'Alex'); await S.have(w.id); assert((await S.board()).find((x) => x.id === w.id)!.told); assert.equal((await A.alerts()).filter((x) => x.kind === 'have')[0].who, 'Rowan');
await S.deleteWant(w.id); assert((await anon.board()).some((x) => x.id === w.id), "can't delete someone else's post"); await A.deleteWant(w.id); assert(!(await anon.board()).some((x) => x.id === w.id));
const found = await anon.search('smothering'); assert(found.length >= 1 && found[0].crest.shape === 'cape'); ok('market search, ISO posts, alerts and "I have this"');
await A.saveWants([{ name: spare.name, qty: 2 }]); assert.equal((await A.board()).find((x) => x.mine)!.qty, 2); assert((await A.shop([spare.name.toLowerCase(), 'Nope'])).some((x) => x.id === spare.id && x.slug === 'rowan')); assert.deepEqual(await S.shop([spare.name]), []);
assert.equal((await A.me()).iso_auto, true); await A.saveSettings({ stores: ['stronghold'] }); await A.saveSettings({ iso_auto: false }); { const m = await A.me(); assert(m.iso_auto === false && m.stores!.join() === 'stronghold'); } ok('shopping a list, copies wanted, and settings');
