// SPDX-License-Identifier: Apache-2.0
import { COLORS } from './palette';
import type { GameState, Vec } from '../game';
import { renderCoach } from './coach';
import { render } from './draw';

/** Runs `draw` inside the vertical band [x, x + width) of the canvas, as if it were a canvas of its own. */
export function inBand(
  c: CanvasRenderingContext2D,
  x: number,
  width: number,
  height: number,
  draw: (w: number, h: number) => void,
): void {
  c.save();
  c.beginPath();
  c.rect(x, 0, width, height);
  c.clip();
  c.translate(x, 0);
  draw(width, height);
  c.restore();
}

/** Runs `draw` inside the horizontal band [y, y + height) of the canvas, as if it were a canvas of its own. */
export function inRows(
  c: CanvasRenderingContext2D,
  y: number,
  width: number,
  height: number,
  draw: (w: number, h: number) => void,
): void {
  c.save();
  c.beginPath();
  c.rect(0, y, width, height);
  c.clip();
  c.translate(0, y);
  draw(width, height);
  c.restore();
}

/**
 * Split mode: player view on the left, coach view on the right, both from the same state.
 * In portrait (taller than wide) the player is in the top half and the coach in the bottom half.
 */
export function renderSplit(
  c: CanvasRenderingContext2D,
  state: GameState,
  trail: readonly Vec[],
  w: number,
  h: number,
  dpr = 1,
  touch = false,
  onLeft?: (c: CanvasRenderingContext2D, w: number, h: number) => void,
): void {
  if (h > w) {
    const top = Math.floor(h / 2);
    inRows(c, 0, w, top, (bw, bh) => {
      render(c, state, bw, bh, { dpr, touch });
      onLeft?.(c, bw, bh);
    });
    inRows(c, top, w, h - top, (bw, bh) => renderCoach(c, state, trail, bw, bh));
    c.fillStyle = COLORS.wall;
    c.fillRect(0, top - 1, w, 2);
    return;
  }
  const half = Math.floor(w / 2);
  inBand(c, 0, half, h, (bw, bh) => {
    render(c, state, bw, bh, { dpr, touch });
    onLeft?.(c, bw, bh);
  });
  inBand(c, half, w - half, h, (bw, bh) => renderCoach(c, state, trail, bw, bh));
  c.fillStyle = COLORS.wall;
  c.fillRect(half - 1, 0, 2, h);
}
