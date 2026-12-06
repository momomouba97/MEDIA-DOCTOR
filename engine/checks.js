'use strict';
// Per-file health check: sniff -> structure -> ffprobe -> decode.
const fs = require('fs');
const fsp = fs.promises;
const { readAt, runProc } = require('./util');
const F = require('./formats');

const BENIGN = [
  /deprecated pixel format/i, /estimating duration from bitrate/i, /unknown cover type/i, /incorrect bom/i,
  /non[- ]monoton/i, /invalid timestamps/i, /timestamps are unset/i, /using avstream\.codecpar/i,
  /no pixel format specified/i, /last message repeated/i, /discarding .* streams/i, /unsupported .* codec/i,
  /stream #\d+:\d+.*unsupported/i, /could not find codec parameters.*unspecified/i, /guessed channel layout/i,
  /referenced qt chapter track/i, /timecode/i, /id3v2\.\d.*invalid/i, /skipping .*id3/i, /unknown\/unsupported/i,
  /pts has no value/i, /dts out of order/i, /past duration .* too large/i, /queue input is backward/i,
  /changing video frame properties on the fly/i, /color range/i, /nominal pixel/i, /zero length/i,
  /cover art/i, /attached pic/i, /unsupported .* chunk/i, /invalid pixel aspect ratio/i,
];
const ERROR_RE = new RegExp([
  'invalid data', 'error while decoding', 'corrupt', 'truncat', 'missing picture', 'concealing', 'overread',
  'invalid nal', 'error splitting', 'non-existing (pps|sps)', 'reference picture missing', 'decode_slice_header',
  'no frame', 'invalid mb', 'bad vlc', 'eob marker', 'marker does not match', 'header missing', 'invalid frame',
  'crc', 'invalid sync|sync code|lost sync|no sync', 'premature end', 'unexpected end', 'read error', 'end mismatch',
  'invalid (level|sample|bit|vlc|code|dc|ac|run|coeff|index|stream|dimensions|size|data)', 'decode error',
  'missing mark', 'incomplete', 'moov atom not found', 'error reading', 'illegal', 'out of range', 'exceeds',
  'forbidden', 'failed to (decode|read)', 'error submitting', 'cabac', 'slice (end|too|header)', 'mmco',
  'co located', 'number of reference', 'mv unavailable', 'block unavailable', 'error at mb', 'bytestream',
  'damaged', 'bad (code|header|picture|marker)', 'skipped mb', 'mb_type', 'unsupported bit', 'partial file',
  'sample.* (size|offset)', 'invalid argument', 'could not find codec parameters', 'not enough data',
].join('|'), 'i');

function classifyLine(line) {
  if (BENIGN.some((r) => r.test(line))) return false;
  return ERROR_RE.test(line);
}

const TOL = { strict: { v: 0, a: 0 }, normal: { v: 3, a: 2 }, lenient: { v: 15, a: 8 } };

const IMAGE_NO_DECODE = new Set(['heic', 'avif', 'ico']);
const SEEK_POOR = new Set(['mpegts', 'mpegps']);

function pre(opts) {
  return ['-nostdin', '-hide_banner', '-v', 'warning', '-nostats', '-progress', 'pipe:1'];
}

function severityOf(reasons) {
  let s = 'ok';
  for (const r of reasons) {
    if (r.sev === 'corrupt') return 'corrupt';
    if (r.sev === 'warn') s = 'warn';
  }
  return s;
}

async function runDecode(bins, args, { timeoutMs, signal }) {
  const errors = [];
  let outSec = null;
  const r = await runProc(bins.ffmpeg, args, {
    timeoutMs,
    signal,
    onErrLine: (l) => { if (classifyLine(l) && errors.length < 40) errors.push(l); },
    onOutLine: (l) => { const m = /^out_time_(?:us|ms)=(\d+)/.exec(l); if (m) outSec = Number(m[1]) / 1e6; },
    maxKeep: 30,
  });
  return { code: r.code, timedOut: r.timedOut, aborted: r.aborted, errors, outSec, lines: r.errLines, spawnError: r.spawnError };
}

async function probe(bins, file, signal, timeoutMs = 60000) {
  const r = await runProc(bins.ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', '-i', file], { timeoutMs, signal, collectOut: true, maxKeep: 20 });
  let json = null;
  try { json = JSON.parse(r.out); } catch { /* ignore */ }
  return { json, code: r.code, errLines: r.errLines, timedOut: r.timedOut, aborted: r.aborted };
}

function fillInfoFromProbe(info, json, kind) {
  if (!json) return;
  const fmt = json.format || {};
  const streams = json.streams || [];
  const v = streams.filter((s) => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
  const a = streams.filter((s) => s.codec_type === 'audio');
  const dur = parseFloat(fmt.duration);
  if (dur > 0) info.duration = dur;
  const br = parseInt(fmt.bit_rate, 10);
  if (br > 0) info.bitrate = br;
  info.container = (fmt.format_name || '').split(',')[0];
  if (v[0]) {
    info.width = v[0].width;
    info.height = v[0].height;
    info.vcodec = v[0].codec_name;
    const m = /^(\d+)\/(\d+)$/.exec(v[0].avg_frame_rate || '');
    if (m && +m[2]) info.fps = Math.round((+m[1] / +m[2]) * 100) / 100;
    if (!(info.duration > 0)) { const d = parseFloat(v[0].duration); if (d > 0) info.duration = d; }
  }
  if (a[0]) {
    info.acodec = a[0].codec_name;
    info.sampleRate = parseInt(a[0].sample_rate, 10) || info.sampleRate;
    info.channels = a[0].channels || info.channels;
    if (!(info.duration > 0)) { const d = parseFloat(a[0].duration); if (d > 0) info.duration = d; }
  }
  info.hasVideo = v.length > 0;
  info.hasAudio = a.length > 0;
  info.streams = streams.length;
}

function timeoutFor(size, depth, mult) {
  const mb = size / 1048576;
  const base = depth === 'deep' ? 90000 + mb * 1500 : 60000 + mb * 300;
  return Math.min(base * (mult || 1), 3 * 3600 * 1000);
}

async function checkFile(entry, opts, bins, signal) {
  const t0 = Date.now();
  const depth = opts.depth || 'standard';
  const tol = TOL[opts.tolerance || 'normal'];
  const res = { status: 'ok', reasons: [], info: {}, errors: [], extMismatch: null, kind: entry.kind, fmt: null, flags: {}, ms: 0 };
  const add = (code, sev, args) => res.reasons.push({ code, sev, args: args || {} });
  const finish = () => {
    res.status = severityOf(res.reasons);
    res.ms = Date.now() - t0;
    return res;
  };

  let fh;
  try {
    const st = await fsp.stat(entry.path);
    const size = st.size;
    res.info.size = size;
    if (size === 0) { add('EMPTY_FILE', 'corrupt'); return finish(); }

    fh = await fsp.open(entry.path, 'r');
    const head = await readAt(fh, 0, Math.min(size, 4096));
    const sn = F.sniff(head);
    res.fmt = sn.fmt;

    if (sn.text) { add('NOT_MEDIA_TEXT', 'corrupt'); return finish(); }
    if (head.every((x) => x === 0)) { add('ZERO_FILLED', 'corrupt'); return finish(); }

    if (!res.kind) res.kind = F.kindFromSniff(sn) || entry.kind;
    const kind = F.kindFromSniff(sn) || res.kind;
    if (!kind) { add('UNKNOWN_TYPE', 'info'); res.status = 'skip'; res.ms = Date.now() - t0; return res; }

    if (opts.flagExtMismatch !== false && sn.fmt && !F.extMatches(sn, entry.ext)) {
      res.extMismatch = { expected: F.expectedExt(sn, kind), actual: entry.ext };
      add('EXT_MISMATCH', 'info', res.extMismatch);
    }

    if (!sn.fmt && kind === 'image') { add('BAD_HEADER', 'corrupt'); return finish(); }

    // ---- structure ----
    const st2 = await F.structCheck(sn.fmt, fh, size);
    for (const r of st2.reasons) res.reasons.push(r);
    Object.assign(res.info, st2.info);
    Object.assign(res.flags, st2.flags);
    let suspicious = st2.suspicious;

    if (kind !== 'audio' && ['mp4', 'mkv', 'avi', 'mpegts', 'asf', 'flv', 'mpegps'].includes(sn.fmt)) {
      const { zeros } = await F.tailInfo(fh, size);
      if (zeros >= 4096) { add('TAIL_ZEROED', 'warn', { bytes: zeros }); suspicious = true; }
    }
    const structCorrupt = st2.reasons.some((r) => r.sev === 'corrupt');

    // ---- images ----
    if (kind === 'image') {
      if (structCorrupt) return finish();
      if (IMAGE_NO_DECODE.has(sn.fmt)) { add('DECODE_SKIPPED', 'info'); return finish(); }
      if (depth !== 'quick' || suspicious) {
        const args = [...pre(opts), '-threads', '1', '-err_detect', '+crccheck+bitstream+buffer', '-i', entry.path, '-map', '0:v:0', '-f', 'null', '-'];
        const dec = await runDecode(bins, args, { timeoutMs: timeoutFor(size, 'standard', opts.timeoutMult), signal });
        if (dec.aborted) { res.aborted = true; return finish(); }
        if (dec.timedOut) add('DECODE_TIMEOUT', 'warn');
        else if (dec.errors.length || dec.code !== 0) {
          res.errors.push(...(dec.errors.length ? dec.errors : dec.lines.slice(-3)).slice(0, 8));
          add(dec.errors.length ? 'DECODE_ERRORS' : 'DECODE_FAILED', 'corrupt', { count: dec.errors.length });
        }
      }
      return finish();
    }

    // ---- audio / video ----
    const pr = await probe(bins, entry.path, signal);
    if (pr.aborted) { res.aborted = true; return finish(); }
    let probeBad = false;
    if (pr.timedOut) add('PROBE_TIMEOUT', 'warn');
    else {
      const streams = pr.json && pr.json.streams;
      if (!streams || !streams.length) {
        probeBad = true;
        const joined = pr.errLines.join(' ');
        if (/moov atom not found/i.test(joined)) { if (!res.reasons.some((r) => r.code === 'MP4_NO_MOOV')) add('MP4_NO_MOOV', 'corrupt'); }
        else if (!structCorrupt) add(sn.fmt ? 'NO_STREAMS' : 'UNRECOGNIZED_FORMAT', 'corrupt', { line: pr.errLines[0] || '' });
        if (pr.errLines.length) res.errors.push(...pr.errLines.slice(0, 5));
      } else {
        fillInfoFromProbe(res.info, pr.json, kind);
        const errs = pr.errLines.filter(classifyLine);
        if (errs.length) { res.errors.push(...errs.slice(0, 5)); add('PROBE_ERRORS', 'warn', { count: errs.length }); }
        if (kind === 'video' && !res.info.hasVideo) add(res.info.hasAudio ? 'NO_VIDEO_STREAM' : 'NO_STREAMS', res.info.hasAudio ? 'warn' : 'corrupt');
        if (kind === 'audio' && !res.info.hasAudio) add('NO_AUDIO_STREAM', 'corrupt');
        if (res.info.hasVideo && (!res.info.width || !res.info.height)) add('ZERO_DIMENSIONS', 'corrupt');
        if (!(res.info.duration > 0)) add('NO_DURATION', 'warn');
      }
    }
    if (probeBad || structCorrupt) return finish();

    // ---- decode ----
    const dur = res.info.duration || 0;
    let doDecode = false;
    let mode = 'full';
    if (kind === 'audio') doDecode = depth !== 'quick' || suspicious;
    else if (depth === 'deep') { doDecode = true; mode = 'full'; }
    else if (depth === 'standard' || suspicious) { doDecode = true; mode = 'sample'; }
    if (!doDecode) return finish();

    const T = 8;
    const ed = ['-err_detect', '+crccheck+bitstream+buffer'];
    const th = ['-threads', String(opts.threads || 1)];
    let args;
    let fullDecode = mode === 'full' || kind === 'audio';
    if (mode === 'sample') {
      if (SEEK_POOR.has(sn.fmt)) {
        args = [...pre(opts), ...th, ...ed, '-t', '20', '-i', entry.path, '-map', '0:v?', '-map', '0:a?', '-f', 'null', '-'];
        fullDecode = false;
      } else if (dur > 0 && dur <= 3 * T + 6) {
        args = [...pre(opts), ...th, ...ed, '-i', entry.path, '-map', '0:v?', '-map', '0:a?', '-f', 'null', '-'];
        fullDecode = true;
      } else if (dur > 0) {
        const mid = Math.max(0, dur / 2 - T / 2).toFixed(2);
        const o = ['-map', '', '-f', 'null', '-'];
        const out = (i) => ['-map', `${i}:v?`, '-map', `${i}:a?`, '-f', 'null', '-'];
        args = [...pre(opts), ...th, ...ed, '-ss', '0', '-t', String(T), '-i', entry.path,
          ...ed, '-ss', mid, '-t', String(T), '-i', entry.path,
          ...ed, '-sseof', String(-T), '-i', entry.path,
          ...out(0), ...out(1), ...out(2)];
        void o;
        fullDecode = false;
      } else {
        args = [...pre(opts), ...th, ...ed, '-t', '30', '-i', entry.path, '-map', '0:v?', '-map', '0:a?', '-f', 'null', '-'];
        fullDecode = false;
      }
    } else if (kind === 'audio') {
      args = [...pre(opts), ...th, ...ed, '-i', entry.path, '-map', '0:a', '-f', 'null', '-'];
    } else {
      args = [...pre(opts), ...th, ...ed, '-i', entry.path, '-map', '0:v?', '-map', '0:a?', '-f', 'null', '-'];
    }
    const dec = await runDecode(bins, args, { timeoutMs: timeoutFor(size, mode === 'full' ? 'deep' : 'standard', opts.timeoutMult), signal });
    if (dec.aborted) { res.aborted = true; return finish(); }
    if (dec.timedOut) { add('DECODE_TIMEOUT', 'warn'); return finish(); }
    const limit = kind === 'audio' ? tol.a : tol.v;
    const n = dec.errors.length;
    if (n) res.errors.push(...dec.errors.slice(0, 8));
    if (dec.code !== 0) {
      if (!n) res.errors.push(...dec.lines.slice(-3));
      add('DECODE_FAILED', 'corrupt', { count: n });
    } else if (n > limit) add('DECODE_ERRORS', 'corrupt', { count: n });
    else if (n > 0) add('MINOR_ERRORS', 'warn', { count: n });

    if (fullDecode && dec.code === 0 && dur > 5 && dec.outSec != null) {
      res.info.decodedSeconds = dec.outSec;
      const ratio = dec.outSec / dur;
      if (ratio < 0.5) add('SHORT_STREAM', 'corrupt', { ratio: Math.round(ratio * 100) });
      else if (ratio < 0.9 && dur - dec.outSec > 2) add('SHORT_STREAM', 'warn', { ratio: Math.round(ratio * 100) });
    }
    return finish();
  } catch (e) {
    if (e && e.name === 'AbortError') { res.aborted = true; return finish(); }
    res.reasons = [{ code: 'READ_ERROR', sev: 'error', args: { msg: e.message } }];
    res.status = 'error';
    res.ms = Date.now() - t0;
    return res;
  } finally {
    if (fh) await fh.close().catch(() => {});
  }
}

module.exports = { checkFile, probe, runDecode, classifyLine, severityOf, fillInfoFromProbe };
