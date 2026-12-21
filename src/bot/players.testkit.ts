// SPDX-License-Identifier: Apache-2.0
import { LEVELS, NO_INPUT, generateMap, startRoundOn, type LevelId, PLAYER_SIZE, coresTaken, squareOverlapsRect, step, type GameMap, type GameState, type InputState } from '../game';
import { botStep, createBotMemory, inputFor } from './bot';
import { FLIP_SECONDS, MIN_WORD_SECONDS, type CallWord } from './caller';
import { oppositeOf, unitOf } from './legs';
import type { Direction } from './route';

const DT = 1 / 60;
/** Seconds past the time of the level a round may still take to end. */
const END_MARGIN = 5;
/** Distance from the reference point within which the player counts as standing still. */
const STILL_RADIUS = 10;

function squareOverlapsAnyWall(map: GameMap, x: number, y: number): boolean {
  return map.walls.some((wall) => squareOverlapsRect(x, y, PLAYER_SIZE + 8, wall));
}

/** Follows the longest time the player stays near a reference point, which moves when the player leaves it. */
function stillTracker(start: GameState): { track(state: GameState): void; longest(): number } {
  let anchor = { x: start.x, y: start.y };
  let still = 0;
  let longest = 0;
  return {
    track(state) {
      if (Math.hypot(state.x - anchor.x, state.y - anchor.y) > STILL_RADIUS) {
        anchor = { x: state.x, y: state.y };
        still = 0;
      } else {
        still += DT;
        longest = Math.max(longest, still);
      }
    },
    longest: () => longest,
  };
}

/** Fixed seed of the random choices (delays and slips) of the imprecise and the slow player. */
export const SEED = 4000;

/** Small deterministic generator (mulberry32) for the imprecise player. */
export function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GameReport {
  readonly cores: number;
  /** Longest time, in seconds, the player stays within 10 units of a reference point. */
  readonly longestStill: number;
  /** True when the round is over within the time of the level plus 5 seconds. */
  readonly ended: boolean;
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

export interface PlayerStyle {
  readonly minDelay: number;
  readonly maxDelay: number;
  /** Seconds the old key is held after a turn. */
  readonly overshoot: number;
  /** Chance per second of being pushed 20 units to the side. */
  readonly slipsPerSecond: number;
}

export const PRECISE: PlayerStyle = { minDelay: 0.3, maxDelay: 0.3, overshoot: 0, slipsPerSecond: 0 };
export const IMPRECISE: PlayerStyle = { minDelay: 0.3, maxDelay: 0.5, overshoot: 0.2, slipsPerSecond: 0.05 };
export const SLOW: PlayerStyle = { minDelay: 0.45, maxDelay: 0.7, overshoot: 0.25, slipsPerSecond: 0.05 };

/** A player that obeys the word on screen (the one in `bot.memory.hold`) after a delay, standing still on `wait`. */
export function followGame(start: GameState, index: number, style: PlayerStyle): GameReport {
  const random = generator(SEED + index);
  let state = start;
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
  const still = stillTracker(state);
  const isDirection = (w: CallWord | null): w is Direction => w !== null && w !== 'wait' && w !== 'go';
  const maxSteps = Math.ceil((LEVELS[start.level].roundSeconds + END_MARGIN) / DT);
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
      const u = unitOf(pressed);
      const sign = random() < 0.5 ? 1 : -1;
      const x = state.x - u.y * 20 * sign;
      const y = state.y + u.x * 20 * sign;
      if (!squareOverlapsAnyWall(state.map, x, y) && x > 20 && y > 20 && x < state.map.width - 20 && y < state.map.height - 20) {
        state = { ...state, x, y };
      }
    }
    time += DT;
    still.track(state);
    const cores = coresTaken(state);
    if (cores > coresSoFar) {
      coresSoFar = cores;
      sinceCore = 0;
    } else {
      sinceCore += DT;
      longestWithoutCore = Math.max(longestWithoutCore, sinceCore);
    }
  }
  return { cores: coresTaken(state), seconds: time, longestStill: still.longest(), ended: state.phase !== 'playing', changes, words, waits, shortWaits, escapes, hits: state.hits, longestWithoutCore, rushed };
}

export interface BotReport {
  readonly cores: number;
  readonly hits: number;
  readonly longestStill: number;
  readonly ended: boolean;
}

/** Plays the bot alone from `start`, after an idle delay that depends on the game `index`. */
export function playBot(start: GameState, index: number): BotReport {
  let state = start;
  const idleSteps = Math.round(((index % 20) * 0.37) / DT);
  for (let i = 0; i < idleSteps; i++) state = step(state, NO_INPUT, DT);
  let memory = createBotMemory();
  const still = stillTracker(state);
  const maxSteps = Math.ceil((LEVELS[start.level].roundSeconds + END_MARGIN) / DT);
  for (let i = 0; i < maxSteps && state.phase === 'playing'; i++) {
    const bot = botStep(memory, state, DT);
    memory = bot.memory;
    state = step(state, bot.input, DT);
    still.track(state);
  }
  return { cores: coresTaken(state), hits: state.hits, longestStill: still.longest(), ended: state.phase !== 'playing' };
}
/** Minimum seconds left when the bot has taken every battery for a seed to be verified. */
export const VERIFY_SPARE_SECONDS = 10;

/** Whether the bot, starting at once on a fresh round of the generated map, takes every battery with no hit and time to spare. */
export function botVerifies(level: LevelId, generatorSeed: number): boolean {
  let state = startRoundOn(generateMap(LEVELS[level], generatorSeed), level);
  let memory = createBotMemory();
  const maxSteps = Math.ceil(LEVELS[level].roundSeconds / DT);
  for (let i = 0; i < maxSteps && state.phase === 'playing'; i++) {
    const bot = botStep(memory, state, DT);
    memory = bot.memory;
    state = step(state, bot.input, DT);
  }
  return coresTaken(state) === state.cores.length && state.hits === 0 && state.timeLeft >= VERIFY_SPARE_SECONDS;
}

/** Number of maps per level: 20 in `npm test`, `SOAK_GAMES` (1 to `SOAK_GAMES`) when the variable is set. */
export function mapCount(): number {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  const value = Number(env?.SOAK_GAMES);
  return Number.isInteger(value) && value > 0 ? value : 20;
}

/** True when `SOAK_GAMES` is set to a whole number above zero. */
export function isSoak(): boolean {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  const value = Number(env?.SOAK_GAMES);
  return Number.isInteger(value) && value > 0;
}
