// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  CORE_SCORE,
  DRONE_SPEED,
  END_AUTO_RETURN_SECONDS,
  END_LOCK_SECONDS,
  HIT_PENALTY_SECONDS,
  INVULNERABILITY_SECONDS,
  PLAYER_SIZE,
  PLAYER_SPEED,
  ROUND_SECONDS,
  SELECT_SECONDS,
  TIME_BONUS_PER_SECOND,
} from './config';
import { mapFor, nextSeed } from './mapgen';
import { ROUND_MAP } from './maps';
import { coresTaken, createState, enterNaming, startRound, startRoundOn } from './state';
import { step } from './step';
import { NO_INPUT, type GameState, type InputState } from './types';

const DT = 1 / 60;
const press = (p: Partial<InputState>): InputState => ({ ...NO_INPUT, ...p });
const half = PLAYER_SIZE / 2;

/** A playing state with all drones parked far from the player. */
function calm(over: Partial<GameState> = {}): GameState {
  const base = startRoundOn(ROUND_MAP);
  return {
    ...base,
    drones: base.drones.map(() => ({ x: 1500, y: 880, target: 0 })),
    ...over,
  };
}

function droneOnPlayer(s: GameState): GameState {
  return { ...s, drones: [{ x: s.x, y: s.y, target: 1 }, ...s.drones.slice(1)] };
}

describe('phases', () => {
  it('starts on the title screen', () => {
    expect(createState().phase).toBe('title');
  });

  it('does not start with a key held from the previous game', () => {
    let s = createState();
    s = step(s, press({ left: true }), DT);
    s = step(s, press({ left: true }), DT);
    expect(s.phase).toBe('title');
    s = step(s, NO_INPUT, DT);
    expect(s.phase).toBe('title');
    s = step(s, press({ left: true }), DT);
    expect(s.phase).toBe('select');
  });

  it('keeps a key held across the end of a round from skipping the screens', () => {
    const held = press({ right: true });
    let s: GameState = { ...calm(), timeLeft: DT };
    s = step(s, held, DT);
    expect(s.phase).toBe('end');
    s = step(s, held, END_LOCK_SECONDS + 1);
    expect(s.phase).toBe('end');
    s = step(s, held, DT);
    expect(s.phase).toBe('end');
    s = step(s, NO_INPUT, DT);
    s = step(s, held, DT);
    expect(s.phase).toBe('title');
    // The key is still held: the title must wait for a release too.
    s = step(s, held, DT);
    expect(s.phase).toBe('title');
  });

  it('ignores keys during the end lock, even after a release', () => {
    let s = step({ ...calm(), timeLeft: DT }, NO_INPUT, DT);
    expect(s.phase).toBe('end');
    s = step(s, NO_INPUT, DT);
    s = step(s, press({ up: true }), DT);
    expect(s.phase).toBe('end');
    s = step(s, NO_INPUT, END_LOCK_SECONDS);
    s = step(s, press({ up: true }), DT);
    expect(s.phase).toBe('title');
  });

  it('needs a fresh press after the lock when a key was pressed during it', () => {
    let s = step({ ...calm(), timeLeft: DT }, NO_INPUT, DT);
    s = step(s, NO_INPUT, DT);
    s = step(s, press({ left: true }), END_LOCK_SECONDS);
    expect(s.phase).toBe('end');
    s = step(s, press({ left: true }), DT);
    expect(s.phase).toBe('end');
    s = step(s, NO_INPUT, DT);
    s = step(s, press({ left: true }), DT);
    expect(s.phase).toBe('title');
  });

  it('returns to the title on its own after the timeout', () => {
    let s = step({ ...calm(), timeLeft: DT }, NO_INPUT, DT);
    s = step(s, NO_INPUT, END_AUTO_RETURN_SECONDS - 1);
    expect(s.phase).toBe('end');
    s = step(s, NO_INPUT, 1);
    expect(s.phase).toBe('title');
  });

  it('resets everything when a new round starts', () => {
    const dirty: GameState = {
      ...createState(),
      x: 900,
      y: 400,
      cores: [true, true, false],
      drones: [{ x: 1, y: 2, target: 3 }],
      timeLeft: 3,
      hits: 4,
      invulnerableLeft: 1,
      score: 999,
      phaseTime: 8,
      released: true,
    };
    const selecting = step(dirty, press({ up: true }), DT);
    expect(selecting.phase).toBe('select');
    const fresh = step(step(selecting, NO_INPUT, DT), press({ right: true }), DT);
    expect(fresh).toEqual(startRound(dirty.level, dirty.seed));
    expect(fresh.timeLeft).toBe(ROUND_SECONDS);
    expect(fresh.hits).toBe(0);
    expect(fresh.score).toBe(0);
    expect(coresTaken(fresh)).toBe(0);
    expect({ x: fresh.x, y: fresh.y }).toEqual(fresh.map.playerStart);
  });
});

describe('movement and walls', () => {
  it.each([
    ['left', { left: true }, -1, 0],
    ['right', { right: true }, 1, 0],
    ['up', { up: true }, 0, -1],
    ['down', { down: true }, 0, 1],
  ])('moves %s at constant speed', (_n, input, ux, uy) => {
    const s = calm({ x: 1200, y: 780 });
    const next = step(s, press(input), 0.1);
    expect(next.x).toBeCloseTo(s.x + ux * PLAYER_SPEED * 0.1);
    expect(next.y).toBeCloseTo(s.y + uy * PLAYER_SPEED * 0.1);
  });

  it('does not move without input and cancels opposite keys', () => {
    const s = calm();
    expect(step(s, NO_INPUT, 1).x).toBe(s.x);
    expect(step(s, press({ left: true, right: true }), 1).x).toBe(s.x);
  });

  it('stays inside the map', () => {
    const s = step(calm({ x: half, y: half }), press({ left: true, up: true }), 1);
    expect([s.x, s.y]).toEqual([half, half]);
  });

  it('is stopped by a wall and slides along it', () => {
    // Vertical wall x 300..330, y 0..640: the player is left of it.
    const s = calm({ x: 300 - half - 1, y: 100 });
    const next = step(s, press({ right: true, down: true }), DT);
    expect(next.x).toBe(300 - half);
    expect(next.y).toBeGreaterThan(s.y);
  });

  it('is stopped by a wall when moving vertically', () => {
    // Horizontal wall y 640..670, x 330..930: the player is above it.
    const s = calm({ x: 500, y: 640 - half - 1 });
    const next = step(s, press({ down: true }), DT);
    expect(next.y).toBe(640 - half);
  });

  it('never ends inside a wall over a long run', () => {
    let s = calm({ x: 500, y: 500 });
    const inputs = [press({ right: true, down: true }), press({ left: true, down: true })];
    for (let i = 0; i < 600; i++) {
      s = { ...step(s, inputs[Math.floor(i / 60) % 2] ?? NO_INPUT, DT), phase: 'playing', timeLeft: 50 };
      for (const w of ROUND_MAP.walls) {
        const overlap =
          s.x - half < w.x + w.w - 1e-9 &&
          s.x + half > w.x + 1e-9 &&
          s.y - half < w.y + w.h - 1e-9 &&
          s.y + half > w.y + 1e-9;
        expect(overlap).toBe(false);
      }
    }
  });
});

describe('walls with large time steps', () => {
  it('never crosses a wall, whatever dt is', () => {
    const start = calm({ x: 284, y: 80 });
    for (const dt of [0.1, 0.5, 1, 5, 100, 1e9]) {
      const s = step(start, press({ right: true }), dt);
      expect(s.x).toBe(300 - half);
      expect(s.y).toBe(80);
    }
  });

  it('still slides along a wall with a large dt', () => {
    const s = step(calm({ x: 284, y: 80 }), press({ right: true, down: true }), 1);
    expect(s.x).toBe(300 - half);
    expect(s.y).toBeGreaterThan(80);
  });
});

describe('drones', () => {
  it('cover the full distance with a large dt', () => {
    const s = step(startRoundOn(ROUND_MAP), NO_INPUT, 5);
    expect(s.drones[0]?.x).toBeCloseTo(690, 6);
    expect(s.drones[0]?.y).toBeCloseTo(840, 6);
  });

  it('give the same result for many laps as for the remainder', () => {
    const lap = 80 + 120 + 80 + 120;
    const a = step(startRoundOn(ROUND_MAP), NO_INPUT, 3.5);
    const b = step(startRoundOn(ROUND_MAP), NO_INPUT, 3.5 + (lap * 1000) / DRONE_SPEED);
    expect(b.drones[0]?.x).toBeCloseTo(a.drones[0]?.x ?? NaN, 3);
    expect(b.drones[0]?.y).toBeCloseTo(a.drones[0]?.y ?? NaN, 3);
  });

  it('move along their path at constant speed', () => {
    let s = calm();
    s = { ...s, drones: startRoundOn(ROUND_MAP).drones };
    const path = ROUND_MAP.dronePaths[1] ?? [];
    const a = path[0];
    const b = path[1];
    if (a === undefined || b === undefined) throw new Error('bad path');
    // Park the player far away from the drones' area: no collision in one second.
    s = { ...s, x: 100, y: 100 };
    for (let i = 0; i < 60; i++) s = step(s, NO_INPUT, DT);
    const d = s.drones[1];
    expect(d).toBeDefined();
    expect(Math.hypot((d?.x ?? 0) - a.x, (d?.y ?? 0) - a.y)).toBeCloseTo(DRONE_SPEED, 5);
  });

  it('loop back to their first point after a full lap', () => {
    const path = ROUND_MAP.dronePaths[1] ?? [];
    let length = 0;
    path.forEach((p, i) => {
      const q = path[(i + 1) % path.length];
      if (q) length += Math.hypot(q.x - p.x, q.y - p.y);
    });
    let s: GameState = { ...startRoundOn(ROUND_MAP), x: 100, y: 100 };
    const steps = Math.round((length / DRONE_SPEED) * 60);
    for (let i = 0; i < steps; i++) s = { ...step(s, NO_INPUT, DT), timeLeft: 70, invulnerableLeft: 9 };
    const first = path[0];
    const d = s.drones[1];
    // Rounding the lap to whole steps leaves at most one step of error.
    expect(Math.hypot((d?.x ?? NaN) - (first?.x ?? 0), (d?.y ?? NaN) - (first?.y ?? 0))).toBeLessThanOrEqual(
      DRONE_SPEED * DT,
    );
  });
});

describe('collisions', () => {
  it('collects a core on touch', () => {
    const core = ROUND_MAP.cores[0];
    if (core === undefined) throw new Error('no core');
    const s = step(calm({ x: core.x, y: core.y }), NO_INPUT, DT);
    expect(s.cores).toEqual([true, false, false]);
    expect(s.phase).toBe('playing');
  });

  it('a drone hit costs time, grants invulnerability and is counted', () => {
    const s = step(droneOnPlayer(calm()), NO_INPUT, DT);
    expect(s.hits).toBe(1);
    expect(s.timeLeft).toBeCloseTo(ROUND_SECONDS - DT - HIT_PENALTY_SECONDS);
    expect(s.invulnerableLeft).toBe(INVULNERABILITY_SECONDS);
  });

  it('a second collision during invulnerability does nothing', () => {
    let s = step(droneOnPlayer(calm()), NO_INPUT, DT);
    const timeAfterHit = s.timeLeft;
    s = step(droneOnPlayer(s), NO_INPUT, DT);
    expect(s.hits).toBe(1);
    expect(s.timeLeft).toBeCloseTo(timeAfterHit - DT);
  });

  it('can be hit again once the invulnerability is over', () => {
    let s = step(droneOnPlayer(calm()), NO_INPUT, DT);
    s = step(droneOnPlayer(s), NO_INPUT, INVULNERABILITY_SECONDS);
    expect(s.hits).toBe(1);
    s = step(droneOnPlayer(s), NO_INPUT, DT);
    expect(s.hits).toBe(2);
  });

  it('two drones on the player count as one hit', () => {
    const s0 = calm();
    const s = step(
      { ...s0, drones: s0.drones.map((d) => ({ ...d, x: s0.x, y: s0.y })) },
      NO_INPUT,
      DT,
    );
    expect(s.hits).toBe(1);
  });
});

describe('end of round and score', () => {
  it('the timer never goes below 0, not even with the penalty', () => {
    const s = step(droneOnPlayer(calm({ timeLeft: 3 })), NO_INPUT, DT);
    expect(s.timeLeft).toBe(0);
    expect(s.phase).toBe('end');
  });

  it('ends at 0 with partial score and no time bonus', () => {
    const s = step(calm({ timeLeft: DT / 2, cores: [true, true, false] }), NO_INPUT, DT);
    expect(s.phase).toBe('end');
    expect(s.score).toBe(2 * CORE_SCORE);
  });

  it('ends when all cores are taken, with the time bonus', () => {
    const core = ROUND_MAP.cores[2];
    if (core === undefined) throw new Error('no core');
    const s = step(
      calm({ x: core.x, y: core.y, cores: [true, true, false], timeLeft: 30.5 }),
      NO_INPUT,
      DT,
    );
    expect(s.phase).toBe('end');
    expect(s.score).toBe(3 * CORE_SCORE + 30 * TIME_BONUS_PER_SECOND);
  });

  it('keeps the round state on the end screen', () => {
    const s = step({ ...droneOnPlayer(calm({ timeLeft: 3 })), hits: 2 }, NO_INPUT, DT);
    expect(s.hits).toBe(3);
  });
});

describe('naming phase', () => {
  const naming = enterNaming({ ...startRoundOn(ROUND_MAP), phase: 'end', score: 3000 });

  it('keeps the results and resets the phase clock', () => {
    expect(naming.phase).toBe('naming');
    expect(naming.score).toBe(3000);
    expect(naming.phaseTime).toBe(0);
  });

  it('ignores arrow keys and never returns to the title by itself', () => {
    let s = naming;
    for (let i = 0; i < 60 * 120; i++) s = step(s, press({ left: true, up: true }), DT);
    expect(s.phase).toBe('naming');
    expect(s.x).toBe(naming.x);
    expect(s.score).toBe(3000);
  });
});

describe('determinism', () => {
  it('the same input script gives identical states', () => {
    const script: InputState[] = [];
    for (let i = 0; i < 1500; i++) {
      script.push(
        press({
          right: i % 200 < 90,
          down: i % 130 < 60,
          left: i % 200 >= 150,
          up: i % 130 >= 100,
        }),
      );
    }
    const run = (): GameState[] => {
      let s = createState();
      const states: GameState[] = [];
      s = step(s, NO_INPUT, DT);
      for (const input of script) {
        s = step(s, input, DT);
        states.push(s);
      }
      return states;
    };
    expect(run()).toEqual(run());
  });
});

describe('levels', () => {
  const parked = (level: 'easy' | 'normal' | 'hard' | 'death'): GameState => {
    const base = startRoundOn(ROUND_MAP, level);
    return { ...base, x: 100, y: 100, drones: base.drones.map(() => ({ x: 1500, y: 880, target: 0 })) };
  };

  it('ends the round on the first hit at death', () => {
    const before = droneOnPlayer({ ...parked('death'), cores: [true, true, false] });
    const after = step(before, NO_INPUT, DT);
    expect(after.phase).toBe('end');
    expect(after.hits).toBe(1);
    expect(after.timeLeft).toBeCloseTo(before.timeLeft - DT, 9);
    expect(after.score).toBe(2 * CORE_SCORE);
  });

  it('keeps going after ten hits at normal', () => {
    let s = parked('normal');
    for (let i = 0; i < 10; i++) {
      s = step(droneOnPlayer({ ...s, invulnerableLeft: 0 }), NO_INPUT, DT);
      expect(s.phase).toBe('playing');
    }
    expect(s.hits).toBe(10);
  });

  it('moves drones 170 units in a second at hard', () => {
    let s: GameState = { ...startRoundOn(ROUND_MAP, 'hard'), x: 100, y: 100, invulnerableLeft: 9 };
    const a = ROUND_MAP.dronePaths[1]?.[0];
    if (a === undefined) throw new Error('bad path');
    for (let i = 0; i < 60; i++) s = { ...step(s, NO_INPUT, DT), invulnerableLeft: 9 };
    const d = s.drones[1];
    expect(Math.hypot((d?.x ?? 0) - a.x, (d?.y ?? 0) - a.y)).toBeCloseTo(170, 5);
  });

  it('changes seed and map, and goes back to normal, after returning to the title', () => {
    const playing = startRound('hard', 3);
    const ended = step({ ...playing, timeLeft: DT }, NO_INPUT, DT);
    expect(ended.phase).toBe('end');
    const title = step(ended, NO_INPUT, END_AUTO_RETURN_SECONDS);
    expect(title.phase).toBe('title');
    expect(title.level).toBe('normal');
    expect(title.seed).toBe(nextSeed(playing.seed));
    expect(title.map).not.toBe(playing.map);
    expect(title.map).toEqual(mapFor('normal', title.seed));
  });

  it('plays two games in a row identically from the same seed', () => {
    const run = (): GameState[] => {
      let s = createState(5, 'hard');
      const states: GameState[] = [];
      for (let i = 0; i < 4000; i++) {
        s = step(
          s,
          press({ right: i % 40 < 25, down: i % 30 < 12, left: i % 40 >= 30, up: i % 30 >= 22 }),
          0.1,
        );
        states.push(s);
      }
      return states;
    };
    const a = run();
    expect(a).toEqual(run());
    expect(new Set(a.map((s) => s.seed)).size).toBeGreaterThan(2);
  });
});

describe('level choice', () => {
  const selecting = (over: Partial<GameState> = {}): GameState => ({
    ...createState(7),
    phase: 'select',
    released: true,
    ...over,
  });

  it('opens from the title with any arrow, at normal, without starting the round', () => {
    let s = step(createState(7), NO_INPUT, DT);
    s = step({ ...s, phaseTime: 3 }, press({ right: true }), DT);
    expect(s.phase).toBe('select');
    expect(s.level).toBe('normal');
    expect(s.phaseTime).toBe(0);
    expect(s.released).toBe(false);
  });

  it('goes down to death in three presses and the last one changes nothing', () => {
    let s = selecting();
    const levels: string[] = [];
    for (let i = 0; i < 4; i++) {
      s = step(s, press({ down: true }), DT);
      s = step(s, NO_INPUT, DT);
      levels.push(s.level);
    }
    expect(levels).toEqual(['hard', 'death', 'death', 'death']);
    expect(s.phase).toBe('select');
  });

  it('does nothing going up from easy, not even to the countdown', () => {
    let s = selecting({ level: 'easy', map: mapFor('easy', 7), phaseTime: 2 });
    s = step(s, press({ up: true }), 0.5);
    expect(s.level).toBe('easy');
    expect(s.phaseTime).toBe(2.5);
    expect(s.phase).toBe('select');
  });

  it('changes only one level while the key is held', () => {
    let s = selecting();
    for (let i = 0; i < 30; i++) s = step(s, press({ down: true }), DT);
    expect(s.level).toBe('hard');
  });

  it('resets the countdown on a change, keeps the seed and swaps the map', () => {
    const s = step(selecting({ phaseTime: 3 }), press({ up: true }), DT);
    expect(s.level).toBe('easy');
    expect(s.phaseTime).toBe(0);
    expect(s.seed).toBe(7);
    expect(s.map).toEqual(mapFor('easy', 7));
  });

  it('starts the round at the chosen level with right or left', () => {
    for (const key of ['right', 'left'] as const) {
      const s = step(selecting({ level: 'hard', map: mapFor('hard', 7) }), press({ [key]: true }), DT);
      expect(s).toEqual(startRound('hard', 7));
    }
  });

  it('starts by itself after the countdown', () => {
    let s = selecting({ level: 'hard', map: mapFor('hard', 7) });
    s = step(s, NO_INPUT, SELECT_SECONDS - 0.1);
    expect(s.phase).toBe('select');
    s = step(s, NO_INPUT, 0.1);
    expect(s).toEqual(startRound('hard', 7));
  });
});

describe('level choice on the select screen', () => {
  const seed = 11;
  const toSelect = (): GameState => ({ ...createState(seed, 'normal'), phase: 'select', released: true });
  for (const [name, input, level] of [
    ['down', press({ down: true }), 'hard'],
    ['up', press({ up: true }), 'easy'],
  ] as const) {
    it(`rebuilds the map state on ${name}`, () => {
      const s = step(toSelect(), input, DT);
      const expected = createState(seed, level);
      expect(s.level).toBe(level);
      expect(s.phase).toBe('select');
      expect(s.drones.length).toBe(s.map.dronePaths.length);
      expect(s.x).toBe(expected.x);
      expect(s.y).toBe(expected.y);
      expect(s.drones).toEqual(expected.drones);
    });
  }
});
