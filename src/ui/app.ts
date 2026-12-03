import { Engine, type Phase } from '../audio/engine';
import type { AnalyseRequest } from '../audio/analyse.worker';
import { INSTRUMENTS, instrumentById } from '../core/instruments';
import { buildMidi, fileName, trackName } from '../core/midi';
import { shiftOctave } from '../core/scale';
import { clampBpm, type Key, type Layer, type Note, type Setup } from '../core/types';
import { download } from './download';

type Pending = { instrumentId: string; rawNotes: Note[]; octave: number; variant: number; soundError: boolean };
type State = {
  setup: Setup;
  layers: Layer[];
  phase: 'idle' | Phase | 'choosing';
  beat: number;
  pending: Pending | null;
  error: string | null;
};

const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BARS = [1, 2, 4, 8];

function analyse(request: AnalyseRequest): Promise<Note[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../audio/analyse.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Note[]>) => {
      resolve(e.data);
      worker.terminate();
    };
    worker.onerror = reject;
    worker.postMessage(request);
  });
}

export function mount(root: HTMLElement): void {
  const engine = new Engine();
  const state: State = {
    setup: { bpm: 100, bars: 4, key: null },
    layers: [],
    phase: 'idle',
    beat: 0,
    pending: null,
    error: null,
  };
  let nextId = 1;
  // Exposed so the browser check can read what was heard.
  (window as unknown as { soundCreator: unknown }).soundCreator = { state, engine };

  const pendingLayer = (p: Pending): Layer => ({
    id: 0,
    instrumentId: p.instrumentId,
    variant: p.variant,
    muted: false,
    notes: shiftOctave(p.rawNotes, p.octave),
  });

  function sync(): void {
    engine.setSetup(state.setup);
    engine.setLayers(state.layers);
    engine.setAudition(state.pending && state.pending.rawNotes.length ? pendingLayer(state.pending) : null);
    render();
  }

  async function chooseVariant(variant: number): Promise<void> {
    const p = state.pending!;
    p.variant = variant;
    p.soundError = false;
    sync();
    try {
      await engine.loadVariant(p.instrumentId, variant);
    } catch {
      if (state.pending === p && p.variant === variant) p.soundError = true;
    }
    render();
  }

  async function record(instrumentId: string): Promise<void> {
    // Busy from the first click, so a second click during the permission prompt cannot start a second take.
    state.error = null;
    state.pending = null;
    state.phase = 'count-in';
    state.beat = 0;
    sync();
    try {
      await engine.init();
    } catch {
      state.error = 'Could not use the microphone. Allow microphone access for this page and try again.';
      state.phase = 'idle';
      return sync();
    }
    const instrument = instrumentById(instrumentId);
    void engine.loadVariant(instrumentId, 0).catch(() => {});
    const take = await engine.record((beat, phase) => {
      state.beat = beat;
      state.phase = phase;
      render();
    });
    const rawNotes = await analyse({ ...take, setup: state.setup, drums: instrument.drums });
    state.pending = { instrumentId, rawNotes, octave: instrument.octaveShift, variant: 0, soundError: false };
    state.phase = 'choosing';
    await chooseVariant(0);
  }

  const actions: Record<string, (arg: string) => void> = {
    record: (id) => void record(id),
    variant: (i) => void chooseVariant(Number(i)),
    octave: (d) => {
      state.pending!.octave += Number(d);
      sync();
    },
    keep: () => {
      state.layers = [...state.layers, { ...pendingLayer(state.pending!), id: nextId++ }];
      state.pending = null;
      state.phase = 'idle';
      sync();
    },
    redo: () => void record(state.pending!.instrumentId),
    cancel: () => {
      state.pending = null;
      state.phase = 'idle';
      if (state.layers.length === 0) engine.stop();
      sync();
    },
    mute: (id) => {
      state.layers = state.layers.map((l) => (l.id === Number(id) ? { ...l, muted: !l.muted } : l));
      sync();
    },
    delete: (id) => {
      state.layers = state.layers.filter((l) => l.id !== Number(id));
      if (state.layers.length === 0 && !state.pending) engine.stop();
      sync();
    },
    exportLayer: (id) => {
      const layer = state.layers.find((l) => l.id === Number(id))!;
      download(buildMidi(state.setup, [layer]), fileName(state.setup, layer));
    },
    exportAll: () => download(buildMidi(state.setup, state.layers), fileName(state.setup)),
    toggle: () => {
      if (engine.playing) engine.stop();
      else void engine.init().then(() => engine.play(), () => {}).then(render);
      render();
    },
  };

  root.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (button && !button.hasAttribute('disabled')) actions[button.dataset.action!](button.dataset.arg ?? '');
  });

  // Setup and footer controls update in place. Re-rendering here would replace the
  // button under the pointer mid-click and drop focus from the field being edited.
  root.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement | HTMLSelectElement;
    if (input.name === 'bpm') {
      state.setup = { ...state.setup, bpm: clampBpm(input.value) };
      input.value = String(state.setup.bpm);
    }
    if (input.name === 'bars') state.setup = { ...state.setup, bars: Number(input.value) };
    if (input.name === 'key') {
      const [rootNote, mode] = input.value.split(':');
      const key: Key | null = input.value ? { root: Number(rootNote), mode: mode as Key['mode'] } : null;
      state.setup = { ...state.setup, key };
    }
    if (input.name === 'metronome') engine.metronomeAlways = (input as HTMLInputElement).checked;
    if (input.name === 'latency') {
      engine.latencyOffsetMs = Number(input.value);
      root.querySelector('#latency-ms')!.textContent = input.value;
    }
    engine.setSetup(state.setup);
  });

  function render(): void {
    const { setup, layers, phase, pending } = state;
    const locked = layers.length > 0 || phase !== 'idle';
    const busy = phase !== 'idle';
    const lock = locked ? 'disabled' : '';
    const keyValue = setup.key ? `${setup.key.root}:${setup.key.mode}` : '';
    const keyOptions = ['major', 'minor']
      .flatMap((mode) => ROOTS.map((name, i) => [`${i}:${mode}`, `${name} ${mode}`]))
      .map(([value, label]) => `<option value="${value}" ${value === keyValue ? 'selected' : ''}>${label}</option>`)
      .join('');

    const setupRow = `
      <section class="setup">
        <label>Tempo <input name="bpm" type="number" min="40" max="240" value="${setup.bpm}" ${lock}> BPM</label>
        <label>Length <select name="bars" ${lock}>${BARS.map((b) => `<option ${b === setup.bars ? 'selected' : ''}>${b}</option>`).join('')}</select> bars</label>
        <label>Key <select name="key" ${lock}><option value="">None</option>${keyOptions}</select></label>
        ${layers.length > 0 ? '<span class="hint">Locked while there are layers.</span>' : ''}
      </section>`;

    const layerRows = layers
      .map(
        (l) => `
        <li class="${l.muted ? 'muted' : ''}">
          <span class="name">${trackName(l)}</span>
          <span class="count">${l.notes.length} notes</span>
          <button data-action="mute" data-arg="${l.id}">${l.muted ? 'Unmute' : 'Mute'}</button>
          <button data-action="exportLayer" data-arg="${l.id}">.mid</button>
          <button data-action="delete" data-arg="${l.id}" ${busy ? 'disabled' : ''}>Delete</button>
        </li>`,
      )
      .join('');

    let stage = '';
    if (phase === 'idle') {
      stage = `
        <h2>${layers.length ? 'Add another instrument' : 'Choose an instrument, then sing its part'}</h2>
        <div class="instruments">${INSTRUMENTS.map((i) => `<button data-action="record" data-arg="${i.id}">${i.name}</button>`).join('')}</div>
        <p class="hint">Recording starts after a one-bar count-in. For drums, beatbox: a low "boom" is the kick, "pf" or "k" the snare, "ts" the hi-hat.</p>`;
    } else if (phase === 'count-in' || phase === 'recording') {
      stage = `
        <div class="beat ${phase}">${state.beat || ''}</div>
        <h2>${phase === 'count-in' ? 'Get ready…' : 'Recording, sing now'}</h2>`;
    } else if (pending) {
      const instrument = instrumentById(pending.instrumentId);
      const heard = pending.rawNotes.length;
      const variants = instrument.variants
        .map((v, i) => `<button class="variant ${i === pending.variant ? 'on' : ''}" data-action="variant" data-arg="${i}" ${heard ? '' : 'disabled'}>${v.name}</button>`)
        .join('');
      const octave = instrument.drums
        ? ''
        : `<span class="octave">Octave <button data-action="octave" data-arg="-1" ${heard ? '' : 'disabled'}>−</button> ${pending.octave > 0 ? '+' : ''}${pending.octave} <button data-action="octave" data-arg="1" ${heard ? '' : 'disabled'}>+</button></span>`;
      stage = `
        <h2>${heard ? `${instrument.name}: pick a sound` : 'No notes heard'}</h2>
        ${heard ? `<p class="hint">${heard} notes. It is looping now; click a sound to compare.</p>` : '<p class="hint">Check the microphone and sing a little louder, then try again.</p>'}
        <div class="variants">${variants}</div>
        ${pending.soundError ? '<p class="error">Couldn\'t load this sound. Check the internet connection or pick another.</p>' : ''}
        <div class="choose-actions">
          ${octave}
          <button class="primary" data-action="keep" ${heard ? '' : 'disabled'}>Keep</button>
          <button data-action="redo">Redo</button>
          <button data-action="cancel">Cancel</button>
        </div>`;
    }

    root.innerHTML = `
      <header><h1>sound-creator</h1><p class="headphones">Use headphones while recording.</p></header>
      ${setupRow}
      ${state.error ? `<p class="error">${state.error}</p>` : ''}
      <section class="layers">${layers.length ? `<ul>${layerRows}</ul>` : '<p class="hint">No layers yet.</p>'}</section>
      <section class="stage">${stage}</section>
      <footer>
        <button data-action="toggle" ${phase === 'count-in' || phase === 'recording' || (!layers.length && !pending) ? 'disabled' : ''}>${engine.playing ? 'Stop' : 'Play'}</button>
        <label><input type="checkbox" name="metronome" ${engine.metronomeAlways ? 'checked' : ''}> Metronome during playback</label>
        <label title="Raise this if your notes land late, lower it if they land early.">Latency <input type="range" name="latency" min="0" max="300" value="${engine.latencyOffsetMs}"> <output id="latency-ms">${engine.latencyOffsetMs}</output> ms</label>
        <button class="primary" data-action="exportAll" ${layers.length ? '' : 'disabled'}>Export loop .mid</button>
      </footer>`;
  }

  sync();
}
