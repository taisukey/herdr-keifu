# herdr-keifu

<p align="center"><img src="assets/icon.png" alt="herdr-keifu icon" width="88"></p>

<p align="center">
  <a href="https://deepwiki.com/taisukey/herdr-keifu"><img src="https://devin.ai/assets/askdeepwiki.png" alt="Ask DeepWiki" height="20"></a>
</p>

A herdr plugin that opens the genealogy of your agent sessions in
[keifu-tui](https://www.npmjs.com/package/@taisukey/keifu-tui), in a herdr
pane.

One grammar. Many small tools. The data passes between them unchanged.

Its seat: checking lineage inside the terminal you already work in.
It draws; it does not drive your agents.

## Requirements

- herdr >= 0.9.0
- Node >= 18 on `PATH` (the generator and keifu-tui both run on Node)
- keifu-tui:
  - If `keifu-tui` is not on `PATH`, the plugin fetches the pinned
    `@taisukey/keifu-tui@0.14.0` via `npx`, and says so on stderr.
  - Set `HERDR_KEIFU_NO_FETCH=1` to refuse the fetch and install it yourself.

## Install

```sh
herdr plugin install taisukey/herdr-keifu
herdr plugin list
```

- Read `herdr-plugin.toml` before installing, as with any herdr plugin.
- The manifest declares actions and panes only.
- No build hook, no startup hook: nothing runs at install time.

## Use

Open the "keifu lineage" pane, or bind the action in
`~/.config/herdr/config.toml`:

```toml
[[keys.command]]
key = "prefix+alt+k"
command = "taisukey.keifu-lineage.open"
```

Inside the pane, keifu-tui keys apply:

- Arrows move, Enter re-roots.
- `/` searches, `?` shows help, `q` quits.

## Status

Six adapters are in, merged into one genealogy:

| Agent | Reads | Notes |
|---|---|---|
| Claude Code | `~/.claude/projects/` | session id, start, cwd |
| Opencode | `~/.local/share/opencode/opencode.db` session table | needs Node >= 22.5 (`node:sqlite`); skipped by name on older Node |
| Gemini (Antigravity CLI) | `~/.gemini/antigravity-cli/conversations/` | experimental: file names and dates only, never opened; format verified on one machine |
| Codex CLI | `~/.codex/sessions/` rollout files | only the `session_meta` line at the head |
| Copilot CLI | `~/.copilot/session-state/<id>/workspace.yaml` | id, cwd, created_at; the session name is never picked out or kept |
| Hermes | `~/.hermes/state.db` sessions table | needs Node >= 22.5; local, or remote fragment over SSH (below) |

### What every adapter picks out

- Structural metadata only: session id, start time, project, and parent
  where named.
- Transcript files are scanned head-only, for those fields.
- Conversation bodies and titles are never kept, and never written to
  the output.

### Limits and broken records

- Most recent 50 sessions per agent by default (`HERDR_KEIFU_LIMIT`).
- When a cap cuts the genealogy — that cap, or any scan/fetch cap —
  the truncation is named on stderr.
- Broken files and rows are skipped by name.
- Session starts outside 1990–2100 count as broken records:
  - 1990 predates every agent harness.
  - The upper bound catches seconds/milliseconds confusion in
    record timestamps.
- No sessions found: it falls back to a fictional sample, and says so
  on stderr.

### Out of scope

- Web agents (ChatGPT, Gemini in the browser):
  - Their records stay on the provider's side, not on your machine.
  - There is nothing local to read, so they stay out of scope.
- Harnesses with no local session record on the machine
  (Pi, OpenClaw, Aider, …):
  - No adapter until a real record exists to read.
  - Formats are never guessed.

### Hermes on another machine (default off)

- Set `HERDR_KEIFU_HERMES_SSH` to an ssh host, and the pane:
  - fetches a genealogy fragment from that machine,
  - merges it into the local genealogy,
  - deletes it on exit.
- The remote machine needs this plugin checked out at `~/herdr-keifu`.
  - Override the command with `HERDR_KEIFU_HERMES_REMOTE_CMD`.
  - The fragment is produced there by
    `node bin/gen-sessions.mjs --only hermes`, structural metadata only.
- Days align via the fragment's `meta.day0`.
- A failed fetch is skipped by name; the pane still opens.
- Without the variable, no outbound connection is made at all.

SSH safety for the fetch:

- Your ssh config still resolves the host alias
  (HostName/User/IdentityFile).
- Command-executing config is disabled for the fetch:
  - ProxyCommand/ProxyJump, LocalCommand, and forwarding are
    explicitly turned off.
  - A config entry cannot turn a fragment fetch into running a
    local command.
- Host keys are checked against your `known_hosts`, as usual.
- With BatchMode, an unknown or changed key fails the fetch by name
  instead of prompting.

### Round-trip

Two directions:

- The `stats` action asks the genealogy a question and prints the answer.
- The pane hands the chosen node back as a file.

Selection-out, with keifu-tui >= 0.13.0 installed:

- Quitting the pane with `q` writes the selected node as one line of
  JSON: `{"schema":1,"selected":"<id>","node":{...}}`, mode 600.
- The file is a per-instance `selected.<nonce>.json` in the plugin
  config dir, so parallel panes never overwrite each other.
- At startup, any existing target is removed:
  - No file means no selection yet, even after SIGKILL.
- Ctrl-C writes an explicit `{"schema":1,"selected":null}`:
  - A stale selection is never mistaken for a fresh one.
- Set `HERDR_KEIFU_SELECT_OUT` (environment or plugin config file):
  - to one exact path, to choose where it lands, or
  - to `off`, to disable it.
- The `selected` action validates and prints the newest selection.
  - Missing, cancelled, and invalid states are named, not hidden.

Version notes:

- The pinned npx fetch is 0.14.0, so selection-out works on that path.
- An installed older keifu-tui opens the pane without it, named on stderr.
- Details: [docs/roundtrip.md](docs/roundtrip.md).

## Data

- Everything stays on your machines. Nothing is uploaded anywhere.
- The genealogy JSON goes to a temporary file, mode 600.
  - It is deleted when the pane exits.
  - A fetched remote fragment is handled the same way.
- Network access is only:
  - the optional pinned `npx` fetch of keifu-tui, and
  - only when you set `HERDR_KEIFU_HERMES_SSH`, the ssh fragment
    fetch from your own machine.

### Configuration

- Environment variables win.
- Unset ones may come from the plugin config file:
  `$(herdr plugin config-dir taisukey.keifu-lineage)/config`
- The file holds literal `KEY=VALUE` lines:

```ini
HERDR_KEIFU_HERMES_SSH=mx
```

- It is parsed against a whitelist, and never executed.
- `HERDR_KEIFU_HERMES_REMOTE_CMD` is env-only, because it is a command.

### Hardening, briefly

Inputs and output:

- Inputs are bounded:
  - head-only transcript scans and scan counts,
  - fragment size, node, and edge caps, plus a nesting-depth cap,
  - day and timestamp ranges.
- Output strings pass a character whitelist
  (letters, marks, numbers, punctuation, symbols, spaces):
  - A crafted id/label cannot inject terminal escapes.
- Self-edges and cycle-forming edges are dropped by name.
- Output order is deterministic: same input, byte-identical JSON.

SQLite databases:

- They are copied, with their `-wal`, to a private temp dir, and
  opened there. Why:
  - A read-only open in place would create `-shm`/`-wal` side files
    beside the source.
  - The `node:sqlite` backup API needs that in-place open.
- The copy is checked for a WAL that moved mid-copy:
  - It retries first.
  - If the database stays busy, that is named on stderr, so recent
    sessions never vanish quietly.
- The copy must pass `PRAGMA quick_check`.

Temp files and ssh:

- Temp files are `mktemp`, mode 600.
- The ssh fetch:
  - validates the host (no option injection),
  - uses BatchMode,
  - disables proxy/local commands and forwarding,
  - is bounded by a 20 s watchdog and an 8 MiB cap.

## Try without herdr

```sh
node bin/gen-sessions.mjs > /tmp/lineage.json
npx -y @taisukey/keifu-tui@0.14.0 /tmp/lineage.json --print
node tests/conformance.mjs
```

## What it does not do

- No build or startup hooks; nothing runs at install time.
- No conversation bodies or titles kept or output; structural
  metadata only.
- No write-back to agents.
- No network calls beyond the optional pinned fetch and the opt-in
  ssh fragment fetch.
- No screen driving: it shows lineage, it does not operate your session.

## The family

One grammar, a renderer for each role:

- [keifu](https://github.com/taisukey/keifu) — 2D in the browser, to read
- [keifu-3d](https://github.com/taisukey/keifu-3d) — 3D, to look at
- [keifu-tui](https://github.com/taisukey/keifu-tui) — the terminal, to check from a shell
- [keifu-mcp](https://github.com/taisukey/keifu-mcp) — MCP, for agents to ask the lineage
- [keifu-balloon](https://github.com/taisukey/keifu-balloon) — the expression layer, to play back
- [keifu-quicklook](https://github.com/taisukey/keifu-quicklook) — Quick Look in Finder, to glance
- herdr-keifu — herdr plugin, session lineage in a pane ([marketplace](https://herdr.dev/tui/plugins/)) (this repo)
- [ohgi](https://github.com/taisukey/ohgi) — sunburst / icicle views of the same trees
- [holon](https://github.com/taisukey/holon) — tree exploration where every part can become the whole
- [chatmap](https://github.com/taisukey/chatmap) — a skill that maps chat threads
- The grammar itself: [keifu grammar 1](https://taisukey.github.io/keifu/grammar.md) — the spec in words, with the JSON Schema and the conformance guide.
- Converters: [the converter contract](https://taisukey.github.io/keifu/converters.md) — the promises every converter in the family keeps, and the pair fixture that checks them.


MIT. See [LICENSE](LICENSE). 日本語版は [README.ja.md](README.ja.md)。

Maintained by [Studio Tico](https://studiotico.com/).
