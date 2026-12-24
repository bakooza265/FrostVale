#!/usr/bin/env bash
# Usage: run-core-tests.sh [lite]   ("lite" leaves the extras out, like the lite build does)
# Compiles and runs the dependency-free core tests (no Paper, no Maven, no Gradle needed). Needs JDK 21+.
set -euo pipefail
cd "$(dirname "$0")"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
DIRS="src/main/java/com/novavault/core src/test/java"
[ "${1:-}" = "lite" ] || DIRS="$DIRS src/main/java/com/novavault/extras"
javac --release 21 -encoding UTF-8 -d "$OUT" $(find $DIRS -name '*.java')
java -cp "$OUT" com.novavault.core.TestRunner
