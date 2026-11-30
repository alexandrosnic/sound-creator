import { describe, expect, it } from 'vitest';
import { detectOnsets } from './onsets';
import { tone } from './testSignals';

const SR = 44100;

describe('detectOnsets', () => {
  it('finds the start of each separate burst', () => {
    const audio = tone(SR, [0.3, 0.9, 1.5].map((start) => ({ hz: 220, start, dur: 0.2 })), 2);
    const onsets = detectOnsets(audio, SR);
    expect(onsets.length).toBe(3);
    [0.3, 0.9, 1.5].forEach((t, i) => expect(Math.abs(onsets[i] - t)).toBeLessThan(0.02));
  });

  it('finds a re-attack after a 30 ms dip', () => {
    const audio = tone(SR, [{ hz: 220, start: 0.3, dur: 0.27 }, { hz: 220, start: 0.6, dur: 0.27 }], 1.2);
    expect(detectOnsets(audio, SR).length).toBe(2);
  });

  it('finds nothing inside a steady note or in silence', () => {
    expect(detectOnsets(tone(SR, [{ hz: 220, start: 0.1, dur: 1.5 }], 2), SR).length).toBe(1);
    expect(detectOnsets(new Float32Array(SR), SR)).toEqual([]);
  });
});
