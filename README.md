# herdr-keifu

A herdr plugin that opens the genealogy of your agent sessions in
[keifu-tui](https://www.npmjs.com/package/@taisukey/keifu-tui), in a herdr
pane. One grammar. Many small tools. The data passes between them unchanged.

Its seat: checking lineage inside the terminal you already work in. It draws;
it does not drive your agents.

## Requirements

- herdr >= 0.9.0
- Node >= 18 on `PATH` (the generator and keifu-tui both run on Node)
- keifu-tui: if `keifu-tui` is not on `PATH`, the plugin fetches the pinned
  `@taisukey/keifu-tui@0.12.0` via `npx` and says so on stderr. Set
  `HERDR_KEIFU_NO_FETCH=1` to refuse the fetch and install it yourself.

## Install

```sh
herdr plugin install taisukey/herdr-keifu
herdr plugin list
```

Read `herdr-plugin.toml` before installing, as with any herdr plugin. This
manifest declares actions and panes only: no build hook, no startup hook,
nothing runs at install time.

## Use

Open the "keifu lineage" pane, or bind the action in `~/.config/herdr/config.toml`:

```toml
[[keys.command]]
key = "prefix+alt+k"
command = "taisukey.keifu-lineage.open"
```

Inside the pane, keifu-tui keys apply: arrows move, Enter re-roots,
`/` searches, `?` shows help, `q` quits.

## Status, honestly

Four adapters are in, merged into one genealogy. Claude Code reads
`~/.claude/projects/`; Opencode reads the session table of
`~/.local/share/opencode/opencode.db` (needs Node >= 22.5 for
`node:sqlite`; on older Node it is skipped by name); Gemini (Antigravity
CLI) reads the conversation file names and dates under
`~/.gemini/antigravity-cli/conversations/` without opening them. All read
structural metadata only (session id, start time, project) — conversation
bodies are never read into the output. Most recent 50 sessions per agent by
default (`HERDR_KEIFU_LIMIT`); broken files and rows are skipped by name.
With no sessions found it falls back to a fictional sample and says so on
stderr. Codex CLI reads only the `session_meta` line at the head of each
rollout file under `~/.codex/sessions/`. Web agents (ChatGPT, Gemini
in the browser) keep their records on the provider's side, not on your
machine, so there is nothing local to read; they stay out of scope.

Round-trip: the `stats` action asks the genealogy a question and prints
the answer. Returning a selected node to the agent needs a selection-out
port in keifu-tui itself, which does not exist yet; the line is drawn in
[docs/roundtrip.md](docs/roundtrip.md).

## Data

Everything stays on your machine. The genealogy JSON is written to a
temporary file with mode 600 and deleted when the pane exits. Nothing is
uploaded anywhere. The only network access is the optional pinned `npx`
fetch of keifu-tui described above.

## Try without herdr

```sh
node bin/gen-sessions.mjs > /tmp/lineage.json
npx -y @taisukey/keifu-tui@0.12.0 /tmp/lineage.json --print
node tests/conformance.mjs
```

## What it does not do

- No build or startup hooks; nothing runs at install time.
- No conversation bodies read, metadata only. No write-back to agents,
  no network calls
  beyond the optional pinned fetch.
- No screen driving: it shows lineage, it does not operate your session.

MIT. See [LICENSE](LICENSE). 日本語版は [README.ja.md](README.ja.md)。
