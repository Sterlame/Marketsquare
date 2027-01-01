/** @OnlyCurrentDoc */
// Market Square, Google Sheet backend. Made by `npm run build:script` from apps-script/server.ts. Setup steps are in apps-script/README.md.
"use strict";
var Market = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key2 of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key2) && key2 !== except)
          __defProp(to, key2, { get: () => from[key2], enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // apps-script/server.ts
  var server_exports = {};
  __export(server_exports, {
    answer: () => answer,
    doGet: () => doGet,
    doPost: () => doPost,
    helpSignIn: () => helpSignIn,
    keepPrices: () => keepPrices,
    newInvite: () => newInvite,
    onOpen: () => onOpen,
    setup: () => setup,
    showInvite: () => showInvite
  });

  // src/market/lib/card.ts
  function compactCard(c) {
    var _a, _b, _c, _d;
    const F = c.card_faces || [];
    const j = (k, sep) => c[k] != null ? c[k] : F.map((f) => f[k]).filter(Boolean).join(sep);
    const col = c.colors || [...new Set(F.flatMap((f) => f.colors || []))];
    const P = c.prices || {}, L = c.legalities || {};
    const o = {
      i: c.id,
      n: c.name,
      m: j("mana_cost", " // "),
      v: (_c = (_b = c.cmc) != null ? _b : (_a = F[0]) == null ? void 0 : _a.cmc) != null ? _c : 0,
      t: c.type_line || j("type_line", " // "),
      x: j("oracle_text", "\n//\n"),
      c: col.join(""),
      d: (c.color_identity || []).join(""),
      kw: c.keywords || [],
      p: j("power", "/"),
      tf: j("toughness", "/"),
      ly: j("loyalty", "/"),
      r: c.rarity,
      s: c.set,
      sn: c.set_name,
      st: c.set_type || "",
      cn: c.collector_number,
      y: c.released_at || "",
      a: j("artist", " & "),
      lg: Object.keys(L).filter((k) => L[k] === "legal" || L[k] === "restricted"),
      bn: Object.keys(L).filter((k) => L[k] === "banned"),
      u: [P.usd, P.usd_foil, P.usd_etched].map((x) => Number(x) || 0),
      bd: c.border_color || "",
      fr: c.frame || "",
      fx: (c.frame_effects || []).concat(c.promo_types || []),
      pr: (c.produced_mana || []).join(""),
      er: c.edhrec_rank || 0,
      lay: c.layout || ""
    };
    if (c.game_changer) o.g = 1;
    if (c.reserved) o.rl = 1;
    if (c.full_art) o.fa = 1;
    if (c.promo) o.pm = 1;
    if (!c.image_uris && ((_d = F[1]) == null ? void 0 : _d.image_uris)) o.b = 1;
    return o;
  }
  var usdOf = (c, f) => f === "foil" ? c.u[1] || c.u[0] : f === "etched" ? c.u[2] || c.u[1] : c.u[0] || c.u[1];
  function conditionValue(nm, pl, usd, rate2, cond) {
    const r = (n) => Math.round(n * 100 + 1e-6) / 100;
    if (nm > 0) {
      const p = pl || nm * 0.8;
      return { value: r({ NM: nm, LP: p, MP: p * 0.85, HP: p * 0.65, DMG: p * 0.4 }[cond]), est: false };
    }
    return { value: r(usd * rate2 * { NM: 1, LP: 0.8, MP: 0.68, HP: 0.52, DMG: 0.32 }[cond]), est: true };
  }

  // src/market/lib/files.ts
  var strip = (s) => String(s != null ? s : "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  var normName = (s) => strip(s).split(/\s*\/\/?\s*/)[0].toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();

  // src/market/lib/stores.ts
  var STORES = [
    { id: "bastion", name: "Bastion Games", where: "Chilliwack", host: "shop.bastiongames.ca", kind: "binder", link_only: true, buylist: "https://shop.bastiongames.ca/#buylist" },
    { id: "house", name: "House of Cards", where: "Abbotsford and Cloverdale", host: "houseofcards.ca", kind: "binder", buylist: "https://houseofcards.ca/pages/sell-us-your-cards-for-cash-or-credit" },
    // Grades and credit are from the store's BuyList policies page.
    { id: "stronghold", name: "Magic Stronghold", where: "Vancouver", host: "www.magicstronghold.com", kind: "conduct", buylist: "https://www.magicstronghold.com/store/pages/BuyList%20-%20Store%20Policies", pays: { grades: { NM: 1, LP: 0.8, MP: 0.6, HP: 0.4, DMG: 0.1 }, credit: 1.25 } }
  ];
  var plain = (s) => String(s != null ? s : "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  var key = (s) => plain(s).split(/\s*\/\/?\s*/)[0].toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
  var words = (s) => plain(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  var num = (s) => String(s != null ? s : "").toLowerCase().replace(/^0+(?=\d)/, "");
  var GRADES = [[/^(nm|near|mint)/i, "NM"], [/^(lp|light|sp\b|slight)/i, "LP"], [/^(mp|moderate)/i, "MP"], [/^(hp|heav|sleeve)/i, "HP"], [/^(dmg|damaged|poor)/i, "DMG"]];
  var grade = (s) => {
    var _a;
    return (_a = GRADES.find(([re]) => re.test(String(s)))) == null ? void 0 : _a[1];
  };
  var UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/;
  function fromConduct(listings, name, s) {
    return (Array.isArray(listings) ? listings : []).flatMap((x) => {
      var _a, _b, _c, _d;
      const [title, ...rest] = String((_a = x == null ? void 0 : x.inventoryName) != null ? _a : "").split(" - "), note = rest.join(" "), f = (x == null ? void 0 : x.filterFields) || {};
      if (key(title) !== key(name) || Number(x.productTypeID) !== 1 || /Graded|\bScan|Non English|Art Series/i.test(x.categoryName) || f.Language && f.Language !== "English") return [];
      const buy = Number(x.buyPrice) || 0, bulk = !!x.isBulk || !!x.buyCPM;
      return [{
        set_name: String((_b = x.categoryName) != null ? _b : ""),
        note: note.replace(/\b(foil|etched)\b/gi, "").replace(/\s+/g, " ").trim(),
        finish: /etched/i.test(note) ? "etched" : f.Finish === "Foil" || /\bfoil\b/i.test(note) ? "foil" : "normal",
        url: `https://${s.host}/store/item/${Number(x.inventoryID) || 0}`,
        card_id: (_c = UUID.exec(String(x.image))) == null ? void 0 : _c[0],
        set: (_d = /magic_singles\/([a-z0-9]+)\//i.exec(String(x.image))) == null ? void 0 : _d[1].toLowerCase(),
        buy: buy > 0 && !bulk ? buy : void 0,
        bulk: bulk || void 0,
        shelf: (x.variants || []).flatMap((v) => {
          const c = grade(v.name), p = Number(v.price), q = Number(v.quantity);
          return c && p > 0 && q > 0 ? [[c, p, q]] : [];
        })
      }];
    });
  }
  function fromBinder(p, name, s) {
    var _a, _b;
    const m = /^(.*?)((?:\s*\([^)]*\))*)\s*\[([^\]]*)\]\s*$/.exec(String((_a = p == null ? void 0 : p.title) != null ? _a : ""));
    if (!m || key(m[1]) !== key(name) || !Array.isArray(p.variants)) return [];
    const note = [...m[2].matchAll(/\(([^)]*)\)/g)].map((x) => x[1]).filter((x) => !/^\d+$/.test(x)).join(", "), by = /* @__PURE__ */ new Map();
    for (const v of p.variants) {
      const c = grade(v.title), foil = /foil/i.test(v.title), finish = foil ? /etched/i.test(note + v.title) ? "etched" : "foil" : "normal";
      if (!c) continue;
      const sku = /^([A-Z0-9]+)-(.+)-[A-Z]{2,3}-[A-Z]{2}-\d$/.exec(String((_b = v.sku) != null ? _b : ""));
      let r = by.get(finish);
      if (!r) by.set(finish, r = { set_name: m[3], note, finish, url: `https://${s.host}/products/${encodeURIComponent(p.handle)}`, set: sku == null ? void 0 : sku[1].toLowerCase(), cn: sku == null ? void 0 : sku[2].toLowerCase(), shelf: [] });
      if (v.available && Number(v.price) > 0) r.shelf.push([c, Number(v.price) / 100]);
    }
    return [...by.values()];
  }
  function* singles(s, name, t) {
    var _a, _b;
    const j = yield `https://${s.host}/search/suggest.json?resources%5Btype%5D=product&resources%5Blimit%5D=10&resources%5Boptions%5D%5Bunavailable_products%5D=last&q=${encodeURIComponent(t)}`;
    return (((_b = (_a = j == null ? void 0 : j.resources) == null ? void 0 : _a.results) == null ? void 0 : _b.products) || []).filter((p) => /single/i.test(p.type) && key(String(p.title).replace(/\s*[([].*$/, "")) === key(name));
  }
  function* askStore(s, name, set_name = "") {
    var _a;
    if (s.link_only) return [];
    const q = encodeURIComponent, front2 = name.split(" // ")[0];
    if (s.kind === "conduct") {
      const j = yield `https://api.conductcommerce.com/v1/getProductListings?host=${s.host}&productTypeID=1&search=${q(front2)}`;
      if (!(j == null ? void 0 : j.success)) throw new Error("refused");
      return fromConduct((_a = j.result) == null ? void 0 : _a.listings, name, s);
    }
    const seen = /* @__PURE__ */ new Map(), look = function* (t) {
      for (const p of yield* singles(s, name, t)) seen.set(p.handle, p);
    };
    const wanted = (p) => {
      var _a2;
      return !!set_name && words((_a2 = /\[([^\]]*)\]\s*$/.exec(p.title)) == null ? void 0 : _a2[1]) === words(set_name);
    };
    yield* look(front2);
    if (set_name && ![...seen.values()].some(wanted)) yield* look(`${front2} ${set_name}`);
    const out2 = [];
    for (const p of [...seen.values()].filter((x) => x.available || wanted(x)).sort((a, b) => Number(wanted(b)) - Number(wanted(a))).slice(0, 6)) out2.push(...fromBinder(yield `https://${s.host}/products/${q(p.handle)}.js`, name, s));
    return out2;
  }
  var ORDER = ["NM", "LP", "MP", "HP", "DMG"];
  function cheapest(l, w) {
    let r = null;
    for (const x of l) {
      if (w.finish !== "any" && w.finish === "normal" !== (x.finish === "normal")) continue;
      if (w.set && (x.set !== w.set.toLowerCase() || w.cn && x.cn && num(x.cn) !== num(w.cn))) continue;
      for (const [cond, price, left] of x.shelf) if (ORDER.indexOf(cond) <= ORDER.indexOf(w.min) && (!r || price < r.price)) r = { price, cond, finish: x.finish, set_name: x.set_name, note: x.note, url: x.url, left };
    }
    return r;
  }
  function* askStock(s, w) {
    if (s.link_only) return null;
    if (s.kind === "conduct") return cheapest(yield* askStore(s, w.name), w);
    const low = (p) => Number(p.price_min) || 0, l = (yield* singles(s, w.name, w.name.split(" // ")[0])).filter((p) => p.available).sort((a, b) => low(a) - low(b));
    let r = null;
    for (const p of l.slice(0, 4)) {
      if (r && low(p) >= r.price) break;
      const x = cheapest(fromBinder(yield `https://${s.host}/products/${encodeURIComponent(p.handle)}.js`, w.name, s), w);
      if (x && (!r || x.price < r.price)) r = x;
    }
    return r;
  }

  // supabase/functions/market-sync/f2f.ts
  var strip2 = (s) => String(s != null ? s : "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  var slug = (s) => strip2(s).toLowerCase().replace(/['’"“”.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  var cnum = (s) => String(s != null ? s : "").toLowerCase().replace(/^0+(?=\d)/, "");
  var front = (s) => String(s).split(" // ")[0];
  var productHandle = (r) => [slug(r.name), slug(r.cn), slug(r.set_name), { normal: "non-foil", foil: "foil", etched: "etched-foil" }[r.finish]].join("-");
  var searchText = (r) => [front(r.name), r.cn, r.set_name, r.finish === "normal" ? "" : "foil"].join(" ").trim();
  function fromProduct(p) {
    if (!p || p.vendor !== "Magic" || !Array.isArray(p.variants)) return null;
    const get = (re) => {
      var _a;
      return Number(((_a = p.variants.find((x) => re.test(String(x.title)))) == null ? void 0 : _a.price) || 0) / 100;
    };
    const nm = get(/^(NM|M)\b/i), pl = get(/^(PL|SP|LP|MP)\b/i);
    return nm || pl ? { nm: nm || pl, pl: pl || nm, handle: p.handle } : null;
  }
  function fromSearch(products, r) {
    let best = null;
    const want = slug(r.set_name).split("-"), name = slug(front(r.name));
    for (const p of products || []) {
      if (p.vendor !== "Magic") continue;
      const parts = [...String(p.title).matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]);
      const title = slug(front(String(p.title).split(" [")[0]));
      if (parts.length < 3 || !(title === name || title.endsWith("-" + name))) continue;
      const fin = parts[parts.length - 1].toLowerCase(), set = slug(parts[parts.length - 2]).split("-");
      const kind = fin === "non-foil" ? "normal" : /etched/.test(fin) ? "etched" : "foil";
      if (kind !== r.finish || !parts.slice(0, -2).some((x) => cnum(x) === cnum(r.cn))) continue;
      const score = want.filter((w) => set.includes(w)).length * 2 / (want.length + set.length) + (fin === "foil" ? 0.01 : 0);
      if (score >= 0.5 && (!best || score > best.score)) best = { score, p };
    }
    if (!best) return null;
    const nm = Number(best.p.price_max), pl = Number(best.p.price_min);
    return nm ? { nm, pl: pl || nm, handle: best.p.handle } : null;
  }

  // apps-script/server.ts
  var DAY = 864e5;
  var HOLD = 14 * DAY;
  var RECHECK = 14 * DAY;
  var CELL = 45e3;
  var Oops = class extends Error {
    constructor() {
      super(...arguments);
      this.oops = true;
    }
  };
  var no = (m) => {
    throw new Oops(m);
  };
  var iso = (t = Date.now()) => new Date(t).toISOString();
  var uid = (n = 12) => {
    let s = "";
    while (s.length < n) s += Math.random().toString(36).slice(2);
    return s.slice(0, n);
  };
  var text = (v, max) => String(v != null ? v : "").trim().slice(0, max);
  var cents = (n) => Math.round(n * 100 + (n < 0 ? -1e-6 : 1e-6)) / 100;
  var pick = (v, l, or) => l.includes(v) ? v : or;
  var CONDS = ["NM", "LP", "MP", "HP", "DMG"];
  var FINISHES = ["normal", "foil", "etched"];
  var UUID2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var props = () => PropertiesService.getScriptProperties();
  var Table = class {
    constructor(book2, tab, label) {
      this.tab = tab;
      this.label = label;
      this.at = /* @__PURE__ */ new Map();
      this.was = /* @__PURE__ */ new Map();
      this.blank = [];
      this.next = 2;
      this.rows = /* @__PURE__ */ new Map();
      this.sh = book2.getSheetByName(tab);
      if (!this.sh) {
        this.sh = book2.insertSheet(tab);
        this.sh.getRange(1, 1, 1, 3).setValues([["id", "about", "record (please leave these cells alone)"]]);
      }
      const n = this.sh.getLastRow();
      this.next = Math.max(2, n + 1);
      if (n > 1) this.sh.getRange(2, 1, n - 1, Math.max(3, this.sh.getLastColumn())).getValues().forEach((v, i) => {
        if (!v[0]) {
          this.blank.push(i + 2);
          return;
        }
        let s = "";
        for (let c = 2; c < v.length && v[c] !== ""; c++) s += String(v[c]).slice(1);
        const id = String(v[0]).slice(1);
        this.at.set(id, i + 2);
        this.was.set(id, s);
        this.rows.set(id, JSON.parse(s));
      });
    }
    get list() {
      return [...this.rows.values()];
    }
    get(id) {
      return this.rows.get(String(id));
    }
    put(r) {
      this.rows.set(r.id, r);
      return r;
    }
    drop(id) {
      this.rows.delete(id);
    }
    save() {
      var _a, _b;
      let changed = false;
      for (const [id, row] of [...this.at]) if (!this.rows.has(id)) {
        this.sh.getRange(row, 1, 1, this.sh.getLastColumn()).clearContent();
        this.at.delete(id);
        this.was.delete(id);
        this.blank.push(row);
        changed = true;
      }
      for (const [id, r] of this.rows) {
        const s = JSON.stringify(r).replace(/[\ud800-\udfff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16));
        if (this.was.get(id) === s) continue;
        const parts = [];
        for (let i = 0; i < s.length; i += CELL) parts.push("~" + s.slice(i, i + CELL));
        const row = (_b = (_a = this.at.get(id)) != null ? _a : this.blank.shift()) != null ? _b : this.next++, need = parts.length + 2, max = this.sh.getMaxColumns(), wide = Math.max(need, this.sh.getLastColumn());
        if (wide > max) this.sh.insertColumnsAfter(max, wide - max);
        if (row > this.sh.getMaxRows()) this.sh.insertRowsAfter(this.sh.getMaxRows(), 200);
        this.sh.getRange(row, 1, 1, wide).setValues([["~" + id, "~" + text(this.label(r), 120), ...parts, ...Array(wide - need).fill("")]]);
        this.at.set(id, row);
        this.was.set(id, s);
        changed = true;
      }
      return changed;
    }
  };
  var FLAGS = ["signed", "altered", "misprint", "proxy", "hidden", "flip"];
  var SAME = ["card_id", "finish", "src", "lang", "signed", "altered", "misprint", "proxy", "flip"];
  var packItems = (id, l) => {
    const s = {};
    return { id, i: l.map((r) => {
      var _a;
      s[r.set] = r.set_name;
      return [r.id, r.card_id, r.name, r.set, r.cn, r.rarity, FINISHES.indexOf(r.finish), CONDS.indexOf(r.cond), CONDS.indexOf(r.src), r.lang, FLAGS.reduce((n, f, i) => n + (r[f] ? 1 << i : 0), 0), r.qty, r.in_deck, (_a = r.override) != null ? _a : "", r.added, r.since, r.variant];
    }), s };
  };
  var openItems = (p) => p ? p.i.map((a) => ({ id: a[0], card_id: a[1], name: a[2], set: a[3], set_name: p.s[a[3]] || "", cn: a[4], rarity: a[5], finish: FINISHES[a[6]], cond: CONDS[a[7]], src: CONDS[a[8]], lang: a[9], signed: !!(a[10] & 1), altered: !!(a[10] & 2), misprint: !!(a[10] & 4), proxy: !!(a[10] & 8), hidden: !!(a[10] & 16), flip: !!(a[10] & 32), qty: a[11], in_deck: a[12], override: a[13] === "" ? null : a[13], added: a[14], since: a[15], variant: a[16] })) : [];
  var Db = class {
    constructor() {
      this.open = {};
      this.mine = /* @__PURE__ */ new Map();
      this.heldBy = null;
      this.rate = Number(props().getProperty("RATE")) || 1.37;
    }
    table(tab, label) {
      this.book = this.book || book();
      return this.open[tab] = this.open[tab] || new Table(this.book, tab, label);
    }
    get people() {
      return this.table("People", (r) => r.name);
    }
    get stalls() {
      return this.table("Stalls", (r) => r.name);
    }
    get piles() {
      return this.table("Collections", (r) => {
        var _a;
        return `${(_a = this.people.get(r.id)) == null ? void 0 : _a.name}, ${r.i.length} printings`;
      });
    }
    get claims() {
      return this.table("Claims", (r) => {
        var _a;
        return `${r.status}: ${r.qty} ${r.card.name}, ${r.buyer_name || "someone"} from ${(_a = this.people.get(r.seller)) == null ? void 0 : _a.name}`;
      });
    }
    get decks() {
      return this.table("Decks", (r) => {
        var _a;
        return `${(_a = this.people.get(r.owner)) == null ? void 0 : _a.name}`;
      });
    }
    get trades() {
      return this.table("Trades", (r) => `${r.status}: ${r.an} and ${r.bn}`);
    }
    get wants() {
      return this.table("ISO", (r) => {
        var _a;
        return `${(_a = this.people.get(r.owner)) == null ? void 0 : _a.name}: ${r.name}`;
      });
    }
    get haves() {
      return this.table("ISO replies", (r) => {
        var _a;
        return `${(_a = this.people.get(r.from)) == null ? void 0 : _a.name}`;
      });
    }
    get talks() {
      return this.table("Messages", (r) => {
        var _a, _b;
        return `${(_a = this.people.get(r.a)) == null ? void 0 : _a.name} and ${(_b = this.people.get(r.b)) == null ? void 0 : _b.name}`;
      });
    }
    get packs() {
      return this.table("Card details", (r) => `${r.cards.length} cards`);
    }
    get shards() {
      return this.table("Prices", (r) => `${Object.keys(r.c).length} cards`);
    }
    items(owner) {
      let l = this.mine.get(owner);
      if (!l) this.mine.set(owner, l = openItems(this.piles.get(owner)));
      return l;
    }
    /** Call after changing anyone's items. */
    touch(owner) {
      this.piles.put(packItems(owner, this.items(owner)));
    }
    setItems(owner, l) {
      this.mine.set(owner, l);
      this.touch(owner);
    }
    known(card) {
      var _a;
      return (_a = this.shards.get(card[0])) == null ? void 0 : _a.c[card];
    }
    learn(card) {
      const s = this.shards.get(card[0]) || this.shards.put({ id: card[0], c: {} });
      return s.c[card] = s.c[card] || [0, 0, 0, 0];
    }
    live(k) {
      return k.status === "held" && Date.parse(k.expires) > Date.now();
    }
    held(item, not) {
      return not === void 0 ? this.heldMap().get(item) || 0 : this.claims.list.reduce((t, k) => t + (k.item === item && this.live(k) && k.buyer !== not ? k.qty : 0), 0);
    }
    heldMap() {
      if (!this.heldBy) {
        this.heldBy = /* @__PURE__ */ new Map();
        for (const k of this.claims.list) if (this.live(k)) this.heldBy.set(k.item, (this.heldBy.get(k.item) || 0) + k.qty);
      }
      return this.heldBy;
    }
    recount() {
      this.heldBy = null;
    }
    priced(r, s) {
      var _a, _b;
      if (r.proxy) return { value: 0, est: false, price: (_a = r.override) != null ? _a : 0, checked: false };
      const k = this.known(r.card_id), p = k && k[1 + FINISHES.indexOf(r.finish)], u = k && k[0];
      const v = conditionValue(p ? p[0] : 0, p ? p[1] : 0, u ? usdOf({ u }, r.finish) : 0, this.rate, r.cond);
      return { value: v.value, est: v.est, price: (_b = r.override) != null ? _b : cents(v.value * s.pct / 100), checked: !!p, handle: p && p[0] ? p[2] || productHandle(r) : void 0 };
    }
    /** Messages have their own version, so a chat doesn't make everyone's browser fetch the stalls again. */
    save() {
      let c = false, m = false;
      for (const [k, t] of Object.entries(this.open)) if (t.save()) {
        if (k === "Messages") m = true;
        else c = true;
      }
      if (c || m) SpreadsheetApp.flush();
      if (c) bump();
      if (m) bump("TREV");
    }
  };
  var bump = (k = "REV") => props().setProperty(k, uid(10));
  var book = () => SpreadsheetApp.getActive() || SpreadsheetApp.openById(props().getProperty("SHEET"));
  var locked = (f) => {
    const l = LockService.getScriptLock();
    if (!l.tryLock(25e3)) no("The market is busy. Try again in a moment.");
    try {
      SpreadsheetApp.flush();
      return f();
    } finally {
      l.releaseLock();
    }
  };
  var hex = (b) => b.map((x) => ((x + 256) % 256).toString(16).padStart(2, "0")).join("");
  var sign = (s) => hex(Utilities.computeHmacSha256Signature(s, props().getProperty("SECRET") || no("This market hasn’t been set up yet.")));
  var same = (a, b) => {
    let d = a.length ^ b.length;
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
    return d === 0;
  };
  var token = (p) => {
    const s = `${p.id}.${p.v}.${Date.now() + 60 * DAY}`;
    return { token: `${s}.${sign(s)}`, id: p.id };
  };
  function who(db, t) {
    const p = String(t || "").split(".");
    if (p.length !== 4 || !same(p[3], sign(p.slice(0, 3).join("."))) || Number(p[2]) < Date.now()) return null;
    const r = db.people.get(p[0]);
    return r && r.v === Number(p[1]) ? r : null;
  }
  var tooMany = (key2, max, say2 = "Too many tries. Wait 10 minutes, then try again.") => {
    const c = CacheService.getScriptCache(), n = Number(c.get(key2) || 0);
    if (n >= max) no(say2);
    return () => c.put(key2, String(n + 1), 600);
  };
  var goodKey = (k) => /^[0-9a-f]{64}$/.test(String(k)) ? String(k) : no("That password didn’t come through. Try again.");
  var byName = (db, n) => db.people.list.find((p) => normName(p.name) === normName(String(n != null ? n : "")));
  var stallOf = (db, me) => db.stalls.get(me.id) || no("Set up your stall first.");
  var mine = (db, me, id) => db.items(me.id).find((r) => r.id === id) || no("That card isn’t in your stall.");
  var snap = (r) => ({ card_id: r.card_id, name: r.name, set: r.set, cn: r.cn, finish: r.finish, cond: r.cond, proxy: r.proxy || void 0 });
  var take = (r, n) => {
    r.qty = Math.max(0, r.qty - n);
    r.in_deck = Math.min(r.in_deck, r.qty);
  };
  var addClaim = (db, r, seller, k) => {
    const t = iso();
    db.recount();
    return db.claims.put({ id: uid(), item: r.id, seller, buyer: null, buyer_name: "", qty: 1, price: 0, est: false, status: "held", note: "", card: snap(r), at: t, updated: t, expires: iso(Date.now() + HOLD), ...k });
  };
  var free = (db, r) => r.qty > r.in_deck + db.held(r.id);
  var shown = (r) => r.qty > 0 && !r.hidden;
  var art = (b) => b && UUID2.test(b.id) ? { id: b.id, name: text(b.name, 200), artist: text(b.artist, 100), y: Math.min(100, Math.max(0, Math.round(Number(b.y)) || 0)) } : null;
  var about = (x) => x && UUID2.test(x.card_id) ? { card_id: x.card_id, name: text(x.name, 200), set: text(x.set, 10), cn: text(x.cn, 12), finish: pick(x.finish, FINISHES, "normal"), slug: text(x.slug, 60) || void 0, item: text(x.item, 40) || void 0 } : void 0;
  var pair = (a, b) => [a, b].sort().join("_");
  var out = (db, r, s, own) => {
    var _a;
    const p = db.priced(r, s);
    return {
      id: r.id,
      card_id: r.card_id,
      name: r.name,
      set: r.set,
      set_name: r.set_name,
      cn: r.cn,
      rarity: r.rarity,
      finish: r.finish,
      cond: r.cond,
      lang: r.lang,
      signed: r.signed || void 0,
      altered: r.altered || void 0,
      misprint: r.misprint || void 0,
      proxy: r.proxy || void 0,
      hidden: r.hidden || void 0,
      qty: r.qty,
      in_deck: r.in_deck || void 0,
      held: db.held(r.id) || void 0,
      value: p.value,
      est: p.est || void 0,
      price: p.price,
      override: (_a = r.override) != null ? _a : void 0,
      handle: p.handle,
      added: r.added || void 0,
      checked: own ? p.checked : void 0
    };
  };
  var covers = (w, r) => !r.proxy && normName(r.name) === normName(w.name) && (!w.set || w.set === r.set && (!w.cn || w.cn === r.cn)) && (w.finish === "any" || w.finish === "normal" === (r.finish === "normal")) && CONDS.indexOf(r.cond) <= CONDS.indexOf(w.min_cond);
  var fits = (db, w, r, s) => r.qty > 0 && covers(w, r) && (!s || w.max_price == null || db.priced(r, s).price <= w.max_price);
  var dropWant = (db, id) => {
    db.wants.drop(id);
    db.haves.list.filter((h) => h.want === id).forEach((h) => db.haves.drop(h.id));
  };
  function settle(db, person, card, n) {
    const p = person ? db.people.get(person) : null, did = [];
    if (!p || p.keepIso) return void 0;
    const l = db.wants.list.filter((w) => w.owner === p.id && covers(w, card)).sort((a, b) => Number(!!b.set) - Number(!!a.set) || (a.at < b.at ? -1 : 1));
    for (const w of l) {
      if (!n) break;
      const have = w.qty || 1, k = Math.min(n, have);
      n -= k;
      did.push({ w: { ...w }, n: k });
      if (k === have) dropWant(db, w.id);
      else w.qty = have - k;
    }
    return did.length ? did : void 0;
  }
  function unsettle(db, k) {
    for (const { w, n } of k.iso || []) {
      const now = db.wants.get(w.id);
      if (now) now.qty = Math.min(999, (now.qty || 1) + n);
      else if (!db.wants.list.some((x) => x.owner === w.owner && normName(x.name) === normName(w.name) && x.set === w.set && x.cn === w.cn)) db.wants.put({ ...w, qty: n });
    }
    delete k.iso;
  }
  function lines(db, l, owner) {
    if (!Array.isArray(l) || l.length > 200) no("A trade can have up to 200 lines a side.");
    return l.map((x) => {
      const qty = Math.round(Number(x.qty)), value = Number(x.value), name = text(x.name, 200);
      if (!name || !(qty >= 1 && qty <= 999) || !(value >= 0 && value <= 1e6)) no("One of the trade lines is missing its name, count or value.");
      const own = x.item_id && owner ? db.items(owner).find((r) => r.id === x.item_id) : void 0;
      if (x.item_id && !own) no("One of those cards isn’t in that person’s stall any more.");
      return { item_id: x.item_id ? String(x.item_id) : void 0, card_id: text(x.card_id, 40), name, set: text(x.set, 10), cn: text(x.cn, 12), finish: pick(x.finish, FINISHES, "normal"), cond: pick(x.cond, CONDS, "NM"), qty, value: cents(value), est: x.est ? true : void 0, face: own ? db.priced(own, db.stalls.get(owner)).value : Number(x.face) >= 0 && Number(x.face) < 1e6 ? cents(Number(x.face)) : void 0, proxy: (own ? own.proxy : x.proxy) ? true : void 0 };
    });
  }
  var sum = (l) => cents(l.reduce((t, x) => t + x.qty * x.value, 0));
  function hand(db, trade, l, owner, to, toName) {
    const by = /* @__PURE__ */ new Map();
    for (const x of l) if (x.item_id) {
      const o = by.get(x.item_id);
      by.set(x.item_id, { qty: ((o == null ? void 0 : o.qty) || 0) + x.qty, value: Math.max((o == null ? void 0 : o.value) || 0, x.value), name: x.name });
    }
    for (const [id, x] of by) {
      const r = db.items(owner).find((y) => y.id === id);
      if (!r || r.qty - db.held(id, to) < x.qty) {
        no(`${x.name} isn’t available any more. Change the trade and send it again.`);
        return;
      }
      let left = x.qty;
      if (to) {
        for (const k of db.claims.list) if (left && k.item === id && k.buyer === to && db.live(k)) {
          if (k.qty <= left) {
            left -= k.qty;
            k.status = "cleared";
          } else {
            k.qty -= left;
            left = 0;
          }
          k.updated = iso();
        }
      }
      take(r, x.qty);
      db.touch(owner);
      addClaim(db, r, owner, { buyer: to, buyer_name: toName, qty: x.qty, price: x.value, status: "traded", trade });
    }
  }
  var found = (db, r, s, me) => ({ ...out(db, r, s, false), slug: s.slug, stall: s.name, area: s.area || void 0, crest: s.crest, mine: s.id === (me == null ? void 0 : me.id) || void 0, dibs_by: db.held(r.id) ? [...new Set(db.claims.list.filter((c) => c.item === r.id && db.live(c)).map((c) => c.buyer_name))].join(", ") : void 0 });
  var READ = {
    row: { open: true, run: (db) => db.stalls.list.filter((s) => s.open).map((s) => {
      const l = db.items(s.id).filter(shown);
      const seen = /* @__PURE__ */ new Set(), best = l.filter((r) => free(db, r)).map((r) => [db.priced(r, s).value, r]).sort((a, b) => b[0] - a[0]).map((x) => x[1]).filter((r) => !seen.has(r.card_id) && seen.add(r.card_id)).slice(0, 30);
      return { slug: s.slug, name: s.name, blurb: s.blurb, area: s.area, crest: s.crest, pct: s.pct, banner: s.banner || void 0, owner: db.people.get(s.id).name, cards: l.reduce((t, r) => t + r.qty, 0), top: best.map((r) => r.card_id), items: best.map((r) => r.id) };
    }).sort((a, b) => b.cards - a.cards) },
    stall: { open: true, run: (db, me, slug2) => {
      const s = db.stalls.list.find((x) => x.slug === String(slug2).toLowerCase()), own = !!s && s.id === (me == null ? void 0 : me.id);
      if (!s || !(own || s.open)) return null;
      return {
        stall: { slug: s.slug, name: s.name, blurb: s.blurb, area: s.area, crest: s.crest, pct: s.pct, open: s.open, banner: s.banner || void 0, imported_at: s.imported_at, mine: own, owner: db.people.get(s.id).name, owner_id: s.id },
        items: db.items(s.id).filter((r) => own ? r.qty > 0 : shown(r)).map((r) => out(db, r, s, own)),
        dibs: db.claims.list.filter((k) => k.seller === s.id && db.live(k)).sort((a, b) => a.at < b.at ? -1 : 1).map((k) => {
          var _a;
          return { item: k.item, qty: k.qty, who: k.buyer && ((_a = db.people.get(k.buyer)) == null ? void 0 : _a.name) || k.buyer_name };
        })
      };
    } },
    cardData: { open: true, run: (db, _me, ids) => {
      const want = new Set((Array.isArray(ids) ? ids : []).slice(0, 2e4)), l = [];
      for (const p of db.packs.list) for (const c of p.cards) if (want.has(c.i)) l.push(c);
      return l;
    } },
    search: { open: true, run: (db, me, q) => {
      const k = normName(q);
      if (k.length < 2) return [];
      const l = db.stalls.list.filter((s) => s.open).flatMap((s) => db.items(s.id).filter((r) => shown(r) && normName(r.name).includes(k)).map((r) => found(db, r, s, me)));
      const rank = (x) => normName(x.name) === k ? 0 : normName(x.name).startsWith(k) ? 1 : 2, open = (x) => x.qty > (x.in_deck || 0) + (x.held || 0) ? 0 : 1;
      return l.sort((a, b) => rank(a) - rank(b) || open(a) - open(b) || a.name.localeCompare(b.name) || Number(!!a.proxy) - Number(!!b.proxy) || a.value - b.value).slice(0, 120);
    } },
    shop: { open: true, run: (db, me, names) => {
      const want = new Set((Array.isArray(names) ? names : []).slice(0, 500).map((n) => normName(String(n))));
      want.delete("");
      return db.stalls.list.filter((s) => s.open && s.id !== (me == null ? void 0 : me.id)).flatMap((s) => db.items(s.id).filter((r) => shown(r) && want.has(normName(r.name))).map((r) => found(db, r, s, me))).slice(0, 5e3);
    } },
    board: { open: true, run: (db, me) => {
      const own = me && db.stalls.get(me.id) ? db.items(me.id) : [];
      return db.wants.list.map((w) => {
        var _a;
        return {
          id: w.id,
          who: db.people.get(w.owner).name,
          who_id: w.owner,
          mine: w.owner === (me == null ? void 0 : me.id) || void 0,
          name: w.name,
          qty: w.qty || 1,
          card_id: w.card_id || void 0,
          set: w.set || void 0,
          cn: w.cn || void 0,
          finish: w.finish,
          min_cond: w.min_cond,
          max_price: (_a = w.max_price) != null ? _a : void 0,
          note: w.note || void 0,
          at: w.at,
          have: w.owner !== (me == null ? void 0 : me.id) && own.reduce((t, r) => t + (fits(db, w, r) ? r.qty : 0), 0) || void 0,
          told: db.haves.list.some((h) => h.want === w.id && h.from === (me == null ? void 0 : me.id)) || void 0
        };
      }).sort((a, b) => Number(!!b.mine) - Number(!!a.mine) || (a.at < b.at ? 1 : -1)).slice(0, 1e3);
    } },
    me: { open: true, run: (db, me) => {
      var _a, _b;
      return { name: (_a = me == null ? void 0 : me.name) != null ? _a : null, slug: me && ((_b = db.stalls.get(me.id)) == null ? void 0 : _b.slug) || null, iso_auto: me ? !me.keepIso : void 0, stores: me == null ? void 0 : me.stores };
    } },
    claims: { run: (db, me) => db.claims.list.filter((k) => k.seller === me.id || k.buyer === me.id).map((k) => {
      var _a, _b;
      const sell = k.seller === me.id, s = db.stalls.get(k.seller), live = db.live(k), over = k.status === "held" && !live;
      const r = sell && live ? db.items(me.id).find((x) => x.id === k.item) : void 0;
      return { id: k.id, item: k.item, role: sell ? "seller" : "buyer", who: sell ? k.buyer && ((_a = db.people.get(k.buyer)) == null ? void 0 : _a.name) || k.buyer_name || "Someone" : db.people.get(k.seller).name, who_id: sell ? k.buyer : k.seller, slug: (_b = s == null ? void 0 : s.slug) != null ? _b : null, area: s == null ? void 0 : s.area, qty: k.qty, price: k.price, was: k.was, est: k.est, status: over ? "expired" : k.status, note: k.note, card: k.card, at: k.at, updated: over ? k.expires : k.updated, expires: k.expires, short: sell && live && (!r || r.qty - r.in_deck < db.held(k.item)) };
    }).sort((a, b) => a.updated < b.updated ? 1 : -1).slice(0, 3e3) },
    decks: { run: (db, me) => db.decks.list.filter((d) => d.owner === me.id).map(({ owner, ...d }) => d).sort((a, b) => a.name.localeCompare(b.name)) },
    people: { run: (db, me, q) => {
      const k = normName(q);
      return db.people.list.filter((p) => p.id !== me.id && normName(p.name).startsWith(k)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8).map((p) => {
        const s = db.stalls.get(p.id);
        return { id: p.id, name: p.name, slug: (s == null ? void 0 : s.open) ? s.slug : void 0 };
      });
    } },
    trades: { run: (db, me) => db.trades.list.filter((t) => t.a === me.id || t.b === me.id).map((t) => {
      const m = t.a === me.id;
      return { id: t.id, partner_id: m ? t.b : t.a, partner: m ? t.bn : t.an, give: m ? t.give : t.get, get: m ? t.get : t.give, give_total: m ? t.give_total : t.get_total, get_total: m ? t.get_total : t.give_total, cash: m ? t.cash : -t.cash || 0, note: t.note, status: t.status, my_turn: t.turn === me.id, updated: t.updated };
    }).sort((a, b) => a.updated < b.updated ? 1 : -1).slice(0, 500) },
    threads: { talk: true, run: (db, me) => db.talks.list.filter((t) => (t.a === me.id || t.b === me.id) && t.l.length).map((t) => {
      var _a;
      const a = t.a === me.id, o = a ? t.b : t.a, s = db.stalls.get(o), x = t.l[t.l.length - 1];
      return { id: o, who: ((_a = db.people.get(o)) == null ? void 0 : _a.name) || "Someone", slug: (s == null ? void 0 : s.open) ? s.slug : void 0, last: x[1].slice(0, 140), at: x[2], mine: x[0] === 0 === a, unread: a ? t.ua : t.ub };
    }).sort((a, b) => a.at < b.at ? 1 : -1) },
    messages: { talk: true, run: (db, me, other) => {
      const p = db.people.get(String(other));
      if (!p || p.id === me.id) no("That person isn’t here any more.");
      const t = db.talks.get(pair(me.id, p.id)), s = db.stalls.get(p.id), a = (t == null ? void 0 : t.a) === me.id;
      return { who: p.name, slug: (s == null ? void 0 : s.open) ? s.slug : void 0, list: ((t == null ? void 0 : t.l) || []).map((x, i) => ({ id: String(t.n - t.l.length + i), mine: x[0] === 0 === a, body: x[1], at: x[2], about: x[3] || void 0 })) };
    } },
    // Matches are worked out on the spot, so a hidden, dibbed or in-deck card never causes a false alarm.
    alerts: { run: (db, me) => alertsFor(db, me).map((a) => ({ ...a, unseen: !me.seen.includes(a.id) || void 0 })) }
  };
  function alertsFor(db, me) {
    const wants = db.wants.list.filter((w) => w.owner === me.id);
    if (!wants.length) return [];
    const names = new Set(wants.map((w) => normName(w.name))), l = [];
    for (const h of db.haves.list) {
      const w = wants.find((x) => x.id === h.want), s = db.stalls.get(h.from);
      if (w) l.push({ id: h.id, kind: "have", want_id: w.id, name: w.name, at: h.at, who: db.people.get(h.from).name, who_id: h.from, slug: (s == null ? void 0 : s.open) ? s.slug : void 0, stall: s == null ? void 0 : s.name, card_id: w.card_id || void 0 });
    }
    for (const s of db.stalls.list) if (s.open && s.id !== me.id) {
      for (const r of db.items(s.id)) if (shown(r) && names.has(normName(r.name)) && free(db, r)) {
        for (const w of wants) if (fits(db, w, r, s)) {
          const p = db.priced(r, s);
          l.push({ id: w.id + r.id, kind: "match", want_id: w.id, name: w.name, at: iso(Math.max(r.since, Date.parse(w.at))), who: db.people.get(s.id).name, who_id: s.id, slug: s.slug, stall: s.name, item: r.id, card_id: r.card_id, set: r.set, cn: r.cn, finish: r.finish, cond: r.cond, est: p.est && r.override == null || void 0, price: p.price });
        }
      }
    }
    return l.sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 200);
  }
  var WRITE = {
    saveSettings(_db, me, x) {
      if (x && "iso_auto" in x) {
        if (x.iso_auto === false) me.keepIso = 1;
        else delete me.keepIso;
      }
      if (Array.isArray(x == null ? void 0 : x.stores)) me.stores = STORES.map((s) => s.id).filter((i) => x.stores.includes(i));
    },
    saveStall(db, me, f) {
      var _a, _b, _c, _d, _e;
      const s = { name: text(f.name, 60), slug: text(f.slug, 60).toLowerCase(), blurb: text(f.blurb, 200), area: text(f.area, 60), pct: Math.round(Number(f.pct)), open: !!f.open }, c = f.crest || {};
      if (s.name.length < 2 || s.name.length > 40 || !/^[a-z0-9](-?[a-z0-9]){1,39}$/.test(s.slug) || !(s.pct >= 1 && s.pct <= 200)) no("Check the stall details. Names need 2 to 40 characters, and the address can only use letters, numbers and single dashes.");
      if (!["cape", "shield", "pennant", "round", "hex"].includes(c.shape) || !["plain", "halves", "stripe", "sash", "chevron", "quarters", "cross", "border"].includes(c.pattern) || ![c.a, c.b, c.ink].every((x) => /^#[0-9a-f]{6}$/.test(x)) || !/^([a-z-]{2,20}|=.{1,2})$/u.test(c.icon) || c.size != null && !(Number.isInteger(c.size) && c.size >= 50 && c.size <= 150)) no("Check the stall details. That crest can’t be used.");
      if (db.stalls.list.some((x) => x.id !== me.id && x.slug === s.slug)) no("That stall address is taken. Try another.");
      db.stalls.put({ id: me.id, ...s, crest: { shape: c.shape, pattern: c.pattern, a: c.a, b: c.b, ink: c.ink, icon: c.icon, size: (_a = c.size) != null ? _a : void 0 }, banner: f.banner === void 0 ? (_c = (_b = db.stalls.get(me.id)) == null ? void 0 : _b.banner) != null ? _c : null : art(f.banner), imported_at: (_e = (_d = db.stalls.get(me.id)) == null ? void 0 : _d.imported_at) != null ? _e : null });
    },
    importItems(db, me, rows, keepSold) {
      const s = stallOf(db, me), key2 = (r) => [r.card_id, r.finish, r.src, r.lang, +!!r.signed, +!!r.altered, +!!r.misprint, +(!!r.proxy !== !!r.flip)].join("|"), inc = /* @__PURE__ */ new Map();
      if (!Array.isArray(rows) || !rows.length) no("The file had no cards in it.");
      if (rows.length > 2e4) no("That file is too big. The limit is 20,000 rows.");
      for (const x of rows) {
        const qty = Math.round(Number(x.qty)), name = text(x.name, 200);
        if (!(qty > 0) || !name || !UUID2.test(x.card_id)) continue;
        const cond = pick(x.cond, CONDS, "NM"), r = { card_id: x.card_id, name, set: text(x.set, 10).toLowerCase(), set_name: text(x.set_name, 100), cn: text(x.cn, 12), rarity: text(x.rarity, 12), finish: pick(x.finish, FINISHES, "normal"), cond, src: cond, lang: text(x.lang, 8) || "en", signed: !!x.signed, altered: !!x.altered, misprint: !!x.misprint, proxy: !!x.proxy, qty, added: text(x.added, 30) };
        const o = inc.get(key2(r));
        if (o) {
          o.qty += qty;
          if (r.added && r.added < o.added) o.added = r.added;
        } else inc.set(key2(r), r);
      }
      if (!inc.size) no("The file had no cards in it.");
      const have = db.items(me.id), groups = /* @__PURE__ */ new Map(), sales = /* @__PURE__ */ new Map();
      let kept = 0;
      for (const r of have) groups.set(key2(r), [...groups.get(key2(r)) || [], r]);
      for (const k of db.claims.list) if (k.seller === me.id && (k.status === "sold" || k.status === "traded") && !k.done) sales.set(k.item, [...sales.get(k.item) || [], k]);
      for (const [k, r] of inc) {
        const g = groups.get(k) || [], sold = g.flatMap((x) => sales.get(x.id) || []), n = sold.reduce((t, x) => t + x.qty, 0), cur = g.reduce((t, x) => t + x.qty, 0);
        let want = Math.min(9999, r.qty);
        if (n && keepSold && want > cur) {
          const a = Math.min(n, want - cur);
          want -= a;
          kept += a;
        } else sold.forEach((x) => {
          x.done = 1;
        });
        for (const v of g.filter((x) => x.variant > 0).sort((a, b) => a.variant - b.variant)) {
          const p = Math.min(v.qty, want);
          want -= p;
          v.qty = p;
        }
        const base = g.find((x) => !x.variant);
        if (base) {
          if (!base.qty && want) base.since = Date.now();
          Object.assign(base, { qty: want, name: r.name, set: r.set, set_name: r.set_name, cn: r.cn, rarity: r.rarity, added: r.added });
        } else have.push({ ...r, id: uid(10), qty: want, in_deck: 0, override: null, hidden: false, flip: false, since: Date.now(), variant: 0 });
      }
      for (const [k, g] of groups) if (!inc.has(k)) g.forEach((r) => {
        r.qty = 0;
        (sales.get(r.id) || []).forEach((x) => {
          x.done = 1;
        });
      });
      const used = new Set(db.claims.list.filter((k) => k.seller === me.id).map((k) => k.item)), l = have.filter((r) => r.qty > 0 || used.has(r.id));
      l.forEach((r) => {
        r.in_deck = Math.min(r.in_deck, r.qty);
      });
      db.setItems(me.id, l);
      s.imported_at = iso();
      const on = l.filter((r) => r.qty > 0);
      return { rows: on.length, cards: on.reduce((t, r) => t + r.qty, 0), kept_sold: kept };
    },
    setCondition(db, me, id, c, n) {
      const r = mine(db, me, id), cond = pick(c, CONDS, r.cond), l = db.items(me.id), count = Math.round(Number(n));
      if (count >= r.qty) r.cond = cond;
      else {
        if (!(count >= 1) || count > r.qty - db.held(r.id)) no("Copies with dibs on them can’t be split off.");
        if (cond === r.cond) return;
        const same2 = l.find((x) => x.id !== r.id && x.cond === cond && SAME.every((k) => x[k] === r[k]));
        take(r, count);
        if (same2) same2.qty += count;
        else l.push({ ...r, id: uid(10), cond, qty: count, in_deck: 0, override: null, variant: Math.max(...l.filter((x) => x.card_id === r.card_id).map((x) => x.variant)) + 1 });
      }
      db.touch(me.id);
    },
    setItem(db, me, id, p) {
      const r = mine(db, me, id);
      if (p && "hidden" in p) r.hidden = !!p.hidden;
      if (p && "proxy" in p && !!p.proxy !== r.proxy) {
        r.proxy = !r.proxy;
        r.flip = !r.flip;
        r.since = Date.now();
        for (const k of db.claims.list) if (k.item === r.id && k.status === "held") k.card = { ...k.card, proxy: r.proxy || void 0 };
      }
      if (p && "price_override" in p) {
        const v = p.price_override;
        if (v != null && !(Number(v) >= 0 && Number(v) < 1e6)) no("That price doesn’t look right.");
        r.override = v == null ? null : cents(Number(v));
      }
      db.touch(me.id);
    },
    sell(db, me, id, q, buyer, price) {
      const r = mine(db, me, id), f = r.qty - db.held(r.id), qty = Math.round(Number(q)), p = Number(price) || 0;
      if (!(qty >= 1) || qty > f) no(`Only ${Math.max(0, f)} free to sell. Clear or sell the dibs first.`);
      if (p < 0) no("The price can’t be negative.");
      addClaim(db, r, me.id, { buyer_name: text(buyer, 30), qty, price: cents(p), status: "sold" });
      take(r, qty);
      db.touch(me.id);
    },
    dibs(db, me, want, note) {
      if (!Array.isArray(want) || want.length < 1 || want.length > 300) no("Pick between 1 and 300 cards.");
      const by = /* @__PURE__ */ new Map();
      for (const w of want) by.set(String(w.id), (by.get(String(w.id)) || 0) + Math.min(99, Math.max(0, Math.round(Number(w.qty)) || 0)));
      let placed = 0;
      const short = [];
      for (const [id, qty] of by) {
        if (!qty) continue;
        let r, s;
        for (const x of db.stalls.list) {
          r = db.items(x.id).find((y) => y.id === id);
          if (r) {
            s = x;
            break;
          }
        }
        if ((s == null ? void 0 : s.id) === me.id) no("You can’t call dibs on your own cards.");
        const n = r && s && s.open && shown(r) ? Math.min(qty, Math.max(0, r.qty - r.in_deck - db.held(r.id))) : 0;
        if (n) {
          const p = db.priced(r, s);
          addClaim(db, r, s.id, { buyer: me.id, buyer_name: me.name, qty: n, price: p.price, est: p.est && r.override == null, note: text(note, 300) });
          placed += n;
        }
        if (n < qty) short.push({ name: (r == null ? void 0 : r.name) || "A card that is gone", want: qty, got: n });
      }
      return { placed, short };
    },
    // Seller: held to sold or cleared, held again for 14 more days, sold back to held. Buyer: held to cancelled.
    setClaims(db, me, ids, to) {
      if (!["held", "sold", "cleared", "cancelled"].includes(to)) no("Unknown status.");
      for (const id of Array.isArray(ids) ? ids : []) {
        const k = db.claims.get(id);
        if (!k || k.status === "held" && !db.live(k)) continue;
        if (to === "cancelled" ? k.buyer !== me.id || k.status !== "held" : k.seller !== me.id || !(k.status === "held" || k.status === "sold" && to === "held")) continue;
        const r = db.items(k.seller).find((x) => x.id === k.item);
        if (to === "sold") k.iso = settle(db, k.buyer, k.card, k.qty);
        else if (k.status === "sold") unsettle(db, k);
        if (r && to === "sold") {
          take(r, k.qty);
          db.touch(k.seller);
        } else if (r && k.status === "sold") {
          r.qty += k.qty;
          db.touch(k.seller);
        }
        if (to === "held") k.expires = iso(Date.now() + HOLD);
        k.status = to === "held" && !k.buyer ? "cleared" : to;
        k.updated = iso();
        db.recount();
      }
    },
    setClaimPrice(db, me, id, v) {
      var _a;
      const k = db.claims.get(id), p = Number(v);
      if (!k || k.seller !== me.id || !(k.status === "sold" || db.live(k))) {
        no("Those dibs are gone.");
        return;
      }
      if (v === "" || v == null || !(p >= 0 && p < 1e6)) no("That price doesn’t look right.");
      const was = (_a = k.was) != null ? _a : k.price;
      k.price = cents(p);
      k.was = was === k.price ? void 0 : was;
      k.est = false;
    },
    send(db, me, other, body, x) {
      const p = db.people.get(String(other)), t = text(body, 1e3), now = iso();
      if (!p || p.id === me.id) {
        no("That person isn’t here any more.");
        return;
      }
      if (!t) no("Write something first.");
      const count = tooMany("msg:" + me.id, 80, "You’re sending a lot of messages. Wait 10 minutes, then carry on.");
      const id = pair(me.id, p.id), [a, b] = id.split("_"), k = db.talks.get(id) || db.talks.put({ id, a, b, n: 0, l: [], ua: 0, ub: 0 });
      k.l.push(about(x) ? [me.id === a ? 0 : 1, t, now, about(x)] : [me.id === a ? 0 : 1, t, now]);
      k.n++;
      if (k.l.length > 400) k.l = k.l.slice(-400);
      if (me.id === a) {
        k.ub++;
        k.ua = 0;
      } else {
        k.ua++;
        k.ub = 0;
      }
      count();
    },
    readThread(db, me, other) {
      const k = db.talks.get(pair(me.id, String(other)));
      if (k) {
        if (k.a === me.id) k.ua = 0;
        else k.ub = 0;
      }
    },
    saveDeck(db, me, d) {
      const name = text(d.name, 60);
      if (!name) no("Give the deck a name.");
      if (!Array.isArray(d.entries) || !d.entries.length || d.entries.length > 1e3) no("A deck needs between 1 and 1,000 lines.");
      const old = d.id ? db.decks.get(d.id) : void 0;
      if (d.id && (old == null ? void 0 : old.owner) !== me.id) no("That deck is gone.");
      const own = db.decks.list.filter((x) => x.owner === me.id);
      if (own.some((x) => x.id !== d.id && x.name === name)) no(`You already have a deck called ${name}.`);
      if (!old && own.length >= 200) no("You can keep up to 200 decks.");
      db.decks.put({ id: (old == null ? void 0 : old.id) || uid(), owner: me.id, name, updated_at: iso(), entries: d.entries.map((e) => ({ q: Math.min(999, Math.max(1, Math.round(Number(e.q)) || 1)), n: text(e.n, 200), s: text(e.s, 10), cn: text(e.cn, 12), f: pick(e.f, FINISHES, "normal") })) });
    },
    deleteDeck(db, me, id) {
      var _a;
      if (((_a = db.decks.get(id)) == null ? void 0 : _a.owner) === me.id) db.decks.drop(id);
    },
    saveInDeck(db, me, m) {
      for (const r of db.items(me.id)) r.in_deck = Math.min(r.qty, Math.max(0, Math.round(Number(m == null ? void 0 : m[r.id])) || 0));
      if (db.stalls.get(me.id)) db.touch(me.id);
    },
    // give, get and cash arrive from the caller's side. Passing an id edits or counters an open offer.
    saveTrade(db, me, x) {
      var _a, _b;
      const cash = cents(Number(x.cash) || 0), note = text(x.note, 300);
      if (!(((_a = x.give) == null ? void 0 : _a.length) + ((_b = x.get) == null ? void 0 : _b.length))) no("Add at least one card.");
      if (x.id) {
        const t = db.trades.get(x.id);
        if (!t || t.a !== me.id && t.b !== me.id || t.status !== "proposed") {
          no("That trade has already been answered.");
          return;
        }
        const m = t.a === me.id, give2 = lines(db, m ? x.give : x.get, t.a), get2 = lines(db, m ? x.get : x.give, t.b);
        Object.assign(t, { give: give2, get: get2, give_total: sum(give2), get_total: sum(get2), cash: m ? cash : -cash || 0, note, turn: m ? t.b : t.a, updated: iso() });
        return;
      }
      const o = x.partner_id ? db.people.get(x.partner_id) : null, name = (o == null ? void 0 : o.name) || text(x.partner, 30);
      if (x.partner_id && !o || (o == null ? void 0 : o.id) === me.id || !name) no("Choose who you’re trading with.");
      const give = lines(db, x.give, me.id), get = lines(db, x.get, (o == null ? void 0 : o.id) || null), id = uid();
      db.trades.put({ id, a: me.id, b: (o == null ? void 0 : o.id) || null, an: me.name, bn: name, give, get, give_total: sum(give), get_total: sum(get), cash, note, status: o ? "proposed" : "done", turn: (o == null ? void 0 : o.id) || null, updated: iso() });
      if (!o) {
        hand(db, id, give, me.id, null, name);
        get.forEach((x2) => settle(db, me.id, x2, x2.qty));
      }
    },
    answerTrade(db, me, id, yes) {
      const t = db.trades.get(id);
      if (!t || t.a !== me.id && t.b !== me.id || t.status !== "proposed") {
        no("That trade has already been answered.");
        return;
      }
      if (yes) {
        if (t.turn !== me.id) no("The other person has to accept this one.");
        hand(db, t.id, t.give, t.a, t.b, t.bn);
        hand(db, t.id, t.get, t.b, t.a, t.an);
        t.give.forEach((x) => settle(db, t.b, x, x.qty));
        t.get.forEach((x) => settle(db, t.a, x, x.qty));
        t.status = "done";
      } else t.status = t.turn === me.id ? "declined" : "cancelled";
      t.turn = null;
      t.updated = iso();
    },
    saveWants(db, me, l) {
      if (!Array.isArray(l) || l.length < 1 || l.length > 200) no("Post between 1 and 200 cards at a time.");
      for (const x of l) {
        const name = text(x.name, 200), set = text(x.set, 10).toLowerCase(), cn = text(x.cn, 12), max = x.max_price == null ? null : Number(x.max_price);
        if (!name) continue;
        if (max != null && !(max > 0 && max < 1e6)) no("That top price doesn’t look right.");
        const old = db.wants.list.find((w) => w.owner === me.id && normName(w.name) === normName(name) && w.set === set && w.cn === cn);
        db.wants.put({ id: (old == null ? void 0 : old.id) || uid(), owner: me.id, name, card_id: UUID2.test(x.card_id) ? x.card_id : (old == null ? void 0 : old.card_id) || "", set, cn, finish: pick(x.finish, ["any", "normal", "foil"], "any"), min_cond: pick(x.min_cond, CONDS, "DMG"), max_price: max, note: text(x.note, 200), at: (old == null ? void 0 : old.at) || iso(), qty: Math.min(999, Math.max(1, Math.round(Number(x.qty)) || 1)) });
      }
      if (db.wants.list.filter((w) => w.owner === me.id).length > 500) no("You can have up to 500 cards on your ISO list. Remove some first.");
    },
    deleteWant(db, me, id) {
      var _a;
      if (((_a = db.wants.get(id)) == null ? void 0 : _a.owner) === me.id) dropWant(db, id);
    },
    have(db, me, id) {
      const w = db.wants.get(id);
      if (!w) {
        no("That post is gone.");
        return;
      }
      if (w.owner === me.id) no("That one is yours.");
      if (!db.haves.list.some((h) => h.want === id && h.from === me.id)) db.haves.put({ id: uid(), want: w.id, from: me.id, at: iso() });
    },
    seenAlerts(db, me) {
      me.seen = alertsFor(db, me).map((a) => a.id);
    }
  };
  var ACCOUNT = {
    join(db, x) {
      const fail = tooMany("join", 40), name = text(x.name, 60).replace(/\s+/g, " "), code2 = props().getProperty("INVITE") || "";
      if (code2 && text(x.invite, 40).toUpperCase() !== code2) {
        fail();
        no("That invite code isn’t right. Ask whoever told you about the market.");
      }
      if (name.length < 2 || name.length > 30) no("Your name needs 2 to 30 characters.");
      if (byName(db, name)) no("Someone already uses that name. Try another.");
      const id = uid();
      return token(db.people.put({ id, name, pass: sign(id + goodKey(x.key)), v: 1, seen: [], joined: iso() }));
    },
    signIn(db, x) {
      const fail = tooMany("in:" + normName(String(x.name)), 10), p = byName(db, x.name);
      if (!p || !same(p.pass, sign(p.id + goodKey(x.key)))) {
        fail();
        no("That name and password don’t match.");
        return;
      }
      return token(p);
    },
    reset(db, x) {
      const fail = tooMany("in:" + normName(String(x.name)), 10), p = byName(db, x.name);
      if (!(p == null ? void 0 : p.reset) || p.reset.until < Date.now() || !same(p.reset.code, sign(p.id + text(x.code, 40).toUpperCase()))) {
        fail();
        no("That code isn’t right, or it ran out. Ask for a new one.");
        return;
      }
      p.pass = sign(p.id + goodKey(x.key));
      p.v++;
      delete p.reset;
      return token(p);
    }
  };
  var web = (url, o = {}) => UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Accept: "application/json" }, ...o });
  var StoreBusy = class extends Error {
    constructor(seconds, code2) {
      super(`Face to Face returned an error (${code2}). Prices will pick up again later.`);
      this.seconds = seconds;
    }
  };
  function store(path) {
    Utilities.sleep(700);
    let r;
    try {
      r = web("https://facetofacegames.com" + path);
    } catch {
      throw new StoreBusy(3600, "no answer");
    }
    const c = r.getResponseCode();
    if (c === 404) return null;
    if (c !== 200) throw new StoreBusy(Math.min(21600, Math.max(60, Number((r.getHeaders() || {})["Retry-After"]) || 3600)), String(c));
    try {
      return JSON.parse(r.getContentText());
    } catch {
      return null;
    }
  }
  var lookup = (p) => {
    var _a, _b, _c;
    return fromProduct(store(`/products/${encodeURIComponent(productHandle(p))}.js`)) || fromSearch((_c = (_b = (_a = store(`/search/suggest.json?resources%5Btype%5D=product&resources%5Blimit%5D=10&q=${encodeURIComponent(searchText(p))}`)) == null ? void 0 : _a.resources) == null ? void 0 : _b.results) == null ? void 0 : _c.products, p);
  };
  function scryfall(ids) {
    const r = web("https://api.scryfall.com/cards/collection", { method: "post", contentType: "application/json", payload: JSON.stringify({ identifiers: ids.map((id) => ({ id })) }) });
    if (r.getResponseCode() !== 200) no("Scryfall is busy. Try again in a minute.");
    return JSON.parse(r.getContentText()).data.map(compactCard);
  }
  var saveCards = (l, pack) => locked(() => {
    const db = new Db(), have = new Set(pack ? [] : db.packs.list.flatMap((p) => p.cards.map((c) => c.i))), add = l.filter((c) => !have.has(c.i));
    for (let i = 0; i < add.length; i += 75) db.packs.put({ id: pack || uid(), at: Date.now(), cards: add.slice(i, i + 75) });
    for (const c of l) db.learn(c.i)[0] = c.u;
    db.save();
  });
  function details(ms, owner) {
    const end = Date.now() + ms, db = new Db(), have = new Set(db.packs.list.flatMap((p) => p.cards.map((c) => c.i)));
    const lost = db.packs.list.flatMap((p) => p.cards).filter((c) => {
      var _a;
      return !((_a = db.known(c.i)) == null ? void 0 : _a[0]);
    });
    if (lost.length) saveCards(lost);
    const need = [...new Set((owner ? [owner] : db.stalls.list.map((s) => s.id)).flatMap((o) => db.items(o).filter((r) => r.qty > 0).map((r) => r.card_id)))].filter((i) => !have.has(i));
    if (!need.length) {
      const o = db.packs.list.find((p) => p.at < Date.now() - 45 * DAY);
      if (o) saveCards(scryfall(o.cards.map((c) => c.i)), o.id);
      return { done: 0, left: 0 };
    }
    let at = 0;
    const got = [];
    try {
      while (at < need.length && Date.now() < end) {
        if (at) Utilities.sleep(550);
        got.push(...scryfall(need.slice(at, at + 75)));
        at += 75;
      }
    } catch (e) {
      if (!got.length) throw e;
    }
    if (got.length) saveCards(got);
    return { done: got.length, left: got.length ? Math.max(0, need.length - at) : 0 };
  }
  var savePrices = (l) => locked(() => {
    const db = new Db(), day = Math.floor(Date.now() / DAY);
    for (const { p, f } of l) {
      const k = db.learn(p.card_id), i = 1 + FINISHES.indexOf(p.finish), o = k[i];
      k[i] = f ? [f.nm, f.pl, f.handle === productHandle(p) ? 0 : f.handle, day] : [o ? o[0] : 0, o ? o[1] : 0, o ? o[2] : 0, day];
    }
    db.save();
  });
  function rate() {
    const p = props();
    if (Date.now() - Number(p.getProperty("RATE_AT") || 0) < DAY) return;
    p.setProperty("RATE_AT", String(Date.now()));
    try {
      const r = Number(JSON.parse(web("https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1").getContentText()).observations[0].FXUSDCAD.v);
      if (r > 0.8 && r < 2.5) p.setProperty("RATE", String(r));
    } catch {
    }
  }
  var blocked = () => Number(props().getProperty("BLOCKED") || 0) > Date.now();
  var pause = (e) => props().setProperty("BLOCKED", String(Date.now() + e.seconds * 1e3));
  function queue(db) {
    const m = /* @__PURE__ */ new Map(), old = Math.floor((Date.now() - RECHECK) / DAY);
    for (const s of db.stalls.list) for (const r of db.items(s.id)) if (r.qty > 0 && !r.proxy && !m.has(r.card_id + r.finish)) {
      const k = db.known(r.card_id), p = k && k[1 + FINISHES.indexOf(r.finish)], day = p ? p[3] : 0;
      if (day <= old) m.set(r.card_id + r.finish, { card_id: r.card_id, name: r.name, cn: r.cn, set_name: r.set_name, finish: r.finish, day, usd: k && k[0] ? usdOf({ u: k[0] }, r.finish) : 0 });
    }
    return [...m.values()].sort((a, b) => a.day - b.day || b.usd - a.usd);
  }
  function prices(ms) {
    rate();
    const q = queue(new Db()), p = props();
    if (!q.length) return { done: 0, left: 0 };
    if (blocked()) return { left: q.length, stopped: "Face to Face asked for a break. Prices will pick up again later." };
    if (!locked(() => {
      if (Number(p.getProperty("LEASE") || 0) > Date.now()) return false;
      p.setProperty("LEASE", String(Date.now() + ms + 3e4));
      return true;
    })) return { left: q.length, busy: true };
    const end = Date.now() + ms, got = [];
    let stopped;
    try {
      for (const c of q) {
        if (Date.now() > end) break;
        got.push({ p: c, f: lookup(c) });
      }
    } catch (e) {
      if (!(e instanceof StoreBusy)) throw e;
      stopped = e.message;
      pause(e);
    } finally {
      if (got.length) savePrices(got);
      p.deleteProperty("LEASE");
    }
    return { done: got.length, left: q.length - got.length, stopped };
  }
  function storeCards(me, id, name, set_name) {
    const s = STORES.find((x) => x.id === id), n = text(name, 200), set = text(set_name, 100), c = CacheService.getScriptCache();
    if (!s || !n) {
      no("That store isn’t on the list.");
      return [];
    }
    const k = `st:${s.id}:${hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, normName(n) + "|" + (s.kind === "binder" ? set.toLowerCase() : ""), Utilities.Charset.UTF_8)).slice(0, 40)}`, old = c.get(k);
    if (old) return JSON.parse(old);
    notDown(s);
    tooMany("st:" + me.id, 90, "That’s a lot of store lookups. Wait 10 minutes, then carry on.")();
    const l = read(s, askStore(s, n, set)), j = JSON.stringify(l);
    if (j.length < 9e4) c.put(k, j, 3600);
    return l;
  }
  function storeStock(me, id, wants) {
    const s = STORES.find((x) => x.id === id), c = CacheService.getScriptCache(), end = Date.now() + 2e4, out2 = [];
    if (!s || !Array.isArray(wants)) {
      no("That store isn’t on the list.");
      return [];
    }
    for (const v of wants.slice(0, 8)) {
      if (out2.length && Date.now() > end) break;
      const w = { name: text(v == null ? void 0 : v.name, 200), finish: pick(v == null ? void 0 : v.finish, ["any", "normal", "foil"], "any"), min: pick(v == null ? void 0 : v.min, CONDS, "DMG"), set: text(v == null ? void 0 : v.set, 10).toLowerCase() || void 0, cn: text(v == null ? void 0 : v.cn, 12) || void 0 };
      if (!w.name) {
        out2.push(null);
        continue;
      }
      const k = `sk:${s.id}:${hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, [normName(w.name), w.finish, w.min, w.set, w.cn].join("|"), Utilities.Charset.UTF_8)).slice(0, 40)}`, old = c.get(k);
      if (old) {
        out2.push(JSON.parse(old));
        continue;
      }
      try {
        notDown(s);
        tooMany("sk:" + me.id, 300, "That’s a lot of cards to check. Wait 10 minutes, then carry on.")();
        if (out2.length) Utilities.sleep(300);
        const h = read(s, askStock(s, w));
        c.put(k, JSON.stringify(h), 3600);
        out2.push(h);
      } catch (e) {
        if (out2.length) break;
        throw e;
      }
    }
    return out2;
  }
  var down = (s) => `${s.name}’s site isn’t answering right now. Try again in a few minutes.`;
  var notDown = (s) => {
    if (CacheService.getScriptCache().get("down:" + s.id)) no(down(s));
  };
  function read(s, run) {
    let x = run.next(), first = true;
    try {
      while (!x.done) {
        if (!first) Utilities.sleep(300);
        first = false;
        const r = web(x.value), code2 = r.getResponseCode();
        if (code2 !== 200 && code2 !== 404) throw new Error("answered " + code2);
        x = run.next(code2 === 404 ? null : JSON.parse(r.getContentText()));
      }
    } catch (e) {
      console.error(s.id, e && e.message);
      CacheService.getScriptCache().put("down:" + s.id, "1", 300);
      no(down(s));
    }
    return x.value;
  }
  var SLOW = {
    storeCards,
    storeStock,
    syncCards(me) {
      rate();
      return details(15e3, me.id);
    },
    syncPrices: () => prices(2e4),
    quote(_me, card_id, f) {
      var _a;
      rate();
      const db = new Db(), finish = pick(f, FINISHES, "normal"), i = 1 + FINISHES.indexOf(finish);
      if (!UUID2.test(card_id)) no("That card could not be found.");
      let card = db.packs.list.flatMap((p2) => p2.cards).find((c) => c.i === card_id);
      if (!card) {
        [card] = scryfall([card_id]);
        if (!card) {
          no("That card could not be found.");
          return;
        }
      }
      let p = ((_a = db.known(card_id)) == null ? void 0 : _a[i]) || null;
      const now = Math.floor((Date.now() - RECHECK) / DAY);
      if ((!p || p[3] <= now) && !blocked()) try {
        const q = { card_id, name: card.n, cn: card.cn, set_name: card.sn, finish }, r = lookup(q);
        savePrices([{ p: q, f: r }]);
        if (r) p = [r.nm, r.pl];
      } catch (e) {
        if (!(e instanceof StoreBusy)) throw e;
        pause(e);
      }
      return { nm: p ? p[0] : 0, pl: p ? p[1] : 0, usd: usdOf(card, finish), rate: db.rate };
    }
  };
  function answer(body) {
    let db = new Db(), me;
    const calls = body.calls.slice(0, 20), rev = (talk) => `${talk ? "T" + props().getProperty("TREV") : props().getProperty("REV")}:${Math.floor(Date.now() / 36e5)}`;
    const person = () => me === void 0 ? me = who(db, body.token) : me, need = () => person() || no("Sign in first.");
    const fresh = () => {
      db = new Db();
      me = void 0;
    };
    const run = () => calls.map((c) => {
      var _a;
      const a = Array.isArray(c.a) ? c.a : [], own = (o) => Object.prototype.hasOwnProperty.call(o, c.m) ? o[c.m] : void 0;
      try {
        const read2 = own(READ), write = own(WRITE), account = own(ACCOUNT), slow = own(SLOW);
        if (read2) {
          const r = rev(read2.talk);
          if (c.r && c.r === r) return { ok: 1, same: 1 };
          return { ok: 1, r, d: (_a = read2.run(db, read2.open ? person() : need(), ...a)) != null ? _a : null };
        }
        if (write) {
          const d = write(db, need(), ...a);
          db.save();
          return { ok: 1, d: d != null ? d : null };
        }
        if (account) {
          const d = account(db, a[0] || {});
          db.save();
          return { ok: 1, d };
        }
        if (slow) {
          const p = need();
          const d = slow(p, ...a);
          fresh();
          return { ok: 1, d };
        }
        return { error: "Unknown call." };
      } catch (e) {
        fresh();
        if (!e.oops) console.error(c.m, e && e.stack);
        return { error: e.oops ? e.message : "Something went wrong in the market’s sheet. Try again.", out: e.message === "Sign in first." || void 0 };
      }
    });
    const res = calls.some((c) => WRITE[c.m] || ACCOUNT[c.m]) ? locked(run) : run();
    return { res };
  }
  var reply = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  function doPost(e) {
    try {
      return reply(answer(JSON.parse(e.postData.contents)));
    } catch (x) {
      if (!x.oops) console.error(x && x.stack);
      return reply({ error: x.oops ? x.message : "Something went wrong in the market’s sheet. Try again." });
    }
  }
  var doGet = () => reply({ market: "Market Square", ready: !!props().getProperty("SECRET") });
  var code = (n) => {
    const L = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
    return Array.from({ length: n }, (_, i) => L[(b[i] + 256) % 256 % L.length]).join("");
  };
  var say = (t) => {
    console.log(t);
    try {
      SpreadsheetApp.getUi().alert(t);
    } catch {
    }
  };
  function setup() {
    const p = props();
    p.setProperty("SHEET", SpreadsheetApp.getActive().getId());
    if (!p.getProperty("SECRET")) p.setProperty("SECRET", Utilities.getUuid() + Utilities.getUuid());
    if (p.getProperty("INVITE") == null) p.setProperty("INVITE", code(6));
    if (!p.getProperty("REV")) bump();
    locked(() => {
      const d = new Db();
      void [d.people, d.stalls, d.piles, d.claims, d.decks, d.trades, d.wants, d.haves, d.talks, d.packs, d.shards];
    });
    if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === "keepPrices")) ScriptApp.newTrigger("keepPrices").timeBased().everyHours(1).create();
    say(`Market Square is ready. Your invite code is ${p.getProperty("INVITE")}. Friends need it once, when they create an account.

Next: Deploy > New deployment > Web app.`);
  }
  var keepPrices = () => {
    for (const f of [() => details(6e4), () => prices(18e4)]) try {
      f();
    } catch (e) {
      console.error(e && e.stack);
    }
  };
  var onOpen = () => SpreadsheetApp.getUi().createMenu("Market Square").addItem("Set up", "setup").addItem("Show invite code", "showInvite").addItem("New invite code", "newInvite").addItem("Help someone who forgot their password", "helpSignIn").addToUi();
  var showInvite = () => say(`Invite code: ${props().getProperty("INVITE") || "none, anyone can join"}`);
  var newInvite = () => {
    props().setProperty("INVITE", code(6));
    showInvite();
  };
  function helpSignIn() {
    const ui = SpreadsheetApp.getUi(), r = ui.prompt("Who forgot their password? Type their name.");
    if (r.getSelectedButton() !== ui.Button.OK) return;
    const c = code(8), n = locked(() => {
      const db = new Db(), p = byName(db, r.getResponseText());
      if (p) {
        p.reset = { code: sign(p.id + c), until: Date.now() + 2 * DAY };
        db.save();
      }
      return p == null ? void 0 : p.name;
    });
    say(n ? `Give ${n} this code: ${c}

They choose “Forgot password?” on the sign-in page and type it in. It works once, for two days.` : "Nobody has that name.");
  }
  return __toCommonJS(server_exports);
})();
function doGet(e) { return Market.doGet(e); }
function doPost(e) { return Market.doPost(e); }
function onOpen(e) { return Market.onOpen(e); }
function setup(e) { return Market.setup(e); }
function keepPrices(e) { return Market.keepPrices(e); }
function showInvite(e) { return Market.showInvite(e); }
function newInvite(e) { return Market.newInvite(e); }
function helpSignIn(e) { return Market.helpSignIn(e); }
