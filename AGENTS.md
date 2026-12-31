# Moving Market Square into the main site

For the developer or coding agent joining this to Gathering Grounds (built with Lovable: React, TypeScript and, presumably, Supabase. Check that first).


> **Two backends.** The owner is trialling this on a Google Sheet (`apps-script/`, `src/market/api/appsScript.ts`) until Gathering Grounds' own Supabase is available. Both implement `MarketApi`, so the screens don't care which is behind them. For the merge, use the Supabase one and leave `apps-script/`, `ScriptSignIn.tsx` and `appsScript.ts` behind. If a rule changes in one backend, change it in the other: `server.ts` mirrors the `market_*` functions in the migration.

## What moves and what doesn't

| Path | Move it? |
| --- | --- |
| `src/market/` | Yes, the whole folder. It imports nothing from outside itself. |
| `supabase/migrations/20261231000000_market.sql` | Yes, into the site's own Supabase project |
| `supabase/functions/market-sync/` | Yes |
| `src/host/`, `index.html`, `vite.config.ts` | No. They stand in for the main site. |

Packages it needs: `react` 18+, `@supabase/supabase-js` 2, `lucide-react`. Fonts: Almendra 700 (titles, card names, stickers), Hanken Grotesk variable (everything else, including all prices).

## Mounting it

`MarketApp` gets its user, router and backend from the host. It has no router and no sign-in of its own.

```tsx
import { MarketApp, createSupabaseApi } from '@/market';
import { supabase } from '@/integrations/supabase/client';

const api = createSupabaseApi(supabase); // once, at module level

<MarketApp
  api={api}
  user={session ? { id: session.user.id } : null}
  path={pathInsideTheMarket}                 // "/", "/s/<stall>", "/s/<stall>/<card>", "/shop", "/sell", "/iso", "/dibs", "/mine/<tab>", "/trades/...", "/inbox/<person>"
  navigate={(to) => navigate('/merchants-corner' + to)}
  theme="dark"                                // or "parchment" to sit on the site's light pages
  onSignIn={() => navigate('/auth?mode=signin&returnTo=' + encodeURIComponent(location.pathname))}
/>
```

Use a catch-all route such as `/merchants-corner/*` (TanStack Router: `merchants-corner.$.tsx`) and pass the part after `/merchants-corner` as `path`. The app uses `window`, `indexedDB` and `<dialog>`, so on a server-rendered site load it on the client only. "Copy link to my stall" in `screens/MyStall.tsx` builds a `#/s/...` link for this standalone site: change it to the real route.

## Decisions to make

1. **Who can have a stall.** `market_can_sell(user_id)` in the migration returns `true`. Replace its body with the subscription check. It already guards saving a stall, listing it, viewing it and calling dibs on it. An expired member's stall disappears from the market and their data stays.
2. **Display names.** Every member who shops or sells has a row in `market_profiles`. If the site has its own profiles, copy names in with a trigger on that table and members will never see the "What should people call you?" screen. Names must be unique here because they identify who has dibs.
3. **Members only?** Browsing works signed out. To close it, revoke `market_row`, `market_stall` and `market_card_data` from `anon` and guard the route.
4. **XP and reputation.** Good hooks: `market_claims` changing to `sold` and `market_trades` changing to `done`.

5. **ISO alerts outside the site.** `market_my_alerts()` works out matches when a member looks. For emails, run the same query for everyone on a timer, record rows in `market_alerts`, and send through the site's email provider.

## Look

All CSS is under `.gg-market` with `gg-` class names. Colours, fonts and edges are variables at the top of `market.css`, with a `parchment` set for light pages. Override them there rather than in components. Set `--gg-bottom` to the height of the site's fixed bottom nav on phones, so the basket bar sits above it.

The look, as chosen by the owner: worn stone browns, forged thin edges with brass corners, quest-log lettering, dark red buttons, and a glow on each card in Magic's rarity colours (`--uncommon`, `--rare`, `--mythic`, `--special`; commons stay plain), only on cards worth `GLOW_FROM` ($25 CAD) or more at Face to Face. The logo is `src/host/logo.svg` (a brass stall beside the name, with the Almendra lettering turned into outlines), and `icon.svg` is its small square version. Keep prices in the plain font so digits are never misread. Don't recolour or cover card images: Scryfall asks for that. Avoid pixel fonts and chunky bevels, which the owner turned down.

The icons in `ui/Icons.tsx` are engraved brass, one metal with cut lines, chosen by the owner over woodcut, enamel and painted versions. If you have the site's artwork, return those images from `Icon` instead; the names are `stall`, `spyglass`, `seal`, `chest`, `scales`, `letter` and `lantern`.

## Scryfall's rules for images and data

- Never recolour, blur or stretch card images, or cover the artist and copyright line. Claimed cards fade with opacity for this reason, not a grey filter.
- Cropped art (the banners) needs the artist named on the same screen.
- Card data can't sit behind a paywall. Charging for a stall is a separate thing from charging to look at cards, so keep browsing open or behind a free account.

## Rules worth keeping

- Shoppers never read tables. They go through `market_*` functions, which is what keeps deck names, notes, hidden cards and trades private. If you add a function, revoke it from `public`, `anon` and `authenticated`, then grant what's needed. Supabase grants new functions to everyone by default.
- Dibs run out by time, not by a job: a `held` claim only counts while `expires_at > now()`. Any new query on held claims needs both checks.
- `market_dibs` locks the card row before counting. That lock is why two people can't claim the same copy.
- `in_deck` counts are worked out in the seller's browser (`allocateDecks`) and saved each time My stall opens.
- Proxies are listed with a tag that follows them into dibs, trades and logs. They never get a market value and never answer an ISO post. The seller's own tag (`flip` in the sheet, `proxy_tag` in SQL) beats the import file's.
- Trade lines carry `face`, the market value worked out by the backend, so a value typed by hand is visible to both sides.
- Messages go through functions only. There's a limit of 80 in 10 minutes and no blocking yet: add that before opening the market beyond people who know each other.
- Crests are drawn from a fixed set of parts, never uploaded. `market_crest_ok` in SQL and `Crest.tsx` list the same shapes and patterns. `icon` can be `none`, and `size` (50 to 150) scales it.
- A collection's total value is for its owner only. It's added up in the browser on My stall, and no function returns it. Keep it off the stall page, even for the owner, so that page matches what shoppers see.
- `stores.ts` exists twice too, for the same reason. `askStore` is a generator that yields addresses and gets answers, because Apps Script can't wait on promises and Deno can't do without them. Keep its pauses and page limits: these are small shops.
- `askStock` in `stores.ts` finds the cheapest copy in stock and runs for whole decks, so it reads as few pages as it can. The screen (`ui/Nearby.tsx`) sends 6 cards at a time and stops at 100. Answers are kept for an hour. Don't raise these without asking the stores.
- Buy prices come only from pages a store shows to everyone. Don't call BinderPOS's private buylist endpoints.
- `settle` in `server.ts`, `market_settle` in SQL and `settle` in `demo.ts` take copies off ISO posts after a sale or trade. The sale keeps what it took down (`iso` / `settled`) so an undo can put it back. Trades can't be undone, so they don't.
- `lib/shop.ts` picks copies for a whole list. It runs in the browser on what `shop()` returns, so options change instantly.
- `card.ts` exists twice, and `conditionValue` in it mirrors `market_calc` in SQL. Change them together. `npm test` checks the two files match.
- Keep the pauses in `market-sync`. Scryfall allows two bulk requests a second, and Face to Face owes us nothing.
- Run `npm run test:db` after any database change.
