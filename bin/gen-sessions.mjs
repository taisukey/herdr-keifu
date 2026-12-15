// Generate a keifu-grammar genealogy of agent sessions.
//
// Adapters (structural metadata only; conversation bodies and titles
// are never kept or written to the output — files are scanned head-only
// and only the metadata fields named below are picked out; everything
// is read-only):
// - Claude Code: ~/.claude/projects/<project>/<session>.jsonl
//   (HERDR_KEIFU_CLAUDE_DIR). Picks sessionId, timestamp/startTime, cwd.
//   Only the head of each file is read (1 MiB / 2000 lines at most).
// - Opencode: ~/.local/share/opencode/opencode.db, session table
//   (HERDR_KEIFU_OPENCODE_DB). Picks id, parent_id, directory,
//   time_created. Needs node:sqlite (Node >= 22.5); without it the
//   adapter is skipped by name on stderr.
// - Gemini (Antigravity CLI): ~/.gemini/antigravity-cli/conversations/*.db
//   (HERDR_KEIFU_GEMINI_DIR). One file per conversation; only the file
//   name (conversation id) and mtime are used, the DB is never opened.
// - Codex CLI: ~/.codex/sessions/<yyyy>/<mm>/<dd>/rollout-*.jsonl
//   (HERDR_KEIFU_CODEX_DIR). Reads only the session_meta line near the
//   head of each file: id, timestamp, cwd, parent_thread_id when named.
// - Copilot CLI: ~/.copilot/session-state/<id>/workspace.yaml
//   (HERDR_KEIFU_COPILOT_DIR). Picks id, cwd, created_at only; the
//   session name in that file is never picked out or kept.
// - Hermes: ~/.hermes/state.db, sessions table
//   (HERDR_KEIFU_HERMES_DB). Picks id, parent_session_id, cwd,
//   started_at. Needs node:sqlite (Node >= 22.5), skipped by name
//   without it. Local file only by itself; another machine's Hermes
//   record joins via a remote fragment (below), fetched over SSH by
//   open-keifu.sh only when HERDR_KEIFU_HERMES_SSH is set (default off).
// SQLite files are never opened in place: even a read-only open of a
// WAL database creates -shm/-wal side files beside the source
// (measured), and the node:sqlite backup API needs that in-place open,
// so the DB and its -wal are copied to a private temp dir, opened
// there, and deleted. Copy race: a writer checkpointing between the
// two copies could pair a new DB with a stale -wal and silently drop
// the most recent sessions, so the -wal size/mtime are checked across
// the copy and the copy is retried while they move; if the database
// stays busy, that is named on stderr instead of dropping quietly.
// The copy also passes PRAGMA quick_check before rows are read.
// Remote fragment: HERDR_KEIFU_REMOTE_JSON points at a keifu-grammar
// JSON fragment (nodes/edges, e.g. produced on the other machine by
// `node bin/gen-sessions.mjs --only hermes`). It merges into the local
// genealogy; duplicate ids and dangling edges are skipped by name, a
// missing or broken fragment is skipped by name and never stops the
// run. Day alignment: fragments carry meta.day0 (epoch day of day 0),
// and node/edge days shift by the difference. A fragment without
// meta.day0 merges with its relative days unchanged, and says so.
// Web agents keep no local transcript, so there is nothing local to
// read; they stay out of scope.
//
// Hardening: every input is bounded (file sizes, scan counts, fragment
// node/edge counts, day and timestamp ranges) and every string that
// reaches the output is stripped of control characters, so a crafted
// id/label/project name cannot inject terminal escapes into the pane.
// Self-edges and cycle-forming edges are dropped by name; the output
// is always a DAG. Broken files/lines/rows are skipped by name on
// stderr and never stop the run.
//
// All found agents merge into one genealogy: project -> session edges
// (parent session -> session where the record names a parent), group is
// the agent name, day is relative days from the earliest kept session.
// Most recent N sessions per agent (default 50, HERDR_KEIFU_LIMIT,
// capped at 1000). With no real data at all, falls back to a fictional
// sample and says so.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const limit = Math.min(1000, Math.max(1, Math.floor(Number(process.env.HERDR_KEIFU_LIMIT)) || 50));
const home = os.homedir();

const MAX_SCAN = 10000;          // files/dirs scanned per adapter
const MAX_FRAGMENT_BYTES = 8 * 1024 * 1024;
const MAX_FRAGMENT_NODES = 5000;
const MAX_FRAGMENT_EDGES = 10000;
const MAX_DB_BYTES = 512 * 1024 * 1024;
const DAY_MIN = -36600, DAY_MAX = 36600;        // ~100 years either way
// Session-start bounds: 1990 predates every agent harness (and catches
// epoch/unit mistakes in records); 2100 catches seconds/milliseconds/
// microseconds confusion before it overflows date handling. A start
// outside the window marks the row/file broken, skipped by name.
const START_MIN = Date.parse("1990-01-01T00:00:00Z");
const START_MAX = Date.parse("2100-01-01T00:00:00Z");

// Whitelist, not blacklist: keep letters, marks, numbers, punctuation,
// symbols, and plain spaces; drop everything else (C0/C1 controls, bidi
// overrides and other format chars, line/paragraph separators,
// unassigned and private-use code points). Cap length. Applied to
// every string that reaches the output (ids, labels, groups, types).
function clean(s, max = 128) {
  if (typeof s !== "string") return "";
  return s.replace(/[^\p{L}\p{M}\p{N}\p{P}\p{S}\p{Zs}]/gu, "").slice(0, max);
}
function validStart(ms) {
  return Number.isFinite(ms) && ms >= START_MIN && ms <= START_MAX;
}
function isRegularFile(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}
// Read at most `cap` bytes from the head of a regular file, or null.
function readHead(file, cap) {
  let fd;
  try {
    if (!isRegularFile(file)) return null;
    fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(cap);
    const n = fs.readSync(fd, buf, 0, cap, 0);
    return buf.toString("utf8", 0, n);
  } catch { return null; }
  finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* already closed */ } }
}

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

// --- SQLite via private temp copy --------------------------------------
// Returns rows from `query(db)` or null (skipped by name). The source
// DB is never opened in place (see header).
function sqliteRows(agent, dbPath, query) {
  if (!isRegularFile(dbPath)) return null;
  let DatabaseSync;
  try {
    // Node 22.x prints an ExperimentalWarning for node:sqlite; the
    // adapter already names itself on stderr when it skips, so keep
    // the pane free of the runtime's warning during the require.
    const emit = process.emitWarning;
    process.emitWarning = () => {};
    try { ({ DatabaseSync } = createRequire(import.meta.url)("node:sqlite")); }
    finally { process.emitWarning = emit; }
  } catch { DatabaseSync = null; }
  // Measured 2026-12-16: Node 22.24 exports DatabaseSync, StatementSync,
  // constants, backup; Node 24.22/24.24 add Session. DatabaseSync (the
  // only export used here) has the same name and shape in both, so no
  // version branch is needed — but check the shape, not the version,
  // and skip by name if a future runtime changes it.
  if (typeof DatabaseSync !== "function") {
    console.error(`herdr-keifu: skipping ${agent} (node:sqlite DatabaseSync unavailable on Node ${process.versions.node}; needs Node >= 22.5)`);
    return null;
  }
  let size;
  try { size = fs.statSync(dbPath).size; } catch { return null; }
  if (size > MAX_DB_BYTES) {
    console.error(`herdr-keifu: skipping ${agent} (database over ${MAX_DB_BYTES} bytes)`);
    return null;
  }
  const walStamp = () => {
    try { const st = fs.statSync(dbPath + "-wal"); return `${st.size}:${st.mtimeMs}`; }
    catch { return "none"; }
  };
  let dir = null;
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-keifu-db-"));
    fs.chmodSync(dir, 0o700);
    const copy = path.join(dir, "copy.db");
    // Copy DB + -wal as a pair; if the -wal moved during the copy a
    // checkpoint raced us and the pair may not match (recent rows
    // silently lost on recovery). Retry while it moves, then name it.
    let stable = false;
    for (let attempt = 0; attempt < 3 && !stable; attempt++) {
      const before = walStamp();
      fs.copyFileSync(dbPath, copy);
      if (isRegularFile(dbPath + "-wal")) fs.copyFileSync(dbPath + "-wal", copy + "-wal");
      else try { fs.rmSync(copy + "-wal", { force: true }); } catch { /* none */ }
      stable = walStamp() === before;
    }
    if (!stable) {
      console.error(`herdr-keifu: ${agent} database is busy (WAL kept moving during copy); most recent sessions may be missing`);
    }
    const db = new DatabaseSync(copy, { readOnly: true });
    try {
      const check = db.prepare("PRAGMA quick_check").get();
      const verdict = check && Object.values(check)[0];
      if (verdict !== "ok") {
        console.error(`herdr-keifu: skipping ${agent} (database copy failed quick_check: ${clean(String(verdict), 60)})`);
        return null;
      }
      return query(db);
    } finally { db.close(); }
  } catch (e) {
    console.error(`herdr-keifu: skipping ${agent} (${clean(e.code || e.message, 80)})`);
    return null;
  } finally {
    if (dir) try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

// --- Claude Code -------------------------------------------------------
// One session file -> { agent, id, start (ms), project } or null.
function claudeSession(file, projectDir) {
  const text = readHead(file, 1024 * 1024);
  if (text === null) {
    console.error(`herdr-keifu: skipping unreadable ${clean(path.basename(file))}`);
    return null;
  }
  let id = null, start = null, cwd = null, lines = 0;
  for (const line of text.split("\n")) {
    if (++lines > 2000) break;
    if (!line.trim()) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; } // broken line: skip
    if (!d || typeof d !== "object") continue;
    if (!id && typeof d.sessionId === "string") id = d.sessionId;
    if (!cwd && typeof d.cwd === "string") cwd = d.cwd;
    const t = d.timestamp || d.startTime;
    if (start === null && t) {
      const ms = typeof t === "number" ? t : Date.parse(t);
      if (validStart(ms)) start = ms;
    }
    if (id && cwd && start !== null) break;
  }
  if (!id && start === null) {
    console.error(`herdr-keifu: skipping broken ${clean(path.basename(file))}`);
    return null;
  }
  if (!id) id = path.basename(file, ".jsonl");
  if (start === null) {
    try { start = fs.statSync(file).mtimeMs; } catch { return null; }
    if (!validStart(start)) return null;
  }
  const project = cwd ? path.basename(cwd) || cwd : projectDir;
  return { agent: "claude-code", id: clean(id), start, project: clean(project), parentId: null };
}

function claudeSessions() {
  const root = process.env.HERDR_KEIFU_CLAUDE_DIR
    || path.join(home, ".claude", "projects");
  let dirs;
  try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory())
      .sort((a, b) => (a.name < b.name ? -1 : 1)); }
  catch { return []; }
  const out = [];
  let scanned = 0;
  for (const dir of dirs) {
    let files;
    try { files = fs.readdirSync(path.join(root, dir.name)).filter((f) => f.endsWith(".jsonl")).sort(); }
    catch { console.error(`herdr-keifu: skipping unreadable project dir ${clean(dir.name)}`); continue; }
    for (const f of files) {
      if (++scanned > MAX_SCAN) {
        console.error(`herdr-keifu: claude-code scan capped at ${MAX_SCAN} files`);
        return out;
      }
      const s = claudeSession(path.join(root, dir.name, f), dir.name);
      if (s && s.id) out.push(s);
    }
  }
  return out;
}

// --- Opencode ----------------------------------------------------------
// session_v2 when present (it is the fuller table), else session.
function opencodeSessions() {
  const dbPath = process.env.HERDR_KEIFU_OPENCODE_DB
    || path.join(home, ".local", "share", "opencode", "opencode.db");
  const fetchLimit = Math.min(limit * 10, 5000);
  const rows = sqliteRows("opencode", dbPath, (db) => {
    const tables = new Set(db.prepare(
      "select name from sqlite_master where type = 'table'").all().map((r) => r.name));
    const table = tables.has("session_v2") ? "session_v2"
      : tables.has("session") ? "session" : null;
    if (!table) throw Object.assign(new Error("no session table"), { code: "no session table" });
    return db.prepare(
      `select id, parent_id, directory, time_created from "${table}"
       order by time_created desc limit ?`).all(fetchLimit);
  });
  if (!rows) return [];
  if (rows.length >= fetchLimit) {
    console.error(`herdr-keifu: opencode fetch truncated at ${fetchLimit} rows; older sessions not scanned`);
  }
  const out = [];
  for (const r of rows) {
    const start = Number(r.time_created);
    if (typeof r.id !== "string" || !clean(r.id) || !validStart(start)) {
      console.error("herdr-keifu: skipping broken opencode session row");
      continue;
    }
    const project = typeof r.directory === "string" && r.directory
      ? path.basename(r.directory) || r.directory : "opencode";
    out.push({
      agent: "opencode", id: clean(r.id), start, project: clean(project),
      parentId: typeof r.parent_id === "string" ? clean(r.parent_id) : null,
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
  try { files = fs.readdirSync(root).filter((f) => f.endsWith(".db")).sort(); }
  catch { return []; }
  if (files.length > MAX_SCAN) {
    console.error(`herdr-keifu: gemini scan capped at ${MAX_SCAN} files`);
    files = files.slice(0, MAX_SCAN);
  }
  const out = [];
  for (const f of files) {
    const file = path.join(root, f);
    if (!isRegularFile(file)) continue;
    let start;
    try { start = fs.statSync(file).mtimeMs; }
    catch { console.error(`herdr-keifu: skipping unreadable ${clean(f)}`); continue; }
    if (!validStart(start)) continue;
    const id = clean(path.basename(f, ".db"));
    if (id) out.push({ agent: "gemini", id, start, project: "antigravity-cli", parentId: null });
  }
  return out;
}

// --- Codex CLI ---------------------------------------------------------
// rollout jsonl, one session per file. Only the session_meta line near
// the head is read (first 64 KB at most); the body is never touched.
function codexSession(file) {
  const head = readHead(file, 65536);
  if (head === null) {
    console.error(`herdr-keifu: skipping unreadable ${clean(path.basename(file))}`);
    return null;
  }
  for (const line of head.split("\n").slice(0, 20)) {
    if (!line.trim()) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; } // broken line: skip
    if (!d || d.type !== "session_meta" || !d.payload || typeof d.payload !== "object") continue;
    const p = d.payload;
    const id = typeof p.id === "string" ? p.id
      : typeof p.session_id === "string" ? p.session_id : null;
    const start = Date.parse(p.timestamp || d.timestamp || "");
    if (!id || !clean(id) || !validStart(start)) break;
    const project = typeof p.cwd === "string" && p.cwd
      ? path.basename(p.cwd) || p.cwd : "codex";
    const parentId = typeof p.parent_thread_id === "string" ? p.parent_thread_id
      : typeof p.forked_from_id === "string" ? p.forked_from_id : null;
    return {
      agent: "codex", id: clean(id), start, project: clean(project),
      parentId: parentId ? clean(parentId) : null,
    };
  }
  console.error(`herdr-keifu: skipping broken ${clean(path.basename(file))}`);
  return null;
}

function codexSessions() {
  const root = process.env.HERDR_KEIFU_CODEX_DIR
    || path.join(home, ".codex", "sessions");
  let files;
  try { files = fs.readdirSync(root, { recursive: true }).sort(); }
  catch { return []; }
  const out = [];
  let scanned = 0;
  for (const f of files) {
    if (typeof f !== "string" || !f.endsWith(".jsonl")) continue;
    if (++scanned > MAX_SCAN) {
      console.error(`herdr-keifu: codex scan capped at ${MAX_SCAN} files`);
      break;
    }
    const s = codexSession(path.join(root, f));
    if (s) out.push(s);
  }
  return out;
}

// --- Copilot CLI -------------------------------------------------------
// One directory per session; workspace.yaml carries the metadata.
// Only id / cwd / created_at lines are picked; name is never kept.
function copilotSessions() {
  const root = process.env.HERDR_KEIFU_COPILOT_DIR
    || path.join(home, ".copilot", "session-state");
  let dirs;
  try {
    dirs = fs.readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .sort((a, b) => (a.name < b.name ? -1 : 1));
  } catch { return []; }
  if (dirs.length > MAX_SCAN) {
    console.error(`herdr-keifu: copilot scan capped at ${MAX_SCAN} dirs`);
    dirs = dirs.slice(0, MAX_SCAN);
  }
  const out = [];
  for (const dir of dirs) {
    const file = path.join(root, dir.name, "workspace.yaml");
    const text = readHead(file, 65536);
    if (text === null) {
      console.error(`herdr-keifu: skipping broken copilot session ${clean(dir.name)}`);
      continue;
    }
    const pick = {};
    for (const line of text.split("\n")) {
      const m = line.match(/^(id|cwd|created_at):\s*(.+?)\s*$/);
      if (m) pick[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
    const start = Date.parse(pick.created_at || "");
    if (!pick.id || !clean(pick.id) || !validStart(start)) {
      console.error(`herdr-keifu: skipping broken copilot session ${clean(dir.name)}`);
      continue;
    }
    const project = pick.cwd ? path.basename(pick.cwd) || pick.cwd : "copilot";
    out.push({ agent: "copilot", id: clean(pick.id), start, project: clean(project), parentId: null });
  }
  return out;
}

// --- Hermes ------------------------------------------------------------
// state.db sessions table, read-only via temp copy. Local file only.
function hermesSessions() {
  const dbPath = process.env.HERDR_KEIFU_HERMES_DB
    || path.join(home, ".hermes", "state.db");
  const fetchLimit = Math.min(limit * 10, 5000);
  const rows = sqliteRows("hermes", dbPath, (db) => db.prepare(
    "select id, parent_session_id, cwd, started_at from sessions order by started_at desc limit ?"
  ).all(fetchLimit));
  if (!rows) return [];
  if (rows.length >= fetchLimit) {
    console.error(`herdr-keifu: hermes fetch truncated at ${fetchLimit} rows; older sessions not scanned`);
  }
  const out = [];
  for (const r of rows) {
    const raw = r.started_at;
    const start = typeof raw === "number"
      ? (raw < 1e12 ? raw * 1000 : raw) : Date.parse(raw || "");
    if (typeof r.id !== "string" || !clean(r.id) || !validStart(start)) {
      console.error("herdr-keifu: skipping broken hermes session row");
      continue;
    }
    const project = typeof r.cwd === "string" && r.cwd
      ? path.basename(r.cwd) || r.cwd : "hermes";
    out.push({
      agent: "hermes", id: clean(r.id), start, project: clean(project),
      parentId: typeof r.parent_session_id === "string" ? clean(r.parent_session_id) : null,
    });
  }
  return out;
}

// --- Merge -------------------------------------------------------------
const PREFIX = { "claude-code": "cc", opencode: "oc", gemini: "gm", codex: "cx", copilot: "cp", hermes: "hm" };

const ADAPTERS = {
  "claude-code": claudeSessions, opencode: opencodeSessions,
  gemini: geminiSessions, codex: codexSessions,
  copilot: copilotSessions, hermes: hermesSessions,
};
const onlyIdx = process.argv.indexOf("--only");
const only = onlyIdx >= 0 ? process.argv[onlyIdx + 1] : null;
if (only !== null && !ADAPTERS[only]) {
  console.error(`herdr-keifu: unknown adapter for --only: ${clean(String(only), 40)} (known: ${Object.keys(ADAPTERS).join(", ")})`);
  process.exit(2);
}

// Drop self-edges and cycle-forming edges (latest-added first within a
// cycle) so the output is always a DAG. Each drop is named on stderr.
function pruneCycles(nodes, edges) {
  const ids = new Set(nodes.map((n) => n.id));
  let kept = edges.filter((e) => {
    if (!ids.has(e.from) || !ids.has(e.to)) return false;
    if (e.from === e.to) {
      console.error(`herdr-keifu: skipping self-edge ${e.from}`);
      return false;
    }
    return true;
  });
  for (let guard = 0; guard <= kept.length; guard++) {
    const indeg = new Map([...ids].map((id) => [id, 0]));
    const adj = new Map([...ids].map((id) => [id, []]));
    for (const e of kept) { indeg.set(e.to, indeg.get(e.to) + 1); adj.get(e.from).push(e.to); }
    const queue = [...ids].filter((id) => indeg.get(id) === 0);
    const removed = new Set();
    while (queue.length) {
      const id = queue.shift();
      removed.add(id);
      for (const to of adj.get(id)) {
        indeg.set(to, indeg.get(to) - 1);
        if (indeg.get(to) === 0) queue.push(to);
      }
    }
    if (removed.size === ids.size) return kept;
    // Nodes left over sit on or below a cycle. Drop the latest-added
    // edge that actually lies on a cycle (its target can reach its
    // source), so valid edges below a cycle survive.
    const reaches = (src, dst) => {
      const stack = [src], seenR = new Set();
      while (stack.length) {
        const cur = stack.pop();
        if (cur === dst) return true;
        if (seenR.has(cur)) continue;
        seenR.add(cur);
        for (const nxt of adj.get(cur) || []) stack.push(nxt);
      }
      return false;
    };
    let drop = -1;
    for (let i = kept.length - 1; i >= 0; i--) {
      if (!removed.has(kept[i].from) && reaches(kept[i].to, kept[i].from)) { drop = i; break; }
    }
    if (drop < 0) return kept; // cannot happen, but never loop forever
    console.error(`herdr-keifu: skipping cycle-forming edge ${kept[drop].from} -> ${kept[drop].to}`);
    kept = kept.filter((_, i) => i !== drop);
  }
  return kept;
}

// Deterministic output order: same input, byte-identical JSON.
function sortGenealogy(data) {
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  data.nodes.sort((x, y) => x.day - y.day || cmp(x.group, y.group) || cmp(x.id, y.id));
  data.edges.sort((x, y) => x.day - y.day || cmp(x.from, y.from) || cmp(x.to, y.to) || cmp(x.type, y.type));
  return data;
}

function realData() {
  const sessions = only ? ADAPTERS[only]()
    : Object.values(ADAPTERS).flatMap((fn) => fn());
  if (!sessions.length) return null;
  // Limit per agent, so one busy agent cannot push the others out.
  const byAgent = new Map();
  for (const s of sessions) {
    if (!byAgent.has(s.agent)) byAgent.set(s.agent, []);
    byAgent.get(s.agent).push(s);
  }
  const kept = [...byAgent.entries()].flatMap(([agent, list]) => {
    // Deterministic: newest first, id breaks start-time ties.
    list.sort((a, b) => b.start - a.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (list.length > limit) {
      console.error(`herdr-keifu: ${agent} truncated to most recent ${limit} of ${list.length} sessions (HERDR_KEIFU_LIMIT)`);
    }
    return list.slice(0, limit);
  }).sort((a, b) => a.start - b.start
    || (a.agent < b.agent ? -1 : a.agent > b.agent ? 1 : 0)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const day0 = Math.floor(kept[0].start / 86400000);
  const dayOf = (ms) => Math.floor(ms / 86400000) - day0;

  const nodes = [], edges = [], seen = new Set(), nodeIdOf = new Map();
  const projects = new Map();
  for (const s of kept) {
    const key = `${s.agent}:${s.project}`;
    if (!projects.has(key)) {
      let pid = clean(`project:${key}`, 160);
      for (let i = 2; seen.has(pid); i++) pid = clean(`project:${key}`, 150) + `-${i}`;
      projects.set(key, pid);
      nodes.push({ id: pid, label: clean(`${s.agent}/${s.project}`, 160), day: dayOf(s.start), group: s.agent });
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
    const parent = s.parentId && s.parentId !== s.id
      ? nodeIdOf.get(`${s.agent}:${s.parentId}`) : null;
    edges.push({
      from: parent || projects.get(`${s.agent}:${s.project}`),
      to: s.nodeId, type: parent ? "branch" : "session", day: dayOf(s.start),
    });
  }
  const counts = {};
  for (const s of kept) if (s.nodeId) counts[s.agent] = (counts[s.agent] || 0) + 1;
  console.error("herdr-keifu: sessions by agent: " +
    Object.entries(counts).map(([a, n]) => `${a} ${n}`).join(", "));
  return sortGenealogy({ grammar: 1, nodes, edges: pruneCycles(nodes, edges), events: [], meta: { day0 } });
}

// Merge a remote fragment (HERDR_KEIFU_REMOTE_JSON) into data. Returns
// data unchanged (with a named skip on stderr) when the fragment is
// absent, broken, oversized, or not grammar 1. Only whitelisted
// fields (id/label/day/group, from/to/type/day) are carried over.
function mergeRemote(data) {
  const file = process.env.HERDR_KEIFU_REMOTE_JSON;
  if (!file) return data;
  let frag;
  try {
    if (!isRegularFile(file)) throw new Error("not a regular file");
    if (fs.statSync(file).size > MAX_FRAGMENT_BYTES) throw new Error("oversized");
    const text = fs.readFileSync(file, "utf8");
    // Depth cap before JSON.parse: a fragment is flat (nodes/edges/
    // meta), so nesting beyond 32 is hostile or broken, and deeply
    // nested JSON can exhaust the parser stack. String-aware scan.
    let depth = 0, inStr = false, esc = false;
    for (const ch of text) {
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === "{" || ch === "[") { if (++depth > 32) throw new Error("nested too deep"); }
      else if (ch === "}" || ch === "]") depth--;
    }
    frag = JSON.parse(text);
  } catch {
    console.error(`herdr-keifu: skipping remote fragment ${clean(path.basename(file))} (missing, broken, or oversized)`);
    return data;
  }
  if (!frag || typeof frag !== "object" || Array.isArray(frag)
      || !Array.isArray(frag.nodes) || !Array.isArray(frag.edges)
      || (frag.meta !== undefined && (typeof frag.meta !== "object" || frag.meta === null || Array.isArray(frag.meta)))
      || (frag.grammar !== undefined && frag.grammar !== 1)) {
    console.error(`herdr-keifu: skipping remote fragment ${clean(path.basename(file))} (not a grammar 1 fragment)`);
    return data;
  }
  if (frag.nodes.length > MAX_FRAGMENT_NODES || frag.edges.length > MAX_FRAGMENT_EDGES) {
    console.error(`herdr-keifu: skipping remote fragment ${clean(path.basename(file))} (over ${MAX_FRAGMENT_NODES} nodes / ${MAX_FRAGMENT_EDGES} edges)`);
    return data;
  }
  const localDay0 = data && data.meta && Number.isFinite(data.meta.day0) ? data.meta.day0 : null;
  const fragDay0 = frag.meta && Number.isFinite(frag.meta.day0)
    && frag.meta.day0 >= 0 && frag.meta.day0 <= 100000 ? frag.meta.day0 : null;
  let shift = 0;
  if (localDay0 !== null && fragDay0 !== null) shift = fragDay0 - localDay0;
  else if (data) console.error("herdr-keifu: remote fragment has no usable meta.day0; merging with relative days unchanged");
  const base = data || { grammar: 1, nodes: [], edges: [], events: [], meta: { day0: fragDay0 } };
  const seen = new Set(base.nodes.map((n) => n.id));
  const keptIds = new Set();
  let added = 0;
  for (const n of frag.nodes) {
    const plain = n && typeof n === "object" && !Array.isArray(n);
    const id = plain && typeof n.id === "string" ? clean(n.id) : "";
    const day = plain && Number.isInteger(n.day) ? n.day + shift : NaN;
    if (!plain || !id || id !== n.id || !(day >= DAY_MIN && day <= DAY_MAX)
        || (n.label !== undefined && typeof n.label !== "string")
        || (n.group !== undefined && typeof n.group !== "string")) {
      console.error("herdr-keifu: skipping broken remote node"); continue;
    }
    if (seen.has(id)) {
      console.error(`herdr-keifu: skipping duplicate remote node ${id}`); continue;
    }
    seen.add(id); keptIds.add(id); added++;
    base.nodes.push({
      id,
      label: clean(typeof n.label === "string" ? n.label : id, 160) || id,
      day,
      group: clean(typeof n.group === "string" ? n.group : "remote", 40) || "remote",
    });
  }
  const newEdges = [];
  for (const e of frag.edges) {
    const plain = e && typeof e === "object" && !Array.isArray(e);
    const from = plain && typeof e.from === "string" ? clean(e.from) : "";
    const to = plain && typeof e.to === "string" ? clean(e.to) : "";
    const day = plain && Number.isInteger(e.day) ? e.day + shift : NaN;
    if (!plain || !from || !to || from !== e.from || to !== e.to
        || (e.type !== undefined && typeof e.type !== "string")
        || !(day >= DAY_MIN && day <= DAY_MAX)
        || !seen.has(from) || !seen.has(to)
        || (!keptIds.has(from) && !keptIds.has(to))) {
      console.error(`herdr-keifu: skipping dangling remote edge ${from || "?"} -> ${to || "?"}`);
      continue;
    }
    newEdges.push({
      from, to,
      type: clean(typeof e.type === "string" ? e.type : "session", 40) || "session",
      day,
    });
  }
  base.edges = pruneCycles(base.nodes, [...base.edges, ...newEdges]);
  console.error(`herdr-keifu: remote fragment merged: ${added} nodes (day shift ${shift})`);
  return sortGenealogy(base);
}

let data = mergeRemote(realData());
if (!data && only) {
  // A fragment must never inject fiction: empty genealogy instead.
  console.error(`herdr-keifu: no ${only} sessions found; empty fragment`);
  data = { grammar: 1, nodes: [], edges: [], events: [], meta: {} };
}
if (!data) console.error("herdr-keifu: no agent sessions found; showing fictional sample");
process.stdout.on("error", () => process.exit(0)); // downstream closed (head, ssh)
process.stdout.write(JSON.stringify(data || sample(), null, 2) + "\n");
