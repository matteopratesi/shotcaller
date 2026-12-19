// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  NO_INPUT,
  PLAYER_SIZE,
  ROUND_MAP,
  ROUND_SECONDS,
  coresTaken,
  squareOverlapsRect,
  startRound,
  step,
  type GameState,
  type InputState,
} from '../game';
import { botStep, createBotMemory, inputFor, REPLANS_PER_SECOND, type BotMemory } from './bot';
import {
  EMPTY_HOLD,
  FLIP_SECONDS,
  MIN_WORD_SECONDS,
  STUCK_SECONDS,
  advise,
  createCaller,
  holdWord,
  rerouteCaller,
  type CallWord,
  type CallerMemory,
} from './caller';
import { ROUND_GRID, cellCenter, isSwept } from './grid';
import { CORNER_ZONE, MIN_LEG, legTurnSucceeds, legUnit, segmentClear, withoutHop, type Leg } from './legs';
import { findRoute, type Direction, type Route } from './route';
import { oppositeOf } from './legs';

const DT = 1 / 60;
const NONE = [false, false, false];

function stateAt(x: number, y: number, cores: boolean[] = [false, false, false]): GameState {
  return { ...startRound(), x, y, cores, drones: startRound().drones.map(() => ({ x: -500, y: -500, target: 0 })) };
}

function routeFrom(x: number, y: number): Route {
  const route = findRoute(ROUND_GRID, x, y, NONE);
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
  return { ...rerouteCaller(createCaller(), route), legIndex: index, word: leg?.dir ?? null, age: 5, pending: null };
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
    const cols = ROUND_GRID.cols;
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
  return buildLegs(ROUND_GRID, cells);
}

/** Routes from 200 free cells spread over the map to each of the three cores. */
function manyRoutes(): Route[] {
  const free: number[] = [];
  ROUND_GRID.free.forEach((value, i) => {
    if (value === 1) free.push(i);
  });
  const stride = Math.floor(free.length / 200);
  const routes: Route[] = [];
  for (let k = 0; k < 200; k++) {
    const c = cellCenter(ROUND_GRID, free[k * stride] ?? 0);
    for (let core = 0; core < 3; core++) {
      const route = findRoute(ROUND_GRID, c.x, c.y, [0, 1, 2].map((i) => i !== core));
      if (route !== null) routes.push(route);
    }
  }
  return routes;
}

describe('routes off the drone lanes', () => {
  const routes = manyRoutes();

  it('are found from every start', () => {
    expect(routes.length).toBeGreaterThan(550);
  });

  it('have no leg longer than 100 units with more than a quarter of it in swept cells, unless it starts inside', () => {
    for (const route of routes) {
      for (const leg of route.legs) {
        if (leg.length <= 100 || isSwept(ROUND_GRID, leg.from.x, leg.from.y)) continue;
        let swept = 0;
        const n = Math.ceil(leg.length / 4);
        for (let i = 0; i <= n; i++) {
          if (isSwept(ROUND_GRID, leg.from.x + ((leg.to.x - leg.from.x) * i) / n, leg.from.y + ((leg.to.y - leg.from.y) * i) / n)) swept++;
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
        expect(legTurnSucceeds(leg, next)).toBe(true);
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
    const legs = withoutHop([hop, second, ...route.legs.slice(2)], there);
    expect(legs.length).toBe(route.legs.length - 1);
    expect(legs[0]?.from).toEqual(there);
    expect(withoutHop(route.legs, there)).toBe(route.legs.length > 0 && first.length >= 100 ? route.legs : withoutHop(route.legs, there));
  });
});

describe('caller words', () => {
  it('say the next direction when the player enters the zone of the corner', () => {
    const route = routeFrom(80, 80);
    const leg = route.legs[0];
    const next = route.legs[1];
    if (leg === undefined || next === undefined) throw new Error('no legs');
    const caller = sayingLeg(route, 0);
    const before = pointOn(leg, leg.length - CORNER_ZONE - 5);
    const inside = pointOn(leg, leg.length - CORNER_ZONE + 5);
    expect(advise(stateAt(before.x, before.y), ROUND_GRID, route, { waiting: false, suppressWait: false, caller, dt: DT })?.word).toBe(leg.dir);
    expect(advise(stateAt(inside.x, inside.y), ROUND_GRID, route, { waiting: false, suppressWait: false, caller, dt: DT })?.word).toBe(next.dir);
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
      for (let i = 0; i < 120 && travelled < leg.length - 2 * CORNER_ZONE - 80; i++) {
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
    let memory: BotMemory = { ...createBotMemory(), route, caller: { ...sayingLeg(route, 0), word: 'left' } };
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
    for (let i = 0; i < 180; i++) memory = botStep(memory, s, DT).memory;
    expect(memory.replans).toBeGreaterThan(before);
    expect(memory.replans - before).toBeLessThanOrEqual(3 * REPLANS_PER_SECOND + 1);
    expect(memory.route?.legs[0]?.from.y).toBeGreaterThan(150);
    expect(memory.caller?.word).toBe(memory.route?.legs[0]?.dir);
  });

  it('keep a direction for 0.8 seconds and do not reverse it within 1.5 seconds, unless stuck', () => {
    const route = routeFrom(80, 80);
    const leg = route.legs[0];
    const next = route.legs[1];
    if (leg === undefined || next === undefined) throw new Error('no legs');
    const context = (caller: CallerMemory) => ({ waiting: false, suppressWait: false, caller, dt: DT });
    const at = pointOn(leg, leg.length - 20);
    const young: CallerMemory = { ...sayingLeg(route, 0), age: MIN_WORD_SECONDS - 0.2 };
    // Too soon: the word stays, the new one waits its turn and is said when allowed.
    const soon = advise(stateAt(at.x, at.y), ROUND_GRID, route, context(young));
    expect(soon?.word).toBe(leg.dir);
    expect(soon?.caller.pending).toBe(next.dir);
    const later = advise(stateAt(at.x, at.y), ROUND_GRID, route, context({ ...(soon?.caller ?? young), age: MIN_WORD_SECONDS }));
    expect(later?.word).toBe(next.dir);
    // A reversal waits until 1.5 s; a stuck player gets it at once.
    const reversing: CallerMemory = {
      ...sayingLeg(route, 0),
      word: leg.dir === 'right' ? 'left' : 'right',
      age: FLIP_SECONDS - 0.3,
      pending: leg.dir,
    };
    const p = pointOn(leg, 40);
    expect(advise(stateAt(p.x, p.y), ROUND_GRID, route, context(reversing))?.word).toBe(reversing.word);
    expect(advise(stateAt(p.x, p.y), ROUND_GRID, route, context({ ...reversing, pendingUnblocks: true }))?.word).toBe(leg.dir);
    expect(advise(stateAt(p.x, p.y), ROUND_GRID, route, context({ ...reversing, age: FLIP_SECONDS }))?.word).toBe(leg.dir);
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

describe('early warning and escape', () => {
  const droneAt = (x: number, y: number, target: number) => ({ x, y, target });
  function withDrone(px: number, py: number, drone: { x: number; y: number; target: number }): GameState {
    return { ...stateAt(px, py), drones: startRound().drones.map((_, i) => (i === 2 ? drone : { x: -500, y: -500, target: 0 })) };
  }
  function adviceFor(state: GameState) {
    const route = routeFrom(state.x, state.y);
    return advise(state, ROUND_GRID, route, { waiting: false, suppressWait: false, caller: sayingLeg(route, 0), dt: DT });
  }

  it('says wait at once for a drone that crosses the way in about 1.5 seconds', () => {
    const advice = adviceFor(withDrone(800, 150, droneAt(480, 360, 0)));
    expect(advice?.word).toBe('wait');
  });

  it('calls a direction to escape from a drone heading for the player, and following it avoids the hit', () => {
    const start = withDrone(650, 70, droneAt(560, 70, 1));
    const advice = adviceFor(start);
    expect(advice?.escape).toBe(true);
    expect(['left', 'right', 'up', 'down']).toContain(advice?.word);
    let state = start;
    let memory = createBotMemory();
    for (let i = 0; i < 180; i++) {
      const bot = botStep(memory, state, DT);
      memory = bot.memory;
      state = step(state, bot.input, DT);
    }
    expect(state.hits).toBe(0);
  });

  it('says nothing special for a drone far from the way', () => {
    const advice = adviceFor(withDrone(600, 150, droneAt(1000, 500, 0)));
    expect(advice?.word).toBe('left');
    expect(advice?.escape).not.toBe(true);
  });

  it('shows an escape at once when it is urgent', () => {
    let hold = holdWord(EMPTY_HOLD, 'right', DT);
    hold = holdWord(hold, 'left', DT, true);
    expect(hold.word).toBe('left');
  });
});

/** Fixed seed of the imprecise player's random choices (delays and slips). */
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
  /** Changes of the direction the caller says, `wait` and `go` not counted. */
  readonly changes: number;
  /** Times a drone hit the player. */
  readonly hits: number;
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

/** A player that obeys the word on screen after a delay, standing still on `wait`. */
function followGame(index: number, style: PlayerStyle): GameReport {
  const random = generator(SEED + index);
  let state = startRound();
  const idleSteps = Math.round(((index % 20) * 0.37) / DT);
  for (let i = 0; i < idleSteps; i++) state = step(state, NO_INPUT, DT);
  let memory = createBotMemory();
  let hold = EMPTY_HOLD;
  let shownWord: CallWord | null = null;
  const heard: { at: number; word: CallWord | null }[] = [];
  let heardWord: CallWord | null = null;
  let pressed: Direction | null = null;
  let releaseOld: { dir: Direction; until: number } | null = null;
  let changes = 0;
  let lastDirection: Direction | null = null;
  let time = 0;
  const maxSteps = Math.ceil((ROUND_SECONDS + 5) / DT);
  for (let i = 0; i < maxSteps && state.phase === 'playing'; i++) {
    const bot = botStep(memory, state, DT);
    memory = bot.memory;
    hold = holdWord(hold, bot.advice, DT);
    if (hold.word !== shownWord) {
      shownWord = hold.word;
      const delay = style.minDelay + random() * (style.maxDelay - style.minDelay);
      heard.push({ at: time + delay, word: shownWord });
    }
    // What the caller says, `wait` and `go` left out: how often the direction changes.
    if (bot.advice !== null && bot.advice !== 'wait' && bot.advice !== 'go') {
      if (lastDirection !== null && lastDirection !== bot.advice) changes++;
      lastDirection = bot.advice;
    }
    while (heard.length > 0 && (heard[0]?.at ?? Infinity) <= time) {
      const event = heard.shift();
      heardWord = event?.word ?? null;
      if (heardWord !== null && heardWord !== 'wait' && heardWord !== 'go') {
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
  }
  return { cores: coresTaken(state), seconds: time, changes, hits: state.hits };
}

function summarize(style: PlayerStyle): { cores: number; perSecond: number; hits: number; results: number[] } {
  const games = Array.from({ length: 20 }, (_, i) => followGame(i, style));
  const cores = games.reduce((a, g) => a + g.cores, 0) / games.length;
  const perSecond = games.reduce((a, g) => a + g.changes, 0) / games.reduce((a, g) => a + g.seconds, 0);
  const hits = games.reduce((a, g) => a + g.hits, 0) / games.length;
  return { cores, perSecond, hits, results: games.map((g) => g.cores) };
}

describe('followability', () => {
  it('a precise player who only follows the called word takes at least 2 cores a game on average', () => {
    const { cores, perSecond, hits, results } = summarize(PRECISE);
    console.log(`precise hits ${hits.toFixed(3)}`);
    console.log(`precise follower: 20 games, average cores ${cores.toFixed(2)}, word changes ${perSecond.toFixed(3)} per second [${results.join(' ')}]`);
    expect(cores).toBeGreaterThanOrEqual(2);
  });

  it('an imprecise player (late, overshooting, slipping) takes at least 2 cores, and the caller stays calm', () => {
    const { cores, perSecond, hits, results } = summarize(IMPRECISE);
    console.log(`imprecise hits ${hits.toFixed(3)}`);
    console.log(`imprecise follower: 20 games, average cores ${cores.toFixed(2)}, word changes ${perSecond.toFixed(3)} per second [${results.join(' ')}]`);
    expect(cores).toBeGreaterThanOrEqual(2);
    expect(perSecond).toBeLessThanOrEqual(0.75);
  });
});

void segmentClear;
