// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { COLORS, contrastRatio } from './palette';

const atLeast = (a: string, b: string, min: number): void => {
  expect(contrastRatio(a, b)).toBeGreaterThanOrEqual(min);
};

describe('contrastRatio', () => {
  it('is 21 between white and black and 1 between equal colours', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#1b2133', '#1b2133')).toBeCloseTo(1, 5);
  });
});

describe('detail shades', () => {
  it('are in the palette', () => {
    expect(COLORS.playerShade).toBe('#e0b52e');
    expect(COLORS.droneShade).toBe('#d93a4a');
  });
});

describe('palette contrast', () => {
  it('walls read against the floor', () => atLeast(COLORS.wall, COLORS.floor, 3));
  it('core, drone and player read against the floor', () => {
    for (const k of ['core', 'drone', 'player'] as const) atLeast(COLORS[k], COLORS.floor, 3);
  });
  it('player and core read against the walls', () => {
    atLeast(COLORS.player, COLORS.wall, 3);
    atLeast(COLORS.core, COLORS.wall, 3);
  });
  it('the drone outline reads against the walls', () => atLeast(COLORS.background, COLORS.wall, 3));
  it('texts read against the background', () => {
    for (const k of ['white', 'text', 'textSoft'] as const) atLeast(COLORS[k], COLORS.background, 4.5);
  });
  it('core, drone and player read against the background', () => {
    for (const k of ['core', 'drone', 'player'] as const) atLeast(COLORS[k], COLORS.background, 3);
  });
});
