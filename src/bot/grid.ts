// SPDX-License-Identifier: Apache-2.0
import {
  CORE_RADIUS,
  DRONE_RADIUS,
  PLAYER_SIZE,
  circleTouchesSquare,
  squareOverlapsRect,
  type GameMap,
  type Vec,
} from '../game';

/** Side of a grid cell in world units. */
export const CELL_SIZE = 10;
/** Extra room kept around the player square in a free cell, in world units. */
export const CLEARANCE = 3;

/**
 * A cell closer than this to a drone patrol line is swept by the drone. The drone touches the
 * player square when their distance is the drone radius (18) plus half the player (16) = 34; the
 * rest, 10 units, is the margin. The free lanes between the lines are about 45 units from them,
 * so the margin cannot be wider.
 */
export const SWEPT_DISTANCE = DRONE_RADIUS + PLAYER_SIZE / 2 + 10;
/** Extra cost of walking through a swept cell: the route crosses a lane, it does not run along it. */
export const SWEPT_WEIGHT = 20;

export interface Grid {
  /** The map the grid is built from. */
  readonly map: GameMap;
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  /** Centers of the cores of the map. */
  readonly cores: readonly Vec[];
  /** 1 when a player square centered on the cell (plus clearance) touches no wall. */
  readonly free: Uint8Array;
  /** Index of the core a player standing in the cell touches, or -1. */
  readonly coreAt: Int8Array;
  /** Distance in world units from a cell to the closest blocked cell or map edge; 0 for blocked cells. */
  readonly wallDistance: Float32Array;
  /** Distance in world units from a cell center to the closest drone patrol line. */
  readonly droneDistance: Float32Array;
}

const FAR = 1e12;

/** Exact squared distance transform of one line (Felzenszwalb and Huttenlocher). */
function transform1d(f: Float64Array, n: number, out: Float64Array): void {
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = 0;
    for (;;) {
      const p = v[k] ?? 0;
      s = ((f[q] ?? 0) + q * q - ((f[p] ?? 0) + p * p)) / (2 * q - 2 * p);
      if (s <= (z[k] ?? 0)) k--;
      else break;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while ((z[k + 1] ?? Infinity) < q) k++;
    const p = v[k] ?? 0;
    out[q] = (q - p) * (q - p) + (f[p] ?? 0);
  }
}

/** Distance of every cell to the closest blocked cell (the map edge counts as blocked), computed once. */
function computeWallDistance(free: Uint8Array, cols: number, rows: number, cellSize: number): Float32Array {
  const w = cols + 2;
  const h = rows + 2;
  const grid = new Float64Array(w * h).fill(0);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (free[row * cols + col] === 1) grid[(row + 1) * w + col + 1] = FAR;
    }
  }
  const line = new Float64Array(Math.max(w, h));
  const out = new Float64Array(Math.max(w, h));
  for (let col = 0; col < w; col++) {
    for (let row = 0; row < h; row++) line[row] = grid[row * w + col] ?? 0;
    transform1d(line, h, out);
    for (let row = 0; row < h; row++) grid[row * w + col] = out[row] ?? 0;
  }
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) line[col] = grid[row * w + col] ?? 0;
    transform1d(line, w, out);
    for (let col = 0; col < w; col++) grid[row * w + col] = out[col] ?? 0;
  }
  const result = new Float32Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      result[row * cols + col] = Math.sqrt(grid[(row + 1) * w + col + 1] ?? 0) * cellSize;
    }
  }
  return result;
}

/** Builds the navigation grid of a map. Pure and deterministic. */
export function buildGrid(map: GameMap, cellSize: number = CELL_SIZE): Grid {
  const cols = Math.floor(map.width / cellSize);
  const rows = Math.floor(map.height / cellSize);
  const size = PLAYER_SIZE + 2 * CLEARANCE;
  const half = size / 2;
  const free = new Uint8Array(cols * rows);
  const coreAt = new Int8Array(cols * rows).fill(-1);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cx = (col + 0.5) * cellSize;
      const cy = (row + 0.5) * cellSize;
      const inside = cx >= half && cx <= map.width - half && cy >= half && cy <= map.height - half;
      if (!inside || map.walls.some((wall) => squareOverlapsRect(cx, cy, size, wall))) continue;
      const index = row * cols + col;
      free[index] = 1;
      map.cores.forEach((core, i) => {
        if (coreAt[index] === -1 && circleTouchesSquare(core.x, core.y, CORE_RADIUS, cx, cy, PLAYER_SIZE)) {
          coreAt[index] = i;
        }
      });
    }
  }
  const droneDistance = new Float32Array(cols * rows).fill(Infinity);
  for (const path of map.dronePaths) {
    for (let i = 0; i < path.length; i++) {
      const a = path[i];
      const b = path[(i + 1) % path.length];
      if (a === undefined || b === undefined) continue;
      const length2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const px = (col + 0.5) * cellSize;
          const py = (row + 0.5) * cellSize;
          const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - a.x) * (b.x - a.x) + (py - a.y) * (b.y - a.y)) / length2));
          const d = Math.hypot(px - (a.x + (b.x - a.x) * t), py - (a.y + (b.y - a.y) * t));
          const index = row * cols + col;
          if (d < (droneDistance[index] ?? Infinity)) droneDistance[index] = d;
        }
      }
    }
  }
  return { map, cols, rows, cellSize, cores: map.cores, free, coreAt, wallDistance: computeWallDistance(free, cols, rows, cellSize), droneDistance };
}

const grids = new WeakMap<GameMap, Grid>();

/** The grid of a map, built on the first request and remembered. */
export function gridFor(map: GameMap): Grid {
  let grid = grids.get(map);
  if (grid === undefined) {
    grid = buildGrid(map);
    grids.set(map, grid);
  }
  return grid;
}

export function cellCenter(grid: Grid, index: number): Vec {
  const col = index % grid.cols;
  const row = Math.floor(index / grid.cols);
  return { x: (col + 0.5) * grid.cellSize, y: (row + 0.5) * grid.cellSize };
}

/** Index of the cell that contains the point (free or not); -1 outside the grid. */
export function cellIndexAt(grid: Grid, x: number, y: number): number {
  const col = Math.floor(x / grid.cellSize);
  const row = Math.floor(y / grid.cellSize);
  if (!(col >= 0 && col < grid.cols && row >= 0 && row < grid.rows)) return -1;
  return row * grid.cols + col;
}

/** The free cell closest to a point, searching a few cells around it; -1 when none. */
export function nearestFreeCell(grid: Grid, x: number, y: number): number {
  const base = cellIndexAt(grid, x, y);
  if (base < 0) return -1;
  if (grid.free[base] === 1) return base;
  const col0 = base % grid.cols;
  const row0 = Math.floor(base / grid.cols);
  let best = -1;
  let bestDistance = Infinity;
  for (let dr = -3; dr <= 3; dr++) {
    for (let dc = -3; dc <= 3; dc++) {
      const col = col0 + dc;
      const row = row0 + dr;
      if (col < 0 || col >= grid.cols || row < 0 || row >= grid.rows) continue;
      const index = row * grid.cols + col;
      if (grid.free[index] !== 1) continue;
      const c = cellCenter(grid, index);
      const distance = Math.hypot(c.x - x, c.y - y);
      if (distance < bestDistance) {
        best = index;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** True when the point is in a cell swept by a drone patrol (outside the grid it is not). */
export function isSwept(grid: Grid, x: number, y: number): boolean {
  const cell = cellIndexAt(grid, x, y);
  return cell >= 0 && (grid.droneDistance[cell] ?? Infinity) < SWEPT_DISTANCE;
}
