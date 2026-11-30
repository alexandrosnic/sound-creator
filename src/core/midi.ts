import { instrumentById } from './instruments';
import { loopSteps, type Layer, type Setup } from './types';

const PPQ = 480;
const TICKS_PER_STEP = PPQ / 4;
const DRUM_CHANNEL = 9;

export function trackName(layer: Layer): string {
  const instrument = instrumentById(layer.instrumentId);
  return `${instrument.name} - ${instrument.variants[layer.variant].name}`;
}

export function fileName(setup: Setup, layer?: Layer): string {
  return `sound-creator-${layer ? `${layer.instrumentId}-` : ''}${setup.bpm}bpm.mid`;
}

const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const u32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** MIDI variable-length quantity. */
function vlq(n: number): number[] {
  const bytes = [n & 0x7f];
  while ((n >>= 7) > 0) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
}

function trackChunk(setup: Setup, layer: Layer, channel: number, withTempo: boolean): number[] {
  const data: number[] = [];
  if (withTempo) {
    const microsPerQuarter = Math.round(60_000_000 / setup.bpm);
    data.push(0, 0xff, 0x51, 3, ...u32(microsPerQuarter).slice(1));
    data.push(0, 0xff, 0x58, 4, 4, 2, 24, 8); // 4/4
  }
  const name = ascii(trackName(layer));
  data.push(0, 0xff, 0x03, ...vlq(name.length), ...name);
  const instrument = instrumentById(layer.instrumentId);
  data.push(0, 0xc0 | channel, instrument.variants[layer.variant].program);

  // Note-offs sort before note-ons on the same tick, so back-to-back notes on one pitch stay separate.
  const events = layer.notes
    .flatMap((n) => [
      { tick: n.start * TICKS_PER_STEP, on: 1, pitch: n.pitch, velocity: n.velocity },
      { tick: (n.start + n.duration) * TICKS_PER_STEP, on: 0, pitch: n.pitch, velocity: 0 },
    ])
    .sort((a, b) => a.tick - b.tick || a.on - b.on);
  let now = 0;
  for (const e of events) {
    data.push(...vlq(e.tick - now), (e.on ? 0x90 : 0x80) | channel, e.pitch, e.velocity);
    now = e.tick;
  }
  // End of track sits at the loop end so the imported clip is exactly one loop long.
  data.push(...vlq(loopSteps(setup) * TICKS_PER_STEP - now), 0xff, 0x2f, 0);
  return [...ascii('MTrk'), ...u32(data.length), ...data];
}

/** A type 1 MIDI file, one loop long, with one track per layer. */
export function buildMidi(setup: Setup, layers: Layer[]): Uint8Array {
  const melodicChannels = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];
  let nextMelodic = 0;
  const tracks = layers.flatMap((layer, i) => {
    const channel = instrumentById(layer.instrumentId).drums
      ? DRUM_CHANNEL
      : melodicChannels[nextMelodic++ % melodicChannels.length];
    return trackChunk(setup, layer, channel, i === 0);
  });
  return new Uint8Array([...ascii('MThd'), ...u32(6), ...u16(1), ...u16(layers.length), ...u16(PPQ), ...tracks]);
}
