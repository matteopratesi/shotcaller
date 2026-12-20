// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { DRONE_SPEED, LEVELS, NO_INPUT, ROUND_MAP, startRound, startRoundOn, step, type GameState } from '../game';
import { gridFor } from './grid';
import { inputFor } from './bot';
import { findRoute } from './route';
import { WALL_LATE, droneTimeline, followAct, holdAct, simulate } from './sim';

const DT = 1 / 60;

/** A state with only drone 2 on the map; the others are far away and stay out of the way. */
function withDrone2(px: number, py: number, x: number, y: number, target: number): GameState {
  const base = startRoundOn(ROUND_MAP);
  return {
    ...base,
    x: px,
    y: py,
    drones: base.drones.map((d, i) => (i === 2 ? { x, y, target } : { x: -5000, y: -5000, target: d.target })),
  };
}

describe('droneTimeline', () => {
  it('matches the step of the game for every drone over 10 seconds', () => {
    const lap = startRoundOn(ROUND_MAP);
    // Also a drone caught in the middle of a leg, and one that is off its path.
    let middle = startRoundOn(ROUND_MAP);
    for (let i = 0; i < 200; i++) middle = step(middle, NO_INPUT, DT);
    const off: GameState = { ...lap, drones: lap.drones.map((d, i) => (i === 1 ? { x: 1200, y: 300, target: 0 } : d)) };
    for (const start of [lap, middle, off]) {
      const timeline = droneTimeline(start);
      let state = start;
      let worst = 0;
      for (let k = 1; k <= 600; k++) {
        state = step(state, NO_INPUT, DT);
        for (let i = 0; i < state.drones.length; i++) {
          const real = state.drones[i];
          const guess = timeline.at(i, k * DT);
          if (real !== undefined) worst = Math.max(worst, Math.hypot(real.x - guess.x, real.y - guess.y));
        }
      }
      expect(worst).toBeLessThan(0.01);
    }
  });

  it('matches the step of the game over 10 seconds on a generated map at hard', () => {
    const start = startRound('hard', 1);
    const timeline = droneTimeline(start);
    expect(start.drones.length).toBe(LEVELS.hard.drones);
    expect(timeline.count).toBe(start.drones.length);
    let state = start;
    let worst = 0;
    for (let k = 1; k <= 600; k++) {
      state = step({ ...state, timeLeft: 70, invulnerableLeft: 9 }, NO_INPUT, DT);
      for (let i = 0; i < state.drones.length; i++) {
        const real = state.drones[i];
        const guess = timeline.at(i, k * DT);
        if (real !== undefined) worst = Math.max(worst, Math.hypot(real.x - guess.x, real.y - guess.y));
      }
    }
    expect(worst).toBeLessThan(0.01);
  });
});

describe('simulate', () => {
  it('follows the legs like a player that presses the word of each leg', () => {
    const state: GameState = { ...startRoundOn(ROUND_MAP), drones: [] };
    const route = findRoute(gridFor(ROUND_MAP), state.x, state.y, [false, false, false]);
    if (route === null) throw new Error('no route');
    const timeline = droneTimeline(state);
    // The reference: presses the word of the leg until its end, then the next one.
    let real = state;
    let index = 0;
    let blocked = 0;
    const reference: { x: number; y: number }[] = [];
    for (let k = 1; k <= 120; k++) {
      const leg = route.legs[index];
      if (leg === undefined) break;
      const u = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] }[leg.dir];
      const travelled = (real.x - leg.from.x) * (u[0] ?? 0) + (real.y - leg.from.y) * (u[1] ?? 0);
      // An open leg turns at its end, a wall leg 0.12 seconds after the wall has stopped the player.
      const turn = leg.overrun === undefined ? travelled >= leg.length : blocked >= WALL_LATE;
      if (turn && route.legs[index + 1] !== undefined) {
        index += 1;
        blocked = 0;
      }
      const before = real;
      real = step(real, inputFor(route.legs[index]?.dir ?? null), DT);
      blocked = Math.hypot(real.x - before.x, real.y - before.y) < 1e-6 ? blocked + DT : 0;
      if (k === 60 || k === 120) reference.push({ x: real.x, y: real.y });
    }
    const from = { x: state.x, y: state.y };
    [1, 2].forEach((seconds, i) => {
      const sim = simulate(ROUND_MAP, DRONE_SPEED, from, [followAct(seconds)], { legs: route.legs, index: 0 }, timeline, 0);
      const ref = reference[i];
      expect(Math.hypot(sim.end.x - (ref?.x ?? 0), sim.end.y - (ref?.y ?? 0))).toBeLessThan(30);
    });
  });

  it('finds the hit of a player standing on the lane of a drone, and none well away from it', () => {
    // Drone 2 leaves (480, 70) towards (820, 70) at 140 units per second.
    const onLane = withDrone2(760, 70, 480, 70, 1);
    const hit = simulate(ROUND_MAP, DRONE_SPEED, onLane, [holdAct(null, 3)], { legs: [], index: 0 }, droneTimeline(onLane), 0);
    expect(hit.hitAt).toBeGreaterThan(1.7);
    expect(hit.hitAt).toBeLessThan(2.1);
    expect(hit.minGap).toBeLessThan(0);
    const aside = withDrone2(760, 130, 480, 70, 1);
    const clear = simulate(ROUND_MAP, DRONE_SPEED, aside, [holdAct(null, 3)], { legs: [], index: 0 }, droneTimeline(aside), 0);
    expect(clear.hitAt).toBe(Infinity);
    expect(clear.minGap).toBeGreaterThan(0);
  });

  it('ignores a hit while the player is immune', () => {
    // The drone reaches this player after 1 second and is past it again after 1.5 seconds.
    const state = withDrone2(654, 70, 480, 70, 1);
    const timeline = droneTimeline(state);
    const acts = [holdAct(null, 3)];
    expect(simulate(ROUND_MAP, DRONE_SPEED, state, acts, { legs: [], index: 0 }, timeline, 0).hitAt).toBeCloseTo(1, 0);
    expect(simulate(ROUND_MAP, DRONE_SPEED, state, acts, { legs: [], index: 0 }, timeline, 0, 1.5).hitAt).toBe(Infinity);
  });

  it('sees a drone that touches the player between two samples', () => {
    // The drone dips 3.5 units towards the player and back within one sample: gap 2 at both samples.
    const dip = (t: number) => 536 - 140 * Math.max(0, Math.min(t, 0.05 - t));
    const timeline = { count: 1, at: (_i: number, t: number) => ({ x: t >= 0.05 ? 536 : dip(t), y: 500 }) };
    const state = withDrone2(500, 500, 536, 500, 0);
    const result = simulate(ROUND_MAP, DRONE_SPEED, { x: state.x, y: state.y }, [holdAct(null, 0.1)], { legs: [], index: 0 }, timeline, 0);
    expect(result.hitAt).toBeLessThan(0.05);
    expect(result.minGap).toBeLessThan(0);
  });

  it('walks the samples between steps against the walls', () => {
    // The wall stops the player at x = 666: at 1/60 s the game gives 668, a straight line 670.
    const state: GameState = {
      ...startRoundOn(ROUND_MAP),
      x: 672,
      y: 707.8,
      drones: startRoundOn(ROUND_MAP).drones.map((d, i) => (i === 0 ? { x: 690, y: 743.5, target: 0 } : { x: -5000, y: -5000, target: d.target })),
    };
    const result = simulate(ROUND_MAP, DRONE_SPEED, { x: state.x, y: state.y }, [holdAct('left', 0.05)], { legs: [], index: 0 }, droneTimeline(state), 0);
    expect(result.hitAt).toBe(Infinity);
  });
});
