/** Test helper: sine bursts with 5 ms fades and silence between them. Times in seconds. */
export function tone(
  sampleRate: number,
  segments: { hz: number; start: number; dur: number }[],
  totalSeconds: number,
): Float32Array {
  const out = new Float32Array(Math.round(totalSeconds * sampleRate));
  const fade = 0.005 * sampleRate;
  for (const s of segments) {
    const first = Math.round(s.start * sampleRate);
    const count = Math.round(s.dur * sampleRate);
    for (let i = 0; i < count && first + i < out.length; i++) {
      const env = Math.min(1, i / fade, (count - i) / fade);
      out[first + i] += 0.5 * env * Math.sin((2 * Math.PI * s.hz * i) / sampleRate);
    }
  }
  return out;
}

/** Test helper: one sung note with vibrato. `midi` may be fractional (a note sung between two semitones). */
export function vibrato(
  sampleRate: number,
  note: { midi: number; cents: number; rateHz: number; start: number; dur: number },
  totalSeconds: number,
): Float32Array {
  const out = new Float32Array(Math.round(totalSeconds * sampleRate));
  const first = Math.round(note.start * sampleRate);
  const count = Math.round(note.dur * sampleRate);
  const fade = 0.005 * sampleRate;
  let phase = 0;
  for (let i = 0; i < count && first + i < out.length; i++) {
    const midi = note.midi + (note.cents / 100) * Math.sin((2 * Math.PI * note.rateHz * i) / sampleRate);
    phase += (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12)) / sampleRate;
    out[first + i] = 0.5 * Math.min(1, i / fade, (count - i) / fade) * Math.sin(phase);
  }
  return out;
}
