'use strict';
// Sorting into Valid / Warnings / Corrupt / Duplicates folders, with a journal for undo.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { uniquePath, moveFile, copyFast, exists } = require('./util');

const CAT_DIR = { ok: '01_Valid', warn: '02_Warnings', corrupt: '03_Corrupt', repaired: '04_Repaired', dup: '05_Duplicates' };
const KIND_DIR = { image: 'Images', audio: 'Audio', video: 'Video' };

function categoryOf(item, opts) {
  if (item.status !== 'ok' && item.status !== 'warn' && item.status !== 'corrupt') return null;
  if (item.dup && opts.moveDuplicates && item.status !== 'corrupt') return 'dup';
  if (item.status === 'ok') return 'ok';
  if (item.status === 'warn') return opts.warnAs === 'valid' ? 'ok' : opts.warnAs === 'corrupt' ? 'corrupt' : 'warn';
  return 'corrupt';
}

// Build the operation list without touching the disk (except existence checks).
async function plan(items, opts) {
  const outDir = path.resolve(opts.outDir);
  const planned = new Set();
  const ops = [];
  const counts = { ok: 0, warn: 0, corrupt: 0, dup: 0 };
  for (const item of items) {
    const cat = categoryOf(item, opts);
    if (!cat) continue;
    if (path.resolve(item.path).startsWith(outDir + path.sep)) {
      // already inside the output tree: leave it alone
      const parts = path.relative(outDir, item.path).split(path.sep);
      if (parts[0] === CAT_DIR[cat]) continue;
    }
    let dir = path.join(outDir, CAT_DIR[cat]);
    if (opts.groupByType !== false) dir = path.join(dir, KIND_DIR[item.kind] || 'Other');
    if (opts.keepStructure && item.relDir) dir = path.join(dir, item.relDir);
    let dest = path.join(dir, item.name);
    let n = 2;
    const ext = path.extname(item.name);
    const base = ext ? item.name.slice(0, -ext.length) : item.name;
    while (planned.has(dest) || (await exists(dest))) { dest = path.join(dir, `${base} (${n++})${ext}`); }
    planned.add(dest);
    ops.push({ id: item.id, src: item.path, dest, cat });
    counts[cat]++;
  }
  return { ops, counts };
}

async function execute(ops, mode, { signal, onProgress, outDir } = {}) {
  const done = [];
  const failed = [];
  let i = 0;
  const startedAt = new Date();
  for (const op of ops) {
    if (signal && signal.aborted) break;
    try {
      await fsp.mkdir(path.dirname(op.dest), { recursive: true });
      if (mode === 'move') await moveFile(op.src, op.dest);
      else if (mode === 'link') {
        try { await fsp.link(op.src, op.dest); } catch { await copyFast(op.src, op.dest); }
      } else await copyFast(op.src, op.dest);
      done.push({ ...op, mode });
    } catch (e) {
      failed.push({ ...op, error: e.message });
    }
    i++;
    if (onProgress && (i % 5 === 0 || i === ops.length)) onProgress(i, ops.length, op);
  }
  let journal = null;
  if (done.length && outDir) {
    const dir = path.join(outDir, '_reports');
    await fsp.mkdir(dir, { recursive: true });
    const stamp = startedAt.toISOString().replace(/[:.]/g, '-');
    journal = path.join(dir, `journal-${stamp}.json`);
    await fsp.writeFile(journal, JSON.stringify({ version: 1, createdAt: startedAt.toISOString(), mode, outDir, ops: done.map(({ src, dest, mode: m, cat }) => ({ src, dest, mode: m, cat })) }, null, 1));
  }
  return { done, failed, journal };
}

async function listJournals(outDir) {
  const dir = path.join(outDir, '_reports');
  let names = [];
  try { names = (await fsp.readdir(dir)).filter((n) => n.startsWith('journal-') && n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names.sort().reverse()) {
    try {
      const j = JSON.parse(await fsp.readFile(path.join(dir, n), 'utf8'));
      out.push({ file: path.join(dir, n), createdAt: j.createdAt, mode: j.mode, count: j.ops.length, undone: !!j.undoneAt });
    } catch { /* ignore broken journal */ }
  }
  return out;
}

async function undo(journalFile, { onProgress } = {}) {
  const j = JSON.parse(await fsp.readFile(journalFile, 'utf8'));
  let restored = 0;
  let removed = 0;
  let skipped = 0;
  const moved = [];
  let i = 0;
  for (const op of [...j.ops].reverse()) {
    try {
      if (op.mode === 'move') {
        if (!(await exists(op.dest))) { skipped++; continue; }
        await fsp.mkdir(path.dirname(op.src), { recursive: true });
        const target = (await exists(op.src)) ? await uniquePath(path.dirname(op.src), path.basename(op.src)) : op.src;
        await moveFile(op.dest, target);
        moved.push({ from: op.dest, to: target });
        restored++;
      } else if (await exists(op.dest)) {
        // copies / links: only delete if the original still exists
        if (await exists(op.src)) { await fsp.unlink(op.dest); removed++; } else skipped++;
      } else skipped++;
    } catch { skipped++; }
    i++;
    if (onProgress && i % 10 === 0) onProgress(i, j.ops.length);
  }
  j.undoneAt = new Date().toISOString();
  await fsp.writeFile(journalFile, JSON.stringify(j, null, 1));
  return { restored, removed, skipped, moved };
}

module.exports = { CAT_DIR, KIND_DIR, categoryOf, plan, execute, undo, listJournals };
