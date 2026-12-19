// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { DRONE_COUNT, DRONE_SPEED, LIGHT_RADIUS, PLAYER_SPEED, ROUND_SECONDS } from './config';
import { DEFAULT_LEVEL, isLevelId, LEVEL_IDS, LEVELS } from './levels';

describe('levels', () => {
  it('has four levels in order', () => {
    expect(LEVEL_IDS).toEqual(['easy', 'normal', 'hard', 'death']);
    expect(DEFAULT_LEVEL).toBe('normal');
    for (const id of LEVEL_IDS) expect(LEVELS[id].id).toBe(id);
    expect(LEVEL_IDS.map((id) => LEVELS[id].label)).toEqual(['EASY', 'NORMAL', 'HARD', 'DEATH MODE']);
  });

  it('normal matches the current constants', () => {
    const n = LEVELS.normal;
    expect(n.lightRadius).toBe(LIGHT_RADIUS);
    expect(n.drones).toBe(DRONE_COUNT);
    expect(n.droneSpeed).toBe(DRONE_SPEED);
    expect(n.roundSeconds).toBe(ROUND_SECONDS);
  });

  it('keeps every drone slower than the player', () => {
    for (const id of LEVEL_IDS) expect(LEVELS[id].droneSpeed).toBeLessThan(PLAYER_SPEED);
  });

  it('isLevelId rejects unknown strings and non-strings', () => {
    for (const id of LEVEL_IDS) expect(isLevelId(id)).toBe(true);
    for (const v of ['', 'Easy', 'insane', 'toString', 1, null, undefined, {}, ['easy']]) {
      expect(isLevelId(v)).toBe(false);
    }
  });
});
