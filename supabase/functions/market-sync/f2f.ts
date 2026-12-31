// Matching a printing to its Face to Face Games product page.
import type { Finish } from './card.ts';
export interface Printing { name: string; cn: string; set_name: string; finish: Finish }
export interface Price { nm: number; pl: number; handle: string }

const strip = (s: string) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const slug = (s: string) => strip(s).toLowerCase().replace(/['’"“”.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const cnum = (s: string) => String(s ?? '').toLowerCase().replace(/^0+(?=\d)/, '');
const front = (s: string) => String(s).split(' // ')[0];

export const productHandle = (r: Printing) => [slug(r.name), slug(r.cn), slug(r.set_name), { normal: 'non-foil', foil: 'foil', etched: 'etched-foil' }[r.finish]].join('-');
export const searchText = (r: Printing) => [front(r.name), r.cn, r.set_name, r.finish === 'normal' ? '' : 'foil'].join(' ').trim();

/** /products/<handle>.js, prices in cents */
export function fromProduct(p: any): Price | null {
  if (!p || p.vendor !== 'Magic' || !Array.isArray(p.variants)) return null;
  const get = (re: RegExp) => Number(p.variants.find((x: any) => re.test(String(x.title)))?.price || 0) / 100;
  const nm = get(/^(NM|M)\b/i), pl = get(/^(PL|SP|LP|MP)\b/i);
  return nm || pl ? { nm: nm || pl, pl: pl || nm, handle: p.handle } : null;
}
/** /search/suggest.json, titles like "Name [51] [Borderless] [Set] [Foil]" */
export function fromSearch(products: any[] | undefined, r: Printing): Price | null {
  let best: { score: number; p: any } | null = null;
  const want = slug(r.set_name).split('-'), name = slug(front(r.name));
  for (const p of products || []) {
    if (p.vendor !== 'Magic') continue;
    const parts = [...String(p.title).matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]);
    const title = slug(front(String(p.title).split(' [')[0]));
    if (parts.length < 3 || !(title === name || title.endsWith('-' + name))) continue;
    const fin = parts[parts.length - 1].toLowerCase(), set = slug(parts[parts.length - 2]).split('-');
    const kind = fin === 'non-foil' ? 'normal' : /etched/.test(fin) ? 'etched' : 'foil';
    if (kind !== r.finish || !parts.slice(0, -2).some((x) => cnum(x) === cnum(r.cn))) continue;
    const score = (want.filter((w) => set.includes(w)).length * 2) / (want.length + set.length) + (fin === 'foil' ? 0.01 : 0);
    if (score >= 0.5 && (!best || score > best.score)) best = { score, p };
  }
  if (!best) return null;
  const nm = Number(best.p.price_max), pl = Number(best.p.price_min);
  return nm ? { nm, pl: pl || nm, handle: best.p.handle } : null;
}
