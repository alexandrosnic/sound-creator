import { describe, expect, it } from 'vitest';
import { melodyFromAudio, notesFromFrames } from './notes';
import { tone, vibrato } from './testSignals';
import type { Setup } from './types';

const SR = 44100;
const STEP = 0.15; // one 16th at 100 BPM
const LOOP_START = 0.3;
const ONE_BAR: Setup = { bpm: 100, bars: 1, key: null };
const TOTAL = LOOP_START + 16 * STEP + 0.3;
const at = (step: number) => LOOP_START + step * STEP;
const shape = (notes: { pitch: number; start: number; duration: number }[]) =>
  notes.map((n) => [n.pitch, n.start, n.duration]);

describe('melodyFromAudio', () => {
  it('turns a three-note melody into exactly three notes on the grid', () => {
    const audio = tone(SR, [
      { hz: 220, start: at(0), dur: 4 * STEP - 0.03 },
      { hz: 261.63, start: at(4), dur: 4 * STEP - 0.03 },
      { hz: 329.63, start: at(8), dur: 8 * STEP - 0.03 },
    ], TOTAL);
    const notes = melodyFromAudio(audio, SR, ONE_BAR, LOOP_START);
    expect(shape(notes)).toEqual([[57, 0, 4], [60, 4, 4], [64, 8, 8]]);
    expect(notes.every((n) => n.velocity === 100)).toBe(true);
  });

  it('keeps repeated notes on one pitch separate, even with only a 30 ms dip between them', () => {
    const audio = tone(SR, [0, 2, 4, 6].map((s) => ({ hz: 220, start: at(s), dur: 2 * STEP - 0.03 })), TOTAL);
    expect(shape(melodyFromAudio(audio, SR, ONE_BAR, LOOP_START))).toEqual([[57, 0, 2], [57, 2, 2], [57, 4, 2], [57, 6, 2]]);
  });

  it('snaps a downbeat sung 40 ms early onto beat 1', () => {
    const audio = tone(SR, [{ hz: 220, start: LOOP_START - 0.04, dur: 0.3 }], TOTAL);
    expect(shape(melodyFromAudio(audio, SR, ONE_BAR, LOOP_START))).toEqual([[57, 0, 2]]);
  });

  it('wraps a note sung just before the loop end to the loop start', () => {
    const audio = tone(SR, [{ hz: 220, start: at(16) - 0.03, dur: 0.2 }], TOTAL);
    expect(shape(melodyFromAudio(audio, SR, ONE_BAR, LOOP_START))).toEqual([[57, 0, 1]]);
  });

  it('leaves a pickup note on the last 16th where it is', () => {
    const audio = tone(SR, [{ hz: 220, start: at(15), dur: 0.12 }], TOTAL);
    expect(shape(melodyFromAudio(audio, SR, ONE_BAR, LOOP_START))).toEqual([[57, 15, 1]]);
  });

  it('cuts a note held past the loop end at the loop end', () => {
    const audio = tone(SR, [{ hz: 220, start: at(12), dur: 4 * STEP + 0.25 }], TOTAL);
    expect(shape(melodyFromAudio(audio, SR, ONE_BAR, LOOP_START))).toEqual([[57, 12, 4]]);
  });

  it('snaps to the key when one is set', () => {
    const audio = tone(SR, [{ hz: 277.18, start: at(0), dur: 0.5 }], TOTAL);
    const inC = { ...ONE_BAR, key: { root: 0, mode: 'major' as const } };
    expect(melodyFromAudio(audio, SR, inC, LOOP_START)[0].pitch).toBe(60);
    expect(melodyFromAudio(audio, SR, ONE_BAR, LOOP_START)[0].pitch).toBe(61);
  });

  it('keeps a held note with vibrato as one note, even when sung between two semitones', () => {
    for (const midi of [60, 60.3, 60.5]) {
      const audio = vibrato(SR, { midi, cents: 40, rateHz: 5.5, start: at(0), dur: 2 }, TOTAL);
      const notes = melodyFromAudio(audio, SR, ONE_BAR, LOOP_START);
      expect(notes.map((n) => [n.start, n.duration]), `centred on ${midi}`).toEqual([[0, 13]]);
    }
  });

  it('folds a short scoop from the semitone below into the note it leads to', () => {
    const scoop = (start: number) =>
      tone(SR, [{ hz: 246.94, start, dur: 0.09 }, { hz: 261.63, start: start + 0.09, dur: 0.5 }], TOTAL);
    expect(shape(melodyFromAudio(scoop(at(0)), SR, ONE_BAR, LOOP_START))).toEqual([[60, 0, 4]]);
    expect(shape(melodyFromAudio(scoop(at(0) - 0.03), SR, ONE_BAR, LOOP_START))).toEqual([[60, 0, 4]]);
  });

  it('returns no notes for silence', () => {
    expect(melodyFromAudio(new Float32Array(Math.round(TOTAL * SR)), SR, ONE_BAR, LOOP_START)).toEqual([]);
  });
});

describe('notesFromFrames', () => {
  it('keeps the longer of two notes that land on the same step', () => {
    const frames = [
      ...Array.from({ length: 9 }, (_, i) => ({ time: LOOP_START - 0.05 + i * 0.01, midi: 55 })),
      ...Array.from({ length: 6 }, (_, i) => ({ time: LOOP_START + 0.04 + i * 0.01, midi: null })),
      ...Array.from({ length: 40 }, (_, i) => ({ time: LOOP_START + 0.06 + i * 0.01, midi: 62 })),
    ];
    expect(shape(notesFromFrames(frames, [], ONE_BAR, LOOP_START))).toEqual([[62, 0, 3]]);
  });

  it('returns no notes when every frame is unvoiced', () => {
    const frames = Array.from({ length: 200 }, (_, i) => ({ time: i * 0.01, midi: null }));
    expect(notesFromFrames(frames, [], ONE_BAR, LOOP_START)).toEqual([]);
  });

  it('ignores a two-frame pitch blip inside a note', () => {
    const frames = Array.from({ length: 60 }, (_, i) => ({ time: LOOP_START + i * 0.01, midi: i === 30 || i === 31 ? 69.2 : 57.1 }));
    expect(shape(notesFromFrames(frames, [], ONE_BAR, LOOP_START))).toEqual([[57, 0, 4]]);
  });
});
