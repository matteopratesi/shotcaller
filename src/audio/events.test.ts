// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { createState, startRound, type GameState } from '../game';
import { soundEvents } from './events';

function playing(): GameState {
  return startRound('normal', 7);
}

describe('soundEvents', () => {
  it('start: from a screen to playing', () => {
    const title = createState(7);
    expect(soundEvents(title, { ...title, phase: 'playing' })).toEqual(['start']);
  });

  it('move: the level changed in select', () => {
    const a: GameState = { ...createState(7), phase: 'select', level: 'normal' };
    const b: GameState = { ...a, level: 'hard' };
    expect(soundEvents(a, b)).toEqual(['move']);
  });

  it('tick: the countdown number changed in select, or select just began', () => {
    const a: GameState = { ...createState(7), phase: 'select', phaseTime: 0.9 };
    const b: GameState = { ...a, phaseTime: 1.1 };
    expect(soundEvents(a, b)).toEqual(['tick']);
    expect(soundEvents(a, { ...a, phaseTime: 0.95 })).toEqual([]);
    expect(soundEvents(createState(7), a)).toEqual(['tick']);
  });

  it('core: a core was taken', () => {
    const a = playing();
    const b: GameState = { ...a, cores: a.cores.map((_, i) => i === 0) };
    expect(soundEvents(a, b)).toEqual(['core']);
  });

  it('hit: a hit was taken', () => {
    const a = playing();
    expect(soundEvents(a, { ...a, hits: a.hits + 1 })).toEqual(['hit']);
  });

  it('over: the round ends with cores missing', () => {
    const a = playing();
    expect(soundEvents(a, { ...a, phase: 'end' })).toEqual(['over']);
  });

  it('the last core gives core and then win', () => {
    const a = playing();
    const almost: GameState = { ...a, cores: a.cores.map((_, i) => i !== 0) };
    const done: GameState = { ...almost, cores: almost.cores.map(() => true), phase: 'end' };
    expect(soundEvents(almost, done)).toEqual(['core', 'win']);
  });

  it('nothing for two equal states in a game', () => {
    const a = playing();
    expect(soundEvents(a, { ...a })).toEqual([]);
  });
});
