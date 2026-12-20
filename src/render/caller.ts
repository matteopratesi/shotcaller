// SPDX-License-Identifier: Apache-2.0
import { COLORS } from './palette';
import type { CallWord } from '../bot';
import { text } from './draw';

export const DEMO_LABEL = 'DEMO';
export const DEMO_PROMPT = 'Press an arrow key or tap to play';

/** The word as shown on screen. */
export function wordLabel(word: CallWord): string {
  return word.toUpperCase();
}

const ANGLES: Readonly<Record<'right' | 'down' | 'left' | 'up', number>> = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};

export function drawArrow(
  c: CanvasRenderingContext2D,
  word: 'right' | 'down' | 'left' | 'up',
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  c.save();
  c.translate(cx, cy);
  c.rotate(ANGLES[word]);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(size * 0.5, 0);
  c.lineTo(0, -size * 0.5);
  c.lineTo(0, -size * 0.2);
  c.lineTo(-size * 0.5, -size * 0.2);
  c.lineTo(-size * 0.5, size * 0.2);
  c.lineTo(0, size * 0.2);
  c.lineTo(0, size * 0.5);
  c.closePath();
  c.fill();
  c.restore();
}

export function drawPause(c: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(cx - size * 0.35, cy - size * 0.45, size * 0.28, size * 0.9);
  c.fillRect(cx + size * 0.07, cy - size * 0.45, size * 0.28, size * 0.9);
}

/** "DEMO" and the invitation to play, over the running demo round. */
export function drawDemoOverlay(c: CanvasRenderingContext2D, w: number, h: number): void {
  const u = Math.min(w, h * 1.6) / 100;
  text(c, DEMO_LABEL, w * 0.12, u * 5, u * 6, COLORS.drone, 'bold');
  text(c, DEMO_PROMPT, w / 2, h - u * 4, u * 3, COLORS.white, 'bold');
}
