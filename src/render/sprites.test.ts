// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { drawBattery, drawBug, drawRobot } from './sprites';

/** A context that records the points of every path and rect, and the rotation. */
function recorder(): { c: CanvasRenderingContext2D; xs: number[]; ys: number[]; rotate: number[] } {
  const xs: number[] = [];
  const ys: number[] = [];
  const rotate: number[] = [];
  const add = (x: number, y: number, r = 0): void => {
    xs.push(x - r, x + r);
    ys.push(y - r, y + r);
  };
  const c = new Proxy({} as Record<string, unknown>, {
    get: (target, key) => {
      if (key === 'fillRect') return (x: number, y: number, w: number, h: number) => { add(x, y); add(x + w, y + h); };
      if (key === 'moveTo' || key === 'lineTo') return (x: number, y: number) => add(x, y);
      if (key === 'arcTo') return (x: number, y: number) => add(x, y);
      if (key === 'arc') return (x: number, y: number, r: number) => add(x, y, r);
      if (key === 'rotate') return (a: number) => rotate.push(a);
      if (typeof key === 'string' && key in target) return target[key];
      return () => undefined;
    },
    set: (target, key, value) => {
      target[String(key)] = value;
      return true;
    },
  });
  return { c: c as unknown as CanvasRenderingContext2D, xs, ys, rotate };
}

describe('sprites', () => {
  it('keeps the robot inside the player square, faded or not', () => {
    for (const faded of [false, true]) {
      const { c, xs, ys } = recorder();
      drawRobot(c, 100, 50, 20, faded);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(90 - 1e-9);
      expect(Math.max(...xs)).toBeLessThanOrEqual(110 + 1e-9);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(40 - 1e-9);
      expect(Math.max(...ys)).toBeLessThanOrEqual(60 + 1e-9);
    }
  });
  it('fades the robot with opacity 0.4', () => {
    const { c } = recorder();
    const alphas: number[] = [];
    const spy = new Proxy(c as unknown as Record<string, unknown>, {
      set: (t, k, v) => {
        if (k === 'globalAlpha') alphas.push(v as number);
        return Reflect.set(t, k, v);
      },
    });
    drawRobot(spy as unknown as CanvasRenderingContext2D, 0, 0, 20, true);
    expect(alphas).toContain(0.4);
  });
  it('turns the bug by the given angle', () => {
    const { c, rotate } = recorder();
    drawBug(c, 0, 0, 10, 1.25);
    expect(rotate).toEqual([1.25]);
  });
  it('draws the battery around its centre', () => {
    const { c, xs, ys } = recorder();
    drawBattery(c, 0, 0, 10);
    expect(Math.max(...xs)).toBeCloseTo(6.5, 6);
    expect(Math.min(...ys)).toBeCloseTo(-13.5, 6);
    expect(Math.max(...ys)).toBeCloseTo(11, 6);
  });
});
