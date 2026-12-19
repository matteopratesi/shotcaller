// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { boardLevels } from './board';
import type { Score } from './scores';

function make(level: Score['level'], mode: Score['mode'] = 'duo'): Score {
  return {
    id: `${level}-${mode}`,
    mode,
    level,
    player: 'LUCA',
    coach: mode === 'solo' ? '' : 'MARA',
    score: 100,
    cores: 1,
    secondsLeft: 10,
    hits: 0,
    day: '2026-12-19',
    at: 1,
  };
}

describe('boardLevels', () => {
  it('is normal with an empty archive', () => {
    expect(boardLevels([])).toEqual(['normal']);
  });

  it('lists a single level', () => {
    expect(boardLevels([make('hard')])).toEqual(['hard']);
  });

  it('skips levels without scores and keeps the order of the levels', () => {
    expect(boardLevels([make('death'), make('easy', 'solo')])).toEqual(['easy', 'death']);
  });
});
