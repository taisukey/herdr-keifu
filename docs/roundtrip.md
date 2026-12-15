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
  present. At startup keifu-tui removes any existing target file:
  no file means no selection yet, so SIGKILL or a crash cannot leave
  a stale selection behind. Ctrl-C cancels and writes
  `{"schema":1,"selected":null}` instead, so a reader can tell
  "cancelled" from "chose this earlier". Signals (SIGTERM/SIGHUP/
  SIGINT) also write the explicit null. Exit codes: quit 0, cancel
  130 (128+SIGINT; SIGTERM 143, SIGHUP 129).

## The file promise

- Default path: a per-instance `selected.<nonce>.json` in
  `$HERDR_PLUGIN_CONFIG_DIR` (fallback
  `~/.config/herdr/plugins/config/taisukey.keifu-lineage/`), so
  parallel panes never overwrite each other's selection.
- `HERDR_KEIFU_SELECT_OUT` (environment or plugin config file)
  overrides with one exact path (sharing it between panes is then
  the user's choice); the value `off` disables selection-out.
- The `selected` action prints the newest selection file after
  validating it (schema, types, 64 KiB cap; control/bidi characters
  stripped), or names the missing / cancelled / invalid state.
  Agents can also read the files directly and apply the same checks.
- keifu-tui refuses a symlink at the target by name and never follows
  it; the write is tmp + rename in the same directory.

## Version gate

`--select-out` lands in keifu-tui 0.13.0. Until that release is
published, the plugin's pinned npx fetch stays at 0.12.0 and the pane
passes the flag only when the installed `keifu-tui --version` is
>= 0.13.0 (semver gate; `--help` text is only a fallback for
unparsable versions); otherwise the pane opens without
selection-out, named on stderr.
The pin moves to 0.13.0 together with the release, and the gate for
the npx path comes out then.
