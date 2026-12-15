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
const out2 = execFileSync("node", [path.join(here, "..", "bin", "gen-sessions.mjs")],
  { encoding: "utf8", env: { ...process.env, HERDR_KEIFU_CLAUDE_DIR: fix } });
assert.ok(!out2.includes("SECRET"), "conversation body leaked");
const d2 = JSON.parse(out2);
assert.equal(d2.grammar, 1);
assert.equal(d2.nodes.length, 2, "project + 1 session");
assert.equal(d2.edges.length, 1);
console.log("adapter ok: 2 nodes, 1 edge, broken file skipped, no body leak");
