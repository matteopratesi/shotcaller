// SPDX-License-Identifier: Apache-2.0
import { text } from './draw';

/** Draws a large message centered on the canvas, optionally over a dimmed background. */
export function drawNotice(
  c: CanvasRenderingContext2D,
  message: string,
  w: number,
  h: number,
  dim = true,
): void {
  if (dim) {
    c.fillStyle = 'rgba(11, 13, 18, 0.82)';
    c.fillRect(0, 0, w, h);
  }
  const u = Math.min(w, h * 1.6) / 100;
  text(c, message, w / 2, h / 2, u * 4, '#ffffff', 'bold');
}
