#!/usr/bin/env bash
# Browser end-to-end test of the website: register -> link in-game (signed plugin call) -> earn -> buy -> admin.
# Needs: node 22+, `npm install` + `npx next build` done in web/, python3 with playwright (+chromium), a PostgreSQL superuser URL.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(dirname "$HERE")"
ADMIN="${E2E_ADMIN_URL:-postgresql://postgres@127.0.0.1:54329/postgres}"
DB="novavault_web_$$"; PORT="${E2E_PORT:-$((30000 + RANDOM % 20000))}"
SECRET="websecret-$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
DBURL="$(echo "$ADMIN" | sed -E "s#/[^/]*\$#/$DB#")"; LOG="$(mktemp)"
cleanup() { [ -n "${SRV:-}" ] && { kill -- "-$SRV" 2>/dev/null || true; }; psql "$ADMIN" -qAtc "DROP DATABASE IF EXISTS $DB WITH (FORCE)" >/dev/null 2>&1 || true; rm -f "$LOG"; [ -n "${LIC:-}" ] && { kill "$LIC" 2>/dev/null || true; }; rm -rf "${LDIR:-/nonexistent-dir}"; }
trap cleanup EXIT
psql "$ADMIN" -qAtc "CREATE DATABASE $DB"
for f in "$ROOT"/web/prisma/migrations/*/migration.sql; do psql "$DBURL" -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done
# A real license server (the one in license-server/) with a throw-away signing key, so the license gate is tested for real.
LDIR="$(mktemp -d)"; LPORT="$((20000 + RANDOM % 9000))"; LTOKEN="e2e-admin-token-$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
node -e '
const c=require("crypto"),fs=require("fs");const k=c.generateKeyPairSync("ed25519");
fs.writeFileSync(process.argv[1]+"/private.pem",k.privateKey.export({type:"pkcs8",format:"pem"}));
fs.writeFileSync(process.argv[1]+"/pub.txt",k.publicKey.export({type:"spki",format:"der"}).subarray(-32).toString("base64"));' "$LDIR"
cd "$ROOT/DO-NOT_SEND/license-server"
LICENSE_PRIVATE_KEY_FILE="$LDIR/private.pem" DATA_FILE="$LDIR/licenses.json" ADMIN_TOKEN="$LTOKEN" PORT="$LPORT" node src/server.mjs >"$LDIR/server.log" 2>&1 & LIC=$!
for _ in $(seq 1 40); do curl -sf "http://127.0.0.1:$LPORT/health" >/dev/null && break; sleep 0.25; done
LKEY="$(curl -sf -X POST "http://127.0.0.1:$LPORT/admin/create" -H "Authorization: Bearer $LTOKEN" -H "content-type: application/json" -d '{"name":"E2E Test","instances":1}' | sed -n 's/.*"key": *"\([^"]*\)".*/\1/p' | head -1)"
[ -n "$LKEY" ] || { echo "could not make a test license"; cat "$LDIR/server.log"; exit 1; }
cd "$ROOT/web"
export NOVAVAULT_LICENSE_DEV=1 NOVAVAULT_LICENSE_URL="http://127.0.0.1:$LPORT" NOVAVAULT_LICENSE_PUBKEY="$(cat "$LDIR/pub.txt")" NOVAVAULT_LICENSE_KEY="$LKEY"
export E2E_LICENSE_ADMIN_TOKEN="$LTOKEN" E2E_LICENSE_KEY="$LKEY"
export DATABASE_URL="$DBURL" NOVAVAULT_SERVER_SECRET="$SECRET" SITE_URL="http://127.0.0.1:$PORT" PORT="$PORT"
npx tsx prisma/seed.ts >/dev/null
setsid npx next start -p "$PORT" >"$LOG" 2>&1 & SRV=$!
for _ in $(seq 1 60); do curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null && break; sleep 0.5; done
curl -sf "http://127.0.0.1:$PORT/api/health" || { echo "site did not start"; cat "$LOG"; exit 1; }
echo
python3 "$HERE/web_e2e.py" "http://127.0.0.1:$PORT" "$SECRET" "$DBURL"
