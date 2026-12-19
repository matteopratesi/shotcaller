// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { startRound } from '../game';
import { ROUND_MAP } from '../game';
import { DEMO_PROMPT } from './caller';
import { fitView, levelColor, render } from './draw';
import { PANEL_MAX_SHARE, PANEL_MIN_CSS_PX, PANEL_SHARE, soloLayout } from './solo';

/** Fake measure: every character is 0.6 em wide. */
const measure = (value: string, size: number): number => value.length * size * 0.6;

const SIZES: ReadonlyArray<readonly [string, number, number, number]> = [
  ['wide', 1920, 600, 1],
  ['wide hidpi', 3840, 1200, 2],
  ['narrow', 320, 900, 1],
  ['almost square', 800, 760, 1],
  ['small hidpi', 700, 500, 2],
  ['very narrow', 300, 600, 1],
];

describe('soloLayout', () => {
  for (const [name, w, h, dpr] of SIZES) {
    describe(`${name} window`, () => {
      const layout = soloLayout(w, h, dpr, measure);

      it('fills the width with the map and the panel, without overlap', () => {
        expect(layout.map.x).toBe(0);
        expect(layout.panel.x).toBeCloseTo(layout.map.x + layout.map.width, 9);
        expect(layout.panel.x + layout.panel.width).toBeCloseTo(w, 9);
        expect(layout.map.height).toBe(h);
        expect(layout.panel.height).toBe(h);
      });

      it('keeps the panel at 22% of the width and at least 220 CSS px, but never over half the width', () => {
        expect(layout.panel.width).toBeGreaterThanOrEqual(Math.min(PANEL_MIN_CSS_PX * dpr, w * PANEL_MAX_SHARE) - 1e-9);
        expect(layout.panel.width).toBeGreaterThanOrEqual(w * PANEL_SHARE - 1e-9);
        expect(layout.panel.width).toBeLessThanOrEqual(w * PANEL_MAX_SHARE + 1e-9);
        expect(layout.map.width).toBeGreaterThanOrEqual(w / 2 - 1e-9);
      });

      it('fits every text in the panel width', () => {
        const t = layout.text;
        const lines: ReadonlyArray<readonly [string, number]> = [
          ['SOLO', t.label],
          ['88', t.timer],
          ['10/10', t.cores],
          ['DEATH MODE', t.level],
          ['RIGHT', t.word],
          ['DEMO', t.demoLabel],
          [DEMO_PROMPT, t.demoPrompt],
        ];
        for (const [value, size] of lines) {
          expect(size).toBeGreaterThan(0);
          expect(measure(value, size)).toBeLessThanOrEqual(layout.panel.width);
        }
        expect(t.icon).toBeLessThanOrEqual(layout.panel.width);
      });
    });
  }

  it('is exactly 22% on a wide window', () => {
    expect(soloLayout(1920, 600, 1, measure).panel.width).toBeCloseTo(422.4, 6);
  });
});

describe('level name', () => {
  it('uses the colour of the drones at death mode and the secondary colour elsewhere', () => {
    expect(levelColor(startRound('death', 1))).toBe('#ff4d5e');
    for (const level of ['easy', 'normal', 'hard'] as const) expect(levelColor(startRound(level, 1))).toBe('#8a91a5');
  });
});

describe('solo map', () => {
  it('starts at the top: the panel holds the HUD, so no band is reserved', () => {
    const rects: { color: string; y: number }[] = [];
    const style = { fill: '' };
    const c = new Proxy({} as Record<string, unknown>, {
      get: (_t, key) => {
        if (key === 'fillRect') return (_x: number, y: number) => rects.push({ color: style.fill, y });
        if (key === 'measureText') return () => ({ width: 10 });
        if (key === 'fillStyle') return style.fill;
        return () => ({ addColorStop: () => undefined });
      },
      set: (_t, key, value) => {
        if (key === 'fillStyle') style.fill = String(value);
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    render(c, startRound('normal', 1), 1600, 900, { solo: true, hud: false });
    const map = rects.find((r) => r.color === '#1b2133');
    const view = fitView(ROUND_MAP, 1600, 900, 0);
    expect(map?.y).toBeCloseTo(view.oy, 6);
    expect(map?.y).toBeCloseTo(0, 6);
  });
});
