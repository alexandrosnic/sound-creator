# sound-creator: design

Date: 2026-11-30. Status: approved 2026-11-30.

## Intent

A sketchpad for capturing musical ideas by voice. You pick an instrument, sing or hum a line, and the app turns it into MIDI notes. It plays the line back with a few different sounds of that instrument, you keep one, and it keeps looping while you record the next instrument on top. When the idea is down, you export MIDI and continue in a DAW.

The point is speed from "idea in my head" to "MIDI in my DAW". The MIDI that comes out matters more than how good the app itself sounds.

## Goals

- Pick an instrument, record a melody by voice against a metronome, get notes.
- Audition 3-4 sound variants of that instrument for the recorded line, on loop, and keep one.
- Layers keep looping while the next one is recorded.
- Export the whole loop as one multi-track MIDI file, and each layer on its own.
- Runs entirely in the browser. No server, no account, nothing to install to use it.

## Non-goals

- Not a DAW: no piano-roll editing, mixing, effects, arrangement or song sections.
- No audio export (WAV/MP3). MIDI only.
- No chords from voice. One voice gives one note at a time.
- No saving sessions between page reloads in the first version.
- No sharing, accounts or collaboration.

## Anti-goals

- Layers that drift out of time with each other. If the loop is not tight, the sketch is useless.
- MIDI that needs heavy cleanup in the DAW (dozens of tiny glitch notes, wrong octaves, off-grid timing).
- A flow with enough setup steps that the idea is gone before recording starts.

## Constraints

- Headphones are required while layering, otherwise the mic records the loop. The app says so; it does not try to cancel the loop out of the mic signal.
- Instrument samples load from a public CDN, so the first use of each sound needs internet.
- Desktop Chrome is the target. It should not break on a phone, but phone polish is not in scope.
- Mic access needs a secure origin: `localhost` in development, HTTPS if ever hosted.

## Approaches

1. **Browser app, sampled General MIDI instruments, light pitch tracking (chosen).** Sounds come from the standard General MIDI sample set, so an instrument has natural variants (finger / pick / acoustic / synth bass) and the exported MIDI carries the same program number, which a DAW opens on the matching patch. Costs: needs internet for samples; sample quality is modest.
2. **Browser app, synthesised sounds.** Nothing to download and works offline, but variants are synth presets that do not correspond to anything in a DAW, and they sound less like the named instrument.
3. **AI transcription model (in-browser or Python server).** More robust on messy audio, but heavy to load or needs a server, and it is built for polyphonic audio, which a single voice never is.

Alexandros left the how to the builder; approach 1 is the builder's pick because it serves the DAW handoff best.

## Decided by Alexandros

- Name: `sound-creator`, at `/home/alex/projects/sound-creator`.
- Purpose: sketchpad whose output goes into a DAW.
- Flow: choose instrument, record voice, choose among a few sounds, it loops, record the next instrument.
- Runs in the browser with no server.
- Tempo and loop length are set first; recording is against a metronome and notes snap to a grid.
- Drums are recorded by beatboxing; low / mid / bright sounds map to kick / snare / hi-hat.
- MIDI export per layer and for the whole loop.
- The DAW is Ableton Live. Live ignores program changes on MIDI import, so the track name ("Bass - Finger bass"; plain ASCII, because MIDI track names are not UTF-8 and "·" arrives garbled) is the real handoff: each layer must arrive as its own named track/clip, exactly one loop long, at the right tempo. The program change is still written (harmless, useful elsewhere) but is not part of acceptance.
- Optional key in setup: root + major/minor, default "None (chromatic)". When set, each melodic note snaps to the nearest scale tone (ties go down). Drums are unaffected. Like tempo, it locks after the first layer.

## Builder's calls

### Stack

- Vite + TypeScript, no UI framework (one screen, little state).
- Tone.js for the transport, metronome and loop scheduling.
- `smplr` for General MIDI soundfont instruments and a drum kit.
- `pitchy` for pitch detection.
- `@tonejs/midi` for writing MIDI files.
- Vitest for the pure logic (notes from pitch frames, quantising, drum classification, MIDI building).

### Flow

```
Setup:    Tempo [ 100 ] BPM    Length [ 4 ] bars    (locked after first layer)

Layers:   1  Bass   · Finger bass      [mute] [delete] [.mid]
          2  Drums  · Standard kit     [mute] [delete] [.mid]

Add:      [Bass] [Keys] [Lead] [Pad] [Strings] [Guitar] [Drums]

Record:   count-in 1 bar → records exactly one loop → stops by itself

Choose:   ( ) Finger bass  (•) Pick bass  ( ) Acoustic bass  ( ) Synth bass
          octave [-] [+]     [Keep]  [Redo]

          [Play / Stop]                         [Export loop .mid]
```

1. Set tempo (default 100 BPM) and length (1, 2, 4 or 8 bars; default 4). 4/4 only. Both lock once the first layer is kept; deleting all layers unlocks them.
2. Choose an instrument. The app asks for mic access the first time.
3. Choosing an instrument (or Redo) restarts the transport straight away: one bar of metronome-only count-in, then the loop starts from bar 1 with the existing layers and recording runs for exactly one loop and stops. No waiting for the current pass to finish and no separate Record button. The metronome sounds during count-in and recording only; a toggle keeps it on during playback.
4. The recording becomes notes. The new line loops with the first variant while the other layers keep playing. Clicking a variant swaps the sound immediately. Octave buttons shift the line, since people hum bass lines an octave or two up.
5. Keep adds the layer. Redo discards it and records again.
6. Layers can be muted, deleted, or downloaded individually. Export downloads everything.

### Instruments and variants (General MIDI program numbers, 0-based)

| Instrument | Variants | Default octave shift |
|---|---|---|
| Bass | Finger 33, Pick 34, Acoustic 32, Synth 38 | -1 |
| Keys | Grand piano 0, Electric piano 4, Organ 16, Clavinet 7 | 0 |
| Lead | Square 80, Saw 81, Flute 73, Trumpet 56 | 0 |
| Pad | Warm 89, New age 88, Choir 52, Halo 94 | 0 |
| Strings | Ensemble 48, Violin 40, Cello 42, Pizzicato 45 | 0 |
| Guitar | Nylon 24, Steel 25, Clean electric 27, Overdriven 29 | 0 |
| Drums | 3 kits from the sampler's drum machines | n/a |

### Voice to notes (melodic)

- Record the mic to a buffer, then analyse after recording stops (not live).
- Pitch frames roughly every 10 ms; drop frames with low clarity or low level.
- Smooth the pitch over about 150 ms and hold the current note until the pitch moves more than 0.7 semitone away (so vibrato, or a note sung between two semitones, stays one note). A short slide of up to two semitones into a note becomes part of that note. Then (as first written): convert to MIDI note numbers, median-filter to remove blips, group consecutive frames of the same note into one note, merge across gaps under about 50 ms, drop notes under about 80 ms.
- Repeated notes on one pitch ("da-da-da-da") must come out as separate notes: a note is also split wherever the energy-onset detector (the same one the drum path uses) fires inside it. Without this, bass lines collapse into one long note.
- Quantise note starts to 16th notes; note ends to the nearest 16th, minimum one 16th. Notes are trimmed so they do not overlap.
- Loop edges: the capture window starts an 8th note before the loop start (inside the count-in) and runs an 8th past the loop end. A note sung slightly early snaps to beat 1. Only a note whose start rounds to the loop end itself wraps to the loop start; a pickup note in the last 16th slot stays where it is. A note held past the loop end is cut at the loop end.
- Fixed velocity (100). Voice loudness is a poor guide to intended dynamics.

### Voice to drums

- Detect onsets from jumps in signal energy.
- Classify each hit by its spectral centroid over about 50 ms: low = kick (36), mid = snare (38), bright = closed hi-hat (42). Thresholds are fixed constants to start with, tuned by ear.
- Quantise to 16ths. Variants are different kits; MIDI goes on channel 10.

### Timing

- Recording start is tied to the transport's audio clock, and the buffer is shifted by the browser's reported input + output latency before analysis.
- A single latency-offset slider in settings (default from the browser's report) covers hardware the browser misreports.

### MIDI export

- Type 1 file, tempo and 4/4 set in the header, one track per layer, named after the instrument and variant, with a program change to the chosen GM number. Drums on channel 10.
- Length is exactly one loop even when the last note ends early, so an imported clip loops cleanly; the builder checks the written file's track length and pads to the loop end if the library does not. Per-layer export is the same file with one track.
- Muted layers are still exported in the full-loop file.

## Left to the builder

- Visual design, within the layout above.
- Exact thresholds for clarity, level, onset and drum classes.
- File and module layout.
- Which three drum kits.

## How we will know it works

- Unit tests: a synthetic sine melody at known pitches and timings produces exactly the expected notes; quantising and loop wrap behave at the edges; synthetic low / mid / bright bursts classify as kick / snare / hat; an exported file parses back to the same tracks, programs, tempo and notes.
- By hand, in the browser with headphones: record a bass line, switch variants while it loops, keep one, record a second layer over it, export, and drag the file into Ableton Live and get two named tracks, in time, each clip exactly one loop long.
