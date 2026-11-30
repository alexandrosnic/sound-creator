const FRAME_SECONDS = 0.01;
const MIN_LEVEL = 0.02;
const JUMP = 2; // an attack is a frame at least this many times louder than the quietest recent frame
const LOOKBACK = 4;
const MIN_GAP_SECONDS = 0.06;

/** Times (seconds) where a new sound starts: a sharp rise in level after a quieter moment. */
export function detectOnsets(samples: Float32Array, sampleRate: number): number[] {
  const hop = Math.round(sampleRate * FRAME_SECONDS);
  const levels: number[] = [];
  for (let i = 0; i + hop <= samples.length; i += hop) {
    let sum = 0;
    for (let j = i; j < i + hop; j++) sum += samples[j] * samples[j];
    levels.push(Math.sqrt(sum / hop));
  }
  const onsets: number[] = [];
  for (let f = 0; f < levels.length; f++) {
    let quietest = f === 0 ? 0 : Infinity;
    for (let k = Math.max(0, f - LOOKBACK); k < f; k++) quietest = Math.min(quietest, levels[k]);
    const time = f * FRAME_SECONDS;
    const last = onsets[onsets.length - 1];
    if (levels[f] > MIN_LEVEL && levels[f] > JUMP * quietest && (last === undefined || time - last >= MIN_GAP_SECONDS)) {
      onsets.push(time);
    }
  }
  return onsets;
}
