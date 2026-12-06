'use strict';
// Folder discovery (streaming readdir, no symlink following) + duplicate finder.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const F = require('./formats');
const { isInside } = require('./util');

const ALWAYS_SKIP_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);
const ALWAYS_SKIP_DIRS = new Set(['.fseventsd', '.Spotlight-V100', '.TemporaryItems', '.Trashes', '$RECYCLE.BIN', 'System Volume Information']);

async function discover(opts, { onCount, signal } = {}) {
  const kinds = opts.kinds || { image: true, audio: true, video: true };
  const exclude = new Set((opts.exclude || []).map((s) => s.trim()).filter(Boolean));
  const skipDirs = (opts.skipDirs || []).map((d) => path.resolve(d));
  const minSize = Math.max(0, opts.minSize || 0);
  const maxSize = opts.maxSizeMB > 0 ? opts.maxSizeMB * 1048576 : Infinity;
  const seen = new Set();
  const entries = [];
  let lastReport = 0;

  for (const rootRaw of opts.sources || []) {
    const root = path.resolve(rootRaw);
    let rootStat;
    try { rootStat = await fsp.stat(root); } catch { continue; }
    const rootName = path.basename(root) || 'root';

    const consider = async (full, name, relDir) => {
      if (ALWAYS_SKIP_FILES.has(name) || name.startsWith('._')) return;
      if (!opts.hidden && name.startsWith('.')) return;
      const ext = F.extOf(name);
      let kind = F.EXT_KIND[ext] || null;
      if (kind && !kinds[kind]) return;
      if (!kind && ext && !opts.sniffAll) return;
      if (seen.has(full)) return;
      let st;
      try { st = await fsp.stat(full); } catch { return; }
      if (!st.isFile()) return;
      if (st.size < minSize || st.size > maxSize) return;
      if (!kind && st.size < 12 && st.size > 0) return;
      seen.add(full);
      entries.push({ path: full, name, ext, kind, size: st.size, mtimeMs: st.mtimeMs, root, relDir });
      if (onCount && Date.now() - lastReport > 120) { lastReport = Date.now(); onCount(entries.length); }
    };

    if (rootStat.isFile()) { await consider(root, path.basename(root), rootName); continue; }

    const stack = [{ dir: root, rel: rootName }];
    while (stack.length) {
      if (signal && signal.aborted) return entries;
      const { dir, rel } = stack.pop();
      let handle;
      try { handle = await fsp.opendir(dir); } catch { continue; }
      try {
        for await (const d of handle) {
          if (signal && signal.aborted) break;
          const full = path.join(dir, d.name);
          if (d.isSymbolicLink()) continue;
          if (d.isDirectory()) {
            if (!opts.recursive) continue;
            if (ALWAYS_SKIP_DIRS.has(d.name) || exclude.has(d.name)) continue;
            if (!opts.hidden && d.name.startsWith('.')) continue;
            if (d.name.endsWith('.photoslibrary') || d.name.endsWith('.app')) continue;
            if (skipDirs.some((s) => isInside(full, s))) continue;
            stack.push({ dir: full, rel: path.join(rel, d.name) });
          } else if (d.isFile()) {
            if (skipDirs.some((s) => isInside(dir, s))) continue;
            await consider(full, d.name, rel);
          }
        }
      } catch { /* unreadable folder: skip */ }
    }
  }
  if (onCount) onCount(entries.length);
  return entries;
}

// ---------- duplicates ----------
async function partialHash(file, size) {
  const h = crypto.createHash('sha1');
  const fh = await fsp.open(file, 'r');
  try {
    const n = 65536;
    const a = Buffer.alloc(Math.min(n, size));
    await fh.read(a, 0, a.length, 0);
    h.update(a);
    if (size > n) {
      const b = Buffer.alloc(Math.min(n, size - n));
      await fh.read(b, 0, b.length, size - b.length);
      h.update(b);
    }
  } finally { await fh.close(); }
  h.update(String(size));
  return h.digest('hex');
}

function fullHash(file, signal) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    const s = fs.createReadStream(file, { highWaterMark: 1 << 20 });
    const stop = () => { s.destroy(); reject(new Error('aborted')); };
    if (signal) signal.addEventListener('abort', stop, { once: true });
    s.on('data', (c) => h.update(c));
    s.on('error', reject);
    s.on('end', () => resolve(h.digest('hex')));
  });
}

async function pool(list, n, fn) {
  let i = 0;
  const run = async () => { while (i < list.length) { const x = list[i++]; await fn(x); } };
  await Promise.all(Array.from({ length: Math.max(1, n) }, run));
}

// items: [{id,path,size,mtimeMs}] -> Map(id -> originalId)
async function findDuplicates(items, { signal, onProgress, concurrency = 4 } = {}) {
  const bySize = new Map();
  for (const it of items) {
    if (!it.size) continue;
    if (!bySize.has(it.size)) bySize.set(it.size, []);
    bySize.get(it.size).push(it);
  }
  const groups = [...bySize.values()].filter((g) => g.length > 1);
  const total = groups.reduce((a, g) => a + g.length, 0);
  let done = 0;
  const result = new Map();
  for (const g of groups) {
    if (signal && signal.aborted) break;
    const partial = new Map();
    await pool(g, concurrency, async (it) => {
      try {
        const k = await partialHash(it.path, it.size);
        if (!partial.has(k)) partial.set(k, []);
        partial.get(k).push(it);
      } catch { /* unreadable */ }
    });
    for (const sub of partial.values()) {
      if (sub.length < 2) continue;
      const full = new Map();
      await pool(sub, concurrency, async (it) => {
        try {
          const k = await fullHash(it.path, signal);
          if (!full.has(k)) full.set(k, []);
          full.get(k).push(it);
        } catch { /* unreadable / aborted */ }
      });
      for (const same of full.values()) {
        if (same.length < 2) continue;
        same.sort((a, b) => (a.mtimeMs - b.mtimeMs) || a.path.localeCompare(b.path));
        for (let i = 1; i < same.length; i++) result.set(same[i].id, same[0].id);
      }
    }
    done += g.length;
    if (onProgress) onProgress(done, total);
  }
  return result;
}

module.exports = { discover, findDuplicates };
