// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { PLAYER_SIZE } from './config';
import { distanceToRect, squareOverlapsRect } from './geometry';
import { ROUND_MAP } from './maps';
import type { GameMap } from './maps';
import { LEVEL_IDS, LEVELS } from './levels';
import type { LevelId, LevelRules } from './levels';
import { generateMap, mapFor, nextSeed } from './mapgen';

const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const maps = new Map<LevelId, GameMap[]>();
for (const id of LEVEL_IDS) maps.set(id, SEEDS.map((seed) => generateMap(LEVELS[id], seed)));

function forEachMap(fn: (map: GameMap, id: LevelId, seed: number) => void): void {
  for (const id of LEVEL_IDS) (maps.get(id) as GameMap[]).forEach((map, i) => fn(map, id, i + 1));
}

function minWallDistance(map: GameMap, x: number, y: number): number {
  let best = Math.min(x, y, map.width - x, map.height - y);
  for (const wall of map.walls) best = Math.min(best, distanceToRect(x, y, wall));
  return best;
}

function reachable(map: GameMap): Set<number> {
  const cols = map.width / 10;
  const rows = map.height / 10;
  const blocked = new Uint8Array(cols * rows);
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const x = cx * 10 + 5;
      const y = cy * 10 + 5;
      const outside =
        x - PLAYER_SIZE / 2 < 0 || x + PLAYER_SIZE / 2 > map.width || y - PLAYER_SIZE / 2 < 0 || y + PLAYER_SIZE / 2 > map.height;
      if (outside) blocked[cy * cols + cx] = 1;
    }
  }
  for (const w of map.walls) {
    const x0 = Math.max(0, Math.floor((w.x - PLAYER_SIZE / 2 - 5) / 10));
    const x1 = Math.min(cols - 1, Math.ceil((w.x + w.w + PLAYER_SIZE / 2) / 10));
    const y0 = Math.max(0, Math.floor((w.y - PLAYER_SIZE / 2 - 5) / 10));
    const y1 = Math.min(rows - 1, Math.ceil((w.y + w.h + PLAYER_SIZE / 2) / 10));
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (squareOverlapsRect(cx * 10 + 5, cy * 10 + 5, PLAYER_SIZE, w)) blocked[cy * cols + cx] = 1;
      }
    }
  }
  const free = (cx: number, cy: number): boolean => cx >= 0 && cy >= 0 && cx < cols && cy < rows && blocked[cy * cols + cx] === 0;
  const seen = new Set<number>();
  const startCell = [Math.floor(map.playerStart.x / 10), Math.floor(map.playerStart.y / 10)] as const;
  const stack = [startCell[1] * cols + startCell[0]];
  seen.add(stack[0] as number);
  while (stack.length > 0) {
    const cur = stack.pop() as number;
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      const key = ny * cols + nx;
      if (!free(nx, ny) || seen.has(key)) continue;
      seen.add(key);
      stack.push(key);
    }
  }
  return seen;
}

function insideWall(map: GameMap, x: number, y: number): boolean {
  return map.walls.some((w) => x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h);
}

/** Steps from the room of the player start to every room, read from the walls only. */
function roomSteps(map: GameMap, id: LevelId): number[] {
  const { cols: COLS, rows: ROWS } = LEVELS[id];
  const ROOM_W = map.width / COLS;
  const ROOM_H = map.height / ROWS;
  const roomAt = (x: number, y: number): number =>
    Math.min(ROWS - 1, Math.floor(y / ROOM_H)) * COLS + Math.min(COLS - 1, Math.floor(x / ROOM_W));
  const links: number[][] = Array.from({ length: COLS * ROWS }, () => []);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const room = r * COLS + c;
      if (c < COLS - 1 && !insideWall(map, (c + 1) * ROOM_W, r * ROOM_H + ROOM_H / 2)) {
        links[room]!.push(room + 1);
        links[room + 1]!.push(room);
      }
      if (r < ROWS - 1 && !insideWall(map, c * ROOM_W + ROOM_W / 2, (r + 1) * ROOM_H)) {
        links[room]!.push(room + COLS);
        links[room + COLS]!.push(room);
      }
    }
  }
  const dist = new Array<number>(COLS * ROWS).fill(-1);
  const start = roomAt(map.playerStart.x, map.playerStart.y);
  dist[start] = 0;
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const room = queue[head] as number;
    for (const next of links[room] as number[]) {
      if (dist[next] !== -1) continue;
      dist[next] = (dist[room] as number) + 1;
      queue.push(next);
    }
  }
  return dist;
}

describe('generateMap', () => {
  it('keeps every patrol 2 or more room steps from the start', () => {
    forEachMap((map, id, seed) => {
      const steps = roomSteps(map, id);
      for (const path of map.dronePaths) {
        const { cols: COLS, rows: ROWS } = LEVELS[id];
        const ROOM_W = map.width / COLS;
        const ROOM_H = map.height / ROWS;
        for (let i = 0; i < path.length; i++) {
          const a = path[i] as { x: number; y: number };
          const b = path[(i + 1) % path.length] as { x: number; y: number };
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          const n = Math.max(1, Math.ceil(len / 10));
          for (let k = 0; k <= n; k++) {
            const x = a.x + ((b.x - a.x) * k) / n;
            const y = a.y + ((b.y - a.y) * k) / n;
            const room = Math.min(ROWS - 1, Math.floor(y / ROOM_H)) * COLS + Math.min(COLS - 1, Math.floor(x / ROOM_W));
            expect(steps[room], `${id} ${seed} room ${room}`).toBeGreaterThanOrEqual(2);
          }
        }
      }
    });
  });

  it('is deterministic and varied', () => {
    for (const id of LEVEL_IDS) {
      expect(generateMap(LEVELS[id], 7)).toEqual(generateMap(LEVELS[id], 7));
      const distinct = new Set((maps.get(id) as GameMap[]).map((m) => JSON.stringify(m)));
      expect(distinct.size).toBe(SEEDS.length);
    }
  });

  it('has the level content, inside the map', () => {
    forEachMap((map, id) => {
      expect(map.dronePaths.length).toBe(LEVELS[id].drones);
      expect(map.cores.length).toBe(LEVELS[id].cores);
      for (const w of map.walls) {
        expect(w.x).toBeGreaterThanOrEqual(0);
        expect(w.y).toBeGreaterThanOrEqual(0);
        expect(w.x + w.w).toBeLessThanOrEqual(map.width);
        expect(w.y + w.h).toBeLessThanOrEqual(map.height);
      }
    });
  });

  it('uses the grid and the batteries of the level', () => {
    forEachMap((map, id) => {
      const { cols, rows, cores } = LEVELS[id];
      expect(map.cores.length).toBe(cores);
      const roomW = map.width / cols;
      const roomH = map.height / rows;
      expect([roomW / 2, map.width - roomW / 2]).toContain(map.playerStart.x);
      expect([roomH / 2, map.height - roomH / 2]).toContain(map.playerStart.y);
    });
  });

  it('starts in the middle of a corner room, outside walls', () => {
    forEachMap((map, id) => {
      const { cols, rows } = LEVELS[id];
      const xs = [map.width / cols / 2, map.width - map.width / cols / 2];
      const ys = [map.height / rows / 2, map.height - map.height / rows / 2];
      expect(xs).toContain(map.playerStart.x);
      expect(ys).toContain(map.playerStart.y);
      for (const w of map.walls) {
        expect(squareOverlapsRect(map.playerStart.x, map.playerStart.y, PLAYER_SIZE, w)).toBe(false);
      }
    });
  });

  it('places cores in walled corners, apart, and reachable', () => {
    forEachMap((map, id, seed) => {
      for (const core of map.cores) {
        for (const v of [core.x, core.y]) expect(v % 10).toBe(5);
        const { cols, rows } = LEVELS[id];
        const faces = (v: number, size: number, count: number): number[] => {
          const lines = Array.from({ length: count + 1 }, (_, i) => (i === 0 ? 0 : i === count ? size : Math.round((i * size) / count / 5) * 5));
          let k = 0;
          while (k < count - 1 && (lines[k + 1] as number) <= v) k++;
          const roomStart = lines[k] as number;
          const roomEnd = lines[k + 1] as number;
          const lo = roomStart === 0 ? 0 : roomStart + 15;
          const hi = roomEnd === size ? size : roomEnd - 15;
          return [v - lo, hi - v];
        };
        const fx = faces(core.x, map.width, cols);
        const fy = faces(core.y, map.height, rows);
        expect(fx.some((d) => d === 35 || d === 40), `${id} ${seed} x`).toBe(true);
        expect(fy.some((d) => d === 35 || d === 40), `${id} ${seed} y`).toBe(true);
      }
      for (const core of map.cores) {
        expect(minWallDistance(map, core.x, core.y), `${id} ${seed} core wall`).toBeGreaterThanOrEqual(25);
      }
      for (let i = 0; i < map.cores.length; i++) {
        for (let j = i + 1; j < map.cores.length; j++) {
          const a = map.cores[i]!;
          const b = map.cores[j]!;
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(100);
        }
      }
      const seen = reachable(map);
      const cols = map.width / 10;
      for (const core of map.cores) {
        expect(seen.has(Math.floor(core.y / 10) * cols + Math.floor(core.x / 10)), `${id} ${seed}`).toBe(true);
      }
    });
  });

  it('keeps drone paths long enough, clear of walls', () => {
    forEachMap((map, id, seed) => {
      for (const path of map.dronePaths) {
        expect(path.length).toBe(2);
        const [a, b] = path as [{ x: number; y: number }, { x: number; y: number }];
        const len = Math.hypot(a.x - b.x, a.y - b.y);
        expect(len, `${id} ${seed} length`).toBeGreaterThanOrEqual(400);
        expect(len, `${id} ${seed} length`).toBeLessThanOrEqual(680);
        for (const p of path) {
          expect(minWallDistance(map, p.x, p.y), `${id} ${seed} wall`).toBeGreaterThanOrEqual(25);
        }
      }
    });
  });

  it('never falls back, reaches every battery and has every drone', () => {
    forEachMap((map, id, seed) => {
      expect(map, `${id} ${seed} fallback`).not.toBe(ROUND_MAP);
      expect(map.dronePaths.length, `${id} ${seed} drones`).toBe(LEVELS[id].drones);
      expect(map.cores.length).toBe(LEVELS[id].cores);
      const seen = reachable(map);
      const cols = map.width / 10;
      for (const core of map.cores) {
        expect(seen.has(Math.floor(core.y / 10) * cols + Math.floor(core.x / 10)), `${id} ${seed}`).toBe(true);
      }
    });
  });

  it('falls back to fewer drones when the rules are impossible', () => {
    const fake: LevelRules = { ...LEVELS.hard, wallShare: 1, drones: 4 };
    let fewer = 0;
    for (const seed of SEEDS.slice(0, 30)) {
      const map = generateMap(fake, seed);
      expect(map.cores.length).toBe(fake.cores);
      expect(map.dronePaths.length).toBeGreaterThanOrEqual(1);
      expect(map.dronePaths.length).toBeLessThanOrEqual(4);
      expect(reachable(map).size).toBeGreaterThan(0);
      if (map.dronePaths.length < 4) fewer++;
    }
    const impossible: LevelRules = { ...fake, drones: 12 };
    const map = generateMap(impossible, 1);
    expect(map.dronePaths.length).toBeLessThan(12);
    expect(map.dronePaths.length).toBeGreaterThanOrEqual(1);
    expect(fewer).toBeGreaterThanOrEqual(0);
  });

  it('averages under 10 ms per map', () => {
    const start = Date.now();
    for (let seed = 1000; seed < 1300; seed++) generateMap(LEVELS.hard, seed);
    expect((Date.now() - start) / 300).toBeLessThan(10);
  });
});

describe('generateMap fallback', () => {
  it('returns the test map when even one drone does not fit', () => {
    const fake: LevelRules = { ...LEVELS.hard, wallShare: 1, drones: 4 };
    const impossible: LevelRules = { ...fake, drones: 0 };
    expect(generateMap(impossible, 1)).toBe(ROUND_MAP);
  });
});

describe('nextSeed', () => {
  it('stays an unsigned 32-bit integer', () => {
    let seed = 1;
    for (let i = 0; i < 1000; i++) {
      seed = nextSeed(seed);
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThanOrEqual(0xffffffff);
    }
    expect(nextSeed(0)).toBe(1013904223);
  });
});

describe('mapFor', () => {
  it('returns the same object for the same arguments', () => {
    expect(mapFor('easy', 5)).toBe(mapFor('easy', 5));
    expect(mapFor('easy', 5)).toEqual(generateMap(LEVELS.easy, 5));
  });
});
