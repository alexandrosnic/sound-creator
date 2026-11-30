# Changelog

## Unreleased

- Project scaffold (Vite, TypeScript, Vitest).
- Core types, the instrument and sound-variant table, key snapping and octave shifting.
- Voice to notes: pitch tracking, attack detection (repeated notes stay separate), 16th-note quantising with loop-edge handling, optional key snapping.
- Beatbox to drums: hits classified as kick, snare or hi-hat by brightness.
- MIDI export: one named track per layer, tempo and 4/4, every track exactly one loop long.
