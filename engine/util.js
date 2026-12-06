'use strict';
// Shared helpers: process runner, CRC32, file helpers.
const { spawn } = require('child_process');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

// ---------- CRC32 ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32Update(crc, buf, start = 0, end = buf.length) {
  let c = crc ^ -1;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function crc32(buf) { return crc32Update(0, buf); }

// ---------- file helpers ----------
async function readAt(fh, pos, len) {
  const buf = Buffer.alloc(len);
  const { bytesRead } = await fh.read(buf, 0, len, pos);
  return bytesRead === len ? buf : buf.subarray(0, bytesRead);
}

async function exists(p) {
  try { await fsp.access(p); return true; } catch { return false; }
}

// Return a path that does not exist yet: name.ext -> name (2).ext
async function uniquePath(dir, name) {
  const ext = path.extname(name);
  const base = ext ? name.slice(0, -ext.length) : name;
  let candidate = path.join(dir, name);
  let n = 2;
  while (await exists(candidate)) {
    candidate = path.join(dir, `${base} (${n})${ext}`);
    n++;
  }
  return candidate;
}

async function moveFile(src, dest) {
  try {
    await fsp.rename(src, dest);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    await fsp.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
    const [a, b] = await Promise.all([fsp.stat(src), fsp.stat(dest)]);
    if (a.size !== b.size) { await fsp.unlink(dest).catch(() => {}); throw new Error('copy size mismatch'); }
    await fsp.utimes(dest, a.atime, a.mtime).catch(() => {});
    await fsp.unlink(src);
  }
}

// Copy using APFS clone when possible (instant, no extra space).
async function copyFast(src, dest) {
  await fsp.copyFile(src, dest, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE);
  const st = await fsp.stat(src);
  await fsp.utimes(dest, st.atime, st.mtime).catch(() => {});
}

// ---------- process runner ----------
// Runs a binary, streams lines, supports timeout + AbortSignal.
function runProc(bin, args, opts = {}) {
  const { timeoutMs = 0, signal, onErrLine, onOutLine, maxKeep = 200, collectOut = false } = opts;
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      return resolve({ code: -1, spawnError: e.message, errLines: [], out: '' });
    }
    const errLines = [];
    let out = '';
    let timedOut = false;
    let aborted = false;
    let errBuf = '';
    let outBuf = '';
    const keep = (l) => { if (errLines.length < maxKeep) errLines.push(l); };

    const feedErr = (chunk) => {
      errBuf += chunk.toString('utf8');
      let i;
      while ((i = errBuf.search(/[\r\n]/)) >= 0) {
        const line = errBuf.slice(0, i).trim();
        errBuf = errBuf.slice(i + 1);
        if (line) { keep(line); if (onErrLine) onErrLine(line); }
      }
      if (errBuf.length > 65536) errBuf = errBuf.slice(-4096);
    };
    const feedOut = (chunk) => {
      const s = chunk.toString('utf8');
      if (collectOut) { if (out.length < 8 * 1024 * 1024) out += s; }
      if (onOutLine) {
        outBuf += s;
        let i;
        while ((i = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, i).trim();
          outBuf = outBuf.slice(i + 1);
          if (line) onOutLine(line);
        }
      }
    };
    child.stderr.on('data', feedErr);
    child.stdout.on('data', feedOut);

    const kill = () => { try { child.kill('SIGKILL'); } catch {} };
    let timer = null;
    if (timeoutMs > 0) timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
    const onAbort = () => { aborted = true; kill(); };
    if (signal) {
      if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true });
    }
    child.on('error', (e) => {
      if (timer) clearTimeout(timer);
      resolve({ code: -1, spawnError: e.message, errLines, out });
    });
    child.on('close', (code, sig) => {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (errBuf.trim()) { keep(errBuf.trim()); if (onErrLine) onErrLine(errBuf.trim()); }
      resolve({ code, sig, timedOut, aborted, errLines, out });
    });
  });
}

function humanSize(n) {
  if (!Number.isFinite(n)) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n >= 100 || i === 0 ? n.toFixed(0) : n.toFixed(1)} ${u[i]}`;
}

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

module.exports = { crc32, crc32Update, readAt, exists, uniquePath, moveFile, copyFast, runProc, humanSize, isInside, fsp };
