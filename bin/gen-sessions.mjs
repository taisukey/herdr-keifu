// Generate a keifu-grammar genealogy of agent sessions.
//
// Adapter: Claude Code. Reads ~/.claude/projects/<project>/<session>.jsonl
// (override with HERDR_KEIFU_CLAUDE_DIR) and uses structural metadata only:
// sessionId, timestamp/startTime, cwd. Conversation bodies are never read
// into the output. Read-only; broken files/lines are skipped by name on
// stderr and never stop the whole run. Most recent N sessions (default 50,
// HERDR_KEIFU_LIMIT). With no real data, falls back to a fictional sample
// and says so on stderr.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const limit = Math.max(1, Number(process.env.HERDR_KEIFU_LIMIT) || 50);
const root = process.env.HERDR_KEIFU_CLAUDE_DIR
  || path.join(os.homedir(), ".claude", "projects");

function sample() {
  const sessions = [
    { id: "main", label: "main session", day: 0, group: "hub" },
    { id: "chatmap", label: "chatmap & keifu", day: 1, group: "viz" },
    { id: "tui", label: "keifu TUI", day: 2, group: "viz" },
    { id: "partline", label: "Partline", day: 1, group: "work" },
    { id: "review", label: "DS review lane", day: 3, group: "review" },
  ];
  const edges = [
    { from: "main", to: "chatmap", type: "branch", day: 1 },
    { from: "chatmap", to: "tui", type: "branch", day: 2 },
    { from: "main", to: "partline", type: "branch", day: 1 },
    { from: "chatmap", to: "review", type: "related", day: 3 },
  ];
  const events = [
    { day: 0, node: "main", text: "session started" },
    { day: 2, node: "tui", text: "keifu-tui 0.11.0 shipped" },
    { day: 3, node: "review", text: "chatmap v2.3 iPad 3 proof" },
  ];
  return { grammar: 1, nodes: sessions, edges, events };
}

// One session file -> { id, start (ms), project } or null. Only the three
// metadata fields are picked out of each line; nothing else is kept.
function readSession(file, projectDir) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); }
  catch { console.error(`herdr-keifu: skipping unreadable ${path.basename(file)}`); return null; }
  let id = null, start = null, cwd = null;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; } // broken line: skip
    if (!id && typeof d.sessionId === "string") id = d.sessionId;
    if (!cwd && typeof d.cwd === "string") cwd = d.cwd;
    const t = d.timestamp || d.startTime;
    if (start === null && t) {
      const ms = typeof t === "number" ? t : Date.parse(t);
      if (Number.isFinite(ms)) start = ms;
    }
    if (id && cwd && start !== null) break;
  }
  if (!id && start === null) {
    console.error(`herdr-keifu: skipping broken ${path.basename(file)}`);
    return null;
  }
  if (!id) id = path.basename(file, ".jsonl");
  if (start === null) {
    try { start = fs.statSync(file).mtimeMs; } catch { return null; }
  }
  const project = cwd ? path.basename(cwd) || cwd : projectDir;
  return { id, start, project };
}

function realData() {
  let dirs;
  try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()); }
  catch { return null; }
  const sessions = [];
  for (const dir of dirs) {
    let files;
    try { files = fs.readdirSync(path.join(root, dir.name)).filter((f) => f.endsWith(".jsonl")); }
    catch { console.error(`herdr-keifu: skipping unreadable project dir ${dir.name}`); continue; }
    for (const f of files) {
      const s = readSession(path.join(root, dir.name, f), dir.name);
      if (s) sessions.push(s);
    }
  }
  if (!sessions.length) return null;
  sessions.sort((a, b) => b.start - a.start);
  const kept = sessions.slice(0, limit).sort((a, b) => a.start - b.start);
  const day0 = Math.floor(kept[0].start / 86400000);
  const dayOf = (ms) => Math.floor(ms / 86400000) - day0;

  const nodes = [], edges = [], seen = new Set();
  const projects = new Map();
  for (const s of kept) {
    if (!projects.has(s.project)) {
      const pid = `project:${s.project}`;
      projects.set(s.project, pid);
      nodes.push({ id: pid, label: s.project, day: dayOf(s.start), group: s.project });
      seen.add(pid);
    }
  }
  for (const s of kept) {
    let id = s.id.slice(0, 8);
    if (seen.has(id)) id = s.id; // full id on collision
    if (seen.has(id)) { console.error(`herdr-keifu: skipping duplicate session ${id}`); continue; }
    seen.add(id);
    const date = new Date(s.start).toISOString().slice(0, 10);
    nodes.push({ id, label: `${date} ${id}`, day: dayOf(s.start), group: s.project });
    edges.push({ from: projects.get(s.project), to: id, type: "session", day: dayOf(s.start) });
  }
  return { grammar: 1, nodes, edges, events: [] };
}

const data = realData();
if (!data) console.error("herdr-keifu: no Claude Code sessions found; showing fictional sample");
process.stdout.write(JSON.stringify(data || sample(), null, 2) + "\n");
