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

Six adapters are in, merged into one genealogy:

| Agent | Reads | Notes |
|---|---|---|
| Claude Code | `~/.claude/projects/` | session id, start, cwd |
| Opencode | `~/.local/share/opencode/opencode.db` session table | needs Node >= 22.5 (`node:sqlite`); skipped by name on older Node |
| Gemini (Antigravity CLI) | `~/.gemini/antigravity-cli/conversations/` | file names and dates only, never opened |
| Codex CLI | `~/.codex/sessions/` rollout files | only the `session_meta` line at the head |
| Copilot CLI | `~/.copilot/session-state/<id>/workspace.yaml` | id, cwd, created_at; the session name is never read out |
| Hermes | `~/.hermes/state.db` sessions table | needs Node >= 22.5; local, or remote fragment over SSH (below) |

All read structural metadata only (session id, start time, project,
parent where named) — conversation bodies and titles are never read into
the output. Most recent 50 sessions per agent by default
(`HERDR_KEIFU_LIMIT`); broken files and rows are skipped by name. With no
sessions found it falls back to a fictional sample and says so on stderr.
Web agents (ChatGPT, Gemini in the browser) keep their records on the
provider's side, not on your machine, so there is nothing local to read;
they stay out of scope. Harnesses with no local session record on the
machine (Pi, OpenClaw, Aider, …) get no adapter until a real record exists
to read; formats are never guessed.

Hermes on another machine (default off): set `HERDR_KEIFU_HERMES_SSH` to
an ssh host and the pane fetches a genealogy fragment from that machine,
merges it into the local genealogy, and deletes it on exit. The remote
machine needs this plugin checked out at `~/herdr-keifu` (override the
command with `HERDR_KEIFU_HERMES_REMOTE_CMD`); the fragment is produced
there by `node bin/gen-sessions.mjs --only hermes`, structural metadata
only. Days align via the fragment's `meta.day0`. A failed fetch is
skipped by name and the pane still opens. Without the variable, no
outbound connection is made at all.

Round-trip: the `stats` action asks the genealogy a question and prints
the answer. Returning a selected node to the agent needs a selection-out
port in keifu-tui itself, which does not exist yet; the line is drawn in
[docs/roundtrip.md](docs/roundtrip.md).

## Data

Everything stays on your machines. The genealogy JSON is written to a
temporary file with mode 600 and deleted when the pane exits; a fetched
remote fragment likewise. Nothing is uploaded anywhere. Network access
is only the optional pinned `npx` fetch of keifu-tui, and — only when
you set `HERDR_KEIFU_HERMES_SSH` — the ssh fragment fetch from your own
machine.

Configuration: environment variables win; unset ones may come from the
plugin config file, `$(herdr plugin config-dir taisukey.keifu-lineage)/config`,
as literal `KEY=VALUE` lines:

```ini
HERDR_KEIFU_HERMES_SSH=mx
```

The file is parsed against a whitelist and never executed.
`HERDR_KEIFU_HERMES_REMOTE_CMD` is env-only, because it is a command.

Hardening, briefly: inputs are bounded (head-only transcript reads,
scan counts, fragment size/node/edge caps, day and timestamp ranges),
output strings are stripped of control characters so a crafted
id/label cannot inject terminal escapes, self-edges and cycle-forming
edges are dropped by name, SQLite databases are copied to a private
temp dir and opened there (a read-only open in place would create
`-shm`/`-wal` side files), temp files are `mktemp` mode 600, and the
ssh fetch validates the host (no option injection), uses BatchMode,
and is bounded by a 20 s watchdog and an 8 MiB cap.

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
