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

/** Where the caller bar sits and how big its text is. */
export interface CallerBar {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Font size of the word; the icon is a bit bigger. */
  readonly fontSize: number;
}

const BAR_UNITS = 9;
const BAR_MAX_HEIGHT = 0.12;
const BAR_FONT_UNITS = 4.5;
const BAR_TEXT_MAX_WIDTH = 0.9;

/**
 * The slim bar at the bottom: full width, about 9 units tall (at most 12% of the height).
 * `contentWidth` gives the width of icon plus word for a font size; the font shrinks to fit.
 */
export function callerBar(w: number, h: number, contentWidth: (fontSize: number) => number): CallerBar {
  const u = Math.min(w, h * 1.6) / 100;
  const height = Math.min(u * BAR_UNITS, h * BAR_MAX_HEIGHT);
  let fontSize = Math.min(u * BAR_FONT_UNITS, height * 0.5);
  const natural = contentWidth(fontSize);
  const room = w * BAR_TEXT_MAX_WIDTH;
  if (natural > room) fontSize *= room / natural;
  return { x: 0, y: h - height, width: w, height, fontSize };
}

/** The caller's word in a slim bar at the bottom, with an arrow for directions and a pause sign for WAIT. */
export function drawCaller(c: CanvasRenderingContext2D, word: CallWord | null, w: number, h: number): void {
  if (word === null) return;
  const u = Math.min(w, h * 1.6) / 100;
  const color = word === 'wait' ? '#ff4d5e' : word === 'go' ? '#4dffd0' : '#ffd34d';
  const label = wordLabel(word);
  const hasIcon = word !== 'go';
  const gap = u * 1.5;
  const total = (size: number): number => {
    c.font = `bold ${size}px system-ui, sans-serif`;
    return c.measureText(label).width + (hasIcon ? size * 1.1 + gap : 0);
  };
  const bar = callerBar(w, h, total);
  c.fillStyle = 'rgba(11, 13, 18, 0.85)';
  c.fillRect(bar.x, bar.y, bar.width, bar.height);
  c.fillStyle = color;
  c.fillRect(bar.x, bar.y, bar.width, Math.max(1, u * 0.3));
  const size = bar.fontSize;
  const y = bar.y + bar.height / 2;
  const icon = size * 1.1;
  const width = total(size);
  c.font = `bold ${size}px system-ui, sans-serif`;
  const labelWidth = c.measureText(label).width;
  const left = w / 2 - width / 2;
  if (hasIcon) {
    const ix = left + icon / 2;
    if (word === 'wait') drawPause(c, ix, y, icon, color);
    else drawArrow(c, word, ix, y, icon, color);
  }
  text(c, label, left + (hasIcon ? icon + gap : 0) + labelWidth / 2, y, size, color, 'bold');
}

/** Vertical centre of the demo prompt: just above the caller bar when it is on screen. */
export function demoPromptY(w: number, h: number, callerBarOn: boolean): number {
  const u = Math.min(w, h * 1.6) / 100;
  if (!callerBarOn) return h - u * 4;
  return callerBar(w, h, () => 0).y - u * 2.5;
}

/** "DEMO" and the invitation to play, over the running demo round. */
export function drawDemoOverlay(c: CanvasRenderingContext2D, w: number, h: number, callerBarOn = false): void {
  const u = Math.min(w, h * 1.6) / 100;
  text(c, DEMO_LABEL, w * 0.12, u * 5, u * 6, '#ff4d5e', 'bold');
  text(c, DEMO_PROMPT, w / 2, demoPromptY(w, h, callerBarOn), u * 3, '#ffffff', 'bold');
}
