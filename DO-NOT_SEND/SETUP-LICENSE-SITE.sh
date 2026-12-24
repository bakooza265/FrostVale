#!/usr/bin/env bash
# Guided setup for the license site. Usage: ./SETUP-LICENSE-SITE.sh
cd "$(dirname "$0")/license-server" || exit 1
command -v node >/dev/null || { echo "Node.js 20 or newer is needed: https://nodejs.org"; exit 1; }
npm install && node tools/wizard.mjs
