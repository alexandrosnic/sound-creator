# sound-creator

A sketchpad for capturing musical ideas by voice. Pick an instrument, sing a line against the metronome, choose one of a few sounds for it, and it keeps looping while you record the next instrument. Export the loop as MIDI and carry on in a DAW.

## Run

```
npm install
npm run dev
```

Open the printed `localhost` address in Chrome and allow microphone access.

**Use headphones while recording**, otherwise the microphone picks up the loop.

## Test

```
npm test
```

Design and plan are in `docs/superpowers/`.

## How to use it

1. Set tempo, loop length and (optionally) a key. These lock once the first layer exists.
2. Click an instrument. After a one-bar count-in, sing one pass of the loop.
3. The line loops back; click the sounds to compare, shift the octave if needed, then Keep (or Redo).
4. Repeat for the next instrument. For drums, beatbox: low "boom" = kick, "pf"/"k" = snare, "ts" = hi-hat.
5. Export the loop as one MIDI file (one named track per layer), or a single layer with its `.mid` button.

If your notes consistently land late or early, adjust the Latency slider at the bottom.
Instrument samples download from a public CDN the first time each sound is used, so that needs internet.
