import { detectOnsets } from './onsets';
import { pitchFrames, type PitchFrame } from './pitch';
import { snapToKey } from './scale';
import { VELOCITY, loopSteps, stepSeconds, type Note, type Setup } from './types';

const HOP = 0.01;
const SMOOTH_HALF = 7; // pitch is smoothed over 150 ms, about one cycle of vibrato
const HYSTERESIS = 0.7; // semitones the smoothed pitch must move before the note changes
const MERGE_GAP = 0.05;
const ONSET_SLACK = 0.03;
const MIN_SPLIT = 0.06;
const MIN_NOTE = 0.08;
const SCOOP_MAX = 0.12;
const SCOOP_INTERVAL = 2;

type Span = { pitch: number; t0: number; t1: number };

/**
 * One semitone per frame. The fractional pitch is median-smoothed within each sung
 * stretch, then held on its current note until it clearly moves to another, so
 * vibrato or a note sung between two semitones does not flip back and forth.
 */
function steadyPitches(frames: PitchFrame[]): (number | null)[] {
  let current: number | null = null;
  return frames.map((frame, i) => {
    if (frame.midi === null) return (current = null);
    const near = [frame.midi];
    for (let k = i - 1; k >= i - SMOOTH_HALF && frames[k]?.midi != null; k--) near.push(frames[k].midi!);
    for (let k = i + 1; k <= i + SMOOTH_HALF && frames[k]?.midi != null; k++) near.push(frames[k].midi!);
    near.sort((x, y) => x - y);
    const smooth = near[Math.floor(near.length / 2)];
    if (current === null || Math.abs(smooth - current) > HYSTERESIS) current = Math.round(smooth);
    return current;
  });
}

function spans(frames: PitchFrame[]): Span[] {
  const pitches = steadyPitches(frames);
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

/** A short slide up or down into a note becomes part of that note. */
function foldScoops(input: Span[], maxSeconds: number): Span[] {
  const out = input.map((s) => ({ ...s }));
  for (let i = out.length - 2; i >= 0; i--) {
    const lead = out[i];
    const target = out[i + 1];
    const adjacent = target.t0 - lead.t1 < ONSET_SLACK;
    const close = lead.pitch !== target.pitch && Math.abs(lead.pitch - target.pitch) <= SCOOP_INTERVAL;
    if (adjacent && close && lead.t1 - lead.t0 < maxSeconds) {
      target.t0 = lead.t0;
      out.splice(i, 1);
    }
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
  const scoopMax = Math.min(SCOOP_MAX, 0.7 * step); // never swallow a real 16th note
  const sung = foldScoops(splitAtOnsets(mergeAcrossShortGaps(spans(frames), onsets), onsets), scoopMax)
    .filter((s) => s.t1 - s.t0 >= MIN_NOTE)
    .sort((a, b) => b.t1 - b.t0 - (a.t1 - a.t0)); // longest first, so it wins a shared step

  const notes: Note[] = [];
  for (const s of sung) {
    let start = Math.round((s.t0 - loopStart) / step);
    const duration = Math.max(1, Math.round((s.t1 - s.t0) / step));
    if (start < 0 && s.t1 <= loopStart) continue; // entirely inside the count-in
    if (start > end) continue; // entirely after the loop
    if (start === end) start = 0; // sung a hair before the loop came round
    start = Math.max(0, start);
    if (notes.some((n) => n.start === start)) continue; // one note per step; the longest wins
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
