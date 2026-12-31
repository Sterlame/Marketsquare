// Card facts, shared by the app and the market-sync function.
// The copy in supabase/functions/market-sync/card.ts must stay identical; a test checks it.
export type Finish = 'normal' | 'foil' | 'etched';
export type Cond = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';

/** A Scryfall card trimmed to what gets searched and shown. */
export interface Card {
  i: string; n: string; m: string; v: number; t: string; x: string; c: string; d: string; kw: string[];
  p: string; tf: string; ly: string; r: string; s: string; sn: string; st: string; cn: string; y: string; a: string;
  lg: string[]; bn: string[]; u: [number, number, number]; bd: string; fr: string; fx: string[]; pr: string; er: number; lay: string;
  g?: 1; rl?: 1; fa?: 1; pm?: 1; b?: 1;
}

export function compactCard(c: any): Card {
  const F: any[] = c.card_faces || [];
  const j = (k: string, sep: string): string => (c[k] != null ? c[k] : F.map((f) => f[k]).filter(Boolean).join(sep));
  const col: string[] = c.colors || [...new Set(F.flatMap((f) => f.colors || []))];
  const P = c.prices || {}, L: Record<string, string> = c.legalities || {};
  const o: Card = {
    i: c.id, n: c.name, m: j('mana_cost', ' // '), v: c.cmc ?? F[0]?.cmc ?? 0, t: c.type_line || j('type_line', ' // '), x: j('oracle_text', '\n//\n'),
    c: col.join(''), d: (c.color_identity || []).join(''), kw: c.keywords || [], p: j('power', '/'), tf: j('toughness', '/'), ly: j('loyalty', '/'),
    r: c.rarity, s: c.set, sn: c.set_name, st: c.set_type || '', cn: c.collector_number, y: c.released_at || '', a: j('artist', ' & '),
    lg: Object.keys(L).filter((k) => L[k] === 'legal' || L[k] === 'restricted'), bn: Object.keys(L).filter((k) => L[k] === 'banned'),
    u: [P.usd, P.usd_foil, P.usd_etched].map((x) => Number(x) || 0) as Card['u'],
    bd: c.border_color || '', fr: c.frame || '', fx: (c.frame_effects || []).concat(c.promo_types || []), pr: (c.produced_mana || []).join(''), er: c.edhrec_rank || 0, lay: c.layout || '',
  };
  if (c.game_changer) o.g = 1;
  if (c.reserved) o.rl = 1;
  if (c.full_art) o.fa = 1;
  if (c.promo) o.pm = 1;
  if (!c.image_uris && F[1]?.image_uris) o.b = 1;
  return o;
}

export const usdOf = (c: Card, f: Finish) => (f === 'foil' ? c.u[1] || c.u[0] : f === 'etched' ? c.u[2] || c.u[1] : c.u[0] || c.u[1]);

/** Value in CAD. Face to Face lists NM and played only, so LP uses played and the rest step down. Mirrors market_calc() in the database. */
export function conditionValue(nm: number, pl: number, usd: number, rate: number, cond: Cond): { value: number; est: boolean } {
  const r = (n: number) => Math.round(n * 100 + 1e-6) / 100;
  if (nm > 0) {
    const p = pl || nm * 0.8;
    return { value: r({ NM: nm, LP: p, MP: p * 0.85, HP: p * 0.65, DMG: p * 0.4 }[cond]), est: false };
  }
  return { value: r(usd * rate * { NM: 1, LP: 0.8, MP: 0.68, HP: 0.52, DMG: 0.32 }[cond]), est: true };
}
