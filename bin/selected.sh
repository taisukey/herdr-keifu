#!/bin/sh
# Round-trip, reading side: print the selection the pane last handed
# back (selected.json in the plugin config dir, or
# HERDR_KEIFU_SELECT_OUT). Read-only. A missing file and an explicit
# null (cancelled) are both named, never silently empty.
set -eu
cd "$(dirname "$0")/.."
. ./bin/lib.sh
hk_load_config

if ! _hk_sel=$(hk_select_out_path); then
  echo "herdr-keifu: selection-out is off (HERDR_KEIFU_SELECT_OUT=off)"
  exit 0
fi
if [ ! -f "$_hk_sel" ]; then
  echo "herdr-keifu: no selection yet ($_hk_sel does not exist; open the pane and quit with q)"
  exit 0
fi
if command -v node >/dev/null 2>&1; then
  node -e '
    const fs = require("fs");
    let doc;
    try { doc = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); }
    catch (e) { console.log("herdr-keifu: selection file is not valid JSON: " + e.message); process.exit(1); }
    if (doc.selected == null) console.log("herdr-keifu: last pane exit was a cancel (selected: null)");
    else console.log(JSON.stringify(doc));
  ' "$_hk_sel"
else
  cat "$_hk_sel"
fi
