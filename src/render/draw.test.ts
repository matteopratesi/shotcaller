// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';

const sprites = vi.hoisted(() => ({ bugs: 0, batteries: 0, angles: [] as number[] }));
vi.mock('./sprites', async (importOriginal) => {
  const real = await importOriginal<typeof import('./sprites')>();
  return {
    ...real,
    drawBug: (...args: Parameters<typeof real.drawBug>) => {
      sprites.bugs++;
      sprites.angles.push(args[4]);
      real.drawBug(...args);
    },
    drawBattery: (...args: Parameters<typeof real.drawBattery>) => {
      sprites.batteries++;
      real.drawBattery(...args);
    },
  };
});
import { PLAYER_SIZE, ROUND_MAP, createState } from '../game';
import { renderCoach } from './coach';
import { drawNaming } from './naming';
import { COACH_SELECT, SELECT_HELP, TITLE_PROMPT, drawSoundLine, fitView, followView, MIN_PLAYER_CSS_PX, hudBand, drawPlayer, bugAngle, drawWorld, hudLayout, render, selectCount } from './draw';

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

function rotations(): { c: CanvasRenderingContext2D } {
  sprites.angles = [];
  return counter();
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
  it('draws a bug for every drone and a battery for every core not taken', () => {
    const state = createState(1, 'hard');
    const taken = { ...state, cores: state.cores.map((_, i) => i === 0) };
    for (const [st, batteries] of [
      [state, state.cores.length],
      [taken, state.cores.length - 1],
    ] as const) {
      sprites.bugs = 0;
      sprites.batteries = 0;
      drawWorld(counter().c, st, view);
      expect(sprites.bugs).toBe(st.drones.length);
      expect(sprites.batteries).toBe(batteries);
    }
  });
  it('turns the bug towards its path point', () => {
    const state = createState(1, 'hard');
    const drone = state.drones[0]!;
    const point = state.map.dronePaths[0]![drone.target]!;
    expect(bugAngle(state, 0)).toBeCloseTo(Math.atan2(point.y - drone.y, point.x - drone.x), 9);
    const same = { ...state, drones: [{ ...drone, x: point.x, y: point.y }, ...state.drones.slice(1)] };
    expect(bugAngle(same, 0)).toBe(0);
    const { c } = rotations();
    drawWorld(c, same, view);
    expect(sprites.angles[0]).toBe(0);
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

      it('fits the longest coach HUD text in the side width', () => {
        let font = 0;
        const rights: number[] = [];
        let left = 0;
        const c = new Proxy({} as Record<string, unknown>, {
          get: (t, k) => {
            if (k === 'measureText') return (v: string) => ({ width: v.length * font * 0.6 });
            if (k === 'fillText') return (v: string, x: number) => {
              if (v.startsWith('Batteries')) left = x;
              if (v.startsWith('Score')) rights.push(x + v.length * font * 0.6);
            };
            if (typeof k === 'string' && k in t) return t[k];
            return () => undefined;
          },
          set: (t, k, v) => {
            if (k === 'font') font = parseFloat(String(v).replace('bold ', ''));
            t[String(k)] = v;
            return true;
          },
        });
        renderCoach(c as unknown as CanvasRenderingContext2D, { ...createState(1), phase: 'playing' as const }, [], w, h);
        const l = hudLayout(w, h);
        expect(left).toBeGreaterThanOrEqual(l.margin - 1e-6);
        expect(rights[0]!).toBeLessThanOrEqual(l.margin + l.sideWidth + 1e-6);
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

describe('followView', () => {
  const map = ROUND_MAP;
  const minScale = (dpr: number): number => (MIN_PLAYER_CSS_PX * dpr) / PLAYER_SIZE;

  it('equals fitView on desktop screens', () => {
    for (const [w, h] of [[1920, 1080], [1280, 720]] as const) {
      const top = hudBand(h);
      expect(followView(map, map.width / 2, map.height / 2, w, h, top, minScale(1))).toEqual(fitView(map, w, h, top));
      expect(followView(map, 10, 10, w, h, top, minScale(1))).toEqual(fitView(map, w, h, top));
    }
  });

  it('keeps the robot at 20 CSS pixels on a 390x844 phone at dpr 3', () => {
    const w = 390 * 3;
    const h = 844 * 3;
    const view = followView(map, map.width / 2, map.height / 2, w, h, hudBand(h), minScale(3));
    expect(view.scale).toBeCloseTo(minScale(3), 9);
    expect((PLAYER_SIZE * view.scale) / 3).toBeCloseTo(20, 9);
    expect(view.ox + (map.width / 2) * view.scale).toBeCloseTo(w / 2, 6);
  });

  it('stops at the map edges near a corner', () => {
    const w = map.width * minScale(3) * 0.4;
    const h = map.height * minScale(3) * 0.4;
    const view = followView(map, 0, 0, w, h, 0, minScale(3));
    expect(view.ox).toBeCloseTo(0, 9);
    expect(view.oy).toBeCloseTo(0, 9);
    const far = followView(map, map.width, map.height, w, h, 0, minScale(3));
    expect(far.ox).toBeCloseTo(w - map.width * far.scale, 9);
    expect(far.oy).toBeCloseTo(h - map.height * far.scale, 9);
  });

  it('centers the map on the axis where it fits', () => {
    const w = map.width * 2;
    const h = map.height / 2;
    const view = followView(map, 10, 10, w, h, 0, 1);
    expect(view.scale).toBe(1);
    expect(view.ox).toBeCloseTo((w - map.width) / 2, 9);
    expect(view.oy).toBeCloseTo(0, 9);
  });
});

describe('readable texts on a phone', () => {
  const w = 1170;
  const h = 2532;
  const dpr = 3;

  /** Records every text with the font size it was drawn at; a character is 0.5 em wide. */
  function sizes(): { c: CanvasRenderingContext2D; drawn: { value: string; size: number }[] } {
    const drawn: { value: string; size: number }[] = [];
    let size = 0;
    const c = new Proxy({} as Record<string, unknown>, {
      get: (_t, key) => {
        if (key === 'fillText') return (value: string) => drawn.push({ value, size });
        if (key === 'measureText') return (value: string) => ({ width: value.length * size * 0.5 });
        if (key === 'font') return `${size}px x`;
        return () => ({ addColorStop: () => undefined });
      },
      set: (_t, key, value) => {
        if (key === 'font') size = Number(/(\d+(?:\.\d+)?)px/.exec(String(value))?.[1]);
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    return { c, drawn };
  }

  function check(drawn: { value: string; size: number }[], skip: string[] = []): void {
    expect(drawn.length).toBeGreaterThan(0);
    for (const { value, size } of drawn) {
      if (skip.includes(value) || /^[0-9<>]+$/.test(value)) continue;
      const shrunk = value.length * size * 0.5 >= w * 0.92 - 1e-6;
      expect(size >= 14 * dpr - 1e-9 || shrunk, `${value} at ${size}`).toBe(true);
    }
  }

  const base = createState(3);
  for (const solo of [false, true]) {
    it(`title (solo ${solo}) and the sound line`, () => {
      const { c, drawn } = sizes();
      render(c, base, w, h, { solo, dpr });
      drawSoundLine(c, true, w, h, dpr);
      check(drawn, ['SHOTCALLER']);
    });
  }

  it('level choice, both wordings', () => {
    for (const touch of [false, true]) {
      const { c, drawn } = sizes();
      render(c, { ...base, phase: 'select' }, w, h, { dpr, touch });
      check(drawn);
    }
  });

  it('end screen', () => {
    for (const solo of [false, true]) {
      const { c, drawn } = sizes();
      render(c, { ...base, phase: 'end', phaseTime: 10 }, w, h, { solo, dpr });
      check(drawn);
    }
  });

  it('is unchanged at dpr 1 on a desktop canvas', () => {
    const { c, drawn } = sizes();
    render(c, base, 1920, 1080);
    expect(Math.min(...drawn.map((d) => d.size))).toBeGreaterThan(14);
  });

  it('says tap and drag on touch screens, click and arrows otherwise', () => {
    const touch = recorder();
    render(touch.c, { ...base, phase: 'select' }, 400, 800, { touch: true });
    expect(touch.texts).toContain('Drag ↑ ↓: level   Tap: play now');
    expect(touch.texts).not.toContain(SELECT_HELP);
    const mouse = recorder();
    render(mouse.c, { ...base, phase: 'select' }, 400, 800);
    expect(mouse.texts).toContain(SELECT_HELP);
  });
});
