# Changelog

## Unreleased

- Project scaffold (Vite, TypeScript, Vitest).
- Core types, the instrument and sound-variant table, key snapping and octave shifting.
- Voice to notes: pitch tracking, attack detection (repeated notes stay separate), 16th-note quantising with loop-edge handling, optional key snapping.
- Beatbox to drums: hits classified as kick, snare or hi-hat by brightness.
- MIDI export: one named track per layer, tempo and 4/4, every track exactly one loop long.
- Audio engine: looping transport on the audio clock, sampled instruments and drum kits, metronome with one-bar count-in, microphone capture with latency compensation.
- The app screen: setup (tempo, length, optional key), instrument buttons, count-in and recording display, sound chooser with octave shift, layer list (mute, delete, per-layer export), full-loop export.
