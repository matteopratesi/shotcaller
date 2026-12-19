// SPDX-License-Identifier: Apache-2.0
import {
  CORE_RADIUS,
  CORE_SCORE,
  DRONE_RADIUS,
  DRONE_SPEED,
  END_AUTO_RETURN_SECONDS,
  END_LOCK_SECONDS,
  HIT_PENALTY_SECONDS,
  INVULNERABILITY_SECONDS,
  PLAYER_SIZE,
  PLAYER_SPEED,
  TIME_BONUS_PER_SECOND,
} from './config';
import { circleTouchesSquare, squareOverlapsRect } from './geometry';
import { ROUND_MAP } from './maps';
import { coresTaken, createState, startRound } from './state';
import type { Drone, GameState, InputState } from './types';

/** Longest single move of the player; below the thinnest wall (30 units). */
const MAX_SUBSTEP = 16;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function anyKey(input: InputState): boolean {
  return input.left || input.right || input.up || input.down;
}

/** Moves the player one axis at a time so it slides along walls. */
function movePlayer(x: number, y: number, input: InputState, dt: number): { x: number; y: number } {
  let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }
  const half = PLAYER_SIZE / 2;

  // Each axis is travelled in sub-steps shorter than the thinnest wall, so a
  // large dt can never jump over a wall. Distance beyond the map size cannot
  // change the result, so it is capped to keep the loop bounded.
  const stepsFor = (distance: number, extent: number): number =>
    Math.ceil(Math.min(Math.abs(distance), extent) / MAX_SUBSTEP);

  let nx = x;
  const xSteps = stepsFor(dx * PLAYER_SPEED * dt, ROUND_MAP.width);
  for (let i = 0; i < xSteps; i++) {
    const length = Math.min(Math.abs(dx * PLAYER_SPEED * dt), ROUND_MAP.width) / xSteps;
    nx = clamp(nx + Math.sign(dx) * length, half, ROUND_MAP.width - half);
    for (const wall of ROUND_MAP.walls) {
      if (!squareOverlapsRect(nx, y, PLAYER_SIZE, wall)) continue;
      nx = dx > 0 ? wall.x - half : wall.x + wall.w + half;
    }
  }

  let ny = y;
  const ySteps = stepsFor(dy * PLAYER_SPEED * dt, ROUND_MAP.height);
  for (let i = 0; i < ySteps; i++) {
    const length = Math.min(Math.abs(dy * PLAYER_SPEED * dt), ROUND_MAP.height) / ySteps;
    ny = clamp(ny + Math.sign(dy) * length, half, ROUND_MAP.height - half);
    for (const wall of ROUND_MAP.walls) {
      if (!squareOverlapsRect(nx, ny, PLAYER_SIZE, wall)) continue;
      ny = dy > 0 ? wall.y - half : wall.y + wall.h + half;
    }
  }
  return { x: nx, y: ny };
}

/** Moves a drone along its closed path at constant speed. */
export function moveDrone(drone: Drone, path: readonly { x: number; y: number }[], dt: number): Drone {
  let { x, y, target } = drone;
  if (path.length === 0) return drone;
  let remaining = DRONE_SPEED * dt;

  // Whole laps bring the drone back to the same spot: drop them first.
  let lap = 0;
  for (let i = 0; i < path.length; i++) {
    const from = path[i];
    const to = path[(i + 1) % path.length];
    if (from !== undefined && to !== undefined) lap += Math.hypot(to.x - from.x, to.y - from.y);
  }
  if (lap <= 0) return drone;
  remaining %= lap;

  // Zero-length legs consume nothing, so a lap with positive length always
  // finishes within one lap of legs (plus the partial leg we start on).
  for (let i = 0; i <= path.length && remaining > 0; i++) {
    const goal = path[target];
    if (goal === undefined) break;
    const dist = Math.hypot(goal.x - x, goal.y - y);
    if (remaining >= dist) {
      x = goal.x;
      y = goal.y;
      remaining -= dist;
      target = (target + 1) % path.length;
    } else {
      x += ((goal.x - x) / dist) * remaining;
      y += ((goal.y - y) / dist) * remaining;
      remaining = 0;
    }
  }
  return { x, y, target };
}

function finishRound(state: GameState): GameState {
  const taken = coresTaken(state);
  const all = taken === state.cores.length;
  const bonus = all ? Math.floor(state.timeLeft) * TIME_BONUS_PER_SECOND : 0;
  return { ...state, phase: 'end', score: taken * CORE_SCORE + bonus, phaseTime: 0, released: false };
}

function stepPlaying(state: GameState, input: InputState, dt: number): GameState {
  const pos = movePlayer(state.x, state.y, input, dt);
  const drones = state.drones.map((d, i) => moveDrone(d, ROUND_MAP.dronePaths[i] ?? [], dt));
  let timeLeft = Math.max(0, state.timeLeft - dt);
  let invulnerableLeft = Math.max(0, state.invulnerableLeft - dt);
  let hits = state.hits;

  const cores = state.cores.map(
    (taken, i) => {
      const core = ROUND_MAP.cores[i];
      return (
        taken ||
        (core !== undefined && circleTouchesSquare(core.x, core.y, CORE_RADIUS, pos.x, pos.y, PLAYER_SIZE))
      );
    },
  );

  // At most one hit per step; none while invulnerable.
  if (
    invulnerableLeft === 0 &&
    drones.some((d) => circleTouchesSquare(d.x, d.y, DRONE_RADIUS, pos.x, pos.y, PLAYER_SIZE))
  ) {
    hits += 1;
    timeLeft = Math.max(0, timeLeft - HIT_PENALTY_SECONDS);
    invulnerableLeft = INVULNERABILITY_SECONDS;
  }

  const next: GameState = {
    ...state,
    x: pos.x,
    y: pos.y,
    cores,
    drones,
    timeLeft,
    hits,
    invulnerableLeft,
    phaseTime: state.phaseTime + dt,
  };
  return timeLeft <= 0 || cores.every(Boolean) ? finishRound(next) : next;
}

/** Advances the game by `dt` seconds. Pure: returns a new state. */
export function step(state: GameState, input: InputState, dt: number): GameState {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const pressed = anyKey(input);
  switch (state.phase) {
    case 'title':
      if (!pressed) return { ...state, phaseTime: state.phaseTime + safeDt, released: true };
      if (state.released) return startRound();
      return { ...state, phaseTime: state.phaseTime + safeDt };
    case 'playing':
      return stepPlaying(state, input, safeDt);
    case 'end': {
      const phaseTime = state.phaseTime + safeDt;
      // A release only counts once the lock is over.
      const released = state.released || (!pressed && phaseTime >= END_LOCK_SECONDS);
      if (phaseTime >= END_AUTO_RETURN_SECONDS) return createState();
      if (pressed && released && phaseTime >= END_LOCK_SECONDS) return createState();
      return { ...state, phaseTime, released };
    }
    case 'naming':
      // Arrow keys do nothing here and the screen stays until the names are done.
      return { ...state, phaseTime: state.phaseTime + safeDt };
  }
}
