#!/bin/sh
# Round-trip, plugin side: ask the genealogy a question and print the
# answer in the pane. Selection-out needs a port in keifu-tui itself;
# see docs/roundtrip.md. This action never writes to transcripts.
set -eu
if ! command -v node >/dev/null 2>&1; then
  echo "herdr-keifu: node not found; Node >= 18 is required" >&2
  exit 1
fi
cd "$(dirname "$0")/.."
umask 077
TMP="${TMPDIR:-/tmp}/keifu-lineage-$$.json"
trap 'rm -f "$TMP"' EXIT INT TERM
node bin/gen-sessions.mjs > "$TMP"
if command -v keifu-tui >/dev/null 2>&1; then
  keifu-tui "$TMP" --query stats
elif [ "${HERDR_KEIFU_NO_FETCH:-}" = "1" ]; then
  echo "herdr-keifu: keifu-tui not found and HERDR_KEIFU_NO_FETCH=1; install @taisukey/keifu-tui@0.12.0 yourself" >&2
  exit 1
else
  echo "herdr-keifu: keifu-tui not found; fetching pinned @taisukey/keifu-tui@0.12.0 via npx (set HERDR_KEIFU_NO_FETCH=1 to refuse)" >&2
  npx -y @taisukey/keifu-tui@0.12.0 "$TMP" --query stats
fi
