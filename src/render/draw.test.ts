// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { ROUND_MAP, createState } from '../game';
import { renderCoach } from './coach';
import { drawNaming } from './naming';
import { COACH_SELECT, SELECT_HELP, TITLE_PROMPT, drawSoundLine, fitView, hudBand, drawPlayer, drawWorld, hudLayout, render, selectCount } from './draw';

/** A canvas context that records the text drawn on it. */
function recorder(): { c: CanvasRenderingContext2D; texts: string[] } {
  const texts: string[] = [];
  const c = new Proxy({} as Record<string, unknown>, {
    get: (target, key) => {
      if (key === 'fillText') return (value: string) => texts.push(value);
      if (key === 'measureText') return (value: string) => ({ width: value.length * 10 });
      if (typeof key === 'string' && key in target) return target[key];
      return () => undefined;
    },
    set: (target, key, value) => {
      target[String(key)] = value;
      return true;
    },
  });
  return { c: c as unknown as CanvasRenderingContext2D, texts };
}

function counter(): { c: CanvasRenderingContext2D; calls: Record<string, number> } {
  const calls: Record<string, number> = {};
  const c = new Proxy({} as Record<string, unknown>, {
    get: (target, key) => {
      if (key === 'measureText') return (value: string) => ({ width: value.length * 10 });
      if (typeof key === 'string' && key in target) return target[key];
      return () => {
        calls[String(key)] = (calls[String(key)] ?? 0) + 1;
      };
    },
    set: (target, key, value) => {
      target[String(key)] = value;
      return true;
    },
  });
  return { c: c as unknown as CanvasRenderingContext2D, calls };
}

describe('accessible shapes', () => {
  const view = { scale: 10, ox: 0, oy: 0 };
  it('draws the player at every invulnerable moment', () => {
    for (let i = 0; i < 20; i++) {
      const { c, calls } = counter();
      drawPlayer(c, { ...createState(1), invulnerableLeft: 0.05 + i * 0.1 }, view);
      expect(calls.fillRect).toBeGreaterThan(0);
    }
  });
  it('draws drones as discs and cores without arcs', () => {
    const { c, calls } = counter();
    drawWorld(c, createState(1, 'hard'), view);
    expect(calls.arc).toBe(4);
  });
  it('keeps the naming cursor steady', () => {
    for (const idle of [0, 0.6, 1.2]) {
      const { c, texts } = recorder();
      drawNaming(c, { mode: 'solo', stage: 'player', text: 'AB', player: '', coach: '', idle } as never, null, true, 800, 600, true);
      expect(texts.some((t) => t.endsWith('_'))).toBe(true);
    }
  });
});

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

describe('level choice screen', () => {
  const selecting = { ...createState(3), phase: 'select' as const };

  it('shows the four levels, the help line and the count', () => {
    const { c, texts } = recorder();
    render(c, { ...selecting, phaseTime: 1.2 }, 1600, 900);
    expect(texts).toContain(SELECT_HELP);
    expect(texts).toContain('EASY');
    expect(texts).toContain('DEATH MODE');
    expect(texts).toContain('4');
    expect(texts).not.toContain(TITLE_PROMPT);
  });

  it('counts from 5 to 1', () => {
    expect(selectCount({ phaseTime: 0 })).toBe(5);
    expect(selectCount({ phaseTime: 4.9 })).toBe(1);
  });

  it('tells the coach who is choosing', () => {
    const { c, texts } = recorder();
    renderCoach(c, selecting, [], 1600, 900);
    expect(texts).toContain(COACH_SELECT);
    expect(texts).toContain('5');
  });
});

describe('drawSoundLine', () => {
  it('says whether the sound is on or off', () => {
    const on = recorder();
    drawSoundLine(on.c, true, 1000, 600);
    expect(on.texts).toEqual(['Sound on · M']);
    const off = recorder();
    drawSoundLine(off.c, false, 1000, 600);
    expect(off.texts).toEqual(['Sound off · M']);
  });
});
