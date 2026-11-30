import { detectOnsets } from './onsets';
import { pitchFrames, type PitchFrame } from './pitch';
import { snapToKey } from './scale';
import { VELOCITY, loopSteps, stepSeconds, type Note, type Setup } from './types';

const HOP = 0.01;
const MEDIAN_WIDTH = 5;
const MERGE_GAP = 0.05;
const ONSET_SLACK = 0.03;
const MIN_SPLIT = 0.06;
const MIN_NOTE = 0.08;

type Span = { pitch: number; t0: number; t1: number };

function medianFiltered(frames: PitchFrame[]): (number | null)[] {
  const rounded = frames.map((f) => (f.midi === null ? null : Math.round(f.midi)));
  const half = (MEDIAN_WIDTH - 1) / 2;
  return rounded.map((p, i) => {
    if (p === null) return null;
    const near = rounded.slice(Math.max(0, i - half), i + half + 1).filter((x): x is number => x !== null);
    near.sort((a, b) => a - b);
    return near[Math.floor(near.length / 2)];
  });
}

function spans(frames: PitchFrame[]): Span[] {
  const pitches = medianFiltered(frames);
  const out: Span[] = [];
  let open: Span | null = null;
  pitches.forEach((p, i) => {
    const t = frames[i].time;
    if (open && p === open.pitch && t - open.t1 < HOP * 1.5) {
      open.t1 = t + HOP;
    } else {
      open = p === null ? null : { pitch: p, t0: t, t1: t + HOP };
      if (open) out.push(open);
    }
  });
  return out;
}

function mergeAcrossShortGaps(input: Span[], onsets: number[]): Span[] {
  const out: Span[] = [];
  for (const s of input) {
    const prev = out[out.length - 1];
    const reattack = prev && onsets.some((o) => o > prev.t1 - ONSET_SLACK && o < s.t0 + ONSET_SLACK);
    if (prev && prev.pitch === s.pitch && s.t0 - prev.t1 < MERGE_GAP && !reattack) prev.t1 = s.t1;
    else out.push({ ...s });
  }
  return out;
}

function splitAtOnsets(input: Span[], onsets: number[]): Span[] {
  const out: Span[] = [];
  for (const s of input) {
    let t0 = s.t0;
    for (const o of onsets) {
      if (o - t0 > MIN_SPLIT && s.t1 - o > MIN_SPLIT) {
        out.push({ pitch: s.pitch, t0, t1: o });
        t0 = o;
      }
    }
    out.push({ pitch: s.pitch, t0, t1: s.t1 });
  }
  return out;
}

/**
 * Pitch frames to notes on the 16th grid. `loopStart` is where step 0 falls in the
 * recording, in seconds; the recording has a little pre-roll and post-roll around the loop.
 */
export function notesFromFrames(frames: PitchFrame[], onsets: number[], setup: Setup, loopStart: number): Note[] {
  const step = stepSeconds(setup.bpm);
  const end = loopSteps(setup);
  const sung = splitAtOnsets(mergeAcrossShortGaps(spans(frames), onsets), onsets).filter((s) => s.t1 - s.t0 >= MIN_NOTE);

  const notes: Note[] = [];
  for (const s of sung) {
    let start = Math.round((s.t0 - loopStart) / step);
    const duration = Math.max(1, Math.round((s.t1 - s.t0) / step));
    if (start < 0 && s.t1 <= loopStart) continue; // entirely inside the count-in
    if (start > end) continue; // entirely after the loop
    if (start === end) start = 0; // sung a hair before the loop came round
    start = Math.max(0, start);
    if (notes.some((n) => n.start === start)) continue; // one note per step; first one sung wins
    notes.push({ pitch: snapToKey(s.pitch, setup.key), start, duration, velocity: VELOCITY });
  }

  notes.sort((a, b) => a.start - b.start);
  notes.forEach((n, i) => {
    const limit = i + 1 < notes.length ? notes[i + 1].start : end;
    n.duration = Math.min(n.duration, limit - n.start);
  });
  return notes;
}

export function melodyFromAudio(samples: Float32Array, sampleRate: number, setup: Setup, loopStart: number): Note[] {
  return notesFromFrames(pitchFrames(samples, sampleRate), detectOnsets(samples, sampleRate), setup, loopStart);
}
