import { DrumMachine, Soundfont } from 'smplr';
import { HAT, KICK, SNARE } from '../core/drums';
import { instrumentById } from '../core/instruments';
import { STEPS_PER_BAR, loopSteps, stepSeconds, type Layer, type Setup } from '../core/types';
import { MicCapture } from './recorder';

type Sound = { start(e: { note: string | number; time: number; duration?: number; velocity: number }): unknown; stop(): void };
export type Phase = 'count-in' | 'recording';
export type Take = { samples: Float32Array; sampleRate: number; loopStart: number };

const LOOK_AHEAD = 0.12; // seconds of audio scheduled ahead of the clock
const TICK_MS = 25;
const PRE_ROLL_STEPS = 2; // an 8th note kept either side of the loop
const soundKey = (instrumentId: string, variant: number) => `${instrumentId}:${variant}`;

/** Transport, sample playback, metronome and recording, all on one AudioContext clock. */
export class Engine {
  private ctx!: AudioContext;
  private mic = new MicCapture();
  private setup: Setup = { bpm: 100, bars: 4, key: null };
  private layers: Layer[] = [];
  private audition: Layer | null = null;
  private loading = new Map<string, Promise<void>>();
  private sounds = new Map<string, Sound>();
  private timer: number | null = null;
  private origin = 0; // AudioContext time of step 0 of the current run
  private nextStep = 0;
  private recording = false;
  private onBeat: ((beat: number, phase: Phase) => void) | null = null;

  metronomeAlways = false;
  /** Total round-trip delay to compensate for: hearing the beat late plus the mic arriving late. */
  latencyOffsetMs = 0;

  get playing(): boolean {
    return this.timer !== null;
  }

  /** Must be called from a click. Also asks for the microphone. */
  async init(): Promise<void> {
    if (!this.ctx) this.ctx = new AudioContext({ latencyHint: 'interactive' });
    await this.ctx.resume();
    if (!this.mic.isOpen) {
      await this.mic.open(this.ctx);
      const reported = this.ctx.baseLatency + (this.ctx.outputLatency || 0) + this.mic.inputLatency;
      this.latencyOffsetMs = Math.round(reported * 1000);
    }
  }

  setSetup(setup: Setup): void {
    this.setup = setup;
  }
  setLayers(layers: Layer[]): void {
    this.layers = layers;
  }
  setAudition(layer: Layer | null): void {
    this.audition = layer;
  }

  /** Fetches the samples for one sound. Rejects if they cannot be loaded. */
  loadVariant(instrumentId: string, variant: number): Promise<void> {
    const key = soundKey(instrumentId, variant);
    let pending = this.loading.get(key);
    if (!pending) {
      pending = this.createSound(instrumentId, variant).then(
        (sound) => void this.sounds.set(key, sound),
        (error) => {
          this.loading.delete(key);
          throw error;
        },
      );
      this.loading.set(key, pending);
    }
    return pending;
  }

  private async createSound(instrumentId: string, variant: number): Promise<Sound> {
    const instrument = instrumentById(instrumentId);
    const name = instrument.variants[variant].smplr;
    if (!instrument.drums) {
      const font = Soundfont(this.ctx, { instrument: name });
      await font.load;
      return font;
    }
    const kit = DrumMachine(this.ctx, { instrument: name });
    await kit.load;
    // Kits name their samples differently; find each kit's kick, snare and closed hat.
    const names = [...kit.getGroupNames(), ...kit.getSampleNames()];
    const find = (...patterns: RegExp[]) => patterns.map((p) => names.find((n) => p.test(n))).find(Boolean) ?? names[0];
    const byNote: Record<number, string> = {
      [KICK]: find(/kick/i, /bass/i, /bd/i),
      [SNARE]: find(/snare/i, /sd/i, /clap/i),
      [HAT]: find(/hi-?hat.*clos/i, /clos.*hat/i, /hh.*c/i, /hi-?hat/i, /hat/i, /hh/i),
    };
    return {
      start: (e) => kit.start({ ...e, note: byNote[e.note as number], duration: undefined }),
      stop: () => kit.stop(),
    };
  }

  play(): void {
    this.run(0);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.recording = false;
    for (const sound of this.sounds.values()) sound.stop();
  }

  /**
   * Restarts the loop behind a one-bar count-in and records exactly one pass.
   * The take has an 8th note of pre-roll and post-roll; `loopStart` says where step 0 falls in it.
   */
  record(onBeat: (beat: number, phase: Phase) => void): Promise<Take> {
    const step = stepSeconds(this.setup.bpm);
    this.onBeat = onBeat;
    this.recording = true;
    this.mic.start();
    this.run(STEPS_PER_BAR);
    const latency = this.latencyOffsetMs / 1000;
    const endTime = this.origin + (loopSteps(this.setup) + PRE_ROLL_STEPS) * step + latency;
    return new Promise((resolve) => {
      const poll = setInterval(() => {
        if (this.ctx.currentTime < endTime + 0.05) return;
        clearInterval(poll);
        this.recording = false;
        this.onBeat = null;
        const { samples, startTime } = this.mic.stop();
        const sampleRate = this.ctx.sampleRate;
        const loopStart = this.origin + latency - startTime;
        const cut = Math.max(0, Math.round((loopStart - PRE_ROLL_STEPS * step) * sampleRate));
        resolve({ samples: samples.subarray(cut), sampleRate, loopStart: loopStart - cut / sampleRate });
      }, TICK_MS);
    });
  }

  private run(countInSteps: number): void {
    this.stop();
    this.recording = countInSteps > 0;
    this.origin = this.ctx.currentTime + 0.1 + countInSteps * stepSeconds(this.setup.bpm);
    this.nextStep = -countInSteps;
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  private schedule(): void {
    const step = stepSeconds(this.setup.bpm);
    while (this.origin + this.nextStep * step < this.ctx.currentTime + LOOK_AHEAD) {
      this.scheduleStep(this.nextStep, this.origin + this.nextStep * step, step);
      this.nextStep++;
    }
  }

  private scheduleStep(step: number, time: number, stepLength: number): void {
    const length = loopSteps(this.setup);
    const inRecordedPass = this.recording && step < length;
    if (step % 4 === 0 && (inRecordedPass || this.metronomeAlways)) {
      const beat = (((step % STEPS_PER_BAR) + STEPS_PER_BAR) % STEPS_PER_BAR) / 4 + 1;
      this.click(time, beat === 1);
      const callback = this.onBeat;
      if (callback && inRecordedPass) {
        const phase: Phase = step < 0 ? 'count-in' : 'recording';
        setTimeout(() => callback(beat, phase), Math.max(0, (time - this.ctx.currentTime) * 1000));
      }
    }
    if (step < 0) return;
    const position = step % length;
    const sounding = this.audition ? [...this.layers, this.audition] : this.layers;
    for (const layer of sounding) {
      if (layer.muted) continue;
      const sound = this.sounds.get(soundKey(layer.instrumentId, layer.variant));
      if (!sound) continue;
      for (const note of layer.notes) {
        if (note.start === position) {
          sound.start({ note: note.pitch, time, duration: note.duration * stepLength, velocity: note.velocity });
        }
      }
    }
  }

  private click(time: number, accent: boolean): void {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = accent ? 1600 : 1000;
    gain.gain.setValueAtTime(0.3, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(time);
    osc.stop(time + 0.05);
  }
}
