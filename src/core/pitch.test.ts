import { describe, expect, it } from 'vitest';
import { detectPitch, pitchFrames } from './pitch';

const SR = 44100;
const N = 2048;
const cents = (hz: number, target: number) => Math.abs(1200 * Math.log2(hz / target));

/** A window of summed harmonics of `f0`; `amps[k]` is the level of harmonic k + 1. */
function harmonic(f0: number, amps: number[], sampleRate = SR): Float32Array {
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    amps.forEach((a, k) => (out[i] += 0.2 * a * Math.sin((2 * Math.PI * f0 * (k + 1) * i) / sampleRate + k)));
  }
  return out;
}

describe('detectPitch', () => {
  it.each([82.41, 110, 220, 440, 880, 1318.5])('finds a pure %f Hz tone within 5 cents', (hz) => {
    const found = detectPitch(harmonic(hz, [1]), SR);
    expect(cents(found.hz, hz)).toBeLessThan(5);
    expect(found.clarity).toBeGreaterThan(0.95);
  });

  it('finds the fundamental of a voice-like tone whose second harmonic is the loudest', () => {
    const found = detectPitch(harmonic(110, [0.3, 1, 0.8, 0.5, 0.3, 0.2]), SR);
    expect(cents(found.hz, 110)).toBeLessThan(10);
    expect(found.clarity).toBeGreaterThan(0.9);
  });

  it('does not report an octave below for a bright high note', () => {
    expect(cents(detectPitch(harmonic(660, [1, 0.6, 0.4]), SR).hz, 660)).toBeLessThan(10);
  });

  it('works at 48 kHz too', () => {
    expect(cents(detectPitch(harmonic(196, [1, 0.5], 48000), 48000).hz, 196)).toBeLessThan(5);
  });

  it('reports low clarity for noise and zero for silence', () => {
    let seed = 1;
    const noise = Float32Array.from({ length: N }, () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 31 - 1) * 0.3);
    expect(detectPitch(noise, SR).clarity).toBeLessThan(0.6);
    expect(detectPitch(new Float32Array(N), SR)).toEqual({ hz: 0, clarity: 0 });
  });
});

describe('pitchFrames', () => {
  it('analyses a 48-second take in well under a second per ten seconds of audio', () => {
    const audio = new Float32Array(SR * 48);
    for (let i = 0; i < audio.length; i++) audio[i] = 0.3 * Math.sin((2 * Math.PI * 220 * i) / SR);
    const started = performance.now();
    const frames = pitchFrames(audio, SR);
    expect(frames.length).toBeGreaterThan(4700);
    expect(performance.now() - started).toBeLessThan(4000);
  });
});
