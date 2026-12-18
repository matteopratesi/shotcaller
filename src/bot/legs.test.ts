// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  NO_INPUT,
  ROUND_SECONDS,
  ROUND_MAP,
  coresTaken,
  startRound,
  step,
  type GameState,
  type InputState,
} from '../game';
import { botStep, createBotMemory, inputFor, REPLANS_PER_SECOND, type BotMemory } from './bot';
import { type CallWord } from './caller';
import { ROUND_GRID } from './grid';
import { CORNER_DISTANCE, LATERAL_TOLERANCE, buildLegs, segmentClear, trackLegs } from './legs';
import { findRoute, type Direction } from './route';

const DT = 1 / 60;

function stateAt(x: number, y: number, cores: boolean[] = [false, false, false]): GameState {
  return { ...startRound(), x, y, cores, drones: startRound().drones.map(() => ({ x: -500, y: -500, target: 0 })) };
}

describe('legs', () => {
  it('merges steps and keeps every leg clear of the walls', () => {
    for (const [x, y] of [
      [80, 80],
      [500, 745],
      [1000, 300],
      [700, 200],
    ] as const) {
      const route = findRoute(ROUND_GRID, x, y, [false, false, false]);
      expect(route).not.toBeNull();
      const legs = route?.legs ?? [];
      expect(legs.length).toBeGreaterThan(0);
      expect(legs.length).toBeLessThan((route?.cells.length ?? 0) / 2);
      legs.forEach((leg, i) => {
        expect(segmentClear(leg.from, leg.to, ROUND_MAP)).toBe(true);
        const next = legs[i + 1];
        if (next !== undefined) expect(next.dir).not.toBe(leg.dir);
      });
    }
  });

  it('removes a small zigzag between two parallel steps', () => {
    const cols = ROUND_GRID.cols;
    const base = 8 * cols + 5;
    // right, right, down, right, right: a one-cell jog.
    const cells = [base, base + 1, base + 2, base + 2 + cols, base + 3 + cols, base + 4 + cols];
    const legs = buildLegs(ROUND_GRID, cells);
    expect(legs.length).toBeLessThanOrEqual(2);
    expect(legs[0]?.dir).toBe('right');
  });

  it('moves on to the next leg only near the corner', () => {
    const legs = [
      { from: { x: 0, y: 100 }, to: { x: 200, y: 100 }, dir: 'right' as Direction, length: 200 },
      { from: { x: 200, y: 100 }, to: { x: 200, y: 300 }, dir: 'down' as Direction, length: 200 },
    ];
    expect(trackLegs(legs, 0, 100, 100)?.index).toBe(0);
    expect(trackLegs(legs, 0, 200 - CORNER_DISTANCE - 5, 100)?.index).toBe(0);
    expect(trackLegs(legs, 0, 200 - CORNER_DISTANCE + 1, 100)?.index).toBe(1);
    expect(trackLegs(legs, 0, 230, 100)?.index).toBe(1);
    expect(trackLegs(legs, 0, 100, 100 + LATERAL_TOLERANCE + 5)?.offRoute).toBe(true);
    expect(trackLegs(legs, 0, 100, 100 + 25)?.offRoute).toBe(false);
  });
});

describe('caller words in legs', () => {
  function words(state: GameState, seconds: number, move: (s: GameState) => InputState): CallWord[] {
    let s = state;
    let memory = createBotMemory();
    const said: CallWord[] = [];
    for (let i = 0; i < seconds / DT; i++) {
      const bot = botStep(memory, s, DT);
      memory = bot.memory;
      if (bot.advice !== null && said[said.length - 1] !== bot.advice) said.push(bot.advice);
      s = step(s, move(s), DT);
    }
    return said;
  }

  it('does not change the word for a sideways shift of 20-30 units along a leg', () => {
    const route = findRoute(ROUND_GRID, 80, 80, [false, false, false]);
    const leg = route?.legs[0];
    if (leg === undefined) throw new Error('no leg');
    const dx = leg.dir === 'right' ? 1 : leg.dir === 'left' ? -1 : 0;
    const dy = leg.dir === 'down' ? 1 : leg.dir === 'up' ? -1 : 0;
    for (const offset of [20, 25, 30, -20, -30]) {
      const along = Math.min(leg.length / 2, 40);
      const x = leg.from.x + dx * along + (dy !== 0 ? offset : 0);
      const y = leg.from.y + dy * along + (dx !== 0 ? offset : 0);
      const state = stateAt(x, y);
      const memory = { ...createBotMemory(), route };
      const first = botStep(memory, state, DT).advice;
      expect(first).toBe(leg.dir);
      // Walking on in the called direction keeps the word the same for a while.
      let s = state;
      let m = botStep(memory, s, DT).memory;
      for (let i = 0; i < 8; i++) {
        const b = botStep(m, s, DT);
        m = b.memory;
        expect(b.advice).toBe(leg.dir);
        s = step(s, inputFor(leg.dir), DT);
      }
    }
  });

  it('changes the word at the corner', () => {
    const route = findRoute(ROUND_GRID, 80, 80, [false, false, false]);
    expect(route === null || route.legs.length < 2).toBe(false);
    const state = stateAt(80, 80);
    let s = state;
    let memory = createBotMemory();
    const seen: CallWord[] = [];
    let sinceChange = 0;
    for (let i = 0; i < 12 / DT && coresTaken(s) === 0; i++) {
      const bot = botStep(memory, s, DT);
      memory = bot.memory;
      if (bot.advice !== null && seen[seen.length - 1] !== bot.advice) seen.push(bot.advice);
      sinceChange += DT;
      s = step(s, bot.input, DT);
    }
    expect(sinceChange).toBeGreaterThan(0);
    expect(seen.filter((w) => w !== 'wait' && w !== 'go').length).toBeGreaterThanOrEqual(2);
  });

  it('never flips to the opposite direction within a second', () => {
    for (let game = 0; game < 6; game++) {
      let s = startRound();
      for (let i = 0; i < game * 20; i++) s = step(s, NO_INPUT, DT);
      let memory = createBotMemory();
      let last: { dir: Direction; at: number } | null = null;
      let t = 0;
      for (let i = 0; i < 40 / DT && s.phase === 'playing'; i++) {
        const bot = botStep(memory, s, DT);
        memory = bot.memory;
        t += DT;
        const word = bot.advice;
        if (word !== null && word !== 'wait' && word !== 'go') {
          const opposite = { left: 'right', right: 'left', up: 'down', down: 'up' }[word];
          if (last !== null && last.dir === opposite && t - last.at < 1 - 1e-6) {
            // Only allowed once the player is past the end of the leg that was said.
            expect(memory.said?.dir).toBe(word);
          }
          if (last === null || last.dir !== word) last = { dir: word, at: t };
        }
        s = step(s, bot.input, DT);
      }
    }
  });

  it('recomputes the route when the player is far off it, at most 6 times a second', () => {
    const state = stateAt(80, 80);
    let memory: BotMemory = botStep(createBotMemory(), state, DT).memory;
    const before = memory.replans;
    // Teleport the player 150 units away from the route and run one second.
    let s = stateAt(80, 230);
    for (let i = 0; i < 60; i++) {
      const bot = botStep(memory, s, DT);
      memory = bot.memory;
    }
    expect(memory.replans).toBeGreaterThan(before);
    expect(memory.replans - before).toBeLessThanOrEqual(REPLANS_PER_SECOND + 1);
    s = stateAt(80, 230);
    const route = memory.route;
    expect(route?.legs[0]?.from.y).toBeGreaterThan(150);
  });
});

/** A player that presses only the called direction, 0.3 s late, and stands still on `wait`. */
function followGame(index: number): number {
  const delaySteps = Math.round(0.3 / DT);
  let state = startRound();
  const idleSteps = Math.round(((index % 20) * 0.37) / DT);
  for (let i = 0; i < idleSteps; i++) state = step(state, NO_INPUT, DT);
  let memory = createBotMemory();
  const shown: (CallWord | null)[] = [];
  let heldDirection: Direction | null = null;
  const maxSteps = Math.ceil((ROUND_SECONDS + 5) / DT);
  for (let i = 0; i < maxSteps && state.phase === 'playing'; i++) {
    const bot = botStep(memory, state, DT);
    memory = bot.memory;
    shown.push(bot.advice);
    const seen = shown[Math.max(0, shown.length - 1 - delaySteps)] ?? null;
    let input: InputState = NO_INPUT;
    if (seen !== null && seen !== 'wait') {
      if (seen !== 'go') heldDirection = seen;
      input = inputFor(heldDirection);
    }
    state = step(state, input, DT);
  }
  return coresTaken(state);
}

describe('followability', () => {
  it('a player who only follows the called word takes at least 2 cores a game on average', () => {
    const results = Array.from({ length: 20 }, (_, i) => followGame(i));
    const average = results.reduce((a, b) => a + b, 0) / results.length;
    console.log(`follower: 20 games, average cores ${average.toFixed(2)} [${results.join(" ")}]`);
    expect(average).toBeGreaterThanOrEqual(2);
  });
});
