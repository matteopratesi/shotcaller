// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  NO_INPUT,
  PLAYER_SPEED,
  PLAYER_SIZE,
  ROUND_MAP,
  createState,
  startRoundOn,
  step,
  squareOverlapsRect,
  type GameState,
} from '../game';
import { botStep, createBotMemory, REPLANS_PER_SECOND } from './bot';
import { advise, type CallWord } from './caller';
import { gridFor, cellCenter, cellIndexAt, type Grid } from './grid';
import { WALL_RANGE, findRoute, heading, stepDirection, unblockDirection } from './route';
import { walk } from './sim';

const DT = 1 / 60;
/** Beyond this distance from a patrol line the route has no reason to leave the middle of a corridor. */
const DRONE_NEAR = 200;
const NONE = [false, false, false];

function withPlayer(x: number, y: number, cores: boolean[] = [false, false, false]): GameState {
  return { ...startRoundOn(ROUND_MAP), x, y, cores };
}

describe('grid', () => {
  it('keeps free cells away from walls with room for the player', () => {
    let free = 0;
    for (let i = 0; i < gridFor(ROUND_MAP).free.length; i++) {
      if (gridFor(ROUND_MAP).free[i] !== 1) continue;
      free++;
      const c = cellCenter(gridFor(ROUND_MAP), i);
      for (const wall of ROUND_MAP.walls) {
        expect(squareOverlapsRect(c.x, c.y, PLAYER_SIZE, wall)).toBe(false);
      }
    }
    expect(free).toBeGreaterThan(1000);
  });

  it('has cells touching each core', () => {
    for (let core = 0; core < ROUND_MAP.cores.length; core++) {
      expect(gridFor(ROUND_MAP).coreAt.includes(core)).toBe(true);
    }
  });
});

describe('route', () => {
  it('avoids the walls and moves between adjacent free cells', () => {
    const route = findRoute(gridFor(ROUND_MAP), ROUND_MAP.playerStart.x, ROUND_MAP.playerStart.y, NONE);
    expect(route).not.toBeNull();
    const cells = route?.cells ?? [];
    expect(cells.length).toBeGreaterThan(10);
    cells.forEach((cell, i) => {
      expect(gridFor(ROUND_MAP).free[cell]).toBe(1);
      const prev = cells[i - 1];
      if (prev !== undefined) expect(Math.abs(cell - prev) === 1 || Math.abs(cell - prev) === gridFor(ROUND_MAP).cols).toBe(true);
    });
  });

  it('reaches every core from every reachable point', () => {
    const start = findRoute(gridFor(ROUND_MAP), ROUND_MAP.playerStart.x, ROUND_MAP.playerStart.y, NONE);
    expect(start).not.toBeNull();
    let checked = 0;
    for (let i = 0; i < gridFor(ROUND_MAP).free.length; i += 37) {
      if (gridFor(ROUND_MAP).free[i] !== 1) continue;
      const c = cellCenter(gridFor(ROUND_MAP), i);
      for (let core = 0; core < ROUND_MAP.cores.length; core++) {
        const taken = ROUND_MAP.cores.map((_, k) => k !== core);
        const route = findRoute(gridFor(ROUND_MAP), c.x, c.y, taken);
        expect(route?.core).toBe(core);
        const last = route?.cells[route.cells.length - 1];
        expect(last === undefined ? -1 : gridFor(ROUND_MAP).coreAt[last]).toBe(core);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('picks the core that is cheapest by path, not as the crow flies', () => {
    // Core 2 (420, 500) is close in a straight line from here but behind a wall.
    const state = withPlayer(1000, 600, [false, false, false]);
    const route = findRoute(gridFor(ROUND_MAP), state.x, state.y, state.cores);
    expect(route).not.toBeNull();
    const startCell = route?.cells[0] ?? 0;
    // Whatever it picks, no other core may have a cheaper route.
    for (let core = 0; core < ROUND_MAP.cores.length; core++) {
      const only = findRoute(gridFor(ROUND_MAP), state.x, state.y, ROUND_MAP.cores.map((_, k) => k !== core));
      expect(only?.field[startCell] ?? Infinity).toBeGreaterThanOrEqual((route?.field[startCell] ?? 0) - 1e-6);
    }
  });

  it('runs down the middle of corridors wider than the player', () => {
    const grid = gridFor(ROUND_MAP);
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
        // Near a drone's patrol the route may leave the middle on purpose.
        const awayFromDrones = (grid.droneDistance[cell] ?? Infinity) > DRONE_NEAR;
        if (best > PLAYER_SIZE && awayFromDrones) {
          checked++;
          expect(mine).toBeGreaterThanOrEqual(Math.min(best, WALL_RANGE) * 0.8);
        }
      });
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('skips cores already taken and gives no route when all are taken', () => {
    const state = withPlayer(80, 80, [true, true, false]);
    expect(findRoute(gridFor(ROUND_MAP), state.x, state.y, state.cores)?.core).toBe(2);
    expect(findRoute(gridFor(ROUND_MAP), state.x, state.y, [true, true, true])).toBeNull();
  });

  it('gives a direction that matches the first step of the route', () => {
    for (const [x, y] of [
      [80, 80],
      [500, 745],
      [1000, 300],
      [700, 200],
    ] as const) {
      const route = findRoute(gridFor(ROUND_MAP), x, y, NONE);
      expect(route).not.toBeNull();
      if (route === null) continue;
      const h = heading(gridFor(ROUND_MAP), route, x, y);
      const here = route.cells.lastIndexOf(cellIndexAt(gridFor(ROUND_MAP), x, y));
      const from = route.cells[here];
      const to = route.cells[here + 1];
      if (h === null || from === undefined || to === undefined) continue;
      expect(h.step).toBe(stepDirection(gridFor(ROUND_MAP), from, to));
      const delta = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[h.step];
      const a = cellCenter(gridFor(ROUND_MAP), from);
      const b = cellCenter(gridFor(ROUND_MAP), to);
      expect(Math.sign(b.x - a.x)).toBe(delta[0]);
      expect(Math.sign(b.y - a.y)).toBe(delta[1]);
    }
  });
});

describe('caller', () => {
  /** The player goes left along the top band; drone 2 comes up from (480, 360) towards its point 0, across the way. */
  function crossingScenario(): GameState {
    // The player is at (800, 150) going left; drone 2 comes up from (480, 360) towards its point 0, across the way.
    const base = withPlayer(800, 150);
    return { ...base, drones: base.drones.map((d, i) => (i === 2 ? { x: 480, y: 360, target: 0 } : { x: -5000, y: -5000, target: 0 })) };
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
    // The first wait is for the drone: `go` follows it once the drone has passed.
    expect(words.indexOf('go')).toBeGreaterThan(firstWait);
    expect(words.slice(firstWait, words.indexOf('go')).every((w) => w === 'wait')).toBe(true);
  });

  it('does not say wait when no drone is near', () => {
    const state = withPlayer(80, 80);
    const route = findRoute(gridFor(ROUND_MAP), state.x, state.y, state.cores);
    expect(route).not.toBeNull();
    if (route === null) return;
    const advice = advise(state, gridFor(ROUND_MAP), route, { waiting: false, suppressWait: false });
    expect(advice?.word).toBe('right');
  });

  it('gives the same advice for the same state', () => {
    const state = crossingScenario();
    const route = findRoute(gridFor(ROUND_MAP), state.x, state.y, state.cores);
    if (route === null) throw new Error('no route');
    const context = { waiting: false, suppressWait: false };
    const first = advise(state, gridFor(ROUND_MAP), route, context);
    for (let i = 0; i < 5; i++) expect(advise(state, gridFor(ROUND_MAP), route, context)).toEqual(first);
    const a = botStep(createBotMemory(), state, DT);
    const b = botStep(createBotMemory(), state, DT);
    expect(a).toEqual(b);
  });
});

describe('bot', () => {
  it('presses nothing outside the playing phase', () => {
    const bot = botStep(createBotMemory(), createState(), DT);
    expect(bot.input).toEqual(NO_INPUT);
    expect(bot.advice).toBeNull();
  });

  it('searches at most 6 times per second, plus once per core taken', () => {
    let state = startRoundOn(ROUND_MAP);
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
    let state = startRoundOn(ROUND_MAP);
    let memory = createBotMemory();
    for (let i = 0; i < 40 * 60 && state.phase === 'playing' && !state.cores.some(Boolean); i++) {
      const bot = botStep(memory, state, DT);
      memory = bot.memory;
      state = step(state, bot.input, DT);
    }
    expect(state.cores.some(Boolean)).toBe(true);
  });

describe('stepDirection', () => {
  it('tells horizontal from vertical steps by row and column, also in a grid of one column', () => {
    const column = { cols: 1, rows: 5 } as unknown as Grid;
    expect(stepDirection(column, 1, 2)).toBe('down');
    expect(stepDirection(column, 2, 1)).toBe('up');
    const wide = { cols: 4, rows: 4 } as unknown as Grid;
    expect(stepDirection(wide, 5, 6)).toBe('right');
    expect(stepDirection(wide, 6, 5)).toBe('left');
    expect(stepDirection(wide, 5, 9)).toBe('down');
    expect(stepDirection(wide, 9, 5)).toBe('up');
  });
});
});

describe('unblockDirection', () => {
  it('skips a way that a wall closes from where the player really stands', () => {
    const grid = gridFor(ROUND_MAP);
    const route = findRoute(grid, ROUND_MAP.playerStart.x, ROUND_MAP.playerStart.y, NONE);
    expect(route).not.toBeNull();
    if (route === null) return;
    // Leaning on a corner: the neighbor cell to the left is closer, but a wall stops the player.
    const x = 941;
    const y = 116;
    const closed = walk(ROUND_MAP, { x, y }, 'left', 7 / PLAYER_SPEED);
    expect(Math.hypot(closed.x - x, closed.y - y)).toBeLessThan(6.9);
    const dir = unblockDirection(grid, route, x, y);
    expect(dir).not.toBeNull();
    if (dir === null) return;
    const moved = walk(ROUND_MAP, { x, y }, dir, 7 / PLAYER_SPEED);
    expect(Math.hypot(moved.x - x, moved.y - y)).toBeGreaterThanOrEqual(6.9);
  });
});
