// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { startRound } from '../game';
import { renderSplit } from './split';

/** A context that records the clip rectangles and the translations. */
function recorder(): { c: CanvasRenderingContext2D; rects: number[][]; moves: number[][] } {
  const rects: number[][] = [];
  const moves: number[][] = [];
  const c = new Proxy({} as Record<string, unknown>, {
    get: (_t, key) => {
      if (key === 'rect') return (...a: number[]) => rects.push(a);
      if (key === 'translate') return (...a: number[]) => moves.push(a);
      if (key === 'measureText') return () => ({ width: 10 });
      return () => ({ addColorStop: () => undefined });
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { c, rects, moves };
}

describe('renderSplit', () => {
  it('splits top and bottom in portrait', () => {
    const { c, rects, moves } = recorder();
    renderSplit(c, startRound('normal', 1), [], 400, 800);
    expect(rects).toContainEqual([0, 0, 400, 400]);
    expect(rects).toContainEqual([0, 400, 400, 400]);
    expect(moves).toContainEqual([0, 400]);
  });

  it('splits left and right in landscape', () => {
    const { c, rects, moves } = recorder();
    renderSplit(c, startRound('normal', 1), [], 800, 400);
    expect(rects).toContainEqual([0, 0, 400, 400]);
    expect(rects).toContainEqual([400, 0, 400, 400]);
    expect(moves).toContainEqual([400, 0]);
  });
});
