// SPDX-License-Identifier: Apache-2.0
import { COLORS } from './palette';
import { text } from './draw';

/** Largest share of the canvas width a notice may take. */
const MAX_WIDTH_SHARE = 0.9;

/**
 * Font size for a notice: the default size, reduced so the text fits in
 * 90% of the width. `measure` returns the text width at a given font size.
 */
export function noticeFontSize(w: number, h: number, measure: (size: number) => number): number {
  const size = (Math.min(w, h * 1.6) / 100) * 4;
  const width = measure(size);
  const limit = w * MAX_WIDTH_SHARE;
  if (!(width > limit) || !(size > 0)) return size;
  return size * (limit / width);
}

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
  const size = noticeFontSize(w, h, (s) => {
    c.font = `bold ${s}px system-ui, sans-serif`;
    return c.measureText(message).width;
  });
  text(c, message, w / 2, h / 2, size, COLORS.white, 'bold');
}
