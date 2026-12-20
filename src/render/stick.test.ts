// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { STICK_RADIUS_PX } from '../input/touch';
import { drawStick } from './stick';

describe('drawStick', () => {
  it('draws a ring at the origin and a knob at the finger, scaled by dpr', () => {
    const arcs: number[][] = [];
    const calls: string[] = [];
    const c = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      beginPath: () => undefined,
      stroke: () => calls.push('stroke'),
      fill: () => calls.push('fill'),
      arc: (...args: number[]) => arcs.push(args),
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 0,
    } as unknown as CanvasRenderingContext2D;
    drawStick(c, { ox: 100, oy: 100, x: 130, y: 100 }, 2);
    expect(arcs[0]).toEqual([200, 200, STICK_RADIUS_PX * 2, 0, Math.PI * 2]);
    expect(arcs[1]).toEqual([260, 200, STICK_RADIUS_PX * 2 * 0.4, 0, Math.PI * 2]);
    expect(c.strokeStyle).toBe('rgba(255, 255, 255, 0.35)');
    expect(c.fillStyle).toBe('rgba(255, 255, 255, 0.35)');
    expect(c.lineWidth).toBe(4);
    expect(calls).toContain('stroke');
    expect(calls).toContain('fill');
  });
});
