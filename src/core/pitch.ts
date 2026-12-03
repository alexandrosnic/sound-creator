import { fft } from './fft';

/** `midi` is a fractional MIDI note number, or null where no clear pitch was heard. */
export type PitchFrame = { time: number; midi: number | null };

const WINDOW = 2048;
const HOP_SECONDS = 0.01;
const MIN_CLARITY = 0.9;
const MIN_LEVEL = 0.01;
const MIN_HZ = 60;
const MAX_HZ = 1500;
const PEAK_RATIO = 0.9; // take the first peak at least this tall relative to the tallest

/**
 * Pitch of one window by the McLeod method: the normalised square difference function
 * (an autocorrelation that stays between -1 and 1 at every lag) peaks at each multiple
 * of the period; the first peak nearly as tall as the tallest is the period, which
 * avoids both octave-up and octave-down errors. `clarity` is that peak's height:
 * near 1 for a clean pitched sound, low for noise.
 */
export function detectPitch(window: Float32Array, sampleRate: number): { hz: number; clarity: number } {
  const n = window.length;
  let size = 1;
  while (size < 2 * n) size <<= 1;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(window);
  // Autocorrelation = inverse transform of the power spectrum. Zero-padding to twice
  // the window keeps lags from wrapping around.
  fft(re, im);
  for (let k = 0; k < size; k++) {
    re[k] = re[k] * re[k] + im[k] * im[k];
    im[k] = 0;
  }
  fft(re, im); // the power spectrum is real and even, so a forward transform inverts it (times `size`)

  const maxLag = Math.min(n - 1, Math.ceil(sampleRate / MIN_HZ) + 2);
  const nsdf = new Float64Array(maxLag + 1);
  let energy = 0;
  for (let j = 0; j < n; j++) energy += window[j] * window[j];
  let norm = 2 * energy; // sum of x[j]^2 + x[j + lag]^2 over the overlap, updated lag by lag
  if (norm === 0) return { hz: 0, clarity: 0 };
  nsdf[0] = 1;
  for (let lag = 1; lag <= maxLag; lag++) {
    norm -= window[lag - 1] * window[lag - 1] + window[n - lag] * window[n - lag];
    nsdf[lag] = norm > 0 ? (2 * re[lag]) / size / norm : 0;
  }

  // The tallest point of each positive lobe after the first zero crossing.
  const peaks: number[] = [];
  let lag = 1;
  while (lag <= maxLag && nsdf[lag] > 0) lag++;
  while (lag < maxLag) {
    while (lag < maxLag && nsdf[lag] <= 0) lag++;
    let best = lag;
    while (lag < maxLag && nsdf[lag] > 0) {
      if (nsdf[lag] > nsdf[best]) best = lag;
      lag++;
    }
    if (best > 0 && best < maxLag && nsdf[best] > nsdf[best - 1] && nsdf[best] >= nsdf[best + 1]) peaks.push(best);
  }
  if (peaks.length === 0) return { hz: 0, clarity: 0 };
  const tallest = Math.max(...peaks.map((p) => nsdf[p]));
  const chosen = peaks.find((p) => nsdf[p] >= PEAK_RATIO * tallest)!;

  // A parabola through the peak and its neighbours gives the period to a fraction of a sample.
  const [a, b, c] = [nsdf[chosen - 1], nsdf[chosen], nsdf[chosen + 1]];
  const shift = a - 2 * b + c === 0 ? 0 : (0.5 * (a - c)) / (a - 2 * b + c);
  return { hz: sampleRate / (chosen + shift), clarity: Math.min(1, b - 0.25 * (a - c) * shift) };
}

/** One pitch estimate every 10 ms. A frame's time is the centre of its analysis window. */
export function pitchFrames(samples: Float32Array, sampleRate: number): PitchFrame[] {
  const hop = Math.round(sampleRate * HOP_SECONDS);
  const frames: PitchFrame[] = [];
  for (let i = 0; i + WINDOW <= samples.length; i += hop) {
    const centre = i + WINDOW / 2;
    // Gate on the level right at the centre, so note edges are not smeared by the long window.
    let sum = 0;
    for (let j = centre - hop; j < centre + hop; j++) sum += samples[j] * samples[j];
    const level = Math.sqrt(sum / (2 * hop));
    let midi: number | null = null;
    if (level >= MIN_LEVEL) {
      const { hz, clarity } = detectPitch(samples.subarray(i, i + WINDOW), sampleRate);
      if (clarity >= MIN_CLARITY && hz >= MIN_HZ && hz <= MAX_HZ) midi = 69 + 12 * Math.log2(hz / 440);
    }
    frames.push({ time: centre / sampleRate, midi });
  }
  return frames;
}
