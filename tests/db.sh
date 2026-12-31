#!/usr/bin/env bash
# Runs the migration and checks on a throwaway local Postgres. Needs postgres 15+ on the machine.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1 || true); [ -n "$BIN" ] && export PATH="$BIN:$PATH"
D=$(mktemp -d); RUN=""; [ "$(id -u)" = 0 ] && { chown postgres "$D"; RUN="runuser -u postgres --"; }
trap '$RUN pg_ctl -D "$D/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
$RUN initdb -E UTF8 --locale=C.UTF-8 -D "$D/db" -A trust -U postgres >/dev/null
$RUN pg_ctl -D "$D/db" -o "-k $D -c listen_addresses=" -w start >/dev/null
P="psql -h $D -U postgres -v ON_ERROR_STOP=1 -qAt"
$P -c "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth; grant usage on schema auth to public;
 create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('request.uid', true), '')::uuid \$\$;
 alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant execute on functions to anon, authenticated;"
$P -f supabase/migrations/20261231000000_market.sql
$P -f tests/db.sql
# two shoppers grab the last copy at the same moment
ID=$($P -c "select id from market_items where name = 'Race Card'")
for u in 2 3 2 3 2 3; do $P -c "set role authenticated; set request.uid='00000000-0000-0000-0000-00000000000$u'; select market_dibs('[{\"id\":\"$ID\",\"qty\":1}]')" >/dev/null & done; wait
N=$($P -c "select sum(qty) from market_claims where item_id = '$ID' and status = 'held'"); [ "$N" = 1 ] && echo "ok   six simultaneous dibs on one card: one wins" || { echo "FAIL race: $N"; exit 1; }
if [ -n "${CSV_JSON:-}" ]; then  # optional: time a real collection, as JSON rows
  { echo "create table big(j jsonb); grant select on big to public;"; echo -n "insert into big values (\$json\$"; cat "$CSV_JSON"; echo "\$json\$);"
    echo "set role authenticated; set request.uid='00000000-0000-0000-0000-000000000001'; set client_min_messages=warning;"
    echo "\\timing on"; echo "select market_import((select j from big)); select market_import((select j from big)); select length(market_stall('stall-one')::text); reset role; set role anon; set request.uid=''; select length(market_row()::text); select jsonb_array_length(market_search('goblin')); set role authenticated; set request.uid='00000000-0000-0000-0000-000000000003'; select market_save_wants((select jsonb_agg(jsonb_build_object('name', x->>'name')) from (select x from big, jsonb_array_elements(j) x limit 200) q)); select jsonb_array_length(market_my_alerts()); select jsonb_array_length(market_board());"; } | $P -f -
fi
