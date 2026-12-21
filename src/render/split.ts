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

/** Split mode: player view on the left, coach view on the right, both from the same state. */
export function renderSplit(
  c: CanvasRenderingContext2D,
  state: GameState,
  trail: readonly Vec[],
  w: number,
  h: number,
  dpr = 1,
  onLeft?: (c: CanvasRenderingContext2D, w: number, h: number) => void,
): void {
  const half = Math.floor(w / 2);
  inBand(c, 0, half, h, (bw, bh) => {
    render(c, state, bw, bh, { dpr });
    onLeft?.(c, bw, bh);
  });
  inBand(c, half, w - half, h, (bw, bh) => renderCoach(c, state, trail, bw, bh));
  c.fillStyle = COLORS.wall;
  c.fillRect(half - 1, 0, 2, h);
}
