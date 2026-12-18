// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { noticeFontSize } from './notice';

/** Fake text width: `ems` times the font size. */
const widthOf = (ems: number) => (size: number) => ems * size;

describe('noticeFontSize', () => {
  it('keeps the default size for short notices', () => {
    expect(noticeFontSize(1100, 680, widthOf(8))).toBeCloseTo((Math.min(1100, 680 * 1.6) / 100) * 4);
  });

  it('shrinks long notices to 90% of the width', () => {
    const size = noticeFontSize(1100, 680, widthOf(30));
    expect(widthOf(30)(size)).toBeCloseTo(1100 * 0.9);
    expect(size).toBeLessThan((Math.min(1100, 680 * 1.6) / 100) * 4);
  });

  it('fits in narrow canvases such as a split half', () => {
    const size = noticeFontSize(550, 680, widthOf(30));
    expect(widthOf(30)(size)).toBeLessThanOrEqual(550 * 0.9 + 1e-9);
  });
});
