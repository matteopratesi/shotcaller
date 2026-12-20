// SPDX-License-Identifier: Apache-2.0
import { botStep, createBotMemory, type BotMemory, type CallWord } from './bot';
import {
  DEFAULT_LEVEL,
  NO_INPUT,
  createState,
  nextSeed,
  startRound,
  type GameState,
  type InputState,
} from './game';

/** Seconds on the title screen, without keys, before the demo starts. */
export const DEMO_IDLE_SECONDS = 20;

/** State of the attract mode. */
export interface Demo {
  /** Seconds spent on the title screen with no key pressed. */
  readonly idle: number;
  /** True while the bot is playing a demo round. */
  readonly active: boolean;
  readonly memory: BotMemory;
}

export interface DemoFrame {
  readonly demo: Demo;
  /** The state to step: the one given, or a new one when the demo starts or is interrupted. */
  readonly state: GameState;
  /** The input to step with: the keys, or the bot's presses during a demo. */
  readonly input: InputState;
  /** What the caller says during a demo; null otherwise. */
  readonly advice: CallWord | null;
}

export function createDemo(): Demo {
  return { idle: 0, active: false, memory: createBotMemory() };
}

function anyKey(keys: InputState): boolean {
  return keys.left || keys.right || keys.up || keys.down;
}

/**
 * Decides, before each game step, who drives the game. After `DEMO_IDLE_SECONDS` on the title
 * with no key the bot plays a real round. An arrow key stops it and returns to the title; the
 * key must be released and pressed again to play. When the round ends the demo is over and the
 * normal end screen follows. Pure: the clock is the `dt` passed in.
 */
export function advanceDemo(demo: Demo, state: GameState, keys: InputState, dt: number): DemoFrame {
  const pressed = anyKey(keys);
  if (demo.active) {
    if (state.phase !== 'playing') return { demo: createDemo(), state, input: keys, advice: null };
    if (pressed) return { demo: createDemo(), state: createState(nextSeed(state.seed)), input: keys, advice: null };
    const bot = botStep(demo.memory, state, dt);
    return { demo: { ...demo, memory: bot.memory }, state, input: bot.input, advice: bot.advice };
  }
  const idle = state.phase === 'title' && !pressed ? demo.idle + dt : 0;
  if (idle >= DEMO_IDLE_SECONDS) {
    return {
      demo: { idle: 0, active: true, memory: createBotMemory() },
      state: startRound(DEFAULT_LEVEL, state.seed),
      input: NO_INPUT,
      advice: null,
    };
  }
  return { demo: { ...demo, idle }, state, input: keys, advice: null };
}
