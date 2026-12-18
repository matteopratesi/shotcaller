// SPDX-License-Identifier: Apache-2.0
import {
  CORE_RADIUS,
  PLAYER_SIZE,
  ROUND_MAP,
  circleTouchesSquare,
  squareOverlapsRect,
  type GameMap,
  type Vec,
} from '../game';

/** Side of a grid cell in world units. */
export const CELL_SIZE = 10;
/** Extra room kept around the player square in a free cell, in world units. */
export const CLEARANCE = 3;

export interface Grid {
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  /** 1 when a player square centered on the cell (plus clearance) touches no wall. */
  readonly free: Uint8Array;
  /** Index of the core a player standing in the cell touches, or -1. */
  readonly coreAt: Int8Array;
}

/** Builds the navigation grid of a map. Pure and deterministic. */
export function buildGrid(map: GameMap = ROUND_MAP, cellSize: number = CELL_SIZE): Grid {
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
  return { cols, rows, cellSize, free, coreAt };
}

/** The grid of the round map. Immutable, derived from constants only. */
export const ROUND_GRID: Grid = buildGrid();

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
