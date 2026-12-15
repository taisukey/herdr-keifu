#!/bin/sh
# herdr pane entrypoint: build the genealogy JSON, open it in keifu-tui.
# Requires Node >= 18 (generator and keifu-tui both run on Node).
#
# Remote Hermes (default off): set HERDR_KEIFU_HERMES_SSH to an ssh host
# (e.g. mx), in the environment or in the plugin config file
# ($HERDR_PLUGIN_CONFIG_DIR/config, see bin/lib.sh), and the pane
# fetches a genealogy fragment from that machine over ssh, merges it,
# and deletes it on exit. The remote command defaults to running this
# plugin's generator there (~/herdr-keifu/bin/gen-sessions.mjs
# --only hermes); override with HERDR_KEIFU_HERMES_REMOTE_CMD (env
# only). A failed fetch is skipped by name and the pane still opens
# with local data. Without the variable, no outbound connection is
# made at all.
set -eu
if ! command -v node >/dev/null 2>&1; then
  echo "herdr-keifu: node not found; Node >= 18 is required" >&2
  exit 1
fi
cd "$(dirname "$0")/.."
. ./bin/lib.sh
hk_load_config

umask 077
# mktemp creates O_EXCL with mode 600: no predictable name, no symlink
# following, unlike a $$-based path in a shared /tmp.
TMP=$(mktemp "${TMPDIR:-/tmp}/keifu-lineage.XXXXXX")
REMOTE_TMP=$(mktemp "${TMPDIR:-/tmp}/keifu-remote.XXXXXX")
trap 'rm -f "$TMP" "$REMOTE_TMP" "$REMOTE_TMP.pid"' EXIT INT TERM

hk_fetch_remote "$REMOTE_TMP" || true

node bin/gen-sessions.mjs > "$TMP"

# Round-trip: hand the chosen node back as a file (see lib.sh for the
# path promise). Gated on keifu-tui advertising --select-out (>= 0.13.0);
# older binaries open the pane without it, named on stderr.
if _hk_sel=$(hk_select_out_path); then
  if hk_keifu_supports_select_out; then
    mkdir -p "$(dirname "$_hk_sel")"
    hk_run_keifu "$TMP" --select-out "$_hk_sel"
  else
    echo "herdr-keifu: installed keifu-tui has no --select-out (needs >= 0.13.0); pane opens without selection-out" >&2
    hk_run_keifu "$TMP"
  fi
else
  hk_run_keifu "$TMP"
fi
