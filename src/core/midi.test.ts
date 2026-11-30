import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import { parseMidi } from 'midi-file';
import { buildMidi, fileName, trackName } from './midi';
import type { Layer, Setup } from './types';

const SETUP: Setup = { bpm: 100, bars: 4, key: null };
const note = (pitch: number, start: number, duration: number) => ({ pitch, start, duration, velocity: 100 });
const bass: Layer = { id: 1, instrumentId: 'bass', variant: 0, muted: false, notes: [note(45, 0, 4), note(48, 6, 2)] };
const drums: Layer = { id: 2, instrumentId: 'drums', variant: 0, muted: true, notes: [note(36, 0, 1), note(38, 4, 1)] };
const keys: Layer = { id: 3, instrumentId: 'keys', variant: 2, muted: false, notes: [note(60, 0, 1)] };

/** Absolute tick of each track's End-of-Track event. */
const trackEnds = (bytes: Uint8Array) =>
  parseMidi(bytes).tracks.map((events) => events.reduce((tick, e) => tick + e.deltaTime, 0));

describe('buildMidi', () => {
  const bytes = buildMidi(SETUP, [bass, drums, keys]);
  const midi = new Midi(bytes);

  it('writes tempo, 4/4 and 480 ticks per quarter', () => {
    expect(Math.round(midi.header.tempos[0].bpm)).toBe(100);
    expect(midi.header.timeSignatures[0].timeSignature).toEqual([4, 4]);
    expect(midi.header.ppq).toBe(480);
  });

  it('writes one named track per layer, muted ones included', () => {
    expect(midi.tracks.map((t) => t.name)).toEqual(['Bass - Finger bass', 'Drums - TR-808 kit', 'Keys - Organ']);
  });

  it('sets program and channel, with drums on channel 10', () => {
    expect(midi.tracks.map((t) => t.channel)).toEqual([0, 9, 1]);
    expect(midi.tracks[0].instrument.number).toBe(33);
    expect(midi.tracks[2].instrument.number).toBe(16);
  });

  it('places notes at 120 ticks per step', () => {
    expect(midi.tracks[0].notes.map((n) => [n.midi, n.ticks, n.durationTicks])).toEqual([[45, 0, 480], [48, 720, 240]]);
    expect(Math.round(midi.tracks[0].notes[0].velocity * 127)).toBe(100);
  });

  it('makes every track exactly one loop long, even when its last note ends early', () => {
    expect(trackEnds(bytes)).toEqual([7680, 7680, 7680]);
  });

  it('exports a single layer as a one-track file', () => {
    const one = new Midi(buildMidi(SETUP, [keys]));
    expect(one.tracks.length).toBe(1);
    expect(Math.round(one.header.tempos[0].bpm)).toBe(100);
  });

  it('keeps two notes on the same pitch back to back as two notes', () => {
    const layer: Layer = { ...bass, notes: [note(45, 0, 2), note(45, 2, 2)] };
    expect(new Midi(buildMidi(SETUP, [layer])).tracks[0].notes.map((n) => [n.ticks, n.durationTicks])).toEqual([[0, 240], [240, 240]]);
  });
});

describe('names', () => {
  it('names tracks after instrument and sound', () => expect(trackName(bass)).toBe('Bass - Finger bass'));
  it('names files after tempo and layer', () => {
    expect(fileName(SETUP)).toBe('sound-creator-100bpm.mid');
    expect(fileName(SETUP, bass)).toBe('sound-creator-bass-100bpm.mid');
  });
});
