import type { Card, Cond, Finish } from '../lib/card';
import type { CrestSpec } from '../ui/Crest';
import type { DeckEntry, ImportRow } from '../lib/files';
import type { StoreCard, Stock, StockWant } from '../lib/stores';

/** Card art behind a stall's name. y is how far down the art to look, 0 to 100. The artist is always named beside it. */
export interface BannerArt { id: string; name: string; artist: string; y: number }
export interface StallInfo { slug: string; name: string; blurb: string; area: string; crest: CrestSpec; pct: number; open: boolean; owner: string; owner_id: string; mine: boolean; imported_at: string | null; banner?: BannerArt | null }
export interface StallCard { slug: string; name: string; blurb: string; area: string; crest: CrestSpec; pct: number; owner: string; cards: number; /** Dearest free cards, one per printing, up to 30: card ids, and the listing behind each. */ top: string[]; items?: string[]; banner?: BannerArt | null }
export interface Item {
  id: string; card_id: string; name: string; set: string; set_name: string; cn: string; rarity: string; finish: Finish; cond: Cond; lang: string;
  signed?: boolean; altered?: boolean; misprint?: boolean; hidden?: boolean;
  /** Not a real copy. Listed with a tag; it has no Face to Face value, so its price is whatever the seller sets. */
  proxy?: boolean;
  qty: number; in_deck?: number; held?: number; value: number; price: number; est?: boolean; override?: number; handle?: string; added?: string; checked?: boolean;
}
export interface StallData { stall: StallInfo; items: Item[]; dibs: { item: string; qty: number; who: string }[] }
export interface CardRef { card_id: string; name: string; set: string; cn: string; finish: Finish; cond: Cond; proxy?: boolean }
export type ClaimStatus = 'held' | 'sold' | 'cleared' | 'cancelled' | 'traded' | 'expired';
export interface Claim { id: string; item: string | null; role: 'seller' | 'buyer'; who: string; who_id?: string | null; slug: string | null; qty: number; price: number; /** The price before the seller changed it. */ was?: number; est: boolean; status: ClaimStatus; note: string; card: CardRef; at: string; updated: string; /** When unanswered dibs lapse. */ expires: string; area?: string | null; short?: boolean }
export interface Deck { id: string; name: string; entries: DeckEntry[]; updated_at?: string }
export interface Line { item_id?: string; card_id: string; name: string; set: string; cn: string; finish: Finish; cond: Cond; qty: number; value: number; est?: boolean; proxy?: boolean; /** Market value for its condition, so a value set by hand shows as such to both sides. */ face?: number }
/** Always from the signed-in member's side. cash > 0: you pay. */
export interface Trade { id: string; partner_id: string | null; partner: string; give: Line[]; get: Line[]; give_total: number; get_total: number; cash: number; note: string; status: 'proposed' | 'done' | 'declined' | 'cancelled'; my_turn: boolean; updated: string }
export interface Person { id: string; name: string; slug?: string }
export interface StallForm { name: string; slug: string; blurb: string; area: string; crest: CrestSpec; pct: number; open: boolean; banner?: BannerArt | null }
/** The card a message is about. */
export interface About { card_id: string; name: string; set: string; cn: string; finish: Finish; slug?: string; item?: string }
/** A conversation, newest line first in the list. id is the other person. */
export interface Thread { id: string; who: string; slug?: string; last: string; at: string; mine: boolean; unread: number }
export interface Message { id: string; mine: boolean; body: string; at: string; about?: About }

/** The signed-in member. iso_auto: buying or trading for a card takes it off their ISO list. stores: local stores switched on, all of them if missing. */
export interface Me { name: string | null; slug: string | null; iso_auto?: boolean; stores?: string[] }
export type Settings = { iso_auto?: boolean; stores?: string[] };
export interface Found extends Item { slug: string; stall: string; area?: string; crest: CrestSpec; mine?: boolean; dibs_by?: string }
export type WantFinish = 'any' | 'normal' | 'foil';
export interface WantForm { name: string; /** Copies wanted, 1 if left out. */ qty?: number; card_id?: string; set?: string; cn?: string; finish?: WantFinish; min_cond?: Cond; max_price?: number | null; note?: string }
/** A post on the ISO board. have = copies the reader owns. told = the reader already said so. */
export interface Want { id: string; who: string; who_id?: string; mine?: boolean; name: string; qty: number; card_id?: string; set?: string; cn?: string; finish: WantFinish; min_cond: Cond; max_price?: number; note?: string; at: string; have?: number; told?: boolean }
export interface Alert { id: string; kind: 'match' | 'have'; want_id: string; name: string; at: string; unseen?: boolean; who: string; who_id?: string; slug?: string; stall?: string; item?: string; card_id?: string; set?: string; cn?: string; finish?: Finish; cond?: Cond; est?: boolean; price?: number; gone?: boolean }

/** Everything the market needs from a backend. SupabaseApi is the real one; DemoApi keeps it all in memory. */
export interface MarketApi {
  row(): Promise<StallCard[]>;
  stall(slug: string): Promise<StallData | null>;
  cards(ids: string[]): Promise<Map<string, Card>>;
  me(): Promise<Me>;
  /** Changes only what is passed. */
  saveSettings(s: Settings): Promise<void>;
  saveName(name: string): Promise<void>;
  saveStall(f: StallForm): Promise<void>;
  importItems(rows: ImportRow[], keepSold: boolean): Promise<{ rows: number; cards: number; kept_sold: number }>;
  /** Run repeatedly until left is 0. */
  syncCards(): Promise<{ done: number; left: number }>;
  syncPrices(): Promise<{ left: number; busy?: boolean; stopped?: string }>;
  setCondition(id: string, cond: Cond, count: number): Promise<void>;
  setItem(id: string, p: { price_override?: number | null; hidden?: boolean; proxy?: boolean }): Promise<void>;
  sell(id: string, qty: number, buyer: string, price: number): Promise<void>;
  dibs(items: { id: string; qty: number }[], note: string): Promise<{ placed: number; short: { name: string; want: number; got: number }[] }>;
  claims(): Promise<Claim[]>;
  /** 'held' on current dibs gives them 14 more days. */
  setClaims(ids: string[], status: 'held' | 'sold' | 'cleared' | 'cancelled'): Promise<void>;
  /** Seller changes what someone owes for a card they've claimed or bought. */
  setClaimPrice(id: string, price: number): Promise<void>;
  threads(): Promise<Thread[]>;
  messages(person: string): Promise<{ who: string; slug?: string; list: Message[] }>;
  send(person: string, body: string, about?: About): Promise<void>;
  readThread(person: string): Promise<void>;
  decks(): Promise<Deck[]>;
  saveDeck(d: { id?: string; name: string; entries: DeckEntry[] }): Promise<void>;
  deleteDeck(id: string): Promise<void>;
  saveInDeck(map: Record<string, number>): Promise<void>;
  people(q: string): Promise<Person[]>;
  trades(): Promise<Trade[]>;
  saveTrade(t: { id?: string; partner_id: string | null; partner: string; give: Line[]; get: Line[]; cash: number; note: string }): Promise<void>;
  answerTrade(id: string, accept: boolean): Promise<void>;
  /** One card name across every open stall. */
  search(q: string): Promise<Found[]>;
  /** Every copy of these cards on other people's open stalls, claimed ones included. Up to 500 names. */
  shop(names: string[]): Promise<Found[]>;
  /** One card at one local store (see lib/stores.ts), read from the store's own public pages. */
  storeCards(store: string, name: string, set_name?: string): Promise<StoreCard[]>;
  /** The cheapest copy in stock at one store for a few cards at a time, in order, null for none. It can stop early: ask again for the rest. */
  storeStock(store: string, wants: StockWant[]): Promise<(Stock | null)[]>;
  board(): Promise<Want[]>;
  saveWants(l: WantForm[]): Promise<void>;
  deleteWant(id: string): Promise<void>;
  /** Tell someone you have what they're after. */
  have(id: string): Promise<void>;
  alerts(): Promise<Alert[]>;
  seenAlerts(): Promise<void>;
  /** A picture for each card name, for lists typed or pasted in. */
  artFor(names: string[]): Promise<Map<string, string>>;
  /** Printings of a card by exact name, for cards that aren't in anyone's stall. */
  printings(name: string): Promise<Card[]>;
  suggest(q: string): Promise<string[]>;
  quote(card: Card, finish: Finish): Promise<{ nm: number; pl: number; usd: number; rate: number }>;
}
