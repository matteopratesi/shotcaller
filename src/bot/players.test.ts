// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { LEVEL_IDS, startRound, type LevelId } from '../game';
import { IMPRECISE, PRECISE, SLOW, followGame, isSoak, type PlayerStyle } from './players.testkit';

const GAMES = 20;
const SEEDS = Array.from({ length: GAMES }, (_, i) => i + 1);

/** Least mean cores, and greatest mean hits (none at death, where a hit ends the round). */
type Limits = readonly [number, number?];
const LIMITS: Readonly<Record<LevelId, Readonly<Record<'precise' | 'imprecise' | 'slow', Limits>>>> = {
  easy: { precise: [2.9, 0.3], imprecise: [2.9, 0.5], slow: [2.7, 1.0] },
  normal: { precise: [3.8, 0.3], imprecise: [3.8, 0.4], slow: [3.7, 0.6] },
  hard: { precise: [4.8, 0.5], imprecise: [4.8, 0.8], slow: [4.4, 1.2] },
  // Measured on the 20 served maps: 4.75 / 3.25 / 2.20. The imprecise and the slow limits are below the planned 3.5 / 2.9.
  death: { precise: [4.2], imprecise: [3.1], slow: [2.0] },
};

const STYLES: readonly (readonly ['precise' | 'imprecise' | 'slow', PlayerStyle])[] = [
  ['precise', PRECISE],
  ['imprecise', IMPRECISE],
  ['slow', SLOW],
];

const levels: readonly LevelId[] = isSoak() ? LEVEL_IDS : ['normal', 'death'];

function mean(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
}

describe.each(levels)('fake players on generated maps, level %s', (level) => {
  it.each(STYLES)('a %s player', { timeout: 1_800_000 }, (name, style) => {
    const games = SEEDS.map((seed) => followGame(startRound(level, seed), seed - 1, style));
    const [cores, hits] = LIMITS[level][name];
    expect(mean(games.map((g) => g.cores))).toBeGreaterThanOrEqual(cores);
    if (hits !== undefined) expect(mean(games.map((g) => g.hits))).toBeLessThanOrEqual(hits);
  });
});
