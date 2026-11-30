/** `program` is the 0-based General MIDI program; `smplr` is the sampler library's name for the sound. */
export type Variant = { name: string; program: number; smplr: string };
export type Instrument = { id: string; name: string; drums: boolean; octaveShift: number; variants: Variant[] };

const v = (name: string, program: number, smplr: string): Variant => ({ name, program, smplr });

export const INSTRUMENTS: Instrument[] = [
  {
    id: 'bass', name: 'Bass', drums: false, octaveShift: -1,
    variants: [
      v('Finger bass', 33, 'electric_bass_finger'),
      v('Pick bass', 34, 'electric_bass_pick'),
      v('Acoustic bass', 32, 'acoustic_bass'),
      v('Synth bass', 38, 'synth_bass_1'),
    ],
  },
  {
    id: 'keys', name: 'Keys', drums: false, octaveShift: 0,
    variants: [
      v('Grand piano', 0, 'acoustic_grand_piano'),
      v('Electric piano', 4, 'electric_piano_1'),
      v('Organ', 16, 'drawbar_organ'),
      v('Clavinet', 7, 'clavinet'),
    ],
  },
  {
    id: 'lead', name: 'Lead', drums: false, octaveShift: 0,
    variants: [
      v('Square lead', 80, 'lead_1_square'),
      v('Saw lead', 81, 'lead_2_sawtooth'),
      v('Flute', 73, 'flute'),
      v('Trumpet', 56, 'trumpet'),
    ],
  },
  {
    id: 'pad', name: 'Pad', drums: false, octaveShift: 0,
    variants: [
      v('Warm pad', 89, 'pad_2_warm'),
      v('New age pad', 88, 'pad_1_new_age'),
      v('Choir', 52, 'choir_aahs'),
      v('Halo pad', 94, 'pad_7_halo'),
    ],
  },
  {
    id: 'strings', name: 'Strings', drums: false, octaveShift: 0,
    variants: [
      v('String ensemble', 48, 'string_ensemble_1'),
      v('Violin', 40, 'violin'),
      v('Cello', 42, 'cello'),
      v('Pizzicato', 45, 'pizzicato_strings'),
    ],
  },
  {
    id: 'guitar', name: 'Guitar', drums: false, octaveShift: 0,
    variants: [
      v('Nylon guitar', 24, 'acoustic_guitar_nylon'),
      v('Steel guitar', 25, 'acoustic_guitar_steel'),
      v('Clean electric', 27, 'electric_guitar_clean'),
      v('Overdriven', 29, 'overdriven_guitar'),
    ],
  },
  {
    id: 'drums', name: 'Drums', drums: true, octaveShift: 0,
    variants: [v('TR-808 kit', 0, 'TR-808'), v('LM-2 kit', 0, 'LM-2'), v('RZ-1 kit', 0, 'Casio-RZ1')],
  },
];

export const instrumentById = (id: string): Instrument => INSTRUMENTS.find((i) => i.id === id)!;
