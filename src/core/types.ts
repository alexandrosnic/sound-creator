/** A note on the 16th-note grid. `start` and `duration` are in steps. */
export type Note = { pitch: number; start: number; duration: number; velocity: number };
/** `root` is a pitch class, C = 0. */
export type Key = { root: number; mode: 'major' | 'minor' };
export type Setup = { bpm: number; bars: number; key: Key | null };
export type Layer = { id: number; instrumentId: string; variant: number; notes: Note[]; muted: boolean };

export const STEPS_PER_BAR = 16;
export const VELOCITY = 100;
export const stepSeconds = (bpm: number) => 60 / bpm / 4;
export const loopSteps = (s: Setup) => s.bars * STEPS_PER_BAR;

export function clampBpm(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n === 0) return 100;
  return Math.min(240, Math.max(40, n));
}
