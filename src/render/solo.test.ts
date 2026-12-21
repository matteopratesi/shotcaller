// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { startRound } from '../game';
import { ROUND_MAP } from '../game';
import { DEMO_PROMPT } from './caller';
import { fitView, levelColor, render } from './draw';
import { PANEL_MAX_SHARE, PANEL_MIN_CSS_PX, PANEL_SHARE, portraitWordBlock, soloLayout } from './solo';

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

      // The side panel is for landscape; portrait is covered by its own describe below.
      const side = h > w ? (): void => undefined : it;
      side('fills the width with the map and the panel, without overlap', () => {
        expect(layout.map.x).toBe(0);
        expect(layout.panel.x).toBeCloseTo(layout.map.x + layout.map.width, 9);
        expect(layout.panel.x + layout.panel.width).toBeCloseTo(w, 9);
        expect(layout.map.height).toBe(h);
        expect(layout.panel.height).toBe(h);
      });

      side('keeps the panel at 22% of the width and at least 220 CSS px, but never over half the width', () => {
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

describe('soloLayout in portrait', () => {
  const w = 1170;
  const h = 2532;
  const layout = soloLayout(w, h, 3, measure);

  it('puts the map on top at full width and the panel below, 30% high', () => {
    expect(layout.portrait).toBe(true);
    expect(layout.map).toEqual({ x: 0, y: 0, width: w, height: h - h * 0.3 });
    expect(layout.panel.x).toBe(0);
    expect(layout.panel.width).toBe(w);
    expect(layout.panel.height).toBeCloseTo(h * 0.3, 9);
    expect(layout.panel.y).toBeCloseTo(layout.map.height, 9);
  });

  it('keeps every text inside the width', () => {
    const t = layout.text;
    for (const [value, size] of [['SOLO', t.label], ['88', t.timer], ['10/10', t.cores], ['DEATH MODE', t.level]] as const) {
      expect(measure(value, size)).toBeLessThanOrEqual(w / 4);
    }
    for (const [value, size] of [['RIGHT', t.word], [DEMO_PROMPT, t.demoPrompt]] as const) {
      expect(measure(value, size)).toBeLessThanOrEqual(w * 0.9 + 1e-9);
    }
    expect(t.icon).toBeLessThanOrEqual(w);
  });

  it('keeps the side panel in landscape', () => {
    const l = soloLayout(1920, 600, 1, measure);
    expect(l.portrait).toBe(false);
    expect(l.panel.width).toBeCloseTo(422.4, 6);
    expect(l.map.height).toBe(600);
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

describe('portraitWordBlock', () => {
  const PHONES: ReadonlyArray<readonly [number, number, number]> = [
    [390, 844, 3],
    [320, 568, 2],
    [430, 932, 3],
  ];
  for (const [w, h, dpr] of PHONES) {
    const layout = soloLayout(w * dpr, h * dpr, dpr, measure);
    it(`keeps the block between the top row and DEMO at ${w}x${h} dpr ${dpr}`, () => {
      for (const icon of [true, false]) {
        const b = portraitWordBlock(layout, true, icon);
        expect(b.top).toBeGreaterThan(b.rowBottom);
        expect(b.bottom).toBeLessThan(b.demoTop);
      }
    });
    it(`leaves the block as before without the demo at ${w}x${h} dpr ${dpr}`, () => {
      const t = layout.text;
      const natural = t.icon * 1.2 + t.word;
      const b = portraitWordBlock(layout, false);
      expect(b.scale).toBe(1);
      expect(b.top).toBeCloseTo(layout.panel.height * 0.5 - natural / 2, 9);
      expect(b.bottom).toBeCloseTo(layout.panel.height * 0.5 + natural / 2, 9);
    });
  }
});
