// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { NO_INPUT, ROUND_MAP, ROUND_SECONDS, coresTaken, startRoundOn, step, type GameState } from '../game';
import { botStep, createBotMemory } from './bot';

const DT = 1 / 60;
const MARGIN_SECONDS = 5;
const MAX_STILL_SECONDS = 5;
const STILL_RADIUS = 10;
const MIN_AVERAGE_CORES = 3;
const MAX_AVERAGE_HITS = 0.1;
const MAX_TIME_RATIO = 1.5;

/** Number of games: 5 in `npm test`, 200 with `npm run soak` (SOAK_GAMES=200). */
function gameCount(): number {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  const value = Number(env?.SOAK_GAMES);
  return Number.isInteger(value) && value > 0 ? value : 5;
}

interface GameResult {
  readonly cores: number;
  readonly hits: number;
  readonly seconds: number;
  readonly longestStill: number;
  readonly sawNaN: boolean;
  readonly reachedEnd: boolean;
  readonly millis: number;
}

function hasNaN(state: GameState): boolean {
  const numbers = [state.x, state.y, state.timeLeft, state.invulnerableLeft, state.score, state.phaseTime];
  for (const d of state.drones) numbers.push(d.x, d.y);
  return numbers.some((n) => !Number.isFinite(n));
}

/** Plays one whole round with the pure step. Game `index` starts after an idle delay, so games differ. */
function playGame(index: number): GameResult {
  const started = performance.now();
  let state = startRoundOn(ROUND_MAP);
  const idleSteps = Math.round(((index % 20) * 0.37) / DT);
  for (let i = 0; i < idleSteps; i++) state = step(state, NO_INPUT, DT);

  let memory = createBotMemory();
  let anchor = { x: state.x, y: state.y };
  let still = 0;
  let longestStill = 0;
  let sawNaN = false;
  let seconds = 0;
  const maxSteps = Math.ceil((ROUND_SECONDS + MARGIN_SECONDS) / DT);
  for (let i = 0; i < maxSteps && state.phase === 'playing'; i++) {
    const bot = botStep(memory, state, DT);
    memory = bot.memory;
    state = step(state, bot.input, DT);
    seconds += DT;
    sawNaN ||= hasNaN(state);
    if (Math.hypot(state.x - anchor.x, state.y - anchor.y) > STILL_RADIUS) {
      anchor = { x: state.x, y: state.y };
      still = 0;
    } else {
      still += DT;
      longestStill = Math.max(longestStill, still);
    }
  }
  return {
    cores: coresTaken(state),
    hits: state.hits,
    seconds,
    longestStill,
    sawNaN,
    reachedEnd: state.phase === 'end',
    millis: performance.now() - started,
  };
}

function mean(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
}

describe('bot soak', () => {
  it('plays whole rounds without stalling, NaN or slowing down', { timeout: 600_000 }, () => {
    const games = gameCount();
    const started = performance.now();
    const results = Array.from({ length: games }, (_, i) => playGame(i));
    const totalSeconds = (performance.now() - started) / 1000;
    const averageCores = mean(results.map((r) => r.cores));
    const averageHits = mean(results.map((r) => r.hits));
    console.log(
      `soak: ${games} games, average cores ${averageCores.toFixed(2)}, average hits ${averageHits.toFixed(2)}, total time ${totalSeconds.toFixed(1)} s`,
    );

    for (const r of results) {
      expect(r.reachedEnd).toBe(true);
      expect(r.seconds).toBeLessThanOrEqual(ROUND_SECONDS + MARGIN_SECONDS);
      expect(r.sawNaN).toBe(false);
      expect(r.longestStill).toBeLessThanOrEqual(MAX_STILL_SECONDS);
    }

    const window = Math.min(20, Math.floor(games / 2));
    // A single game has no later games to compare with: the ratio would be NaN.
    if (window > 0) {
      const first = mean(results.slice(0, window).map((r) => r.millis));
      const lastTimes = mean(results.slice(games - window).map((r) => r.millis));
      expect(lastTimes / first).toBeLessThan(MAX_TIME_RATIO);
    }

    expect(averageCores).toBeGreaterThanOrEqual(MIN_AVERAGE_CORES);
    expect(averageHits).toBeLessThanOrEqual(MAX_AVERAGE_HITS);
  });
});
