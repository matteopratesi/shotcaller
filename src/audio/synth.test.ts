// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { SoundId } from './events';
import { SOUNDS, createSound, type AudioLike } from './synth';

function fakeContext(state = 'running'): { ctx: AudioLike; freqs: number[]; resumed: () => number } {
  const freqs: number[] = [];
  let resumes = 0;
  const param = (onSet?: (v: number) => void) => ({
    value: 0,
    setValueAtTime: (v: number) => onSet?.(v),
    linearRampToValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
  });
  const ctx: AudioLike = {
    currentTime: 0,
    destination: {},
    state,
    resume: () => {
      resumes += 1;
      return Promise.resolve();
    },
    createOscillator: () => ({
      type: 'sine',
      frequency: param((v) => freqs.push(v)),
      connect: () => undefined,
      start: () => undefined,
      stop: () => undefined,
    }),
    createGain: () => ({ gain: param(), connect: () => undefined }),
  };
  return { ctx, freqs, resumed: () => resumes };
}

describe('SOUNDS', () => {
  it('every sound has notes and lasts at most 0.6 s', () => {
    const ids: SoundId[] = ['core', 'hit', 'tick', 'move', 'start', 'win', 'over'];
    for (const id of ids) {
      expect(SOUNDS[id].length).toBeGreaterThan(0);
      const total = SOUNDS[id].reduce((sum, n) => sum + n.duration, 0);
      expect(total).toBeLessThanOrEqual(0.6);
    }
  });
});

describe('createSound', () => {
  it('plays two oscillators for core after unlock', () => {
    const { ctx, freqs } = fakeContext();
    const sound = createSound(() => ctx);
    sound.unlock();
    sound.play('core');
    expect(freqs).toEqual([880, 1320]);
  });

  it('does nothing before unlock or when off', () => {
    const { ctx, freqs } = fakeContext();
    const sound = createSound(() => ctx);
    sound.play('core');
    expect(freqs).toEqual([]);
    sound.unlock();
    sound.setOn(false);
    expect(sound.isOn()).toBe(false);
    sound.play('core');
    expect(freqs).toEqual([]);
  });

  it('drops cues while the context is not running', () => {
    const { ctx, freqs } = fakeContext('suspended');
    const sound = createSound(() => ctx);
    sound.unlock();
    sound.play('core');
    expect(freqs).toEqual([]);
  });

  it('resumes a suspended context', () => {
    const { ctx, resumed } = fakeContext('suspended');
    createSound(() => ctx).unlock();
    expect(resumed()).toBe(1);
  });

  it('survives a missing context', () => {
    const sound = createSound(() => null);
    expect(() => {
      sound.unlock();
      sound.play('hit');
    }).not.toThrow();
  });
});
