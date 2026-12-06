'use strict';
// CSV / JSON / HTML reports.
const I18N = require('../renderer/i18n.js');
const { humanSize } = require('./util');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const csvCell = (s) => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;

function reasonsText(item, lang) {
  return (item.reasons || []).filter((r) => r.sev !== 'info' || r.code === 'EXT_MISMATCH').map((r) => I18N.reason(lang, r)).join(' | ');
}
function infoText(item) {
  const i = item.info || {};
  const parts = [];
  if (i.width && i.height) parts.push(`${i.width}x${i.height}`);
  if (i.duration) parts.push(`${i.duration.toFixed(1)}s`);
  if (i.vcodec) parts.push(i.vcodec);
  if (i.acodec) parts.push(i.acodec);
  return parts.join(' ');
}
function statusOf(item, lang) {
  if (item.repaired && item.repaired.ok) return I18N.t(lang, item.repaired.partial ? 'cat.repairedPartial' : 'cat.repaired');
  return I18N.t(lang, `cat.${item.status}`);
}

function csv(items, lang) {
  const t = (k) => I18N.t(lang, k);
  const head = [t('col.name'), t('col.type'), t('col.size'), t('col.status'), t('col.details'), t('col.info'), t('col.path'), t('col.repaired')];
  const rows = items.map((i) => [i.name, t(`kind.${i.kind}`), i.size, statusOf(i, lang), reasonsText(i, lang), infoText(i), i.path, i.repaired && i.repaired.ok ? i.repaired.path : ''].map(csvCell).join(','));
  return '﻿' + [head.map(csvCell).join(','), ...rows].join('\r\n');
}

function json(items, summary) {
  return JSON.stringify({ generatedAt: new Date().toISOString(), summary, items: items.map(({ flags, ...r }) => r) }, null, 1);
}

function html(items, s, lang) {
  const t = (k, a) => I18N.t(lang, k, a);
  const rtl = lang === 'ar';
  const rows = items.map((i) => {
    const cls = i.repaired && i.repaired.ok ? 'rep' : i.status;
    return `<tr class="${cls}"><td>${esc(i.name)}</td><td>${esc(t(`kind.${i.kind}`))}</td><td>${humanSize(i.size)}</td><td><span class="b ${cls}">${esc(statusOf(i, lang))}</span></td><td>${esc(reasonsText(i, lang))}</td><td dir="ltr">${esc(infoText(i))}</td><td dir="ltr" class="p">${esc(i.path)}</td></tr>`;
  }).join('\n');
  const card = (label, n, c) => `<div class="card ${c}"><b>${n}</b><span>${esc(label)}</span></div>`;
  return `<!doctype html><html lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>MediaDoctor</title>
<style>
body{font:14px -apple-system,Segoe UI,Tahoma,sans-serif;margin:0;background:#0f1420;color:#e8ecf5;padding:32px}
h1{margin:0 0 4px;font-size:26px}.sub{color:#8b96b0;margin-bottom:24px}
.cards{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:24px}.card{background:#171e2e;border-radius:12px;padding:14px 20px;min-width:110px;border-top:3px solid #3a4560}
.card b{display:block;font-size:26px}.card span{color:#8b96b0;font-size:12px}.card.ok{border-color:#2ecc8f}.card.warn{border-color:#f5b83d}.card.corrupt{border-color:#ff5d6c}.card.rep{border-color:#5aa9ff}
table{width:100%;border-collapse:collapse;background:#171e2e;border-radius:12px;overflow:hidden}
th,td{padding:8px 12px;text-align:start;border-bottom:1px solid #222b40;vertical-align:top}th{background:#1d2638;color:#9aa6c2;font-weight:600}
td.p{color:#7f8aa6;font-size:12px;word-break:break-all}.b{padding:2px 10px;border-radius:99px;font-size:12px;font-weight:600}
.b.ok{background:#12382c;color:#2ecc8f}.b.warn{background:#3d3115;color:#f5b83d}.b.corrupt{background:#401a20;color:#ff5d6c}.b.rep{background:#16304d;color:#5aa9ff}.b.skip,.b.error{background:#2a3144;color:#9aa6c2}
</style></head><body>
<h1>MediaDoctor</h1><div class="sub">${esc(new Date().toLocaleString(lang === 'ar' ? 'ar' : 'en'))} · ${items.length} ${esc(t('report.files'))}</div>
<div class="cards">${card(t('stat.total'), s.total, '')}${card(t('cat.ok'), s.ok, 'ok')}${card(t('cat.warn'), s.warn, 'warn')}${card(t('cat.corrupt'), s.corrupt, 'corrupt')}${card(t('cat.repaired'), s.repaired, 'rep')}${card(t('cat.dup'), s.dup, '')}</div>
<table><thead><tr><th>${esc(t('col.name'))}</th><th>${esc(t('col.type'))}</th><th>${esc(t('col.size'))}</th><th>${esc(t('col.status'))}</th><th>${esc(t('col.details'))}</th><th>${esc(t('col.info'))}</th><th>${esc(t('col.path'))}</th></tr></thead><tbody>
${rows}
</tbody></table></body></html>`;
}

module.exports = { csv, json, html };
