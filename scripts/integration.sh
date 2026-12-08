#!/bin/sh
# Runs test/integration in the locally installed VS Code with an isolated profile.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CODE_BIN="${CODE_BIN:-/Applications/Visual Studio Code.app/Contents/MacOS/Code}"
TMP="${TMPDIR:-/tmp}/mmix-itest"
mkdir -p "$TMP"
export MMIX_ITEST_OUT="$TMP/results.json"
"$CODE_BIN" --user-data-dir "$TMP/user" --extensions-dir "$TMP/ext" --disable-extensions \
  --extensionDevelopmentPath="$ROOT" --extensionTestsPath="$ROOT/test/integration/index.js" "$ROOT/examples"
cat "$MMIX_ITEST_OUT"
node -e 'const r=require(process.argv[1]);const bad=Object.entries(r).filter(([,v])=>!v.ok);if(bad.length){console.error("FAILED:",bad.map(b=>b[0]).join(", "));process.exit(1)}console.log("all integration checks passed")' "$MMIX_ITEST_OUT"
