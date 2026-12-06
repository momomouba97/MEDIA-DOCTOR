'use strict';
// Orchestrates scan / repair / sort jobs. Electron-free: a "host" object supplies dialogs and shell access,
// so the whole thing can be driven from tests as well as from the Electron main process.
const os = require('os');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { getBins, hasEncoder } = require('./bin');
const { checkFile } = require('./checks');
const { discover, findDuplicates } = require('./scanner');
const Sorter = require('./sorter');
const { repairItem, fixExtension, Cancelled } = require('./repair');
const Report = require('./report');

const DEFAULTS = {
  lang: 'ar',
  theme: 'dark',
  sources: [],
  kinds: { image: true, audio: true, video: true },
  depth: 'standard', // quick | standard | deep
  tolerance: 'normal', // strict | normal | lenient
  recursive: true,
  hidden: false,
  sniffAll: false,
  flagExtMismatch: true,
  workers: Math.max(2, Math.min(8, os.cpus().length)),
  timeoutMult: 1,
  exclude: ['node_modules', '.git', '@eaDir'],
  minSize: 0,
  maxSizeMB: 0,
  detectDup: false,
  moveDuplicates: false,
  outDir: '',
  mode: 'copy', // copy | move | link | dry
  groupByType: true,
  keepStructure: false,
  warnAs: 'warn', // warn | valid | corrupt
  autoRepair: false,
  repairMode: 'balanced', // safe | balanced | max
  hwEncode: false,
  crf: 18,
  autoSort: false,
  fixExt: false,
  notify: true,
};

const SETTING_KEYS = Object.keys(DEFAULTS);
const STATUSES = ['ok', 'warn', 'corrupt', 'skip', 'error'];

function lite(item) {
  const { flags, ...rest } = item;
  void flags;
  return rest;
}

class Controller {
  constructor(host) {
    this.host = host;
    this.settingsFile = path.join(host.userData, 'settings.json');
    this.settings = this.loadSettings();
    this.items = new Map();
    this.nextId = 1;
    this.scan = null;
    this.job = null;
    this.bins = getBins();
    this.lastSummary = null;
  }

  emit(ch, data) { try { this.host.emit(ch, data); } catch { /* window closed */ } }

  // ---------- settings ----------
  loadSettings() {
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(this.settingsFile, 'utf8')); } catch { /* first run */ }
    const s = { ...DEFAULTS, ...saved, kinds: { ...DEFAULTS.kinds, ...(saved.kinds || {}) } };
    if (!s.outDir) s.outDir = this.host.defaultOutDir || '';
    return s;
  }

  updateSettings(patch) {
    for (const k of SETTING_KEYS) {
      if (patch && patch[k] !== undefined) this.settings[k] = k === 'kinds' ? { ...this.settings.kinds, ...patch.kinds } : patch[k];
    }
    this.settings.workers = Math.max(1, Math.min(32, Math.round(+this.settings.workers) || DEFAULTS.workers));
    try {
      fs.mkdirSync(path.dirname(this.settingsFile), { recursive: true });
      fs.writeFileSync(this.settingsFile, JSON.stringify(this.settings, null, 1));
    } catch { /* ignore */ }
    return this.settings;
  }

  binsInfo() {
    const b = this.bins;
    return { ok: b.ok, version: b.version, source: b.source, problems: b.problems, hasX264: hasEncoder(b, 'libx264'), hasVideoToolbox: hasEncoder(b, 'h264_videotoolbox'), hasMp3: hasEncoder(b, 'libmp3lame') };
  }

  busy() { return !!((this.scan && this.scan.running) || this.job); }

  // ---------- RPC ----------
  async handle(ch, p = {}) {
    switch (ch) {
      case 'init': return {
        bins: this.binsInfo(), settings: this.settings, defaults: DEFAULTS, cpus: os.cpus().length,
        platform: process.platform, version: this.host.version || '1.0.0', home: this.host.home || os.homedir(),
        items: [...this.items.values()].map(lite), summary: this.items.size ? this.summary() : null,
        scanning: !!(this.scan && this.scan.running),
      };
      case 'settings:save': return { settings: this.updateSettings(p) };
      case 'bins:recheck': this.bins = getBins(true); return this.binsInfo();
      case 'pick:folders': return this.host.pickFolders ? this.host.pickFolders() : [];
      case 'pick:outdir': return this.host.pickFolder ? this.host.pickFolder(this.settings.outDir) : null;
      case 'scan:start': return this.scanStart(p);
      case 'scan:pause': if (this.scan && this.scan.running && !this.scan.paused) { this.scan.paused = true; this.emit('scan:state', { phase: 'paused' }); } return { ok: true };
      case 'scan:resume': this.resume(); return { ok: true };
      case 'scan:cancel': if (this.scan && this.scan.running) { this.scan.abort.abort(); this.resume(); } return { ok: true };
      case 'job:cancel': if (this.job) this.job.abort.abort(); return { ok: true };
      case 'repair:start': return this.repairStart(p);
      case 'sort:preview': return this.sortStart({ ...p, preview: true });
      case 'sort:start': return this.sortStart(p);
      case 'sort:undo': return this.sortUndo(p);
      case 'journals:list': return Sorter.listJournals(p.outDir || this.settings.outDir);
      case 'item:reveal': { if (p.path) { this.host.reveal(p.path); return { ok: true }; } const it = this.items.get(p.id); if (!it) return { ok: false }; this.host.reveal(p.repaired && it.repaired && it.repaired.path ? it.repaired.path : it.path); return { ok: true }; }
      case 'item:open': { const it = this.items.get(p.id); if (!it) return { ok: false }; await this.host.openPath(p.repaired && it.repaired && it.repaired.path ? it.repaired.path : it.path); return { ok: true }; }
      case 'item:trash': return this.trash(p.ids || []);
      case 'item:fixext': return this.fixExt(p.ids || []);
      case 'item:recheck': return this.recheck(p.ids || []);
      case 'outdir:open': await this.host.openPath(this.settings.outDir); return { ok: true };
      case 'report:export': return this.exportReport(p);
      default: throw new Error(`unknown channel ${ch}`);
    }
  }

  // ---------- helpers ----------
  resume() {
    if (!this.scan) return;
    this.scan.paused = false;
    const w = this.scan.waiters.splice(0);
    w.forEach((f) => f());
    if (this.scan.running) this.emit('scan:state', { phase: this.scan.phase });
  }

  async waitResume(scan) {
    while (scan.paused && !scan.abort.signal.aborted) await new Promise((r) => scan.waiters.push(r));
  }

  makeItem(entry, res) {
    return {
      id: this.nextId++, path: entry.path, name: entry.name, ext: entry.ext, kind: res.kind || entry.kind, size: entry.size,
      mtimeMs: entry.mtimeMs, relDir: entry.relDir, root: entry.root, status: res.status, reasons: res.reasons, info: res.info,
      errors: res.errors, fmt: res.fmt, flags: res.flags, extMismatch: res.extMismatch, ms: res.ms, repaired: null, dup: null,
    };
  }

  summary() {
    const s = { total: 0, ok: 0, warn: 0, corrupt: 0, skip: 0, error: 0, repaired: 0, repairedPartial: 0, dup: 0, extMismatch: 0, bytesTotal: 0, bytesCorrupt: 0, byKind: {} };
    for (const k of ['image', 'audio', 'video']) s.byKind[k] = { total: 0, ok: 0, warn: 0, corrupt: 0 };
    for (const it of this.items.values()) {
      s.total++;
      s[it.status] = (s[it.status] || 0) + 1;
      s.bytesTotal += it.size;
      if (it.status === 'corrupt') s.bytesCorrupt += it.size;
      if (it.repaired && it.repaired.ok) { s.repaired++; if (it.repaired.partial) s.repairedPartial++; }
      if (it.dup) s.dup++;
      if (it.extMismatch) s.extMismatch++;
      const bk = s.byKind[it.kind];
      if (bk) { bk.total++; if (bk[it.status] !== undefined) bk[it.status]++; }
    }
    return s;
  }

  // ---------- scan ----------
  async scanStart(p) {
    if (this.busy()) return { error: 'BUSY' };
    const s = this.updateSettings(p.settings || {});
    if (!s.sources.length) return { error: 'NO_SOURCES' };
    if (!this.bins.ok) { this.bins = getBins(true); if (!this.bins.ok) return { error: 'NO_FFMPEG' }; }
    if (!Object.values(s.kinds).some(Boolean)) return { error: 'NO_KINDS' };
    this.items.clear();
    this.nextId = 1;
    const scan = {
      running: true, paused: false, abort: new AbortController(), phase: 'indexing', total: 0, done: 0, waiters: [],
      counts: { ok: 0, warn: 0, corrupt: 0, skip: 0, error: 0 }, startedAt: Date.now(), bytesTotal: 0, bytesDone: 0, current: '',
    };
    this.scan = scan;
    this.emit('scan:state', { phase: 'indexing', reset: true });
    if (this.host.keepAwake) this.host.keepAwake(true);
    this.runScan(s, scan).catch((e) => {
      scan.running = false;
      this.emit('scan:done', { error: String(e && e.message || e), summary: this.summary() });
      if (this.host.keepAwake) this.host.keepAwake(false);
    });
    return { ok: true };
  }

  async runScan(s, scan) {
    const signal = scan.abort.signal;
    const entries = await discover({ ...s, skipDirs: [s.outDir].filter(Boolean) }, {
      signal, onCount: (n) => this.emit('scan:progress', { phase: 'indexing', found: n }),
    });
    const order = { image: 0, audio: 1, video: 2 };
    entries.sort((a, b) => ((order[a.kind] ?? 3) - (order[b.kind] ?? 3)) || (a.path < b.path ? -1 : 1));
    scan.total = entries.length;
    scan.bytesTotal = entries.reduce((a, e) => a + e.size, 0);
    scan.phase = 'checking';
    scan.startedAt = Date.now();
    this.emit('scan:state', { phase: 'checking', total: scan.total });

    const opts = {
      depth: s.depth, tolerance: s.tolerance, timeoutMult: s.timeoutMult, flagExtMismatch: s.flagExtMismatch,
      threads: Math.max(1, Math.min(4, Math.floor(os.cpus().length / s.workers))),
    };
    let batch = [];
    const flush = () => { if (batch.length) { const b = batch; batch = []; this.emit('scan:batch', b); } };
    const tick = () => {
      const el = (Date.now() - scan.startedAt) / 1000;
      const rate = el > 0 ? scan.done / el : 0;
      const byteRate = el > 0 ? scan.bytesDone / el : 0;
      let eta = null;
      if (scan.done > 5 && scan.bytesTotal > 0 && byteRate > 0) eta = (scan.bytesTotal - scan.bytesDone) / byteRate;
      else if (rate > 0) eta = (scan.total - scan.done) / rate;
      this.emit('scan:progress', { phase: scan.phase, total: scan.total, done: scan.done, counts: scan.counts, current: scan.current, rate, eta, elapsed: el, bytesDone: scan.bytesDone, bytesTotal: scan.bytesTotal });
    };
    const timer = setInterval(() => { flush(); tick(); if (this.host.setProgress) this.host.setProgress(scan.total ? scan.done / scan.total : -1); }, 160);

    let idx = 0;
    const worker = async () => {
      for (;;) {
        await this.waitResume(scan);
        if (signal.aborted) return;
        const e = entries[idx++];
        if (!e) return;
        scan.current = e.path;
        let res;
        try { res = await checkFile(e, opts, this.bins, signal); } catch (err) {
          res = { status: 'error', reasons: [{ code: 'READ_ERROR', sev: 'error', args: { msg: String(err.message || err) } }], info: {}, errors: [], fmt: null, flags: {}, extMismatch: null, kind: e.kind, ms: 0 };
        }
        if (res.aborted) return;
        const item = this.makeItem(e, res);
        this.items.set(item.id, item);
        scan.counts[item.status] = (scan.counts[item.status] || 0) + 1;
        scan.done++;
        scan.bytesDone += e.size;
        batch.push(lite(item));
      }
    };
    await Promise.all(Array.from({ length: s.workers }, worker));
    clearInterval(timer);
    flush();
    tick();

    let cancelled = signal.aborted;
    if (!cancelled && s.fixExt) await this.fixExt([...this.items.values()].filter((i) => i.extMismatch).map((i) => i.id));

    if (!cancelled && s.detectDup) {
      scan.phase = 'dedup';
      this.emit('scan:state', { phase: 'dedup' });
      const cand = [...this.items.values()].filter((i) => i.status === 'ok' || i.status === 'warn');
      const map = await findDuplicates(cand, { signal, concurrency: Math.min(6, s.workers), onProgress: (d, t) => this.emit('scan:progress', { phase: 'dedup', done: d, total: t }) });
      const upd = [];
      for (const [id, orig] of map) { const it = this.items.get(id); if (it) { it.dup = { of: orig, ofPath: this.items.get(orig).path }; upd.push(lite(it)); } }
      if (upd.length) this.emit('items:update', upd);
      cancelled = signal.aborted;
    }

    scan.running = false;
    scan.phase = 'done';
    if (!cancelled && s.autoRepair) {
      this.emit('scan:state', { phase: 'repairing' });
      await this.repairStart({ all: true, auto: true }, true);
    }
    if (!cancelled && s.autoSort && s.mode !== 'dry') {
      this.emit('scan:state', { phase: 'sorting' });
      await this.sortStart({ auto: true }, true);
    }
    this.lastSummary = this.summary();
    if (this.host.keepAwake) this.host.keepAwake(false);
    if (this.host.setProgress) this.host.setProgress(-1);
    const elapsed = (Date.now() - scan.startedAt) / 1000;
    this.emit('scan:done', { cancelled, summary: this.lastSummary, elapsed });
    if (s.notify && this.host.notify && !cancelled) this.host.notify(this.lastSummary, elapsed);
  }

  // ---------- recheck ----------
  async recheck(ids) {
    const s = this.settings;
    const opts = { depth: s.depth === 'quick' ? 'standard' : s.depth, tolerance: s.tolerance, timeoutMult: s.timeoutMult, flagExtMismatch: s.flagExtMismatch, threads: 2 };
    const upd = [];
    for (const id of ids) {
      const it = this.items.get(id);
      if (!it) continue;
      const res = await checkFile({ path: it.path, name: it.name, ext: it.ext, size: it.size, kind: it.kind }, opts, this.bins);
      if (res.aborted) continue;
      Object.assign(it, { status: res.status, reasons: res.reasons, info: res.info, errors: res.errors, fmt: res.fmt, flags: res.flags, extMismatch: res.extMismatch, kind: res.kind || it.kind });
      if (it.status === 'ok') it.repaired = null;
      upd.push(lite(it));
    }
    if (upd.length) this.emit('items:update', upd);
    return { updated: upd.length, summary: this.summary() };
  }

  // ---------- repair ----------
  async repairStart(p, inline = false) {
    if (!inline && this.busy()) return { error: 'BUSY' };
    const s = this.settings;
    let targets;
    if (p.ids && p.ids.length) targets = p.ids.map((id) => this.items.get(id)).filter(Boolean);
    else targets = [...this.items.values()].filter((i) => i.status === 'corrupt' && !(i.repaired && i.repaired.ok));
    targets = targets.filter((i) => i.status === 'corrupt' || i.status === 'warn');
    if (!targets.length) { if (!inline) this.emit('repair:done', { ok: 0, fail: 0, partial: 0, total: 0 }); return { ok: true, total: 0 }; }
    const job = { type: 'repair', abort: new AbortController() };
    if (!inline) this.job = job;
    const repairDir = path.join(s.outDir || this.host.defaultOutDir, Sorter.CAT_DIR.repaired);
    const total = targets.length;
    let done = 0, ok = 0, fail = 0, partial = 0;
    let idx = 0;
    const conc = Math.max(1, Math.min(3, Math.floor(s.workers / 2)));
    const pending = [];
    const flushUpd = () => { if (pending.length) { this.emit('items:update', pending.splice(0).map(lite)); } };
    const timer = setInterval(flushUpd, 250);
    this.emit('repair:progress', { done: 0, total, name: '' });
    const worker = async () => {
      for (;;) {
        if (job.abort.signal.aborted) return;
        const it = targets[idx++];
        if (!it) return;
        this.emit('repair:progress', { done, total, name: it.name, id: it.id });
        try {
          const r = await repairItem(it, {
            bins: this.bins, opts: { repairMode: s.repairMode, hwEncode: s.hwEncode, crf: s.crf, keepStructure: s.keepStructure }, repairDir, signal: job.abort.signal,
            onStep: (st) => this.emit('repair:progress', { done, total, name: it.name, id: it.id, step: st.id, stepIndex: st.index, stepTotal: st.total }),
          });
          if (r.ok) { it.repaired = { ok: true, path: r.path, strategy: r.strategy, partial: r.partial, recovered: r.recovered, note: r.note }; ok++; if (r.partial) partial++; }
          else { it.repaired = { ok: false, tried: r.tried }; fail++; }
        } catch (e) {
          if (e instanceof Cancelled) return;
          it.repaired = { ok: false, tried: [{ id: 'error', why: String(e.message || e) }] };
          fail++;
        }
        done++;
        pending.push(it);
        this.emit('repair:progress', { done, total, name: it.name, id: it.id });
      }
    };
    await Promise.all(Array.from({ length: conc }, worker));
    clearInterval(timer);
    flushUpd();
    const cancelled = job.abort.signal.aborted;
    if (!inline) this.job = null;
    const out = { ok, fail, partial, total, cancelled, summary: this.summary(), repairDir };
    this.emit('repair:done', out);
    return out;
  }

  // ---------- sort ----------
  sortOpts() {
    const s = this.settings;
    return { outDir: s.outDir || this.host.defaultOutDir, mode: s.mode, groupByType: s.groupByType, keepStructure: s.keepStructure, warnAs: s.warnAs, moveDuplicates: s.moveDuplicates };
  }

  async sortStart(p, inline = false) {
    if (!inline && !p.preview && this.busy()) return { error: 'BUSY' };
    if (p.settings) this.updateSettings(p.settings);
    const o = this.sortOpts();
    if (!o.outDir) return { error: 'NO_OUTDIR' };
    let list = p.ids && p.ids.length ? p.ids.map((id) => this.items.get(id)).filter(Boolean) : [...this.items.values()];
    const { ops, counts } = await Sorter.plan(list, o);
    if (p.preview) return { total: ops.length, counts, outDir: o.outDir, mode: o.mode };
    if (o.mode === 'dry') { const out = { dry: true, total: ops.length, counts, outDir: o.outDir, mode: 'dry' }; this.emit('sort:done', out); return out; }
    if (!ops.length) { const out = { total: 0, done: 0, failed: 0, counts, outDir: o.outDir, mode: o.mode }; this.emit('sort:done', out); return out; }
    const job = { type: 'sort', abort: new AbortController() };
    if (!inline) this.job = job;
    await fsp.mkdir(o.outDir, { recursive: true });
    this.emit('sort:progress', { done: 0, total: ops.length });
    const r = await Sorter.execute(ops, o.mode, { signal: job.abort.signal, outDir: o.outDir, onProgress: (d, t, op) => this.emit('sort:progress', { done: d, total: t, name: path.basename(op.src) }) });
    const upd = [];
    if (o.mode === 'move') {
      for (const op of r.done) {
        const it = this.items.get(op.id);
        if (it) { it.path = op.dest; it.name = path.basename(op.dest); upd.push(lite(it)); }
      }
      if (upd.length) this.emit('items:update', upd);
    }
    if (!inline) this.job = null;
    const out = { total: ops.length, done: r.done.length, failed: r.failed.length, errors: r.failed.slice(0, 5).map((f) => f.error), counts, outDir: o.outDir, mode: o.mode, journal: r.journal, cancelled: job.abort.signal.aborted };
    this.emit('sort:done', out);
    return out;
  }

  async sortUndo(p) {
    if (this.busy()) return { error: 'BUSY' };
    let file = p.file;
    if (!file) { const js = await Sorter.listJournals(this.settings.outDir); const j = js.find((x) => !x.undone); if (!j) return { error: 'NO_JOURNAL' }; file = j.file; }
    const r = await Sorter.undo(file);
    const upd = [];
    for (const m of r.moved) {
      for (const it of this.items.values()) {
        if (it.path === m.from) { it.path = m.to; it.name = path.basename(m.to); upd.push(lite(it)); break; }
      }
    }
    if (upd.length) this.emit('items:update', upd);
    return { ...r, file };
  }

  // ---------- item actions ----------
  async trash(ids) {
    const paths = [];
    const removed = [];
    for (const id of ids) {
      const it = this.items.get(id);
      if (!it) continue;
      paths.push(it.path);
      removed.push(id);
    }
    const failed = await this.host.trash(paths);
    const ok = removed.filter((id, i) => !failed || !failed.includes(paths[i]));
    for (const id of ok) this.items.delete(id);
    this.emit('items:remove', ok);
    return { removed: ok.length, summary: this.summary() };
  }

  async fixExt(ids) {
    const upd = [];
    let n = 0;
    for (const id of ids) {
      const it = this.items.get(id);
      if (!it || !it.extMismatch) continue;
      try {
        const dest = await fixExtension(it);
        it.path = dest;
        it.name = path.basename(dest);
        it.ext = path.extname(dest).slice(1).toLowerCase();
        it.extMismatch = null;
        it.reasons = it.reasons.filter((r) => r.code !== 'EXT_MISMATCH');
        upd.push(lite(it));
        n++;
      } catch { /* skip */ }
    }
    if (upd.length) this.emit('items:update', upd);
    return { fixed: n };
  }

  async exportReport(p) {
    const lang = this.settings.lang;
    let list = [...this.items.values()];
    if (p.onlyProblems) list = list.filter((i) => i.status !== 'ok');
    const fmt = p.format || 'html';
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const dest = p.dest || (this.host.saveDialog ? await this.host.saveDialog({ defaultPath: path.join(this.settings.outDir || this.host.home || os.homedir(), `MediaDoctor-report-${stamp}.${fmt}`), ext: fmt }) : null);
    if (!dest) return { cancelled: true };
    const sum = this.summary();
    const body = fmt === 'csv' ? Report.csv(list, lang) : fmt === 'json' ? Report.json(list, sum) : Report.html(list, sum, lang);
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.writeFile(dest, body, 'utf8');
    return { path: dest, count: list.length };
  }
}

module.exports = { Controller, DEFAULTS, STATUSES };
