import type { Key, Note } from './types';

const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };

/** Nearest tone of the key's scale; a tie goes to the lower tone. */
export function snapToKey(pitch: number, key: Key | null): number {
  if (!key) return pitch;
  const inScale = (p: number) => SCALES[key.mode].includes((((p - key.root) % 12) + 12) % 12);
  if (inScale(pitch)) return pitch;
  return inScale(pitch - 1) ? pitch - 1 : pitch + 1;
}

export function shiftOctave(notes: Note[], octaves: number): Note[] {
  return notes.map((n) => ({ ...n, pitch: Math.min(127, Math.max(0, n.pitch + 12 * octaves)) }));
}
