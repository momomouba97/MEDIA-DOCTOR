'use strict';
// Builds a few good/broken sample files with the bundled ffmpeg and checks the engine classifies them correctly.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { getBins } = require('../engine/bin');
const { checkFile } = require('../engine/checks');
const F = require('../engine/formats');

(async () => {
  const bins = getBins(true);
  console.log('ffmpeg:', bins.ffmpeg, bins.version, '| source:', bins.source, '| ok:', bins.ok);
  if (!bins.ok) { console.error('engine not available'); process.exit(1); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdself-'));
  const run = (args) => spawnSync(bins.ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' });
  const vcodec = bins.encoders.includes('libx264') ? ['-c:v', 'libx264', '-preset', 'ultrafast'] : ['-c:v', 'mpeg4'];
  run(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=1', '-frames:v', '1', '-q:v', '2', path.join(dir, 'good.jpg')]);
  run(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=5', path.join(dir, 'good.wav')]);
  run(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '4', ...vcodec, '-c:a', 'aac', '-shortest', path.join(dir, 'good.mp4')]);
  const cut = (src, dst, frac) => { const d = fs.readFileSync(path.join(dir, src)); fs.writeFileSync(path.join(dir, dst), d.subarray(0, Math.floor(d.length * frac))); };
  cut('good.jpg', 'broken.jpg', 0.5);
  cut('good.wav', 'broken.wav', 0.5);
  cut('good.mp4', 'broken.mp4', 0.5);
  fs.writeFileSync(path.join(dir, 'empty.png'), '');
  const expect = { 'good.jpg': 'ok', 'good.wav': 'ok', 'good.mp4': 'ok', 'broken.jpg': 'corrupt', 'broken.wav': 'corrupt', 'broken.mp4': 'corrupt', 'empty.png': 'corrupt' };
  let fail = 0;
  for (const name of Object.keys(expect)) {
    const p = path.join(dir, name);
    if (!fs.existsSync(p)) { console.log('SKIP (not generated)', name); continue; }
    const ext = F.extOf(name);
    const r = await checkFile({ path: p, name, ext, size: fs.statSync(p).size, kind: F.EXT_KIND[ext] }, { depth: 'standard', tolerance: 'normal', threads: 1 }, bins);
    const good = r.status === expect[name];
    if (!good) fail++;
    console.log(good ? 'PASS' : 'FAIL', name.padEnd(12), r.status.padEnd(8), r.reasons.map((x) => x.code).join(','));
  }
  console.log(fail ? `${fail} check(s) failed` : 'engine self-test passed');
  process.exit(fail ? 1 : 0);
})();
