# Market Square

Market stalls for Magic players, built to slot into the Merchant's Corner at Gathering Grounds. Members open a stall from a ManaBox export, shoppers search it and call dibs, and everyone settles up in person. No payments are handled here.

- **Stalls**: one per member, with its own link, crest, pickup area and pricing (a % of Face to Face, in CAD).
- **Search**: by name, or `t:goblin mv<=3 cad<5`, plus a full filter menu.
- **Market search**: one box looks for a card across every open stall.
- **Shop a decklist**: paste a list and every stall gets searched, by lowest price or fewest stalls. Call dibs on the lot. Whatever no stall has gets checked at your local stores, and the rest can go on your ISO list.
- **Sell to a store**: what each local store you switch on pays for a card, and what it has on the shelf.
- **ISO board**: post cards you're after, one at a time or as a pasted list, with a printing, finish, condition or top price if you're picky. You get an alert when one turns up, and sellers can say "I have this".
- **Dibs**: claimed cards fade out under a "Dibs by Alex" sticker. They run out after 14 days unless the seller holds them longer, clears them or marks them sold.
- **Decks**: private to you. Cards in them are tagged "In deck" and can't be claimed.
- **Log**: sold and traded cards leave the market and stay in your log.
- **Trades**: lay out both sides, see who owes what, and both people get the record.

With no backend configured, the site runs as a sample market in the browser: `npm install && npm run dev`.

## Go live

There are two ways to run it. For a playgroup trial, use a **Google Sheet**: follow [apps-script/README.md](apps-script/README.md). For the real thing, use **Supabase**, below. The site picks Supabase if both are set.

### With Supabase

You need a free [Supabase](https://supabase.com) project and this repo on GitHub.

1. **Database.** In Supabase, open **SQL Editor**, paste all of `supabase/migrations/20261231000000_market.sql`, and run it once.
2. **Worker.** It fetches card details and prices. With the [Supabase CLI](https://supabase.com/docs/guides/cli): `supabase link`, then `supabase functions deploy market-sync`.
3. **Sign-in links.** Under **Authentication > URL Configuration**, set the Site URL to your page's address, `https://<you>.github.io/<repo>/`.
4. **Connect.** In GitHub, under **Settings > Secrets and variables > Actions > Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from Supabase's API settings. The publishable (or anon) key is meant to be public. Never put the secret or service key here.
5. **Publish.** Under **Settings > Pages**, choose **GitHub Actions**, then run the **Deploy** workflow.
6. **Open your stall.** Create an account, pick a name, build a stall, and upload your ManaBox CSV under **My stall > Setup**.

The page also publishes before Supabase is connected. It then shows the sample market, which is handy for showing people around.

### Prices that fill in by themselves

"Check prices now" works while the page is open. To run it in the background, pick a long random secret and:

```
supabase secrets set MARKET_CRON_SECRET=<secret>
```

Then enable the `pg_cron` and `pg_net` extensions in Supabase and run:

```sql
select cron.schedule('market-prices', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://<project>.supabase.co/functions/v1/market-sync',
    headers := '{"Content-Type":"application/json","x-cron-secret":"<secret>"}'::jsonb,
    body := '{}'::jsonb, timeout_milliseconds := 120000)
$$);
```

### Google sign-in (optional)

Set it up under **Authentication > Providers** in Supabase, then add a `VITE_GOOGLE_SIGN_IN` variable set to `true`.

## Good to know

- **Face to Face prices.** The store has no public price API, so the worker reads its ordinary product pages one at a time, slowly, and stops when asked to. It could break or be blocked. They run a partner API, which is worth asking about before this gets many users. Until a card is checked, or if the store doesn't list it, you see an estimate from US prices marked `~`.
- **Conditions.** Face to Face lists near mint and played. LP uses the played price. MP, HP and DMG are 85%, 65% and 40% of it. Change this in `src/market/lib/card.ts` (and its copy next to the worker) and in `market_calc` in the database.
- **ManaBox** has no way for other apps to read a collection, so updating means uploading a fresh export. That keeps dibs, prices, conditions and the log. Cards you've sold stay off the market even if they're still in the file.
- **Proxies** are listed with a Proxy tag and no market value. The seller sets the price. They count toward decks and never answer an ISO post.
- **ISO posts come down by themselves** when a seller marks your dibs sold or a trade is done. Anyone can switch that off, and undoing a sale puts the post back.
- **Local stores** are listed in `src/market/lib/stores.ts` (copied next to the worker). Magic Stronghold publishes what it pays. Bastion Games and House of Cards only show that after a login, so the site links to their buylists and lets people note a price for themselves. It doesn't go around the login. To show those prices, ask the stores or BinderPOS for access. Bastion Games is marked `link_only`: their terms rule out scraping without written permission, so nothing is fetched from their site. Take the flag off once they agree.

- **Dibs length** is 14 days. It's set in two places in the migration: the `expires_at` default and `market_set_claims`.
- **Alerts** show inside the site: a badge, and a message if it's open. They're checked as you use it and every two minutes while a tab is open. There are no emails or phone notifications.

## Tests

`npm test` covers the logic, and drives the Google Sheet backend through the real client on a stand-in sheet. After changing `apps-script/server.ts`, run `npm run build:script`. `npm run test:db` and `npm run test:api` run the database rules and the client against a real local Postgres.

Moving this into the main site? Start with [AGENTS.md](AGENTS.md).

Card images load straight from Scryfall as people browse; nothing is stored here. Some previews block outside images, in which case you'll see plain stand-ins.

Card data and images are from [Scryfall](https://scryfall.com). This is unofficial fan content, not approved or endorsed by Wizards of the Coast.
