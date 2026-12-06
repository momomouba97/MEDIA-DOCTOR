'use strict';
// Repair strategies. Never touches the original: output goes to the repair folder and is re-verified.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { runProc, uniquePath, exists, crc32, readAt } = require('./util');
const { checkFile, classifyLine } = require('./checks');
const F = require('./formats');
const { hasEncoder } = require('./bin');

const VIDEO_OUT = { mp4: 'mp4', m4v: 'mp4', mov: 'mov', '3gp': 'mp4', '3g2': 'mp4', f4v: 'mp4', qt: 'mov', mkv: 'mkv', webm: 'webm', avi: 'avi', flv: 'flv', wmv: 'wmv', asf: 'wmv', mpg: 'mpg', mpeg: 'mpg', mpe: 'mpg', vob: 'mpg', m2v: 'mpg', ts: 'ts', mts: 'ts', m2ts: 'ts' };
const MAX_IMAGE_BYTES = 300 * 1024 * 1024;

class Cancelled extends Error {}

async function runFfmpeg(bins, args, signal, timeoutMs) {
  const errs = [];
  const r = await runProc(bins.ffmpeg, ['-nostdin', '-hide_banner', '-v', 'warning', '-nostats', ...args], {
    signal, timeoutMs, maxKeep: 20, onErrLine: (l) => { if (classifyLine(l) && errs.length < 10) errs.push(l); },
  });
  if (r.aborted) throw new Cancelled();
  return { ok: r.code === 0 && !r.timedOut, code: r.code, timedOut: r.timedOut, errs, lines: r.errLines };
}

// ---- signature carving (junk before the real header) ----
function findSignature(buf) {
  const sigs = [
    ['jpeg', Buffer.from([0xff, 0xd8, 0xff]), 0],
    ['png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 0],
    ['gif', Buffer.from('GIF8'), 0],
    ['flac', Buffer.from('fLaC'), 0],
    ['ogg', Buffer.from('OggS'), 0],
    ['mkv', Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), 0],
    ['mp4', Buffer.from('ftyp'), -4],
    ['mp3', Buffer.from('ID3'), 0],
  ];
  let best = null;
  for (const [fmt, sig, adj] of sigs) {
    const i = buf.indexOf(sig);
    if (i > 0 && i + adj >= 0 && (!best || i + adj < best.offset)) best = { fmt, offset: i + adj };
  }
  const riff = buf.indexOf('RIFF');
  if (riff > 0 && riff + 12 <= buf.length) {
    const t = buf.toString('latin1', riff + 8, riff + 12);
    const fmt = { WEBP: 'webp', WAVE: 'wav', 'AVI ': 'avi' }[t];
    if (fmt && (!best || riff < best.offset)) best = { fmt, offset: riff };
  }
  return best;
}

function extForFmt(fmt, item) {
  if (fmt === 'mp4') return item.ext && ['m4a', 'mov', 'mp4', 'm4v', '3gp'].includes(item.ext) ? item.ext : 'mp4';
  return F.expectedExt({ fmt }, item.kind) || item.ext;
}

// ---- individual strategies ----
async function stratCarve(c) {
  const fh = await fsp.open(c.item.path, 'r');
  let found;
  try {
    const buf = await readAt(fh, 0, Math.min(c.item.size, 4 * 1024 * 1024));
    found = findSignature(buf);
  } finally { await fh.close(); }
  if (!found) throw new Error('no signature found');
  const ext = extForFmt(found.fmt, c.item);
  const out = c.tmp(ext);
  const rs = fs.createReadStream(c.item.path, { start: found.offset });
  const ws = fs.createWriteStream(out);
  await new Promise((res, rej) => { rs.pipe(ws); ws.on('finish', res); ws.on('error', rej); rs.on('error', rej); });
  return { file: out, note: `offset ${found.offset}` };
}

async function stratJpegEoi(c) {
  if (c.item.size > MAX_IMAGE_BYTES) throw new Error('too big');
  const buf = await fsp.readFile(c.item.path);
  const last = buf.lastIndexOf(Buffer.from([0xff, 0xd9]));
  let out;
  if (last < 0) out = Buffer.concat([buf, Buffer.from([0xff, 0xd9])]);
  else out = buf.subarray(0, last + 2);
  const file = c.tmp('jpg');
  await fsp.writeFile(file, out);
  return { file };
}

async function stratPngRebuild(c) {
  if (c.item.size > MAX_IMAGE_BYTES) throw new Error('too big');
  const buf = await fsp.readFile(c.item.path);
  const parts = [buf.subarray(0, 8)];
  let pos = 8;
  let sawIdat = false;
  let sawIend = false;
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) break;
    const dataEnd = Math.min(pos + 8 + len, buf.length);
    const data = buf.subarray(pos + 8, dataEnd);
    const hdr = Buffer.alloc(8);
    hdr.writeUInt32BE(data.length, 0);
    hdr.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([hdr.subarray(4), data])), 0);
    parts.push(hdr, data, crc);
    if (type === 'IDAT') sawIdat = true;
    if (type === 'IEND') { sawIend = true; break; }
    if (pos + 8 + len + 4 > buf.length) break;
    pos += 12 + len;
  }
  if (!sawIdat) throw new Error('no image data');
  if (!sawIend) parts.push(Buffer.from('0000000049454e44ae426082', 'hex'));
  const file = c.tmp('png');
  await fsp.writeFile(file, Buffer.concat(parts));
  return { file, note: 'rebuilt chunks' };
}

async function stratImageTolerant(c) {
  const fmt = c.item.fmt || F.sniff(Buffer.alloc(0)).fmt;
  const anim = fmt === 'gif';
  let ext = 'png';
  let enc = ['-c:v', 'png'];
  if (fmt === 'jpeg') { ext = 'jpg'; enc = ['-c:v', 'mjpeg', '-q:v', '1', '-pix_fmt', 'yuvj420p']; }
  else if (fmt === 'bmp') { ext = 'bmp'; enc = ['-c:v', 'bmp']; }
  else if (fmt === 'tiff') { ext = 'tif'; enc = ['-c:v', 'tiff']; }
  else if (anim) { ext = 'gif'; enc = ['-c:v', 'gif']; }
  else if (fmt === 'webp' && hasEncoder(c.bins, 'libwebp')) { ext = 'webp'; enc = ['-c:v', 'libwebp', '-lossless', '1']; }
  const out = c.tmp(ext);
  const args = ['-err_detect', 'ignore_err', '-fflags', '+discardcorrupt', '-flags', '+output_corrupt', '-i', c.item.path, '-map', '0:v:0', ...(anim ? [] : ['-frames:v', '1']), ...enc, '-y', out];
  const r = await runFfmpeg(c.bins, args, c.signal, 120000);
  if (!r.ok) throw new Error(r.errs[0] || r.lines.slice(-1)[0] || 'ffmpeg failed');
  return { file: out, note: 'tolerant re-encode' };
}

async function stratWavHeader(c) {
  const st = await fsp.stat(c.item.path);
  const dataStart = c.item.flags && c.item.flags.dataStart;
  if (!dataStart) throw new Error('no data chunk');
  const out = c.tmp('wav');
  await fsp.copyFile(c.item.path, out);
  const fh = await fsp.open(out, 'r+');
  try {
    const fmtInfo = await readAt(fh, 20, 16);
    const align = fmtInfo.length >= 16 ? fmtInfo.readUInt16LE(12) || 1 : 1;
    let dataLen = st.size - dataStart;
    dataLen -= dataLen % align;
    const b = Buffer.alloc(4);
    b.writeUInt32LE(Math.max(0, st.size - 8), 0);
    await fh.write(b, 0, 4, 4);
    b.writeUInt32LE(dataLen, 0);
    await fh.write(b, 0, 4, dataStart - 4);
    await fh.truncate(dataStart + dataLen);
  } finally { await fh.close(); }
  return { file: out, note: 'header rewritten' };
}

function audioCodecFor(ext, bins) {
  const e = ext;
  if (e === 'mp3' || e === 'mp2') return hasEncoder(bins, 'libmp3lame') ? { ext: 'mp3', args: ['-c:a', 'libmp3lame', '-q:a', '0'] } : { ext: 'flac', args: ['-c:a', 'flac'] };
  if (e === 'm4a' || e === 'm4b' || e === 'aac') return { ext: 'm4a', args: ['-c:a', 'aac', '-b:a', '256k'] };
  if (e === 'flac') return { ext: 'flac', args: ['-c:a', 'flac'] };
  if (e === 'wav' || e === 'wave') return { ext: 'wav', args: ['-c:a', 'pcm_s16le'] };
  if (e === 'ogg' || e === 'oga') return hasEncoder(bins, 'libvorbis') ? { ext: 'ogg', args: ['-c:a', 'libvorbis', '-q:a', '8'] } : { ext: 'flac', args: ['-c:a', 'flac'] };
  if (e === 'opus') return hasEncoder(bins, 'libopus') ? { ext: 'opus', args: ['-c:a', 'libopus', '-b:a', '192k'] } : { ext: 'flac', args: ['-c:a', 'flac'] };
  if (e === 'aif' || e === 'aiff' || e === 'aifc') return { ext: 'aiff', args: ['-c:a', 'pcm_s16be'] };
  return { ext: 'flac', args: ['-c:a', 'flac'] };
}

async function stratAudioRemux(c) {
  const e = c.item.ext;
  const ext = ({ m4b: 'm4a', wave: 'wav', mka: 'mka', wma: 'wma', mp2: 'mp3', oga: 'ogg', aif: 'aiff', aifc: 'aiff' })[e] || e;
  const out = c.tmp(ext);
  const extra = ext === 'mp3' ? ['-write_xing', '1', '-id3v2_version', '3'] : ext === 'm4a' ? ['-movflags', '+faststart'] : [];
  const args = ['-err_detect', 'ignore_err', '-fflags', '+discardcorrupt', '-i', c.item.path, '-map', '0:a:0', '-c', 'copy', '-map_metadata', '-1', ...extra, '-y', out];
  const r = await runFfmpeg(c.bins, args, c.signal, 180000);
  if (!r.ok) throw new Error(r.errs[0] || r.lines.slice(-1)[0] || 'ffmpeg failed');
  return { file: out, note: 'stream copy, metadata stripped' };
}

async function stratAudioReencode(c) {
  const cd = audioCodecFor(c.item.ext, c.bins);
  const out = c.tmp(cd.ext);
  const args = ['-err_detect', 'ignore_err', '-fflags', '+discardcorrupt', '-i', c.item.path, '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-af', 'aresample=async=1:first_pts=0', ...cd.args, '-y', out];
  const r = await runFfmpeg(c.bins, args, c.signal, 600000);
  if (!r.ok) throw new Error(r.errs[0] || r.lines.slice(-1)[0] || 'ffmpeg failed');
  return { file: out, note: `re-encoded (${cd.ext})` };
}

async function stratAudioToWav(c) {
  const out = c.tmp('wav');
  const args = ['-err_detect', 'ignore_err', '-fflags', '+discardcorrupt', '-i', c.item.path, '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-af', 'aresample=async=1:first_pts=0', '-c:a', 'pcm_s16le', '-y', out];
  const r = await runFfmpeg(c.bins, args, c.signal, 600000);
  if (!r.ok) throw new Error(r.errs[0] || r.lines.slice(-1)[0] || 'ffmpeg failed');
  return { file: out, note: 'salvaged to WAV' };
}

async function stratVideoRemux(c) {
  const ext = VIDEO_OUT[c.item.ext] || 'mkv';
  const out = c.tmp(ext);
  const mp = ext === 'mp4' || ext === 'mov';
  const args = ['-fflags', '+genpts+discardcorrupt+igndts', '-err_detect', 'ignore_err', '-i', c.item.path, '-map', '0:v?', '-map', '0:a?', '-c', 'copy', '-ignore_unknown',
    ...(mp || ext === 'mkv' || ext === 'webm' ? ['-avoid_negative_ts', 'make_zero'] : []), ...(mp ? ['-movflags', '+faststart'] : []), '-y', out];
  const r = await runFfmpeg(c.bins, args, c.signal, Math.max(120000, c.item.size / 1048576 * 800));
  if (!r.ok) throw new Error(r.errs[0] || r.lines.slice(-1)[0] || 'ffmpeg failed');
  return { file: out, note: 'remuxed, index rebuilt' };
}

function videoEncoderArgs(c) {
  const o = c.opts;
  if (o.hwEncode && hasEncoder(c.bins, 'h264_videotoolbox')) {
    const br = Math.min(40e6, Math.max(2e6, (c.item.info && c.item.info.bitrate ? c.item.info.bitrate : 8e6) * 1.2));
    return ['-c:v', 'h264_videotoolbox', '-b:v', String(Math.round(br)), '-pix_fmt', 'yuv420p'];
  }
  if (hasEncoder(c.bins, 'libx264')) return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(o.crf || 18), '-pix_fmt', 'yuv420p'];
  return ['-c:v', 'mpeg4', '-q:v', '2', '-pix_fmt', 'yuv420p'];
}

async function stratVideoReencode(c, noAudio) {
  const out = c.tmp('mp4');
  const args = ['-fflags', '+genpts+discardcorrupt', '-err_detect', 'ignore_err', '-i', c.item.path, '-map', '0:v:0', ...(noAudio ? ['-an'] : ['-map', '0:a:0?']),
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', ...videoEncoderArgs(c), ...(noAudio ? [] : ['-c:a', 'aac', '-b:a', '192k']), '-movflags', '+faststart', '-y', out];
  const r = await runFfmpeg(c.bins, args, c.signal, Math.max(300000, c.item.size / 1048576 * 4000));
  if (!r.ok) throw new Error(r.errs[0] || r.lines.slice(-1)[0] || 'ffmpeg failed');
  return { file: out, note: noAudio ? 're-encoded, audio dropped' : 're-encoded (H.264/AAC)' };
}

async function stratExtractAudio(c) {
  const out = c.tmp('m4a');
  const args = ['-err_detect', 'ignore_err', '-fflags', '+discardcorrupt', '-i', c.item.path, '-map', '0:a:0', '-vn', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-y', out];
  const r = await runFfmpeg(c.bins, args, c.signal, 600000);
  if (!r.ok) throw new Error(r.errs[0] || r.lines.slice(-1)[0] || 'ffmpeg failed');
  return { file: out, note: 'audio track only', kindOut: 'audio' };
}

function plan(item, opts, bins) {
  const codes = new Set((item.reasons || []).map((r) => r.code));
  const mode = opts.repairMode || 'balanced';
  const list = [];
  const L = (id, fn) => list.push({ id, fn });
  const headerBad = !item.fmt || codes.has('BAD_HEADER') || codes.has('JPEG_BAD_MARKER') || codes.has('UNRECOGNIZED_FORMAT');
  if (item.kind === 'image') {
    if (headerBad) L('carve', stratCarve);
    if (item.fmt === 'jpeg') L('jpeg-eoi', stratJpegEoi);
    if (item.fmt === 'png') L('png-rebuild', stratPngRebuild);
    L('tolerant-image', stratImageTolerant);
  } else if (item.kind === 'audio') {
    if (headerBad) L('carve', stratCarve);
    if (item.fmt === 'wav' && item.flags && item.flags.dataStart) L('wav-header', stratWavHeader);
    L('audio-remux', stratAudioRemux);
    if (mode !== 'safe') { L('audio-reencode', stratAudioReencode); }
    if (mode === 'max') L('audio-wav', stratAudioToWav);
  } else {
    if (headerBad) L('carve', stratCarve);
    L('video-remux', stratVideoRemux);
    if (mode !== 'safe') L('video-reencode', (c) => stratVideoReencode(c, false));
    if (mode === 'max') {
      L('video-reencode-noaudio', (c) => stratVideoReencode(c, true));
      L('extract-audio', stratExtractAudio);
    }
  }
  return list;
}

// Public: repair one item. ctx = { bins, opts, repairDir, signal, onStep }
async function repairItem(item, ctx) {
  const { bins, opts, signal } = ctx;
  const dir = opts.keepStructure && item.relDir ? path.join(ctx.repairDir, item.relDir) : ctx.repairDir;
  await fsp.mkdir(dir, { recursive: true });
  const base = item.name.replace(/\.[^.]+$/, '') || item.name;
  const tried = [];
  let best = null;
  let n = 0;
  let seq = 0;
  const strategies = plan(item, opts, bins);

  for (const s of strategies) {
    if (signal && signal.aborted) throw new Cancelled();
    if (ctx.onStep) ctx.onStep({ id: s.id, index: ++n, total: strategies.length });
    const tmpFiles = [];
    const c = {
      item, bins, opts, signal,
      tmp: (ext) => { const p = path.join(dir, `.${base}.mdtmp${++seq}.${ext}`); tmpFiles.push(p); return p; },
    };
    let produced = null;
    try {
      produced = await s.fn(c);
      const st = await fsp.stat(produced.file);
      if (st.size === 0) throw new Error('empty output');
      const ext = path.extname(produced.file).slice(1);
      const kindOut = produced.kindOut || item.kind;
      const v = await checkFile({ path: produced.file, name: path.basename(produced.file), ext, size: st.size, kind: kindOut },
        { depth: 'standard', tolerance: 'normal', threads: 2, flagExtMismatch: false }, bins, signal);
      if (v.aborted) throw new Cancelled();
      let recovered = null;
      if (item.info && item.info.duration > 0 && v.info && v.info.duration > 0) recovered = Math.min(1, v.info.duration / item.info.duration);
      const damagedBefore = (item.reasons || []).some((r) => ['TRUNCATED_FILE', 'PNG_TRUNCATED', 'WEBP_TRUNCATED', 'BMP_TRUNCATED', 'WAV_TRUNCATED', 'JPEG_NO_EOI', 'DECODE_ERRORS', 'PNG_CRC', 'MP4_TRUNCATED_MOOV', 'SHORT_STREAM'].includes(r.code));
      const partial = (recovered != null && recovered < 0.97) || produced.kindOut === 'audio' || (item.kind === 'image' && damagedBefore) || s.id === 'video-reencode-noaudio';
      if (v.status === 'ok' || v.status === 'warn') {
        const cand = { strategy: s.id, file: produced.file, ext, note: produced.note, recovered, partial: partial || v.status === 'warn', score: (v.status === 'ok' ? 2 : 1) + (partial ? 0 : 1) + (recovered || 0) };
        if (!best || cand.score > best.score) {
          if (best) await fsp.unlink(best.file).catch(() => {});
          best = cand;
          tmpFiles.splice(tmpFiles.indexOf(produced.file), 1);
        }
        if (v.status === 'ok' && !partial) break; // perfect repair
        if (opts.repairMode === 'safe') break;
      } else {
        tried.push({ id: s.id, why: v.reasons.map((r) => r.code).join(',') });
      }
    } catch (e) {
      if (e instanceof Cancelled || (e && e.name === 'AbortError')) {
        for (const t of tmpFiles) await fsp.unlink(t).catch(() => {});
        if (best) await fsp.unlink(best.file).catch(() => {});
        throw new Cancelled();
      }
      tried.push({ id: s.id, why: String(e.message || e).slice(0, 140) });
    } finally {
      for (const t of tmpFiles) await fsp.unlink(t).catch(() => {});
    }
  }

  if (!best) return { ok: false, tried };
  const finalName = `${base}.${best.ext}`;
  const finalPath = await uniquePath(dir, finalName);
  await fsp.rename(best.file, finalPath);
  return { ok: true, path: finalPath, strategy: best.strategy, note: best.note, partial: !!best.partial, recovered: best.recovered, tried };
}

// Rename a file in place so its extension matches its real content.
async function fixExtension(item) {
  if (!item.extMismatch) throw new Error('no mismatch');
  const dir = path.dirname(item.path);
  const base = path.basename(item.path, path.extname(item.path));
  const dest = await uniquePath(dir, `${base}.${item.extMismatch.expected}`);
  await fsp.rename(item.path, dest);
  return dest;
}

module.exports = { repairItem, fixExtension, Cancelled, findSignature };
void exists;
