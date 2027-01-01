// Drives the real browser client against the real Code.gs, running on a stand-in Google Sheet.
import { existsSync, readFileSync } from 'fs';
import { beforeAll, describe, expect, it } from 'vitest';
// @ts-ignore
import { code, loader } from '../apps-script/build.mjs';
import { createHash } from 'crypto';
import { createAppsScript } from '../src/market/api/appsScript';
import { allocateDecks, readCollection, readDeck } from '../src/market/lib/files';
import { fakeGoogle } from './gas';
Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true });

const crest = { shape: 'cape', pattern: 'halves', a: '#b3451a', b: '#8f3410', ink: '#ffffff', icon: '=S' } as any;
const csv = (l: [string, number, string?][]) => readCollection('Name,Set code,Set name,Collector number,Foil,Quantity,Scryfall ID,Condition,Language\n' + l.map(([n, q, c], i) => `"${n}",CMM,Commander Masters,${i + 1},normal,${q},${(i % 16).toString(16)}0000000-0000-0000-0000-${String(i).padStart(12, '0')},${c || 'near_mint'},en`).join('\n')).rows;
const card = (id: string, usd = '10.00') => ({ id, name: 'Card ' + id.slice(-3), set: 'cmm', set_name: 'Commander Masters', collector_number: String(Number(id.slice(-12)) + 1), rarity: 'rare', type_line: 'Artifact', oracle_text: 'x'.repeat(400), prices: { usd }, color_identity: [], legalities: { commander: 'legal' } });
let mode = 'ok';
const web = (u: string, o: any) => {
  if (u.includes('scryfall')) return { code: 200, body: { data: JSON.parse(o.payload).identifiers.map((x: any) => card(x.id)) } };
  if (u.includes('bankofcanada')) return { code: 200, body: { observations: [{ FXUSDCAD: { v: '1.40' } }] } };
  if (mode === 'busy') return { code: 429, headers: { 'Retry-After': '120' } };
  const m = /products\/(.+)\.js/.exec(u); if (m && m[1].startsWith('gamble')) return { code: 200, body: { vendor: 'Magic', handle: m[1], variants: [{ title: 'NM', price: 2000 }, { title: 'PL', price: 1500 }] } };
  return { code: 404 };
};
const world = (w = web) => { const g = fakeGoogle(code, w), at = (post = g.post) => createAppsScript('x', post); g.call('setup'); return { g, at, invite: g.props.get('INVITE')! }; };

it('Code.gs is up to date', () => expect(readFileSync('apps-script/Code.gs', 'utf8')).toBe(code));

it('the loader runs the pinned script, and nothing else', async () => {
  const sum = createHash('sha256').update(code).digest('hex'), from = (body: string) => fakeGoogle(loader('abc123', sum), (u) => (u.includes('githubusercontent') ? { code: 200, body } : { code: 404 }));
  const g = from(code), S = createAppsScript('x', g.post); g.call('setup'); await S.auth.join('Rowan', 'correct horse', g.props.get('INVITE')!); expect((await S.api.me()).name).toBe('Rowan');
  expect(g.fetched).toEqual(['https://raw.githubusercontent.com/Sterlame/Marketsquare/abc123/apps-script/Code.gs']); expect(() => from(code + ' ').call('setup')).toThrow(/fingerprint/);
});

describe('the sheet backend', () => {
  const { g, at, invite } = world(), S = at(), A = at(), anon = at();
  const item = async (n: string) => (await S.api.stall('rowan'))!.items.find((i) => i.name === n)!;
  beforeAll(async () => {
    await S.auth.join('Rowan', 'correct horse', invite.toLowerCase()); await A.auth.join('Alex', 'battery staple', invite);
    await S.api.saveStall({ name: "Rowan's 🏪 Stall", slug: 'rowan', blurb: '=1+1', area: 'Riverside', crest, pct: 80, open: true });
    await S.api.importItems(csv([['Smothering Tithe', 2], ['Gamble', 2], ['Land Tax', 2], ['Fire // Ice', 1]]), true);
  });
  it('sets itself up once', () => { g.call('setup'); expect(g.triggers).toEqual(['keepPrices']); expect(g.props.get('INVITE')).toBe(invite); expect(g.said[0]).toContain(invite); });

  it('accounts: invite code, unique names, passwords, no plain password in the sheet', async () => {
    await expect(at().auth.join('Sam', 'longenough', 'NOPE')).rejects.toThrow(/invite code/);
    await expect(at().auth.join(' ROWAN ', 'longenough', invite)).rejects.toThrow(/already uses/);
    await expect(at().auth.signIn('Rowan', 'wrong')).rejects.toThrow(/don’t match/); await expect(at().auth.signIn('Nobody', 'wrong')).rejects.toThrow(/don’t match/);
    const again = at(); await again.auth.signIn('rowan', 'correct horse'); expect(await again.api.me()).toEqual({ name: 'Rowan', slug: 'rowan', iso_auto: true }); expect(again.auth.user()).toBe(S.auth.user());
    expect(JSON.stringify([...g.sheets.values()].map((s) => s.g))).not.toMatch(/correct horse|battery staple/);
    expect(await anon.api.me()).toEqual({ name: null, slug: null });
  });
  it('a forged or tampered token is nobody', async () => {
    for (const t of ['x', `${S.auth.user()}.1.9999999999999.${'0'.repeat(64)}`]) { const r = JSON.parse(await g.post(JSON.stringify({ token: t, calls: [{ m: 'claims' }, { m: 'me' }, { m: 'constructor' }] }))).res; expect(r[0].error).toBe('Sign in first.'); expect(r[1].d.name).toBe(null); expect(r[2].error).toBe('Unknown call.'); }
  });
  it('forgotten password: a one-time code, and old sessions end', async () => {
    const T = at(); await T.auth.join('Tess', 'first password', invite); g.prompt('tess'); g.call('helpSignIn'); const c = /code: (\w+)/.exec(g.said.at(-1)!)![1];
    await expect(at().auth.reset('Tess', 'second password', 'WRONG')).rejects.toThrow(/code isn’t right/);
    const T2 = at(); await T2.auth.reset('Tess', 'second password', c); await expect(at().auth.reset('Tess', 'third password', c)).rejects.toThrow();
    await expect(T.api.claims()).rejects.toThrow('Sign in first.'); expect(T.auth.user()).toBe(null); await expect(at().auth.signIn('Tess', 'first password')).rejects.toThrow();
  });
  it('guessing is slowed down', async () => { const X = at(); for (let i = 0; i < 10; i++) await X.auth.signIn('Guess', 'no').catch(() => 0); await expect(X.auth.signIn('Guess', 'no')).rejects.toThrow(/Too many/); });

  it('visitors browse but can’t act', async () => {
    const d = (await anon.api.stall('rowan'))!; expect(d.items).toHaveLength(4); expect(d.stall).toMatchObject({ name: "Rowan's 🏪 Stall", blurb: '=1+1', owner: 'Rowan', mine: false }); expect((await anon.api.row())[0]).toMatchObject({ cards: 7, area: 'Riverside' });
    await expect(anon.api.dibs([{ id: d.items[0].id, qty: 1 }], '')).rejects.toThrow('Sign in first.');
  });
  it('decks are private and tag cards', async () => {
    await S.api.saveDeck({ name: 'Brew', entries: readDeck('1 Smothering Tithe').entries }); await expect(S.api.saveDeck({ name: 'Brew', entries: readDeck('1 Gamble').entries })).rejects.toThrow(/already have/);
    await S.api.saveInDeck(allocateDecks((await S.api.stall('rowan'))!.items, await S.api.decks()).inDeck); expect(await A.api.decks()).toEqual([]);
    const id = (await S.api.decks())[0].id; await A.api.deleteDeck(id); await expect(A.api.saveDeck({ id, name: 'Mine now', entries: readDeck('1 Opt').entries })).rejects.toThrow(/gone/); expect(await S.api.decks()).toHaveLength(1);
    const t = await item('Smothering Tithe'); expect(t.in_deck).toBe(1); expect(await A.api.dibs([{ id: t.id, qty: 2 }], '')).toEqual({ placed: 1, short: [{ name: 'Smothering Tithe', want: 2, got: 1 }] });
    await A.api.setClaims((await A.api.claims()).map((k) => k.id), 'cancelled'); expect((await item('Smothering Tithe')).held).toBeUndefined();
  });
  it('dibs: sticker, one winner, clear, expiry and holding longer', async () => {
    const gam = await item('Gamble'); await expect(S.api.dibs([{ id: gam.id, qty: 1 }], '')).rejects.toThrow(/your own/);
    expect((await A.api.dibs([{ id: gam.id, qty: 2 }], 'hi')).placed).toBe(2); expect((await anon.api.stall('rowan'))!.dibs).toEqual([{ item: gam.id, qty: 2, who: 'Alex' }]);
    const B = at(); await B.auth.join('Bo', 'another one', invite); expect((await B.api.dibs([{ id: gam.id, qty: 1 }], '')).placed).toBe(0);
    let [k] = await S.api.claims(); expect(k).toMatchObject({ role: 'seller', who: 'Alex', note: 'hi', status: 'held' }); await B.api.setClaims([k.id], 'sold'); await A.api.setClaims([k.id], 'held'); expect((await S.api.claims())[0]).toMatchObject({ status: 'held', expires: k.expires });
    const sh = g.sheets.get('Claims')!, row = sh.g.findIndex((r) => String(r[0]) === '~' + k.id), old = new Date(Date.now() - 1000).toISOString();
    sh.g[row][2] = sh.g[row][2].replace(k.expires, old); g.props.set('REV', 'moved');
    expect((await A.api.claims()).find((x) => x.id === k.id)!.status).toBe('expired'); await S.api.setClaims([k.id], 'sold'); expect((await item('Gamble')).qty).toBe(2);
    expect((await B.api.dibs([{ id: gam.id, qty: 1 }], '')).placed).toBe(1); k = (await S.api.claims()).find((x) => x.who === 'Bo')!; await S.api.setClaims([k.id], 'cleared'); expect((await anon.api.stall('rowan'))!.dibs).toEqual([]);
  });
  it('prices, conditions and hiding are the seller’s alone', async () => {
    const gam = await item('Gamble'), lt = await item('Land Tax'); await S.api.setItem(gam.id, { price_override: 12.5 }); await S.api.setCondition(lt.id, 'LP', 1);
    await expect(A.api.setItem(gam.id, { hidden: true })).rejects.toThrow(); await expect(A.api.setCondition(lt.id, 'DMG', 9)).rejects.toThrow(); await expect(S.api.setItem(gam.id, { price_override: -1 })).rejects.toThrow();
    const l = (await anon.api.stall('rowan'))!.items; expect(l.find((i) => i.id === gam.id)!.price).toBe(12.5); expect(l.filter((i) => i.name === 'Land Tax').map((i) => i.cond).sort()).toEqual(['LP', 'NM']);
    await S.api.setItem(gam.id, { hidden: true }); expect((await anon.api.stall('rowan'))!.items.some((i) => i.id === gam.id)).toBe(false); expect(await anon.api.search('gamble')).toEqual([]); await S.api.setItem(gam.id, { hidden: false, price_override: null });
  });
  it('a sale stays off the market when the same file comes back', async () => {
    const gam = await item('Gamble'); await expect(S.api.sell(gam.id, 5, 'Jo', 10)).rejects.toThrow(/Only 2 free/); await S.api.sell(gam.id, 1, 'Jo', 10); expect((await S.api.claims())[0]).toMatchObject({ status: 'sold', who: 'Jo', price: 10 });
    const same = csv([['Smothering Tithe', 2], ['Gamble', 2], ['Land Tax', 2], ['Fire // Ice', 1]]); expect(await S.api.importItems(same, true)).toMatchObject({ kept_sold: 1, cards: 6 }); expect((await item('Gamble'))).toMatchObject({ id: gam.id, qty: 1 });
    expect((await S.api.stall('rowan'))!.items.filter((i) => i.name === 'Land Tax').map((i) => i.cond).sort()).toEqual(['LP', 'NM']); // your condition survives
    await S.api.importItems(csv([['Smothering Tithe', 2], ['Gamble', 1], ['Land Tax', 2], ['Fire // Ice', 1]]), true); await S.api.importItems(same, true); expect((await item('Gamble')).qty).toBe(2); // you really did buy another
    await S.api.setClaims([(await S.api.claims()).find((k) => k.status === 'sold')!.id], 'held'); expect((await item('Gamble')).qty).toBe(3); await S.api.importItems(same, true); expect((await item('Gamble')).qty).toBe(2);
  });
  it('trades: offer, counter, accept, both logs; a bad trade changes nothing', async () => {
    const lt = (await S.api.stall('rowan'))!.items.find((i) => i.name === 'Land Tax' && i.cond === 'NM')!, L = (o: object) => ({ card_id: lt.card_id, set: 'cmm', cn: '3', finish: 'normal', cond: 'NM', ...o }) as any;
    await A.api.saveTrade({ partner_id: S.auth.user(), partner: 'Rowan', give: [L({ name: 'Opt', qty: 2, value: 1 })], get: [L({ item_id: lt.id, name: 'Land Tax', qty: 1, value: 20 })], cash: 18, note: '' });
    let [t] = await S.api.trades(); expect(t).toMatchObject({ partner: 'Alex', my_turn: true, cash: -18, give_total: 20, get_total: 2 }); await expect(A.api.answerTrade(t.id, true)).rejects.toThrow(/other person/); await expect(anon.api.trades()).rejects.toThrow();
    await S.api.saveTrade({ id: t.id, partner_id: A.auth.user(), partner: 'Alex', give: t.give, get: t.get, cash: -15, note: 'call it 15' }); [t] = await A.api.trades(); expect(t).toMatchObject({ my_turn: true, cash: 15, note: 'call it 15' });
    await S.api.sell(lt.id, 1, 'Jo', 1); await expect(A.api.answerTrade(t.id, true)).rejects.toThrow(/isn’t available/); expect((await A.api.trades())[0].status).toBe('proposed');
    await S.api.setClaims([(await S.api.claims()).find((k) => k.who === 'Jo' && k.card.name === 'Land Tax')!.id], 'held'); await A.api.answerTrade(t.id, true);
    expect((await S.api.trades())[0].status).toBe('done'); expect((await A.api.claims()).some((k) => k.status === 'traded' && k.role === 'buyer')).toBe(true); expect((await S.api.stall('rowan'))!.items.some((i) => i.id === lt.id)).toBe(false);
    expect((await A.api.people('ro'))[0]).toMatchObject({ name: 'Rowan', slug: 'rowan' });
  });
  it('ISO: alerts for free cards only, once seen stays seen, and "I have this"', async () => {
    await A.api.saveWants([{ name: 'fire', max_price: 500 }, { name: 'Gamble', min_cond: 'NM' }, { name: 'Black Lotus' }]); let al = await A.api.alerts(); expect(al.map((x) => x.name).sort()).toEqual(['Gamble', 'fire']); expect(al.every((x) => x.unseen && x.slug === 'rowan')).toBe(true);
    await A.api.seenAlerts(); expect((await A.api.alerts()).some((x) => x.unseen)).toBe(false);
    const g1 = await item('Gamble'); await S.api.setItem(g1.id, { hidden: true }); expect((await A.api.alerts()).map((x) => x.name)).toEqual(['fire']); await S.api.setItem(g1.id, { hidden: false });
    const w = (await S.api.board()).find((x) => x.name === 'Gamble')!; expect(w).toMatchObject({ who: 'Alex', have: 2 }); await S.api.have(w.id); await S.api.have(w.id); expect((await S.api.board()).find((x) => x.id === w.id)!.told).toBe(true); al = await A.api.alerts(); expect(al.filter((x) => x.kind === 'have').map((x) => x.who)).toEqual(['Rowan']);
    await S.api.deleteWant(w.id); expect((await anon.api.board()).some((x) => x.id === w.id)).toBe(true); await A.api.deleteWant(w.id); expect((await anon.api.board()).some((x) => x.id === w.id)).toBe(false); expect((await anon.api.search('ICE')).length).toBe(0); expect((await anon.api.search('fire'))[0].crest.shape).toBe('cape');
  });
  it('card details fill in, with an estimate until a price is checked', async () => {
    expect(await S.api.syncCards()).toEqual({ done: 4, left: 0 }); expect((await item('Gamble'))).toMatchObject({ value: 14, est: true, price: 11.2 }); // US$10 at 1.40
  });
  it('one person’s fault doesn’t leak details', async () => { const r = JSON.parse(await g.post(JSON.stringify({ calls: [{ m: 'stall', a: [null] }, { m: 'row' }] }))).res; expect(r[1].ok).toBe(1); });
});

it('proxies, price changes, banners and messages', async () => {
  mode = 'ok'; const { g, at, invite } = world(), S = at(), A = at(), C = at(); await S.auth.join('Rowan', 'correct horse', invite); await A.auth.join('Alex', 'battery staple', invite); await C.auth.join('Sam', 'staple battery', invite);
  const form = { name: 'Rowan', slug: 'rowan', blurb: '', area: '', crest, pct: 100, open: true }, file = csv([['Gamble', 2], ['Other', 1]]), get = async (n: string) => (await A.api.stall('rowan'))!.items.find((x) => x.name === n)!;
  await S.api.saveStall(form); await S.api.importItems([file[0], { ...file[1], proxy: true }], true); await S.api.syncCards(); await S.api.syncPrices();
  const p = await get('Other'); expect(p).toMatchObject({ proxy: true, value: 0, price: 0 }); expect(p.est).toBeUndefined(); expect(g.fetched.some((u) => u.includes('facetoface') && /other/i.test(u))).toBe(false);
  // the seller's own tag wins, and a fresh file doesn't split the card or bring the old tag back
  const gam = await get('Gamble'); await S.api.setItem(gam.id, { proxy: true, price_override: 6 }); await S.api.setItem(p.id, { proxy: false }); await S.api.importItems([file[0], { ...file[1], proxy: true }], true);
  expect((await A.api.stall('rowan'))!.items.length).toBe(2); expect(await get('Gamble')).toMatchObject({ id: gam.id, proxy: true, price: 6 }); expect((await get('Other')).proxy).toBeUndefined(); expect((await get('Other')).value).toBeGreaterThan(0);
  await A.api.saveWants([{ name: 'Gamble' }]); expect(await A.api.alerts()).toEqual([]); // a proxy never answers an ISO post
  await A.api.dibs([{ id: gam.id, qty: 1 }], ''); let k = (await A.api.claims())[0]; expect(k).toMatchObject({ price: 6, card: { proxy: true } }); expect(k.est).toBe(false);
  await expect(A.api.setClaimPrice(k.id, 1)).rejects.toThrow(/gone/); await S.api.setClaimPrice(k.id, 4.5); k = (await A.api.claims())[0]; expect(k).toMatchObject({ price: 4.5, was: 6 }); await S.api.setClaimPrice(k.id, 6); expect((await A.api.claims())[0].was).toBeUndefined(); await expect(S.api.setClaimPrice(k.id, NaN)).rejects.toThrow(/right/);
  // trades: the tag and the market value come from the stall, not the browser
  const oth = await get('Other'), sid = (await A.api.claims())[0].who_id!; await A.api.saveTrade({ partner_id: sid, partner: 'Rowan', give: [], get: [{ item_id: gam.id, card_id: gam.card_id, name: 'Gamble', set: 'cmm', cn: '1', finish: 'normal', cond: 'NM', qty: 1, value: 3 }, { item_id: oth.id, card_id: oth.card_id, name: 'Other', set: 'cmm', cn: '2', finish: 'normal', cond: 'NM', qty: 1, value: 1, face: 999 }], cash: 4, note: '' });
  const t = (await S.api.trades())[0]; expect(t.give[0]).toMatchObject({ proxy: true, face: 0, value: 3 }); expect(t.give[1]).toMatchObject({ face: oth.value, value: 1 });
  const banner = { id: gam.card_id, name: 'Gamble', artist: 'A. Painter', y: 20 }; await S.api.saveStall({ ...form, banner }); expect((await A.api.row())[0].banner).toEqual(banner); await S.api.saveStall(form); expect((await A.api.stall('rowan'))!.stall.banner).toEqual(banner); await S.api.saveStall({ ...form, banner: null }); expect((await A.api.row())[0].banner).toBeUndefined();
  // messages
  const rev = g.props.get('REV'); await A.api.send(sid, '  Still near mint? ', { card_id: gam.card_id, name: 'Gamble', set: 'cmm', cn: '1', finish: 'normal', slug: 'rowan', item: gam.id }); expect(g.props.get('REV')).toBe(rev);
  const [th] = await S.api.threads(); expect(th).toMatchObject({ who: 'Alex', last: 'Still near mint?', unread: 1, mine: false }); expect((await A.api.threads())[0]).toMatchObject({ who: 'Rowan', slug: 'rowan', unread: 0, mine: true });
  expect((await S.api.messages(th.id)).list[0]).toMatchObject({ mine: false, body: 'Still near mint?', about: { name: 'Gamble', item: gam.id } }); await S.api.readThread(th.id); expect((await S.api.threads())[0].unread).toBe(0);
  await S.api.send(th.id, 'Yes'); expect((await A.api.messages(sid)).list.map((m) => [m.mine, m.body])).toEqual([[true, 'Still near mint?'], [false, 'Yes']]); expect(await C.api.threads()).toEqual([]); expect((await C.api.messages(sid)).list).toEqual([]);
  await expect(A.api.send(sid, '  ')).rejects.toThrow(/Write/); await expect(A.api.send(th.id, 'me')).rejects.toThrow(/here/); await expect(at().api.threads()).rejects.toThrow(/Sign in/);
  for (let i = 0; i < 79; i++) await A.api.send(sid, 'm' + i); await expect(A.api.send(sid, 'too many')).rejects.toThrow(/a lot of messages/); expect(g.errors).toEqual([]);
});

it('shopping a list, and ISO posts that come down by themselves', async () => {
  mode = 'ok'; const { g, at, invite } = world(), S = at(), A = at(); await S.auth.join('Rowan', 'correct horse', invite); await A.auth.join('Alex', 'battery staple', invite);
  await S.api.saveStall({ name: 'Rowan', slug: 'rowan', blurb: '', area: 'Riverside', crest, pct: 100, open: true }); await S.api.importItems(csv([['Gamble', 5], ['Fire // Ice', 1], ['Land Tax', 1]]), true);
  expect((await at().api.shop(['gamble', 'FIRE', 'Gam', ''])).map((x) => x.name).sort()).toEqual(['Fire // Ice', 'Gamble']); expect(await S.api.shop(['Gamble'])).toEqual([]);
  const [gam] = await A.api.shop(['Gamble']); expect(gam).toMatchObject({ slug: 'rowan', stall: 'Rowan', area: 'Riverside', qty: 5 });
  const left = async () => (await A.api.board()).filter((w) => w.mine).map((w) => `${w.qty} ${w.name}`).sort(), sale = async (q: number) => { await A.api.dibs([{ id: gam.id, qty: q }], ''); return (await S.api.claims()).find((k) => k.status === 'held')!.id; };
  await A.api.saveWants([{ name: 'Gamble', qty: 3 }, { name: 'Gamble', set: 'cmm', cn: '1' }, { name: 'Land Tax', finish: 'foil' }]); expect(await left()).toEqual(['1 Gamble', '1 Land Tax', '3 Gamble']);
  const k = await sale(2); expect(await left()).toHaveLength(3); await S.api.setClaims([k], 'sold'); expect(await left()).toEqual(['1 Land Tax', '2 Gamble']); // the exact printing first
  await S.api.setClaims([k], 'held'); expect(await left()).toEqual(['1 Gamble', '1 Land Tax', '3 Gamble']); await S.api.setClaims([k], 'cleared');
  await A.api.saveSettings({ iso_auto: false }); expect((await A.api.me()).iso_auto).toBe(false); const k2 = await sale(1); await S.api.setClaims([k2], 'sold'); expect(await left()).toHaveLength(3); await A.api.saveSettings({ stores: ['stronghold', 'nope'] }); expect(await A.api.me()).toMatchObject({ iso_auto: false, stores: ['stronghold'] }); await A.api.saveSettings({ iso_auto: true });
  // trades, with a member and with someone who isn't one
  const L = { card_id: gam.card_id, name: 'Gamble', set: 'cmm', cn: '1', finish: 'normal', cond: 'NM', value: 1 } as const; await A.api.saveTrade({ partner_id: S.auth.user(), partner: 'Rowan', give: [], get: [{ ...L, item_id: gam.id, qty: 3 }], cash: 0, note: '' }); expect(await left()).toHaveLength(3);
  await S.api.answerTrade((await S.api.trades())[0].id, true); expect(await left()).toEqual(['1 Gamble', '1 Land Tax']); await A.api.saveTrade({ partner_id: null, partner: 'Jo', give: [], get: [{ ...L, qty: 1 }], cash: 0, note: '' }); expect(await left()).toEqual(['1 Land Tax']); expect(g.errors).toEqual([]);
});

it('local store lookups: signed in only, kept for an hour, and a pause when a store is down', async () => {
  let up = true; const { g, at, invite } = world((u, o) => (u.includes('conductcommerce') ? up ? { code: 200, body: { success: true, result: { listings: [{ inventoryID: 1, categoryName: 'X', inventoryName: 'Gamble', productTypeID: 1, buyPrice: 10, variants: [], filterFields: {} }] } } } : { code: 500 } : u.includes('suggest.json') ? { code: 200, body: { resources: { results: { products: [{ title: 'Gamble [X]', type: 'MTG Single', handle: 'gamble-x', available: true }] } } } } : u.includes('gamble-x.js') ? { code: 200, body: { title: 'Gamble [X]', handle: 'gamble-x', variants: [{ title: 'Near Mint', available: true, price: 1250 }] } } : web(u, o))), S = at();
  await expect(S.api.storeCards('stronghold', 'Gamble')).rejects.toThrow('Sign in first.'); await S.auth.join('Rowan', 'correct horse', invite); expect((await S.api.storeCards('stronghold', 'Gamble'))[0].buy).toBe(10); expect((await S.api.storeCards('house', 'Gamble', 'X'))[0].shelf).toEqual([['NM', 12.5]]);
  const n = g.fetched.length; await S.api.storeCards('stronghold', 'GAMBLE'); await S.api.storeCards('house', 'Gamble', 'x'); expect(await S.api.storeCards('bastion', 'Gamble', 'x')).toEqual([]); expect(g.fetched.length).toBe(n); up = false; await expect(S.api.storeCards('stronghold', 'Opt')).rejects.toThrow(/isn’t answering/); await expect(S.api.storeCards('stronghold', 'Bolt')).rejects.toThrow(/isn’t answering/); expect(g.fetched.length).toBe(n + 1);
  await expect(S.api.storeCards('evil.example', 'Opt')).rejects.toThrow(/on the list/); expect(g.errors).toHaveLength(1);
});

it('store stock for a whole list: signed in, in order, kept for an hour, and partial when a store drops out', async () => {
  let up = true; const { g, at, invite } = world((u, o) => { if (!u.includes('suggest.json')) return u.includes('.js') ? { code: 200, body: { title: 'Gamble [X]', handle: 'g', variants: [{ title: 'Near Mint', available: true, price: 1250 }] } } : web(u, o); if (!up || u.includes('Boom')) return { code: 500 }; return { code: 200, body: { resources: { results: { products: u.includes('Gamble') ? [{ title: 'Gamble [X]', type: 'MTG Single', handle: 'g', available: true, price_min: '12.50' }] : [] } } } }; }), S = at(), w = (name: string) => ({ name, finish: 'any' as const, min: 'DMG' as const });
  await expect(S.api.storeStock('house', [w('Gamble')])).rejects.toThrow('Sign in first.'); await S.auth.join('Rowan', 'correct horse', invite); g.errors.length = 0;
  expect((await S.api.storeStock('house', [w('Opt'), w('Gamble')])).map((x) => x && x.price)).toEqual([null, 12.5]); const n = g.fetched.length; await S.api.storeStock('house', [w('opt'), w('GAMBLE')]); expect(await S.api.storeStock('bastion', [w('Gamble')])).toEqual([null]); expect(g.fetched.length).toBe(n);
  expect(await S.api.storeStock('house', [w('Bolt'), w('Boom'), w('Shock')])).toEqual([null]); await expect(S.api.storeStock('house', [w('Boom')])).rejects.toThrow(/isn’t answering/); expect(await S.api.storeStock('house', [w('Gamble')])).toHaveLength(1);
  await expect(S.api.storeStock('evil', [w('Opt')])).rejects.toThrow(/on the list/);
});

it('two runs at once: a price check keeps what a card lookup saved meanwhile, and lost estimates are repaired', async () => {
  let during: (() => void) | null = null; const { g, at, invite } = world((u, o) => { if (u.includes('facetoface')) during?.(); return web(u, o); }), S = at(); mode = 'ok';
  await S.auth.join('Rowan', 'correct horse', invite); await S.api.saveStall({ name: 'Rowan', slug: 'rowan', blurb: '', area: '', crest, pct: 100, open: true }); await S.api.importItems(csv([['Unlisted', 1], ['Other', 1]]), true); await S.api.syncCards();
  const id = csv([['Unlisted', 1], ['Other', 1]])[1].card_id, value = async () => (await S.api.stall('rowan'))!.items.find((x) => x.card_id === id)!.value, tab = g.sheets.get('Prices')!;
  const poke = (u: number[]) => { const r = tab.g.find((x) => x?.[0] === '~' + id[0])!, d = JSON.parse(String(r[2]).slice(1)); d.c[id][0] = u; r[2] = '~' + JSON.stringify(d); g.props.set('REV', String(Math.random())); };
  during = () => { during = null; poke([50, 0, 0]); }; await S.api.syncPrices(); expect(await value()).toBe(70);
  poke(0 as any); expect(await value()).toBe(0); g.call('keepPrices'); expect(await value()).toBe(14); expect(g.errors).toEqual([]);
});

it('prices: queue, conditions, store pauses, hourly run', async () => {
  mode = 'ok'; const { g, at, invite } = world(), S = at(); await S.auth.join('Rowan', 'correct horse', invite); await S.api.saveStall({ name: 'Rowan', slug: 'rowan', blurb: '', area: '', crest, pct: 100, open: true });
  await S.api.importItems(csv([['Gamble', 1], ['Unlisted', 1]]), true); await S.api.syncCards(); expect(await S.api.syncPrices()).toEqual({ done: 2, left: 0 });
  const i = (await S.api.stall('rowan'))!.items, gam = i.find((x) => x.name === 'Gamble')!, un = i.find((x) => x.name === 'Unlisted')!; expect(gam).toMatchObject({ value: 20, checked: true, handle: 'gamble-1-commander-masters-non-foil' }); expect(gam.est).toBeUndefined(); expect(un).toMatchObject({ value: 14, est: true, checked: true });
  await S.api.setCondition(gam.id, 'MP', 1); expect((await S.api.stall('rowan'))!.items.find((x) => x.id === gam.id)!.value).toBe(12.75); const n = g.fetched.length; expect(await S.api.syncPrices()).toEqual({ done: 0, left: 0 }); expect(g.fetched.length).toBe(n);
  await S.api.importItems(csv([['Gamble', 1], ['Unlisted', 1], ['Newer', 1]]), true); mode = 'busy'; expect((await S.api.syncPrices()).stopped).toMatch(/429/); const m = g.fetched.length, nw = async () => (await S.api.stall('rowan'))!.items.find((x) => x.name === 'Newer')!; expect((await nw()).value).toBe(0); g.call('keepPrices'); expect((await S.api.syncPrices()).stopped).toMatch(/break/);
  expect(g.fetched.slice(m).every((u) => u.includes('scryfall'))).toBe(true); expect(await nw()).toMatchObject({ value: 14, est: true }); mode = 'ok'; // the hourly run fills in missing details, and leaves the store alone during a break
  expect(await S.api.quote({ i: gam.card_id } as any, 'normal')).toMatchObject({ nm: 20, pl: 15, rate: 1.4 }); expect(g.errors).toEqual([]);
});

it('unchanged answers aren’t worked out again', async () => {
  const { g, at, invite } = world(), S = at(); await S.auth.join('Rowan', 'correct horse', invite); await S.api.saveStall({ name: 'Rowan', slug: 'rowan', blurb: '', area: '', crest, pct: 100, open: true }); await S.api.importItems(csv([['Gamble', 1]]), true);
  const a = await S.api.stall('rowan'), reads = () => [...g.sheets.values()].reduce((t, s) => t + s.reads, 0), n = reads(); a!.items[0].name = 'scribbled on'; expect((await S.api.stall('rowan'))!.items[0].name).toBe('Gamble'); expect(reads()).toBe(n);
  let posts = 0; const T = at(async (b) => { posts++; return g.post(b); }); await Promise.all([T.api.row(), T.api.board(), T.api.stall('rowan')]); expect(posts).toBe(1);
  const bad = at(async () => '<html>Sorry</html>'); await expect(bad.api.row()).rejects.toThrow(/didn't answer/); const off = at(async () => { throw new TypeError('x'); }); await expect(off.api.row()).rejects.toThrow(/connection/);
});

describe.runIf(process.env.REAL_CSV && existsSync(process.env.REAL_CSV!))('a real collection', () => {
  it('fits, and round-trips exactly', async () => {
    const { g, at, invite } = world(), S = at(), rows = readCollection(readFileSync(process.env.REAL_CSV!, 'utf8')).rows; await S.auth.join('Rowan', 'correct horse', invite); await S.api.saveStall({ name: 'Rowan', slug: 'rowan', blurb: '', area: '', crest, pct: 100, open: true });
    const time = async (n: string, f: () => Promise<any>) => { const t = Date.now(), r = await f(); console.log(n, Date.now() - t, 'ms'); return r; };
    const r = await time('import', () => S.api.importItems(rows, true)); expect(r.cards).toBe(rows.reduce((t, x) => t + x.qty, 0)); await time('card details', async () => { while ((await S.api.syncCards()).left); }); const d = await time('stall', async () => (await at().api.stall('rowan'))!);
    const k = (l: any[]) => l.map((x) => [x.card_id, x.name, x.set.toLowerCase(), x.set_name, x.cn, x.finish, x.cond, x.lang, x.qty].join('|')).sort(); expect(k(d.items)).toEqual(k(rows)); await time('one dibs', async () => { const A = at(); await A.auth.join('Alex', 'battery staple', invite); await A.api.dibs([{ id: d.items[0].id, qty: 1 }], ''); });
    for (const s of g.sheets.values()) console.log(s.name, s.getLastRow() - 1, 'rows', s.getLastColumn(), 'columns', Math.round(JSON.stringify(s.g).length / 1024), 'KB'); expect(g.errors).toEqual([]);
  }, 60000);
});

it('a crest can have a bigger or smaller emblem, or none', async () => {
  const { g, at, invite } = world(), S = at(), f = { name: 'Rowan', slug: 'rowan', blurb: '', area: '', pct: 100, open: true }; await S.auth.join('Rowan', 'correct horse', invite); g.errors.length = 0;
  await S.api.saveStall({ ...f, crest: { ...crest, icon: 'none' } }); expect((await S.api.stall('rowan'))!.stall.crest.icon).toBe('none');
  await S.api.saveStall({ ...f, crest: { ...crest, size: 140 } }); expect((await S.api.stall('rowan'))!.stall.crest.size).toBe(140); await S.api.saveStall({ ...f, crest }); expect((await S.api.stall('rowan'))!.stall.crest.size).toBeUndefined();
  for (const size of [49, 151, 99.5, '90', {}]) await expect(S.api.saveStall({ ...f, crest: { ...crest, size } as any })).rejects.toThrow(/crest can’t be used/);
});

it('the home page gets each stall’s dearest free cards, one per printing, and each opens its own listing', async () => {
  const { at, invite } = world(), S = at(), anon = at(); await S.auth.join('Rowan', 'correct horse', invite); await S.api.saveStall({ name: 'Rowan', slug: 'rowan', blurb: '', area: '', crest, pct: 100, open: true }); await S.api.importItems(csv([['Gamble', 2], ['Land Tax', 1], ['Other', 1]]), true);
  const s = (await anon.api.row())[0], d = (await anon.api.stall('rowan'))!; expect(s.top.length).toBe(3); expect(new Set(s.top).size).toBe(3); expect(s.items!.map((id) => d.items.find((i) => i.id === id)!.card_id)).toEqual(s.top);
});
