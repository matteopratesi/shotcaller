// SPDX-License-Identifier: Apache-2.0
import type { SoundId } from './events';

export interface Note {
  readonly freq: number;
  readonly endFreq?: number;
  readonly duration: number;
  readonly wave: OscillatorType;
}

export const SOUNDS: Record<SoundId, readonly Note[]> = {
  core: [
    { freq: 880, duration: 0.08, wave: 'sine' },
    { freq: 1320, duration: 0.08, wave: 'sine' },
  ],
  hit: [{ freq: 140, endFreq: 70, duration: 0.25, wave: 'triangle' }],
  tick: [{ freq: 660, duration: 0.05, wave: 'sine' }],
  move: [{ freq: 520, duration: 0.04, wave: 'sine' }],
  start: [
    { freq: 440, duration: 0.07, wave: 'sine' },
    { freq: 660, duration: 0.07, wave: 'sine' },
    { freq: 880, duration: 0.07, wave: 'sine' },
  ],
  win: [
    { freq: 523, duration: 0.09, wave: 'sine' },
    { freq: 659, duration: 0.09, wave: 'sine' },
    { freq: 784, duration: 0.09, wave: 'sine' },
    { freq: 1047, duration: 0.09, wave: 'sine' },
  ],
  over: [
    { freq: 392, duration: 0.15, wave: 'triangle' },
    { freq: 262, duration: 0.15, wave: 'triangle' },
  ],
};

export const MASTER_GAIN = 0.25;
const ATTACK_SECONDS = 0.005;
const QUIET = 0.0001;

interface ParamLike {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  exponentialRampToValueAtTime(value: number, time: number): unknown;
}

interface NodeLike {
  connect(destination: unknown): unknown;
}

interface OscillatorLike extends NodeLike {
  type: OscillatorType;
  readonly frequency: ParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

interface GainLike extends NodeLike {
  readonly gain: ParamLike;
}

/** The small part of `AudioContext` the synth uses. */
export interface AudioLike {
  readonly currentTime: number;
  readonly destination: unknown;
  readonly state: string;
  resume(): unknown;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
}

export interface Sound {
  unlock(): void;
  play(id: SoundId): void;
  setOn(on: boolean): void;
  isOn(): boolean;
}

function defaultContext(): AudioLike | null {
  try {
    if (typeof AudioContext === 'undefined') return null;
    return new AudioContext() as unknown as AudioLike;
  } catch {
    return null;
  }
}

export function createSound(makeContext: () => AudioLike | null = defaultContext): Sound {
  let audio: AudioLike | null = null;
  let on = true;

  function playNote(a: AudioLike, note: Note, start: number): void {
    const osc = a.createOscillator();
    const gain = a.createGain();
    const end = start + note.duration;
    osc.type = note.wave;
    osc.frequency.setValueAtTime(note.freq, start);
    if (note.endFreq !== undefined) osc.frequency.linearRampToValueAtTime(note.endFreq, end);
    gain.gain.setValueAtTime(QUIET, start);
    gain.gain.linearRampToValueAtTime(MASTER_GAIN, start + ATTACK_SECONDS);
    gain.gain.exponentialRampToValueAtTime(QUIET, end);
    osc.connect(gain);
    gain.connect(a.destination);
    osc.start(start);
    osc.stop(end);
  }

  return {
    unlock(): void {
      try {
        if (audio === null) audio = makeContext();
        if (audio !== null && audio.state === 'suspended') void Promise.resolve(audio.resume()).catch(() => undefined);
      } catch {
        // Audio never stops the game.
      }
    },
    play(id: SoundId): void {
      if (audio === null || !on || audio.state !== 'running') return;
      try {
        let start = audio.currentTime;
        for (const note of SOUNDS[id]) {
          playNote(audio, note, start);
          start += note.duration;
        }
      } catch {
        // Audio never stops the game.
      }
    },
    setOn(value: boolean): void {
      on = value;
    },
    isOn(): boolean {
      return on;
    },
  };
}
