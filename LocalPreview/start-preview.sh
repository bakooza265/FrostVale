#!/bin/sh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Install Node.js 20+ first (https://nodejs.org)"; exit 1; }
[ -d node_modules ] || npm install
node preview.mjs
