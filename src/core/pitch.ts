import { PitchDetector } from 'pitchy';

/** `midi` is a fractional MIDI note number, or null where no clear pitch was heard. */
export type PitchFrame = { time: number; midi: number | null };

const WINDOW = 2048;
const HOP_SECONDS = 0.01;
const MIN_CLARITY = 0.9;
const MIN_LEVEL = 0.01;
const MIN_HZ = 60;
const MAX_HZ = 1500;

/** One pitch estimate every 10 ms. A frame's time is the centre of its analysis window. */
export function pitchFrames(samples: Float32Array, sampleRate: number): PitchFrame[] {
  const detector = PitchDetector.forFloat32Array(WINDOW);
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
      const [hz, clarity] = detector.findPitch(samples.subarray(i, i + WINDOW), sampleRate);
      if (clarity >= MIN_CLARITY && hz >= MIN_HZ && hz <= MAX_HZ) midi = 69 + 12 * Math.log2(hz / 440);
    }
    frames.push({ time: centre / sampleRate, midi });
  }
  return frames;
}
