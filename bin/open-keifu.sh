#!/bin/sh
# herdr pane entrypoint: build the genealogy JSON, open it in keifu-tui.
# Requires Node >= 18 (generator and keifu-tui both run on Node).
#
# Remote Hermes (default off): set HERDR_KEIFU_HERMES_SSH to an ssh host
# (e.g. mx) and the pane fetches a genealogy fragment from that machine
# over ssh, merges it, and deletes it on exit. The remote command
# defaults to running this plugin's generator there
# (~/herdr-keifu/bin/gen-sessions.mjs --only hermes); override with
# HERDR_KEIFU_HERMES_REMOTE_CMD. A failed fetch is skipped by name and
# the pane still opens with local data. Without the variable, no
# outbound connection is made at all.
set -eu
if ! command -v node >/dev/null 2>&1; then
  echo "herdr-keifu: node not found; Node >= 18 is required" >&2
  exit 1
fi
cd "$(dirname "$0")/.."

umask 077
TMP="${TMPDIR:-/tmp}/keifu-lineage-$$.json"
REMOTE_TMP="${TMPDIR:-/tmp}/keifu-remote-$$.json"
trap 'rm -f "$TMP" "$REMOTE_TMP"' EXIT INT TERM

if [ -n "${HERDR_KEIFU_HERMES_SSH:-}" ]; then
  REMOTE_CMD="${HERDR_KEIFU_HERMES_REMOTE_CMD:-node \"\$HOME/herdr-keifu/bin/gen-sessions.mjs\" --only hermes}"
  if ssh -o BatchMode=yes -o ConnectTimeout=5 "$HERDR_KEIFU_HERMES_SSH" "$REMOTE_CMD" > "$REMOTE_TMP" 2>/dev/null \
      && [ -s "$REMOTE_TMP" ]; then
    HERDR_KEIFU_REMOTE_JSON="$REMOTE_TMP"
    export HERDR_KEIFU_REMOTE_JSON
  else
    echo "herdr-keifu: skipping remote hermes fragment from $HERDR_KEIFU_HERMES_SSH (fetch failed)" >&2
    rm -f "$REMOTE_TMP"
  fi
fi

node bin/gen-sessions.mjs > "$TMP"

if command -v keifu-tui >/dev/null 2>&1; then
  keifu-tui "$TMP"
elif [ "${HERDR_KEIFU_NO_FETCH:-}" = "1" ]; then
  echo "herdr-keifu: keifu-tui not found and HERDR_KEIFU_NO_FETCH=1; install @taisukey/keifu-tui@0.12.0 yourself" >&2
  exit 1
else
  echo "herdr-keifu: keifu-tui not found; fetching pinned @taisukey/keifu-tui@0.12.0 via npx (set HERDR_KEIFU_NO_FETCH=1 to refuse)" >&2
  npx -y @taisukey/keifu-tui@0.12.0 "$TMP"
fi
