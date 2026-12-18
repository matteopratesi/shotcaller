// SPDX-License-Identifier: Apache-2.0
import type { CallWord } from '../bot';
import { text } from './draw';

export const DEMO_LABEL = 'DEMO';
export const DEMO_PROMPT = 'Press an arrow key to play';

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

function drawArrow(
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

function drawPause(c: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(cx - size * 0.35, cy - size * 0.45, size * 0.28, size * 0.9);
  c.fillRect(cx + size * 0.07, cy - size * 0.45, size * 0.28, size * 0.9);
}

/** The caller's word, big, near the top, with an arrow for directions and a pause sign for WAIT. */
export function drawCaller(c: CanvasRenderingContext2D, word: CallWord | null, w: number, h: number): void {
  if (word === null) return;
  const u = Math.min(w, h * 1.6) / 100;
  const color = word === 'wait' ? '#ff4d5e' : word === 'go' ? '#4dffd0' : '#ffd34d';
  const y = u * 17;
  const size = u * 9;
  const label = wordLabel(word);
  c.font = `bold ${size}px system-ui, sans-serif`;
  const labelWidth = c.measureText(label).width;
  const icon = size * 1.1;
  const hasIcon = word !== 'go';
  const total = labelWidth + (hasIcon ? icon + u * 2 : 0);
  const left = w / 2 - total / 2;
  if (hasIcon) {
    const ix = left + icon / 2;
    if (word === 'wait') drawPause(c, ix, y, icon, color);
    else drawArrow(c, word, ix, y, icon, color);
  }
  text(c, label, left + (hasIcon ? icon + u * 2 : 0) + labelWidth / 2, y, size, color, 'bold');
}

/** "DEMO" and the invitation to play, over the running demo round. */
export function drawDemoOverlay(c: CanvasRenderingContext2D, w: number, h: number): void {
  const u = Math.min(w, h * 1.6) / 100;
  text(c, DEMO_LABEL, w * 0.12, u * 5, u * 6, '#ff4d5e', 'bold');
  text(c, DEMO_PROMPT, w / 2, h - u * 4, u * 3, '#ffffff', 'bold');
}
