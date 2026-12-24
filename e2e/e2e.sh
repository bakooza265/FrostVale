#!/usr/bin/env bash
# End-to-end test: Java plugin core <-> real backend <-> real PostgreSQL.
# Needs: node 22+, JDK 21+, a PostgreSQL superuser URL in E2E_ADMIN_URL (default below), `npm install` done in web/.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
ADMIN="${E2E_ADMIN_URL:-postgresql://postgres@127.0.0.1:54329/postgres}"
DB="novavault_e2e_$$"
PORT="${E2E_PORT:-$((30000 + RANDOM % 20000))}"
SECRET="e2e-secret-$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
OUT="$(mktemp -d)"
DBURL="$(echo "$ADMIN" | sed -E "s#/[^/]*\$#/$DB#")"
cleanup() { [ -n "${SRV:-}" ] && { kill -- "-$SRV" 2>/dev/null || kill "$SRV" 2>/dev/null || true; }; psql "$ADMIN" -qAtc "DROP DATABASE IF EXISTS $DB WITH (FORCE)" >/dev/null 2>&1 || true; rm -rf "$OUT"; }
trap cleanup EXIT

psql "$ADMIN" -qAtc "CREATE DATABASE $DB"
for f in "$ROOT"/web/prisma/migrations/*/migration.sql; do psql "$DBURL" -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done

cd "$ROOT/web"
export DATABASE_URL="$DBURL" NOVAVAULT_SERVER_SECRET="$SECRET" PORT="$PORT"
# setsid: own process group, so cleanup also stops the node process behind npx
setsid npx tsx scripts/dev-server.ts >"$OUT/server.log" 2>&1 & SRV=$!
for _ in $(seq 1 60); do grep -q "listening" "$OUT/server.log" 2>/dev/null && break; sleep 0.5; done
grep -q "listening" "$OUT/server.log" || { echo "dev server did not start:"; cat "$OUT/server.log"; exit 1; }
SEED="$(npx tsx scripts/e2e-seed.ts)"
field() { echo "$SEED" | python3 -c "import json,sys;print(json.load(sys.stdin)['$1'])"; }

mkdir -p "$OUT/classes"
javac --release 21 -encoding UTF-8 -d "$OUT/classes" $(find "$ROOT/plugin/src/main/java/com/novavault/core" "$ROOT/plugin/src/test/java" -name '*.java')
java -cp "$OUT/classes" com.novavault.core.E2E "http://127.0.0.1:$PORT" "$SECRET" "$(field username)" "$(field linkCode)" "$(field productId)"

echo; echo "Database state after the run:"
q() { psql "$DBURL" -Atc "$1"; }
chk() { local got; got="$(q "$2")"; if [ "$got" = "$3" ]; then echo "  PASS $1"; else echo "  FAIL $1 (got '$got', expected '$3')"; FAILED=1; fi; }
FAILED=0
chk "purchase is DELIVERED"                "select status from purchases"                          "DELIVERED"
chk "reward is DELIVERED, 1 command done"  "select status||'/'||commands_completed from reward_queue" "DELIVERED/1"
chk "final balance is 6 (1+1 playtime, -1 purchase, +5 admin)" "select balance from token_balances" "6"
chk "ledger in order: playtime x2, purchase, admin" "select string_agg(type::text, ',' order by created_at, id) from token_transactions" "PLAYTIME,PLAYTIME,PURCHASE,ADMIN_GIVE"
chk "audit log recorded the admin give"    "select action||':'||actor_label from admin_audit_logs" "tokens.give:in-game:E2E"
chk "user is ACTIVE and linked"            "select u.status::text||'/'||(a.user_id is not null) from users u, minecraft_accounts a where a.user_id=u.id" "ACTIVE/true"
chk "server shows online-mode false"       "select name||'/'||online_mode from server_instances" "e2e/false"
[ "$FAILED" = 0 ] && echo "E2E DATABASE CHECKS OK" || { echo "E2E DATABASE CHECKS FAILED"; exit 1; }
