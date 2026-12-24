#!/usr/bin/env bash
# Makes the zip you give to BUYERS: no license-server folder, no keys, no secrets, no build leftovers.
# Run DO-NOT_SEND/license-server/setup first so your public key is inside web/src/services/license-config.ts.
cd "$(dirname "$0")" || exit 1
grep -q 'LICENSE_PUBLIC_KEY = ""' web/src/services/license-config.ts && { echo "STOP: license-config.ts has no public key. Run license-server/setup.sh first, or buyers get a build that can never be licensed."; exit 1; }
V="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' web/package.json | head -1)"
OUT="$(pwd)/NovaVault-release-$V.zip"; rm -f "$OUT"
cd .. && zip -qr "$OUT" "$(basename "$OLDPWD")" -x '*/DO-NOT_SEND/*' '*/license-server/*' '*/MAKE-LICENSE.*' '*/.tools/*' '*/platforms/dist/*' '*/target/*' '*/node_modules/*' '*/.next/*' '*/.env*' '*/data/*' '*/plugin/target/*' '*/plugin/build/*' '*/NovaVault-release-*.zip' '*.pem' && echo "Made $OUT (without license-server)"
