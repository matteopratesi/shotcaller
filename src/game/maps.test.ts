// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  ROUND_MAP_CORE_COUNT,
  CORE_RADIUS,
  DRONE_COUNT,
  DRONE_RADIUS,
  PLAYER_SIZE,
  PLAYER_SPEED,
} from './config';
import { circleTouchesSquare, distanceToRect, squareOverlapsRect, type Vec } from './geometry';
import { ROUND_MAP } from './maps';

const half = PLAYER_SIZE / 2;

describe('ROUND_MAP', () => {
  it('has the configured number of cores and drones', () => {
    expect(ROUND_MAP.cores).toHaveLength(ROUND_MAP_CORE_COUNT);
    expect(ROUND_MAP.dronePaths).toHaveLength(DRONE_COUNT);
  });

  it('keeps walls inside the map', () => {
    for (const w of ROUND_MAP.walls) {
      expect(w.x).toBeGreaterThanOrEqual(0);
      expect(w.y).toBeGreaterThanOrEqual(0);
      expect(w.x + w.w).toBeLessThanOrEqual(ROUND_MAP.width);
      expect(w.y + w.h).toBeLessThanOrEqual(ROUND_MAP.height);
    }
  });

  it('puts the start near a corner and not inside a wall', () => {
    const { x, y } = ROUND_MAP.playerStart;
    expect(x).toBeLessThan(200);
    expect(y).toBeLessThan(200);
    for (const w of ROUND_MAP.walls) expect(squareOverlapsRect(x, y, PLAYER_SIZE, w)).toBe(false);
  });

  it('puts cores clear of the walls', () => {
    for (const core of ROUND_MAP.cores) {
      expect(core.x).toBeGreaterThan(CORE_RADIUS);
      expect(core.x).toBeLessThan(ROUND_MAP.width - CORE_RADIUS);
      for (const w of ROUND_MAP.walls) {
        expect(distanceToRect(core.x, core.y, w)).toBeGreaterThanOrEqual(CORE_RADIUS);
      }
    }
  });

  it('has drone paths of 2 to 6 points that keep clear of the walls', () => {
    for (const path of ROUND_MAP.dronePaths) {
      expect(path.length).toBeGreaterThanOrEqual(2);
      expect(path.length).toBeLessThanOrEqual(6);
      path.forEach((p, i) => {
        const q = path[(i + 1) % path.length];
        if (q === undefined) throw new Error('missing point');
        const len = Math.hypot(q.x - p.x, q.y - p.y);
        expect(len).toBeGreaterThan(0);
        const samples = Math.ceil(len);
        for (let k = 0; k <= samples; k++) {
          const t = k / samples;
          const x = p.x + (q.x - p.x) * t;
          const y = p.y + (q.y - p.y) * t;
          expect(x).toBeGreaterThanOrEqual(DRONE_RADIUS);
          expect(x).toBeLessThanOrEqual(ROUND_MAP.width - DRONE_RADIUS);
          expect(y).toBeGreaterThanOrEqual(DRONE_RADIUS);
          expect(y).toBeLessThanOrEqual(ROUND_MAP.height - DRONE_RADIUS);
          for (const w of ROUND_MAP.walls) {
            expect(distanceToRect(x, y, w)).toBeGreaterThanOrEqual(DRONE_RADIUS);
          }
        }
      });
    }
  });

  it('starts drones away from the player start', () => {
    const { x, y } = ROUND_MAP.playerStart;
    for (const path of ROUND_MAP.dronePaths) {
      const p = path[0];
      expect(Math.hypot((p?.x ?? 0) - x, (p?.y ?? 0) - y)).toBeGreaterThan(300);
    }
  });

  describe('reachability for a player-sized square', () => {
    const cell = 8;
    const cols = Math.floor(ROUND_MAP.width / cell) + 1;
    const rows = Math.floor(ROUND_MAP.height / cell) + 1;
    const start = ROUND_MAP.playerStart;

    const free = (x: number, y: number): boolean =>
      x >= half &&
      y >= half &&
      x <= ROUND_MAP.width - half &&
      y <= ROUND_MAP.height - half &&
      ROUND_MAP.walls.every((w) => !squareOverlapsRect(x, y, PLAYER_SIZE, w));

    /** Breadth-first search on a lattice anchored at the start. Returns steps per node. */
    function search(): Map<number, number> {
      const key = (i: number, j: number): number => (j + rows) * (2 * cols) + (i + cols);
      const dist = new Map<number, number>([[key(0, 0), 0]]);
      const queue: [number, number][] = [[0, 0]];
      for (let head = 0; head < queue.length; head++) {
        const [i, j] = queue[head] as [number, number];
        const d = dist.get(key(i, j)) as number;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const ni = i + di;
          const nj = j + dj;
          const k = key(ni, nj);
          if (dist.has(k) || !free(start.x + ni * cell, start.y + nj * cell)) continue;
          dist.set(k, d + 1);
          queue.push([ni, nj]);
        }
      }
      const out = new Map<number, number>();
      for (const [i, j] of queue) out.set(key(i, j), dist.get(key(i, j)) as number);
      return out;
    }

    function coreDistance(core: Vec, reached: Map<number, number>): number | undefined {
      let best: number | undefined;
      const key = (i: number, j: number): number => (j + rows) * (2 * cols) + (i + cols);
      const range = Math.ceil((half + CORE_RADIUS) / cell) + 1;
      const ci = Math.round((core.x - start.x) / cell);
      const cj = Math.round((core.y - start.y) / cell);
      for (let i = ci - range; i <= ci + range; i++) {
        for (let j = cj - range; j <= cj + range; j++) {
          const d = reached.get(key(i, j));
          if (d === undefined) continue;
          if (!circleTouchesSquare(core.x, core.y, CORE_RADIUS, start.x + i * cell, start.y + j * cell, PLAYER_SIZE)) continue;
          if (best === undefined || d < best) best = d;
        }
      }
      return best;
    }

    it('reaches every core from the start', () => {
      const reached = search();
      for (const core of ROUND_MAP.cores) {
        expect(coreDistance(core, reached)).toBeDefined();
      }
    });

    it('needs a route long enough to be a challenge but doable in a round', () => {
      const reached = search();
      const dists = ROUND_MAP.cores.map((c) => (coreDistance(c, reached) ?? 0) * cell);
      const seconds = Math.max(...dists) / PLAYER_SPEED;
      expect(seconds).toBeGreaterThan(5);
      expect(seconds).toBeLessThan(60);
    });
  });
});
