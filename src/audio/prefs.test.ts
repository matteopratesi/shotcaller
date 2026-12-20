// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { KeyValueStorage } from '../scores';
import { SOUND_KEY, loadSoundOn, saveSoundOn } from './prefs';

function memory(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const throwing: KeyValueStorage = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
};

describe('sound preference', () => {
  it('is on by default', () => {
    expect(loadSoundOn(memory())).toBe(true);
  });

  it('is off when saved as off, and round-trips', () => {
    expect(loadSoundOn(memory({ [SOUND_KEY]: 'off' }))).toBe(false);
    const s = memory();
    saveSoundOn(s, false);
    expect(s.data[SOUND_KEY]).toBe('off');
    saveSoundOn(s, true);
    expect(s.data[SOUND_KEY]).toBe('on');
  });

  it('is on without storage', () => {
    expect(loadSoundOn(null)).toBe(true);
    expect(() => saveSoundOn(null, false)).not.toThrow();
  });

  it('ignores storage errors', () => {
    expect(loadSoundOn(throwing)).toBe(true);
    expect(() => saveSoundOn(throwing, false)).not.toThrow();
  });
});
