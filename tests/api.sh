#!/usr/bin/env bash
# Integration test. Needs postgres 15+, and POSTGREST=/path/to/postgrest (github.com/PostgREST/postgrest/releases).
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1 || true); [ -n "$BIN" ] && export PATH="$BIN:$PATH"
D=$(mktemp -d); chmod 755 "$D"; RUN=""; [ "$(id -u)" = 0 ] && { chown postgres "$D"; RUN="runuser -u postgres --"; }
PID=""; trap '[ -n "$PID" ] && kill $PID; $RUN pg_ctl -D "$D/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
export SECRET=0123456789abcdef0123456789abcdef PORT=${PORT:-38411}
$RUN initdb -E UTF8 --locale=C.UTF-8 -D "$D/db" -A trust -U postgres >/dev/null; $RUN pg_ctl -D "$D/db" -o "-k $D -c listen_addresses=" -w start >/dev/null
P="psql -h $D -U postgres -v ON_ERROR_STOP=1 -qAt"
$P -c "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
 create schema auth; grant usage on schema auth, public to anon, authenticated; create table auth.users(id uuid primary key); insert into auth.users select ('00000000-0000-0000-0000-00000000000'||n)::uuid from generate_series(1,3) n;
 create function auth.uid() returns uuid language sql stable as \$\$ select (nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid \$\$;
 alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant execute on functions to anon, authenticated;
 alter role authenticator set statement_timeout='8s'; alter role anon set statement_timeout='3s';"
$P -f supabase/migrations/20261231000000_market.sql
PGRST_DB_URI="postgres://authenticator@/postgres?host=$D" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=$SECRET PGRST_SERVER_PORT=$PORT PGRST_DB_MAX_ROWS=1000 PGRST_LOG_LEVEL=error "${POSTGREST:-postgrest}" >/dev/null & PID=$!
sleep 2
npx vite-node tests/api.int.ts
