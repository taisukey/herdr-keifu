#!/bin/sh
# Round-trip, plugin side: ask the genealogy a question and print the
# answer in the pane. Selection-out needs a port in keifu-tui itself;
# see docs/roundtrip.md. This action never writes to transcripts.
# Same configuration and remote-fragment behaviour as the pane, so the
# stats describe the same genealogy the pane would show.
set -eu
if ! command -v node >/dev/null 2>&1; then
  echo "herdr-keifu: node not found; Node >= 18 is required" >&2
  exit 1
fi
cd "$(dirname "$0")/.."
. ./bin/lib.sh
hk_load_config

umask 077
TMP=$(mktemp "${TMPDIR:-/tmp}/keifu-lineage.XXXXXX")
REMOTE_TMP=$(mktemp "${TMPDIR:-/tmp}/keifu-remote.XXXXXX")
trap 'rm -f "$TMP" "$REMOTE_TMP" "$REMOTE_TMP.pid"' EXIT INT TERM

hk_fetch_remote "$REMOTE_TMP" || true

node bin/gen-sessions.mjs > "$TMP"

hk_run_keifu "$TMP" --query stats
