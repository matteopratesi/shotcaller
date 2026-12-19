// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { ROUND_MAP } from '../game';
import { fitView, hudBand, hudLayout } from './draw';

const VIEWS: readonly (readonly [number, number])[] = [
  [1600, 900],
  [1280, 1024],
  [800, 900],
];

describe('HUD band', () => {
  it('is 9% of the view height', () => {
    expect(hudBand(900)).toBeCloseTo(81, 6);
  });

  for (const [w, h] of VIEWS) {
    describe(`${w}x${h}`, () => {
      const band = hudBand(h);
      const view = fitView(ROUND_MAP, w, h, band);

      it('starts the map below the band and keeps it inside the view', () => {
        expect(view.oy).toBeGreaterThanOrEqual(band - 1e-9);
        expect(view.ox).toBeGreaterThanOrEqual(-1e-9);
        expect(view.ox + ROUND_MAP.width * view.scale).toBeLessThanOrEqual(w + 1e-9);
        expect(view.oy + ROUND_MAP.height * view.scale).toBeLessThanOrEqual(h + 1e-9);
      });

      it('centers the map in the space under the band', () => {
        const below = h - (view.oy + ROUND_MAP.height * view.scale);
        expect(view.oy - band).toBeCloseTo(below, 6);
      });

      it('keeps the HUD text inside the band', () => {
        const l = hudLayout(w, h);
        for (const size of [l.time, l.side]) {
          expect(l.y - size / 2).toBeGreaterThanOrEqual(0);
          expect(l.y + size / 2).toBeLessThanOrEqual(band);
        }
        expect(l.margin + l.sideWidth).toBeLessThan(w / 2);
      });
    });
  }

  it('is unchanged without a band', () => {
    const view = fitView(ROUND_MAP, 1600, 900);
    expect(view.oy).toBeCloseTo((900 - ROUND_MAP.height * view.scale) / 2, 6);
  });
});
