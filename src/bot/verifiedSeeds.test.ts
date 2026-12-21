// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { VERIFIED_SEEDS, mapFor } from '../game';
import { botVerifies, isSoak } from './players.testkit';

const SAMPLE = 20;

function pick(list: readonly number[]): number[] {
  if (isSoak()) return [...list];
  const chosen = new Set<number>();
  while (chosen.size < Math.min(SAMPLE, list.length)) chosen.add(list[Math.floor(Math.random() * list.length)] as number);
  return [...chosen];
}

describe.each(['hard', 'death'] as const)('verified seeds, level %s', (level) => {
  it('has the seeds, ascending and without repeats', () => {
    const list = VERIFIED_SEEDS[level];
    expect(list.length).toBe(500);
    expect(new Set(list).size).toBe(list.length);
    expect([...list].sort((a, b) => a - b)).toEqual(list);
  });

  it('serves the map of a listed seed', () => {
    const list = VERIFIED_SEEDS[level];
    expect(mapFor(level, 7)).toStrictEqual(mapFor(level, 7 + list.length));
  });

  it('is finished by the bot with no hit and 10 s to spare on every tried seed', { timeout: 3_600_000 }, () => {
    for (const seed of pick(VERIFIED_SEEDS[level])) {
      expect.soft(botVerifies(level, seed), `seed ${seed}`).toBe(true);
    }
  });
});
