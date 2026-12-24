#!/usr/bin/env bash
# SELLER ONLY (never give this file to buyers; make-release leaves it out).
# Makes a license key. Run it and answer the questions, or:  ./MAKE-LICENSE.sh "Cool Server" 30 2
#   (name, days until it expires - 0 or empty = never, number of websites)
# Uses license-server/.env (ADMIN_TOKEN). For the hosted site:  export LICENSE_URL=https://your-license-site.vercel.app
cd "$(dirname "$0")" || exit 1
[ -f license-server/.env ] || { echo "license-server/.env not found. Run ./SETUP-LICENSE-SITE.sh first."; exit 1; }
if [ -z "$1" ]; then
  read -r -p "Buyer name: " NAME
  read -r -p "Days until it expires (empty = never): " DAYS
  read -r -p "How many websites [1]: " SITES
  [ "$DAYS" = "0" ] && DAYS=""
  exec bash license-server/make-license.sh "$NAME" "$DAYS" "${SITES:-1}"
fi
exec bash license-server/make-license.sh "$@"
