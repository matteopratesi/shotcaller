// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  NO_INPUT,
  PLAYER_SIZE,
  ROUND_MAP,
  createState,
  startRound,
  step,
  squareOverlapsRect,
  type GameState,
} from '../game';
import { botStep, createBotMemory, REPLANS_PER_SECOND } from './bot';
import { advise, holdWord, EMPTY_HOLD, MIN_WORD_SECONDS, type CallWord } from './caller';
import { ROUND_GRID, cellCenter, cellIndexAt } from './grid';
import { WALL_RANGE, findRoute, heading, stepDirection } from './route';

const DT = 1 / 60;
const NONE = [false, false, false];

function withPlayer(x: number, y: number, cores: boolean[] = [false, false, false]): GameState {
  return { ...startRound(), x, y, cores };
}

describe('grid', () => {
  it('keeps free cells away from walls with room for the player', () => {
    let free = 0;
    for (let i = 0; i < ROUND_GRID.free.length; i++) {
      if (ROUND_GRID.free[i] !== 1) continue;
      free++;
      const c = cellCenter(ROUND_GRID, i);
      for (const wall of ROUND_MAP.walls) {
        expect(squareOverlapsRect(c.x, c.y, PLAYER_SIZE, wall)).toBe(false);
      }
    }
    expect(free).toBeGreaterThan(1000);
  });

  it('has cells touching each core', () => {
    for (let core = 0; core < ROUND_MAP.cores.length; core++) {
      expect(ROUND_GRID.coreAt.includes(core)).toBe(true);
    }
  });
});

describe('route', () => {
  it('avoids the walls and moves between adjacent free cells', () => {
    const route = findRoute(ROUND_GRID, ROUND_MAP.playerStart.x, ROUND_MAP.playerStart.y, NONE);
    expect(route).not.toBeNull();
    const cells = route?.cells ?? [];
    expect(cells.length).toBeGreaterThan(10);
    cells.forEach((cell, i) => {
      expect(ROUND_GRID.free[cell]).toBe(1);
      const prev = cells[i - 1];
      if (prev !== undefined) expect(Math.abs(cell - prev) === 1 || Math.abs(cell - prev) === ROUND_GRID.cols).toBe(true);
    });
  });

  it('reaches every core from every reachable point', () => {
    const start = findRoute(ROUND_GRID, ROUND_MAP.playerStart.x, ROUND_MAP.playerStart.y, NONE);
    expect(start).not.toBeNull();
    let checked = 0;
    for (let i = 0; i < ROUND_GRID.free.length; i += 37) {
      if (ROUND_GRID.free[i] !== 1) continue;
      const c = cellCenter(ROUND_GRID, i);
      for (let core = 0; core < ROUND_MAP.cores.length; core++) {
        const taken = ROUND_MAP.cores.map((_, k) => k !== core);
        const route = findRoute(ROUND_GRID, c.x, c.y, taken);
        expect(route?.core).toBe(core);
        const last = route?.cells[route.cells.length - 1];
        expect(last === undefined ? -1 : ROUND_GRID.coreAt[last]).toBe(core);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('picks the core that is cheapest by path, not as the crow flies', () => {
    // Core 2 (420, 500) is close in a straight line from here but behind a wall.
    const state = withPlayer(1000, 600, [false, false, false]);
    const route = findRoute(ROUND_GRID, state.x, state.y, state.cores);
    expect(route).not.toBeNull();
    const startCell = route?.cells[0] ?? 0;
    // Whatever it picks, no other core may have a cheaper route.
    for (let core = 0; core < ROUND_MAP.cores.length; core++) {
      const only = findRoute(ROUND_GRID, state.x, state.y, ROUND_MAP.cores.map((_, k) => k !== core));
      expect(only?.field[startCell] ?? Infinity).toBeGreaterThanOrEqual((route?.field[startCell] ?? 0) - 1e-6);
    }
  });

  it('runs down the middle of corridors wider than the player', () => {
    const grid = ROUND_GRID;
    const reach = 150;
    let checked = 0;
    for (const [x, y] of [
      [80, 80],
      [500, 745],
      [1000, 300],
      [700, 200],
      [100, 560],
    ] as const) {
      const route = findRoute(grid, x, y, NONE);
      expect(route).not.toBeNull();
      const cells = route?.cells ?? [];
      cells.forEach((cell, i) => {
        // Only well inside straight stretches (6 cells either side), where "across" is well defined.
        const back = cells[i - 6];
        const forward = cells[i + 6];
        if (back === undefined || forward === undefined) return;
        const horizontal = forward - cell === 6 && cell - back === 6;
        const vertical = forward - cell === 6 * grid.cols && cell - back === 6 * grid.cols;
        if (!horizontal && !vertical) return;
        const across = horizontal ? grid.cols : 1;
        // The best clearance anywhere on the line across the corridor, up to `reach`.
        let best = 0;
        for (const sign of [1, -1]) {
          for (let k = 0; k * grid.cellSize <= reach; k++) {
            const c = cell + sign * k * across;
            if (c < 0 || c >= grid.free.length || grid.free[c] !== 1) break;
            best = Math.max(best, grid.wallDistance[c] ?? 0);
          }
        }
        const mine = grid.wallDistance[cell] ?? 0;
        if (best > PLAYER_SIZE) {
          checked++;
          expect(mine).toBeGreaterThanOrEqual(Math.min(best, WALL_RANGE) * 0.8);
        }
      });
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('skips cores already taken and gives no route when all are taken', () => {
    const state = withPlayer(80, 80, [true, true, false]);
    expect(findRoute(ROUND_GRID, state.x, state.y, state.cores)?.core).toBe(2);
    expect(findRoute(ROUND_GRID, state.x, state.y, [true, true, true])).toBeNull();
  });

  it('gives a direction that matches the first step of the route', () => {
    for (const [x, y] of [
      [80, 80],
      [500, 745],
      [1000, 300],
      [700, 200],
    ] as const) {
      const route = findRoute(ROUND_GRID, x, y, NONE);
      expect(route).not.toBeNull();
      if (route === null) continue;
      const h = heading(ROUND_GRID, route, x, y);
      const here = route.cells.lastIndexOf(cellIndexAt(ROUND_GRID, x, y));
      const from = route.cells[here];
      const to = route.cells[here + 1];
      if (h === null || from === undefined || to === undefined) continue;
      expect(h.step).toBe(stepDirection(ROUND_GRID, from, to));
      const delta = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[h.step];
      const a = cellCenter(ROUND_GRID, from);
      const b = cellCenter(ROUND_GRID, to);
      expect(Math.sign(b.x - a.x)).toBe(delta[0]);
      expect(Math.sign(b.y - a.y)).toBe(delta[1]);
    }
  });
});

describe('caller', () => {
  /** Player waiting in the right strip, with the vertical drone about to sweep the way to the door. */
  function crossingScenario(): GameState {
    const base = withPlayer(955, 305, [true, true, false]);
    return { ...base, drones: base.drones.map((d, i) => (i === 1 ? { x: 1000, y: 250, target: 1 } : d)) };
  }

  it('says wait when a drone is about to cross the route, then go once it has passed', () => {
    let state = crossingScenario();
    let memory = createBotMemory();
    const words: (CallWord | null)[] = [];
    for (let i = 0; i < 900 && state.phase === 'playing'; i++) {
      const bot = botStep(memory, state, DT);
      memory = bot.memory;
      words.push(bot.advice);
      state = step(state, bot.input, DT);
    }
    const firstWait = words.indexOf('wait');
    expect(firstWait).toBeGreaterThanOrEqual(0);
    const lastWait = words.lastIndexOf('wait');
    expect(words.slice(lastWait + 1).includes('go')).toBe(true);
    expect(words.indexOf('go')).toBeGreaterThan(firstWait);
  });

  it('does not say wait when no drone is near', () => {
    const state = withPlayer(80, 80);
    const route = findRoute(ROUND_GRID, state.x, state.y, state.cores);
    expect(route).not.toBeNull();
    if (route === null) return;
    const advice = advise(state, ROUND_GRID, route, { waiting: false, suppressWait: false });
    expect(advice?.word).toBe('right');
  });

  it('gives the same advice for the same state', () => {
    const state = crossingScenario();
    const route = findRoute(ROUND_GRID, state.x, state.y, state.cores);
    if (route === null) throw new Error('no route');
    const context = { waiting: false, suppressWait: false };
    const first = advise(state, ROUND_GRID, route, context);
    for (let i = 0; i < 5; i++) expect(advise(state, ROUND_GRID, route, context)).toEqual(first);
    const a = botStep(createBotMemory(), state, DT);
    const b = botStep(createBotMemory(), state, DT);
    expect(a).toEqual(b);
  });

  it('keeps every word on screen for at least half a second', () => {
    let hold = EMPTY_HOLD;
    const shown: { word: CallWord | null; at: number }[] = [];
    const script: CallWord[] = ['left', 'wait', 'go'];
    for (let i = 0; i < 180; i++) {
      // The caller changes its mind every 20 steps.
      const said = script[Math.floor(i / 20) % script.length] ?? 'left';
      hold = holdWord(hold, said, DT);
      if (shown[shown.length - 1]?.word !== hold.word) shown.push({ word: hold.word, at: i * DT });
    }
    for (let i = 1; i + 1 < shown.length; i++) {
      const a = shown[i];
      const b = shown[i + 1];
      if (a === undefined || b === undefined) continue;
      expect(b.at - a.at).toBeGreaterThanOrEqual(MIN_WORD_SECONDS - 1e-6);
    }
    expect(shown.map((s) => s.word)).toContain('go');
  });
});

describe('bot', () => {
  it('presses nothing outside the playing phase', () => {
    const bot = botStep(createBotMemory(), createState(), DT);
    expect(bot.input).toEqual(NO_INPUT);
    expect(bot.advice).toBeNull();
  });

  it('searches at most 6 times per second, plus once per core taken', () => {
    let state = startRound();
    let memory = createBotMemory();
    let seconds = 0;
    let coresTakenSoFar = 0;
    for (let i = 0; i < 20 * 60 && state.phase === 'playing'; i++) {
      const bot = botStep(memory, state, DT);
      memory = bot.memory;
      state = step(state, bot.input, DT);
      seconds += DT;
      coresTakenSoFar = state.cores.filter(Boolean).length;
    }
    expect(memory.replans).toBeLessThanOrEqual(Math.ceil(seconds * REPLANS_PER_SECOND) + coresTakenSoFar + 1);
    expect(memory.replans).toBeGreaterThan(1);
  });

  it('collects the first core on its own', () => {
    let state = startRound();
    let memory = createBotMemory();
    for (let i = 0; i < 40 * 60 && state.phase === 'playing' && !state.cores.some(Boolean); i++) {
      const bot = botStep(memory, state, DT);
      memory = bot.memory;
      state = step(state, bot.input, DT);
    }
    expect(state.cores.some(Boolean)).toBe(true);
  });
});
