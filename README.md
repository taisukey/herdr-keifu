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
| Gemini (Antigravity CLI) | `~/.gemini/antigravity-cli/conversations/` | experimental: file names and dates only, never opened; format verified on one machine |
| Codex CLI | `~/.codex/sessions/` rollout files | only the `session_meta` line at the head |
| Copilot CLI | `~/.copilot/session-state/<id>/workspace.yaml` | id, cwd, created_at; the session name is never picked out or kept |
| Hermes | `~/.hermes/state.db` sessions table | needs Node >= 22.5; local, or remote fragment over SSH (below) |

All pick out structural metadata only (session id, start time, project,
parent where named). Transcript files are scanned head-only for those
fields; conversation bodies and titles are never kept or written to the
output. Most recent 50 sessions per agent by default
(`HERDR_KEIFU_LIMIT`); when that cap (or any scan/fetch cap) cuts the
genealogy, the truncation is named on stderr. Broken files and rows are
skipped by name. Session starts outside 1990–2100 are treated as broken
records: 1990 predates every agent harness, and the upper bound catches
seconds/milliseconds confusion in record timestamps. With no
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
outbound connection is made at all. Your ssh config still resolves the
host alias (HostName/User/IdentityFile), but command-executing config
is disabled for the fetch: ProxyCommand/ProxyJump, LocalCommand, and
forwarding are explicitly turned off, so a config entry cannot turn a
fragment fetch into running a local command. Host keys are checked
against your `known_hosts` as usual; with BatchMode an unknown or
changed key fails the fetch by name instead of prompting.

Round-trip: the `stats` action asks the genealogy a question and prints
the answer, and the pane hands the chosen node back as a file. With
keifu-tui >= 0.13.0 installed, quitting the pane with `q` writes the
selected node as one line of JSON
(`{"schema":1,"selected":"<id>","node":{...}}`, mode 600) to a
per-instance `selected.<nonce>.json` in the plugin config dir, so
parallel panes never overwrite each other; at startup any existing
target is removed (no file = no selection yet, even after SIGKILL),
and Ctrl-C writes an explicit `{"schema":1,"selected":null}` so a
stale selection is never mistaken for a fresh one. Set
`HERDR_KEIFU_SELECT_OUT` (environment or plugin config file) to
choose one exact path, or to `off` to disable. The `selected`
action validates and prints the newest selection (or names the
missing / cancelled / invalid state). Until keifu-tui 0.13.0 is published, the pinned npx
fetch stays at 0.12.0 and the pane opens without selection-out, named
on stderr; the pin moves to 0.13.0 together with that release. See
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

Hardening, briefly: inputs are bounded (head-only transcript scans,
scan counts, fragment size/node/edge caps and a nesting-depth cap, day
and timestamp ranges), output strings pass a character whitelist
(letters, marks, numbers, punctuation, symbols, spaces) so a crafted
id/label cannot inject terminal escapes, self-edges and cycle-forming
edges are dropped by name, and output order is deterministic (same
input, byte-identical JSON). SQLite databases are copied (with their
`-wal`) to a private temp dir and opened there: a read-only open in
place would create `-shm`/`-wal` side files beside the source, and the
`node:sqlite` backup API needs that in-place open. The copy is checked
for a WAL that moved mid-copy (retried, then named on stderr if the
database stays busy, so recent sessions never vanish quietly) and must
pass `PRAGMA quick_check`. Temp files are `mktemp` mode 600, and the
ssh fetch validates the host (no option injection), uses BatchMode,
disables proxy/local commands and forwarding, and is bounded by a 20 s
watchdog and an 8 MiB cap.

## Try without herdr

```sh
node bin/gen-sessions.mjs > /tmp/lineage.json
npx -y @taisukey/keifu-tui@0.12.0 /tmp/lineage.json --print
node tests/conformance.mjs
```

## What it does not do

- No build or startup hooks; nothing runs at install time.
- No conversation bodies or titles kept or output; structural metadata
  only. No write-back to agents, no network calls beyond the optional
  pinned fetch and the opt-in ssh fragment fetch.
- No screen driving: it shows lineage, it does not operate your session.

MIT. See [LICENSE](LICENSE). 日本語版は [README.ja.md](README.ja.md)。
