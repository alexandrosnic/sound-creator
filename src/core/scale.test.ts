import { describe, expect, it } from 'vitest';
import { shiftOctave, snapToKey } from './scale';
import { clampBpm, type Note } from './types';

const n = (pitch: number): Note => ({ pitch, start: 0, duration: 1, velocity: 100 });
const C_MAJOR = { root: 0, mode: 'major' } as const;

describe('snapToKey', () => {
  it('sends a tie to the lower scale tone', () => expect(snapToKey(61, C_MAJOR)).toBe(60));
  it('snaps D#4 down to D4 in C major', () => expect(snapToKey(63, C_MAJOR)).toBe(62));
  it('snaps D#4 down to D4 in A minor', () => expect(snapToKey(63, { root: 9, mode: 'minor' })).toBe(62));
  it('leaves scale tones alone', () => expect(snapToKey(64, C_MAJOR)).toBe(64));
  it('does nothing without a key', () => expect(snapToKey(61, null)).toBe(61));
});

describe('shiftOctave', () => {
  it('moves notes by octaves', () => expect(shiftOctave([n(60)], -1)[0].pitch).toBe(48));
  it('clamps at the top of the MIDI range', () => expect(shiftOctave([n(120)], 1)[0].pitch).toBe(127));
  it('clamps at the bottom of the MIDI range', () => expect(shiftOctave([n(5)], -1)[0].pitch).toBe(0));
});

describe('clampBpm', () => {
  it('falls back to 100 for non-numbers', () => expect(clampBpm('abc')).toBe(100));
  it('raises low tempos to 40', () => expect(clampBpm(10)).toBe(40));
  it('lowers high tempos to 240', () => expect(clampBpm(999)).toBe(240));
  it('accepts numeric strings', () => expect(clampBpm('128')).toBe(128));
});
