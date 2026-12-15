// Generate a keifu-grammar genealogy of agent sessions.
//
// Adapters (structural metadata only; conversation bodies are never read
// into the output; everything is read-only):
// - Claude Code: ~/.claude/projects/<project>/<session>.jsonl
//   (HERDR_KEIFU_CLAUDE_DIR). Picks sessionId, timestamp/startTime, cwd.
// - Opencode: ~/.local/share/opencode/opencode.db, session table
//   (HERDR_KEIFU_OPENCODE_DB). Picks id, parent_id, directory,
//   time_created. Needs node:sqlite (Node >= 22.5); without it the
//   adapter is skipped by name on stderr.
// - Gemini (Antigravity CLI): ~/.gemini/antigravity-cli/conversations/*.db
//   (HERDR_KEIFU_GEMINI_DIR). One file per conversation; only the file
//   name (conversation id) and mtime are used, the DB is never opened.
// Codex CLI has no adapter yet. Web agents keep no local transcript, so
// there is nothing local to read; they stay out of scope.
//
// All found agents merge into one genealogy: project -> session edges
// (parent session -> session where the record names a parent), group is
// the agent name, day is relative days from the earliest kept session.
// Most recent N sessions per agent (default 50, HERDR_KEIFU_LIMIT). Broken
// files/lines/rows are skipped by name on stderr and never stop the run.
// With no real data at all, falls back to a fictional sample and says so.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const limit = Math.max(1, Number(process.env.HERDR_KEIFU_LIMIT) || 50);
const home = os.homedir();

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

// --- Claude Code -------------------------------------------------------
// One session file -> { agent, id, start (ms), project } or null.
function claudeSession(file, projectDir) {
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
  return { agent: "claude-code", id, start, project, parentId: null };
}

function claudeSessions() {
  const root = process.env.HERDR_KEIFU_CLAUDE_DIR
    || path.join(home, ".claude", "projects");
  let dirs;
  try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()); }
  catch { return []; }
  const out = [];
  for (const dir of dirs) {
    let files;
    try { files = fs.readdirSync(path.join(root, dir.name)).filter((f) => f.endsWith(".jsonl")); }
    catch { console.error(`herdr-keifu: skipping unreadable project dir ${dir.name}`); continue; }
    for (const f of files) {
      const s = claudeSession(path.join(root, dir.name, f), dir.name);
      if (s) out.push(s);
    }
  }
  return out;
}

// --- Opencode ----------------------------------------------------------
// session_v2 when present (it is the fuller table), else session.
function opencodeSessions() {
  const dbPath = process.env.HERDR_KEIFU_OPENCODE_DB
    || path.join(home, ".local", "share", "opencode", "opencode.db");
  if (!fs.existsSync(dbPath)) return [];
  let DatabaseSync;
  try { ({ DatabaseSync } = createRequire(import.meta.url)("node:sqlite")); }
  catch {
    console.error("herdr-keifu: skipping opencode (node:sqlite needs Node >= 22.5)");
    return [];
  }
  let rows;
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const tables = new Set(db.prepare(
      "select name from sqlite_master where type = 'table'").all().map((r) => r.name));
    const table = tables.has("session_v2") ? "session_v2"
      : tables.has("session") ? "session" : null;
    if (!table) { db.close(); console.error("herdr-keifu: skipping opencode (no session table)"); return []; }
    rows = db.prepare(
      `select id, parent_id, directory, time_created from "${table}"`).all();
    db.close();
  } catch (e) {
    console.error(`herdr-keifu: skipping opencode (${e.code || e.message})`);
    return [];
  }
  const out = [];
  for (const r of rows) {
    const start = Number(r.time_created);
    if (typeof r.id !== "string" || !Number.isFinite(start)) {
      console.error("herdr-keifu: skipping broken opencode session row");
      continue;
    }
    const project = typeof r.directory === "string" && r.directory
      ? path.basename(r.directory) || r.directory : "opencode";
    out.push({
      agent: "opencode", id: r.id, start, project,
      parentId: typeof r.parent_id === "string" ? r.parent_id : null,
    });
  }
  return out;
}

// --- Gemini (Antigravity CLI) ------------------------------------------
// One .db file per conversation. Name and mtime only; never opened.
function geminiSessions() {
  const root = process.env.HERDR_KEIFU_GEMINI_DIR
    || path.join(home, ".gemini", "antigravity-cli", "conversations");
  let files;
  try { files = fs.readdirSync(root).filter((f) => f.endsWith(".db")); }
  catch { return []; }
  const out = [];
  for (const f of files) {
    let start;
    try { start = fs.statSync(path.join(root, f)).mtimeMs; }
    catch { console.error(`herdr-keifu: skipping unreadable ${f}`); continue; }
    out.push({
      agent: "gemini", id: path.basename(f, ".db"), start,
      project: "antigravity-cli", parentId: null,
    });
  }
  return out;
}

// --- Merge -------------------------------------------------------------
const PREFIX = { "claude-code": "cc", opencode: "oc", gemini: "gm" };

function realData() {
  const sessions = [...claudeSessions(), ...opencodeSessions(), ...geminiSessions()];
  if (!sessions.length) return null;
  // Limit per agent, so one busy agent cannot push the others out.
  const byAgent = new Map();
  for (const s of sessions) {
    if (!byAgent.has(s.agent)) byAgent.set(s.agent, []);
    byAgent.get(s.agent).push(s);
  }
  const kept = [...byAgent.values()]
    .flatMap((list) => list.sort((a, b) => b.start - a.start).slice(0, limit))
    .sort((a, b) => a.start - b.start);
  const day0 = Math.floor(kept[0].start / 86400000);
  const dayOf = (ms) => Math.floor(ms / 86400000) - day0;

  const nodes = [], edges = [], seen = new Set(), nodeIdOf = new Map();
  const projects = new Map();
  for (const s of kept) {
    const key = `${s.agent}:${s.project}`;
    if (!projects.has(key)) {
      const pid = `project:${key}`;
      projects.set(key, pid);
      nodes.push({ id: pid, label: `${s.agent}/${s.project}`, day: dayOf(s.start), group: s.agent });
      seen.add(pid);
    }
  }
  for (const s of kept) {
    let id = `${PREFIX[s.agent]}-${s.id.slice(0, 8)}`;
    if (seen.has(id)) id = `${PREFIX[s.agent]}-${s.id}`;
    if (seen.has(id)) { console.error(`herdr-keifu: skipping duplicate session ${id}`); continue; }
    seen.add(id);
    nodeIdOf.set(`${s.agent}:${s.id}`, id);
    const date = new Date(s.start).toISOString().slice(0, 10);
    nodes.push({ id, label: `${date} ${id}`, day: dayOf(s.start), group: s.agent });
    s.nodeId = id;
  }
  for (const s of kept) {
    if (!s.nodeId) continue;
    const parent = s.parentId ? nodeIdOf.get(`${s.agent}:${s.parentId}`) : null;
    edges.push({
      from: parent || projects.get(`${s.agent}:${s.project}`),
      to: s.nodeId, type: parent ? "branch" : "session", day: dayOf(s.start),
    });
  }
  const counts = {};
  for (const s of kept) if (s.nodeId) counts[s.agent] = (counts[s.agent] || 0) + 1;
  console.error("herdr-keifu: sessions by agent: " +
    Object.entries(counts).map(([a, n]) => `${a} ${n}`).join(", "));
  return { grammar: 1, nodes, edges, events: [] };
}

const data = realData();
if (!data) console.error("herdr-keifu: no agent sessions found; showing fictional sample");
process.stdout.write(JSON.stringify(data || sample(), null, 2) + "\n");
