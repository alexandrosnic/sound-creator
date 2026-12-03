// End-to-end check in headless Chrome with a fake microphone: record bass, switch sound,
// keep, record drums, export, and parse the exported file. Needs the dev server running
// (`npm run dev -- --port 5179`) and internet for the instrument samples.
// Chrome is taken from $CHROME, or from Playwright's download cache.
import { chromium } from 'playwright-core';
import midiPkg from '@tonejs/midi';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const URL = process.env.APP_URL ?? 'http://localhost:5179/';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sound-creator-'));

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  for (const dir of fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')))
    for (const sub of fs.readdirSync(path.join(cache, dir))) {
      const exe = path.join(cache, dir, sub, 'chrome');
      if (fs.existsSync(exe)) return exe;
    }
  throw new Error('Set CHROME to a Chrome or Chromium executable.');
}

/** A 220 Hz note on every beat at 100 BPM (0.3 s on, 0.3 s off), as a WAV Chrome loops as the mic. */
function writeBeatWav(file) {
  const sr = 48000, n = sr * 6, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const p = i % (0.6 * sr);
    const on = p < 0.3 * sr ? Math.min(1, p / 240, (0.3 * sr - p) / 240) : 0;
    b.writeInt16LE(Math.round(0.5 * on * Math.sin((2 * Math.PI * 220 * p) / sr) * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, b);
}

let failed = false;
const check = (name, pass, got = '') => { failed ||= !pass; console.log(pass ? 'PASS' : 'FAIL', name, got); };

const wav = path.join(tmp, 'beat.wav');
writeBeatWav(wav);
const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`],
});
const page = await browser.newPage({ acceptDownloads: true });
page.on('pageerror', (e) => check('no page errors', false, e.message));
await page.goto(URL);

async function take(instrument) {
  await page.click(`button[data-arg="${instrument}"]`);
  await page.waitForSelector('[data-action="keep"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  return page.evaluate(() => window.soundCreator.state.pending.rawNotes);
}
const onTheBeat = (notes) => notes.length >= 15 && notes.length <= 17 && notes.slice(2).every((n, i) => n.start - notes[i + 1].start === 4);

const bass = await take('bass');
check('bass: one A3 per beat', onTheBeat(bass) && bass.every((n) => n.pitch === 57), `${bass.length} notes`);
await page.click('[data-action="variant"][data-arg="2"]');
await page.waitForTimeout(2500);
check('switched sound loaded', await page.evaluate(() => !window.soundCreator.state.pending.soundError));
await page.click('[data-action="keep"]');
const drums = await take('drums');
check('drums: one kick per beat', onTheBeat(drums) && drums.every((n) => n.pitch === 36), `${drums.length} hits`);
await page.click('[data-action="keep"]');
check('still looping', await page.evaluate(() => window.soundCreator.engine.playing));

const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="exportAll"]')]);
const out = path.join(tmp, 'out.mid');
await download.saveAs(out);
const midi = new midiPkg.Midi(fs.readFileSync(out));
check('exported file has both named tracks at 100 BPM',
  Math.round(midi.header.tempos[0].bpm) === 100 && midi.tracks.map((t) => t.name).join('|') === 'Bass - Acoustic bass|Drums - TR-808 kit',
  midi.tracks.map((t) => `${t.name} (${t.notes.length})`).join(', '));
await browser.close();
console.log(failed ? 'FAILED' : 'ALL PASS');
process.exit(failed ? 1 : 0);
