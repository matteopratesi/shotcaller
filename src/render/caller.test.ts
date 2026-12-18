// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { callerBar, demoPromptY } from './caller';

/** Fake content width: `ems` times the font size. */
const widthOf = (ems: number) => (size: number) => ems * size;

const SIZES: ReadonlyArray<readonly [string, number, number]> = [
  ['wide', 1920, 600],
  ['narrow', 320, 900],
  ['almost square', 800, 760],
  ['tiny', 120, 90],
];

describe('callerBar', () => {
  for (const [name, w, h] of SIZES) {
    it(`fits the canvas on a ${name} window`, () => {
      const bar = callerBar(w, h, widthOf(12));
      expect(bar.x).toBe(0);
      expect(bar.width).toBe(w);
      expect(bar.y).toBeGreaterThanOrEqual(0);
      expect(bar.y + bar.height).toBeCloseTo(h);
      expect(bar.height).toBeLessThanOrEqual(h * 0.12 + 1e-9);
      expect(widthOf(12)(bar.fontSize)).toBeLessThanOrEqual(w + 1e-9);
      expect(bar.fontSize).toBeGreaterThan(0);
      expect(bar.fontSize).toBeLessThanOrEqual(bar.height);
    });
  }

  it('is about 9 units tall with a 4.5 unit body when there is room', () => {
    const u = Math.min(1100, 900 * 1.6) / 100;
    const bar = callerBar(1100, 900, widthOf(6));
    expect(bar.height).toBeCloseTo(u * 9);
    expect(bar.fontSize).toBeCloseTo(u * 4.5);
  });

  it('caps the height at 12% of a short window', () => {
    expect(callerBar(1100, 680, widthOf(6)).height).toBeCloseTo(680 * 0.12);
  });

  it('shrinks the text to 90% of the width when too long', () => {
    const bar = callerBar(320, 900, widthOf(30));
    expect(widthOf(30)(bar.fontSize)).toBeCloseTo(320 * 0.9);
  });
});

describe('demoPromptY', () => {
  it('stays at the bottom without the bar', () => {
    expect(demoPromptY(1100, 680, false)).toBeCloseTo(680 - (Math.min(1100, 680 * 1.6) / 100) * 4);
  });

  it('sits above the bar when it is on screen', () => {
    const u = Math.min(1100, 680 * 1.6) / 100;
    const bar = callerBar(1100, 680, widthOf(6));
    expect(demoPromptY(1100, 680, true) + u * 1.5).toBeLessThanOrEqual(bar.y);
  });
});
