// Les sons et les vibrations du jeu. Les sons sont fabriqués ici : aucun fichier à charger.
import { useSettings } from './settings';

export type Feel = 'lift' | 'place' | 'draw' | 'turn' | 'win' | 'lose';

/** Une tuile qui touche la table : un choc bref, plus ou moins aigu et fort. */
interface Knock { kind: 'knock'; pitch: number; volume: number }
/** Des notes qui se suivent, en hertz. */
interface Notes { kind: 'notes'; pitches: number[]; gap: number; volume: number }

const SOUNDS: Record<Feel, Knock | Notes> = {
  lift: { kind: 'knock', pitch: 2600, volume: 0.1 },
  place: { kind: 'knock', pitch: 1500, volume: 0.3 },
  draw: { kind: 'knock', pitch: 1050, volume: 0.24 },
  turn: { kind: 'notes', pitches: [659, 880], gap: 0.09, volume: 0.07 },
  win: { kind: 'notes', pitches: [523, 659, 784, 1047], gap: 0.12, volume: 0.1 },
  lose: { kind: 'notes', pitches: [440, 349], gap: 0.18, volume: 0.07 },
};

/** En millisecondes : vibration, silence, vibration. */
const VIBRATIONS: Record<Feel, number | number[]> = { lift: 6, place: 14, draw: 14, turn: 25, win: [30, 60, 30, 60, 60], lose: 40 };

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function knock(audio: AudioContext, { pitch, volume }: Knock): void {
  if (!noise) {
    noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.06), audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audio.sampleRate * 0.007));
  }
  const source = new AudioBufferSourceNode(audio, { buffer: noise, playbackRate: 0.94 + Math.random() * 0.12 });
  source.connect(new BiquadFilterNode(audio, { type: 'bandpass', frequency: pitch, Q: 1.6 })).connect(new GainNode(audio, { gain: volume * 2.4 })).connect(audio.destination);
  source.start();
}

function notes(audio: AudioContext, { pitches, gap, volume }: Notes): void {
  pitches.forEach((frequency, i) => {
    const at = audio.currentTime + i * gap;
    const note = new OscillatorNode(audio, { type: 'triangle', frequency });
    const gain = new GainNode(audio, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
    note.connect(gain).connect(audio.destination);
    note.start(at);
    note.stop(at + 0.45);
  });
}

/** Ne fait rien, sans erreur, si l'appareil n'a ni son ni vibreur. */
export function feel(what: Feel): void {
  const { sound, vibration } = useSettings.getState();
  if (vibration === 'on') navigator.vibrate?.(VIBRATIONS[what]);
  if (sound === 'off' || typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    // Avant le premier toucher, le navigateur refuse le son : mieux vaut le perdre que l'entendre en retard.
    if (context.state === 'suspended') {
      void context.resume().catch(() => {});
      if (!navigator.userActivation?.hasBeenActive) return;
    }
    const sound = SOUNDS[what];
    if (sound.kind === 'knock') knock(context, sound);
    else notes(context, sound);
  } catch (error) {
    console.warn(error);
  }
}
