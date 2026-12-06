'use strict';
// Format tables, magic-byte sniffing and cheap structural validators.
const { readAt, crc32Update } = require('./util');

const FORMATS = {
  jpeg: { kind: 'image', exts: ['jpg', 'jpeg', 'jpe', 'jfif'] },
  png: { kind: 'image', exts: ['png'] },
  gif: { kind: 'image', exts: ['gif'] },
  webp: { kind: 'image', exts: ['webp'] },
  bmp: { kind: 'image', exts: ['bmp', 'dib'] },
  tiff: { kind: 'image', exts: ['tif', 'tiff'] },
  ico: { kind: 'image', exts: ['ico'] },
  heic: { kind: 'image', exts: ['heic', 'heif'] },
  avif: { kind: 'image', exts: ['avif'] },
  mp3: { kind: 'audio', exts: ['mp3', 'mp2'] },
  wav: { kind: 'audio', exts: ['wav', 'wave'] },
  flac: { kind: 'audio', exts: ['flac'] },
  ogg: { kind: 'audio', exts: ['ogg', 'oga', 'opus', 'ogv', 'spx'] },
  aiff: { kind: 'audio', exts: ['aif', 'aiff', 'aifc'] },
  aac: { kind: 'audio', exts: ['aac'] },
  amr: { kind: 'audio', exts: ['amr'] },
  mp4: { kind: 'video', exts: ['mp4', 'm4v', 'mov', '3gp', '3g2', 'm4a', 'm4b', 'f4v', 'qt'] },
  mkv: { kind: 'video', exts: ['mkv', 'webm', 'mka', 'mk3d'] },
  avi: { kind: 'video', exts: ['avi'] },
  flv: { kind: 'video', exts: ['flv'] },
  asf: { kind: 'video', exts: ['wmv', 'wma', 'asf'] },
  mpegps: { kind: 'video', exts: ['mpg', 'mpeg', 'mpe', 'vob', 'm2v'] },
  mpegts: { kind: 'video', exts: ['ts', 'mts', 'm2ts'] },
};

// extension -> media kind (the user-visible category)
const EXT_KIND = {};
for (const f of Object.values(FORMATS)) for (const e of f.exts) EXT_KIND[e] = f.kind;
for (const e of ['m4a', 'm4b', 'mka', 'wma', 'ogg', 'oga', 'opus', 'spx']) EXT_KIND[e] = 'audio';

const KINDS = ['image', 'audio', 'video'];

function extOf(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

// ---------- sniffing ----------
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);
const AVIF_BRANDS = new Set(['avif', 'avis']);

function sniff(b) {
  const n = b.length;
  if (n < 4) return { fmt: null, text: false };
  const s = (o, l) => b.toString('latin1', o, o + l);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { fmt: 'jpeg' };
  if (n >= 8 && b[0] === 0x89 && s(1, 3) === 'PNG') return { fmt: 'png' };
  if (s(0, 4) === 'GIF8') return { fmt: 'gif' };
  if (n >= 12 && s(0, 4) === 'RIFF') {
    const t = s(8, 4);
    if (t === 'WEBP') return { fmt: 'webp' };
    if (t === 'WAVE') return { fmt: 'wav' };
    if (t === 'AVI ') return { fmt: 'avi' };
  }
  if (s(0, 2) === 'BM' && n > 14) return { fmt: 'bmp' };
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 0x2a)) return { fmt: 'tiff' };
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return { fmt: 'ico' };
  if (n >= 12 && s(4, 4) === 'ftyp') {
    const brand = s(8, 4).trim().toLowerCase();
    if (HEIC_BRANDS.has(brand)) return { fmt: 'heic', brand };
    if (AVIF_BRANDS.has(brand)) return { fmt: 'avif', brand };
    return { fmt: 'mp4', brand };
  }
  // old QuickTime files may begin with moov/mdat/wide/free/skip
  if (n >= 8 && ['moov', 'mdat', 'wide'].includes(s(4, 4))) return { fmt: 'mp4', brand: 'qt' };
  if (s(0, 4) === 'fLaC') return { fmt: 'flac' };
  if (s(0, 4) === 'OggS') return { fmt: 'ogg' };
  if (s(0, 4) === 'FORM' && n >= 12 && ['AIFF', 'AIFC'].includes(s(8, 4))) return { fmt: 'aiff' };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { fmt: 'mkv' };
  if (s(0, 3) === 'FLV' && b[3] === 1) return { fmt: 'flv' };
  if (b[0] === 0x30 && b[1] === 0x26 && b[2] === 0xb2 && b[3] === 0x75) return { fmt: 'asf' };
  if (s(0, 5) === '#!AMR') return { fmt: 'amr' };
  if (s(0, 3) === 'ID3') return { fmt: 'mp3' };
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return { fmt: 'aac' }; // ADTS
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x18) !== 0x08 && (b[1] & 0x06) !== 0) return { fmt: 'mp3' };
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && (b[3] === 0xba || b[3] === 0xb3)) return { fmt: 'mpegps' };
  if (n > 380 && b[0] === 0x47 && b[188] === 0x47 && b[376] === 0x47) return { fmt: 'mpegts' };
  if (n > 400 && b[4] === 0x47 && b[196] === 0x47 && b[388] === 0x47) return { fmt: 'mpegts', m2ts: true };
  // text-looking junk (HTML error page, JSON, XML saved with a media extension)
  const head = b.toString('latin1', 0, Math.min(n, 512)).trimStart();
  if (/^(<!doctype|<html|<\?xml|<head|<body|\{|\[|error|access denied|not found)/i.test(head)) {
    let printable = 0;
    for (let i = 0; i < Math.min(n, 512); i++) { const c = b[i]; if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127)) printable++; }
    if (printable / Math.min(n, 512) > 0.95) return { fmt: null, text: true };
  }
  return { fmt: null, text: false };
}

function kindFromSniff(sn) {
  if (!sn || !sn.fmt) return null;
  if (sn.fmt === 'mp4') return sn.brand === 'm4a' || sn.brand === 'm4b' ? 'audio' : 'video';
  return FORMATS[sn.fmt].kind;
}

function expectedExt(sn, kindHint) {
  if (!sn || !sn.fmt) return null;
  switch (sn.fmt) {
    case 'jpeg': return 'jpg';
    case 'tiff': return 'tif';
    case 'mp4':
      if (sn.brand === 'm4a' || sn.brand === 'm4b') return 'm4a';
      if (sn.brand === 'qt') return 'mov';
      if (sn.brand && sn.brand.startsWith('3g')) return '3gp';
      return 'mp4';
    case 'mkv': return 'mkv';
    case 'ogg': return kindHint === 'video' ? 'ogv' : 'ogg';
    case 'asf': return kindHint === 'audio' ? 'wma' : 'wmv';
    case 'mpegts': return 'ts';
    case 'mpegps': return 'mpg';
    default: return FORMATS[sn.fmt].exts[0];
  }
}

function extMatches(sn, ext) {
  if (!sn || !sn.fmt || !ext) return true;
  return FORMATS[sn.fmt].exts.includes(ext) || (sn.fmt === 'mp4' && ['m4a', 'm4v', 'mov', 'qt'].includes(ext));
}

// ---------- structural validators ----------
// Each returns { reasons:[{code,sev,args}], info:{}, suspicious:boolean, flags:{} }
const R = (code, sev, args) => ({ code, sev, args: args || {} });
const u32be = (b, o) => b.readUInt32BE(o);
const u32le = (b, o) => b.readUInt32LE(o);

async function tailInfo(fh, size) {
  const len = Math.min(size, 65536);
  const tail = await readAt(fh, size - len, len);
  let zeros = 0;
  for (let i = tail.length - 1; i >= 0 && tail[i] === 0; i--) zeros++;
  return { tail, zeros };
}

async function jpegStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  const head = await readAt(fh, 0, Math.min(size, 262144));
  let i = 2;
  let sof = false;
  let sos = false;
  while (i + 4 <= head.length) {
    if (head[i] !== 0xff) { out.reasons.push(R('JPEG_BAD_MARKER', 'corrupt', { at: i })); return out; }
    while (head[i] === 0xff && i < head.length) i++;
    const m = head[i++];
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) continue;
    if (m === 0xd9) { out.reasons.push(R('JPEG_EARLY_EOI', 'corrupt')); return out; }
    if (i + 2 > head.length) break;
    const len = head.readUInt16BE(i);
    if (len < 2) { out.reasons.push(R('JPEG_BAD_SEGMENT', 'corrupt', { at: i })); return out; }
    if (i + len > size) { out.reasons.push(R('JPEG_TRUNCATED_HEADER', 'corrupt')); return out; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      if (i + 7 <= head.length) {
        out.info.height = head.readUInt16BE(i + 3);
        out.info.width = head.readUInt16BE(i + 5);
        sof = true;
      }
    }
    if (m === 0xda) { sos = true; break; }
    i += len;
  }
  if (!sof && (sos || head.length === size)) { out.reasons.push(R('JPEG_NO_SOF', 'corrupt')); return out; }
  if (sof && (!out.info.width || !out.info.height)) out.reasons.push(R('ZERO_DIMENSIONS', 'corrupt'));
  if (!sos && head.length === size) { out.reasons.push(R('JPEG_NO_SCAN', 'corrupt')); return out; }
  const { tail, zeros } = await tailInfo(fh, size);
  const hasEoi = tail.lastIndexOf(Buffer.from([0xff, 0xd9])) >= 0;
  out.flags.hasEoi = hasEoi;
  if (zeros >= 1024) { out.reasons.push(R('TAIL_ZEROED', 'warn', { bytes: zeros })); out.suspicious = true; }
  if (!hasEoi) { out.reasons.push(R('JPEG_NO_EOI', 'warn')); out.suspicious = true; }
  return out;
}

async function pngStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  if (size < 33) { out.reasons.push(R('PNG_TOO_SMALL', 'corrupt')); return out; }
  let pos = 8;
  let first = true;
  let sawIdat = false;
  let sawIend = false;
  let badCrc = 0;
  const buf = Buffer.alloc(1 << 20);
  while (pos + 12 <= size) {
    const hdr = await readAt(fh, pos, 8);
    if (hdr.length < 8) break;
    const len = u32be(hdr, 0);
    const type = hdr.toString('latin1', 4, 8);
    if (!/^[A-Za-z]{4}$/.test(type)) { out.reasons.push(R('PNG_BAD_CHUNK', 'corrupt', { at: pos })); return out; }
    if (first) {
      if (type !== 'IHDR' || len !== 13) { out.reasons.push(R('PNG_NO_IHDR', 'corrupt')); return out; }
      first = false;
    }
    const end = pos + 8 + len + 4;
    if (end > size) {
      out.reasons.push(R('PNG_TRUNCATED', 'corrupt', { chunk: type }));
      out.flags.truncatedChunk = type;
      return out;
    }
    // stream CRC over type+data
    let crc = crc32Update(0, hdr, 4, 8);
    let remaining = len;
    let p = pos + 8;
    let ihdr = null;
    while (remaining > 0) {
      const take = Math.min(remaining, buf.length);
      const { bytesRead } = await fh.read(buf, 0, take, p);
      if (bytesRead <= 0) break;
      if (type === 'IHDR' && !ihdr) ihdr = Buffer.from(buf.subarray(0, Math.min(bytesRead, 13)));
      crc = crc32Update(crc, buf, 0, bytesRead);
      p += bytesRead;
      remaining -= bytesRead;
    }
    const stored = (await readAt(fh, p, 4)).readUInt32BE(0);
    if (stored !== crc) { badCrc++; out.flags.badCrcChunk = out.flags.badCrcChunk || type; }
    if (ihdr && ihdr.length === 13) { out.info.width = ihdr.readUInt32BE(0); out.info.height = ihdr.readUInt32BE(4); }
    if (type === 'IDAT') sawIdat = true;
    if (type === 'IEND') { sawIend = true; break; }
    pos = end;
  }
  if (badCrc) out.reasons.push(R('PNG_CRC', 'corrupt', { count: badCrc, chunk: out.flags.badCrcChunk }));
  if (!sawIdat) out.reasons.push(R('PNG_NO_DATA', 'corrupt'));
  if (!sawIend) out.reasons.push(R('PNG_NO_IEND', 'corrupt'));
  if (!out.info.width || !out.info.height) out.reasons.push(R('ZERO_DIMENSIONS', 'corrupt'));
  return out;
}

async function gifStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  const head = await readAt(fh, 0, Math.min(size, 16));
  if (head.length < 13 || !/^GIF8[79]a$/.test(head.toString('latin1', 0, 6))) { out.reasons.push(R('GIF_BAD_HEADER', 'corrupt')); return out; }
  out.info.width = head.readUInt16LE(6);
  out.info.height = head.readUInt16LE(8);
  if (!out.info.width || !out.info.height) out.reasons.push(R('ZERO_DIMENSIONS', 'corrupt'));
  const last = await readAt(fh, size - 1, 1);
  if (last[0] !== 0x3b) { out.reasons.push(R('GIF_NO_TRAILER', 'warn')); out.suspicious = true; }
  return out;
}

async function webpStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  const h = await readAt(fh, 0, Math.min(size, 40));
  if (h.length < 20) { out.reasons.push(R('WEBP_TOO_SMALL', 'corrupt')); return out; }
  const riffEnd = u32le(h, 4) + 8;
  if (riffEnd > size) out.reasons.push(R('WEBP_TRUNCATED', 'corrupt', { expected: riffEnd, actual: size }));
  const t = h.toString('latin1', 12, 16);
  try {
    if (t === 'VP8X' && h.length >= 30) { out.info.width = 1 + (h[24] | (h[25] << 8) | (h[26] << 16)); out.info.height = 1 + (h[27] | (h[28] << 8) | (h[29] << 16)); }
    else if (t === 'VP8L' && h.length >= 25 && h[20] === 0x2f) { const v = h.readUInt32LE(21); out.info.width = (v & 0x3fff) + 1; out.info.height = ((v >> 14) & 0x3fff) + 1; }
    else if (t === 'VP8 ' && h.length >= 30) { out.info.width = h.readUInt16LE(26) & 0x3fff; out.info.height = h.readUInt16LE(28) & 0x3fff; }
    else if (!['VP8X', 'VP8L', 'VP8 ', 'ANIM', 'ANMF'].includes(t)) out.reasons.push(R('WEBP_BAD_CHUNK', 'corrupt'));
  } catch { /* ignore */ }
  return out;
}

async function bmpStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  const h = await readAt(fh, 0, Math.min(size, 30));
  if (h.length < 26) { out.reasons.push(R('BMP_TOO_SMALL', 'corrupt')); return out; }
  const declared = u32le(h, 2);
  if (declared && declared > size) out.reasons.push(R('BMP_TRUNCATED', 'corrupt', { expected: declared, actual: size }));
  const dib = u32le(h, 14);
  if (dib >= 40 && h.length >= 26) { out.info.width = Math.abs(h.readInt32LE(18)); out.info.height = Math.abs(h.readInt32LE(22)); }
  else if (dib === 12) { out.info.width = h.readUInt16LE(18); out.info.height = h.readUInt16LE(20); }
  if (out.info.width === 0 || out.info.height === 0) out.reasons.push(R('ZERO_DIMENSIONS', 'corrupt'));
  return out;
}

// ISO-BMFF (mp4 / mov / m4a / heic / avif): walk top-level boxes.
async function isoStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  let pos = 0;
  const types = [];
  let truncated = null;
  let n = 0;
  while (pos + 8 <= size && n < 300000) {
    const h = await readAt(fh, pos, 16);
    if (h.length < 8) break;
    let boxSize = u32be(h, 0);
    const type = h.toString('latin1', 4, 8);
    let hdr = 8;
    if (boxSize === 1) { if (h.length < 16) break; boxSize = Number(h.readBigUInt64BE(8)); hdr = 16; }
    else if (boxSize === 0) boxSize = size - pos;
    if (!/^[\x20-\x7e\xa9]{4}$/.test(type) || boxSize < hdr) {
      out.reasons.push(R('MP4_BAD_BOX', 'corrupt', { at: pos }));
      out.flags.badBoxAt = pos;
      break;
    }
    types.push(type);
    n++;
    if (pos + boxSize > size) { truncated = type; out.flags.truncatedBox = type; break; }
    pos += boxSize;
  }
  out.flags.boxes = types;
  const hasMoov = types.includes('moov');
  const hasFrag = types.includes('moof');
  const hasMdat = types.includes('mdat');
  out.flags.hasMoov = hasMoov;
  if (types.length && !['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(types[0])) out.reasons.push(R('MP4_NO_FTYP', 'warn'));
  if (!hasMoov && !hasFrag && !types.includes('meta')) out.reasons.push(R('MP4_NO_MOOV', 'corrupt'));
  if (truncated === 'moov') out.reasons.push(R('MP4_TRUNCATED_MOOV', 'corrupt'));
  else if (truncated) out.reasons.push(R('TRUNCATED_FILE', 'corrupt', { chunk: truncated }));
  if (!hasMdat && !hasFrag && hasMoov && !types.includes('meta')) out.reasons.push(R('MP4_NO_MDAT', 'corrupt'));
  return out;
}

async function wavStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  if (size < 44) { out.reasons.push(R('WAV_TOO_SMALL', 'corrupt')); return out; }
  const h = await readAt(fh, 0, 12);
  const riff = u32le(h, 4) + 8;
  let pos = 12;
  let fmt = null;
  let data = null;
  while (pos + 8 <= size) {
    const ch = await readAt(fh, pos, 8);
    const id = ch.toString('latin1', 0, 4);
    const len = u32le(ch, 4);
    if (!/^[\x20-\x7e]{4}$/.test(id)) { out.reasons.push(R('WAV_BAD_CHUNK', 'corrupt', { at: pos })); return out; }
    if (id === 'fmt ' && len >= 16) {
      const f = await readAt(fh, pos + 8, 16);
      fmt = { tag: f.readUInt16LE(0), channels: f.readUInt16LE(2), rate: f.readUInt32LE(4), byteRate: f.readUInt32LE(8), align: f.readUInt16LE(12), bits: f.readUInt16LE(14) };
    }
    if (id === 'data') { data = { start: pos + 8, declared: len }; break; }
    pos += 8 + len + (len & 1);
  }
  if (!fmt) { out.reasons.push(R('WAV_NO_FMT', 'corrupt')); return out; }
  if (!data) { out.reasons.push(R('WAV_NO_DATA', 'corrupt')); return out; }
  out.flags.dataStart = data.start;
  const avail = size - data.start;
  out.info.sampleRate = fmt.rate;
  out.info.channels = fmt.channels;
  if (fmt.byteRate) out.info.duration = Math.min(data.declared === 0 || data.declared === 0xffffffff ? avail : data.declared, avail) / fmt.byteRate;
  if (!fmt.rate || !fmt.channels) out.reasons.push(R('WAV_BAD_FMT', 'corrupt'));
  if (data.declared === 0 || data.declared === 0xffffffff) {
    out.reasons.push(R('WAV_UNSET_SIZE', 'warn'));
    out.flags.unsetSize = true;
  } else if (data.declared > avail + 1) {
    out.reasons.push(R('WAV_TRUNCATED', 'corrupt', { expected: data.declared, actual: avail }));
    out.flags.truncated = true;
  } else if (riff > size + 1) {
    out.reasons.push(R('WAV_RIFF_SIZE', 'warn'));
  }
  return out;
}

async function aviStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  const h = await readAt(fh, 0, Math.min(size, 32));
  if (h.length < 24) { out.reasons.push(R('AVI_TOO_SMALL', 'corrupt')); return out; }
  const riff = u32le(h, 4) + 8;
  if (riff > size + 1) out.reasons.push(R('TRUNCATED_FILE', 'corrupt', { expected: riff, actual: size }));
  if (h.toString('latin1', 12, 16) !== 'LIST') out.reasons.push(R('AVI_NO_HDRL', 'corrupt'));
  return out;
}

async function oggStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  const len = Math.min(size, 65536);
  const tail = await readAt(fh, size - len, len);
  let eos = false;
  let idx = tail.length;
  while ((idx = tail.lastIndexOf('OggS', idx - 1, 'latin1')) >= 0) {
    if (idx + 6 < tail.length && (tail[idx + 5] & 4)) { eos = true; break; }
    if (idx === 0) break;
  }
  if (!eos) { out.reasons.push(R('OGG_NO_EOS', 'warn')); out.suspicious = true; }
  return out;
}

async function flacStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  const h = await readAt(fh, 0, Math.min(size, 42));
  if (h.length < 42 || (h[4] & 0x7f) !== 0) { out.reasons.push(R('FLAC_NO_STREAMINFO', 'corrupt')); return out; }
  const rate = (h[18] << 12) | (h[19] << 4) | (h[20] >> 4);
  out.info.sampleRate = rate;
  const total = (h[21] & 0x0f) * 2 ** 32 + h.readUInt32BE(22);
  if (rate && total) out.info.duration = total / rate;
  if (!rate) out.reasons.push(R('FLAC_BAD_STREAMINFO', 'corrupt'));
  return out;
}


function readVint(b, o) {
  const first = b[o];
  let len = 1;
  let mask = 0x80;
  while (len <= 8 && !(first & mask)) { len++; mask >>= 1; }
  if (len > 8 || o + len > b.length) return null;
  let val = first & (mask - 1);
  let allOnes = val === mask - 1;
  for (let i = 1; i < len; i++) { const x = b[o + i]; if (x !== 0xff) allOnes = false; val = val * 256 + x; }
  return { len, val, unknown: allOnes };
}

// Matroska / WebM: compare declared Segment size with the real file size.
async function mkvStruct(fh, size) {
  const out = { reasons: [], info: {}, suspicious: false, flags: {} };
  const h = await readAt(fh, 0, Math.min(size, 64));
  const e = readVint(h, 4);
  if (!e) { out.reasons.push(R('MKV_BAD_HEADER', 'corrupt')); return out; }
  const segPos = 4 + e.len + e.val;
  const s = await readAt(fh, segPos, 16);
  if (s.length < 5 || s.readUInt32BE(0) !== 0x18538067) { out.reasons.push(R('MKV_NO_SEGMENT', 'corrupt')); return out; }
  const sz = readVint(s, 4);
  if (!sz) { out.reasons.push(R('MKV_BAD_HEADER', 'corrupt')); return out; }
  if (!sz.unknown) {
    const segEnd = segPos + 4 + sz.len + sz.val;
    if (segEnd > size + 1) out.reasons.push(R('TRUNCATED_FILE', 'corrupt', { expected: segEnd, actual: size }));
  } else out.flags.unknownSegmentSize = true;
  return out;
}

async function structCheck(fmt, fh, size) {
  switch (fmt) {
    case 'jpeg': return jpegStruct(fh, size);
    case 'png': return pngStruct(fh, size);
    case 'gif': return gifStruct(fh, size);
    case 'webp': return webpStruct(fh, size);
    case 'bmp': return bmpStruct(fh, size);
    case 'mp4': case 'heic': case 'avif': return isoStruct(fh, size);
    case 'wav': return wavStruct(fh, size);
    case 'avi': return aviStruct(fh, size);
    case 'mkv': return mkvStruct(fh, size);
    case 'ogg': return oggStruct(fh, size);
    case 'flac': return flacStruct(fh, size);
    default: return { reasons: [], info: {}, suspicious: false, flags: {} };
  }
}

module.exports = { FORMATS, EXT_KIND, KINDS, extOf, sniff, kindFromSniff, expectedExt, extMatches, structCheck, tailInfo };
