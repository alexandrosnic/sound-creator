import { drumsFromAudio } from '../core/drums';
import { melodyFromAudio } from '../core/notes';
import type { Setup } from '../core/types';

export type AnalyseRequest = { samples: Float32Array; sampleRate: number; setup: Setup; loopStart: number; drums: boolean };

// Runs off the main thread so a long take cannot stall the loop that is playing.
self.onmessage = (e: MessageEvent<AnalyseRequest>) => {
  const { samples, sampleRate, setup, loopStart, drums } = e.data;
  self.postMessage((drums ? drumsFromAudio : melodyFromAudio)(samples, sampleRate, setup, loopStart));
};
