#!/usr/bin/env bash
# Builds the NovaVault Paper plugin WITHOUT the surprise features (the /daily reward and /tokens pay).
# Velocity/proxy support is NOT a surprise feature: it stays. Needs Java 25 and Maven (see SETUP.md, Part 4).
set -euo pipefail
cd "$(dirname "$0")/plugin"
command -v mvn >/dev/null 2>&1 || { echo "Maven is not installed. Install Java 25 and Maven, then run this again. See SETUP.md, Part 4."; exit 1; }
mvn -q clean package -Plite || { echo; echo "BUILD FAILED. Copy the error lines and send them to Realtotim."; exit 1; }
JAR="$(ls target/NovaVault-*-lite.jar | head -n 1)"
echo
echo "DONE. Your lite plugin file is: plugin/$JAR"
echo "Upload that file to your server's plugins folder (and remove any other NovaVault jar)."
