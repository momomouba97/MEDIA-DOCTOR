'use strict';
/* MediaDoctor renderer: vanilla JS, no build step. */
(() => {
  const api = window.api;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const S = {
    settings: null, bins: null, view: 'setup', items: [], byId: new Map(), view_: [], filter: 'all', kind: 'all', q: '', sort: 'status',
    sel: new Set(), cursor: -1, anchor: -1, summary: null, scanning: false, paused: false, phase: '', job: null, platform: 'darwin', cpus: 4, lastFeed: [],
  };
  const lang = () => (S.settings && S.settings.lang) || 'ar';
  const t = (k, a) => I18N.t(lang(), k, a);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (n, c = '') => `<svg class="i ${c}"><use href="#i-${n}"/></svg>`;
  const fmtSize = (n) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${u[i]}`; };
  const fmtTime = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
  const fileUrl = (p) => 'file://' + p.split('/').map(encodeURIComponent).join('/');
  const kindIcon = { image: 'image', audio: 'music', video: 'film' };
  const ROW_H = 52;

  // ---------- i18n ----------
  function applyI18n() {
    const l = lang();
    document.documentElement.lang = l;
    document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
    $$('[data-i18n]').forEach((e) => { e.textContent = t(e.dataset.i18n); });
    $$('[data-i18n-ph]').forEach((e) => { e.placeholder = t(e.dataset.i18nPh); });
    $$('[data-i18n-title]').forEach((e) => { e.title = t(e.dataset.i18nTitle); });
    renderEngine();
    renderSetupHints();
    if (S.summary) renderStats();
    renderToolbarLabels();
    renderList(true);
    renderDetail();
    renderSources();
  }

  // ---------- helpers ----------
  function toast(msg, kind = 'ok', ms = 4200) {
    const d = document.createElement('div');
    d.className = `toast ${kind}`;
    d.innerHTML = `${ic(kind === 'bad' ? 'warn' : kind === 'warn' ? 'info' : 'check')}<span>${esc(msg)}</span>`;
    $('#toasts').appendChild(d);
    setTimeout(() => d.remove(), ms);
  }
  const errText = (code) => t(`err.${code}`) || code;
  function showView(v) {
    S.view = v;
    $$('.view').forEach((e) => e.classList.toggle('active', e.id === `view-${v}`));
    if (v === 'results') { renderList(true); }
  }
  function modal(html, onMount) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="overlay"><div class="modal">${html}</div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelector('.overlay').addEventListener('mousedown', (e) => { if (e.target.classList.contains('overlay')) close(); });
    if (onMount) onMount(root.querySelector('.modal'), close);
    return close;
  }
  const confirmBox = (title, body, okLabel, danger) => new Promise((res) => {
    modal(`<h2>${esc(title)}</h2><p>${body}</p><div class="btns"><button class="btn" data-a="no">${esc(t('common.cancel'))}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="yes">${esc(okLabel)}</button></div>`, (m, close) => {
      m.addEventListener('click', (e) => { const a = e.target.closest('[data-a]'); if (!a) return; close(); res(a.dataset.a === 'yes'); });
    });
  });

  // ---------- engine chip ----------
  function renderEngine() {
    const b = S.bins; if (!b) return;
    const chip = $('#engine-chip');
    chip.classList.toggle('bad', !b.ok);
    $('#engine-txt').textContent = b.ok ? `${t('engine.ready')} · ffmpeg ${(b.version || '').split('-')[0]}` : t('engine.missing');
    chip.title = b.ok ? t('engine.tip', { src: b.source }) : t('engine.missingTip', { p: (b.problems || []).join(', ') });
  }

  // ---------- setup ----------
  function renderSources() {
    const box = $('#sources'); if (!S.settings) return;
    box.innerHTML = S.settings.sources.map((p, i) => `<div class="src" title="${esc(p)}"><button data-rm="${i}">${ic('x', 'sm')}</button><span>${esc(p)}</span></div>`).join('');
  }
  function renderSetupHints() {
    if (!S.settings) return;
    const s = S.settings;
    $('#depth-desc').textContent = t(`depth.${s.depth}.desc`);
    $('#mode-desc').textContent = t(`mode.${s.mode}.desc`);
    $('#rmode-desc').textContent = t(`rmode.${s.repairMode}.desc`);
    $('#start-summary').innerHTML = t('setup.summary', { n: s.sources.length, depth: t(`depth.${s.depth}`), mode: t(`mode.${s.mode}`) }).replace(/\[(.+?)\]/g, '<b>$1</b>');
    $('#outdir-path').textContent = s.outDir || '—';
    $('#outdir-path').title = s.outDir || '';
    $('#workers-val').textContent = s.workers;
    $$('#seg-depth button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.depth));
    $$('#seg-mode button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.mode));
    $$('#kinds .kind-chip').forEach((b) => b.classList.toggle('on', !!s.kinds[b.dataset.kind]));
    $('#opt-movedup').disabled = !s.detectDup;
    $('#opt-hw').disabled = !(S.bins && S.bins.hasVideoToolbox);
  }
  function fillSetup() {
    const s = S.settings;
    $('#opt-tolerance').value = s.tolerance; $('#opt-recursive').checked = s.recursive;
    $('#opt-group').checked = s.groupByType; $('#opt-structure').checked = s.keepStructure; $('#opt-warnas').value = s.warnAs;
    $('#opt-autorepair').checked = s.autoRepair; $('#opt-repairmode').value = s.repairMode; $('#opt-hw').checked = s.hwEncode && !!(S.bins && S.bins.hasVideoToolbox);
    $('#opt-dup').checked = s.detectDup; $('#opt-movedup').checked = s.moveDuplicates; $('#opt-fixext').checked = s.fixExt; $('#opt-autosort').checked = s.autoSort;
    $('#opt-workers').max = Math.max(8, S.cpus * 2); $('#opt-workers').value = s.workers; $('#opt-timeout').value = String(s.timeoutMult);
    $('#opt-exclude').value = (s.exclude || []).join(', '); $('#opt-min').value = s.minSize ? Math.round(s.minSize / 1024) : ''; $('#opt-max').value = s.maxSizeMB || '';
    $('#opt-hidden').checked = s.hidden; $('#opt-sniff').checked = s.sniffAll; $('#opt-mismatch').checked = s.flagExtMismatch; $('#opt-notify').checked = s.notify;
    document.documentElement.dataset.theme = s.theme;
    renderSources(); renderSetupHints();
  }
  function readSetup() {
    const s = S.settings;
    s.tolerance = $('#opt-tolerance').value; s.recursive = $('#opt-recursive').checked;
    s.groupByType = $('#opt-group').checked; s.keepStructure = $('#opt-structure').checked; s.warnAs = $('#opt-warnas').value;
    s.autoRepair = $('#opt-autorepair').checked; s.repairMode = $('#opt-repairmode').value; s.hwEncode = $('#opt-hw').checked;
    s.detectDup = $('#opt-dup').checked; s.moveDuplicates = $('#opt-movedup').checked && s.detectDup; s.fixExt = $('#opt-fixext').checked; s.autoSort = $('#opt-autosort').checked;
    s.workers = +$('#opt-workers').value; s.timeoutMult = +$('#opt-timeout').value;
    s.exclude = $('#opt-exclude').value.split(',').map((x) => x.trim()).filter(Boolean);
    s.minSize = Math.max(0, +$('#opt-min').value || 0) * 1024; s.maxSizeMB = Math.max(0, +$('#opt-max').value || 0);
    s.hidden = $('#opt-hidden').checked; s.sniffAll = $('#opt-sniff').checked; s.flagExtMismatch = $('#opt-mismatch').checked; s.notify = $('#opt-notify').checked;
    renderSetupHints();
    api.invoke('settings:save', s);
  }
  async function addSources(paths) {
    if (!paths || !paths.length) return;
    const set = new Set(S.settings.sources);
    paths.forEach((p) => set.add(p));
    S.settings.sources = [...set];
    renderSources(); renderSetupHints(); api.invoke('settings:save', S.settings);
  }

  async function startScan() {
    readSetup();
    if (!S.settings.sources.length) { toast(errText('NO_SOURCES'), 'warn'); return; }
    const r = await api.invoke('scan:start', { settings: S.settings });
    if (r && r.error) { toast(errText(r.error), 'bad'); return; }
    S.items = []; S.byId.clear(); S.sel.clear(); S.summary = null; S.lastFeed = []; S.scanning = true; S.paused = false; S.filter = 'all'; S.cursor = -1;
    $('#scan-feed').innerHTML = `<div class="empty">${esc(t('scan.feedEmpty'))}</div>`;
    ['ok', 'warn', 'corrupt', 'skip'].forEach((k) => { $(`#sc-${k}`).textContent = '0'; });
    $('#live-stats').classList.remove('hidden'); setRing(0, ''); showView('scan'); setPhase('indexing');
  }

  // ---------- scanning view ----------
  function setRing(frac, sub) {
    const f = Math.max(0, Math.min(1, frac));
    $('#ring').style.strokeDashoffset = String(326.7 * (1 - f));
    $('#ring-pct').textContent = `${Math.floor(f * 100)}%`;
    $('#ring-sub').textContent = sub || '';
  }
  function setPhase(p) {
    S.phase = p;
    $('#scan-title').textContent = t(`phase.${p}`);
    $('#btn-pause').classList.toggle('hidden', !['checking', 'paused', 'indexing'].includes(p));
    const paused = p === 'paused';
    $('#btn-pause').innerHTML = `${ic(paused ? 'play' : 'pause')}<span>${esc(t(paused ? 'scan.resume' : 'scan.pause'))}</span>`;
    $('#live-stats').classList.toggle('hidden', ['repairing', 'sorting'].includes(p));
  }
  function onProgress(d) {
    if (S.view !== 'scan') return;
    if (d.phase === 'indexing') { setRing(0, t('scan.found', { n: d.found || 0 })); return; }
    if (d.phase === 'dedup') { setRing(d.total ? d.done / d.total : 0, `${d.done || 0}/${d.total || 0}`); return; }
    const c = d.counts || {};
    $('#sc-ok').textContent = c.ok || 0; $('#sc-warn').textContent = c.warn || 0; $('#sc-corrupt').textContent = c.corrupt || 0; $('#sc-skip').textContent = (c.skip || 0) + (c.error || 0);
    setRing(d.total ? d.done / d.total : 0, `${d.done}/${d.total}`);
    $('#scan-current').textContent = d.current || '';
    $('#scan-rate').textContent = d.rate ? `${d.rate.toFixed(d.rate < 10 ? 1 : 0)} ${t('scan.perSec')}` : '–';
    $('#scan-eta').textContent = d.eta != null && d.done > 5 ? fmtTime(d.eta) : '–';
    $('#scan-elapsed').textContent = fmtTime(d.elapsed || 0);
  }
  function onBatch(list) {
    for (const it of list) { S.items.push(it); S.byId.set(it.id, it); }
    const bad = list.filter((i) => i.status === 'corrupt').slice(-4);
    if (bad.length && S.view === 'scan') {
      S.lastFeed = [...S.lastFeed, ...bad].slice(-5);
      $('#scan-feed').innerHTML = S.lastFeed.slice().reverse().map((i) => `<div class="fi">${ic(kindIcon[i.kind] || 'image', 'sm')}<span class="n">${esc(i.name)}</span><span class="r">${esc(firstReason(i))}</span></div>`).join('');
    }
  }
  const firstReason = (it) => { const r = (it.reasons || []).find((x) => x.sev === 'corrupt') || (it.reasons || []).find((x) => x.sev === 'warn'); return r ? I18N.reason(lang(), r) : ''; };

  // ---------- results ----------
  const STATUS_ORDER = { corrupt: 0, warn: 1, error: 2, ok: 3, skip: 4 };
  function catOf(it) {
    if (it.repaired && it.repaired.ok) return 'repaired';
    return it.status;
  }
  function matchesFilter(it) {
    const f = S.filter;
    if (f === 'all') return true;
    if (f === 'repaired') return !!(it.repaired && it.repaired.ok);
    if (f === 'dup') return !!it.dup;
    if (f === 'ext') return !!it.extMismatch;
    if (f === 'skip') return it.status === 'skip' || it.status === 'error';
    return it.status === f;
  }
  function rebuildView() {
    const q = S.q.trim().toLowerCase();
    let v = S.items.filter((it) => matchesFilter(it) && (S.kind === 'all' || it.kind === S.kind) && (!q || it.name.toLowerCase().includes(q) || it.path.toLowerCase().includes(q)));
    const cmp = {
      status: (a, b) => (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
      size: (a, b) => b.size - a.size,
      kind: (a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name),
      path: (a, b) => a.path.localeCompare(b.path),
      scan: (a, b) => a.id - b.id,
    }[S.sort] || ((a, b) => a.id - b.id);
    v.sort(cmp);
    S.view_ = v;
  }
  function computeSummary() {
    const s = { total: 0, ok: 0, warn: 0, corrupt: 0, skip: 0, error: 0, repaired: 0, dup: 0, ext: 0 };
    for (const it of S.items) {
      s.total++; s[it.status] = (s[it.status] || 0) + 1;
      if (it.repaired && it.repaired.ok) s.repaired++;
      if (it.dup) s.dup++;
      if (it.extMismatch) s.ext++;
    }
    S.summary = s;
    return s;
  }
  function renderStats() {
    const s = computeSummary();
    const defs = [['all', 'stat.total', s.total, ''], ['ok', 'cat.ok', s.ok, 'ok'], ['warn', 'cat.warn', s.warn, 'warn'], ['corrupt', 'cat.corrupt', s.corrupt, 'corrupt'], ['repaired', 'cat.repaired', s.repaired, 'repaired'], ['dup', 'cat.dup', s.dup, 'dup'], ['ext', 'cat.ext', s.ext, ''], ['skip', 'cat.skip', s.skip + s.error, '']];
    $('#stat-cards').innerHTML = defs.map(([k, lbl, n, c]) => `<button class="sc ${c} ${S.filter === k ? 'active' : ''}" data-f="${k}"><b>${n}</b><span>${esc(t(lbl))}</span></button>`).join('');
  }
  function renderToolbarLabels() {
    const bad = S.items.filter((i) => i.status === 'corrupt' && !(i.repaired && i.repaired.ok)).length;
    $('#lbl-repair-all').textContent = t('act.repairAll', { n: bad });
    $('#btn-repair-all').disabled = bad === 0 || S.scanning || !!S.job;
    $('#lbl-repair-sel').textContent = t('act.repairSel', { n: S.sel.size });
    $('#btn-repair-sel').disabled = S.sel.size === 0 || !!S.job;
    $('#sel-info').textContent = S.sel.size ? t('res.selected', { n: S.sel.size }) : '';
    $('#count-info').textContent = t('res.showing', { a: S.view_.length, b: S.items.length });
  }

  const rowsEl = () => $('#rows');
  function rowHtml(it, idx) {
    const sel = S.sel.has(it.id);
    const cat = catOf(it);
    const thumb = it.kind === 'image' && it.status !== 'corrupt' ? `<img loading="lazy" decoding="async" src="${esc(fileUrl(it.path))}" data-fb="${kindIcon[it.kind]}">` : ic(kindIcon[it.kind] || 'image');
    const dir = it.path.slice(0, it.path.length - it.name.length - 1);
    let badge = `<span class="badge ${cat}">${esc(t(`cat.${cat}`))}</span>`;
    if (it.dup && cat !== 'corrupt') badge += ` <span class="badge dup" title="${esc(it.dup.ofPath || '')}">${ic('copy', 'sm')}</span>`;
    const detail = cat === 'repaired' ? t(it.repaired.partial ? 'rep.partialShort' : 'rep.okShort', { s: t(`strat.${it.repaired.strategy}`) }) : (firstReason(it) || (it.extMismatch ? I18N.reason(lang(), it.reasons.find((r) => r.code === 'EXT_MISMATCH')) : ''));
    return `<div class="lrow ${sel ? 'sel' : ''}" data-id="${it.id}" data-i="${idx}" style="position:absolute;top:${idx * ROW_H}px;inset-inline:0">
      <input type="checkbox" class="cb" ${sel ? 'checked' : ''}><div class="thumb">${thumb}</div>
      <div class="nm"><b>${esc(it.name)}</b><small>${esc(dir)}</small></div>
      <div class="cell">${esc(t(`kind.${it.kind}`))} · ${esc((it.ext || '').toUpperCase())}</div><div class="cell" style="direction:ltr;text-align:start">${fmtSize(it.size)}</div>
      <div>${badge}</div><div class="dt" title="${esc(detail)}">${esc(detail)}</div></div>`;
  }
  let renderQueued = false;
  function renderList(rebuild) {
    if (S.view !== 'results') return;
    if (rebuild) { rebuildView(); renderStats(); }
    const list = $('#list');
    list.firstElementChild.style.height = `${S.view_.length * ROW_H}px`;
    $('#empty-list').classList.toggle('hidden', S.view_.length > 0);
    const top = list.scrollTop, h = list.clientHeight || 600;
    const a = Math.max(0, Math.floor(top / ROW_H) - 6), b = Math.min(S.view_.length, Math.ceil((top + h) / ROW_H) + 6);
    let out = '';
    for (let i = a; i < b; i++) out += rowHtml(S.view_[i], i);
    rowsEl().innerHTML = out;
    renderToolbarLabels();
    $('#chk-all').checked = S.view_.length > 0 && S.view_.every((i) => S.sel.has(i.id));
  }
  const queueRender = (rebuild) => { if (renderQueued && !rebuild) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; renderList(rebuild); renderDetail(); }); };

  function selectRow(idx, ev) {
    const it = S.view_[idx]; if (!it) return;
    if (ev && ev.shiftKey && S.anchor >= 0) {
      const [a, b] = [Math.min(S.anchor, idx), Math.max(S.anchor, idx)];
      if (!(ev.metaKey || ev.ctrlKey)) S.sel.clear();
      for (let i = a; i <= b; i++) S.sel.add(S.view_[i].id);
    } else if (ev && (ev.metaKey || ev.ctrlKey || ev.target.classList.contains('cb'))) {
      if (S.sel.has(it.id)) S.sel.delete(it.id); else S.sel.add(it.id);
      S.anchor = idx;
    } else { S.sel.clear(); S.sel.add(it.id); S.anchor = idx; }
    S.cursor = idx;
    renderList(false); renderDetail();
  }
  function ensureVisible(idx) {
    const list = $('#list'); const y = idx * ROW_H;
    if (y < list.scrollTop) list.scrollTop = y; else if (y + ROW_H > list.scrollTop + list.clientHeight) list.scrollTop = y + ROW_H - list.clientHeight;
  }

  // ---------- details ----------
  function selectedItems() { return [...S.sel].map((id) => S.byId.get(id)).filter(Boolean); }
  function infoRows(it) {
    const i = it.info || {}; const rows = [];
    const add = (k, v) => { if (v !== undefined && v !== null && v !== '') rows.push([t(k), v]); };
    add('info.format', it.fmt ? it.fmt.toUpperCase() : (i.container || ''));
    if (i.width && i.height) add('info.resolution', `${i.width} × ${i.height}`);
    if (i.duration) add('info.duration', fmtTime(i.duration) + (i.duration < 60 ? ` (${i.duration.toFixed(1)}s)` : ''));
    add('info.vcodec', i.vcodec); add('info.acodec', i.acodec);
    if (i.fps) add('info.fps', i.fps);
    if (i.bitrate) add('info.bitrate', `${Math.round(i.bitrate / 1000)} kbps`);
    if (i.sampleRate) add('info.sampleRate', `${i.sampleRate} Hz`);
    if (i.channels) add('info.channels', i.channels);
    add('info.size', `${fmtSize(it.size)} (${it.size.toLocaleString()} B)`);
    return rows;
  }
  function previewHtml(it, p, isRep) {
    const kind = isRep && it.repaired.path && /\.(m4a|mp3|wav|flac|ogg|opus)$/i.test(it.repaired.path) ? 'audio' : it.kind;
    const url = esc(fileUrl(p));
    if (kind === 'image') return `<div class="pv"><img src="${url}" data-pverr="1"></div>`;
    if (kind === 'audio') return `<div class="pv"><audio controls preload="metadata" src="${url}" data-pverr="1"></audio></div>`;
    return `<div class="pv"><video controls preload="metadata" src="${url}" data-pverr="1"></video></div>`;
  }
  function renderDetail() {
    const el = $('#detail'); if (S.view !== 'results') return;
    const sel = selectedItems();
    if (!sel.length) { el.innerHTML = `<div class="none">${ic('eye', 'lg')}<div style="margin-top:8px">${esc(t('det.none'))}</div></div>`; return; }
    if (sel.length > 1) {
      const bad = sel.filter((i) => i.status === 'corrupt').length;
      el.innerHTML = `<div class="dname" style="direction:inherit">${esc(t('res.selected', { n: sel.length }))}</div><div class="hint">${esc(t('det.multiHint', { bad }))}</div>
        <div class="actions"><button class="btn sm" data-act="repair">${ic('wrench', 'sm')}${esc(t('det.repair'))}</button><button class="btn sm" data-act="recheck">${ic('refresh', 'sm')}${esc(t('det.recheck'))}</button>
        <button class="btn sm" data-act="fixext">${ic('tag', 'sm')}${esc(t('det.fixExt'))}</button><button class="btn sm danger" data-act="trash">${ic('trash', 'sm')}${esc(t('det.trash'))}</button></div>`;
      return;
    }
    const it = sel[0]; const cat = catOf(it);
    const reasons = (it.reasons || []).map((r) => {
      const sev = r.sev === 'corrupt' ? 'corrupt' : r.sev === 'warn' ? 'warn' : 'info';
      return `<div class="rs ${sev}">${ic(sev === 'corrupt' ? 'x' : sev === 'warn' ? 'warn' : 'info', 'sm')}<span>${esc(I18N.reason(lang(), r))}</span></div>`;
    }).join('') || `<div class="rs ok">${ic('check', 'sm')}<span>${esc(t('det.healthy'))}</span></div>`;
    const kv = infoRows(it).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
    let rep = '';
    if (it.repaired) {
      if (it.repaired.ok) {
        const r = it.repaired;
        rep = `<div class="repbox"><b>${esc(t(r.partial ? 'rep.partialTitle' : 'rep.okTitle'))}</b><div>${esc(t('rep.method'))}: ${esc(t(`strat.${r.strategy}`))}${r.recovered != null ? ` · ${esc(t('rep.recovered', { p: Math.round(r.recovered * 100) }))}` : ''}</div>${r.partial ? `<div class="hint" style="margin:0;min-height:0">${esc(t(it.kind === 'image' ? 'rep.partialImgHint' : 'rep.partialHint'))}</div>` : ''}
          <div style="direction:ltr;text-align:start;color:var(--faint);font-size:12px;word-break:break-all">${esc(r.path)}</div>${previewHtml(it, r.path, true)}
          <div class="actions"><button class="btn sm" data-act="reveal-rep">${ic('reveal', 'sm')}${esc(t('det.reveal'))}</button><button class="btn sm" data-act="open-rep">${ic('play', 'sm')}${esc(t('det.open'))}</button></div></div>`;
      } else rep = `<div class="repbox fail"><b>${esc(t('rep.failTitle'))}</b><div class="hint" style="margin:0;min-height:0">${esc(t(hasNoMoov(it) ? 'rep.noMoovHint' : 'rep.failHint'))}</div></div>`;
    }
    const canRepair = it.status === 'corrupt' || it.status === 'warn';
    el.innerHTML = `${it.status === 'corrupt' && it.kind !== 'image' ? `<div class="pv" style="min-height:90px"><div class="pv-err">${ic(kindIcon[it.kind], 'lg')}<br>${esc(t('det.noPreviewBad'))}<br><button class="btn sm" style="margin-top:8px" data-act="tryprev">${ic('eye', 'sm')}${esc(t('det.tryPreview'))}</button></div></div>` : previewHtml(it, it.path)}
      <div><div class="dname">${esc(it.name)}</div><div class="dpath">${esc(it.path)}</div></div>
      <div><span class="badge ${cat}">${esc(t(`cat.${cat}`))}</span>${it.dup ? ` <span class="badge dup">${esc(t('cat.dup'))}</span>` : ''}</div>
      <div class="sect">${esc(t('det.diagnosis'))}</div><div class="reasons">${reasons}</div>
      ${rep}
      ${kv ? `<div class="sect">${esc(t('det.info'))}</div><dl class="kv">${kv}</dl>` : ''}
      ${it.dup ? `<div class="sect">${esc(t('det.dupOf'))}</div><div class="dpath">${esc(it.dup.ofPath || '')}</div>` : ''}
      ${it.errors && it.errors.length ? `<div class="sect">${esc(t('det.raw'))}</div><div class="rawlog">${it.errors.map(esc).join('<br>')}</div>` : ''}
      <div class="actions">
        ${canRepair ? `<button class="btn sm primary" data-act="repair">${ic('wrench', 'sm')}${esc(t('det.repair'))}</button>` : ''}
        <button class="btn sm" data-act="recheck">${ic('refresh', 'sm')}${esc(t('det.recheck'))}</button>
        ${it.extMismatch ? `<button class="btn sm" data-act="fixext">${ic('tag', 'sm')}${esc(t('det.fixExt'))}</button>` : ''}
        <button class="btn sm" data-act="reveal">${ic('reveal', 'sm')}${esc(t('det.reveal'))}</button>
        <button class="btn sm" data-act="open">${ic('play', 'sm')}${esc(t('det.open'))}</button>
        <button class="btn sm danger" data-act="trash">${ic('trash', 'sm')}${esc(t('det.trash'))}</button>
      </div>`;
  }
  const hasNoMoov = (it) => (it.reasons || []).some((r) => r.code === 'MP4_NO_MOOV' || r.code === 'MP4_TRUNCATED_MOOV');

  async function detailAction(act) {
    const sel = selectedItems(); if (!sel.length) return;
    const ids = sel.map((i) => i.id); const it = sel[0];
    if (act === 'reveal') api.invoke('item:reveal', { id: it.id });
    else if (act === 'open') api.invoke('item:open', { id: it.id });
    else if (act === 'reveal-rep') api.invoke('item:reveal', { id: it.id, repaired: true });
    else if (act === 'open-rep') api.invoke('item:open', { id: it.id, repaired: true });
    else if (act === 'tryprev') { const pv = $('#detail .pv'); pv.innerHTML = previewHtml(it, it.path).replace(/^<div class="pv">|<\/div>$/g, ''); }
    else if (act === 'repair') startRepair(ids);
    else if (act === 'recheck') { const r = await api.invoke('item:recheck', { ids }); toast(t('toast.rechecked', { n: r.updated })); }
    else if (act === 'fixext') { const r = await api.invoke('item:fixext', { ids }); toast(t('toast.fixedExt', { n: r.fixed }), r.fixed ? 'ok' : 'warn'); }
    else if (act === 'trash') {
      if (!(await confirmBox(t('det.trash'), esc(t('confirm.trash', { n: ids.length })), t('det.trash'), true))) return;
      const r = await api.invoke('item:trash', { ids });
      toast(t('toast.trashed', { n: r.removed }));
    }
  }

  // ---------- jobs ----------
  async function startRepair(ids) {
    const r = await api.invoke('repair:start', ids ? { ids } : { all: true });
    if (r && r.error) toast(errText(r.error), 'bad');
    else if (r && r.total === 0) toast(t('toast.nothingToRepair'), 'warn');
    else { S.job = 'repair'; showJobBar(); }
  }
  function showJobBar() { /* progress shown through toast-like overlay */ renderToolbarLabels(); }
  let jobModal = null;
  function jobProgress(kind, d) {
    const label = kind === 'repair' ? t('job.repairing', { a: d.done, b: d.total }) : t('job.sorting', { a: d.done, b: d.total });
    if (!jobModal) {
      jobModal = modal(`<h2 id="jm-title"></h2><p id="jm-name" style="direction:ltr;text-align:start;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></p><div class="pbar"><i id="jm-bar"></i></div><p id="jm-step" style="margin:10px 0 0"></p><div class="btns"><button class="btn danger" data-a="cancel">${esc(t('scan.cancel'))}</button></div>`, (m) => {
        m.addEventListener('click', (e) => { if (e.target.closest('[data-a=cancel]')) api.invoke('job:cancel'); });
      });
    }
    const T = $('#jm-title'); if (!T) return;
    T.textContent = label; $('#jm-name').textContent = d.name || '';
    $('#jm-bar').style.width = `${d.total ? Math.round((d.done / d.total) * 100) : 0}%`;
    $('#jm-step').textContent = d.step ? t('job.step', { s: t(`strat.${d.step}`), i: d.stepIndex, n: d.stepTotal }) : '';
  }
  function closeJob() { if (jobModal) { jobModal(); jobModal = null; } S.job = null; }

  async function doSort() {
    readSetup();
    const pv = await api.invoke('sort:preview', S.sel.size > 1 ? { ids: [...S.sel] } : {});
    if (pv.error) { toast(errText(pv.error), 'bad'); return; }
    const c = pv.counts; const mode = S.settings.mode;
    if (!pv.total) { toast(t('toast.nothingToSort'), 'warn'); return; }
    const rows = [['ok', 'cat.ok', c.ok], ['warn', 'cat.warn', c.warn], ['corrupt', 'cat.corrupt', c.corrupt], ['dup', 'cat.dup', c.dup]].filter((r) => r[2]).map(([k, l, n]) => `<div class="pl"><span class="badge ${k === 'dup' ? 'dup' : k}">${esc(t(l))}</span><code>${esc(I18N.folderOf(k))}</code><b>${n}</b></div>`).join('');
    modal(`<h2>${esc(t(mode === 'dry' ? 'sort.dryTitle' : 'sort.title'))}</h2><p>${esc(t(`mode.${mode}.desc`))}</p><div class="plan">${rows}</div>
      <p style="direction:ltr;text-align:start;color:var(--faint);font-size:12px;margin:0">${esc(pv.outDir)}</p>
      ${mode === 'move' ? `<p style="color:var(--warn);margin-top:10px">${esc(t('sort.moveWarn'))}</p>` : ''}
      <div class="btns"><button class="btn" data-a="no">${esc(t('common.cancel'))}</button><button class="btn primary" data-a="yes">${esc(t(mode === 'dry' ? 'sort.dryRun' : 'sort.run'))}</button></div>`, (m, close) => {
      m.addEventListener('click', async (e) => {
        const a = e.target.closest('[data-a]'); if (!a) return; close();
        if (a.dataset.a !== 'yes') return;
        S.job = 'sort';
        const r = await api.invoke('sort:start', S.sel.size > 1 ? { ids: [...S.sel] } : {});
        if (r && r.error) { closeJob(); toast(errText(r.error), 'bad'); }
      });
    });
  }

  async function showUndo() {
    const js = await api.invoke('journals:list', {});
    const rows = js.length ? js.map((j) => `<div class="jr"><div class="t">${esc(new Date(j.createdAt).toLocaleString(lang() === 'ar' ? 'ar' : 'en'))}<small>${esc(t(`mode.${j.mode}`))} · ${esc(t('undo.files', { n: j.count }))}${j.undone ? ' · ' + esc(t('undo.done')) : ''}</small></div><button class="btn sm" data-f="${esc(j.file)}" ${j.undone ? 'disabled' : ''}>${esc(t('act.undo'))}</button></div>`).join('') : `<p>${esc(t('undo.none'))}</p>`;
    modal(`<h2>${esc(t('undo.title'))}</h2><p>${esc(t('undo.desc'))}</p>${rows}<div class="btns"><button class="btn" data-a="x">${esc(t('common.close'))}</button></div>`, (m, close) => {
      m.addEventListener('click', async (e) => {
        if (e.target.closest('[data-a=x]')) return close();
        const b = e.target.closest('[data-f]'); if (!b) return;
        close();
        const r = await api.invoke('sort:undo', { file: b.dataset.f });
        if (r.error) toast(errText(r.error), 'bad'); else toast(t('undo.result', { a: r.restored, b: r.removed }));
      });
    });
  }

  function reportMenu(btn) {
    $$('.menu').forEach((m) => m.remove());
    const r = btn.getBoundingClientRect();
    const m = document.createElement('div'); m.className = 'menu';
    m.style.insetInlineStart = 'auto'; m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 230))}px`; m.style.top = `${r.top - 6}px`; m.style.transform = 'translateY(-100%)';
    m.innerHTML = ['html', 'csv', 'json'].map((f) => `<button data-f="${f}">${ic('report', 'sm')}${esc(t(`report.${f}`))}</button>`).join('') + `<button data-f="html" data-p="1">${ic('warn', 'sm')}${esc(t('report.problems'))}</button>`;
    document.body.appendChild(m);
    const off = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off, true); } };
    document.addEventListener('mousedown', off, true);
    m.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return; m.remove();
      const res = await api.invoke('report:export', { format: b.dataset.f, onlyProblems: !!b.dataset.p });
      if (res && res.path) { toast(t('toast.reportSaved', { n: res.count })); api.invoke('item:reveal', { path: res.path }); }
    });
  }

  // ---------- wiring ----------
  function wire() {
    $('#btn-pick').onclick = async () => addSources(await api.invoke('pick:folders'));
    $('#btn-outdir').onclick = async () => { const p = await api.invoke('pick:outdir'); if (p) { S.settings.outDir = p; renderSetupHints(); api.invoke('settings:save', S.settings); } };
    $('#sources').onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) { S.settings.sources.splice(+b.dataset.rm, 1); renderSources(); renderSetupHints(); api.invoke('settings:save', S.settings); } };
    const dz = $('#dropzone');
    ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', (e) => { const ps = [...e.dataTransfer.files].map((f) => api.pathFor(f)).filter(Boolean); addSources(ps); });
    document.addEventListener('dragover', (e) => e.preventDefault()); document.addEventListener('drop', (e) => e.preventDefault());
    $('#kinds').onclick = (e) => { const b = e.target.closest('.kind-chip'); if (!b) return; S.settings.kinds[b.dataset.kind] = !S.settings.kinds[b.dataset.kind]; renderSetupHints(); api.invoke('settings:save', S.settings); };
    $('#seg-depth').onclick = (e) => { const b = e.target.closest('button'); if (b) { S.settings.depth = b.dataset.v; renderSetupHints(); api.invoke('settings:save', S.settings); } };
    $('#seg-mode').onclick = (e) => { const b = e.target.closest('button'); if (b) { S.settings.mode = b.dataset.v; renderSetupHints(); api.invoke('settings:save', S.settings); } };
    $$('#view-setup input, #view-setup select').forEach((e) => e.addEventListener('change', readSetup));
    $('#opt-workers').addEventListener('input', () => { $('#workers-val').textContent = $('#opt-workers').value; });
    $('#btn-start').onclick = startScan;
    $('#btn-back-results').onclick = () => showView('results');
    $('#btn-pause').onclick = () => api.invoke(S.phase === 'paused' ? 'scan:resume' : 'scan:pause');
    $('#btn-cancel').onclick = () => api.invoke('scan:cancel');
    $('#btn-lang').onclick = () => { S.settings.lang = lang() === 'ar' ? 'en' : 'ar'; api.invoke('settings:save', S.settings); applyI18n(); };
    $('#btn-theme').onclick = () => { S.settings.theme = S.settings.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = S.settings.theme; api.invoke('settings:save', S.settings); };
    $('#engine-chip').onclick = async () => { S.bins = await api.invoke('bins:recheck'); renderEngine(); renderSetupHints(); };

    $('#stat-cards').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; S.filter = S.filter === b.dataset.f ? 'all' : b.dataset.f; $('#list').scrollTop = 0; renderList(true); };
    $('#kfilter').onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; S.kind = b.dataset.k; $$('#kfilter button').forEach((x) => x.classList.toggle('on', x === b)); $('#list').scrollTop = 0; renderList(true); };
    let qt; $('#search').oninput = (e) => { clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value; $('#list').scrollTop = 0; renderList(true); }, 140); };
    $('#sort-select').onchange = (e) => { S.sort = e.target.value; renderList(true); };
    $$('.lhead .s').forEach((h) => h.onclick = () => { S.sort = h.dataset.sort; $('#sort-select').value = S.sort; renderList(true); });
    $('#list').addEventListener('scroll', () => queueRender(false));
    window.addEventListener('resize', () => queueRender(false));
    $('#rows').addEventListener('click', (e) => { const r = e.target.closest('.lrow'); if (r) selectRow(+r.dataset.i, e); });
    $('#rows').addEventListener('dblclick', (e) => { const r = e.target.closest('.lrow'); if (r) api.invoke('item:open', { id: +r.dataset.id }); });
    document.addEventListener('error', (e) => {
      const el = e.target;
      if (el.tagName === 'IMG' && el.dataset.fb) { el.replaceWith(Object.assign(document.createElement('span'), { innerHTML: ic(el.dataset.fb) })); }
      else if (el.dataset && el.dataset.pverr) { const pv = el.closest('.pv'); if (pv) pv.innerHTML = `<div class="pv-err">${ic('warn', 'lg')}<br>${esc(t('det.cantPlay'))}</div>`; }
    }, true);
    $('#chk-all').onchange = (e) => { if (e.target.checked) S.view_.forEach((i) => S.sel.add(i.id)); else S.view_.forEach((i) => S.sel.delete(i.id)); renderList(false); renderDetail(); };
    $('#detail').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) detailAction(b.dataset.act); });
    $('#btn-sort').onclick = doSort;
    $('#btn-repair-all').onclick = () => startRepair(null);
    $('#btn-repair-sel').onclick = () => startRepair([...S.sel]);
    $('#btn-report').onclick = (e) => reportMenu(e.currentTarget);
    $('#btn-undo').onclick = showUndo;
    $('#btn-openout').onclick = () => api.invoke('outdir:open');
    $('#btn-newscan').onclick = () => { $('#btn-back-results').style.display = S.items.length ? '' : 'none'; showView('setup'); };

    document.addEventListener('keydown', (e) => {
      if (S.view !== 'results' || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.id !== 'chk-all') return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); const n = Math.max(0, Math.min(S.view_.length - 1, (S.cursor < 0 ? -1 : S.cursor) + (e.key === 'ArrowDown' ? 1 : -1)));
        selectRow(n, e.shiftKey ? { shiftKey: true, target: e.target } : null); ensureVisible(n); queueRender(false);
      } else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); S.view_.forEach((i) => S.sel.add(i.id)); renderList(false); renderDetail(); }
      else if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#search').focus(); }
      else if (e.key === 'Enter' && S.sel.size === 1) detailAction('open');
      else if ((e.key === 'Backspace' || e.key === 'Delete') && mod && S.sel.size) detailAction('trash');
      else if (e.key === 'Escape') { S.sel.clear(); renderList(false); renderDetail(); }
    });

    // ---- backend events ----
    api.on('scan:state', (d) => {
      if (d.phase === 'indexing' && d.reset) return;
      if (['repairing', 'sorting'].includes(d.phase)) { setPhase(d.phase); setRing(0, ''); return; }
      setPhase(d.phase);
    });
    api.on('scan:progress', onProgress);
    api.on('scan:batch', onBatch);
    api.on('items:update', (list) => { for (const u of list) { const i = S.items.findIndex((x) => x.id === u.id); if (i >= 0) S.items[i] = u; S.byId.set(u.id, u); } queueRender(true); });
    api.on('items:remove', (ids) => { const set = new Set(ids); S.items = S.items.filter((i) => !set.has(i.id)); ids.forEach((id) => { S.byId.delete(id); S.sel.delete(id); }); queueRender(true); });
    api.on('scan:done', (d) => {
      S.scanning = false;
      if (d.error) { toast(d.error, 'bad'); showView('setup'); return; }
      showView('results'); renderList(true); renderDetail();
      if (d.cancelled) toast(t('toast.cancelled'), 'warn'); else toast(t('toast.scanDone', { n: S.items.length, t: fmtTime(d.elapsed || 0) }));
    });
    api.on('repair:progress', (d) => {
      if (S.scanning) { setRing(d.total ? d.done / d.total : 0, `${d.done}/${d.total}`); $('#scan-current').textContent = d.name || ''; return; }
      jobProgress('repair', d);
    });
    api.on('repair:done', (d) => {
      closeJob(); renderList(true);
      if (S.scanning) return;
      if (d.total) toast(t('toast.repairDone', { a: d.ok, b: d.fail }), d.fail && !d.ok ? 'bad' : 'ok', 6000);
    });
    api.on('sort:progress', (d) => { if (S.scanning) { setRing(d.total ? d.done / d.total : 0, `${d.done}/${d.total}`); return; } jobProgress('sort', d); });
    api.on('sort:done', (d) => {
      closeJob();
      if (d.error) return;
      if (d.dry) toast(t('toast.dryDone', { n: d.total }), 'warn', 6000);
      else toast(t('toast.sortDone', { a: d.done, b: d.failed }), d.failed ? 'warn' : 'ok', 6000);
    });
  }

  // ---------- boot ----------
  async function boot() {
    const init = await api.invoke('init');
    S.settings = init.settings; S.bins = init.bins; S.platform = init.platform; S.cpus = init.cpus;
    if (S.platform === 'darwin') document.body.classList.add('mac');
    wire(); fillSetup(); applyI18n();
    if (init.items && init.items.length) { S.items = init.items; init.items.forEach((i) => S.byId.set(i.id, i)); $('#btn-back-results').style.display = ''; showView('results'); }
  }
  boot();
})();
