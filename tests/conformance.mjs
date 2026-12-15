// Conformance: generated JSON must satisfy the keifu grammar contract
// (grammar: 1, no duplicate ids, no dangling edges, no cycles).
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const cleanEnv = { ...process.env };
for (const k of Object.keys(cleanEnv)) if (k.startsWith("HERDR_KEIFU_")) delete cleanEnv[k];
const out = execFileSync("node", [path.join(here, "..", "bin", "gen-sessions.mjs")],
  { encoding: "utf8", env: cleanEnv });
const data = JSON.parse(out);

assert.equal(data.grammar, 1, "grammar must be 1");
assert.ok(Array.isArray(data.nodes) && data.nodes.length > 0, "nodes present");
assert.ok(Array.isArray(data.edges), "edges present");

const ids = new Set();
for (const n of data.nodes) {
  assert.ok(n.id, "node id present");
  assert.ok(!ids.has(n.id), `duplicate id: ${n.id}`);
  ids.add(n.id);
}
for (const e of data.edges) {
  assert.ok(ids.has(e.from), `dangling edge from: ${e.from}`);
  assert.ok(ids.has(e.to), `dangling edge to: ${e.to}`);
}
// Cycle check (Kahn): every node must be removable in topological order.
const indeg = new Map([...ids].map((id) => [id, 0]));
const adj = new Map([...ids].map((id) => [id, []]));
for (const e of data.edges) { indeg.set(e.to, indeg.get(e.to) + 1); adj.get(e.from).push(e.to); }
const queue = [...ids].filter((id) => indeg.get(id) === 0);
let seen = 0;
while (queue.length) {
  const id = queue.shift(); seen++;
  for (const to of adj.get(id)) { indeg.set(to, indeg.get(to) - 1); if (indeg.get(to) === 0) queue.push(to); }
}
assert.equal(seen, ids.size, "cycle detected");

console.log(`conformance ok: ${data.nodes.length} nodes, ${data.edges.length} edges, grammar 1`);

// Adapter mode: synthetic Claude Code tree, incl. a broken file and a
// broken line; bodies must never leak into the output.
import fs from "node:fs";
import os from "node:os";
const fix = fs.mkdtempSync(path.join(os.tmpdir(), "hk-fix-"));
fs.mkdirSync(path.join(fix, "proj-a"));
fs.writeFileSync(path.join(fix, "proj-a", "a.jsonl"),
  '{"sessionId":"aaaa1111-0000","timestamp":"2026-12-10T09:00:00Z","cwd":"/home/u/proj-a","message":{"content":"SECRET"}}\nnot json\n');
fs.writeFileSync(path.join(fix, "proj-a", "broken.jsonl"), "garbage\n");
const none = path.join(fix, "none");
const isolated = {
  HERDR_KEIFU_CLAUDE_DIR: none,
  HERDR_KEIFU_OPENCODE_DB: path.join(none, "opencode.db"),
  HERDR_KEIFU_GEMINI_DIR: none,
  HERDR_KEIFU_CODEX_DIR: none,
  HERDR_KEIFU_COPILOT_DIR: none,
  HERDR_KEIFU_HERMES_DB: path.join(none, "state.db"),
  HERDR_KEIFU_REMOTE_JSON: path.join(none, "remote.json"),
};
const out2 = execFileSync("node", [path.join(here, "..", "bin", "gen-sessions.mjs")],
  { encoding: "utf8", env: { ...process.env, ...isolated, HERDR_KEIFU_CLAUDE_DIR: fix } });
assert.ok(!out2.includes("SECRET"), "conversation body leaked");
const d2 = JSON.parse(out2);
assert.equal(d2.grammar, 1);
assert.equal(d2.nodes.length, 2, "project + 1 session");
assert.equal(d2.edges.length, 1);
console.log("adapter ok: 2 nodes, 1 edge, broken file skipped, no body leak");

// Merged adapters: synthetic Opencode DB (parent edge) + Gemini dir,
// merged with the Claude fixture above into one genealogy.
const { DatabaseSync } = await import("node:sqlite").catch(() => ({}));
if (DatabaseSync) {
  const dbPath = path.join(fix, "opencode.db");
  const db = new DatabaseSync(dbPath);
  db.exec("create table session (id text, parent_id text, directory text, time_created integer, title text)");
  const ins = db.prepare("insert into session values (?, ?, ?, ?, ?)");
  ins.run("ocparent1", null, "/home/u/proj-b", Date.parse("2026-12-11T09:00:00Z"), "SECRET");
  ins.run("occhild22", "ocparent1", "/home/u/proj-b", Date.parse("2026-12-12T09:00:00Z"), "SECRET");
  ins.run(null, null, null, null, null); // broken row: skipped by name
  db.close();
  const gemDir = path.join(fix, "gemini");
  fs.mkdirSync(gemDir);
  fs.writeFileSync(path.join(gemDir, "conv-1234.db"), "not opened");
  const codexDir = path.join(fix, "codex", "2026", "12", "13");
  fs.mkdirSync(codexDir, { recursive: true });
  fs.writeFileSync(path.join(codexDir, "rollout-x.jsonl"),
    '{"timestamp":"2026-12-13T09:00:00Z","type":"session_meta","payload":{"id":"cxsession1","timestamp":"2026-12-13T09:00:00Z","cwd":"/home/u/proj-c","base_instructions":{"text":"SECRET"}}}\n' +
    '{"type":"response_item","payload":{"role":"user","content":"SECRET"}}\n');
  fs.writeFileSync(path.join(codexDir, "rollout-broken.jsonl"), "not json\n");
  const copDir = path.join(fix, "copilot", "cpsession1");
  fs.mkdirSync(copDir, { recursive: true });
  fs.writeFileSync(path.join(copDir, "workspace.yaml"),
    "id: cpsession1\ncwd: /home/u/proj-d\nname: SECRET\ncreated_at: 2026-12-14T09:00:00Z\n");
  fs.mkdirSync(path.join(fix, "copilot", "broken1"));
  const hermesDb = path.join(fix, "state.db");
  const hdb = new DatabaseSync(hermesDb);
  hdb.exec("create table sessions (id text, parent_session_id text, cwd text, started_at real, title text)");
  const hins = hdb.prepare("insert into sessions values (?, ?, ?, ?, ?)");
  hins.run("hmparent1", null, "/home/u/proj-e", Date.parse("2026-12-14T10:00:00Z") / 1000, "SECRET");
  hins.run("hmchild22", "hmparent1", "/home/u/proj-e", Date.parse("2026-12-15T10:00:00Z") / 1000, "SECRET");
  hins.run(null, null, null, null, null); // broken row: skipped by name
  hdb.close();
  const out3 = execFileSync("node", [path.join(here, "..", "bin", "gen-sessions.mjs")],
    { encoding: "utf8", env: { ...process.env, ...isolated,
      HERDR_KEIFU_CLAUDE_DIR: fix, HERDR_KEIFU_OPENCODE_DB: dbPath,
      HERDR_KEIFU_GEMINI_DIR: gemDir,
      HERDR_KEIFU_CODEX_DIR: path.join(fix, "codex"),
      HERDR_KEIFU_COPILOT_DIR: path.join(fix, "copilot"),
      HERDR_KEIFU_HERMES_DB: hermesDb } });
  assert.ok(!out3.includes("SECRET"), "opencode title leaked");
  const d3 = JSON.parse(out3);
  const groups = new Set(d3.nodes.map((n) => n.group));
  assert.ok(groups.has("claude-code") && groups.has("opencode") && groups.has("gemini")
    && groups.has("codex") && groups.has("copilot") && groups.has("hermes"),
    "all six agents present");
  assert.ok(d3.edges.some((e) => e.from === "hm-hmparent" && e.to === "hm-hmchild2"),
    "hermes parent edge");
  assert.ok(d3.edges.some((e) => e.from === "oc-ocparent" && e.to === "oc-occhild2"),
    "opencode parent edge");
  const ids3 = new Set(d3.nodes.map((n) => n.id));
  assert.equal(ids3.size, d3.nodes.length, "no duplicate ids after merge");
  for (const e of d3.edges) assert.ok(ids3.has(e.from) && ids3.has(e.to), "no dangling after merge");
  console.log(`merged ok: ${d3.nodes.length} nodes, ${d3.edges.length} edges, 6 agents, no leak`);
} else {
  console.log("merged skipped: node:sqlite unavailable");
}

// Remote fragment merge: day0 shift, duplicate id and dangling edge
// skipped by name, broken fragment skipped, --only empty fragment.
{
  const fragFile = path.join(fix, "remote.json");
  // Local fixture day0 = 2026-12-10 (claude session). Fragment day0 is
  // 2 days earlier, so its day 5 must land on local day 3.
  const fragDay0 = Math.floor(Date.parse("2026-12-08T00:00:00Z") / 86400000);
  fs.writeFileSync(fragFile, JSON.stringify({
    grammar: 1, meta: { day0: fragDay0 },
    nodes: [
      { id: "hm-remote01", label: "2026-12-13 hm-remote01", day: 5, group: "hermes" },
      { id: "cc-aaaa1111", label: "dup", day: 5, group: "hermes" },
      { id: 42, label: "broken", day: 5, group: "hermes" },
    ],
    edges: [
      { from: "project:claude-code:proj-a", to: "hm-remote01", type: "session", day: 5 },
      { from: "hm-remote01", to: "hm-missing", type: "branch", day: 5 },
    ],
    events: [],
  }));
  const out4 = execFileSync("node", [path.join(here, "..", "bin", "gen-sessions.mjs")],
    { encoding: "utf8", env: { ...process.env, ...isolated,
      HERDR_KEIFU_CLAUDE_DIR: fix, HERDR_KEIFU_REMOTE_JSON: fragFile } });
  const d4 = JSON.parse(out4);
  const remote = d4.nodes.find((n) => n.id === "hm-remote01");
  assert.ok(remote, "remote node merged");
  assert.equal(remote.day, 3, "day shifted by day0 difference");
  assert.equal(d4.nodes.filter((n) => n.id === "cc-aaaa1111").length, 1, "duplicate remote id skipped");
  assert.ok(!d4.edges.some((e) => e.to === "hm-missing"), "dangling remote edge skipped");
  assert.ok(d4.edges.some((e) => e.to === "hm-remote01" && e.day === 3), "remote edge day shifted");
  // Broken fragment: skipped by name, local data still produced.
  fs.writeFileSync(fragFile, "not json");
  const out5 = execFileSync("node", [path.join(here, "..", "bin", "gen-sessions.mjs")],
    { encoding: "utf8", env: { ...process.env, ...isolated,
      HERDR_KEIFU_CLAUDE_DIR: fix, HERDR_KEIFU_REMOTE_JSON: fragFile } });
  assert.equal(JSON.parse(out5).nodes.length, 2, "broken fragment skipped, local intact");
  // --only with no data: empty fragment, never the fictional sample.
  const out6 = execFileSync("node", [path.join(here, "..", "bin", "gen-sessions.mjs"), "--only", "hermes"],
    { encoding: "utf8", env: { ...process.env, ...isolated } });
  const d6 = JSON.parse(out6);
  assert.equal(d6.nodes.length, 0, "--only empty fragment");
  console.log("remote ok: merge, day shift, dup/dangling/broken skipped, --only empty");
}

// Hardening regressions: hostile fragment, absurd timestamps, parent
// cycles, control-character injection, WAL side files, shell config.
{
  const gen = path.join(here, "..", "bin", "gen-sessions.mjs");
  const run = (env, args = []) => execFileSync("node", [gen, ...args],
    { encoding: "utf8", env: { ...process.env, ...isolated, ...env } });

  // Hostile fragment: self-edge, cycle, absurd/negative/string days,
  // control chars in id/label, oversized id, nested meta, missing label.
  const hostile = path.join(fix, "hostile.json");
  fs.writeFileSync(hostile, JSON.stringify({
    grammar: 1, meta: { day0: 999999999 },
    nodes: [
      { id: "hm-a", label: "ok", day: 1, group: "hermes", meta: { deep: { x: "SECRET" } } },
      { id: "hm-b", day: 2, group: "hermes" },
      { id: "hm-self", label: "s", day: 1, group: "hermes" },
      { id: "hm-huge", label: "h", day: 1e15, group: "hermes" },
      { id: "hm-neg", label: "n", day: -1e9, group: "hermes" },
      { id: "hm-str", label: "s", day: "3", group: "hermes" },
      { id: "hm-\u001b[31mevil", label: "e", day: 1, group: "hermes" },
      { id: "hm-" + "x".repeat(200), label: "long", day: 1, group: "hermes" },
      { id: "hm-esc", label: "bad\u001b[2Jlabel", day: 1, group: "hermes" },
    ],
    edges: [
      { from: "hm-a", to: "hm-b", type: "branch", day: 2 },
      { from: "hm-b", to: "hm-a", type: "branch", day: 2 },
      { from: "hm-self", to: "hm-self", type: "branch", day: 1 },
      { from: "hm-a", to: "hm-esc", type: "branch", day: 1 },
    ],
    events: [],
  }));
  const outH = run({ HERDR_KEIFU_CLAUDE_DIR: fix, HERDR_KEIFU_REMOTE_JSON: hostile });
  const dH = JSON.parse(outH);
  const hIds = new Set(dH.nodes.map((n) => n.id));
  assert.ok(hIds.has("hm-a") && hIds.has("hm-b") && hIds.has("hm-esc"), "valid remote nodes kept");
  for (const bad of ["hm-huge", "hm-neg", "hm-str"]) assert.ok(!hIds.has(bad), `${bad} skipped`);
  assert.ok(![...hIds].some((i) => i.includes("\u001b") || i.length > 128), "control/long ids skipped");
  assert.ok(!outH.includes("\u001b"), "no terminal escapes in output");
  assert.ok(!outH.includes("SECRET"), "fragment meta not carried over");
  assert.ok(!dH.edges.some((e) => e.from === e.to), "self-edge dropped");
  assert.ok(!(dH.edges.some((e) => e.from === "hm-a" && e.to === "hm-b")
    && dH.edges.some((e) => e.from === "hm-b" && e.to === "hm-a")), "cycle broken");
  const escNode = dH.nodes.find((n) => n.id === "hm-esc");
  assert.equal(escNode.label, "bad[2Jlabel", "label sanitised");
  assert.equal(dH.nodes.find((n) => n.id === "hm-b").label, "hm-b", "missing label defaults to id");
  assert.ok(dH.edges.some((e) => e.from === "hm-a" && e.to === "hm-esc"),
    "valid edge below a cycle survives pruning");

  // Oversized fragment: node count cap refuses the whole fragment.
  const big = path.join(fix, "big.json");
  fs.writeFileSync(big, JSON.stringify({ grammar: 1,
    nodes: Array.from({ length: 5001 }, (_, i) => ({ id: `hm-${i}`, label: "x", day: 0, group: "h" })),
    edges: [], events: [] }));
  const dBig = JSON.parse(run({ HERDR_KEIFU_CLAUDE_DIR: fix, HERDR_KEIFU_REMOTE_JSON: big }));
  assert.equal(dBig.nodes.length, 2, "oversized fragment refused, local intact");

  if (DatabaseSync) {
    // Absurd timestamps and parent cycle / self-parent in a DB adapter.
    const cycDb = path.join(fix, "cycle.db");
    const cdb = new DatabaseSync(cycDb);
    cdb.exec("create table sessions (id text, parent_session_id text, cwd text, started_at real, title text)");
    const cins = cdb.prepare("insert into sessions values (?, ?, ?, ?, ?)");
    cins.run("cyc-a", "cyc-b", "/home/u/proj-f", Date.parse("2026-12-14T10:00:00Z") / 1000, "SECRET");
    cins.run("cyc-b", "cyc-a", "/home/u/proj-f", Date.parse("2026-12-15T10:00:00Z") / 1000, "SECRET");
    cins.run("self-p", "self-p", "/home/u/proj-f", Date.parse("2026-12-15T11:00:00Z") / 1000, "SECRET");
    cins.run("huge-t", null, "/home/u/proj-f", 1e20, "SECRET");
    cins.run("neg-t", null, "/home/u/proj-f", -5000, "SECRET");
    cdb.close();
    const outC = run({ HERDR_KEIFU_HERMES_DB: cycDb }, ["--only", "hermes"]);
    const dC = JSON.parse(outC);
    assert.ok(!outC.includes("SECRET"), "cycle fixture title leaked");
    assert.equal(dC.nodes.filter((n) => n.group === "hermes" && !n.id.startsWith("project:")).length, 3,
      "absurd timestamps skipped, no crash");
    assert.ok(!dC.edges.some((e) => e.from === e.to), "self-parent not a self-edge");
    assert.ok(!(dC.edges.some((e) => e.from === "hm-cyc-a" && e.to === "hm-cyc-b")
      && dC.edges.some((e) => e.from === "hm-cyc-b" && e.to === "hm-cyc-a")), "parent cycle broken");

    // WAL database: generator must not create -shm/-wal beside source.
    const walDir = path.join(fix, "wal");
    fs.mkdirSync(walDir);
    const walDb = path.join(walDir, "state.db");
    const wdb = new DatabaseSync(walDb);
    wdb.exec("PRAGMA journal_mode=WAL");
    wdb.exec("create table sessions (id text, parent_session_id text, cwd text, started_at real, title text)");
    wdb.prepare("insert into sessions values (?, ?, ?, ?, ?)")
      .run("wal-1", null, "/home/u/proj-g", Date.parse("2026-12-15T10:00:00Z") / 1000, "SECRET");
    wdb.close();
    const before = fs.readdirSync(walDir).sort();
    const outW = run({ HERDR_KEIFU_HERMES_DB: walDb }, ["--only", "hermes"]);
    assert.ok(JSON.parse(outW).nodes.some((n) => n.id === "hm-wal-1"), "WAL row read via copy");
    assert.deepEqual(fs.readdirSync(walDir).sort(), before, "no -shm/-wal created beside source DB");
  }

  // Control characters in a Claude cwd must not reach the output.
  const escDir = path.join(fix, "esc-proj");
  fs.mkdirSync(escDir);
  fs.writeFileSync(path.join(escDir, "e.jsonl"),
    JSON.stringify({ sessionId: "esc11111", timestamp: "2026-12-10T09:00:00Z",
      cwd: "/home/u/proj\u001b[31mred", message: { content: "SECRET" } }) + "\n");
  const outE = run({ HERDR_KEIFU_CLAUDE_DIR: fix });
  assert.ok(!outE.includes("\u001b"), "cwd escape stripped");
  console.log("hardening ok: hostile fragment, cycles, timestamps, WAL, escapes");
}

// Shell entrypoints: config file parsing, host injection refusal,
// mktemp cleanup. ssh and keifu-tui are stubbed on PATH.
{
  const shFix = fs.mkdtempSync(path.join(os.tmpdir(), "hk-sh-"));
  const stubBin = path.join(shFix, "bin");
  const cfgDir = path.join(shFix, "config");
  fs.mkdirSync(stubBin); fs.mkdirSync(cfgDir);
  const marker = path.join(shFix, "ssh-called");
  fs.writeFileSync(path.join(stubBin, "ssh"),
    `#!/bin/sh\ntouch "${marker}"\nprintf '%s' '{"grammar":1,"meta":{"day0":0},"nodes":[{"id":"hm-stub1","label":"s","day":0,"group":"hermes"}],"edges":[],"events":[]}'\n`,
    { mode: 0o755 });
  fs.writeFileSync(path.join(stubBin, "keifu-tui"),
    '#!/bin/sh\ncat "$1"\n', { mode: 0o755 });
  const entry = path.join(here, "..", "bin", "open-keifu.sh");
  const shEnv = { ...process.env, ...isolated,
    PATH: `${stubBin}:${process.env.PATH}`,
    HERDR_PLUGIN_CONFIG_DIR: cfgDir, TMPDIR: shFix };
  delete shEnv.HERDR_KEIFU_HERMES_SSH;

  // Config supplies the host; fragment merges; temp files cleaned up.
  fs.writeFileSync(path.join(cfgDir, "config"),
    "# comment\nHERDR_KEIFU_HERMES_SSH=fakehost\nHERDR_KEIFU_HERMES_REMOTE_CMD=touch " + marker + ".cmd\nEVIL=$(touch " + marker + ".evil)\n");
  const outS = execFileSync("sh", [entry], { encoding: "utf8", env: shEnv });
  assert.ok(JSON.parse(outS).nodes.some((n) => n.id === "hm-stub1"), "config host fetched and merged");
  assert.ok(fs.existsSync(marker), "ssh stub called");
  assert.ok(!fs.existsSync(marker + ".evil"), "config value never evaluated");
  assert.ok(!fs.readdirSync(shFix).some((f) => f.startsWith("keifu-")), "temp files cleaned up");

  // Host option injection via config: refused, ssh never called.
  fs.rmSync(marker);
  fs.writeFileSync(path.join(cfgDir, "config"),
    "HERDR_KEIFU_HERMES_SSH=-oProxyCommand=touch " + marker + "\n");
  execFileSync("sh", [entry], { encoding: "utf8", env: shEnv });
  assert.ok(!fs.existsSync(marker), "ssh option injection refused");

  // Environment wins over config.
  fs.writeFileSync(path.join(cfgDir, "config"), "HERDR_KEIFU_HERMES_SSH=-bad\n");
  const outS2 = execFileSync("sh", [entry],
    { encoding: "utf8", env: { ...shEnv, HERDR_KEIFU_HERMES_SSH: "fakehost" } });
  assert.ok(JSON.parse(outS2).nodes.some((n) => n.id === "hm-stub1"), "env wins over config");
  console.log("shell ok: config whitelist, injection refused, temp cleanup");
}
