import { compactCard, type Card } from '../lib/card';
import { normName } from '../lib/files';
const get = async (path: string) => {
  const r = await fetch('https://api.scryfall.com' + path, { headers: { Accept: 'application/json' } });
  if (r.status === 404) return { data: [] };
  if (!r.ok) throw new Error('Card search is busy. Wait a moment and try again.');
  return r.json();
};
export const suggest = async (q: string): Promise<string[]> => (q.trim().length < 2 ? [] : (await get('/cards/autocomplete?q=' + encodeURIComponent(q))).data.slice(0, 8));
export const printings = async (name: string): Promise<Card[]> => (await get(`/cards/search?unique=prints&order=released&q=${encodeURIComponent(`!"${name}" game:paper`)}`)).data.map(compactCard);
export const collection = async (ids: string[], by: 'id' | 'name' = 'id'): Promise<Card[]> => {
  const r = await fetch('https://api.scryfall.com/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ identifiers: ids.map((id) => ({ [by]: id })) }) });
  if (!r.ok) throw new Error('Card search is busy.');
  return (await r.json()).data.map(compactCard);
};
export const artFor = async (names: string[]): Promise<Map<string, string>> => {
  const m = new Map<string, string>();
  for (let i = 0; i < names.length; i += 75) { if (i) await new Promise((r) => setTimeout(r, 550)); for (const c of await collection(names.slice(i, i + 75).map((n) => n.split(' // ')[0]), 'name')) m.set(normName(c.n), c.i); }
  return m;
};
