// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { Score } from '../scores';
import { boardLayout, rowAt } from './board';

function make(id: string, score: number): Score {
  return {
    id,
    mode: 'duo',
    level: 'normal',
    player: 'LUCA',
    coach: 'MARA',
    score,
    cores: 3,
    secondsLeft: 10,
    hits: 0,
    day: '2026-12-19',
    at: 1,
  };
}

describe('board layout', () => {
  const lists = {
    level: 'death' as const,
    today: [make('t1', 3000), make('t2', 2000)],
    all: [make('a1', 5000)],
    solo: [{ ...make('s1', 900), mode: 'solo' as const, coach: '' }],
  };
  const layout = boardLayout(lists, 1920, 1080);

  it('has one row per entry, inside the canvas', () => {
    expect(layout.rows).toHaveLength(4);
    for (const row of layout.rows) {
      expect(row.x).toBeGreaterThanOrEqual(0);
      expect(row.x + row.width).toBeLessThanOrEqual(1920);
      expect(row.y + row.height).toBeLessThanOrEqual(1080);
    }
  });

  it('finds the row under a point and nothing elsewhere', () => {
    const second = layout.rows[1];
    if (second === undefined) throw new Error('missing row');
    expect(rowAt(layout, second.x + 5, second.y + 5)?.score.id).toBe('t2');
    expect(rowAt(layout, 1, 1)).toBeNull();
  });

  it('puts the level name between the title and the lists', () => {
    expect(layout.levelName.label).toBe('DEATH MODE');
    expect(layout.levelName.y).toBeGreaterThan(1080 * 0.06);
    const header = layout.headers[0];
    if (header === undefined) throw new Error('missing header');
    expect(layout.levelName.y + layout.levelName.font / 2).toBeLessThan(header.y - header.font / 2);
  });

  it('keeps the solo list smaller than the main ones', () => {
    const solo = layout.rows.find((r) => r.section === 'solo');
    const today = layout.rows.find((r) => r.section === 'today');
    expect(solo !== undefined && today !== undefined && solo.height < today.height).toBe(true);
  });
});
