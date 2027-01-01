-- Market Square: everything is prefixed market_ so it can sit beside another app's tables.
-- Rule of thumb: shoppers read stalls through functions, never the tables, so private columns stay private.

create table public.market_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 30),
  iso_auto boolean not null default true,    -- buying or trading for a card takes it off their ISO list
  stores text[] check (cardinality(stores) <= 50),  -- local stores switched on, see src/market/lib/stores.ts. Null means all of them.
  created_at timestamptz not null default now()
);
create unique index market_profiles_name on public.market_profiles (lower(display_name));

-- A crest is drawn from parts, never uploaded. Keep in step with src/market/ui/Crest.tsx
create function public.market_crest_ok(c jsonb) returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(c) = 'object' and coalesce(c->>'shape' in ('cape','shield','pennant','round','hex'), false)
    and coalesce(c->>'pattern' in ('plain','halves','stripe','sash','chevron','quarters','cross','border'), false)
    and coalesce(c->>'a' ~ '^#[0-9a-f]{6}$' and c->>'b' ~ '^#[0-9a-f]{6}$' and c->>'ink' ~ '^#[0-9a-f]{6}$', false)
    and coalesce(c->>'icon' ~ '^[a-z-]{2,20}$' or c->>'icon' ~ '^=.{1,2}$', false)
    and coalesce(c->>'size', '100') ~ '^([5-9][0-9]|1[0-4][0-9]|150)$' and octet_length(c::text) < 300 $$;

create table public.market_stalls (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.market_profiles(user_id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9](-?[a-z0-9]){1,39}$'),
  name text not null check (char_length(name) between 2 and 40),
  blurb text not null default '' check (char_length(blurb) <= 200),
  area text not null default '' check (char_length(area) <= 60),   -- where people can pick up
  crest jsonb not null check (public.market_crest_ok(crest)),
  price_pct int not null default 100 check (price_pct between 1 and 200),
  is_open boolean not null default false,
  banner jsonb check (banner is null or (jsonb_typeof(banner) = 'object' and coalesce(banner->>'id' ~ '^[0-9a-f-]{36}$', false) and coalesce((banner->>'y')::numeric between 0 and 100, false) and octet_length(banner::text) < 800)),  -- card art: id, name, artist, y
  imported_at timestamptz,
  created_at timestamptz not null default now()
);

-- Shared card facts and prices. Only the market-sync function (service role) writes these.
create table public.market_cards (
  id uuid primary key,                       -- Scryfall ID
  data jsonb not null,                       -- compact card, see src/market/lib/card.ts
  usd numeric, usd_foil numeric, usd_etched numeric,
  synced_at timestamptz not null default now()
);
create table public.market_prices (
  card_id uuid not null,
  finish text not null check (finish in ('normal','foil','etched')),
  nm numeric, pl numeric,                    -- Face to Face Games, CAD. Null means not listed there.
  handle text,
  checked_at timestamptz not null default now(),
  primary key (card_id, finish)
);
create table public.market_settings (
  id boolean primary key default true check (id),
  usd_cad numeric not null default 1.37,
  rate_at timestamptz,
  busy_until timestamptz,
  blocked_until timestamptz
);
insert into public.market_settings default values;

create table public.market_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.market_profiles(user_id) on delete cascade,
  card_id uuid not null,
  name text not null, set_code text not null default '', set_name text not null default '', cn text not null default '', rarity text not null default '',
  finish text not null default 'normal' check (finish in ('normal','foil','etched')),
  condition text not null default 'NM' check (condition in ('NM','LP','MP','HP','DMG')),
  src_condition text not null default 'NM',  -- what the import file says; condition can be changed here
  language text not null default 'en',
  signed boolean not null default false, altered boolean not null default false, misprint boolean not null default false, proxy boolean not null default false,
  proxy_tag boolean,                         -- the seller's own answer, if it differs from the import file's proxy column
  variant int not null default 0,            -- >0 for copies split off into another condition
  qty int not null check (qty >= 0),
  in_deck int not null default 0 check (in_deck >= 0),
  price_override numeric check (price_override >= 0 and price_override < 1000000),
  hidden boolean not null default false,
  added_at timestamptz,
  constraint market_items_key unique (owner_id, card_id, finish, src_condition, language, signed, altered, misprint, proxy, variant)
);
-- Lower-case, no accents, front face only: "Lórien Revealed" and "lorien revealed" are the same card.
create function public.market_norm(p text) returns text language sql immutable set search_path = '' as $$
  select btrim(lower(translate(split_part(p, ' // ', 1), 'áàâäãåéèêëíìîïóòôöõúùûüñçÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇ’', 'aaaaaaeeeeiiiiooooouuuuncAAAAAAEEEEIIIIOOOOOUUUUNC'''))) $$;
create index market_items_name on public.market_items (public.market_norm(name)) where qty > 0;
create index market_items_owner on public.market_items (owner_id) where qty > 0;
create index market_items_card on public.market_items (card_id, finish);

-- One row per claim. Held = dibs. Sold/traded rows are the seller's permanent log.
create table public.market_claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid references public.market_items(id) on delete set null,
  seller_id uuid not null references public.market_profiles(user_id) on delete cascade,
  buyer_id uuid references public.market_profiles(user_id) on delete set null,
  buyer_name text not null default '',
  qty int not null check (qty > 0),
  unit_price numeric not null default 0,
  was numeric,                               -- the price before the seller changed it
  est boolean not null default false,
  status text not null default 'held' check (status in ('held','sold','cleared','cancelled','traded')),
  expires_at timestamptz not null default now() + interval '14 days',  -- held rows past this stop counting; readers see them as 'expired'
  reconciled boolean not null default false,  -- the seller's import file no longer contains these copies
  trade_id uuid,
  note text not null default '' check (char_length(note) <= 300),
  card jsonb not null,                       -- snapshot: name, set, cn, finish, condition, card_id
  settled jsonb,                             -- ISO posts this sale took down, to put back if it's undone
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index market_claims_item on public.market_claims (item_id) where status = 'held';
create index market_claims_seller on public.market_claims (seller_id, updated_at desc);
create index market_claims_buyer on public.market_claims (buyer_id, updated_at desc);

create table public.market_decks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.market_profiles(user_id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  entries jsonb not null check (jsonb_typeof(entries) = 'array'),
  updated_at timestamptz not null default now(),
  unique (owner_id, name)
);

-- give/get and cash are from the proposer's side. cash > 0: proposer pays. cash < 0: proposer is paid.
create table public.market_trades (
  id uuid primary key default gen_random_uuid(),
  proposer_id uuid references public.market_profiles(user_id) on delete set null,
  partner_id uuid references public.market_profiles(user_id) on delete set null,
  proposer_name text not null, partner_name text not null,
  give jsonb not null default '[]', get jsonb not null default '[]',
  give_total numeric not null default 0, get_total numeric not null default 0,
  cash numeric not null default 0,
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'proposed' check (status in ('proposed','done','declined','cancelled')),
  turn uuid,                                 -- who has to answer
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index market_trades_a on public.market_trades (proposer_id, updated_at desc);
create index market_trades_b on public.market_trades (partner_id, updated_at desc);

-- In search of: a card someone wants. Nulls mean "any".
create table public.market_wants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.market_profiles(user_id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  key text generated always as (public.market_norm(name)) stored,
  card_id uuid,                              -- picture only
  set_code text not null default '', cn text not null default '',   -- filled in when only one printing will do
  finish text not null default 'any' check (finish in ('any','normal','foil')),
  min_cond text not null default 'DMG' check (min_cond in ('NM','LP','MP','HP','DMG')),
  max_price numeric check (max_price > 0 and max_price < 1000000),
  qty int not null default 1 check (qty between 1 and 999),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  unique (owner_id, key, set_code, cn)
);
create index market_wants_new on public.market_wants (created_at desc);

-- "match": a wanted card turned up on a stall. "have": a member said they have it.
create table public.market_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.market_profiles(user_id) on delete cascade,
  want_id uuid not null references public.market_wants(id) on delete cascade,
  kind text not null check (kind in ('match','have')),
  item_id uuid references public.market_items(id) on delete cascade,
  from_id uuid references public.market_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  unique nulls not distinct (want_id, kind, item_id, from_id)
);
create index market_alerts_user on public.market_alerts (user_id, created_at desc);

-- ---------- row security ----------
-- Private messages between two members. Reached only through the functions below.
create table public.market_messages (
  id bigint generated always as identity primary key,
  from_id uuid not null references public.market_profiles(user_id) on delete cascade,
  to_id uuid not null references public.market_profiles(user_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  about jsonb check (about is null or (jsonb_typeof(about) = 'object' and octet_length(about::text) < 1200)),  -- the card it's about
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (from_id <> to_id)
);
create index market_messages_pair on public.market_messages (least(from_id, to_id), greatest(from_id, to_id), id desc);
create index market_messages_from on public.market_messages (from_id, created_at desc);
create index market_messages_to on public.market_messages (to_id);

alter table public.market_messages enable row level security;
alter table public.market_profiles enable row level security;
alter table public.market_stalls enable row level security;
alter table public.market_cards enable row level security;
alter table public.market_prices enable row level security;
alter table public.market_settings enable row level security;
alter table public.market_items enable row level security;
alter table public.market_claims enable row level security;
alter table public.market_decks enable row level security;
alter table public.market_trades enable row level security;
alter table public.market_wants enable row level security;
alter table public.market_alerts enable row level security;

revoke all on public.market_profiles, public.market_stalls, public.market_cards, public.market_prices, public.market_settings,
  public.market_items, public.market_claims, public.market_decks, public.market_trades, public.market_wants, public.market_alerts, public.market_messages from anon, authenticated;
grant all on public.market_profiles, public.market_stalls, public.market_cards, public.market_prices, public.market_settings,
  public.market_items, public.market_claims, public.market_decks, public.market_trades, public.market_wants, public.market_alerts, public.market_messages to service_role;

grant select on public.market_profiles, public.market_stalls, public.market_items, public.market_claims, public.market_trades to authenticated;
grant select, insert, update, delete on public.market_decks to authenticated;
grant update (price_override, hidden, proxy_tag) on public.market_items to authenticated;

create policy "members find each other" on public.market_profiles for select to authenticated using (true);
create policy "own stall" on public.market_stalls for select to authenticated using (owner_id = auth.uid());
create policy "own items" on public.market_items for select to authenticated using (owner_id = auth.uid());
create policy "edit own items" on public.market_items for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "own claims" on public.market_claims for select to authenticated using (auth.uid() in (seller_id, buyer_id));
create policy "own decks" on public.market_decks for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, delete on public.market_wants to authenticated;
create policy "own wants" on public.market_wants for select to authenticated using (owner_id = auth.uid());
create policy "drop own wants" on public.market_wants for delete to authenticated using (owner_id = auth.uid());
create policy "own trades" on public.market_trades for select to authenticated using (auth.uid() in (proposer_id, partner_id));

-- ---------- helpers ----------
-- INTEGRATION HOOK: return false for members whose subscription doesn't include a stall.
create function public.market_can_sell(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$ select true $$;

-- Keep in step with conditionValue() in src/market/lib/card.ts
create function public.market_calc(p_nm numeric, p_pl numeric, p_usd numeric, p_rate numeric, p_cond text) returns numeric
language sql immutable set search_path = '' as $$
  select round(case
    when coalesce(p_nm, 0) > 0 then case p_cond when 'NM' then p_nm when 'LP' then coalesce(p_pl, p_nm * 0.8) when 'MP' then coalesce(p_pl, p_nm * 0.8) * 0.85 when 'HP' then coalesce(p_pl, p_nm * 0.8) * 0.65 else coalesce(p_pl, p_nm * 0.8) * 0.4 end
    else coalesce(p_usd, 0) * p_rate * case p_cond when 'NM' then 1 when 'LP' then 0.8 when 'MP' then 0.68 when 'HP' then 0.52 else 0.32 end
  end, 2) $$;

create view public.market_priced with (security_invoker = true) as
  select i.*, p.nm, p.pl, p.handle, p.checked_at, coalesce(i.proxy_tag, i.proxy) as is_proxy,
    coalesce(p.nm, 0) = 0 and not coalesce(i.proxy_tag, i.proxy) as est,
    case when coalesce(i.proxy_tag, i.proxy) then 0 else public.market_calc(p.nm, p.pl, case i.finish when 'foil' then coalesce(c.usd_foil, c.usd) when 'etched' then coalesce(c.usd_etched, c.usd_foil) else coalesce(c.usd, c.usd_foil) end, s.usd_cad, i.condition) end as value,
    st.price_pct, st.id as stall_id, st.is_open,
    coalesce((select sum(k.qty) from public.market_claims k where k.item_id = i.id and k.status = 'held' and k.expires_at > now()), 0)::int as held
  from public.market_items i
  join public.market_stalls st on st.owner_id = i.owner_id
  cross join public.market_settings s
  left join public.market_prices p on p.card_id = i.card_id and p.finish = i.finish
  left join public.market_cards c on c.id = i.card_id;
revoke all on public.market_priced from anon, authenticated;

create function public.market_me() returns public.market_profiles language plpgsql stable security definer set search_path = '' as $$
declare r public.market_profiles;
begin
  select * into r from public.market_profiles where user_id = auth.uid();
  if not found then raise exception 'Sign in and choose a display name first.' using errcode = 'P0001'; end if;
  return r;
end $$;

create function public.market_snapshot(i public.market_items) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('card_id', i.card_id, 'name', i.name, 'set', i.set_code, 'cn', i.cn, 'finish', i.finish, 'cond', i.condition, 'proxy', nullif(coalesce(i.proxy_tag, i.proxy), false))) $$;
-- Switching the proxy tag also corrects it on dibs that are still open.
create function public.market_retag() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.market_claims set card = public.market_snapshot(new) where item_id = new.id and status = 'held';
  return null;
end $$;
create trigger market_retag after update of proxy_tag on public.market_items for each row when (coalesce(old.proxy_tag, old.proxy) is distinct from coalesce(new.proxy_tag, new.proxy)) execute function public.market_retag();

-- ---------- account ----------
create function public.market_save_profile(p_name text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  p_name := btrim(regexp_replace(p_name, '\s+', ' ', 'g'));
  if char_length(p_name) not between 2 and 30 then raise exception 'Your name needs 2 to 30 characters.'; end if;
  insert into public.market_profiles (user_id, display_name) values (auth.uid(), p_name)
    on conflict (user_id) do update set display_name = excluded.display_name;
exception when unique_violation then raise exception 'Someone already uses that name. Try another.';
end $$;

create function public.market_save_stall(p_name text, p_slug text, p_blurb text, p_area text, p_crest jsonb, p_pct int, p_open boolean, p_banner jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.market_profiles := public.market_me();
begin
  if not public.market_can_sell(me.user_id) then raise exception 'Your membership doesn''t include a market stall.'; end if;
  insert into public.market_stalls (owner_id, name, slug, blurb, area, crest, price_pct, is_open, banner)
    values (me.user_id, btrim(p_name), lower(btrim(p_slug)), btrim(coalesce(p_blurb, '')), btrim(coalesce(p_area, '')), p_crest, p_pct, p_open, p_banner)
    on conflict (owner_id) do update set name = excluded.name, slug = excluded.slug, blurb = excluded.blurb, area = excluded.area, crest = excluded.crest, price_pct = excluded.price_pct, is_open = excluded.is_open, banner = excluded.banner;
exception
  when unique_violation then raise exception 'That stall address is taken. Try another.';
  when check_violation then raise exception 'Check the stall details. Names need 2 to 40 characters, and the address can only use letters, numbers and single dashes.';
end $$;

-- ---------- browsing (no account needed) ----------
create function public.market_row() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x->>'cards')::int desc), '[]') from (
    select jsonb_build_object('slug', s.slug, 'name', s.name, 'blurb', s.blurb, 'area', s.area, 'crest', s.crest, 'owner', p.display_name, 'pct', s.price_pct, 'banner', s.banner,
      'cards', (select coalesce(sum(i.qty), 0) from public.market_items i where i.owner_id = s.owner_id and not i.hidden), 'top', b.top, 'items', b.items) x
    from public.market_stalls s join public.market_profiles p on p.user_id = s.owner_id cross join lateral (
      select coalesce(jsonb_agg(t.card_id order by t.value desc nulls last, t.id), '[]') as top, coalesce(jsonb_agg(t.id order by t.value desc nulls last, t.id), '[]') as items from (
        select * from (select distinct on (v.card_id) v.card_id, v.id, v.value from public.market_priced v where v.owner_id = s.owner_id and v.qty > 0 and not v.hidden and v.qty > v.in_deck + v.held order by v.card_id, v.value desc nulls last, v.id) d order by d.value desc nulls last, d.id limit 30) t) b
    where s.is_open and public.market_can_sell(s.owner_id)) q $$;

create function public.market_stall(p_slug text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.market_stalls; own boolean;
begin
  select * into s from public.market_stalls where slug = lower(p_slug);
  own := s.owner_id is not distinct from auth.uid();
  if s.id is null or not (own or (s.is_open and public.market_can_sell(s.owner_id))) then return null; end if;
  return jsonb_build_object(
    'stall', jsonb_build_object('slug', s.slug, 'name', s.name, 'blurb', s.blurb, 'area', s.area, 'crest', s.crest, 'pct', s.price_pct, 'open', s.is_open, 'banner', s.banner, 'imported_at', s.imported_at, 'mine', own,
      'owner', (select display_name from public.market_profiles where user_id = s.owner_id), 'owner_id', s.owner_id),
    'items', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', v.id, 'card_id', v.card_id, 'name', v.name, 'set', v.set_code, 'set_name', v.set_name, 'cn', v.cn, 'rarity', v.rarity, 'finish', v.finish, 'cond', v.condition, 'lang', v.language,
        'signed', nullif(v.signed, false), 'altered', nullif(v.altered, false), 'misprint', nullif(v.misprint, false), 'proxy', nullif(v.is_proxy, false), 'hidden', nullif(v.hidden, false),
        'qty', v.qty, 'in_deck', nullif(v.in_deck, 0), 'held', nullif(v.held, 0), 'value', v.value, 'est', nullif(v.est, false), 'handle', case when not v.is_proxy then v.handle end, 'added', v.added_at,
        'price', coalesce(v.price_override, round(v.value * s.price_pct / 100, 2)), 'override', v.price_override, 'checked', case when own then v.checked_at is not null and not v.is_proxy end))), '[]')
      from public.market_priced v where v.owner_id = s.owner_id and v.qty > 0 and (own or not v.hidden)),
    'dibs', (select coalesce(jsonb_agg(jsonb_build_object('item', k.item_id, 'qty', k.qty, 'who', coalesce(p.display_name, k.buyer_name)) order by k.created_at), '[]')
      from public.market_claims k left join public.market_profiles p on p.user_id = k.buyer_id where k.seller_id = s.owner_id and k.status = 'held' and k.expires_at > now() and k.item_id is not null));
end $$;

create function public.market_card_data(p_ids uuid[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(data), '[]') from public.market_cards where id = any (p_ids[1:1500]) $$;

-- ---------- dibs ----------
create function public.market_dibs(p_items jsonb, p_note text default '') returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.market_profiles := public.market_me(); w record; i public.market_items; s public.market_stalls; v record; n int; placed int := 0; short jsonb := '[]';
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 300 then raise exception 'Pick between 1 and 300 cards.'; end if;
  for w in select (x->>'id')::uuid as id, sum(least(99, greatest(0, (x->>'qty')::int)))::int as qty from jsonb_array_elements(p_items) x group by 1 order by 1 loop
    continue when w.qty < 1;
    select * into i from public.market_items where id = w.id for update;   -- the lock is what stops double dibs
    select * into s from public.market_stalls where owner_id = i.owner_id;
    if i.owner_id = me.user_id then raise exception 'You can''t call dibs on your own cards.'; end if;
    n := 0;
    if i.id is not null and s.is_open and not i.hidden and public.market_can_sell(i.owner_id) then
      select * into v from public.market_priced where id = i.id;
      n := least(w.qty, greatest(0, i.qty - i.in_deck - v.held));
    end if;
    if n > 0 then
      insert into public.market_claims (item_id, seller_id, buyer_id, buyer_name, qty, unit_price, est, note, card)
        values (i.id, i.owner_id, me.user_id, me.display_name, n, coalesce(i.price_override, round(v.value * s.price_pct / 100, 2), 0), v.est and i.price_override is null, left(btrim(coalesce(p_note, '')), 300), public.market_snapshot(i));
      placed := placed + n;
    end if;
    if n < w.qty then short := short || jsonb_build_object('name', coalesce(i.name, 'A card that is gone'), 'want', w.qty, 'got', n); end if;
  end loop;
  return jsonb_build_object('placed', placed, 'short', short);
end $$;

-- Someone got p_qty copies of a card, so take that many off their ISO list, pickiest post first. Returns what changed.
create function public.market_settle(p_user uuid, p_card jsonb, p_qty int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare w public.market_wants; lft int := p_qty; k int; did jsonb := '[]';
begin
  if p_user is null or coalesce((p_card->>'proxy')::boolean, false) or not coalesce((select iso_auto from public.market_profiles where user_id = p_user), false) then return null; end if;
  for w in select * from public.market_wants where owner_id = p_user and key = public.market_norm(p_card->>'name')
      and (set_code = '' or (set_code = lower(coalesce(p_card->>'set', '')) and (cn = '' or cn = p_card->>'cn')))
      and (finish = 'any' or (finish = 'normal') = (p_card->>'finish' = 'normal'))
      and array_position(array['NM','LP','MP','HP','DMG'], coalesce(p_card->>'cond', 'NM')) <= array_position(array['NM','LP','MP','HP','DMG'], min_cond)
      order by set_code <> '' desc, created_at for update loop
    exit when lft < 1;
    k := least(lft, w.qty); lft := lft - k; did := did || jsonb_build_object('w', to_jsonb(w) - 'key', 'n', k);
    if k = w.qty then delete from public.market_wants where id = w.id; else update public.market_wants set qty = qty - k where id = w.id; end if;
  end loop;
  return nullif(did, '[]');
end $$;
create function public.market_unsettle(p_did jsonb) returns void language sql security definer set search_path = '' as $$
  insert into public.market_wants as t (id, owner_id, name, card_id, set_code, cn, finish, min_cond, max_price, note, created_at, qty)
    select w.id, w.owner_id, w.name, w.card_id, w.set_code, w.cn, w.finish, w.min_cond, w.max_price, w.note, w.created_at, (x->>'n')::int
    from jsonb_array_elements(coalesce(p_did, '[]')) x, jsonb_populate_record(null::public.market_wants, x->'w') w
    on conflict (owner_id, key, set_code, cn) do update set qty = least(999, t.qty + excluded.qty) $$;

-- Seller: held -> sold or cleared, held -> held (14 more days), sold -> held (undo). Buyer: held -> cancelled. Expired dibs can't be changed.
create function public.market_set_claims(p_ids uuid[], p_status text) returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id; k public.market_claims; n int := 0;
begin
  if p_status not in ('held','sold','cleared','cancelled') then raise exception 'Unknown status.'; end if;
  perform 1 from public.market_items where id in (select item_id from public.market_claims where id = any (p_ids)) order by id for update;
  for k in select * from public.market_claims where id = any (p_ids) order by id for update loop
    continue when k.status = 'held' and k.expires_at <= now();
    if p_status = 'cancelled' then
      continue when k.buyer_id is distinct from me or k.status <> 'held';
    else
      continue when k.seller_id <> me;
      continue when not ((k.status = 'held' and p_status in ('held','sold','cleared')) or (k.status = 'sold' and p_status = 'held'));
    end if;
    if p_status = 'sold' then update public.market_items set qty = greatest(0, qty - k.qty), in_deck = least(in_deck, greatest(0, qty - k.qty)) where id = k.item_id;
    elsif k.status = 'sold' then update public.market_items set qty = qty + k.qty where id = k.item_id; perform public.market_unsettle(k.settled); end if;
    -- Undoing a sale nobody had called dibs on just puts the card back on the market.
    update public.market_claims set status = case when p_status = 'held' and k.buyer_id is null then 'cleared' else p_status end, expires_at = case when p_status = 'held' then now() + interval '14 days' else expires_at end, settled = case when p_status = 'sold' then public.market_settle(k.buyer_id, k.card, k.qty) end, updated_at = now() where id = k.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- The seller changes what is owed on a card that's claimed or sold.
create function public.market_claim_price(p_id uuid, p_price numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_price is null or p_price < 0 or p_price >= 1000000 then raise exception 'That price doesn''t look right.'; end if;
  update public.market_claims set was = nullif(coalesce(was, unit_price), round(p_price, 2)), unit_price = round(p_price, 2), est = false
    where id = p_id and seller_id = (public.market_me()).user_id and (status = 'sold' or (status = 'held' and expires_at > now()));
  if not found then raise exception 'Those dibs are gone.'; end if;
end $$;

-- Sold to someone who never called dibs.
create function public.market_sell(p_item uuid, p_qty int, p_buyer text, p_price numeric) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id; i public.market_items; h int;
begin
  select * into i from public.market_items where id = p_item and owner_id = me for update;
  if not found then raise exception 'That card isn''t in your stall.'; end if;
  select coalesce(sum(qty), 0) into h from public.market_claims where item_id = i.id and status = 'held' and expires_at > now();
  if p_qty < 1 or p_qty > i.qty - h then raise exception 'Only % free to sell. Clear or sell the dibs first.', greatest(0, i.qty - h); end if;
  if p_price < 0 then raise exception 'The price can''t be negative.'; end if;
  insert into public.market_claims (item_id, seller_id, buyer_name, qty, unit_price, status, card) values (i.id, me, left(btrim(coalesce(p_buyer, '')), 30), p_qty, round(coalesce(p_price, 0), 2), 'sold', public.market_snapshot(i));
  update public.market_items set qty = qty - p_qty, in_deck = least(in_deck, qty - p_qty) where id = i.id;
end $$;

create function public.market_my_claims() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x), '[]') from (
    select jsonb_build_object('id', k.id, 'item', k.item_id, 'role', case when k.seller_id = auth.uid() then 'seller' else 'buyer' end, 'who', case when k.seller_id = auth.uid() then coalesce(b.display_name, nullif(k.buyer_name, ''), 'Someone') else s.display_name end, 'who_id', case when k.seller_id = auth.uid() then k.buyer_id else k.seller_id end,
      'slug', st.slug, 'qty', k.qty, 'price', k.unit_price, 'was', k.was, 'est', k.est, 'status', case when k.status = 'held' and k.expires_at <= now() then 'expired' else k.status end, 'expires', k.expires_at, 'area', st.area, 'note', k.note, 'card', k.card, 'at', k.created_at, 'updated', case when k.status = 'held' and k.expires_at <= now() then k.expires_at else k.updated_at end,
      'short', k.status = 'held' and k.expires_at > now() and k.seller_id = auth.uid() and (i.id is null or i.qty - i.in_deck < (select sum(h.qty) from public.market_claims h where h.item_id = i.id and h.status = 'held' and h.expires_at > now()))) x
    from public.market_claims k join public.market_profiles s on s.user_id = k.seller_id left join public.market_profiles b on b.user_id = k.buyer_id
      left join public.market_stalls st on st.owner_id = k.seller_id left join public.market_items i on i.id = k.item_id
    where auth.uid() in (k.seller_id, k.buyer_id) order by k.updated_at desc limit 3000) q $$;

-- ---------- collection ----------
-- p_items: [{card_id,name,set,set_name,cn,rarity,finish,cond,lang,signed,altered,misprint,proxy,qty,added}]
-- Replaces the collection. Rows keep their ids, so dibs, prices you set and conditions you changed survive.
-- Sold cards still sitting in the file are kept off the market until the file stops listing them.
create function public.market_import(p_items jsonb, p_keep_sold boolean default true) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id; r record; v record; cur int; sold int; want int; adj int; kept int := 0; part int;
begin
  if not exists (select 1 from public.market_stalls where owner_id = me) then raise exception 'Set up your stall first.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'The file had no cards in it.'; end if;
  if jsonb_array_length(p_items) > 60000 then raise exception 'That file is too big. The limit is 60,000 rows.'; end if;
  perform 1 from public.market_items where owner_id = me order by id for update;
  drop table if exists pg_temp.mk_in;
  create temp table mk_in on commit drop as
    select x.card_id, max(x.name) as name, max(coalesce(x.set, '')) as set_code, max(coalesce(x.set_name, '')) as set_name, max(coalesce(x.cn, '')) as cn, max(coalesce(x.rarity, '')) as rarity, x.finish, x.cond, coalesce(nullif(x.lang, ''), 'en') as lang,
      coalesce(x.signed, false) as signed, coalesce(x.altered, false) as altered, coalesce(x.misprint, false) as misprint, coalesce(x.proxy, false) as proxy, least(sum(x.qty), 9999)::int as qty, min(x.added) as added
    from jsonb_to_recordset(p_items) as x(card_id uuid, name text, set text, set_name text, cn text, rarity text, finish text, cond text, lang text, signed boolean, altered boolean, misprint boolean, proxy boolean, qty int, added timestamptz)
    where x.qty > 0 and x.card_id is not null and x.name <> ''
    group by x.card_id, x.finish, x.cond, coalesce(nullif(x.lang, ''), 'en'), coalesce(x.signed, false), coalesce(x.altered, false), coalesce(x.misprint, false), coalesce(x.proxy, false);

  -- Only rows with a sale since the last import, or split copies, need thinking about.
  for r in
    select m.*, (select coalesce(sum(i.qty), 0) from public.market_items i where i.owner_id = me and i.card_id = m.card_id and i.finish = m.finish and i.src_condition = m.cond and i.language = m.lang and i.signed = m.signed and i.altered = m.altered and i.misprint = m.misprint and i.proxy = m.proxy)::int as cur_qty,
      array(select i.id from public.market_items i where i.owner_id = me and i.card_id = m.card_id and i.finish = m.finish and i.src_condition = m.cond and i.language = m.lang and i.signed = m.signed and i.altered = m.altered and i.misprint = m.misprint and i.proxy = m.proxy) as ids
    from pg_temp.mk_in m
    where exists (select 1 from public.market_items i where i.owner_id = me and i.card_id = m.card_id and i.finish = m.finish and (i.variant > 0 or exists (select 1 from public.market_claims k where k.item_id = i.id and k.status in ('sold','traded') and not k.reconciled)))
  loop
    cur := r.cur_qty; want := r.qty;
    select coalesce(sum(qty), 0) into sold from public.market_claims where item_id = any (r.ids) and status in ('sold','traded') and not reconciled;
    if p_keep_sold and sold > 0 and want > cur then
      adj := least(sold, want - cur); want := want - adj; kept := kept + adj;
    else
      update public.market_claims set reconciled = true where item_id = any (r.ids) and status in ('sold','traded') and not reconciled;
    end if;
    for v in select id, qty from public.market_items where id = any (r.ids) and variant > 0 order by variant loop
      part := least(v.qty, want); want := want - part;
      update public.market_items set qty = part where id = v.id;
    end loop;
    update pg_temp.mk_in m set qty = want where m.card_id = r.card_id and m.finish = r.finish and m.cond = r.cond and m.lang = r.lang and m.signed = r.signed and m.altered = r.altered and m.misprint = r.misprint and m.proxy = r.proxy;
  end loop;

  -- Gone from the file: drop the row, or empty it if a claim still points at it.
  update public.market_claims k set reconciled = true from public.market_items i where k.item_id = i.id and i.owner_id = me and k.status in ('sold','traded')
    and not exists (select 1 from pg_temp.mk_in m where i.card_id = m.card_id and i.finish = m.finish and i.src_condition = m.cond and i.language = m.lang and i.signed = m.signed and i.altered = m.altered and i.misprint = m.misprint and i.proxy = m.proxy);
  update public.market_items i set qty = 0 where i.owner_id = me
    and not exists (select 1 from pg_temp.mk_in m where i.card_id = m.card_id and i.finish = m.finish and i.src_condition = m.cond and i.language = m.lang and i.signed = m.signed and i.altered = m.altered and i.misprint = m.misprint and i.proxy = m.proxy);

  insert into public.market_items as t (owner_id, card_id, name, set_code, set_name, cn, rarity, finish, condition, src_condition, language, signed, altered, misprint, proxy, qty, added_at)
    select me, card_id, name, lower(set_code), set_name, cn, rarity, finish, cond, cond, lang, signed, altered, misprint, proxy, qty, added from pg_temp.mk_in
    on conflict on constraint market_items_key do update set qty = excluded.qty, name = excluded.name, set_code = excluded.set_code, set_name = excluded.set_name, cn = excluded.cn, rarity = excluded.rarity, added_at = excluded.added_at;
  delete from public.market_items i where i.owner_id = me and i.qty = 0 and not exists (select 1 from public.market_claims k where k.item_id = i.id);
  update public.market_items set in_deck = least(in_deck, qty) where owner_id = me and in_deck > qty;
  update public.market_stalls set imported_at = now() where owner_id = me;
  return (select jsonb_build_object('rows', count(*), 'cards', coalesce(sum(qty), 0), 'kept_sold', kept) from public.market_items where owner_id = me and qty > 0);
end $$;

create function public.market_set_condition(p_item uuid, p_cond text, p_count int) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id; i public.market_items; t uuid; h int;
begin
  select * into i from public.market_items where id = p_item and owner_id = me for update;
  if not found then raise exception 'That card isn''t in your stall.'; end if;
  if p_count >= i.qty then update public.market_items set condition = p_cond where id = i.id; return; end if;
  select coalesce(sum(qty), 0) into h from public.market_claims where item_id = i.id and status = 'held' and expires_at > now();
  if p_count < 1 or p_count > i.qty - h then raise exception 'Copies with dibs on them can''t be split off.'; end if;
  if p_cond = i.condition then return; end if;
  select id into t from public.market_items x where x.owner_id = me and x.card_id = i.card_id and x.finish = i.finish and x.src_condition = i.src_condition and x.language = i.language and x.signed = i.signed and x.altered = i.altered and x.misprint = i.misprint and x.proxy = i.proxy and x.proxy_tag is not distinct from i.proxy_tag and x.condition = p_cond and x.id <> i.id limit 1;
  update public.market_items set qty = qty - p_count, in_deck = least(in_deck, qty - p_count) where id = i.id;
  if t is not null then update public.market_items set qty = qty + p_count where id = t;
  else insert into public.market_items (owner_id, card_id, name, set_code, set_name, cn, rarity, finish, condition, src_condition, language, signed, altered, misprint, proxy, proxy_tag, qty, hidden, added_at, variant)
    select me, i.card_id, i.name, i.set_code, i.set_name, i.cn, i.rarity, i.finish, p_cond, i.src_condition, i.language, i.signed, i.altered, i.misprint, i.proxy, i.proxy_tag, p_count, i.hidden, i.added_at,
      (select max(variant) + 1 from public.market_items x where x.owner_id = me and x.card_id = i.card_id and x.finish = i.finish);
  end if;
end $$;

-- p_map: {item id: copies in decks}. Everything else goes back to 0.
create function public.market_set_in_deck(p_map jsonb) returns void language sql security definer set search_path = '' as $$
  update public.market_items i set in_deck = least(i.qty, greatest(0, coalesce((p_map->>(i.id::text))::int, 0)))
  where i.owner_id = auth.uid() and i.in_deck is distinct from least(i.qty, greatest(0, coalesce((p_map->>(i.id::text))::int, 0))) $$;

-- ---------- trades ----------
create function public.market_check_lines(p_lines jsonb, p_owner uuid) returns numeric language plpgsql stable security definer set search_path = '' as $$
declare t numeric;
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 200 then raise exception 'A trade can have up to 200 lines a side.'; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) l where coalesce((l->>'qty')::int, 0) not between 1 and 999 or coalesce((l->>'value')::numeric, -1) not between 0 and 1000000 or coalesce(l->>'name', '') = '') then raise exception 'One of the trade lines is missing its name, count or value.'; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) l where l->>'item_id' is not null and not exists (select 1 from public.market_items i where i.id = (l->>'item_id')::uuid and i.owner_id = p_owner)) then raise exception 'One of those cards isn''t in that person''s stall any more.'; end if;
  select coalesce(sum((l->>'qty')::int * (l->>'value')::numeric), 0) into t from jsonb_array_elements(p_lines) l;
  return round(t, 2);
end $$;

-- Cards from a stall carry that stall's own proxy tag and market value into the trade, whatever the browser sent.
create function public.market_tag_lines(p_lines jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(case when i.id is null then l.x else (l.x - 'proxy') || jsonb_strip_nulls(jsonb_build_object('face', i.value, 'proxy', nullif(i.is_proxy, false))) end order by l.n), '[]')
  from jsonb_array_elements(p_lines) with ordinality l(x, n) left join public.market_priced i on i.id = (l.x->>'item_id')::uuid $$;

-- Moves traded copies off one person's stall and writes their log.
create function public.market_apply_lines(p_trade uuid, p_lines jsonb, p_owner uuid, p_to uuid, p_to_name text) returns void language plpgsql security definer set search_path = '' as $$
declare l record; i public.market_items; h int; k record; lft int;
begin
  for l in select (x->>'item_id')::uuid as id, sum((x->>'qty')::int)::int as qty, max((x->>'value')::numeric) as value from jsonb_array_elements(p_lines) x where x->>'item_id' is not null group by 1 order by 1 loop
    select * into i from public.market_items where id = l.id and owner_id = p_owner for update;
    select coalesce(sum(qty), 0) into h from public.market_claims where item_id = l.id and status = 'held' and expires_at > now() and buyer_id is distinct from p_to;
    if i.id is null or i.qty - h < l.qty then raise exception '% isn''t available any more. Change the trade and send it again.', coalesce(i.name, 'A card in this trade'); end if;
    lft := l.qty;  -- their own dibs on this card are settled by the trade
    for k in select * from public.market_claims where item_id = l.id and status = 'held' and expires_at > now() and buyer_id = p_to order by created_at for update loop
      exit when lft = 0;
      if k.qty <= lft then update public.market_claims set status = 'cleared', updated_at = now() where id = k.id; lft := lft - k.qty;
      else update public.market_claims set qty = qty - lft, updated_at = now() where id = k.id; lft := 0; end if;
    end loop;
    update public.market_items set qty = qty - l.qty, in_deck = least(in_deck, qty - l.qty) where id = i.id;
    insert into public.market_claims (item_id, seller_id, buyer_id, buyer_name, qty, unit_price, status, trade_id, card) values (i.id, p_owner, p_to, p_to_name, l.qty, l.value, 'traded', p_trade, public.market_snapshot(i));
  end loop;
end $$;

-- p_give/p_get/p_cash are from the caller's side. New trade, or an edit/counter-offer when p_id is set.
-- A trade with someone who isn't a member (p_partner null) is logged as done straight away.
create function public.market_save_trade(p_id uuid, p_partner uuid, p_partner_name text, p_give jsonb, p_get jsonb, p_cash numeric, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me public.market_profiles := public.market_me(); t public.market_trades; o public.market_profiles; g jsonb; r jsonb; c numeric := round(coalesce(p_cash, 0), 2); gt numeric; rt numeric; flip boolean;
begin
  if jsonb_array_length(p_give) + jsonb_array_length(p_get) = 0 then raise exception 'Add at least one card.'; end if;
  if p_id is not null then
    select * into t from public.market_trades where id = p_id and me.user_id in (proposer_id, partner_id) for update;
    if not found or t.status <> 'proposed' then raise exception 'That trade has already been answered.'; end if;
    flip := t.proposer_id is distinct from me.user_id;
    g := case when flip then p_get else p_give end; r := case when flip then p_give else p_get end; if flip then c := -c; end if;
    gt := public.market_check_lines(g, t.proposer_id); rt := public.market_check_lines(r, t.partner_id);
    update public.market_trades set give = public.market_tag_lines(g), get = public.market_tag_lines(r), give_total = gt, get_total = rt, cash = c, note = left(btrim(coalesce(p_note, '')), 300), turn = case when flip then t.proposer_id else t.partner_id end, updated_at = now() where id = t.id;
    return t.id;
  end if;
  if p_partner is not null then
    select * into o from public.market_profiles where user_id = p_partner;
    if not found or p_partner = me.user_id then raise exception 'Choose who you''re trading with.'; end if;
  elsif btrim(coalesce(p_partner_name, '')) = '' then raise exception 'Choose who you''re trading with.'; end if;
  gt := public.market_check_lines(p_give, me.user_id);
  rt := public.market_check_lines(p_get, coalesce(p_partner, '00000000-0000-0000-0000-000000000000'));
  insert into public.market_trades (proposer_id, partner_id, proposer_name, partner_name, give, get, give_total, get_total, cash, note, status, turn)
    values (me.user_id, p_partner, me.display_name, coalesce(o.display_name, left(btrim(p_partner_name), 30)), public.market_tag_lines(p_give), public.market_tag_lines(p_get), gt, rt, c, left(btrim(coalesce(p_note, '')), 300), case when p_partner is null then 'done' else 'proposed' end, p_partner) returning * into t;
  if p_partner is null then
    perform public.market_apply_lines(t.id, t.give, me.user_id, null, t.partner_name);
    perform public.market_settle(me.user_id, x, (x->>'qty')::int) from jsonb_array_elements(t.get) x;
  end if;
  return t.id;
end $$;

create function public.market_answer_trade(p_id uuid, p_accept boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id; t public.market_trades;
begin
  select * into t from public.market_trades where id = p_id and me in (proposer_id, partner_id) for update;
  if not found or t.status <> 'proposed' then raise exception 'That trade has already been answered.'; end if;
  if p_accept then
    if t.turn is distinct from me then raise exception 'The other person has to accept this one.'; end if;
    perform 1 from public.market_items where id in (select (x->>'item_id')::uuid from jsonb_array_elements(t.give || t.get) x where x->>'item_id' is not null) order by id for update;
    perform public.market_apply_lines(t.id, t.give, t.proposer_id, t.partner_id, t.partner_name);
    perform public.market_apply_lines(t.id, t.get, t.partner_id, t.proposer_id, t.proposer_name);
    perform public.market_settle(t.partner_id, x, (x->>'qty')::int) from jsonb_array_elements(t.give) x;
    perform public.market_settle(t.proposer_id, x, (x->>'qty')::int) from jsonb_array_elements(t.get) x;
    update public.market_trades set status = 'done', turn = null, updated_at = now() where id = t.id;
  else
    update public.market_trades set status = case when t.turn = me then 'declined' else 'cancelled' end, turn = null, updated_at = now() where id = t.id;
  end if;
end $$;

-- Settings. Nulls leave things as they are.
create function public.market_save_settings(p_iso_auto boolean default null, p_stores text[] default null) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id;
begin update public.market_profiles set iso_auto = coalesce(p_iso_auto, iso_auto), stores = coalesce(p_stores, stores) where user_id = me; end $$;

-- ---------- search every stall ----------
create function public.market_listing(v public.market_priced, s public.market_stalls) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', v.id, 'card_id', v.card_id, 'name', v.name, 'set', v.set_code, 'set_name', v.set_name, 'cn', v.cn, 'rarity', v.rarity, 'finish', v.finish, 'cond', v.condition, 'lang', v.language, 'signed', nullif(v.signed, false), 'altered', nullif(v.altered, false), 'proxy', nullif(v.is_proxy, false),
      'qty', v.qty, 'in_deck', nullif(v.in_deck, 0), 'held', nullif(v.held, 0), 'value', v.value, 'est', nullif(v.est, false), 'price', coalesce(v.price_override, round(v.value * v.price_pct / 100, 2)), 'override', v.price_override,
      'slug', s.slug, 'stall', s.name, 'area', nullif(s.area, ''), 'crest', s.crest, 'mine', nullif(v.owner_id is not distinct from auth.uid(), false),
      'dibs_by', (select string_agg(distinct coalesce(p.display_name, k.buyer_name), ', ') from public.market_claims k left join public.market_profiles p on p.user_id = k.buyer_id where k.item_id = v.id and k.status = 'held' and k.expires_at > now()))) $$;
create function public.market_search(p_q text) returns jsonb language sql stable security definer set search_path = '' as $$
  with q as (select public.market_norm(p_q) as k, replace(replace(replace(public.market_norm(p_q), '\', '\\'), '%', '\%'), '_', '\_') as l)
  select coalesce(jsonb_agg(x), '[]') from (
    select public.market_listing(v, s) x
    from q, public.market_priced v join public.market_stalls s on s.owner_id = v.owner_id
    where char_length(q.k) >= 2 and v.qty > 0 and s.is_open and not v.hidden and public.market_can_sell(v.owner_id) and public.market_norm(v.name) like '%' || q.l || '%'
    order by public.market_norm(v.name) = q.k desc, public.market_norm(v.name) like q.l || '%' desc, v.qty > v.in_deck + v.held desc, public.market_norm(v.name), v.is_proxy, v.value limit 120) r $$;

-- Every copy of these cards on other people's open stalls, for shopping a whole list at once.
create function public.market_shop(p_names text[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x), '[]') from (
    select public.market_listing(v, s) x from public.market_priced v join public.market_stalls s on s.owner_id = v.owner_id
    where public.market_norm(v.name) in (select distinct public.market_norm(n) from unnest(p_names[1:500]) n where btrim(n) <> '') and v.qty > 0 and s.is_open and not v.hidden and v.owner_id is distinct from auth.uid() and public.market_can_sell(v.owner_id) limit 5000) r $$;

-- ---------- in search of ----------
create function public.market_cond_rank(c text) returns int language sql immutable set search_path = '' as $$ select array_position(array['NM','LP','MP','HP','DMG'], c) $$;

create function public.market_want_fits(w public.market_wants, v public.market_priced) returns boolean language sql immutable set search_path = '' as $$
  select (w.set_code = '' or (v.set_code = w.set_code and (w.cn = '' or v.cn = w.cn))) and (w.finish = 'any' or (w.finish = 'normal') = (v.finish = 'normal'))
    and public.market_cond_rank(v.condition) <= public.market_cond_rank(w.min_cond)
    and (w.max_price is null or coalesce(v.price_override, round(v.value * v.price_pct / 100, 2)) <= w.max_price) $$;

-- p: [{name, qty, card_id, set, cn, finish, min_cond, max_price, note}]. Posting the same card again updates it.
create function public.market_save_wants(p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id; n int;
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 200 then raise exception 'Post between 1 and 200 cards at a time.'; end if;
  insert into public.market_wants as t (owner_id, name, card_id, set_code, cn, finish, min_cond, max_price, note, qty)
    select distinct on (public.market_norm(x.name), lower(coalesce(x.set, '')), coalesce(x.cn, '')) me, btrim(x.name), x.card_id, lower(coalesce(x.set, '')), coalesce(x.cn, ''), coalesce(x.finish, 'any'), coalesce(x.min_cond, 'DMG'), x.max_price, left(btrim(coalesce(x.note, '')), 200), least(999, greatest(1, coalesce(x.qty, 1)))
    from jsonb_to_recordset(p) as x(name text, card_id uuid, set text, cn text, finish text, min_cond text, max_price numeric, note text, qty int) where btrim(coalesce(x.name, '')) <> ''
    on conflict (owner_id, key, set_code, cn) do update set card_id = coalesce(excluded.card_id, t.card_id), finish = excluded.finish, min_cond = excluded.min_cond, max_price = excluded.max_price, note = excluded.note, qty = excluded.qty;
  get diagnostics n = row_count;
  if (select count(*) from public.market_wants where owner_id = me) > 500 then raise exception 'You can have up to 500 cards on your ISO list. Remove some first.'; end if;
  return n;
end $$;

-- Everyone's posts, newest first. "have" is how many copies the reader owns, decks included.
create function public.market_board() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x), '[]') from (
    select jsonb_strip_nulls(jsonb_build_object('id', w.id, 'who', p.display_name, 'who_id', w.owner_id, 'mine', nullif(w.owner_id is not distinct from auth.uid(), false), 'name', w.name, 'qty', w.qty, 'card_id', w.card_id, 'set', nullif(w.set_code, ''), 'cn', nullif(w.cn, ''), 'finish', w.finish, 'min_cond', w.min_cond, 'max_price', w.max_price, 'note', nullif(w.note, ''), 'at', w.created_at,
      'have', case when auth.uid() is not null and w.owner_id <> auth.uid() then nullif((select sum(i.qty) from public.market_items i where i.owner_id = auth.uid() and i.qty > 0 and not coalesce(i.proxy_tag, i.proxy) and public.market_norm(i.name) = w.key and (w.set_code = '' or (i.set_code = w.set_code and (w.cn = '' or i.cn = w.cn))) and (w.finish = 'any' or (w.finish = 'normal') = (i.finish = 'normal')) and public.market_cond_rank(i.condition) <= public.market_cond_rank(w.min_cond)), 0) end,
      'told', nullif(exists (select 1 from public.market_alerts a where a.want_id = w.id and a.kind = 'have' and a.from_id = auth.uid()), false))) x
    from public.market_wants w join public.market_profiles p on p.user_id = w.owner_id order by (w.owner_id is not distinct from auth.uid()) desc, w.created_at desc, w.key limit 1000) r $$;

-- Finds anything new for the reader's posts, records it once, and returns their alerts. Working this out when
-- they look, rather than when a seller saves, means hidden, dibbed and in-deck cards never cause false alarms.
create function public.market_my_alerts() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id;
begin
  insert into public.market_alerts (user_id, want_id, kind, item_id)
    with near as materialized (select w.id as want, i.id as item from public.market_wants w join public.market_items i on public.market_norm(i.name) = w.key and i.qty > 0 where w.owner_id = me and i.owner_id <> me)
    select me, w.id, 'match', v.id from near n join public.market_wants w on w.id = n.want join public.market_priced v on v.id = n.item
    where v.is_open and v.qty > v.in_deck + v.held and not v.hidden and not v.is_proxy and public.market_can_sell(v.owner_id) and public.market_want_fits(w, v)
    on conflict do nothing;
  return (select coalesce(jsonb_agg(x), '[]') from (
    select jsonb_strip_nulls(jsonb_build_object('id', a.id, 'kind', a.kind, 'want_id', w.id, 'name', w.name, 'at', a.created_at, 'unseen', nullif(a.seen_at is null, false),
      'who', case a.kind when 'have' then f.display_name else o.display_name end, 'who_id', coalesce(v.owner_id, a.from_id), 'slug', s.slug, 'stall', s.name,
      'item', a.item_id, 'card_id', coalesce(v.card_id, w.card_id), 'set', v.set_code, 'cn', v.cn, 'finish', v.finish, 'cond', v.condition, 'est', nullif(v.est and v.price_override is null, false), 'price', coalesce(v.price_override, round(v.value * v.price_pct / 100, 2)),
      'gone', case when a.kind = 'match' then nullif(not (v.is_open and v.qty > v.in_deck + v.held and not v.hidden and not v.is_proxy), false) end)) x
    from public.market_alerts a join public.market_wants w on w.id = a.want_id left join public.market_priced v on v.id = a.item_id left join public.market_profiles o on o.user_id = v.owner_id
      left join public.market_profiles f on f.user_id = a.from_id left join public.market_stalls s on s.owner_id = coalesce(v.owner_id, a.from_id) and s.is_open
    where a.user_id = me order by a.created_at desc, w.key limit 200) r);
end $$;
create function public.market_seen_alerts() returns void language sql security definer set search_path = '' as $$ update public.market_alerts set seen_at = now() where user_id = auth.uid() and seen_at is null $$;

-- "I have this" on someone's post.
create function public.market_have(p_want uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id; w public.market_wants;
begin
  select * into w from public.market_wants where id = p_want;
  if not found then raise exception 'That post is gone.'; end if;
  if w.owner_id = me then raise exception 'That one is yours.'; end if;
  insert into public.market_alerts (user_id, want_id, kind, from_id) values (w.owner_id, w.id, 'have', me) on conflict do nothing;
end $$;

-- ---------- messages ----------
create function public.market_threads() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x->>'at' desc), '[]') from (
    select jsonb_strip_nulls(jsonb_build_object('id', m.other, 'who', p.display_name, 'slug', s.slug, 'last', left(m.body, 140), 'at', m.created_at, 'mine', m.from_id = auth.uid(),
      'unread', (select count(*) from public.market_messages u where u.to_id = auth.uid() and u.from_id = m.other and u.read_at is null))) x
    from (select distinct on (o.other) o.* from (select t.*, case when t.from_id = auth.uid() then t.to_id else t.from_id end as other from public.market_messages t where auth.uid() in (t.from_id, t.to_id)) o order by o.other, o.id desc) m
    join public.market_profiles p on p.user_id = m.other left join public.market_stalls s on s.owner_id = m.other and s.is_open) q $$;

create function public.market_messages_with(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id; p public.market_profiles;
begin
  select * into p from public.market_profiles where user_id = p_user;
  if not found or p_user = me then raise exception 'That person isn''t here any more.'; end if;
  return jsonb_strip_nulls(jsonb_build_object('who', p.display_name, 'slug', (select slug from public.market_stalls where owner_id = p_user and is_open),
    'list', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id::text, 'mine', m.from_id = me, 'body', m.body, 'at', m.created_at, 'about', m.about) order by m.id), '[]')
      from (select * from public.market_messages x where least(x.from_id, x.to_id) = least(me, p_user) and greatest(x.from_id, x.to_id) = greatest(me, p_user) order by x.id desc limit 400) m)));
end $$;

create function public.market_send(p_to uuid, p_body text, p_about jsonb default null) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := (public.market_me()).user_id; t text := left(btrim(coalesce(p_body, '')), 1000);
begin
  if p_to is null or p_to = me or not exists (select 1 from public.market_profiles where user_id = p_to) then raise exception 'That person isn''t here any more.'; end if;
  if t = '' then raise exception 'Write something first.'; end if;
  if (select count(*) from public.market_messages where from_id = me and created_at > now() - interval '10 minutes') >= 80 then raise exception 'You''re sending a lot of messages. Wait 10 minutes, then carry on.'; end if;
  insert into public.market_messages (from_id, to_id, body, about) values (me, p_to, t, case when jsonb_typeof(p_about) = 'object' then p_about end);
  update public.market_messages set read_at = now() where to_id = me and from_id = p_to and read_at is null;
end $$;

create function public.market_read_thread(p_user uuid) returns void language sql security definer set search_path = '' as $$
  update public.market_messages set read_at = now() where to_id = auth.uid() and from_id = p_user and read_at is null $$;

-- ---------- used by the market-sync function only ----------
create function public.market_missing_cards(p_limit int, p_owner uuid) returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct i.card_id from public.market_items i left join public.market_cards c on c.id = i.card_id
  where i.qty > 0 and (p_owner is null or i.owner_id = p_owner) and (c.id is null or c.synced_at < now() - interval '45 days') limit p_limit $$;
create function public.market_price_queue(p_limit int) returns table (card_id uuid, finish text, name text, set_name text, cn text) language sql stable security definer set search_path = '' as $$
  select q.card_id, q.finish, q.name, q.set_name, q.cn from (
    select i.card_id, i.finish, max(i.name) as name, max(i.set_name) as set_name, max(i.cn) as cn, min(p.checked_at) as at, max(case i.finish when 'normal' then coalesce(c.usd, c.usd_foil) else coalesce(c.usd_foil, c.usd_etched, c.usd) end) as usd
    from public.market_items i left join public.market_prices p on p.card_id = i.card_id and p.finish = i.finish left join public.market_cards c on c.id = i.card_id
    where i.qty > 0 and not coalesce(i.proxy_tag, i.proxy) group by 1, 2) q
  where q.at is null or q.at < now() - interval '14 days' order by q.at nulls first, q.usd desc nulls last limit p_limit $$;
create function public.market_price_left() returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from (select distinct i.card_id, i.finish from public.market_items i left join public.market_prices p on p.card_id = i.card_id and p.finish = i.finish
    where i.qty > 0 and not coalesce(i.proxy_tag, i.proxy) and (p.card_id is null or p.checked_at < now() - interval '14 days')) q $$;
create function public.market_lease(p_seconds int) returns boolean language sql security definer set search_path = '' as $$
  with u as (update public.market_settings set busy_until = now() + make_interval(secs => p_seconds) where coalesce(busy_until, '-infinity') < now() and coalesce(blocked_until, '-infinity') < now() returning 1) select exists (select 1 from u) $$;

-- ---------- who may call what ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'market\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
-- market_norm is used by indexes, so anyone who can update a row must be able to run it.
grant execute on function public.market_norm(text) to anon, authenticated;
grant execute on function public.market_row(), public.market_stall(text), public.market_card_data(uuid[]), public.market_search(text), public.market_shop(text[]), public.market_board() to anon, authenticated;
grant execute on function public.market_save_profile(text), public.market_save_settings(boolean, text[]), public.market_save_stall(text, text, text, text, jsonb, int, boolean, jsonb), public.market_dibs(jsonb, text), public.market_set_claims(uuid[], text), public.market_sell(uuid, int, text, numeric),
  public.market_my_claims(), public.market_import(jsonb, boolean), public.market_set_condition(uuid, text, int), public.market_set_in_deck(jsonb),
  public.market_save_trade(uuid, uuid, text, jsonb, jsonb, numeric, text), public.market_answer_trade(uuid, boolean),
  public.market_save_wants(jsonb), public.market_my_alerts(), public.market_seen_alerts(), public.market_have(uuid),
  public.market_claim_price(uuid, numeric), public.market_threads(), public.market_messages_with(uuid), public.market_send(uuid, text, jsonb), public.market_read_thread(uuid) to authenticated;
