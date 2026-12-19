// SPDX-License-Identifier: Apache-2.0
import { NO_INPUT, type GameState, type InputState } from '../game';
import { EMPTY_HOLD, advise, holdWord, predictedStart, rerouteCaller, type CallWord, type CallerMemory, type WordHold } from './caller';
import { gridFor, type Grid } from './grid';
import { withoutHop } from './legs';
import { findRoute, type Direction, type Route } from './route';

/** The route is recomputed, when the player strays from it, at most this many times per second... */
export const REPLANS_PER_SECOND = 6;
/** ...or right away when the target core changes. */
export const REPLAN_INTERVAL = 1 / REPLANS_PER_SECOND;
/** Longest uninterrupted `wait`; after it the bot goes on for `SUPPRESS_WAIT_SECONDS`. */
export const MAX_WAIT_SECONDS = 4;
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
  /** What the caller remembers: the leg, the word, the stuck clock. */
  readonly caller: CallerMemory | null;
  /** The word the player reads and for how long: what the caller must know. */
  readonly hold: WordHold;
}

export interface BotStep {
  readonly memory: BotMemory;
  readonly input: InputState;
  /** What the caller says now; null when there is nothing to say. */
  readonly advice: CallWord | null;
  /** True when `advice` is an escape direction, to be shown at once. */
  readonly escape: boolean;
}

export function createBotMemory(): BotMemory {
  return { route: null, sinceReplan: 0, replans: 0, waiting: false, waitedFor: 0, suppressLeft: 0, caller: null, hold: EMPTY_HOLD };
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
  grid: Grid = gridFor(state.map),
): BotStep {
  if (state.phase !== 'playing') return { memory: createBotMemory(), input: NO_INPUT, advice: null, escape: false };

  let { route, sinceReplan, replans, caller } = memory;
  sinceReplan += dt;
  const context = (c: CallerMemory | null, seconds: number) => ({
    waiting: memory.waiting,
    suppressWait: memory.suppressLeft > 0,
    caller: c,
    dt: seconds,
    hold: memory.hold,
  });
  const targetTaken = route !== null && state.cores[route.core] === true;
  let advice = route === null || targetTaken ? null : advise(state, grid, route, context(caller, dt));
  if (advice !== null) caller = advice.caller;
  const mustReplan = route === null || targetTaken;
  const strayed = advice === null || advice.offRoute;
  if (mustReplan || advice?.replan === true || (strayed && sinceReplan >= REPLAN_INTERVAL - 1e-9)) {
    const from = predictedStart(state, caller, memory.hold);
    route = findRoute(grid, from.x, from.y, state.cores);
    if (route !== null) route = { ...route, legs: withoutHop(route.legs, from, state.map) };
    sinceReplan = 0;
    replans += 1;
    caller = route === null ? null : rerouteCaller(caller, route);
    advice = route === null ? null : advise(state, grid, route, context(caller, 0));
    if (advice !== null) caller = advice.caller;
  }

  const idle = { ...memory, route, sinceReplan, replans, caller, waiting: false, waitedFor: 0, hold: EMPTY_HOLD };
  if (route === null || advice === null) return { memory: idle, input: NO_INPUT, advice: null, escape: false };

  const isWait = advice.word === 'wait';
  let waitedFor = isWait ? memory.waitedFor + dt : 0;
  let suppressLeft = Math.max(0, memory.suppressLeft - dt);
  if (isWait && waitedFor >= MAX_WAIT_SECONDS) {
    waitedFor = 0;
    suppressLeft = SUPPRESS_WAIT_SECONDS;
  }
  const escape = advice.escape === true;
  const hold = holdWord(memory.hold, advice.word, dt, escape);
  return {
    memory: { route, sinceReplan, replans, waiting: isWait, waitedFor, suppressLeft, caller, hold },
    input: isWait ? NO_INPUT : inputFor(advice.move),
    advice: advice.word,
    escape,
  };
}
