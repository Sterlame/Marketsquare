// Reading ManaBox exports and decklists, and working out which copies are in decks.
import type { Cond, Finish } from './card';

export const strip = (s: string) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Decklists often name only the front of a double-faced card, so names compare by front face. */
export const normName = (s: string) => strip(s).split(/\s*\/\/?\s*/)[0].toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
export const cnum = (s: string) => String(s ?? '').toLowerCase().replace(/^0+(?=\d)/, '');

export interface ImportRow { card_id: string; name: string; set: string; set_name: string; cn: string; rarity: string; finish: Finish; cond: Cond; lang: string; signed: boolean; altered: boolean; misprint: boolean; proxy: boolean; qty: number; added: string | null; binder: string; kind: string }
export interface DeckEntry { q: number; n: string; s: string; cn: string; f: Finish }

export function parseCsv(text: string): string[][] {
  text = text.replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [',', ';', '\t'].map((s) => [first.split(s).length, s] as const).sort((a, b) => b[0] - a[0])[0][1];
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const finishOf = (v: string): Finish => (/etched/i.test(v) ? 'etched' : /^(foil|true|yes|1)$/i.test(v.trim()) ? 'foil' : 'normal');
const CONDS: Record<string, Cond> = { mint: 'NM', near_mint: 'NM', nm: 'NM', m: 'NM', excellent: 'LP', light_played: 'LP', lightly_played: 'LP', lp: 'LP', good: 'MP', moderately_played: 'MP', mp: 'MP', played: 'HP', heavily_played: 'HP', hp: 'HP', poor: 'DMG', damaged: 'DMG', dmg: 'DMG' };
const HEAD: Record<string, string[]> = {
  name: ['name', 'card name'], set: ['set code', 'edition code', 'set'], set_name: ['set name', 'edition'], cn: ['collector number', 'card number', 'number'], rarity: ['rarity'], foil: ['foil', 'finish', 'printing'], qty: ['quantity', 'count', 'qty', 'amount'],
  id: ['scryfall id', 'scryfallid'], cond: ['condition'], lang: ['language', 'lang'], signed: ['signed'], altered: ['altered'], misprint: ['misprint'], proxy: ['proxy'], added: ['added'], binder: ['binder name', 'binder', 'list name'], kind: ['binder type'],
};
function table(text: string) {
  const rows = parseCsv(text), head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const at: Record<string, number> = {};
  for (const k in HEAD) at[k] = head.indexOf(HEAD[k].find((x) => head.includes(x)) ?? '\0');
  return { at, rows: rows.map((r) => (k: string) => (at[k] < 0 ? '' : String(r[at[k]] ?? '').trim())) };
}
const isCsv = (t: string) => { const h = (t.replace(/^\ufeff/, '').split(/\r?\n/, 1)[0] || '').toLowerCase(); return /[,;\t]/.test(h) && /\bname\b/.test(h) && /quantity|count|qty|scryfall/.test(h); };

/** ManaBox "export as CSV". Every card needs its Scryfall ID, which ManaBox always includes. */
export function readCollection(text: string): { rows: ImportRow[]; bad: string[] } {
  if (!isCsv(text)) throw new Error("That doesn't look like a ManaBox CSV. In ManaBox, export your collection as CSV and pick that file.");
  const { at, rows } = table(text);
  if (at.id < 0) throw new Error('That file has no Scryfall ID column, so the exact printings are unknown. Use the CSV export from ManaBox.');
  const out: ImportRow[] = [], bad: string[] = [], yes = (v: string) => /^(true|yes|1)$/i.test(v);
  for (const g of rows) {
    const id = g('id').toLowerCase(), qty = g('qty') === '' ? 1 : parseInt(g('qty'), 10);
    if (qty === 0) continue;
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || !(qty > 0) || !g('name')) { bad.push(g('name') || 'A row with no name'); continue; }
    out.push({
      card_id: id, name: g('name'), set: g('set').toLowerCase(), set_name: g('set_name'), cn: g('cn'), rarity: g('rarity').toLowerCase(), finish: finishOf(g('foil')), cond: CONDS[g('cond').toLowerCase().replace(/ /g, '_')] || 'NM', lang: g('lang').toLowerCase() || 'en',
      signed: yes(g('signed')), altered: yes(g('altered')), misprint: yes(g('misprint')), proxy: yes(g('proxy')), qty, added: isNaN(Date.parse(g('added'))) ? null : g('added'), binder: g('binder'), kind: g('kind').toLowerCase(),
    });
  }
  return { rows: out, bad };
}

const SECTION = /^(?:\/\/|#)?\s*(commanders?|companions?|deck|main(?:board|deck)?|sideboard|maybeboard|considering|tokens?|creatures?|instants?|sorcery|sorceries|artifacts?|enchantments?|planeswalkers?|lands?|battles?|about)\s*:?\s*(?:\(\d+\))?$/i;
export function readDeck(text: string): { entries: DeckEntry[]; bad: string[] } {
  const entries: DeckEntry[] = [], bad: string[] = [];
  if (isCsv(text)) {
    for (const g of table(text).rows) { const q = parseInt(g('qty') || '1', 10); if (q > 0 && g('name')) entries.push({ q, n: g('name'), s: g('set').toLowerCase(), cn: g('cn'), f: finishOf(g('foil')) }); }
    return { entries, bad };
  }
  let skip = false;
  for (let line of text.replace(/^\ufeff/, '').split(/\r?\n/)) {
    line = line.trim();
    if (!line) continue;
    const sec = line.match(SECTION);
    if (sec) { skip = /maybe|consider|token|about/i.test(sec[1]); continue; }
    if (skip || /^(\/\/|#)/.test(line)) continue;
    let f: Finish = 'normal';
    line = line.replace(/^SB:\s*/i, '').replace(/\s\*CMDR\*/i, '')
      .replace(/\s\*([FE])\*/i, (_, x) => { f = x.toUpperCase() === 'E' ? 'etched' : 'foil'; return ''; })
      .replace(/\s\((foil|etched)\)/i, (_, x) => { f = x.toLowerCase(); return ''; }).replace(/\s+[#^].*$/, '').trim();
    const m = line.match(/^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+[([]([A-Za-z0-9]{2,6})[)\]](?:\s+([^\s]+))?)?$/);
    if (!m || (m[1] && +m[1] < 1)) { bad.push(line.slice(0, 80)); continue; }
    entries.push({ q: +(m[1] || 1), n: m[2].trim(), s: (m[3] || '').toLowerCase(), cn: m[4] || '', f });
  }
  return { entries, bad };
}
export const deckText = (l: DeckEntry[]) => l.map((e) => `${e.q} ${e.n}${e.s ? ` (${e.s.toUpperCase()})${e.cn ? ' ' + e.cn : ''}` : ''}${e.f === 'foil' ? ' *F*' : e.f === 'etched' ? ' *E*' : ''}`).join('\n');

export interface Copy { id: string; name: string; set: string; cn: string; finish: Finish; qty: number; held?: number; proxy?: boolean; value?: number }
/** Which physical copies are in decks. Exact printings are claimed first across every deck, then looser
 *  matches: proxies first, then the dearest copy, so the one you'd miss most is protected. */
export function allocateDecks(items: Copy[], decks: { id: string; name: string; entries: DeckEntry[] }[]) {
  const by = new Map<string, { r: Copy; free: number; held: number }[]>();
  for (const r of items) { const n = normName(r.name), held = Math.min(r.held || 0, r.qty); (by.get(n) || by.set(n, []).get(n)!).push({ r, held, free: r.qty - held }); }
  for (const l of by.values()) l.sort((a, b) => Number(!!b.r.proxy) - Number(!!a.r.proxy) || (b.r.value || 0) - (a.r.value || 0) || (a.r.id < b.r.id ? -1 : 1));
  const needs = decks.flatMap((d) => d.entries.map((e) => ({ d, e, left: e.q })));
  const inDeck: Record<string, number> = {}, where: Record<string, string[]> = {};
  const found: Record<string, number> = Object.fromEntries(decks.map((d) => [d.id, 0]));
  const levels: ((e: DeckEntry, r: Copy) => boolean)[] = [
    (e, r) => !!e.s && !!e.cn && e.s === r.set && cnum(e.cn) === cnum(r.cn) && e.f === r.finish,
    (e, r) => !!e.s && !!e.cn && e.s === r.set && cnum(e.cn) === cnum(r.cn),
    (e, r) => !!e.s && e.s === r.set,
    () => true,
  ];
  for (const ok of levels) for (const nd of needs) {
    if (!nd.left) continue;
    const c = (by.get(normName(nd.e.n)) || []).filter((s) => ok(nd.e, s.r));
    for (const pool of ['free', 'held'] as const) for (const s of c) {
      const n = Math.min(nd.left, s[pool]);
      if (!n) continue;
      s[pool] -= n; nd.left -= n; found[nd.d.id] += n;
      inDeck[s.r.id] = (inDeck[s.r.id] || 0) + n;
      const w = (where[s.r.id] ||= []); if (!w.includes(nd.d.name)) w.push(nd.d.name);
    }
  }
  const missing: Record<string, { q: number; n: string }[]> = Object.fromEntries(decks.map((d) => [d.id, needs.filter((x) => x.d === d && x.left).map((x) => ({ q: x.left, n: x.e.n }))]));
  return { inDeck, where, found, missing };
}
