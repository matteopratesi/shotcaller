// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { DRONE_COUNT, DRONE_SPEED, MAX_CORE_COUNT, LIGHT_RADIUS, PLAYER_SPEED, ROUND_SECONDS } from './config';
import { DEFAULT_LEVEL, isLevelId, LEVEL_IDS, LEVELS, type LevelId } from './levels';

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

  it('has the grid, batteries and tour of each level', () => {
    const rows = LEVEL_IDS.map((id) => {
      const l = LEVELS[id];
      return [l.cols, l.rows, l.cores, l.tourMin, l.tourMax, l.wallShare, l.drones, l.roundSeconds];
    });
    expect(rows).toEqual([
      [8, 4, 3, 14, 24, 0.25, 2, 90],
      [8, 4, 4, 18, 30, 0.35, 3, 75],
      [10, 5, 5, 30, 46, 0.4, 5, 90],
      [10, 6, 6, 40, 60, 0.42, 6, 90],
    ]);
    expect(MAX_CORE_COUNT).toBe(6);
  });

  it('grows in batteries and rooms from one level to the next', () => {
    for (let i = 1; i < LEVEL_IDS.length; i++) {
      const a = LEVELS[LEVEL_IDS[i - 1] as LevelId];
      const b = LEVELS[LEVEL_IDS[i] as LevelId];
      expect(b.cores).toBeGreaterThan(a.cores);
      expect(b.cols * b.rows).toBeGreaterThanOrEqual(a.cols * a.rows);
      expect(b.tourMin).toBeGreaterThan(a.tourMin);
      expect(b.tourMax).toBeGreaterThan(a.tourMax);
    }
  });

  it('isLevelId rejects unknown strings and non-strings', () => {
    for (const id of LEVEL_IDS) expect(isLevelId(id)).toBe(true);
    for (const v of ['', 'Easy', 'insane', 'toString', 1, null, undefined, {}, ['easy']]) {
      expect(isLevelId(v)).toBe(false);
    }
  });
});
