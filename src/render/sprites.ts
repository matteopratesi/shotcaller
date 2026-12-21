// SPDX-License-Identifier: Apache-2.0
import { COLORS } from './palette';

type Ctx = CanvasRenderingContext2D;

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r);
  c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h);
  c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r);
  c.arcTo(x, y, x + r, y, r);
  c.closePath();
}

function dot(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

/** The player: a little robot inside the square of side `s` centred on (cx, cy). */
export function drawRobot(c: Ctx, cx: number, cy: number, s: number, faded = false): void {
  c.save();
  if (faded) c.globalAlpha = 0.4;
  c.fillStyle = COLORS.playerShade;
  c.fillRect(cx - 0.08 * s, cy - 0.4 * s, 0.16 * s, 0.15 * s);
  dot(c, cx, cy - 0.38 * s, 0.1 * s, COLORS.white);
  for (const side of [-1, 1]) {
    c.fillStyle = COLORS.playerShade;
    c.fillRect(cx + side * 0.2 * s - 0.09 * s, cy + 0.38 * s, 0.18 * s, 0.1 * s);
  }
  roundRect(c, cx - 0.45 * s, cy - 0.25 * s, 0.9 * s, 0.63 * s, 0.2 * s);
  c.fillStyle = COLORS.player;
  c.fill();
  if (faded) {
    c.globalAlpha = 1;
    c.strokeStyle = COLORS.player;
    c.lineWidth = Math.max(1, 0.12 * s);
    c.stroke();
    c.globalAlpha = 0.4;
  }
  roundRect(c, cx - 0.32 * s, cy - 0.1 * s, 0.64 * s, 0.25 * s, 0.08 * s);
  c.fillStyle = COLORS.background;
  c.fill();
  for (const side of [-1, 1]) dot(c, cx + side * 0.15 * s, cy + 0.02 * s, 0.06 * s, COLORS.white);
  c.restore();
}

/** A drone: a bug of radius `r` whose head points towards `angle`. */
export function drawBug(c: Ctx, cx: number, cy: number, r: number, angle: number): void {
  c.save();
  c.translate(cx, cy);
  c.rotate(angle);
  c.strokeStyle = COLORS.droneShade;
  c.lineWidth = Math.max(1, 0.12 * r);
  c.beginPath();
  for (const side of [-1, 1]) {
    for (const x of [0.5, 0, -0.5]) {
      c.moveTo(x * r, side * 0.5 * r);
      c.lineTo(x * r * 1.1, side * 1.2 * r);
    }
  }
  c.stroke();
  c.lineWidth = Math.max(1, 0.06 * r);
  c.beginPath();
  for (const side of [-1, 1]) {
    c.moveTo(0.95 * r, side * 0.15 * r);
    c.lineTo(1.4 * r * 0.85, side * 0.55 * r);
  }
  c.stroke();
  c.fillStyle = COLORS.drone;
  c.beginPath();
  c.ellipse(0, 0, 0.95 * r, 0.75 * r, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = COLORS.background;
  c.lineWidth = Math.max(1, 0.06 * r);
  c.stroke();
  dot(c, 0.75 * r, 0, 0.4 * r, COLORS.droneShade);
  c.beginPath();
  c.moveTo(0.6 * r, 0);
  c.lineTo(-0.95 * r, 0);
  c.stroke();
  for (const side of [-1, 1]) {
    for (const x of [0.2, -0.45]) dot(c, x * r, side * 0.38 * r, 0.17 * r, COLORS.background);
    dot(c, 0.92 * r, side * 0.17 * r, 0.09 * r, COLORS.white);
  }
  c.restore();
}

/** A core: an upright battery with a bolt, `R` is the radius of the old diamond. */
export function drawBattery(c: Ctx, cx: number, cy: number, R: number): void {
  c.fillStyle = COLORS.core;
  roundRect(c, cx - 0.65 * R, cy - 1.1 * R, 1.3 * R, 2.2 * R, 0.2 * R);
  c.fill();
  c.fillRect(cx - 0.225 * R, cy - 1.1 * R - 0.25 * R, 0.45 * R, 0.25 * R);
  c.fillStyle = COLORS.background;
  c.beginPath();
  c.moveTo(cx + 0.15 * R, cy - 0.65 * R);
  c.lineTo(cx - 0.3 * R, cy + 0.1 * R);
  c.lineTo(cx - 0.02 * R, cy + 0.1 * R);
  c.lineTo(cx - 0.15 * R, cy + 0.65 * R);
  c.lineTo(cx + 0.3 * R, cy - 0.1 * R);
  c.lineTo(cx + 0.02 * R, cy - 0.1 * R);
  c.closePath();
  c.fill();
}
