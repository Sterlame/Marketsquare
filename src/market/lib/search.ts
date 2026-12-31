// Card search with the syntax ManaBox and Scryfall users already know: t:goblin mv<=3 -is:foil (c:r or c:b)
import type { Card } from './card';
import { normName as norm } from './files';

/** One thing in a stall, joined to its card facts. */
export interface Entry { r: any; c: Card; cad: number; free: number; used: number; taken: number }
type Test = (e: Entry) => boolean;
type Op = string;

const RAR: Record<string, number> = { common: 0, uncommon: 1, rare: 2, special: 3, mythic: 4, bonus: 5 }, RL: Record<string, string> = { c: 'common', u: 'uncommon', r: 'rare', m: 'mythic', s: 'special', b: 'bonus' };
const NAMED: Record<string, string> = { azorius: 'wu', dimir: 'ub', rakdos: 'br', gruul: 'rg', selesnya: 'gw', orzhov: 'wb', izzet: 'ur', golgari: 'bg', boros: 'rw', simic: 'gu', bant: 'gwu', esper: 'wub', grixis: 'ubr', jund: 'brg', naya: 'rgw', abzan: 'wbg', jeskai: 'urw', sultai: 'bgu', mardu: 'rwb', temur: 'gur', white: 'w', blue: 'u', black: 'b', red: 'r', green: 'g' };
const ALIAS: Record<string, string> = {
  name: 'n', type: 't', t: 't', oracle: 'o', o: 'o', text: 'o', c: 'c', color: 'c', colour: 'c', colors: 'c', id: 'id', identity: 'id', ci: 'id', cmc: 'mv', mv: 'mv', manavalue: 'mv',
  m: 'm', mana: 'm', pow: 'pow', power: 'pow', tou: 'tou', toughness: 'tou', loy: 'loy', loyalty: 'loy', r: 'r', rarity: 'r', s: 's', set: 's', e: 's', edition: 's', cn: 'cn', number: 'cn',
  a: 'a', artist: 'a', kw: 'kw', keyword: 'kw', f: 'f', format: 'f', legal: 'f', banned: 'banned', cad: 'cad', price: 'cad', year: 'year', is: 'is', not: 'not', lang: 'lang', language: 'lang',
  cond: 'cond', condition: 'cond', qty: 'qty', quantity: 'qty', free: 'free', added: 'added', value: 'value', border: 'border', frame: 'frame', produces: 'prod', st: 'st', edhrec: 'edh', finish: 'finish'
};
export class QueryError extends Error {}
const cmp = (a: number, op: Op, b: number) => op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : op === '>=' ? a >= b : op === '!=' ? a !== b : a === b;
const statNum = (v: string) => { const x = parseFloat(String(v).split('/')[0].replace('*', '0')); return isNaN(x) ? null : x; };
function setCmp(have: string, op: Op, want: string) {
  const H = new Set(have.toLowerCase()), W = new Set(want), sub = (a: Set<string>, b: Set<string>) => [...a].every(x => b.has(x)), eq = sub(H, W) && sub(W, H);
  return op === '=' ? eq : op === '!=' ? !eq : op === '<=' ? sub(H, W) : op === '<' ? sub(H, W) && !eq : op === '>' ? sub(W, H) && !eq : sub(W, H);
}
const IS: Record<string, Test> = {
  foil: e => e.r.finish !== 'normal', nonfoil: e => e.r.finish === 'normal', etched: e => e.r.finish === 'etched', free: e => e.free > 0, available: e => e.free > 0,
  inuse: e => e.used > 0, indeck: e => e.used > 0, dibbed: e => e.taken > 0, commander: e => /legendary/i.test(e.c.t.split('//')[0]) && (/creature|vehicle|spacecraft/i.test(e.c.t.split('//')[0]) && !(/spacecraft/i.test(e.c.t) && !e.c.p)) || /can be your commander/i.test(e.c.x),
  gamechanger: e => !!e.c.g, reserved: e => !!e.c.rl, fullart: e => !!e.c.fa, promo: e => !!e.c.pm, borderless: e => e.c.bd === 'borderless', showcase: e => e.c.fx.includes('showcase'), extended: e => e.c.fx.includes('extendedart'), retro: e => e.c.fr === '1993' || e.c.fr === '1997',
  dfc: e => !!e.c.b, split: e => e.c.lay === 'split', permanent: e => !/instant|sorcery/i.test(e.c.t), spell: e => !/land/i.test(e.c.t), historic: e => /legendary|artifact|saga/i.test(e.c.t), vanilla: e => /creature/i.test(e.c.t) && !e.c.x,
  misprint: e => !!e.r.misprint, altered: e => !!e.r.altered, signed: e => !!e.r.signed, proxy: e => !!e.r.proxy, hidden: e => !!e.r.hidden, priced: e => e.r.override != null, partner: e => e.c.kw.some(k => /^partner/i.test(k)), token: e => /token/i.test(e.c.t)
};
IS.gc = IS.gamechanger;
function term(key: string, op: Op, val: string): Test {
  const v = val.toLowerCase(), f = ALIAS[key], colon = op === ':' ? '=' : op;
  const num = (get: (e: Entry) => number | null): Test => { const n = Number(v); if (v === '' || isNaN(n)) throw new QueryError(key + ' needs a number, like ' + key + '>=3'); return e => { const x = get(e); return x != null && cmp(x, colon, n); }; };
  const has = (get: (e: Entry) => string): Test => { let re: RegExp | null = null; if (/^\/.+\/$/.test(val)) { try { re = new RegExp(val.slice(1, -1), 'im'); } catch (x) { throw new QueryError("That pattern isn't valid: " + val); } } return re ? e => re!.test(get(e)) : e => get(e).toLowerCase().includes(v); };
  const neg = (fn: Test): Test => op === '!=' ? e => !fn(e) : fn;
  switch (f) {
    case 'n': return neg(op === '=' ? e => norm(e.c.n) === norm(val) : has(e => e.c.n));
    case 't': return neg(has(e => e.c.t));
    case 'o': return neg(has(e => e.c.x.replace(/\{t\}/gi, '{T}').replace(new RegExp(e.c.n.split(/,| \/\//)[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '~') + '\n' + e.c.x));
    case 'c': case 'id': {
      const get = (e: Entry) => (f === 'c' ? e.c.c : e.c.d);
      if (/^\d+$/.test(v)) return e => cmp(get(e).length, colon, +v);
      if (v === 'c' || v === 'colorless' || v === 'colourless') return neg(e => !get(e));
      if (v === 'm' || v === 'multi' || v === 'multicolor') return neg(e => get(e).length > 1);
      const w = NAMED[v] || v;
      if (/[^wubrg]/.test(w)) throw new QueryError("Didn't recognise the colour " + val + '. Use letters from WUBRG, C or M.');
      const o = op === ':' ? (f === 'c' ? '>=' : '<=') : op; // same defaults as Scryfall
      return e => setCmp(get(e), o, w);
    }
    case 'mv': if (v === 'odd' || v === 'even') return e => e.c.v % 2 === (v === 'odd' ? 1 : 0); return num(e => e.c.v);
    case 'm': { const want = (v.match(/\{[^}]+\}|\d+|[a-z]/g) || []).map(x => x.replace(/[{}]/g, '')); return neg(e => { const h = (e.c.m.toLowerCase().match(/\{[^}]+\}/g) || []).map(x => x.slice(1, -1)); return want.every(x => { const i = h.indexOf(x); if (i < 0) return false; h.splice(i, 1); return true; }) && (op !== '=' || !h.length); }); }
    case 'pow': if (/^tou/.test(v)) return e => statNum(e.c.p) != null && cmp(statNum(e.c.p)!, colon, statNum(e.c.tf)!); return num(e => statNum(e.c.p));
    case 'tou': if (/^pow/.test(v)) return e => statNum(e.c.tf) != null && cmp(statNum(e.c.tf)!, colon, statNum(e.c.p)!); return num(e => statNum(e.c.tf));
    case 'loy': return num(e => statNum(e.c.ly));
    case 'r': { const n = RAR[RL[v] || v]; if (n == null) throw new QueryError("Didn't recognise the rarity " + val + '.'); return e => cmp(RAR[e.c.r], colon, n); }
    case 's': return neg(e => e.c.s === v || (v.length > 3 && e.c.sn.toLowerCase().includes(v)));
    case 'st': return neg(e => e.c.st === v);
    case 'cn': return /^\d+$/.test(v) ? e => cmp(parseInt(e.c.cn, 10), colon, +v) : neg(e => e.c.cn.toLowerCase() === v);
    case 'a': return neg(has(e => e.c.a));
    case 'kw': return neg(e => e.c.kw.some(k => k.toLowerCase() === v || k.toLowerCase().startsWith(v)));
    case 'f': return neg(e => e.c.lg.includes(v === 'edh' ? 'commander' : v));
    case 'banned': return neg(e => e.c.bn.includes(v === 'edh' ? 'commander' : v));
    case 'cad': return num(e => e.cad);
    case 'value': return num(e => e.r.value);
    case 'added': return num(e => e.r.added ? (Date.now() - Date.parse(e.r.added)) / 864e5 : null); // days ago
    case 'year': return num(e => +e.c.y.slice(0, 4));
    case 'edh': return num(e => e.c.er || null);
    case 'qty': return num(e => e.r.qty);
    case 'free': return num(e => e.free);
    case 'lang': return neg(e => e.r.lang === v);
    case 'cond': { const M: Record<string, string> = { near_mint: 'nm', mint: 'nm', m: 'nm', light_played: 'lp', played: 'hp', damaged: 'dmg' }; const w = M[v.replace(/ /g, '_')] || v; return neg(e => e.r.cond.toLowerCase() === w); }
    case 'finish': return neg(e => e.r.finish === (v === 'nonfoil' ? 'normal' : v));
    case 'border': return neg(e => e.c.bd === v);
    case 'frame': return neg(e => e.c.fr === v || e.c.fx.includes(v));
    case 'prod': return neg(e => [...(NAMED[v] || v)].every(x => e.c.pr.toLowerCase().includes(x)));
    case 'is': case 'not': { const g = IS[v.replace(/[-_ ]/g, '')]; if (!g) throw new QueryError("Didn't recognise is:" + val + '.'); return f === 'not' || op === '!=' ? e => !g(e) : g; }
  }
  throw new QueryError("Didn't recognise the filter " + key + '.');
}
export function compile(q: string): Test {
  const tok: { k: string; neg?: boolean; key?: string; op?: string; val?: string }[] = [], re = /\s*(?:(\()|(\))|(-)?(?:([a-zA-Z]+)(:|!=|<=|>=|=|<|>))?(?:"([^"]*)"?|(\/(?:[^\/\\]|\\.)+\/)|([^\s()]+))|(-)(?=\())/y;
  let m: RegExpExecArray | null; re.lastIndex = 0;
  while (re.lastIndex < q.length && (m = re.exec(q))) {
    if (m[1]) tok.push({ k: '(' }); else if (m[2]) tok.push({ k: ')' }); else if (m[9]) tok.push({ k: '-' });
    else {
      const quoted = m[6] != null, val = quoted ? m[6] : m[7] || m[8];
      if (!m[4] && !quoted && !m[3] && /^or$/i.test(val)) tok.push({ k: 'or' });
      else if (!m[4] && !quoted && !m[3] && /^and$/i.test(val)) continue;
      else if (!m[4] && val === '-') tok.push({ k: '-' });
      else tok.push({ k: 't', neg: !!m[3], key: (m[4] || 'name').toLowerCase(), op: m[5] || ':', val });
    }
  }
  let i = 0;
  const or = (): Test => { const l: Test[] = [and()]; while (tok[i] && tok[i].k === 'or') { i++; l.push(and()); } return l.length > 1 ? e => l.some(f => f(e)) : l[0]; };
  const and = (): Test => { const l: Test[] = []; while (tok[i] && tok[i].k !== 'or' && tok[i].k !== ')') l.push(atom()); return e => l.every(f => f(e)); };
  const atom = (): Test => {
    const t = tok[i++];
    if (t.k === '-') { if (!tok[i] || tok[i].k !== '(') return () => true; const f = atom(); return e => !f(e); }
    if (t.k === '(') { const f = or(); if (tok[i] && tok[i].k === ')') i++; return f; }
    const f = term(t.key!, t.op!, t.val!);
    return t.neg ? e => !f(e) : f;
  };
  const parts: Test[] = [];
  while (i < tok.length) { if (tok[i].k === ')') { i++; continue; } parts.push(or()); }
  return e => parts.every(f => f(e));
}
const WUBRG = 'WUBRG', colKey = (c: Card) => c.c.length > 1 ? 5 + c.c.length : c.c ? WUBRG.indexOf(c.c) : /land/i.test(c.t) ? 12 : 11;
export const SORT: Record<string, (a: Entry, b: Entry) => number> = {
  name: (a, b) => a.c.n.localeCompare(b.c.n), price: (a, b) => b.cad - a.cad, mv: (a, b) => a.c.v - b.c.v, color: (a, b) => colKey(a.c) - colKey(b.c), rarity: (a, b) => RAR[b.c.r] - RAR[a.c.r],
  set: (a, b) => a.c.y < b.c.y ? 1 : a.c.y > b.c.y ? -1 : a.c.s.localeCompare(b.c.s) || (parseInt(a.c.cn, 10) || 0) - (parseInt(b.c.cn, 10) || 0), edhrec: (a, b) => (a.c.er || 1e9) - (b.c.er || 1e9), qty: (a, b) => b.r.qty - a.r.qty, added: (a, b) => String(b.r.added || '').localeCompare(String(a.r.added || ''))
};
export const sorter = (k: string, rev = false) => (a: Entry, b: Entry) => (rev ? -1 : 1) * SORT[k](a, b) || SORT.name(a, b);
