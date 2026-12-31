// Talks to the Google Sheet backend in /apps-script. One request can carry several calls, and answers are kept
// with a version so that an unchanged market comes back almost at once: Apps Script takes a second or two otherwise.
import type { Card } from '../lib/card';
import { store } from './cache';
import * as scryfall from './scryfall';
import type { MarketApi } from './types';

const DOWN = "Couldn't reach the market. Check your connection and try again.", KEEP = 14 * 864e5;
export interface ScriptAuth {
  user(): string | null;
  signIn(name: string, password: string): Promise<void>;
  join(name: string, password: string, invite: string): Promise<void>;
  /** With a one-time code from whoever runs the sheet. */
  reset(name: string, password: string, code: string): Promise<void>;
  signOut(): void;
  onChange(f: () => void): () => void;
}
interface Answer { ok?: 1; d?: any; r?: string; same?: 1; error?: string; out?: boolean }
type Call = { m: string; a: unknown[]; r?: string };
const keep = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode: signed in until the tab closes */ } } };
/** Stretch the password here so the real one never leaves the browser. */
async function stretch(name: string, password: string) {
  const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(password), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 310000, salt: e.encode('market-square:' + name.trim().replace(/\s+/g, ' ').toLowerCase()) }, k, 256);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function createAppsScript(url: string, send: (body: string) => Promise<string> = async (body) => (await fetch(url, { method: 'POST', body })).text()): { api: MarketApi; auth: ScriptAuth } {
  let token = keep.get('gg-token'); const heard = new Set<() => void>();
  const setToken = (t: string | null) => { token = t; keep.set('gg-token', t); seen.clear(); heard.forEach((f) => f()); };
  const user = () => token?.split('.')[0] || null;
  /** Answers already held, by who asked and what for. */
  const seen = new Map<string, { r: string; d: any }>();

  const post = async (calls: Call[]): Promise<Answer[]> => {
    let t: string; try { t = await send(JSON.stringify({ token, calls })); } catch { throw new Error(DOWN); }
    let j: any; try { j = JSON.parse(t); } catch { throw new Error("The market's sheet didn't answer. Try again in a minute."); }
    if (!j.res) throw new Error(j.error || DOWN);
    return j.res;
  };
  // Calls made in the same moment travel together.
  let line: { c: Call; ok: (a: Answer) => void; no: (e: unknown) => void }[] = [];
  const flush = async () => { const l = line; line = []; for (let i = 0; i < l.length; i += 20) { const part = l.slice(i, i + 20); try { const res = await post(part.map((x) => x.c)); part.forEach((x, n) => x.ok(res[n])); } catch (e) { part.forEach((x) => x.no(e)); } } };
  const queue = (c: Call) => new Promise<Answer>((ok, no) => { if (line.push({ c, ok, no }) === 1) setTimeout(flush); });
  const check = (a: Answer) => { if (a?.ok) return a; if (a?.out && token) setToken(null); throw new Error(a?.error || DOWN); };
  const tell = async <T = any>(m: string, ...a: unknown[]): Promise<T> => check(await queue({ m, a })).d;
  /** For lookups that take a while: sent alone so nothing waits behind them. */
  const alone = async <T = any>(m: string, ...a: unknown[]): Promise<T> => check((await post([{ m, a }]))[0]).d;
  /** saved: also keep the answer between visits, for the big ones. */
  const ask = async <T = any>(m: string, a: unknown[] = [], saved = false): Promise<T> => {
    const k = JSON.stringify([user(), m, a]); let old = seen.get(k);
    if (!old && saved) old = (await store.run<any>('readonly', (s) => s.get('ans:' + url + k))) || undefined;
    let x = check(await queue({ m, a, r: old?.r }));
    if (x.same && old) { seen.set(k, old); return structuredClone(old.d); }
    if (x.same) x = check(await queue({ m, a }));
    if (x.r) { const v = { r: x.r, d: x.d }; seen.set(k, v); if (seen.size > 60) seen.delete(seen.keys().next().value!); if (saved) store.run('readwrite', (s) => s.put(v, 'ans:' + url + k)); }
    return structuredClone(x.d);
  };
  let known: Map<string, Card> | null = null;
  const enter = async (m: string, name: string, password: string, more: object = {}) => setToken((await alone(m, { name, key: await stretch(name, password), ...more })).token);

  const api: MarketApi = {
    row: () => ask('row', [], true),
    stall: (slug) => ask('stall', [slug], true),
    async cards(ids) {
      if (!known) { const c = await store.run<{ at: number; cards: Card[] }>('readonly', (s) => s.get('cards')); known = new Map(c && Date.now() - c.at < KEEP ? c.cards.map((x) => [x.i, x]) : []); }
      const need = [...new Set(ids)].filter((i) => !known!.has(i)); let got = 0;
      for (let i = 0; i < need.length; i += 3000) for (const c of await alone<Card[]>('cardData', need.slice(i, i + 3000))) { known.set(c.i, c); got++; }
      if (got) { const all = [...known.values()]; store.run('readwrite', (s) => s.put({ at: Date.now(), cards: all }, 'cards')); }
      return known;
    },
    me: () => ask('me'),
    saveSettings: (x) => tell('saveSettings', x),
    async saveName() { throw new Error('Names are chosen when you join.'); },
    saveStall: (f) => tell('saveStall', f),
    importItems: (rows, keepSold) => alone('importItems', rows.map(({ binder, kind, ...r }) => r), keepSold),
    syncCards: () => alone('syncCards'),
    syncPrices: () => alone('syncPrices'),
    setCondition: (id, cond, n) => tell('setCondition', id, cond, n),
    setItem: (id, p) => tell('setItem', id, p),
    sell: (id, qty, buyer, price) => tell('sell', id, qty, buyer, price),
    dibs: (l, note) => tell('dibs', l, note),
    claims: () => ask('claims'),
    setClaims: (ids, s) => tell('setClaims', ids, s),
    setClaimPrice: (id, price) => tell('setClaimPrice', id, price),
    threads: () => ask('threads'),
    messages: (p) => ask('messages', [p]),
    send: (p, body, about) => tell('send', p, body, about),
    readThread: (p) => tell('readThread', p),
    decks: () => ask('decks'),
    saveDeck: (d) => tell('saveDeck', d),
    deleteDeck: (id) => tell('deleteDeck', id),
    saveInDeck: (m) => tell('saveInDeck', m),
    people: (q) => ask('people', [q]),
    trades: () => ask('trades'),
    saveTrade: (t) => tell('saveTrade', t),
    answerTrade: (id, yes) => tell('answerTrade', id, yes),
    search: (q) => ask('search', [q]),
    shop: (names) => ask('shop', [names]),
    storeStock: (id, l) => alone('storeStock', id, l),
    storeCards: (id, name, set) => alone('storeCards', id, name, set || ''),
    board: () => ask('board'),
    saveWants: (l) => tell('saveWants', l),
    deleteWant: (id) => tell('deleteWant', id),
    have: (id) => tell('have', id),
    alerts: () => ask('alerts'),
    seenAlerts: () => tell('seenAlerts'),
    artFor: scryfall.artFor, printings: scryfall.printings, suggest: scryfall.suggest,
    quote: (card, finish) => alone('quote', card.i, finish),
  };
  return { api, auth: {
    user, signIn: (n, p) => enter('signIn', n, p), join: (n, p, invite) => enter('join', n, p, { invite }), reset: (n, p, code) => enter('reset', n, p, { code }),
    signOut: () => setToken(null), onChange: (f) => { heard.add(f); return () => { heard.delete(f); }; },
  } };
}
