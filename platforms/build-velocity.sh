#!/usr/bin/env bash
# Builds the velocity jar into platforms/dist. Extra options are passed on, e.g.  ./build-velocity.sh --mc 26.3
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node.js is needed to run the builder: https://nodejs.org"; exit 1; }
exec node tools/build.mjs velocity "$@"
