# Changelog

## Unreleased

- Project scaffold (Vite, TypeScript, Vitest).
- Core types, the instrument and sound-variant table, key snapping and octave shifting.
- Voice to notes: pitch tracking, attack detection (repeated notes stay separate), 16th-note quantising with loop-edge handling, optional key snapping.
- Beatbox to drums: hits classified as kick, snare or hi-hat by brightness.
- MIDI export: one named track per layer, tempo and 4/4, every track exactly one loop long.
- Audio engine: looping transport on the audio clock, sampled instruments and drum kits, metronome with one-bar count-in, microphone capture with latency compensation.
- The app screen: setup (tempo, length, optional key), instrument buttons, count-in and recording display, sound chooser with octave shift, layer list (mute, delete, per-layer export), full-loop export.
- After review: held notes with vibrato (or sung between two semitones) stay one note; a short scoop into a note is folded into it; when two notes land on one step the longer wins.
- After review: setup fields no longer swallow the next click or lose focus; the screen is busy from the first click on an instrument; cancelling the only take stops playback; the microphone is opened once.
- Added the MIT licence.
- Pitch detection is now the project's own code (McLeod method on a hand-written FFT, `src/core/pitch.ts`, `src/core/fft.ts`); the `pitchy` dependency is removed. `src/core` has no third-party imports.
- Take analysis runs in a web worker, so a long take cannot stall the playing loop.
- Added `npm run e2e`: the full record, keep and export flow in headless Chrome with a fake microphone.
