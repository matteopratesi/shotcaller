// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  NAMING_IDLE_SECONDS,
  NAMING_RESULT_SECONDS,
  createNaming,
  namingFinished,
  namingKey,
  namingText,
  tickNaming,
  typedChar,
  type NamingState,
} from './naming';

function type(state: NamingState, keys: string): NamingState {
  return [...keys].reduce((s, k) => namingKey(s, k), state);
}

describe('typedChar', () => {
  it('uppercases letters and accepts digits, space and hyphen', () => {
    expect(typedChar('a')).toBe('A');
    expect(typedChar('Z')).toBe('Z');
    expect(typedChar('7')).toBe('7');
    expect(typedChar(' ')).toBe(' ');
    expect(typedChar('-')).toBe('-');
  });

  it('refuses everything else', () => {
    for (const key of ['.', '_', '!', 'é', 'ArrowLeft', 'Shift', 'Tab', '', 'ab']) {
      expect(typedChar(key), key).toBeNull();
    }
  });
});

describe('naming input', () => {
  it('types only allowed characters', () => {
    const s = type(createNaming('duo'), 'lu.c!a_');
    expect(s.text).toBe('LUCA');
  });

  it('stops at 10 characters', () => {
    expect(type(createNaming('duo'), 'ABCDEFGHIJKLMN').text).toBe('ABCDEFGHIJ');
  });

  it('ignores arrow keys', () => {
    const s = namingKey(type(createNaming('duo'), 'AB'), 'ArrowLeft');
    expect(s.text).toBe('AB');
    expect(s.stage).toBe('player');
  });

  it('deletes with Backspace, also when empty', () => {
    expect(type(createNaming('duo'), 'AB').text).toBe('AB');
    expect(namingKey(type(createNaming('duo'), 'AB'), 'Backspace').text).toBe('A');
    expect(namingKey(createNaming('duo'), 'Backspace').text).toBe('');
  });

  it('confirms with Enter and moves to the coach in duo', () => {
    const s = namingKey(type(createNaming('duo'), 'luca'), 'Enter');
    expect(s).toMatchObject({ stage: 'coach', player: 'LUCA', text: '' });
    const done = namingKey(type(s, 'mara'), 'Enter');
    expect(done).toMatchObject({ stage: 'saved', player: 'LUCA', coach: 'MARA' });
  });

  it('asks only the player name in solo', () => {
    const s = namingKey(type(createNaming('solo'), 'luca'), 'Enter');
    expect(s).toMatchObject({ stage: 'saved', player: 'LUCA', coach: '' });
  });

  it('turns an empty name into ???', () => {
    expect(namingKey(createNaming('solo'), 'Enter').player).toBe('???');
    expect(namingKey(type(createNaming('duo'), '   '), 'Enter').player).toBe('???');
  });

  it('Escape saves the current name as ??? and goes on', () => {
    const s = namingKey(type(createNaming('duo'), 'luca'), 'Escape');
    expect(s).toMatchObject({ stage: 'coach', player: '???' });
    expect(namingKey(s, 'Escape')).toMatchObject({ stage: 'saved', coach: '???' });
  });

  it('ignores keys once saved', () => {
    const saved = namingKey(createNaming('solo'), 'Escape');
    expect(namingKey(saved, 'A')).toBe(saved);
  });
});

describe('naming timeout', () => {
  it('saves what is typed after 30 s without keys, ??? for the rest', () => {
    let s = type(createNaming('duo'), 'luca');
    s = tickNaming(s, NAMING_IDLE_SECONDS - 1);
    expect(s.stage).toBe('player');
    s = tickNaming(s, 1);
    expect(s).toMatchObject({ stage: 'saved', player: 'LUCA', coach: '???' });
  });

  it('turns an empty name into ???', () => {
    const s = tickNaming(createNaming('solo'), NAMING_IDLE_SECONDS);
    expect(s).toMatchObject({ stage: 'saved', player: '???', coach: '' });
  });

  it('a key restarts the 30 s', () => {
    let s = tickNaming(type(createNaming('duo'), 'a'), 29);
    s = namingKey(s, 'b');
    s = tickNaming(s, 29);
    expect(s.stage).toBe('player');
    expect(s.text).toBe('AB');
  });

  it('keeps the coach text when the timeout hits in the coach field', () => {
    let s = namingKey(type(createNaming('duo'), 'luca'), 'Enter');
    s = tickNaming(type(s, 'mar'), NAMING_IDLE_SECONDS);
    expect(s).toMatchObject({ stage: 'saved', player: 'LUCA', coach: 'MAR' });
  });

  it('ignores bad time steps', () => {
    const s = createNaming('duo');
    expect(tickNaming(s, Number.NaN).idle).toBe(0);
    expect(tickNaming(s, -5).idle).toBe(0);
  });

  it('finishes a few seconds after saving', () => {
    let s = namingKey(createNaming('solo'), 'Escape');
    expect(namingFinished(s)).toBe(false);
    s = tickNaming(s, NAMING_RESULT_SECONDS - 0.5);
    expect(namingFinished(s)).toBe(false);
    s = tickNaming(s, 0.5);
    expect(namingFinished(s)).toBe(true);
  });
});

describe('repeated keys', () => {
  it('ignores a held Enter after the player name is confirmed', () => {
    const afterPlayer = namingKey(type(createNaming('duo'), 'LUCA'), 'Enter');
    expect(afterPlayer.stage).toBe('coach');
    const held = namingKey(afterPlayer, 'Enter', true);
    expect(held.stage).toBe('coach');
    expect(held.text).toBe('');
    expect(held.coach).toBe('');
  });

  it('ignores a held Escape but still types repeated letters and Backspace', () => {
    const state = type(createNaming('duo'), 'A');
    expect(namingKey(state, 'Escape', true).stage).toBe('player');
    expect(namingKey(state, 'B', true).text).toBe('AB');
    expect(namingKey(state, 'Backspace', true).text).toBe('');
  });
});

describe('namingText', () => {
  it('uppercases and keeps only allowed characters', () => {
    expect(namingText(createNaming('duo'), 'ab c-9').text).toBe('AB C-9');
    expect(namingText(createNaming('duo'), 'a!b?é_c').text).toBe('ABC');
  });

  it('cuts to 10 characters', () => {
    expect(namingText(createNaming('duo'), 'abcdefghijklmn').text).toBe('ABCDEFGHIJ');
  });

  it('resets the idle time', () => {
    const state = tickNaming(createNaming('duo'), 5);
    expect(namingText(state, 'x').idle).toBe(0);
  });

  it('does nothing once saved', () => {
    const saved = namingKey(createNaming('solo'), 'Enter');
    expect(saved.stage).toBe('saved');
    expect(namingText(saved, 'abc')).toBe(saved);
  });
});
