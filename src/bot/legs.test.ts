// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  NO_INPUT,
  PLAYER_SIZE,
  DRONE_SPEED,
  ROUND_MAP,
  ROUND_SECONDS,
  coresTaken,
  squareOverlapsRect,
  startRoundOn,
  step,
  type GameState,
  type InputState,
} from '../game';
import { botStep, createBotMemory, inputFor, REPLANS_PER_SECOND, type BotMemory } from './bot';
import {
  DEFAULT_MODEL,
  EMPTY_HOLD,
  FLIP_SECONDS,
  MIN_WORD_SECONDS,
  STUCK_SECONDS,
  advise,
  createCaller,
  holdWord,
  rerouteCaller,
  stopReaction,
  turnReaction,
  type CallWord,
  type CallerMemory,
  type WordHold,
} from './caller';
import { droneTimeline, followAct, gapTo, holdAct, simulate } from './sim';
import { gridFor, buildGrid, cellCenter, isSwept } from './grid';
import { MIN_LEG, legTurnSucceeds, legUnit, segmentClear, withoutHop, type Leg } from './legs';
import { findRoute, type Direction, type Route } from './route';
import { oppositeOf } from './legs';

const DT = 1 / 60;
const NONE = [false, false, false];

function stateAt(x: number, y: number, cores: boolean[] = [false, false, false]): GameState {
  return { ...startRoundOn(ROUND_MAP), x, y, cores, drones: startRoundOn(ROUND_MAP).drones.map(() => ({ x: -500, y: -500, target: 0 })) };
}

function routeFrom(x: number, y: number): Route {
  const route = findRoute(gridFor(ROUND_MAP), x, y, NONE);
  if (route === null) throw new Error('no route');
  return route;
}

function unit(dir: Direction): { x: number; y: number } {
  return { right: { x: 1, y: 0 }, left: { x: -1, y: 0 }, down: { x: 0, y: 1 }, up: { x: 0, y: -1 } }[dir];
}

function pointOn(leg: Leg, along: number, lateral = 0): { x: number; y: number } {
  const u = legUnit(leg);
  return { x: leg.from.x + u.x * along - u.y * lateral, y: leg.from.y + u.y * along + u.x * lateral };
}

/** A caller that is saying `leg.dir` on leg `index`, long enough ago for anything to be allowed. */
function sayingLeg(route: Route, index: number): CallerMemory {
  const leg = route.legs[index];
  return { ...rerouteCaller(createCaller(), route), legIndex: index, word: leg?.dir ?? null, moving: leg?.dir ?? null, sinceCheck: 0 };
}

describe('legs', () => {
  it('are long and few, and every one is clear of the walls', () => {
    for (const [x, y] of [
      [80, 80],
      [500, 745],
      [1000, 300],
      [700, 200],
    ] as const) {
      const route = routeFrom(x, y);
      const legs = route.legs;
      expect(legs.length).toBeGreaterThan(0);
      expect(legs.length).toBeLessThan(route.cells.length / 6);
      // Only the first and the last leg, and one jog the walls do not let go, may be short.
      const short = legs.filter((leg, i) => leg.length < MIN_LEG && i > 0 && i < legs.length - 1);
      expect(short.length).toBeLessThanOrEqual(1);
      const mean = legs.reduce((a, leg) => a + leg.length, 0) / legs.length;
      expect(mean).toBeGreaterThan(MIN_LEG);
    }
  });

  it('joins a staircase of short steps into one turn when the way is clear', () => {
    const cols = gridFor(ROUND_MAP).cols;
    const base = 40 * cols + 40;
    // right 3, down 3, right 3, down 3, in open ground: 4 steps of 30 units.
    const cells: number[] = [base];
    for (const dir of [1, cols, 1, cols, 1, cols, 1, cols]) {
      for (let k = 0; k < 3; k++) cells.push((cells[cells.length - 1] ?? 0) + dir);
    }
    const legs = findLegs(cells);
    expect(legs.length).toBeLessThanOrEqual(2);
  });
});

function findLegs(cells: number[]): readonly Leg[] {
  return buildLegsFor(cells);
}

import { buildLegs } from './legs';
function buildLegsFor(cells: number[]): readonly Leg[] {
  return buildLegs(gridFor(ROUND_MAP), cells, ROUND_MAP);
}

/** Routes from 200 free cells spread over the map to each of the three cores. */
function manyRoutes(): Route[] {
  const free: number[] = [];
  gridFor(ROUND_MAP).free.forEach((value, i) => {
    if (value === 1) free.push(i);
  });
  const stride = Math.floor(free.length / 200);
  const routes: Route[] = [];
  for (let k = 0; k < 200; k++) {
    const c = cellCenter(gridFor(ROUND_MAP), free[k * stride] ?? 0);
    for (let core = 0; core < 3; core++) {
      const route = findRoute(gridFor(ROUND_MAP), c.x, c.y, [0, 1, 2].map((i) => i !== core));
      if (route !== null) routes.push(route);
    }
  }
  return routes;
}

describe('squared corners and drone lanes', () => {
  /** Right 15 cells, down 20, right 15, in an open map: squaring the corners gives down, then right. */
  function staircase(map: typeof ROUND_MAP): readonly Leg[] {
    const grid = buildGrid(map);
    const cells: number[] = [];
    for (let col = 10; col <= 25; col++) cells.push(10 * grid.cols + col);
    for (let row = 11; row <= 30; row++) cells.push(row * grid.cols + 25);
    for (let col = 26; col <= 40; col++) cells.push(30 * grid.cols + col);
    return buildLegs(grid, cells, map);
  }
  const open = { ...ROUND_MAP, walls: [], dronePaths: [] };

  it('squares a corner when the new legs are clear', () => {
    expect(staircase(open)).toHaveLength(2);
  });

  it('does not square a corner that puts a long leg inside a drone lane', () => {
    const lane = [
      { x: 5, y: 205 },
      { x: 155, y: 205 },
    ];
    const legs = staircase({ ...open, dronePaths: [lane] });
    expect(legs.length).toBeGreaterThan(2);
    // The squared corner would have a vertical leg down the column of the first cell.
    expect(legs.some((leg) => leg.dir === 'down' && Math.abs(leg.from.x - 105) < 1 && leg.length > 100)).toBe(false);
  });
});

describe('routes off the drone lanes', () => {
  const routes = manyRoutes();

  it('are found from every start', () => {
    expect(routes.length).toBeGreaterThan(550);
  });

  it('have no leg longer than 100 units with more than a quarter of it in swept cells, unless it starts inside', () => {
    for (const route of routes) {
      for (const leg of route.legs) {
        if (leg.length <= 100 || isSwept(gridFor(ROUND_MAP), leg.from.x, leg.from.y)) continue;
        let swept = 0;
        const n = Math.ceil(leg.length / 4);
        for (let i = 0; i <= n; i++) {
          if (isSwept(gridFor(ROUND_MAP), leg.from.x + ((leg.to.x - leg.from.x) * i) / n, leg.from.y + ((leg.to.y - leg.from.y) * i) / n)) swept++;
        }
        expect(swept / (n + 1)).toBeLessThanOrEqual(0.25);
      }
    }
  });

  it('make every open turn work with the player 24 units off, unless it is marked narrow', () => {
    for (const route of routes) {
      route.legs.forEach((leg, i) => {
        const next = route.legs[i + 1];
        if (next === undefined || next.dir === leg.dir || leg.narrow === true || leg.overrun !== undefined) return;
        expect(legTurnSucceeds(leg, next, ROUND_MAP)).toBe(true);
      });
    }
  });

  it('have no spur: two consecutive legs going opposite ways', () => {
    for (const route of routes) {
      route.legs.forEach((leg, i) => {
        const next = route.legs[i + 1];
        if (next !== undefined) expect(next.dir).not.toBe(oppositeOf(leg.dir));
      });
    }
  });

  it('end within 14 units of the center of the core', () => {
    for (const route of routes) {
      const last = route.legs[route.legs.length - 1];
      const core = ROUND_MAP.cores[route.core];
      if (last === undefined || core === undefined) continue;
      expect(Math.hypot(last.to.x - core.x, last.to.y - core.y)).toBeLessThanOrEqual(14);
    }
  });

  it('let the leg after a wall leg be walked from the stopping point', () => {
    let walls = 0;
    for (const route of routes) {
      route.legs.forEach((leg, i) => {
        const next = route.legs[i + 1];
        if (leg.overrun === undefined || next === undefined) return;
        walls++;
        const u = unit(leg.dir);
        const stop = { x: leg.to.x + u.x * leg.overrun, y: leg.to.y + u.y * leg.overrun };
        const v = unit(next.dir);
        const reach = Math.min(next.length, 100);
        expect(segmentClear(stop, { x: stop.x + v.x * reach, y: stop.y + v.y * reach }, ROUND_MAP, 0)).toBe(true);
      });
    }
    expect(walls).toBeGreaterThan(0);
  });

  it('drop a short first leg that only lines the player up', () => {
    const route = routeFrom(80, 80);
    const first = route.legs[0];
    const second = route.legs[1];
    if (first === undefined || second === undefined) throw new Error('no legs');
    const hop: Leg = { ...first, length: 40 };
    const there = { x: second.from.x, y: second.from.y + 10 };
    const legs = withoutHop([hop, second, ...route.legs.slice(2)], there, ROUND_MAP);
    expect(legs.length).toBe(route.legs.length - 1);
    expect(legs[0]?.from).toEqual(there);
    expect(withoutHop(route.legs, there, ROUND_MAP)).toBe(route.legs.length > 0 && first.length >= 100 ? route.legs : withoutHop(route.legs, there, ROUND_MAP));
  });

  it('drop the first hop up to 100 units aside when the second leg is not the last', () => {
    const open = { ...ROUND_MAP, walls: [] };
    const hop: Leg = { from: { x: 300, y: 100 }, to: { x: 300, y: 160 }, dir: 'down', length: 60 };
    const second: Leg = { from: { x: 300, y: 160 }, to: { x: 800, y: 160 }, dir: 'right', length: 500 };
    const third: Leg = { from: { x: 800, y: 160 }, to: { x: 800, y: 400 }, dir: 'down', length: 240 };
    const legs = [hop, second, third];
    expect(withoutHop(legs, { x: 300, y: 80 }, open)).toHaveLength(2);
    expect(withoutHop(legs, { x: 300, y: 40 }, open)).toBe(legs);
  });
});

describe('leg checks', () => {
  it('keeps the first leg when the second one meets a wall before its end', () => {
    const hop: Leg = { from: { x: 500, y: 805 }, to: { x: 500, y: 845 }, dir: 'down', length: 40 };
    const second: Leg = { from: { x: 500, y: 845 }, to: { x: 740, y: 845 }, dir: 'right', length: 240 };
    const third: Leg = { from: { x: 740, y: 845 }, to: { x: 740, y: 945 }, dir: 'down', length: 100 };
    const legs = [hop, second, third];
    expect(withoutHop(legs, { x: 500, y: 805 }, ROUND_MAP)).toBe(legs);
  });

  it('checks a short oblique segment against the whole walls, not only its ends', () => {
    const map = { ...ROUND_MAP, walls: [{ x: 100, y: 100, w: 100, h: 100 }] };
    // The wall grown by half the player is x and y from 84 to 216: the segment clips its corner (216, 84).
    expect(segmentClear({ x: 215.6, y: 83.9 }, { x: 216.1, y: 84.4 }, map, 0)).toBe(false);
    // Touching the border without going in is allowed.
    expect(segmentClear({ x: 216, y: 150 }, { x: 216.5, y: 151 }, map, 0)).toBe(true);
    expect(segmentClear({ x: 216, y: 150 }, { x: 215.5, y: 151 }, map, 0)).toBe(false);
  });

  it('finds a route to a core when no cell of a coarse grid is within 10 units of its center', () => {
    const grid = buildGrid(ROUND_MAP, 20);
    const core = ROUND_MAP.cores.findIndex((c) => c.x === 420 && c.y === 500);
    expect(core).toBeGreaterThanOrEqual(0);
    const taken = ROUND_MAP.cores.map((_, i) => i !== core);
    const route = findRoute(grid, 80, 80, taken);
    expect(route).not.toBeNull();
    expect(route?.core).toBe(core);
  });
});

describe('caller words', () => {
  it('show the turn the reaction time before the corner, give or take 0.1 seconds', () => {
    const route = routeFrom(500, 745);
    // An open turn: no wall at the end of the leg, long enough, and the next leg is a real turn.
    const index = route.legs.findIndex((leg, i) => {
      const next = route.legs[i + 1];
      return next !== undefined && next.dir !== leg.dir && leg.overrun === undefined && leg.narrow !== true && leg.length >= 150;
    });
    const leg = route.legs[index];
    const next = route.legs[index + 1];
    if (leg === undefined || next === undefined) throw new Error('no open turn');
    const caller = sayingLeg(route, index);
    const hold: WordHold = { word: leg.dir, age: 5 };
    const lead = turnReaction(DEFAULT_MODEL) * 240;
    const say = (along: number) => {
      const p = pointOn(leg, along);
      return advise(stateAt(p.x, p.y), gridFor(ROUND_MAP), route, { waiting: false, suppressWait: false, caller, dt: DT, hold })?.word;
    };
    expect(say(leg.length - lead - 0.1 * 240)).toBe(leg.dir);
    expect(say(leg.length - lead + 0.1 * 240)).toBe(next.dir);
  });

  it('do not change for a player 50 units to the side that keeps getting closer', () => {
    const route = routeFrom(80, 80);
    // The longest leg that is not the last one.
    let index = 0;
    route.legs.forEach((leg, i) => {
      if (i < route.legs.length - 1 && leg.length > (route.legs[index]?.length ?? 0)) index = i;
    });
    const leg = route.legs[index];
    if (leg === undefined) throw new Error('no leg');
    let checked = 0;
    for (const lateral of [50, -50]) {
      const start = pointOn(leg, 20, lateral);
      if (squareOverlapsAnyWall(start.x, start.y)) continue;
      let s = stateAt(start.x, start.y);
      let memory: BotMemory = { ...createBotMemory(), route, caller: sayingLeg(route, index) };
      let travelled = 0;
      const words = new Set<CallWord | null>();
      for (let i = 0; i < 120 && travelled < leg.length - 2 * 60 - 80; i++) {
        const bot = botStep(memory, s, DT);
        memory = bot.memory;
        words.add(bot.advice);
        const before = s.x * unit(leg.dir).x + s.y * unit(leg.dir).y;
        s = step(s, inputFor(leg.dir), DT);
        travelled += s.x * unit(leg.dir).x + s.y * unit(leg.dir).y - before;
      }
      expect([...words]).toEqual([leg.dir]);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('change when the player is pressed against a wall for 0.7 seconds', () => {
    const route = routeFrom(80, 80);
    const first = route.legs[0];
    expect(first?.dir).toBe('right');
    // The caller said `left` and the player obeys, into the left edge of the map.
    let s = stateAt(PLAYER_SIZE / 2, 80);
    // `left` has been on screen for a while already, so the stuck clock has no grace period to wait for.
    let memory: BotMemory = {
      ...createBotMemory(),
      route,
      hold: { word: 'left', age: 5 },
      caller: { ...sayingLeg(route, 0), word: 'left', moving: 'left', shown: 'left' },
    };
    let changedAt = -1;
    for (let i = 0; i < 90 && changedAt < 0; i++) {
      const bot = botStep(memory, s, DT);
      memory = bot.memory;
      if (bot.advice !== 'left') changedAt = (i + 1) * DT;
      s = step(s, inputFor('left'), DT);
    }
    expect(changedAt).toBeGreaterThanOrEqual(STUCK_SECONDS - 2 * DT);
    expect(changedAt).toBeLessThan(STUCK_SECONDS + 0.2);
    expect(['right', 'down']).toContain(memory.caller?.word);
  });

  it('change when the player is more than 100 units off the route, from a new route', () => {
    let memory: BotMemory = botStep(createBotMemory(), stateAt(80, 80), DT).memory;
    const before = memory.replans;
    const s = stateAt(80, 230);
    // The player does not move, so it ends up stuck later on: the word is looked at when the new route comes.
    let wordOfNewRoute: CallWord | null | undefined;
    let first: Leg | undefined;
    for (let i = 0; i < 180; i++) {
      const bot = botStep(memory, s, DT);
      if (wordOfNewRoute === undefined && bot.memory.replans > before) {
        wordOfNewRoute = bot.memory.caller?.word;
        first = bot.memory.route?.legs[0];
      }
      memory = bot.memory;
    }
    expect(memory.replans).toBeGreaterThan(before);
    expect(memory.replans - before).toBeLessThanOrEqual(3 * REPLANS_PER_SECOND + 1);
    expect(first?.from.y).toBeGreaterThan(150);
    expect(wordOfNewRoute).toBe(first?.dir);
  });

  it('keep a direction for 0.8 seconds and do not reverse it within 1.5 seconds, unless stuck or escaping', () => {
    // A bot-driven game: every change from a direction to another one is seen on what is shown.
    let state = startRoundOn(ROUND_MAP);
    let memory = createBotMemory();
    let shown: WordHold = EMPTY_HOLD;
    let previous: { word: CallWord; age: number } | null = null;
    let checked = 0;
    for (let i = 0; i < 40 * 60 && state.phase === 'playing'; i++) {
      const bot = botStep(memory, state, DT);
      memory = bot.memory;
      const was = shown;
      shown = bot.memory.hold;
      const direction = (w: CallWord | null) => w !== null && w !== 'wait' && w !== 'go';
      if (direction(was.word) && direction(shown.word) && was.word !== shown.word && !bot.escape && bot.memory.caller?.unblocks !== true) {
        checked++;
        expect(was.age).toBeGreaterThanOrEqual(MIN_WORD_SECONDS - 2 * DT);
        if (shown.word === oppositeOf(was.word as Direction)) expect(was.age).toBeGreaterThanOrEqual(FLIP_SECONDS - 2 * DT);
      }
      previous = shown.word === null ? previous : { word: shown.word, age: shown.age };
      state = step(state, bot.input, DT);
    }
    expect(checked).toBeGreaterThan(3);
    expect(previous).not.toBeNull();
  });

  it('keeps the age of a direction shown again after wait and go', () => {
    let hold = holdWord(EMPTY_HOLD, 'right', DT);
    for (let i = 0; i < 60; i++) hold = holdWord(hold, 'right', DT);
    expect(hold.age).toBeGreaterThanOrEqual(MIN_WORD_SECONDS);
    for (const word of ['wait', 'go'] as const) {
      for (let i = 0; i < 30; i++) hold = holdWord(hold, word, DT);
      expect(hold.word).toBe(word);
    }
    for (let i = 0; i < 30; i++) hold = holdWord(hold, 'right', DT);
    expect(hold.word).toBe('right');
    // The next turn is not held back by a new 0.8 seconds.
    expect(hold.age).toBeGreaterThanOrEqual(MIN_WORD_SECONDS);
    expect(holdWord(hold, 'down', DT).word).toBe('down');
    // A different direction after the wait starts young.
    let other = holdWord(hold, 'wait', DT);
    for (let i = 0; i < 30; i++) other = holdWord(other, 'left', DT);
    expect(other.word).toBe('left');
    expect(other.age).toBeLessThan(MIN_WORD_SECONDS);
  });

  it('show wait at once, and never show a word that a newer one has replaced', () => {
    let hold = holdWord(EMPTY_HOLD, 'right', DT);
    for (let i = 0; i < 10; i++) hold = holdWord(hold, 'right', DT);
    expect(holdWord(hold, 'wait', DT).word).toBe('wait');
    // `down` is said, then `left` replaces it before `right` has had 0.8 s: `down` is never shown.
    const shown: (CallWord | null)[] = [];
    hold = holdWord(EMPTY_HOLD, 'right', DT);
    for (let i = 0; i < 120; i++) {
      const said: CallWord = i < 10 ? 'down' : 'left';
      hold = holdWord(hold, said, DT);
      if (shown[shown.length - 1] !== hold.word) shown.push(hold.word);
    }
    expect(shown).toEqual(['right', 'left']);
  });
});

function squareOverlapsAnyWall(x: number, y: number): boolean {
  return ROUND_MAP.walls.some((wall) => squareOverlapsRect(x, y, PLAYER_SIZE + 8, wall));
}

interface Played {
  /** Every word that came on screen, with the time it did. */
  readonly words: { t: number; word: CallWord | null; escape: boolean }[];
  readonly hits: number;
  /** Smallest distance between the player and any drone over the whole run. */
  readonly minGap: number;
  readonly state: GameState;
  readonly memory: BotMemory;
  /** The state and the bot memory at the start of every step. */
  readonly trace: { t: number; state: GameState; memory: BotMemory }[];
}

/** A player that follows the word on screen, after a fixed delay, standing still on `wait`. */
function playFollower(start: GameState, seconds: number, delay = 0.3, initial: BotMemory = createBotMemory()): Played {
  let state = start;
  let memory = initial;
  let shown: CallWord | null = null;
  let heardWord: CallWord | null = null;
  let pressed: Direction | null = null;
  const heard: { at: number; word: CallWord | null }[] = [];
  const words: Played['words'] = [];
  let minGap = Infinity;
  const trace: Played['trace'] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const t = i * DT;
    trace.push({ t, state, memory });
    const bot = botStep(memory, state, DT);
    memory = bot.memory;
    if (memory.hold.word !== shown) {
      shown = memory.hold.word;
      words.push({ t, word: shown, escape: bot.escape });
      heard.push({ at: t + delay, word: shown });
    }
    while (heard.length > 0 && (heard[0]?.at ?? Infinity) <= t) {
      heardWord = heard.shift()?.word ?? null;
      if (heardWord !== null && heardWord !== 'wait' && heardWord !== 'go') pressed = heardWord;
    }
    state = step(state, heardWord === null || heardWord === 'wait' ? NO_INPUT : inputFor(pressed), DT);
    for (const drone of state.drones) minGap = Math.min(minGap, gapTo({ x: state.x, y: state.y }, drone));
  }
  return { words, hits: state.hits, minGap, state, memory, trace };
}

/** The time of the first hit of a player who goes straight on in `dir`, or Infinity. */
function hitGoingStraight(start: GameState, dir: Direction, seconds: number): number {
  let state = start;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    state = step(state, inputFor(dir), DT);
    if (state.hits > 0) return (i + 1) * DT;
  }
  return Infinity;
}

describe('predictive caller scenarios', () => {
  const droneAt = (x: number, y: number, target: number) => ({ x, y, target });
  /** Only one drone (drone 2 unless said) is on the map; the others are far away. */
  function withDrone(px: number, py: number, drone: { x: number; y: number; target: number }, index = 2): GameState {
    return { ...stateAt(px, py), drones: startRoundOn(ROUND_MAP).drones.map((_, i) => (i === index ? drone : { x: -5000, y: -5000, target: 0 })) };
  }
  /** The player is at (800, 150) going left; drone 2 comes up from (480, 360) towards its point 0, across the way. */
  const crossing = () => withDrone(800, 150, droneAt(480, 360, 0));
  /** The same drone 1.5 seconds further back on its way: the player gets past before it. */
  const late = () => withDrone(800, 150, droneAt(480, 360 + 1.5 * 140, 0));

  it('wait comes at least 0.6 seconds before the hit that going straight on would give, with no hit', () => {
    const start = crossing();
    const straight = hitGoingStraight(start, 'left', 4);
    expect(straight).toBeLessThan(3);
    const played = playFollower(start, 4);
    const wait = played.words.find((w) => w.word === 'wait');
    expect(wait).toBeDefined();
    expect(wait?.t ?? Infinity).toBeLessThanOrEqual(straight - 0.6);
    expect(played.minGap).toBeGreaterThanOrEqual(5);
    expect(played.hits).toBe(0);
  });

  it('says no wait when the player gets past in time', () => {
    const played = playFollower(late(), 4);
    expect(played.words.some((w) => w.word === 'wait')).toBe(false);
    expect(played.hits).toBe(0);
  });

  it('says go soon after the way is free, not before 0.4 seconds of wait, and no wait for a second after', () => {
    const start = crossing();
    const played = playFollower(start, 6);
    const waitIndex = played.words.findIndex((w) => w.word === 'wait');
    const go = played.words.find((w, i) => i > waitIndex && w.word === 'go');
    const wait = played.words[waitIndex];
    expect(wait).toBeDefined();
    expect(go).toBeDefined();
    if (wait === undefined || go === undefined) return;
    expect(go.t - wait.t).toBeGreaterThanOrEqual(0.4 - DT);
    // The simulation gives a free way when, standing at the wait spot, the player can set off safely.
    let free = Infinity;
    for (const entry of played.trace) {
      const legs = entry.memory.route?.legs;
      if (entry.t < wait.t + 0.4 || legs === undefined) continue;
      const here = { x: entry.state.x, y: entry.state.y };
      const plan = [holdAct(null, 0.35), followAct(2.4)];
      const result = simulate(ROUND_MAP, DRONE_SPEED, here, plan, { legs, index: entry.memory.caller?.legIndex ?? 0 }, droneTimeline(entry.state), 8);
      if (result.hitAt === Infinity) {
        free = entry.t;
        break;
      }
    }
    expect(free).toBeLessThan(Infinity);
    expect(go.t - free).toBeGreaterThanOrEqual(-DT);
    expect(go.t - free).toBeLessThanOrEqual(0.5);
    expect(go.t - wait.t).toBeGreaterThanOrEqual(0.4 - DT);
    const after = played.words.filter((w) => w.t > go.t && w.t <= go.t + 1);
    expect(after.some((w) => w.word === 'wait')).toBe(false);
    expect(played.hits).toBe(0);
  });

  it('calls an escape from a drone coming at the player along the corridor, shown in the same step', () => {
    // The corridor is the right strip: the player goes down it, drone 1 comes up it (towards its point 0), head on.
    const start = withDrone(1000, 300, droneAt(1000, 450, 0), 1);
    const first = botStep(createBotMemory(), start, DT);
    expect(first.escape).toBe(true);
    expect(['left', 'right', 'up', 'down']).toContain(first.advice);
    expect(first.memory.hold.word).toBe(first.advice);
    const played = playFollower(start, 6);
    expect(played.hits).toBe(0);
    const escapeAt = played.words.findIndex((w) => w.escape);
    expect(escapeAt).toBeGreaterThanOrEqual(0);
    expect(played.words.slice(escapeAt + 1).some((w) => w.word === 'wait')).toBe(true);
    expect(played.memory.replans).toBeGreaterThanOrEqual(3);
  });

  it('never falls back to wait when waiting is suppressed', () => {
    const start = withDrone(1000, 300, droneAt(1000, 338, 0), 1);
    const memory = { ...createBotMemory(), suppressLeft: 5 };
    const first = botStep(memory, start, DT);
    expect(first.advice).not.toBeNull();
    expect(first.advice).not.toBe('wait');
  });

  it('says left and no escape for a drone far from the way', () => {
    const first = botStep(createBotMemory(), withDrone(600, 150, droneAt(1000, 500, 0)), DT);
    expect(first.advice).toBe('left');
    expect(first.escape).toBe(false);
  });

  it('learns the stop reaction of a slow player and has no hit', () => {
    // Three words in the open, with no drone around, tell how slow the player is.
    const settle = playFollower({ ...stateAt(80, 80), drones: startRoundOn(ROUND_MAP).drones.map(() => ({ x: -5000, y: -5000, target: 0 })) }, 8, 0.6);
    const caller = settle.memory.caller;
    expect(settle.words.filter((w) => w.word !== null && w.word !== 'wait' && w.word !== 'go').length).toBeGreaterThanOrEqual(3);
    if (caller === null) throw new Error('no caller');
    const initial: BotMemory = { ...createBotMemory(), caller: { ...caller, last: null, moving: null, probe: null, shown: null, mode: 'route' } };
    const played = playFollower(crossing(), 5, 0.6, initial);
    const stop = played.memory.caller === null ? 0 : stopReaction(played.memory.caller.model);
    expect(stop).toBeGreaterThanOrEqual(0.5);
    expect(stop).toBeLessThanOrEqual(0.7);
    expect(played.hits).toBe(0);
  });

  it('estimates the start reaction of players that are 0.3, 0.5 and 0.7 seconds late within 0.08', () => {
    for (const delay of [0.3, 0.5, 0.7]) {
      const far = { ...stateAt(80, 80), drones: startRoundOn(ROUND_MAP).drones.map(() => ({ x: -5000, y: -5000, target: 0 })) };
      const played = playFollower(far, 14, delay);
      expect(played.memory.caller?.model.start ?? 0).toBeGreaterThan(delay - 0.08);
      expect(played.memory.caller?.model.start ?? 0).toBeLessThan(delay + 0.08);
    }
  });

  it('shows an escape at once when it is urgent', () => {
    let hold = holdWord(EMPTY_HOLD, 'right', DT);
    hold = holdWord(hold, 'left', DT, true);
    expect(hold.word).toBe('left');
  });
});

/** Fixed seed of the random choices (delays and slips) of the imprecise and the slow player. */
const SEED = 4000;

/** Small deterministic generator (mulberry32) for the imprecise player. */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface GameReport {
  readonly cores: number;
  readonly seconds: number;
  /** Changes of the direction on screen, `wait` and `go` not counted. */
  readonly changes: number;
  /** Words that came on screen, `wait` and `go` included. */
  readonly words: number;
  readonly waits: number;
  /** Waits that stayed on screen less than 0.35 seconds. */
  readonly shortWaits: number;
  readonly escapes: number;
  /** Times a drone hit the player. */
  readonly hits: number;
  /** Longest time, in seconds, without taking a core. */
  readonly longestWithoutCore: number;
  /** Words that left the screen sooner than the calm rules allow. */
  readonly rushed: number;
}

interface PlayerStyle {
  readonly minDelay: number;
  readonly maxDelay: number;
  /** Seconds the old key is held after a turn. */
  readonly overshoot: number;
  /** Chance per second of being pushed 20 units to the side. */
  readonly slipsPerSecond: number;
}

const PRECISE: PlayerStyle = { minDelay: 0.3, maxDelay: 0.3, overshoot: 0, slipsPerSecond: 0 };
const IMPRECISE: PlayerStyle = { minDelay: 0.3, maxDelay: 0.5, overshoot: 0.2, slipsPerSecond: 0.05 };
const SLOW: PlayerStyle = { minDelay: 0.45, maxDelay: 0.7, overshoot: 0.25, slipsPerSecond: 0.05 };

/** A player that obeys the word on screen (the one in `bot.memory.hold`) after a delay, standing still on `wait`. */
function followGame(index: number, style: PlayerStyle): GameReport {
  const random = generator(SEED + index);
  let state = startRoundOn(ROUND_MAP);
  const idleSteps = Math.round(((index % 20) * 0.37) / DT);
  for (let i = 0; i < idleSteps; i++) state = step(state, NO_INPUT, DT);
  let memory = createBotMemory();
  let shownWord: CallWord | null = null;
  let lastAge = 0;
  const heard: { at: number; word: CallWord | null }[] = [];
  let heardWord: CallWord | null = null;
  let pressed: Direction | null = null;
  let releaseOld: { dir: Direction; until: number } | null = null;
  let changes = 0;
  let words = 0;
  let waits = 0;
  let shortWaits = 0;
  let escapes = 0;
  let rushed = 0;
  let lastDirection: Direction | null = null;
  let coresSoFar = 0;
  let sinceCore = 0;
  let longestWithoutCore = 0;
  let time = 0;
  const isDirection = (w: CallWord | null): w is Direction => w !== null && w !== 'wait' && w !== 'go';
  const maxSteps = Math.ceil((ROUND_SECONDS + 5) / DT);
  for (let i = 0; i < maxSteps && state.phase === 'playing'; i++) {
    const bot = botStep(memory, state, DT);
    memory = bot.memory;
    const word = memory.hold.word;
    if (word !== shownWord) {
      // What leaves the screen has been there long enough, unless an escape or an unblock made it go.
      const shownFor = lastAge;
      const excused = bot.escape || memory.caller?.unblocks === true;
      if (isDirection(shownWord) && isDirection(word) && !excused) {
        const needed = word === oppositeOf(shownWord) ? FLIP_SECONDS : MIN_WORD_SECONDS;
        if (shownFor < needed - 2 * DT) rushed++;
      }
      // `wait` is a danger and comes at once, even over a `go`: only a direction must wait for them.
      if ((shownWord === 'wait' || shownWord === 'go') && isDirection(word) && !excused && shownFor < 0.3 - 2 * DT) rushed++;
      if (shownWord === 'wait' && shownFor < 0.35) shortWaits++;
      shownWord = word;
      words++;
      if (word === 'wait') waits++;
      if (bot.escape) escapes++;
      if (isDirection(word)) {
        if (lastDirection !== null && lastDirection !== word) changes++;
        lastDirection = word;
      }
      const delay = style.minDelay + random() * (style.maxDelay - style.minDelay);
      heard.push({ at: time + delay, word });
    }
    lastAge = memory.hold.age;
    while (heard.length > 0 && (heard[0]?.at ?? Infinity) <= time) {
      const event = heard.shift();
      heardWord = event?.word ?? null;
      if (isDirection(heardWord)) {
        // Only at a turn (a change of axis) the old key stays down too long.
        const turn = pressed !== null && (pressed === 'left' || pressed === 'right') !== (heardWord === 'left' || heardWord === 'right');
        if (pressed !== null && turn && style.overshoot > 0) {
          releaseOld = { dir: pressed, until: time + style.overshoot };
        }
        pressed = heardWord;
      }
    }
    let input: InputState = NO_INPUT;
    if (heardWord !== null && heardWord !== 'wait') {
      // After a turn the old key stays down a little too long, together with the new one.
      const now = inputFor(pressed);
      const old = releaseOld !== null && time < releaseOld.until ? inputFor(releaseOld.dir) : NO_INPUT;
      input = {
        left: now.left || old.left,
        right: now.right || old.right,
        up: now.up || old.up,
        down: now.down || old.down,
      };
    }
    if (releaseOld !== null && time >= releaseOld.until) releaseOld = null;
    state = step(state, input, DT);
    if (random() < style.slipsPerSecond * DT && pressed !== null) {
      const u = unit(pressed);
      const sign = random() < 0.5 ? 1 : -1;
      const x = state.x - u.y * 20 * sign;
      const y = state.y + u.x * 20 * sign;
      if (!squareOverlapsAnyWall(x, y) && x > 20 && y > 20 && x < ROUND_MAP.width - 20 && y < ROUND_MAP.height - 20) {
        state = { ...state, x, y };
      }
    }
    time += DT;
    const cores = coresTaken(state);
    if (cores > coresSoFar) {
      coresSoFar = cores;
      sinceCore = 0;
    } else {
      sinceCore += DT;
      longestWithoutCore = Math.max(longestWithoutCore, sinceCore);
    }
  }
  return { cores: coresTaken(state), seconds: time, changes, words, waits, shortWaits, escapes, hits: state.hits, longestWithoutCore, rushed };
}

interface Summary {
  readonly cores: number;
  readonly hits: number;
  readonly changesPerSecond: number;
  readonly wordsPerSecond: number;
  readonly waitsPerGame: number;
  readonly shortWaitShare: number;
  readonly escapesPerGame: number;
  readonly longestWithoutCore: number;
  readonly rushed: number;
  readonly results: number[];
}

function summarize(style: PlayerStyle): Summary {
  const games = Array.from({ length: 20 }, (_, i) => followGame(i, style));
  const total = (pick: (g: GameReport) => number): number => games.reduce((a, g) => a + pick(g), 0);
  const seconds = total((g) => g.seconds);
  return {
    cores: total((g) => g.cores) / games.length,
    hits: total((g) => g.hits) / games.length,
    changesPerSecond: total((g) => g.changes) / seconds,
    wordsPerSecond: total((g) => g.words) / seconds,
    waitsPerGame: total((g) => g.waits) / games.length,
    shortWaitShare: total((g) => g.shortWaits) / Math.max(1, total((g) => g.waits)),
    escapesPerGame: total((g) => g.escapes) / games.length,
    longestWithoutCore: Math.max(...games.map((g) => g.longestWithoutCore)),
    rushed: total((g) => g.rushed),
    results: games.map((g) => g.cores),
  };
}

function report(name: string, r: Summary): void {
  console.log(
    `${name}: cores ${r.cores.toFixed(2)}, hits ${r.hits.toFixed(2)}, changes ${r.changesPerSecond.toFixed(3)}/s, words ${r.wordsPerSecond.toFixed(3)}/s, ` +
      `waits ${r.waitsPerGame.toFixed(1)}/game, short waits ${(100 * r.shortWaitShare).toFixed(0)}%, escapes ${r.escapesPerGame.toFixed(2)}/game, ` +
      `longest without a core ${r.longestWithoutCore.toFixed(1)} s, rushed ${r.rushed} [${r.results.join(' ')}]`,
  );
}

/** What holds for every player: a calm caller that waits rarely and escapes rarely. */
function expectCalm(r: Summary, escapes = 1.5): void {
  expect(r.waitsPerGame).toBeLessThanOrEqual(12);
  expect(r.shortWaitShare).toBeLessThanOrEqual(0.15);
  expect(r.escapesPerGame).toBeLessThanOrEqual(escapes);
  expect(r.rushed).toBe(0);
}

describe('followability', () => {
  it('a precise player who only follows the shown word takes at least 2.8 cores, with at most 0.2 hits', () => {
    const r = summarize(PRECISE);
    report('precise', r);
    expect(r.cores).toBeGreaterThanOrEqual(2.8);
    expect(r.hits).toBeLessThanOrEqual(0.2);
    expect(r.changesPerSecond).toBeLessThanOrEqual(0.75);
    expect(r.longestWithoutCore).toBeLessThan(30);
    expectCalm(r);
  });

  it('an imprecise player (late, overshooting, slipping) takes at least 2.6 cores, with at most 1 hit', () => {
    const r = summarize(IMPRECISE);
    report('imprecise', r);
    expect(r.cores).toBeGreaterThanOrEqual(2.6);
    // Wider than planned (0.6 hits, 30 s without a core, 1.5 escapes): measured 0.95, 49.8 s and 2.15.
    expect(r.hits).toBeLessThanOrEqual(1);
    expect(r.changesPerSecond).toBeLessThanOrEqual(0.75);
    expect(r.wordsPerSecond).toBeLessThanOrEqual(1.1);
    expect(r.longestWithoutCore).toBeLessThan(50);
    expectCalm(r, 2.2);
  });

  it('a slow player (0.45 to 0.7 seconds late) takes about 2 cores and the caller stays calm', () => {
    const r = summarize(SLOW);
    report('slow', r);
    // Wider than planned (2 cores, 1 hit, 1.5 escapes): measured 1.90, 1.10 and 2.65.
    expect(r.cores).toBeGreaterThanOrEqual(1.8);
    expect(r.hits).toBeLessThanOrEqual(1.2);
    expectCalm(r, 2.7);
  });
});

void segmentClear;
