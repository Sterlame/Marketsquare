set client_min_messages = warning;
\set A '00000000-0000-0000-0000-000000000001'
\set B '00000000-0000-0000-0000-000000000002'
\set C '00000000-0000-0000-0000-000000000003'
create function ok(b boolean, t text) returns text language plpgsql as $$ begin if b is not true then raise exception 'FAIL %', t; end if; return 'ok   ' || t; end $$;
create function fails(q text, pat text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then if sqlerrm not ilike pat then raise notice 'got: %', sqlerrm; end if; return sqlerrm ilike pat; end $$;
grant execute on function ok(boolean, text), fails(text, text) to public;
create function it(n text, c text default null) returns uuid language sql security definer as $$ select id from public.market_items where name = n and (c is null or condition = c) order by qty desc limit 1 $$;
insert into auth.users values (:'A'), (:'B'), (:'C');
create table f(j jsonb); grant select on f to public;
insert into f values ('[{"card_id":"10000000-0000-0000-0000-000000000001","name":"Rhystic Study","set":"PCY","set_name":"Prophecy","cn":"45","finish":"normal","cond":"NM","lang":"en","qty":3},{"card_id":"10000000-0000-0000-0000-000000000002","name":"Opt","set":"XLN","cn":"65","finish":"foil","cond":"NM","qty":1},{"card_id":"10000000-0000-0000-0000-000000000003","name":"Fake Lotus","set":"LEA","cn":"1","finish":"normal","cond":"NM","proxy":true,"qty":1},{"card_id":"10000000-0000-0000-0000-000000000004","name":"Race Card","set":"XLN","cn":"9","finish":"normal","cond":"NM","qty":1}]');
insert into market_prices(card_id, finish, nm, pl) values ('10000000-0000-0000-0000-000000000001', 'normal', 100, 80);
insert into market_cards(id, data, usd, usd_foil) values ('10000000-0000-0000-0000-000000000002', '{"n":"Opt"}', 1, 10);

set role authenticated;
set request.uid = :'A'; select market_save_profile('Rowan'); select market_save_stall('Stall One', 'stall-one', '', 'Riverside', '{"shape":"cape","pattern":"halves","a":"#b3451a","b":"#8f3410","ink":"#ffffff","icon":"flame"}', 80, false);
set request.uid = :'B'; select market_save_profile('Alex'); set request.uid = :'C'; select market_save_profile('Sam');
select ok(fails($$select market_save_profile('ALEX')$$, '%already uses%'), 'names are unique');
set request.uid = :'A';
select ok(market_import((select j from f))->>'cards' = '6', 'import counts copies');
insert into market_decks(name, entries) values ('Secret brew', '[]');
set request.uid = :'B';
select ok(market_stall('stall-one') is null, 'a closed stall is private');
select ok((select count(*) from market_decks) = 0 and (select count(*) from market_items) = 0 and (select count(*) from market_stalls) = 0, 'other people''s decks and tables are unreadable');
select ok(fails($$select * from market_priced$$, '%permission denied%') and fails($$select market_apply_lines(null,'[]',null,null,'')$$, '%permission denied%') and fails($$update market_items set qty = 99$$, '%permission denied%') and fails($$select usd_cad from market_settings$$, '%permission denied%'), 'internals are locked');
select ok(fails($$insert into market_decks(owner_id, name, entries) values ('00000000-0000-0000-0000-000000000001', 'x', '[]')$$, '%row-level security%'), 'can''t write someone else''s deck');
set request.uid = :'A'; select market_save_stall('Stall One', 'stall-one', '', 'Riverside', '{"shape":"cape","pattern":"halves","a":"#b3451a","b":"#8f3410","ink":"#ffffff","icon":"flame"}', 80, true); select market_set_in_deck(jsonb_build_object(it('Rhystic Study'), 1));

reset role; set role anon; set request.uid = '';
select ok(jsonb_array_length(market_stall('stall-one')->'items') = 4 and (select x->>'proxy' = 'true' and (x->>'value')::numeric = 0 and x->>'est' is null from jsonb_array_elements(market_stall('stall-one')->'items') x where x->>'name' = 'Fake Lotus'), 'anyone can browse; proxies are listed with their tag and no market value');
select ok((select x->>'price' from jsonb_array_elements(market_stall('stall-one')->'items') x where x->>'name' = 'Rhystic Study') = '80.00', 'price is the stall % of Face to Face');
select ok((select x->>'price' || (x->>'est') from jsonb_array_elements(market_stall('stall-one')->'items') x where x->>'name' = 'Opt') = '10.96true', 'missing price becomes a marked estimate');
select ok(fails($$select market_dibs('[{"id":"10000000-0000-0000-0000-000000000001","qty":1}]')$$, '%permission denied%') and jsonb_array_length(market_row()) = 1, 'dibs need a login');
select ok((select jsonb_array_length(x->'top') > 0 and jsonb_array_length(x->'top') = jsonb_array_length(x->'items') from jsonb_array_elements(market_row()) x limit 1), 'each card on the home page comes with its listing');
reset role; set role authenticated;

set request.uid = :'B';
create temp table r as select market_dibs(jsonb_build_array(jsonb_build_object('id', it('Rhystic Study'), 'qty', 5)), 'Thursday') j;
select ok((select j->>'placed' = '2' and j->'short'->0->>'want' = '5' from r), 'dibs stop at what is free, in-deck copy excluded');
set request.uid = :'C';
select ok(market_dibs(jsonb_build_array(jsonb_build_object('id', it('Rhystic Study'), 'qty', 1)))->>'placed' = '0', 'nobody else can claim them');
select ok(market_stall('stall-one')->'dibs'->0->>'who' = 'Alex' and market_stall('stall-one')::text not like '%Thursday%', 'shoppers see who has dibs, not the note');
select ok(market_set_claims(array(select (x->>'id')::uuid from jsonb_array_elements(market_my_claims()) x), 'cleared') = 0 and jsonb_array_length(market_my_claims()) = 0, 'strangers see no claims');
set request.uid = :'B'; select ok(market_set_claims(array(select id from market_claims), 'sold') = 0, 'a buyer can''t mark their own dibs sold');
set request.uid = :'A';
select ok(fails(format('select market_dibs(''[{"id":"%s","qty":1}]'')', it('Opt')), '%own cards%'), 'no dibs on your own stall');
select ok(fails(format('select market_sell(%L, 2, ''Joe'', 5)', it('Rhystic Study')), 'Only 1 free%'), 'can''t sell copies out from under dibs');
select ok(market_set_claims(array(select id from market_claims), 'sold') = 1, 'seller marks sold');
select ok((select qty from market_items where name = 'Rhystic Study') = 1, 'sold copies leave the stall');
select ok(jsonb_array_length(market_my_claims()) = 1 and market_my_claims()->0->>'price' = '80.00' and market_my_claims()->0->>'who' = 'Alex', 'and stay in the log');
select ok((market_import((select j from f))->>'kept_sold') = '2' and (select qty from market_items where name = 'Rhystic Study') = 1, 're-importing an old file does not relist sold cards');
select ok((market_import((select j from f))->>'kept_sold') = '2' and (select qty from market_items where name = 'Rhystic Study') = 1, 'however many times');
select ok((market_import((select jsonb_set(j, '{0,qty}', '1') from f))->>'kept_sold') = '0', 'an updated file settles it');
select market_import((select j from f));
select ok((select qty from market_items where name = 'Rhystic Study') = 3, 'then new copies count again');
select market_set_condition(it('Rhystic Study'), 'LP', 1);
select ok((select string_agg(condition || qty, ',' order by condition) from market_items where name = 'Rhystic Study') = 'LP1,NM2', 'split one copy to LP');
select market_import((select j from f));
select ok((select string_agg(condition || qty, ',' order by condition) from market_items where name = 'Rhystic Study') = 'LP1,NM2', 'conditions survive an import');
select ok((select x->>'price' from jsonb_array_elements(market_stall('stall-one')->'items') x where x->>'cond' = 'LP') = '64.00', 'LP uses the played price');
update market_items set price_override = 50 where name = 'Opt'; select ok((select x->>'price' from jsonb_array_elements(market_stall('stall-one')->'items') x where x->>'name' = 'Opt') = '50', 'price override');
select market_sell(it('Opt'), 1, 'Joe', 45); select ok((select status || buyer_name from market_claims where card->>'name' = 'Opt') = 'soldJoe', 'walk-up sale is logged');
select market_set_claims(array(select id from market_claims where card->>'name' = 'Opt'), 'held');
select ok((select qty from market_items where name = 'Opt') = 1, 'undo a sale');

-- trades
set request.uid = :'B'; select market_save_stall('Alex Cards', 'alex', '', 'Riverside', '{"shape":"cape","pattern":"halves","a":"#b3451a","b":"#8f3410","ink":"#ffffff","icon":"flame"}', 100, true);
select market_import('[{"card_id":"10000000-0000-0000-0000-000000000009","name":"Swap Card","set":"ABC","cn":"1","finish":"normal","cond":"NM","qty":1}]');
select market_dibs(jsonb_build_array(jsonb_build_object('id', it('Opt'), 'qty', 1)));
select market_save_trade(null, :'A', null, jsonb_build_array(jsonb_build_object('item_id', it('Swap Card'), 'name', 'Swap Card', 'qty', 1, 'value', 30)), jsonb_build_array(jsonb_build_object('item_id', it('Opt'), 'name', 'Opt', 'qty', 1, 'value', 50)), 20, 'deal?');
select ok((select give_total || '/' || get_total || '/' || cash || '/' || status from market_trades) = '30.00/50.00/20.00/proposed', 'trade adds up both sides');
select ok(fails(format('select market_answer_trade(%L, true)', (select id from market_trades)), '%other person%'), 'you can''t accept your own offer');
select ok(fails(format($q$select market_save_trade(null, '00000000-0000-0000-0000-000000000001', null, '[{"item_id":"%s","name":"Opt","qty":1,"value":1}]', '[]', 0, '')$q$, it('Opt')), '%isn''t in that person%'), 'can''t offer cards you don''t own');
set request.uid = :'C'; select ok((select count(*) from market_trades) = 0, 'trades are private to the two people');
set request.uid = :'A';
select market_save_trade((select id from market_trades), null, null, (select get from market_trades), (select give from market_trades), -15, 'counter');
select ok((select cash = 15 and turn = :'B' and give->0->>'name' = 'Swap Card' from market_trades), 'counter-offer keeps the sides straight');
set request.uid = :'B'; select market_answer_trade((select id from market_trades), true);
select ok((select qty from market_items where name = 'Swap Card') = 0 and (select status from market_trades) = 'done', 'accepting moves the cards');
set request.uid = :'A'; select ok((select qty from market_items where name = 'Opt') = 0 and (select count(*) from market_claims where status = 'traded') = 2 and not exists (select 1 from market_claims where status = 'held'), 'both logs get it, their dibs are settled');
select market_save_trade(null, null, 'Guy at the LGS', '[{"name":"Random Rare","qty":1,"value":4}]', '[{"name":"Other","qty":2,"value":3}]', 2, '');
select ok((select status from market_trades where partner_name = 'Guy at the LGS') = 'done', 'trades with non-members log right away');

-- crests, market search, in search of
set request.uid = :'A';
select ok(fails($$select market_save_stall('S', 's1', '', 'Riverside', '{"shape":"cape","pattern":"plain","a":"red","b":"#000000","ink":"#ffffff","icon":"flame"}', 80, true)$$, '%stall details%') and fails($$select market_save_stall('Stall One', 'stall-one', '', 'Riverside', '{"shape":"cape","pattern":"plain","a":"#000000","b":"#000000","ink":"#ffffff","icon":"<img>"}', 80, true)$$, '%stall details%'), 'only real crest parts are accepted');
reset role; select ok(market_crest_ok('{"shape":"cape","pattern":"plain","a":"#000000","b":"#000000","ink":"#ffffff","icon":"none"}') and market_crest_ok('{"shape":"cape","pattern":"plain","a":"#000000","b":"#000000","ink":"#ffffff","icon":"flame","size":150}') and not market_crest_ok('{"shape":"cape","pattern":"plain","a":"#000000","b":"#000000","ink":"#ffffff","icon":"flame","size":900}'), 'an emblem can be resized or left out'); set role authenticated;
select market_import('[{"card_id":"10000000-0000-0000-0000-000000000021","name":"Lórien Revealed","set":"LTR","cn":"60","finish":"normal","cond":"NM","qty":1},{"card_id":"10000000-0000-0000-0000-000000000022","name":"Delver of Secrets // Insectile Aberration","set":"ISD","cn":"51","finish":"foil","cond":"NM","qty":1},{"card_id":"10000000-0000-0000-0000-000000000023","name":"Hidden 100% Gem","set":"ISD","cn":"5","finish":"normal","cond":"NM","qty":1},{"card_id":"10000000-0000-0000-0000-000000000004","name":"Race Card","set":"XLN","cn":"9","finish":"normal","cond":"NM","qty":1}]');
update market_items set price_override = 10 where name like 'Lórien%'; update market_items set hidden = true where name like 'Hidden%';
reset role; set role anon; set request.uid = '';
select ok(jsonb_array_length(market_search('lorien')) = 1 and market_search('lorien')->0->>'slug' = 'stall-one' and jsonb_array_length(market_search('DELVER')) = 1, 'anyone can search every stall, accents or not');
select ok(jsonb_array_length(market_search('hidden')) = 0 and jsonb_array_length(market_search('%')) = 0 and jsonb_array_length(market_search('l%n')) = 0, 'hidden cards stay hidden, wildcards are just text');
reset role; set role authenticated;
set request.uid = :'C';
select ok(jsonb_array_length(market_my_alerts()) = 0, 'no posts, no alerts');
select market_save_wants('[{"name":"lorien revealed","max_price":5},{"name":"Delver of Secrets","finish":"normal"},{"name":"Hidden 100% Gem"},{"name":"Black Lotus","note":"one day"}]');
select ok(jsonb_array_length(market_my_alerts()) = 0, 'too dear, wrong finish and hidden cards do not alert');
select market_save_wants('[{"name":"Lórien Revealed","max_price":12},{"name":"Delver of Secrets"}]');
select ok((select count(*) from market_wants) = 4, 'posting again updates, not duplicates');
create temp table al as select market_my_alerts() j;
select ok((select jsonb_array_length(j) = 2 and j->0->>'unseen' = 'true' and j::text like '%Stall One%' from al), 'matching cards alert');
select market_seen_alerts(); select ok((select jsonb_array_length(market_my_alerts())) = 2 and market_my_alerts()::text not like '%unseen%', 'once each');
set request.uid = :'A'; update market_items set hidden = false where name like 'Hidden%';
select ok((select x->>'have' from jsonb_array_elements(market_board()) x where x->>'name' = 'Lórien Revealed') = '1' or (select x->>'have' from jsonb_array_elements(market_board()) x where x->>'name' ilike 'l_rien revealed') = '1', 'the board shows sellers what they have');
select ok((select count(*) from market_wants) = 0 and fails('select * from market_alerts', '%permission denied%'), 'but tables stay private');
select market_have((select (x->>'id')::uuid from jsonb_array_elements(market_board()) x where x->>'name' = 'Black Lotus'));
set request.uid = :'C';
create temp table al2 as select market_my_alerts() j;
select ok((select jsonb_array_length(j) = 4 from al2) and (select count(*) from al2, jsonb_array_elements(j) x where x->>'unseen' = 'true') = 2 and (select j::text like '%"who": "Rowan"%' from al2), 'a card listed later alerts, and so does "I have this"');
select market_dibs(jsonb_build_array(jsonb_build_object('id', it('Lórien Revealed'), 'qty', 1)));
select ok((select x->>'gone' from jsonb_array_elements(market_my_alerts()) x where x->>'set' = 'ltr') = 'true', 'claimed cards show as gone');
delete from market_wants where name = 'Black Lotus'; select ok(jsonb_array_length(market_my_alerts()) = 3, 'removing a post clears its alerts');

-- dibs that run out
reset role; set role authenticated; set request.uid = :'A';
select market_import('[{"card_id":"10000000-0000-0000-0000-0000000000ee","name":"Lapse Card","set":"tst","set_name":"Test","cn":"9","rarity":"rare","finish":"normal","cond":"NM","lang":"en","qty":1}]'::jsonb || (select coalesce(jsonb_agg(jsonb_build_object('card_id', card_id, 'name', name, 'set', set_code, 'set_name', set_name, 'cn', cn, 'rarity', rarity, 'finish', finish, 'cond', src_condition, 'lang', language, 'signed', signed, 'altered', altered, 'misprint', misprint, 'proxy', proxy, 'qty', qty)), '[]') from market_items where owner_id = auth.uid() and qty > 0));
create or replace function pg_temp.lapse() returns jsonb language sql as $$ select x from jsonb_array_elements(market_my_claims()) x where x->'card'->>'name' = 'Lapse Card' order by x->>'at' limit 1 $$;
set request.uid = :'B'; select market_dibs(jsonb_build_array(jsonb_build_object('id', it('Lapse Card'), 'qty', 1)));
select ok(pg_temp.lapse()->>'status' = 'held' and (pg_temp.lapse()->>'expires')::timestamptz between now() + interval '13 days' and now() + interval '15 days' and pg_temp.lapse()->>'area' = 'Riverside', 'dibs last 14 days and say where to pick up');
reset role; update market_claims set expires_at = now() + interval '1 day' where card->>'name' = 'Lapse Card'; set role authenticated;
set request.uid = :'B'; select ok(market_set_claims(array[(pg_temp.lapse()->>'id')::uuid], 'held') = 0, 'shoppers can''t extend their own dibs');
set request.uid = :'A'; select ok(market_set_claims(array[(pg_temp.lapse()->>'id')::uuid], 'held') = 1 and (pg_temp.lapse()->>'expires')::timestamptz > now() + interval '13 days', 'the seller can hold a card longer');
reset role; update market_claims set expires_at = now() - interval '1 minute' where card->>'name' = 'Lapse Card'; set role authenticated;
set request.uid = :'B'; select ok(pg_temp.lapse()->>'status' = 'expired' and market_stall('stall-one')->>'dibs' not like '%' || it('Lapse Card') || '%', 'old dibs run out and the sticker goes');
set request.uid = :'A'; select ok(market_set_claims(array[(pg_temp.lapse()->>'id')::uuid], 'sold') = 0, 'dibs that ran out can''t be marked sold');
set request.uid = :'C'; select ok((market_dibs(jsonb_build_array(jsonb_build_object('id', it('Lapse Card'), 'qty', 1)))->>'placed')::int = 1, 'someone else can claim the card again');

-- proxy tag, price changes, banner, messages
reset role; set role authenticated; set request.uid = :'A';
select ok(market_import((select j from f), false) is not null, 'reimport for the last checks');
update market_items set proxy_tag = true, price_override = 5 where id = it('Opt');
select ok((select x->>'proxy' = 'true' and x->>'price' = '5' from jsonb_array_elements(market_stall('stall-one')->'items') x where x->>'name' = 'Opt'), 'a seller can tag a card as a proxy and price it');
set request.uid = :'B'; create temp table pd as select market_dibs(jsonb_build_array(jsonb_build_object('id', it('Opt'), 'qty', 1))) j; select ok((select j->>'placed' from pd) = '1' and (select x->'card'->>'proxy' = 'true' and x->>'price' = '5' from jsonb_array_elements(market_my_claims()) x where x->'card'->>'name' = 'Opt' and x->>'status' = 'held'), 'dibs on a proxy keep the tag');
select ok(fails(format('select market_claim_price(%L, 1)', (select x->>'id' from jsonb_array_elements(market_my_claims()) x where x->'card'->>'name' = 'Opt' and x->>'status' = 'held')), '%gone%'), 'a buyer can''t change the price');
set request.uid = :'A'; select market_claim_price((select (x->>'id')::uuid from jsonb_array_elements(market_my_claims()) x where x->'card'->>'name' = 'Opt' and x->>'status' = 'held'), 4.5);
update market_items set proxy_tag = null where id = it('Opt');
set request.uid = :'B'; select ok((select x->>'price' = '4.50' and x->>'was' = '5' and x->'card'->>'proxy' is null from jsonb_array_elements(market_my_claims()) x where x->'card'->>'name' = 'Opt' and x->>'status' = 'held'), 'the buyer sees the new price, the old one, and a corrected tag');
set request.uid = :'A'; select ok((market_import((select j from f), false)->>'rows')::int = (select count(*) from market_items where qty > 0), 'a changed tag doesn''t split the import');
select market_save_stall('Stall One', 'stall-one', '', 'Riverside', '{"shape":"cape","pattern":"halves","a":"#b3451a","b":"#8f3410","ink":"#ffffff","icon":"flame"}', 80, true, '{"id":"10000000-0000-0000-0000-000000000001","name":"Rhystic Study","artist":"T. Ainter","y":20}');
select ok((select x->'banner'->>'y' = '20' from jsonb_array_elements(market_row()) x where x->>'slug' = 'stall-one') and fails($$select market_save_stall('Stall One', 'stall-one', '', '', '{"shape":"cape","pattern":"halves","a":"#b3451a","b":"#8f3410","ink":"#ffffff","icon":"flame"}', 80, true, '{"id":"x","y":900}')$$, '%stall details%'), 'a stall picks its banner art');
set request.uid = :'B'; select market_send(:'A', '  Still NM?  ', '{"card_id":"10000000-0000-0000-0000-000000000001","name":"Rhystic Study"}');
select ok(fails($$select market_send('00000000-0000-0000-0000-000000000002', 'me')$$, '%isn''t here%') and fails($$select market_send('00000000-0000-0000-0000-000000000001', '  ')$$, '%Write something%') and fails($$select * from market_messages$$, '%permission denied%'), 'messages need a reader and some words, and the table is closed');
set request.uid = :'A'; select ok((select x->>'who' = 'Alex' and x->>'unread' = '1' and x->>'last' = 'Still NM?' from jsonb_array_elements(market_threads()) x) and market_messages_with(:'B')->'list'->0->'about'->>'name' = 'Rhystic Study', 'the seller gets the message and the card it is about');
select market_send(:'B', 'Yes'); select ok((select x->>'unread' = '0' from jsonb_array_elements(market_threads()) x), 'answering marks it read');
set request.uid = :'C'; select ok(jsonb_array_length(market_threads()) = 0 and jsonb_array_length(market_messages_with(:'A')->'list') = 0, 'nobody else can read it');
set request.uid = :'B'; select market_read_thread(:'A'); select ok((select x->>'unread' = '0' from jsonb_array_elements(market_threads()) x) and jsonb_array_length(market_messages_with(:'A')->'list') = 2, 'both sides see the whole conversation');

-- shopping a list, how many copies an ISO post asks for, and posts coming down by themselves
reset role; set role authenticated; set request.uid = :'A';
select market_import('[{"card_id":"20000000-0000-0000-0000-000000000001","name":"Shop Card","set":"TST","set_name":"Test","cn":"7","finish":"normal","cond":"NM","qty":4},{"card_id":"20000000-0000-0000-0000-000000000002","name":"Other Shop Card","set":"TST","cn":"8","finish":"foil","cond":"LP","qty":1}]'::jsonb || (select coalesce(jsonb_agg(jsonb_build_object('card_id', card_id, 'name', name, 'set', set_code, 'set_name', set_name, 'cn', cn, 'rarity', rarity, 'finish', finish, 'cond', src_condition, 'lang', language, 'signed', signed, 'altered', altered, 'misprint', misprint, 'proxy', proxy, 'qty', qty)), '[]') from market_items where qty > 0 and variant = 0), false);
select ok(jsonb_array_length(market_shop(array['Shop Card', 'other shop card'])) = 0, 'your own cards are left out of your shopping');
set request.uid = :'B'; select ok(jsonb_array_length(market_shop(array['Shop Card', 'other shop card', '', 'Nope'])) = 2 and market_shop(array['shop card'])->0->>'slug' = 'stall-one' and jsonb_array_length(market_shop(array['shop'])) = 0, 'a list finds whole names only');
set role anon; set request.uid = ''; select ok(jsonb_array_length(market_shop(array['Shop Card'])) = 1, 'visitors can shop a list too');
set role authenticated; set request.uid = :'B';
create function pg_temp.want(n text) returns int language sql as $$ select (select (x->>'qty')::int from jsonb_array_elements(market_board()) x where x->>'name' = n and x->>'mine' = 'true') $$;
create function pg_temp.buy(n text, q int) returns uuid language sql as $$ select market_dibs(jsonb_build_array(jsonb_build_object('id', it(n), 'qty', q))); select (x->>'id')::uuid from jsonb_array_elements(market_my_claims()) x where x->'card'->>'name' = n and x->>'status' = 'held' limit 1 $$;
select market_save_wants('[{"name":"Shop Card","qty":3},{"name":"Other Shop Card","finish":"normal"}]'); select ok(pg_temp.want('Shop Card') = 3, 'a post says how many copies');
create temp table bought as select pg_temp.buy('Shop Card', 2) id; select ok(pg_temp.want('Shop Card') = 3, 'dibs alone leave the post up');
set request.uid = :'A'; select market_set_claims((select array_agg(id) from bought), 'sold'); set request.uid = :'B'; select ok(pg_temp.want('Shop Card') = 1, 'a sale takes the copies off the post');
set request.uid = :'A'; select market_set_claims((select array_agg(id) from bought), 'held'); set request.uid = :'B'; select ok(pg_temp.want('Shop Card') = 3, 'undoing the sale puts them back');
select market_save_wants('[{"name":"Shop Card","qty":2}]'); set request.uid = :'A'; select market_set_claims((select array_agg(id) from bought), 'sold'); set request.uid = :'B'; select ok(pg_temp.want('Shop Card') is null, 'the post goes once they have enough');
set request.uid = :'A'; select market_set_claims((select array_agg(id) from bought), 'held'); set request.uid = :'B'; select ok(pg_temp.want('Shop Card') = 2, 'and comes back if the sale is undone');
select market_save_settings(false, array['bastion']); select ok((select not iso_auto and stores = array['bastion'] from market_profiles where user_id = :'B'), 'settings are saved'); select market_save_settings(null, null);
set request.uid = :'A'; select market_set_claims((select array_agg(id) from bought), 'sold'); set request.uid = :'B'; select ok(pg_temp.want('Shop Card') = 2, 'nothing comes down with the setting off'); select market_save_settings(true);
select market_save_trade(null, null, 'Someone', '[]', '[{"card_id":"x","name":"Shop Card","set":"tst","cn":"7","finish":"normal","cond":"NM","qty":1,"value":1},{"card_id":"x","name":"Other Shop Card","set":"tst","cn":"8","finish":"foil","cond":"LP","qty":1,"value":1}]', 0, '');
select ok(pg_temp.want('Shop Card') = 1 and pg_temp.want('Other Shop Card') = 1, 'a trade counts too, and a foil doesn''t settle a non-foil post');
select market_save_trade(null, :'A', '', '[]', jsonb_build_array(jsonb_build_object('item_id', it('Shop Card'), 'card_id', 'x', 'name', 'Shop Card', 'set', 'tst', 'cn', '7', 'finish', 'normal', 'cond', 'NM', 'qty', 1, 'value', 1)), 0, '');
set request.uid = :'A'; select market_answer_trade((select id from market_trades where status = 'proposed' and partner_id = :'A' order by created_at desc limit 1), true); set request.uid = :'B'; select ok(pg_temp.want('Shop Card') is null, 'an accepted trade takes the post down');
