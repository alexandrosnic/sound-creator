# sound-creator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser sketchpad that turns sung lines into looping MIDI layers, one instrument at a time, and exports them for Ableton Live.

**Architecture:** Pure, tested logic in `src/core` (audio samples in, notes and MIDI bytes out) with no browser APIs. `src/audio` wraps the Web Audio pieces (transport, samplers, mic capture). `src/ui` is one screen of plain DOM driven by a small state object.

**Tech Stack:** Vite, TypeScript, Vitest, Tone.js, smplr, pitchy, @tonejs/midi.

**Spec:** `docs/superpowers/specs/2026-11-30-sound-creator-design.md`

## Global Constraints

- Runs entirely in the browser; no server code.
- 4/4 only. Grid is 16th notes: 16 steps per bar. All note times in `src/core` are integer steps.
- Tempo 40-240 BPM, default 100. Length 1, 2, 4 or 8 bars, default 4.
- Fixed velocity 100. Drums: kick 36, snare 38, closed hat 42, MIDI channel 10 (index 9).
- One native `AudioContext` shared by Tone.js and smplr: create it with `new AudioContext()` and pass it to `Tone.setContext` before anything else touches Tone.
- Mic constraints: `echoCancellation: false, noiseSuppression: false, autoGainControl: false`.
- Library call shapes are checked against the installed package's README/types at the time of use, not written from memory.
- `CHANGELOG.md` at the project root is updated in every commit that changes behaviour.

## Review Focus

1. Mic permission denied or no mic: the UI shows a plain message and returns to the idle state; nothing throws.
2. A take with no detectable notes (silence, breath): the choose step says "No notes heard" and offers Redo only; Keep is disabled. Test in Task 2 (`notesFromFrames` on all-null frames returns `[]`) and Task 6.
3. Samples fail to load (offline): the variant shows "couldn't load sound"; other layers keep playing.
4. Octave shift pushes notes outside 0-127: pitches are clamped, never dropped or wrapped. Test in Task 1 (`shiftOctave`).
5. Tempo typed out of range or non-numeric: clamped to 40-240, falls back to 100. Test in Task 1 (`clampBpm`).

---

### Task 1: Scaffold, types, instrument table, key snapping

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `README.md`, `CHANGELOG.md`
- Create: `src/core/types.ts`, `src/core/instruments.ts`, `src/core/scale.ts`
- Test: `src/core/scale.test.ts`, `src/core/instruments.test.ts`

**Interfaces (produces):**

```ts
// types.ts
export type Note = { pitch: number; start: number; duration: number; velocity: number }; // start/duration in 16th steps
export type Key = { root: number; mode: 'major' | 'minor' };        // root 0-11, C = 0
export type Setup = { bpm: number; bars: number; key: Key | null };
export type Layer = { id: number; instrumentId: string; variant: number; notes: Note[]; muted: boolean };
export const STEPS_PER_BAR = 16;
export const stepSeconds = (bpm: number) => 60 / bpm / 4;
export const loopSteps = (s: Setup) => s.bars * STEPS_PER_BAR;
export function clampBpm(v: unknown): number;                         // 40-240, NaN -> 100

// instruments.ts
export type Variant = { name: string; program: number; smplr: string }; // smplr = soundfont or drum-machine name
export type Instrument = { id: string; name: string; drums: boolean; octaveShift: number; variants: Variant[] };
export const INSTRUMENTS: Instrument[];                               // the table in the spec, in that order

// scale.ts
export function snapToKey(pitch: number, key: Key | null): number;   // nearest scale tone, ties go down
export function shiftOctave(notes: Note[], octaves: number): Note[]; // clamps pitch to 0-127
```

- [ ] **Step 1:** `git init`, `npm create vite@latest . -- --template vanilla-ts`, install `tone smplr pitchy @tonejs/midi` and dev `vitest`. Add `"test": "vitest run"`. Delete the template's demo files.
- [ ] **Step 2: Failing tests.** `scale.test.ts`: `snapToKey(61, {root:0,mode:'major'}) === 60` (tie goes down); `snapToKey(63, {root:0,mode:'major'}) === 62`; `snapToKey(63, {root:9,mode:'minor'}) === 62`; `snapToKey(61, null) === 61`; `shiftOctave([{pitch:120,...}], 1)[0].pitch === 127`; `shiftOctave([{pitch:5,...}], -1)[0].pitch === 0`; `clampBpm('abc') === 100`, `clampBpm(10) === 40`, `clampBpm(999) === 240`. `instruments.test.ts`: 7 instruments; ids `bass keys lead pad strings guitar drums`; bass programs `[33,34,32,38]`, bass `octaveShift === -1`; every non-drum instrument has 4 variants, drums has 3.
- [ ] **Step 3:** Run `npm test`, expect failures for missing modules.
- [ ] **Step 4:** Implement the three modules. The `smplr` field for each melodic variant is the soundfont instrument name matching the GM program (e.g. 33 → `electric_bass_finger`); take names from smplr's exported instrument list.
- [ ] **Step 5:** `npm test` passes. README: what it is, `npm install`, `npm run dev`, headphones note. Commit.

### Task 2: Voice to notes (melodic)

**Files:**
- Create: `src/core/onsets.ts`, `src/core/pitch.ts`, `src/core/notes.ts`, `src/core/testSignals.ts`
- Test: `src/core/onsets.test.ts`, `src/core/notes.test.ts`

**Interfaces:**
- Consumes: `Note`, `Setup`, `stepSeconds`, `loopSteps`, `snapToKey`.
- Produces:

```ts
// onsets.ts
export function detectOnsets(samples: Float32Array, sampleRate: number): number[]; // seconds

// pitch.ts
export type PitchFrame = { time: number; midi: number | null };    // midi is fractional; null = unvoiced
export function pitchFrames(samples: Float32Array, sampleRate: number): PitchFrame[]; // hop 10 ms, window 2048

// notes.ts
// `loopStart` = seconds into the buffer where step 0 falls (the pre-roll).
export function notesFromFrames(frames: PitchFrame[], onsets: number[], setup: Setup, loopStart: number): Note[];
export function melodyFromAudio(samples: Float32Array, sampleRate: number, setup: Setup, loopStart: number): Note[];

// testSignals.ts (test helper, also used by Task 3)
export function tone(sampleRate: number, segments: { hz: number; start: number; dur: number }[], totalSeconds: number): Float32Array; // 5 ms fades, silence between
```

`pitchFrames`: pitchy's detector; a frame is unvoiced when clarity < 0.9 or RMS < 0.01.
`detectOnsets`: RMS per 10 ms frame; an onset is a frame whose RMS is over 0.02 and more than 2× the mean of the previous 5 frames; minimum 60 ms between onsets.
`notesFromFrames`, in order: round to semitone; median filter width 5; group equal consecutive pitches; merge same-pitch groups separated by < 50 ms **unless an onset falls in the gap or within 30 ms after it**; split a group at any onset more than 60 ms after its start; drop groups < 80 ms; convert to steps relative to `loopStart` (start rounded, end rounded, min duration 1); start equal to `loopSteps` wraps to 0; negative start clamps to 0; anything starting beyond `loopSteps` is dropped; end clipped to `loopSteps`; trim overlaps so each note ends by the next start; `snapToKey`; velocity 100.

- [ ] **Step 1: Failing tests** at 100 BPM (step = 0.15 s), 1 bar, sampleRate 44100, `loopStart` 0.3:
  - `melody`: A3 (220 Hz) at step 0 for 4 steps, C4 (261.63) at step 4 for 4, E4 (329.63) at step 8 for 8 → exactly `[{57,0,4},{60,4,4},{64,8,8}]`.
  - `repeated`: four 220 Hz bursts of 0.2 s at steps 0, 2, 4, 6 → four notes of pitch 57 at starts `[0,2,4,6]`.
  - `early downbeat`: a note starting 40 ms before `loopStart` → start 0.
  - `wrap`: a note starting 30 ms before the loop end → start 0; a note starting at step 15 exactly → stays at 15.
  - `held past end`: a note from step 12 running 0.5 s past the loop end → `start 12, duration 4`.
  - `key`: C#4 (277.18) with key C major → pitch 60.
  - `silence`: all-zero buffer → `[]`; frames all `midi: null` → `[]`.
  - `onsets`: three bursts at 0.3, 0.9, 1.5 s → three onsets within 20 ms of those times.
- [ ] **Step 2:** Run, expect failures.
- [ ] **Step 3:** Implement. If the synthetic tests show a threshold above is wrong, change the constant, not the test's expected notes.
- [ ] **Step 4:** `npm test` passes. Commit.

### Task 3: Voice to drums

**Files:**
- Create: `src/core/drums.ts`
- Test: `src/core/drums.test.ts`

**Interfaces:**
- Consumes: `detectOnsets`, `Note`, `Setup`, `tone` helper.
- Produces:

```ts
export const KICK = 36, SNARE = 38, HAT = 42;
export function classifyHit(centroidHz: number): number;        // < 400 kick, < 2500 snare, else hat
export function spectralCentroid(samples: Float32Array, sampleRate: number): number; // 50 ms window, own small FFT (no dependency)
export function drumsFromAudio(samples: Float32Array, sampleRate: number, setup: Setup, loopStart: number): Note[];
```

Hits quantise like melodic starts (round to step, wrap at loop end, clamp early to 0), duration 1, velocity 100. Two hits of the same drum on one step collapse to one.

- [ ] **Step 1: Failing tests:** 80 Hz burst → 36; 1 kHz burst → 38; 6 kHz burst → 42; a bar with bursts 80 Hz at steps 0 and 8, 1 kHz at 4 and 12, 6 kHz at 2, 6, 10, 14 → eight notes with those pitches and starts; silence → `[]`.
- [ ] **Step 2:** Run, expect failures. **Step 3:** Implement. **Step 4:** Pass. Commit.

### Task 4: MIDI export

**Files:**
- Create: `src/core/midi.ts`
- Test: `src/core/midi.test.ts`

**Interfaces:**
- Consumes: `Setup`, `Layer`, `INSTRUMENTS`.
- Produces:

```ts
export function trackName(layer: Layer): string;                          // "Bass · Finger bass"
export function buildMidi(setup: Setup, layers: Layer[]): Uint8Array;     // type 1, PPQ 480, 120 ticks per step
export function fileName(setup: Setup, layer?: Layer): string;            // "sound-creator-100bpm.mid" / "sound-creator-bass-100bpm.mid"
```

Melodic layers take channels 0-8 then 10-15 in order (skipping 9); drums use 9. Each track: name, program change, notes. Every track's length is exactly `loopSteps * 120` ticks; if `@tonejs/midi` ends tracks at the last note, post-process the bytes to move each End-of-Track meta event to the loop end (parse with the library to verify).

- [ ] **Step 1: Failing tests** (parse result back with `@tonejs/midi`): tempo 100, time signature 4/4; two layers → two tracks named `Bass · Finger bass` and `Drums · <kit name>`; bass program 33 on channel 0, drums channel 9; note ticks = step × 120; **a layer whose only note is at step 0 in a 4-bar loop still yields a track of 7680 ticks** (read the raw End-of-Track delta, not the library's `duration`); muted layers are included; single-layer export has one track.
- [ ] **Step 2:** Run, fail. **Step 3:** Implement. **Step 4:** Pass. Commit.

### Task 5: Audio engine and mic capture

**Files:**
- Create: `src/audio/engine.ts`, `src/audio/recorder.ts`, `public/capture-worklet.js`

**Interfaces:**
- Consumes: `Setup`, `Layer`, `Note`, `INSTRUMENTS`, `stepSeconds`, `loopSteps`.
- Produces:

```ts
// engine.ts
export class Engine {
  init(): Promise<void>;                               // create AudioContext, Tone.setContext, resume
  setSetup(setup: Setup): void;
  setLayers(layers: Layer[]): void;                    // reschedules; safe while playing
  setAudition(layer: Layer | null): void;              // the not-yet-kept layer
  loadVariant(instrumentId: string, variant: number): Promise<void>; // rejects if samples fail
  play(): void; stop(): void; readonly playing: boolean;
  metronomeAlways: boolean;
  latencyOffsetMs: number;                             // default from context baseLatency + outputLatency
  // Restart transport: 1 bar metronome-only count-in, then loop from bar 1 with layers.
  // Resolves with mono samples and `loopStart` seconds (pre-roll of one 8th, latency already applied).
  record(onBeat: (beat: number, phase: 'count-in' | 'recording') => void): Promise<{ samples: Float32Array; sampleRate: number; loopStart: number }>;
}
// recorder.ts
export class MicCapture { open(ctx: AudioContext): Promise<void>; start(): void; stop(): { samples: Float32Array; startTime: number }; }
```

Capture is an AudioWorklet that posts each 128-sample block; `startTime` is `ctx.currentTime` of the first block. The engine keeps capturing from the last 8th of the count-in to one 8th past the loop end, and computes `loopStart = (loopStartCtxTime + latencyOffset) - startTime`. Playback: one repeating Tone transport event per step looks up the notes starting on that step and calls the sampler with the callback's time; muted layers are skipped. Samplers are cached per `instrumentId:variant`. Metronome is a short oscillator click, accented on beat 1.

- [ ] **Step 1:** Implement both files against the installed Tone.js and smplr types.
- [ ] **Step 2:** `npx tsc --noEmit` clean; `npm test` still passes.
- [ ] **Step 3:** Add a temporary dev page button that loads bass variant 0, plays a hard-coded 1-bar layer on loop, and logs `record()` output length; verify in the browser that it loops in time and the recorded length ≈ loop + two 8ths. Remove the button. Commit.

### Task 6: UI and end-to-end check

**Files:**
- Create: `src/ui/app.ts`, `src/ui/download.ts`, `src/style.css`; Modify: `index.html`, `src/main.ts`

**Interfaces:** consumes everything above. State: `{ setup, layers, phase: 'idle' | 'count-in' | 'recording' | 'choosing', pending: { instrumentId, rawNotes, octave, variant } | null, error: string | null }`.

Behaviour, per the spec's layout sketch:
- Setup row: tempo, bars, key (`None` + 12 roots × major/minor), locked while `layers.length > 0`.
- Instrument buttons start `engine.record` immediately (first click also runs `engine.init()` and opens the mic). Disabled outside `idle`.
- Count-in and recording show the beat number large.
- After recording: `melodyFromAudio` or `drumsFromAudio`, apply the instrument's default octave shift, `setAudition` with variant 0, phase `choosing`. Variant radios call `loadVariant` then `setAudition`. Octave −/+ (melodic only). Keep appends the layer; Redo records again; Cancel discards.
- Layer rows: name, mute, delete, `.mid`. Footer: Play/Stop, metronome toggle, latency slider (0-300 ms), Export loop.
- A persistent line: "Use headphones while recording."
- Review Focus items 1-3 handled here as written above.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npx tsc --noEmit`, `npm test`, `npm run build` all clean.
- [ ] **Step 3:** Browser check with a fake mic (Chrome `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>` fed a generated melody WAV): record bass, see the expected notes, switch variants, keep, record a second layer, export; parse the downloaded file and confirm two named tracks of one loop each.
- [ ] **Step 4:** Update README and CHANGELOG. Commit.

The remaining acceptance step needs a person: sing into it with headphones, and drag the export into Ableton Live.
