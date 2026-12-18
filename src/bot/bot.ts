// SPDX-License-Identifier: Apache-2.0
import { NO_INPUT, PLAYER_SPEED, type GameState, type InputState, type Vec } from '../game';
import { advise, type CallWord, type Said } from './caller';
import { ROUND_GRID, type Grid } from './grid';
import { findRoute, type Direction, type Route } from './route';

/** The route is recomputed, when the player strays from it, at most this many times per second... */
export const REPLANS_PER_SECOND = 6;
/** ...or right away when the target core changes. */
export const REPLAN_INTERVAL = 1 / REPLANS_PER_SECOND;
/** Longest uninterrupted `wait`; after it the bot goes on for `SUPPRESS_WAIT_SECONDS`. */
export const MAX_WAIT_SECONDS = 2;
export const SUPPRESS_WAIT_SECONDS = 1.5;

/** Everything the bot remembers between two steps. Passed in and returned, never global. */
export interface BotMemory {
  readonly route: Route | null;
  /** Seconds since the route was computed. */
  readonly sinceReplan: number;
  /** Number of searches run so far in this round. */
  readonly replans: number;
  /** True when the previous advice was `wait`. */
  readonly waiting: boolean;
  readonly waitedFor: number;
  readonly suppressLeft: number;
  /** The leg of the route the player is on. */
  readonly legIndex: number;
  /** The last direction said. */
  readonly said: Said | null;
  /** Where the player was at the previous step, to know how it moves. */
  readonly last: Vec | null;
}

export interface BotStep {
  readonly memory: BotMemory;
  readonly input: InputState;
  /** What the caller says now; null when there is nothing to say. */
  readonly advice: CallWord | null;
}

export function createBotMemory(): BotMemory {
  return { route: null, sinceReplan: 0, replans: 0, waiting: false, waitedFor: 0, suppressLeft: 0, legIndex: 0, said: null, last: null };
}

export function inputFor(direction: Direction | null): InputState {
  if (direction === null) return NO_INPUT;
  return {
    left: direction === 'left',
    right: direction === 'right',
    up: direction === 'up',
    down: direction === 'down',
  };
}

/**
 * One bot step: follows the route to the closest core, stopping when the caller says `wait`.
 * Pure and deterministic; outside the `playing` phase it resets and presses nothing.
 */
export function botStep(
  memory: BotMemory,
  state: GameState,
  dt: number,
  grid: Grid = ROUND_GRID,
): BotStep {
  if (state.phase !== 'playing') return { memory: createBotMemory(), input: NO_INPUT, advice: null };

  let { route, sinceReplan, replans, legIndex } = memory;
  sinceReplan += dt;
  const velocity: Vec =
    memory.last === null || dt <= 0
      ? { x: 0, y: 0 }
      : {
          x: Math.max(-PLAYER_SPEED, Math.min(PLAYER_SPEED, (state.x - memory.last.x) / dt)),
          y: Math.max(-PLAYER_SPEED, Math.min(PLAYER_SPEED, (state.y - memory.last.y) / dt)),
        };
  const last = { x: state.x, y: state.y };
  const context = (index: number) => ({
    velocity,
    waiting: memory.waiting,
    suppressWait: memory.suppressLeft > 0,
    legIndex: index,
    said: memory.said,
  });
  const targetTaken = route !== null && state.cores[route.core] === true;
  let advice = route === null || targetTaken ? null : advise(state, grid, route, context(legIndex));
  const mustReplan = route === null || targetTaken;
  const strayed = advice === null || advice.offRoute;
  if (mustReplan || (strayed && sinceReplan >= REPLAN_INTERVAL - 1e-9)) {
    route = findRoute(grid, state.x, state.y, state.cores);
    sinceReplan = 0;
    replans += 1;
    legIndex = 0;
    advice = route === null ? null : advise(state, grid, route, context(0));
  } else if (advice !== null) {
    legIndex = advice.legIndex;
  }

  const idle = { ...memory, route, sinceReplan, replans, legIndex, last, waiting: false, waitedFor: 0 };
  if (route === null || advice === null) return { memory: idle, input: NO_INPUT, advice: null };

  const isWait = advice.word === 'wait';
  let waitedFor = isWait ? memory.waitedFor + dt : 0;
  let suppressLeft = Math.max(0, memory.suppressLeft - dt);
  if (isWait && waitedFor >= MAX_WAIT_SECONDS) {
    waitedFor = 0;
    suppressLeft = SUPPRESS_WAIT_SECONDS;
  }
  let said = memory.said === null ? null : { ...memory.said, age: memory.said.age + dt };
  if (advice.word !== 'wait' && advice.word !== 'go' && advice.end !== null) {
    said =
      said !== null && said.dir === advice.word
        ? { ...said, end: advice.end }
        : { dir: advice.word, age: 0, end: advice.end };
  }
  return {
    memory: { route, sinceReplan, replans, waiting: isWait, waitedFor, suppressLeft, legIndex, said, last },
    input: isWait ? NO_INPUT : inputFor(advice.move),
    advice: advice.word,
  };
}
