import type { SupabaseClient } from '@supabase/supabase-js';
import type { Card } from '../lib/card';
import { store } from './cache';
import * as scryfall from './scryfall';
import type { MarketApi, StallData, Trade } from './types';

const KEEP = 14 * 864e5;
export function createSupabaseApi(db: SupabaseClient): MarketApi {
  const rpc = async <T = any>(fn: string, args?: object): Promise<T> => {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error(error.code === 'P0001' ? error.message : /fetch|network/i.test(error.message) ? "Couldn't reach the market. Check your connection and try again." : error.message);
    return data as T;
  };
  const uid = async () => (await db.auth.getSession()).data.session?.user.id ?? null;
  const worker = async (body: object) => {
    const { data, error } = await db.functions.invoke('market-sync', { body });
    if (error) { let msg = 'The price and card worker could not be reached.'; try { msg = (await (error as any).context.json()).error || msg; } catch { /* keep the plain message */ } throw new Error(msg); }
    return data;
  };
  let known: Map<string, Card> | null = null;
  const load = async () => {
    if (known) return known;
    const c = await store.run<{ at: number; cards: Card[] }>('readonly', (s) => s.get('cards'));
    return (known = new Map(c && Date.now() - c.at < KEEP ? c.cards.map((x) => [x.i, x]) : []));
  };
  const fine = ({ error }: { error: any }) => { if (error) throw new Error(error.message); };

  return {
    row: () => rpc('market_row'),
    stall: (slug) => rpc<StallData | null>('market_stall', { p_slug: slug }),
    async cards(ids) {
      const k = await load(), need = [...new Set(ids)].filter((i) => !k.has(i)), jobs: string[][] = [];
      for (let i = 0; i < need.length; i += 1000) jobs.push(need.slice(i, i + 1000));
      const got = (await Promise.all(jobs.map((p_ids) => rpc<Card[]>('market_card_data', { p_ids })))).flat();
      for (const c of got) k.set(c.i, c);
      if (got.length) store.run('readwrite', (s) => s.put({ at: Date.now(), cards: [...k.values()] }, 'cards'));
      return k;
    },
    async me() {
      const id = await uid(); if (!id) return { name: null, slug: null };
      const [p, s] = await Promise.all([db.from('market_profiles').select('display_name,iso_auto,stores').eq('user_id', id).maybeSingle(), db.from('market_stalls').select('slug').eq('owner_id', id).maybeSingle()]);
      fine(p); fine(s);
      return { name: p.data?.display_name ?? null, slug: s.data?.slug ?? null, iso_auto: p.data?.iso_auto ?? true, stores: p.data?.stores ?? undefined };
    },
    saveSettings: (x) => rpc('market_save_settings', { p_iso_auto: x.iso_auto ?? null, p_stores: x.stores ?? null }),
    saveName: (p_name) => rpc('market_save_profile', { p_name }),
    saveStall: (f) => rpc('market_save_stall', { p_name: f.name, p_slug: f.slug, p_blurb: f.blurb, p_area: f.area, p_crest: f.crest, p_pct: f.pct, p_open: f.open, p_banner: f.banner ?? null }),
    importItems: (rows, p_keep_sold) => rpc('market_import', { p_items: rows.map(({ binder, kind, ...r }) => r), p_keep_sold }),
    syncCards: () => worker({ action: 'cards' }),
    syncPrices: () => worker({ action: 'prices' }),
    setCondition: (p_item, p_cond, p_count) => rpc('market_set_condition', { p_item, p_cond, p_count }),
    setItem: async (id, { proxy, ...p }) => fine(await db.from('market_items').update(proxy === undefined ? p : { ...p, proxy_tag: proxy }).eq('id', id)),
    sell: (p_item, p_qty, p_buyer, p_price) => rpc('market_sell', { p_item, p_qty, p_buyer, p_price }),
    dibs: (p_items, p_note) => rpc('market_dibs', { p_items, p_note }),
    claims: () => rpc('market_my_claims'),
    setClaims: (p_ids, p_status) => rpc('market_set_claims', { p_ids, p_status }),
    setClaimPrice: (p_id, p_price) => rpc('market_claim_price', { p_id, p_price }),
    threads: () => rpc('market_threads'),
    messages: (p_user) => rpc('market_messages_with', { p_user }),
    send: (p_to, p_body, about) => rpc('market_send', { p_to, p_body, p_about: about ?? null }),
    readThread: (p_user) => rpc('market_read_thread', { p_user }),
    async decks() { const r = await db.from('market_decks').select('id,name,entries,updated_at').order('name'); fine(r); return r.data as any; },
    async saveDeck({ id, name, entries }) {
      const r = await (id ? db.from('market_decks').update({ name, entries, updated_at: new Date().toISOString() }).eq('id', id) : db.from('market_decks').insert({ name, entries }));
      if (r.error) throw new Error(r.error.code === '23505' ? `You already have a deck called ${name}.` : r.error.message);
    },
    deleteDeck: async (id) => fine(await db.from('market_decks').delete().eq('id', id)),
    saveInDeck: (p_map) => rpc('market_set_in_deck', { p_map }),
    async people(q) {
      const id = await uid(), r = await db.from('market_profiles').select('user_id,display_name').ilike('display_name', q.replace(/[%_\\]/g, '\\$&') + '%').order('display_name').limit(8);
      fine(r); const stalls = new Map((await rpc<any[]>('market_row')).map((s) => [s.owner, s.slug]));
      return (r.data || []).filter((p) => p.user_id !== id).map((p) => ({ id: p.user_id, name: p.display_name, slug: stalls.get(p.display_name) }));
    },
    async trades() {
      const id = await uid(), r = await db.from('market_trades').select('*').order('updated_at', { ascending: false }).limit(500);
      fine(r);
      return (r.data || []).map((t): Trade => {
        const mine = t.proposer_id === id;
        return { id: t.id, partner_id: mine ? t.partner_id : t.proposer_id, partner: mine ? t.partner_name : t.proposer_name, give: mine ? t.give : t.get, get: mine ? t.get : t.give, give_total: +(mine ? t.give_total : t.get_total), get_total: +(mine ? t.get_total : t.give_total), cash: mine ? +t.cash : -t.cash, note: t.note, status: t.status, my_turn: t.turn === id, updated: t.updated_at };
      });
    },
    saveTrade: (t) => rpc('market_save_trade', { p_id: t.id ?? null, p_partner: t.partner_id, p_partner_name: t.partner, p_give: t.give, p_get: t.get, p_cash: t.cash, p_note: t.note }),
    answerTrade: (p_id, p_accept) => rpc('market_answer_trade', { p_id, p_accept }),
    search: (p_q) => rpc('market_search', { p_q }),
    shop: (p_names) => rpc('market_shop', { p_names }),
    storeStock: (store, wants) => worker({ action: 'stock', store, wants }),
    storeCards: (store, name, set_name) => worker({ action: 'store', store, name, set_name }),
    board: () => rpc('market_board'),
    saveWants: (p) => rpc('market_save_wants', { p }),
    deleteWant: async (id) => fine(await db.from('market_wants').delete().eq('id', id)),
    have: (p_want) => rpc('market_have', { p_want }),
    alerts: () => rpc('market_my_alerts'),
    seenAlerts: () => rpc('market_seen_alerts'),
    artFor: scryfall.artFor,
    printings: scryfall.printings,
    suggest: scryfall.suggest,
    quote: (card, finish) => worker({ action: 'quote', card_id: card.i, finish }),
  };
}
