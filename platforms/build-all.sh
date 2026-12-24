#!/usr/bin/env bash
# Builds every platform, one after the other, and tells you at the end which worked.
cd "$(dirname "$0")" || exit 1
ok=""; bad=""
for p in velocity bungee sponge fabric neoforge forge; do if node tools/build.mjs "$p" "$@"; then ok="$ok $p"; else bad="$bad $p"; fi; done
echo; echo "Built:${ok:- none}"; echo "Failed:${bad:- none}"
