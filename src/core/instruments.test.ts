import { describe, expect, it } from 'vitest';
import { getDrumMachineNames, getSoundfontNames } from 'smplr';
import { INSTRUMENTS } from './instruments';

describe('INSTRUMENTS', () => {
  it('lists the seven instruments in order', () =>
    expect(INSTRUMENTS.map((i) => i.id)).toEqual(['bass', 'keys', 'lead', 'pad', 'strings', 'guitar', 'drums']));

  it('gives bass its four GM programs and a one-octave drop', () => {
    const bass = INSTRUMENTS[0];
    expect(bass.variants.map((v) => v.program)).toEqual([33, 34, 32, 38]);
    expect(bass.octaveShift).toBe(-1);
  });

  it('has four variants per melodic instrument and three drum kits', () => {
    for (const i of INSTRUMENTS) expect(i.variants.length).toBe(i.drums ? 3 : 4);
  });

  it('only names sounds the sampler library ships', () => {
    const fonts = getSoundfontNames();
    const kits = getDrumMachineNames();
    for (const i of INSTRUMENTS)
      for (const v of i.variants) expect(i.drums ? kits : fonts, v.name).toContain(v.smplr);
  });
});
