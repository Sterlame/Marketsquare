// Background worker: card details from Scryfall, prices from Face to Face Games.
// Face to Face has no public price API. This reads ordinary product pages one at a time, slowly,
// and stops for as long as the store asks. Please keep the pauses.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { compactCard, usdOf, conditionValue } from './card.ts';
import { fromProduct, fromSearch, productHandle, searchText, type Printing } from './f2f.ts';
import { askStock, askStore, STORES, type Store } from './stores.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const UA = { 'User-Agent': 'MarketStalls/1.0', Accept: 'application/json' };
const STORE = 'https://facetofacegames.com';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' };
const reply = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const must = <T>({ data, error }: { data: T; error: any }): T => { if (error) throw new Error(error.message); return data; };

/** Store answers from the last hour, while this worker stays warm. */
/** Fetch the pages a store lookup asks for, one at a time, with a pause between. */
async function readStore<T>(s: Store, run: Generator<string, T, any>): Promise<T> {
  let x = run.next();
  for (let i = 0; !x.done; i++) { if (i) await wait(300); const r = await fetch(x.value, { headers: UA }); if (!r.ok && r.status !== 404) throw new Error(s.id + ' answered ' + r.status); x = run.next(r.ok ? await r.json() : null); }
  return x.value;
}
const kept = new Map<string, { at: number; l: unknown }>();
class StoreBusy extends Error { constructor(public seconds: number, code: number) { super(`Face to Face returned an error (${code}). Prices will pick up again later.`); } }
async function store(path: string) {
  await wait(700);
  const r = await fetch(STORE + path, { headers: UA });
  if (r.status === 404) return null;
  if (!r.ok) throw new StoreBusy(Math.min(21600, Math.max(60, Number(r.headers.get('Retry-After')) || 3600)), r.status);
  return r.json().catch(() => null);
}
async function lookup(p: Printing) {
  const exact = fromProduct(await store(`/products/${encodeURIComponent(productHandle(p))}.js`));
  if (exact) return exact;
  const s = await store(`/search/suggest.json?resources%5Btype%5D=product&resources%5Blimit%5D=10&q=${encodeURIComponent(searchText(p))}`);
  return fromSearch(s?.resources?.results?.products, p);
}
async function savePrice(card_id: string, finish: string, p: Awaited<ReturnType<typeof lookup>>) {
  // If a card drops off the store, keep the last price we saw.
  const row = p ? { card_id, finish, nm: p.nm, pl: p.pl, handle: p.handle } : { card_id, finish };
  must(await db.from('market_prices').upsert({ ...row, checked_at: new Date().toISOString() }));
}
async function syncCards(ids: string[]) {
  const r = await fetch('https://api.scryfall.com/cards/collection', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiers: ids.map((id) => ({ id })) }) });
  if (!r.ok) throw new Error('Scryfall is busy. Try again in a minute.');
  const { data } = await r.json();
  const rows = data.map(compactCard).map((c: any) => ({ id: c.i, data: c, usd: c.u[0] || null, usd_foil: c.u[1] || null, usd_etched: c.u[2] || null, synced_at: new Date().toISOString() }));
  if (rows.length) must(await db.from('market_cards').upsert(rows));
  return rows.map((x: any) => x.data);
}
async function updateRate() {
  const s: any = must(await db.from('market_settings').select('*').single());
  if (s.rate_at && Date.now() - Date.parse(s.rate_at) < 864e5) return s;
  try {
    const j = await (await fetch('https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1')).json();
    const rate = Number(j.observations[0].FXUSDCAD.v);
    if (rate > 0.8 && rate < 2.5) { must(await db.from('market_settings').update({ usd_cad: rate, rate_at: new Date().toISOString() }).eq('id', true)); s.usd_cad = rate; }
  } catch { /* keep yesterday's rate */ }
  return s;
}

async function prices(ms: number) {
  const s = await updateRate();
  const left = async () => must(await db.rpc('market_price_left'));
  if (s.blocked_until && Date.parse(s.blocked_until) > Date.now()) return { left: await left(), stopped: 'Face to Face asked for a break. Prices will pick up again later.' };
  if (!must(await db.rpc('market_lease', { p_seconds: Math.ceil(ms / 1000) + 30 }))) return { left: await left(), busy: true };
  const end = Date.now() + ms; let done = 0, stopped: string | undefined;
  try {
    for (const q of must(await db.rpc('market_price_queue', { p_limit: 150 })) as any[]) {
      if (Date.now() > end) break;
      await savePrice(q.card_id, q.finish, await lookup(q)); done++;
    }
  } catch (e) {
    if (!(e instanceof StoreBusy)) throw e;
    stopped = e.message;
    must(await db.from('market_settings').update({ blocked_until: new Date(Date.now() + e.seconds * 1000).toISOString() }).eq('id', true));
  } finally { await db.from('market_settings').update({ busy_until: null }).eq('id', true); }
  return { done, left: await left(), stopped };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const secret = Deno.env.get('MARKET_CRON_SECRET');
    if (secret && req.headers.get('x-cron-secret') === secret) return reply(await prices(100_000));
    const { data: { user } } = await db.auth.getUser((req.headers.get('Authorization') || '').replace(/^Bearer /i, ''));
    if (!user) return reply({ error: 'Sign in first.' }, 401);
    const b = await req.json();

    if (b.action === 'cards') { // fill in details for the caller's collection
      const end = Date.now() + 20_000; let done = 0;
      while (Date.now() < end) {
        const ids = must(await db.rpc('market_missing_cards', { p_limit: 75, p_owner: user.id })) as any as string[];
        if (!ids.length) return reply({ done, left: 0 });
        const got = await syncCards(ids); done += got.length;
        if (!got.length) return reply({ done, left: 0, unknown: ids.length });
        await wait(550);
      }
      return reply({ done, left: 1 });
    }
    if (b.action === 'prices') return reply(await prices(20_000));
    if (b.action === 'quote') { // one card, for the trade table
      const finish = ['normal', 'foil', 'etched'].includes(b.finish) ? b.finish : 'normal';
      let card: any = must(await db.from('market_cards').select('data').eq('id', b.card_id).maybeSingle())?.data;
      if (!card) [card] = await syncCards([b.card_id]);
      if (!card) return reply({ error: 'That card could not be found.' }, 404);
      let p: any = must(await db.from('market_prices').select('*').eq('card_id', b.card_id).eq('finish', finish).maybeSingle());
      const s = await updateRate();
      if ((!p || Date.now() - Date.parse(p.checked_at) > 14 * 864e5) && !(s.blocked_until && Date.parse(s.blocked_until) > Date.now())) {
        try { const f = await lookup({ name: card.n, cn: card.cn, set_name: card.sn, finish }); await savePrice(b.card_id, finish, f); p = f || p; }
        catch (e) { if (!(e instanceof StoreBusy)) throw e; }
      }
      return reply({ nm: Number(p?.nm) || 0, pl: Number(p?.pl) || 0, usd: usdOf(card, finish), rate: Number(s.usd_cad), ...conditionValue(Number(p?.nm) || 0, Number(p?.pl) || 0, usdOf(card, finish), Number(s.usd_cad), 'NM') });
    }
    if (b.action === 'store') { // one card at one local store
      const s = STORES.find((x) => x.id === b.store), name = String(b.name || '').slice(0, 200); if (!s || !name) return reply({ error: 'That store isn’t on the list.' }, 400);
      const k = `${s.id}|${name}|${b.set_name || ''}`.toLowerCase(), old = kept.get(k); if (old && Date.now() - old.at < 36e5) return reply(old.l);
      try {
        const l = await readStore(s, askStore(s, name, String(b.set_name || '').slice(0, 100)));
        if (kept.size > 2000) kept.clear(); kept.set(k, { at: Date.now(), l }); return reply(l);
      } catch (e) { console.error(e); return reply({ error: `${s.name}’s site isn’t answering right now. Try again in a few minutes.` }, 502); }
    }
    if (b.action === 'stock') { // the cheapest copy in stock for a few cards at one store
      const s = STORES.find((x) => x.id === b.store), end = Date.now() + 20000, out: unknown[] = []; if (!s || !Array.isArray(b.wants)) return reply({ error: 'That store isn’t on the list.' }, 400);
      for (const v of b.wants.slice(0, 8)) {
        if (out.length && Date.now() > end) break;
        const w = { name: String(v?.name || '').slice(0, 200), finish: ['normal', 'foil'].includes(v?.finish) ? v.finish : 'any', min: ['NM', 'LP', 'MP', 'HP'].includes(v?.min) ? v.min : 'DMG', set: String(v?.set || '').slice(0, 10).toLowerCase() || undefined, cn: String(v?.cn || '').slice(0, 12) || undefined };
        if (!w.name) { out.push(null); continue; }
        const k = ['stock', s.id, w.name.toLowerCase(), w.finish, w.min, w.set, w.cn].join('|'), old = kept.get(k); if (old && Date.now() - old.at < 36e5) { out.push(old.l); continue; }
        try { if (out.length) await wait(300); const l = await readStore(s, askStock(s, w)); if (kept.size > 2000) kept.clear(); kept.set(k, { at: Date.now(), l }); out.push(l); }
        catch (e) { console.error(e); if (out.length) break; return reply({ error: `${s.name}’s site isn’t answering right now. Try again in a few minutes.` }, 502); }
      }
      return reply(out);
    }
    return reply({ error: 'Unknown action.' }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: (e as Error).message }, 500);
  }
});
