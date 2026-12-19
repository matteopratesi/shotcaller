// SPDX-License-Identifier: Apache-2.0
import { NO_INPUT, type GameState, type InputState } from '../game';
import { advise, rerouteCaller, type CallWord, type CallerMemory } from './caller';
import { ROUND_GRID, type Grid } from './grid';
import { withoutHop } from './legs';
import { findRoute, type Direction, type Route } from './route';
import { walk } from './sim';

/** The route is recomputed, when the player strays from it, at most this many times per second... */
export const REPLANS_PER_SECOND = 6;
/** ...or right away when the target core changes. */
export const REPLAN_INTERVAL = 1 / REPLANS_PER_SECOND;
/** Longest uninterrupted `wait`; after it the bot goes on for `SUPPRESS_WAIT_SECONDS`. */
export const MAX_WAIT_SECONDS = 2;
export const SUPPRESS_WAIT_SECONDS = 1.5;
/** Seconds the player is thought to go on in its direction before it can react to a new word. */
const REACTION_GUESS = 0.35;

/** Where the player will be when it can react to a new word: the route starts from there. */
function predictedStart(state: GameState, memory: BotMemory, caller: CallerMemory | null): { x: number; y: number } {
  const word = caller?.word ?? null;
  const here = { x: state.x, y: state.y };
  return word === null || memory.waiting ? here : walk(here, word, REACTION_GUESS);
}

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
  return { route: null, sinceReplan: 0, replans: 0, waiting: false, waitedFor: 0, suppressLeft: 0, caller: null };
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
  if (state.phase !== 'playing') return { memory: createBotMemory(), input: NO_INPUT, advice: null, escape: false };

  let { route, sinceReplan, replans, caller } = memory;
  sinceReplan += dt;
  const context = (c: CallerMemory | null) => ({
    waiting: memory.waiting,
    suppressWait: memory.suppressLeft > 0,
    caller: c,
    dt,
  });
  const targetTaken = route !== null && state.cores[route.core] === true;
  let advice = route === null || targetTaken ? null : advise(state, grid, route, context(caller));
  const mustReplan = route === null || targetTaken;
  const strayed = advice === null || advice.offRoute;
  if (mustReplan || (strayed && sinceReplan >= REPLAN_INTERVAL - 1e-9)) {
    const from = predictedStart(state, memory, caller);
    route = findRoute(grid, from.x, from.y, state.cores);
    if (route !== null) route = { ...route, legs: withoutHop(route.legs, from) };
    sinceReplan = 0;
    replans += 1;
    caller = route === null ? null : rerouteCaller(caller, route);
    advice = route === null ? null : advise(state, grid, route, context(caller));
  }
  if (advice !== null) caller = advice.caller;

  const idle = { ...memory, route, sinceReplan, replans, caller, waiting: false, waitedFor: 0 };
  if (route === null || advice === null) return { memory: idle, input: NO_INPUT, advice: null, escape: false };

  const isWait = advice.word === 'wait';
  let waitedFor = isWait ? memory.waitedFor + dt : 0;
  let suppressLeft = Math.max(0, memory.suppressLeft - dt);
  if (isWait && waitedFor >= MAX_WAIT_SECONDS) {
    waitedFor = 0;
    suppressLeft = SUPPRESS_WAIT_SECONDS;
  }
  return {
    memory: { route, sinceReplan, replans, waiting: isWait, waitedFor, suppressLeft, caller },
    input: isWait ? NO_INPUT : inputFor(advice.move),
    advice: advice.word,
    escape: advice.escape === true,
  };
}
