import { describe, expect, it } from 'vitest';
import { HAT, KICK, SNARE, classifyHit, drumsFromAudio, spectralCentroid } from './drums';
import { tone } from './testSignals';
import type { Setup } from './types';

const SR = 44100;
const STEP = 0.15;
const LOOP_START = 0.3;
const ONE_BAR: Setup = { bpm: 100, bars: 1, key: { root: 0, mode: 'major' } };
const TOTAL = LOOP_START + 16 * STEP + 0.3;
const at = (step: number) => LOOP_START + step * STEP;
const burst = (hz: number) => tone(SR, [{ hz, start: 0, dur: 0.08 }], 0.1);

describe('classifyHit', () => {
  it('hears a low thump as a kick', () => expect(classifyHit(spectralCentroid(burst(80), SR))).toBe(KICK));
  it('hears a mid burst as a snare', () => expect(classifyHit(spectralCentroid(burst(1000), SR))).toBe(SNARE));
  it('hears a bright burst as a hi-hat', () => expect(classifyHit(spectralCentroid(burst(6000), SR))).toBe(HAT));
  it('uses GM drum notes', () => expect([KICK, SNARE, HAT]).toEqual([36, 38, 42]));
});

describe('drumsFromAudio', () => {
  it('turns a beatboxed bar into kick, snare and hat hits on the grid', () => {
    const hits: [number, number][] = [
      [0, 80], [2, 6000], [4, 1000], [6, 6000], [8, 80], [10, 6000], [12, 1000], [14, 6000],
    ];
    const audio = tone(SR, hits.map(([step, hz]) => ({ hz, start: at(step), dur: 0.08 })), TOTAL);
    const notes = drumsFromAudio(audio, SR, ONE_BAR, LOOP_START);
    expect(notes.map((n) => [n.pitch, n.start])).toEqual([
      [36, 0], [42, 2], [38, 4], [42, 6], [36, 8], [42, 10], [38, 12], [42, 14],
    ]);
    expect(notes.every((n) => n.duration === 1 && n.velocity === 100)).toBe(true);
  });

  it('wraps a hit just before the loop end to the start and snaps an early downbeat', () => {
    const late = tone(SR, [{ hz: 80, start: at(16) - 0.03, dur: 0.08 }], TOTAL);
    expect(drumsFromAudio(late, SR, ONE_BAR, LOOP_START).map((n) => n.start)).toEqual([0]);
    const early = tone(SR, [{ hz: 80, start: LOOP_START - 0.04, dur: 0.08 }], TOTAL);
    expect(drumsFromAudio(early, SR, ONE_BAR, LOOP_START).map((n) => n.start)).toEqual([0]);
  });

  it('collapses two hits of the same drum on one step', () => {
    const audio = tone(SR, [{ hz: 80, start: at(4) - 0.04, dur: 0.03 }, { hz: 80, start: at(4) + 0.03, dur: 0.03 }], TOTAL);
    expect(drumsFromAudio(audio, SR, ONE_BAR, LOOP_START).length).toBe(1);
  });

  it('returns no hits for silence', () => {
    expect(drumsFromAudio(new Float32Array(Math.round(TOTAL * SR)), SR, ONE_BAR, LOOP_START)).toEqual([]);
  });
});
