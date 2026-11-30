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
