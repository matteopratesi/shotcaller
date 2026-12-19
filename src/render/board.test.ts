// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { Score } from '../scores';
import { BOARD_HINT, boardLayout, drawBoard, rowAt } from './board';

/** A canvas context that records the text drawn on it. */
function recorder(): { c: CanvasRenderingContext2D; texts: string[] } {
  const texts: string[] = [];
  const c = new Proxy({} as Record<string, unknown>, {
    get: (target, key) => {
      if (key === 'fillText') return (value: string) => texts.push(value);
      if (key === 'measureText') return (value: string) => ({ width: value.length * 10 });
      if (typeof key === 'string' && key in target) return target[key];
      return () => undefined;
    },
    set: (target, key, value) => {
      target[String(key)] = value;
      return true;
    },
  });
  return { c: c as unknown as CanvasRenderingContext2D, texts };
}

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

describe('board hint', () => {
  const lists = { level: 'normal' as const, today: [make('t1', 3000)], all: [], solo: [] };

  it('is not drawn when the board is not editable', () => {
    const { c, texts } = recorder();
    drawBoard(c, lists, new Set(), null, 1920, 1080, false);
    expect(texts).not.toContain(BOARD_HINT);
  });

  it('is drawn when the board is editable', () => {
    const { c, texts } = recorder();
    drawBoard(c, lists, new Set(), null, 1920, 1080, true);
    expect(texts).toContain(BOARD_HINT);
  });
});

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

  it('leaves at least half the title height between the title and the level name', () => {
    for (const [w, h] of [[1920, 1080], [1280, 1024], [800, 900]] as const) {
      const l = boardLayout(lists, w, h);
      const size = (Math.min(w, h * 1.6) / 100) * 5.5;
      const titleBottom = h * 0.06 + size / 2;
      expect(l.levelName.y - l.levelName.font / 2 - titleBottom).toBeGreaterThanOrEqual(size / 2 - 1e-6);
      for (const header of l.headers) {
        expect(header.y - header.font / 2).toBeGreaterThan(l.levelName.y + l.levelName.font / 2);
      }
    }
  });

  it('keeps ten rows above the solo list', () => {
    const ten = Array.from({ length: 10 }, (_, i) => make(`t${i}`, 100 - i));
    const full = boardLayout({ ...lists, today: ten, all: ten }, 1920, 1080);
    const lastBig = Math.max(...full.rows.filter((r) => r.section === 'today').map((r) => r.y + r.height));
    const solo = full.headers.find((x) => x.label.startsWith('SOLO'));
    expect(lastBig).toBeLessThanOrEqual((solo?.y ?? 0) - (solo?.font ?? 0) / 2);
  });

  it('keeps the solo list smaller than the main ones', () => {
    const solo = layout.rows.find((r) => r.section === 'solo');
    const today = layout.rows.find((r) => r.section === 'today');
    expect(solo !== undefined && today !== undefined && solo.height < today.height).toBe(true);
  });
});
