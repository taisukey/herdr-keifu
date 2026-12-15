# Round-trip: show the lineage, hand the chosen node back

Two directions, both read-only over the genealogy:

- Ask: the `stats` action runs `keifu-tui --query stats` and prints the
  answer in the pane.
- Choose: the pane passes `--select-out <file>` to keifu-tui
  (>= 0.13.0). Quitting with `q` (or menu Quit) writes the selected
  node as one line of JSON, mode 600, atomically:

  ```json
  {"schema":1,"selected":"<id>","node":{"id":"...","label":"...","group":"...","day":0}}
  ```

  Optional node fields (`kind`, `group`, `day`) appear only when
  present. Ctrl-C cancels and writes `{"schema":1,"selected":null}`
  instead, overwriting any stale selection, so a reader can tell
  "cancelled" from "chose this earlier". Signals (SIGTERM/SIGHUP/
  SIGINT) also write the explicit null.

## The file promise

- Default path: `$HERDR_PLUGIN_CONFIG_DIR/selected.json`
  (fallback `~/.config/herdr/plugins/config/taisukey.keifu-lineage/selected.json`).
- `HERDR_KEIFU_SELECT_OUT` (environment or plugin config file)
  overrides the path; the value `off` disables selection-out.
- The `selected` action prints the file, or names the missing /
  cancelled state. Agents can also read the file directly.
- keifu-tui refuses a symlink at the target by name and never follows
  it; the write is tmp + rename in the same directory.

## Version gate

`--select-out` lands in keifu-tui 0.13.0. Until that release is
published, the plugin's pinned npx fetch stays at 0.12.0 and the pane
passes the flag only when the installed `keifu-tui --help` advertises
it; otherwise the pane opens without selection-out, named on stderr.
The pin moves to 0.13.0 together with the release, and the gate for
the npx path comes out then.
