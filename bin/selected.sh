#!/bin/sh
# Round-trip, reading side: print the newest selection the panes
# handed back. Default layout is per-instance selected.<nonce>.json
# files in the plugin config dir (parallel panes do not overwrite
# each other); the newest by mtime wins, legacy selected.json counts
# too. HERDR_KEIFU_SELECT_OUT overrides with one exact path.
# The file is validated before printing: schema, types, size cap,
# and control/bidi characters are stripped from strings, so a
# hostile or corrupt selection file cannot inject terminal escapes.
set -eu
cd "$(dirname "$0")/.."
. ./bin/lib.sh
hk_load_config

if [ "${HERDR_KEIFU_SELECT_OUT:-}" = "off" ]; then
  echo "herdr-keifu: selection-out is off (HERDR_KEIFU_SELECT_OUT=off)"
  exit 0
fi
if ! command -v node >/dev/null 2>&1; then
  echo "herdr-keifu: node not found; Node >= 18 is required to validate the selection" >&2
  exit 1
fi
HK_SEL_DIR=$(hk_select_out_dir) HK_SEL_EXACT="${HERDR_KEIFU_SELECT_OUT:-}" node -e '
  const fs = require("fs"), path = require("path");
  const exact = process.env.HK_SEL_EXACT, dir = process.env.HK_SEL_DIR;
  let files = [];
  if (exact) files = [exact];
  else {
    try {
      files = fs.readdirSync(dir)
        .filter((n) => n === "selected.json" || /^selected\.[A-Za-z0-9-]+\.json$/.test(n))
        .map((n) => path.join(dir, n));
    } catch { files = []; }
  }
  const existing = files.filter((f) => { try { return fs.lstatSync(f).isFile(); } catch { return false; } });
  if (!existing.length) {
    console.log("herdr-keifu: no selection yet (open the pane and quit with q)");
    process.exit(0);
  }
  existing.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  const file = existing[0];
  const bad = (why) => { console.log(`herdr-keifu: selection file ${file} is invalid: ${why}`); process.exit(1); };
  if (fs.statSync(file).size > 65536) bad("over 64 KiB");
  let doc;
  try { doc = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { bad("not valid JSON: " + e.message); }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) bad("not an object");
  if (doc.schema !== 1) bad("schema is not 1");
  const clean = (v) => typeof v === "string"
    ? v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "") : v;
  if (doc.selected === null) {
    console.log("herdr-keifu: last pane exit was a cancel (selected: null)");
    process.exit(0);
  }
  if (typeof doc.selected !== "string" || !doc.selected) bad("selected is not a non-empty string");
  const node = doc.node;
  if (!node || typeof node !== "object" || Array.isArray(node)) bad("node is not an object");
  if (node.id !== doc.selected) bad("node.id does not match selected");
  if (typeof node.label !== "string") bad("node.label is not a string");
  for (const k of ["kind", "group"])
    if (node[k] !== undefined && typeof node[k] !== "string") bad(`node.${k} is not a string`);
  if (node.day !== undefined && (typeof node.day !== "number" || !Number.isFinite(node.day)))
    bad("node.day is not a finite number");
  const out = { schema: 1, selected: clean(doc.selected), node: { id: clean(node.id), label: clean(node.label) } };
  if (node.kind !== undefined) out.node.kind = clean(node.kind);
  if (node.group !== undefined) out.node.group = clean(node.group);
  if (node.day !== undefined) out.node.day = node.day;
  console.log(JSON.stringify(out));
'
