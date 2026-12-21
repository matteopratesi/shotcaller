// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { LEVELS, LEVEL_IDS, generateMap, mapFor, startRound, type GameMap, type LevelId, type Vec } from '../game';
import { SWEPT_DISTANCE, buildGrid, cellCenter, cellIndexAt, gridFor, nearestFreeCell, type Grid } from './grid';
import { isSoak, mapCount, playBot, type BotReport } from './players.testkit';

const MAPS = mapCount();
const SEEDS = Array.from({ length: MAPS }, (_, i) => i + 1);
const SIDE_SPACE = SWEPT_DISTANCE + 30;
const MIN_WINDOW = 1.5;
const MAX_SWEPT_RUN = 12;
const SAMPLE_SECONDS = 0.05;

const mapsByLevel = new Map<LevelId, GameMap[]>();
function mapsOf(level: LevelId): GameMap[] {
  let maps = mapsByLevel.get(level);
  if (maps === undefined) {
    maps = SEEDS.map((seed) => mapFor(level, seed));
    mapsByLevel.set(level, maps);
  }
  return maps;
}

function mean(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
}

/** Free cells met going from `from` along `normal` in steps of a cell; how far the last one is from the lane. */
function reachOnSide(grid: Grid, from: Vec, normal: Vec): number {
  let last = 0;
  for (let k = 1; ; k++) {
    const cell = cellIndexAt(grid, from.x + normal.x * k * grid.cellSize, from.y + normal.y * k * grid.cellSize);
    if (cell < 0 || grid.free[cell] !== 1) return last;
    const c = cellCenter(grid, cell);
    last = Math.abs((c.x - from.x) * normal.x + (c.y - from.y) * normal.y);
  }
}

/** Least, over the points of every drone path, of the room on the better side of the lane. */
function sideSpace(map: GameMap): number {
  const grid = gridFor(map);
  let least = Infinity;
  for (const path of map.dronePaths) {
    for (let i = 0; i < path.length; i++) {
      const a = path[i];
      const b = path[(i + 1) % path.length];
      if (a === undefined || b === undefined) continue;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length === 0) continue;
      const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
      const n = Math.max(1, Math.ceil(length / grid.cellSize));
      for (let k = 0; k < n; k++) {
        const t = (k * grid.cellSize) / length;
        const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        const room = Math.max(reachOnSide(grid, p, normal), reachOnSide(grid, p, { x: -normal.x, y: -normal.y }));
        least = Math.min(least, room);
      }
    }
  }
  return least;
}

function distanceToPath(path: readonly Vec[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    if (a === undefined || b === undefined) continue;
    const length2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / length2));
    best = Math.min(best, Math.hypot(x - (a.x + (b.x - a.x) * t), y - (a.y + (b.y - a.y) * t)));
  }
  return best;
}

/** Positions of a drone over one lap of its closed path, evenly spaced in time. */
function lapSamples(path: readonly Vec[], speed: number): { points: Vec[]; seconds: number } {
  let total = 0;
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    if (a !== undefined && b !== undefined) total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const lap = total / speed;
  const n = Math.max(1, Math.ceil(lap / SAMPLE_SECONDS));
  const points: Vec[] = [];
  let i = 0;
  let before = 0;
  for (let k = 0; k < n; k++) {
    const target = (k / n) * total;
    for (;;) {
      const a = path[i % path.length];
      const b = path[(i + 1) % path.length];
      if (a === undefined || b === undefined) break;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (before + length >= target || i >= path.length - 1) {
        const t = length === 0 ? 0 : Math.min(1, (target - before) / length);
        points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        break;
      }
      before += length;
      i++;
    }
  }
  return { points, seconds: lap };
}

/** Longest time, in a lap, that the drone stays at least `SWEPT_DISTANCE` from the point. */
function longestAway(samples: { points: Vec[]; seconds: number }, x: number, y: number): number {
  const { points } = samples;
  const n = points.length;
  const far = points.map((p) => Math.hypot(p.x - x, p.y - y) >= SWEPT_DISTANCE);
  if (far.every(Boolean)) return samples.seconds;
  let best = 0;
  let run = 0;
  for (let k = 0; k < 2 * n; k++) {
    if (far[k % n] === true) best = Math.max(best, ++run);
    else run = 0;
  }
  return (best / n) * samples.seconds;
}

/** Whether the bot can get from the start to every core crossing lanes only through wide enough windows. */
function passable(map: GameMap, level: LevelId): boolean {
  const grid = gridFor(map);
  const total = grid.cols * grid.rows;
  const speed = LEVELS[level].droneSpeed;
  const laps = map.dronePaths.map((path) => lapSamples(path, speed));
  const window = new Float64Array(total).fill(Infinity);
  for (let cell = 0; cell < total; cell++) {
    if (grid.free[cell] !== 1 || (grid.droneDistance[cell] ?? Infinity) >= SWEPT_DISTANCE) continue;
    const c = cellCenter(grid, cell);
    let free = Infinity;
    map.dronePaths.forEach((path, i) => {
      const lap = laps[i];
      if (lap === undefined || distanceToPath(path, c.x, c.y) >= SWEPT_DISTANCE) return;
      free = Math.min(free, longestAway(lap, c.x, c.y));
    });
    window[cell] = free;
  }
  const start = nearestFreeCell(grid, map.playerStart.x, map.playerStart.y);
  if (start < 0 || Number.isFinite(window[start])) return false;
  const best = new Int16Array(total).fill(32767);
  best[start] = 0;
  const queue = [start];
  const neighbors = [1, -1, grid.cols, -grid.cols];
  while (queue.length > 0) {
    const current = queue.shift() as number;
    const run = best[current] as number;
    for (const d of neighbors) {
      const cell = current + d;
      if (cell < 0 || cell >= total) continue;
      if (Math.abs(d) === 1 && Math.floor(cell / grid.cols) !== Math.floor(current / grid.cols)) continue;
      if (grid.free[cell] !== 1) continue;
      const free = window[cell] as number;
      let next = 0;
      if (Number.isFinite(free)) {
        if (free < MIN_WINDOW) continue;
        next = run + 1;
        if (next > MAX_SWEPT_RUN) continue;
      }
      if (next < (best[cell] as number)) {
        best[cell] = next;
        queue.push(cell);
      }
    }
  }
  return map.cores.every((core) => {
    const cell = cellIndexAt(grid, core.x, core.y);
    return cell >= 0 && (best[cell] as number) < 32767;
  });
}

const MEAN_CORES: Readonly<Record<LevelId, number>> = { easy: 2.95, normal: 3.9, hard: 4.9, death: 5.4 };
// At death a hit ends the round, so its cost already shows in the cores.
const MAX_MEAN_HITS = 0.15;
const MAX_STILL_SECONDS = 10;

describe.each(LEVEL_IDS)('generated maps, level %s', (level) => {
  it('leaves room beside every drone lane', { timeout: 60_000 }, () => {
    for (const [i, map] of mapsOf(level).entries()) {
      expect.soft(sideSpace(map), `seed ${i + 1}`).toBeGreaterThanOrEqual(SIDE_SPACE);
    }
  });

  it('has a way to every core through the windows between the drones', { timeout: 60_000 }, () => {
    for (const [i, map] of mapsOf(level).entries()) {
      expect.soft(passable(map, level), `seed ${i + 1}`).toBe(true);
    }
  });

  const check = (list: readonly BotReport[], cores: number, hits: number, still = MAX_STILL_SECONDS): void => {
    expect(mean(list.map((r) => r.cores))).toBeGreaterThanOrEqual(cores);
    if (Number.isFinite(hits)) expect(mean(list.map((r) => r.hits))).toBeLessThanOrEqual(hits);
    expect(Math.max(...list.map((r) => r.longestStill))).toBeLessThanOrEqual(still);
    expect(list.every((r) => r.ended)).toBe(true);
  };

  it('is cleared by the bot playing alone', { timeout: 1_800_000 }, () => {
    const reports = SEEDS.slice(0, 20).map((seed) => playBot(startRound(level, seed), seed - 1));
    check(reports, MEAN_CORES[level], level === 'death' ? Infinity : MAX_MEAN_HITS, level === 'death' ? 12 : MAX_STILL_SECONDS);
  });

  it.skipIf(!isSoak() || MAPS < 200)('is cleared by the bot on 200 maps', { timeout: 1_800_000 }, () => {
    const reports = SEEDS.map((seed) => playBot(startRound(level, seed), seed - 1));
    // At death the limit is 12 s: the bot waits for two passes of a drone at 190.
    check(reports, MEAN_CORES[level], level === 'death' ? Infinity : MAX_MEAN_HITS, level === 'death' ? 12 : MAX_STILL_SECONDS);
  });

  it('builds the map and its grid in under 50 ms on average', { timeout: 60_000 }, () => {
    const started = performance.now();
    for (const seed of SEEDS) buildGrid(generateMap(LEVELS[level], seed));
    expect((performance.now() - started) / SEEDS.length).toBeLessThan(50);
  });
});
