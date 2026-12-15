// Conformance: generated JSON must satisfy the keifu grammar contract
// (grammar: 1, no duplicate ids, no dangling edges, no cycles).
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = execFileSync("node", [path.join(here, "..", "bin", "gen-sessions.mjs")], { encoding: "utf8" });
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
