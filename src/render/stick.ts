// SPDX-License-Identifier: Apache-2.0
import { STICK_RADIUS_PX, type TouchStick } from '../input/touch';

const STICK_COLOR = 'rgba(255, 255, 255, 0.35)';
const KNOB_RATIO = 0.4;

/** The touch stick: a ring at the origin and a knob where the finger is. Stick is in CSS pixels. */
export function drawStick(c: CanvasRenderingContext2D, stick: TouchStick, dpr: number): void {
  const radius = STICK_RADIUS_PX * dpr;
  c.save();
  c.strokeStyle = STICK_COLOR;
  c.lineWidth = 2 * dpr;
  c.beginPath();
  c.arc(stick.ox * dpr, stick.oy * dpr, radius, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = STICK_COLOR;
  c.beginPath();
  c.arc(stick.x * dpr, stick.y * dpr, radius * KNOB_RATIO, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
