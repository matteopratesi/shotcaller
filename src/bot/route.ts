// SPDX-License-Identifier: Apache-2.0
import { PLAYER_SPEED } from '../game';
import { cellCenter, cellIndexAt, nearestFreeCell, type Grid } from './grid';
import { buildLegs, type Leg } from './legs';

export type Direction = 'left' | 'right' | 'up' | 'down';

/** A path of adjacent free cells, from the player's cell to a cell touching `core`. */
export interface Route {
  readonly cells: readonly number[];
  /** The same path as straight legs: the caller's words come from these. */
  readonly legs: readonly Leg[];
  /** Index of the core the route leads to. */
  readonly core: number;
  /** Cost-to-go from every cell to the closest target core, in world units (Infinity when unreachable). */
  readonly field: Float64Array;
}

export interface Heading {
  /** Direction of the route step the player is on (what the caller says). */
  readonly step: Direction;
  /** Direction to press now: first lines the player up with the route, then follows it. */
  readonly move: Direction;
  /** Index in `route.cells` of the cell the player is heading to. */
  readonly index: number;
}

/** Distance from a route line below which the player counts as lined up: half a fixed step. */
export const ALIGN_TOLERANCE = PLAYER_SPEED / 60 / 2;

const NEIGHBORS: readonly { dir: Direction; dc: number; dr: number }[] = [
  { dir: 'right', dc: 1, dr: 0 },
  { dir: 'left', dc: -1, dr: 0 },
  { dir: 'down', dc: 0, dr: 1 },
  { dir: 'up', dc: 0, dr: -1 },
];

function neighbor(grid: Grid, cell: number, dc: number, dr: number): number {
  const col = (cell % grid.cols) + dc;
  const row = Math.floor(cell / grid.cols) + dr;
  if (col < 0 || col >= grid.cols || row < 0 || row >= grid.rows) return -1;
  return row * grid.cols + col;
}

/** Cells closer than this to a wall cost more; beyond it every cell costs the same. */
export const WALL_RANGE = 100;
/** Extra cost, as a multiple of a plain step, of a cell right against a wall. */
export const WALL_WEIGHT = 6;

/** Cost of walking through one cell: 1 in the open, up to `1 + WALL_WEIGHT` against a wall. */
export function cellCost(grid: Grid, cell: number): number {
  const near = Math.max(0, 1 - (grid.wallDistance[cell] ?? 0) / WALL_RANGE);
  return 1 + WALL_WEIGHT * near * near;
}

/** Binary min-heap of (cell, cost) pairs with lazy deletion. */
class Heap {
  private cells: number[] = [];
  private costs: number[] = [];
  get size(): number {
    return this.cells.length;
  }
  push(cell: number, cost: number): void {
    let i = this.cells.length;
    this.cells.push(cell);
    this.costs.push(cost);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((this.costs[parent] ?? 0) <= cost) break;
      this.cells[i] = this.cells[parent] ?? 0;
      this.costs[i] = this.costs[parent] ?? 0;
      i = parent;
    }
    this.cells[i] = cell;
    this.costs[i] = cost;
  }
  pop(): { cell: number; cost: number } {
    const top = { cell: this.cells[0] ?? 0, cost: this.costs[0] ?? 0 };
    const cell = this.cells.pop() ?? 0;
    const cost = this.costs.pop() ?? 0;
    const n = this.cells.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= n) break;
        if (child + 1 < n && (this.costs[child + 1] ?? 0) < (this.costs[child] ?? 0)) child++;
        if ((this.costs[child] ?? 0) >= cost) break;
        this.cells[i] = this.cells[child] ?? 0;
        this.costs[i] = this.costs[child] ?? 0;
        i = child;
      }
      this.cells[i] = cell;
      this.costs[i] = cost;
    }
    return top;
  }
}

/**
 * Cheapest route, in cells, from the player to the closest core not yet taken. One Dijkstra
 * search runs from all target cells at once over the whole grid (a few thousand cells); a
 * cell costs more the closer it is to a wall, so the route runs down the middle of corridors.
 * The resulting field is kept in the route: it tells how far any point is from the core.
 */
export function findRoute(
  grid: Grid,
  x: number,
  y: number,
  taken: readonly boolean[],
): Route | null {
  const start = nearestFreeCell(grid, x, y);
  if (start < 0) return null;
  const total = grid.cols * grid.rows;
  const field = new Float64Array(total).fill(Infinity);
  const heap = new Heap();
  for (let i = 0; i < total; i++) {
    const core = grid.coreAt[i] ?? -1;
    if (grid.free[i] === 1 && core >= 0 && taken[core] !== true) {
      field[i] = 0;
      heap.push(i, 0);
    }
  }
  while (heap.size > 0) {
    const { cell: current, cost } = heap.pop();
    if (cost > (field[current] ?? Infinity)) continue;
    for (const n of NEIGHBORS) {
      const cell = neighbor(grid, current, n.dc, n.dr);
      if (cell < 0 || grid.free[cell] !== 1) continue;
      // Cost of leaving `cell` towards the core.
      const next = cost + grid.cellSize * cellCost(grid, cell);
      if (next < (field[cell] ?? Infinity)) {
        field[cell] = next;
        heap.push(cell, next);
      }
    }
  }
  if (!Number.isFinite(field[start])) return null;

  const cells = [start];
  let current = start;
  let last: Direction | null = null;
  while ((field[current] ?? 0) > 0) {
    let chosen = -1;
    let chosenDir: Direction | null = null;
    let chosenValue = Infinity;
    for (const n of NEIGHBORS) {
      const cell = neighbor(grid, current, n.dc, n.dr);
      if (cell < 0) continue;
      const value = field[cell] ?? Infinity;
      // Keep straight when two neighbors are equally good.
      if (value < chosenValue - 1e-6 || (n.dir === last && value <= chosenValue + 1e-6)) {
        chosen = cell;
        chosenDir = n.dir;
        chosenValue = Math.min(value, chosenValue);
      }
    }
    if (chosen < 0 || chosenValue >= (field[current] ?? 0)) return null;
    cells.push(chosen);
    current = chosen;
    last = chosenDir;
  }
  return { cells, legs: buildLegs(grid, cells), core: grid.coreAt[current] ?? -1, field };
}

/** Direction of the move between two adjacent cells. */
export function stepDirection(grid: Grid, from: number, to: number): Direction {
  const d = to - from;
  if (d === 1) return 'right';
  if (d === -1) return 'left';
  return d === grid.cols ? 'down' : 'up';
}

/** Where the player is on the route and what to press; null at the end or without a route. */
export function heading(grid: Grid, route: Route, x: number, y: number): Heading | null {
  const cells = route.cells;
  const here = cellIndexAt(grid, x, y);
  const at = here < 0 ? -1 : cells.lastIndexOf(here);
  let index: number;
  let step: Direction;
  if (at >= 0) {
    if (at >= cells.length - 1) {
      // In the last cell: walk to its center, where the core is surely touched.
      const last = cells[at];
      if (last === undefined) return null;
      const c = cellCenter(grid, last);
      const dx = c.x - x;
      const dy = c.y - y;
      if (Math.abs(dx) <= ALIGN_TOLERANCE && Math.abs(dy) <= ALIGN_TOLERANCE) return null;
      const move: Direction =
        Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      return { step: move, move, index: at };
    }
    const from = cells[at];
    const to = cells[at + 1];
    if (from === undefined || to === undefined) return null;
    index = at + 1;
    step = stepDirection(grid, from, to);
  } else {
    // Off the route (pushed away by a wall corner): head for the closest route cell.
    let bestDistance = Infinity;
    index = -1;
    cells.forEach((cell, i) => {
      const c = cellCenter(grid, cell);
      const distance = Math.hypot(c.x - x, c.y - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        index = i;
      }
    });
    const cell = cells[index];
    if (cell === undefined) return null;
    const c = cellCenter(grid, cell);
    step =
      Math.abs(c.x - x) >= Math.abs(c.y - y) ? (c.x >= x ? 'right' : 'left') : c.y >= y ? 'down' : 'up';
  }
  const targetCell = cells[index];
  if (targetCell === undefined) return null;
  const target = cellCenter(grid, targetCell);
  if (step === 'left' || step === 'right') {
    const error = target.y - y;
    if (Math.abs(error) > ALIGN_TOLERANCE) return { step, move: error > 0 ? 'down' : 'up', index };
  } else {
    const error = target.x - x;
    if (Math.abs(error) > ALIGN_TOLERANCE) return { step, move: error > 0 ? 'right' : 'left', index };
  }
  return { step, move: step, index };
}
