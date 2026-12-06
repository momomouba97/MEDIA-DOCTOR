'use strict';
// Locates ffmpeg / ffprobe: env override -> bundled npm binaries -> system -> PATH.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function unpacked(p) {
  if (!p) return p;
  return p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

function tryRequire(name) {
  try { return require(name); } catch { return null; }
}

function works(bin, args = ['-version']) {
  try {
    const r = spawnSync(bin, args, { timeout: 15000, encoding: 'utf8' });
    return r.status === 0 ? r.stdout : null;
  } catch { return null; }
}

function candidates(kind) {
  const list = [];
  const envVar = kind === 'ffmpeg' ? process.env.FFMPEG_PATH : process.env.FFPROBE_PATH;
  if (envVar) list.push({ p: envVar, src: 'env' });
  if (kind === 'ffmpeg') {
    const m = tryRequire('ffmpeg-static');
    if (m) list.push({ p: unpacked(typeof m === 'string' ? m : m.path), src: 'bundled' });
  } else {
    const m = tryRequire('ffprobe-static');
    if (m && m.path) list.push({ p: unpacked(m.path), src: 'bundled' });
  }
  for (const dir of ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin']) {
    list.push({ p: path.join(dir, kind), src: 'system' });
  }
  list.push({ p: kind, src: 'path' });
  return list;
}

let cached = null;
function getBins(force = false) {
  if (cached && !force) return cached;
  const out = { ok: false, ffmpeg: null, ffprobe: null, version: '', source: '', encoders: [], hwaccels: [], problems: [] };
  for (const kind of ['ffmpeg', 'ffprobe']) {
    for (const c of candidates(kind)) {
      if (!c.p) continue;
      if (c.p.includes(path.sep) && !fs.existsSync(c.p)) continue;
      if (c.p.includes(path.sep)) { try { fs.chmodSync(c.p, 0o755); } catch {} }
      const v = works(c.p);
      if (v) {
        out[kind] = c.p;
        if (kind === 'ffmpeg') {
          out.source = c.src;
          const m = /version\s+(\S+)/.exec(v);
          out.version = m ? m[1] : '';
        }
        break;
      }
    }
    if (!out[kind]) out.problems.push(kind);
  }
  if (out.ffmpeg) {
    const enc = works(out.ffmpeg, ['-hide_banner', '-encoders']) || '';
    const names = new Set();
    for (const line of enc.split('\n')) {
      const m = /^\s[VAS][\w.]{5}\s(\S+)/.exec(line);
      if (m) names.add(m[1]);
    }
    out.encoders = [...names];
  }
  out.ok = !!(out.ffmpeg && out.ffprobe);
  cached = out;
  return out;
}

const hasEncoder = (bins, name) => bins.encoders.includes(name);

module.exports = { getBins, hasEncoder };
