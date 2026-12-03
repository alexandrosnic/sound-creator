import { fft } from './fft';
import { detectOnsets } from './onsets';
import { VELOCITY, loopSteps, stepSeconds, type Note, type Setup } from './types';

export const KICK = 36;
export const SNARE = 38;
export const HAT = 42;

// Where the "centre of brightness" of a hit falls decides the drum. Tune by ear.
const KICK_BELOW_HZ = 400;
const SNARE_BELOW_HZ = 2500;
const FFT_SIZE = 2048; // about 50 ms at 44.1 kHz

export function classifyHit(centroidHz: number): number {
  if (centroidHz < KICK_BELOW_HZ) return KICK;
  return centroidHz < SNARE_BELOW_HZ ? SNARE : HAT;
}

/** Energy-weighted mean frequency of the first ~50 ms of `samples`. */
export function spectralCentroid(samples: Float32Array, sampleRate: number): number {
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const count = Math.min(FFT_SIZE, samples.length);
  for (let i = 0; i < count; i++) re[i] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (count - 1)));
  fft(re, im);
  let weighted = 0;
  let total = 0;
  for (let k = 1; k < FFT_SIZE / 2; k++) {
    const power = re[k] * re[k] + im[k] * im[k];
    weighted += power * k;
    total += power;
  }
  return total === 0 ? 0 : ((weighted / total) * sampleRate) / FFT_SIZE;
}

/** Beatboxed hits to drum notes on the 16th grid. See `notesFromFrames` for `loopStart`. */
export function drumsFromAudio(samples: Float32Array, sampleRate: number, setup: Setup, loopStart: number): Note[] {
  const step = stepSeconds(setup.bpm);
  const end = loopSteps(setup);
  const notes: Note[] = [];
  for (const onset of detectOnsets(samples, sampleRate)) {
    let start = Math.round((onset - loopStart) / step);
    if (start > end || start < -1) continue;
    if (start === end) start = 0;
    start = Math.max(0, start);
    const pitch = classifyHit(spectralCentroid(samples.subarray(Math.round(onset * sampleRate)), sampleRate));
    if (!notes.some((n) => n.start === start && n.pitch === pitch)) notes.push({ pitch, start, duration: 1, velocity: VELOCITY });
  }
  return notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}
