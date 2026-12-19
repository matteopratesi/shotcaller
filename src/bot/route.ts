// SPDX-License-Identifier: Apache-2.0
import { PLAYER_SPEED } from '../game';
import { SWEPT_DISTANCE, SWEPT_WEIGHT, cellCenter, cellIndexAt, nearestFreeCell, type Grid } from './grid';
import { buildLegs, type Leg } from './legs';
import { walk } from './sim';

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
  /** Length of the way to the closest target core, in world units, walls ignored (Infinity when unreachable). */
  readonly distance: Float64Array;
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

/** Units of a test walk from the real position, and the least it must cover for the way to count as open. */
const PROBE_LENGTH = 7;
const PROBE_OPEN = 6.9;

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

export { SWEPT_DISTANCE, SWEPT_WEIGHT };
/** Only the cells this close to the center of a core are targets, so the last leg ends well inside the contact zone. */
export const TARGET_RADIUS = 10;

/**
 * Cost of walking through one cell: 1 in the open, up to `1 + WALL_WEIGHT` against a wall, and
 * `SWEPT_WEIGHT` more in a cell swept by a drone. Where the drones will be is the simulation's
 * business: here they only make the route cross their lanes instead of running along them.
 */
export function cellCost(grid: Grid, cell: number): number {
  const near = Math.max(0, 1 - (grid.wallDistance[cell] ?? 0) / WALL_RANGE);
  const swept = (grid.droneDistance[cell] ?? Infinity) < SWEPT_DISTANCE ? SWEPT_WEIGHT : 0;
  return 1 + WALL_WEIGHT * near * near + swept;
}

const reaches = new WeakMap<Grid, readonly number[]>();

/**
 * How far from the center of each core a cell may be and still be a target: `TARGET_RADIUS`, or
 * the distance of the closest free cell that can take the core when none is that close (a coarse
 * grid, or a generated map).
 */
function targetReach(grid: Grid): readonly number[] {
  const known = reaches.get(grid);
  if (known !== undefined) return known;
  const closest = grid.cores.map(() => Infinity);
  for (let cell = 0; cell < grid.cols * grid.rows; cell++) {
    const core = grid.coreAt[cell] ?? -1;
    const center = grid.cores[core];
    if (grid.free[cell] !== 1 || center === undefined) continue;
    const c = cellCenter(grid, cell);
    closest[core] = Math.min(closest[core] ?? Infinity, Math.hypot(c.x - center.x, c.y - center.y));
  }
  const reach = closest.map((d) => Math.max(TARGET_RADIUS, d) + 1e-9);
  reaches.set(grid, reach);
  return reach;
}

/** True when the cell is a target: close to the center of a core not yet taken. */
function isTargetCell(grid: Grid, cell: number, taken: readonly boolean[]): boolean {
  const core = grid.coreAt[cell] ?? -1;
  if (grid.free[cell] !== 1 || core < 0 || taken[core] === true) return false;
  const center = grid.cores[core];
  const c = cellCenter(grid, cell);
  return center !== undefined && Math.hypot(c.x - center.x, c.y - center.y) <= (targetReach(grid)[core] ?? TARGET_RADIUS);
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

/** Breadth-first lengths from the target cells (those touching a core not yet taken). */
function pathLengths(grid: Grid, taken: readonly boolean[]): Float64Array {
  const total = grid.cols * grid.rows;
  const distance = new Float64Array(total).fill(Infinity);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < total; i++) {
    if (isTargetCell(grid, i, taken)) {
      distance[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const current = queue[head++] ?? 0;
    const next = (distance[current] ?? 0) + grid.cellSize;
    for (const n of NEIGHBORS) {
      const cell = neighbor(grid, current, n.dc, n.dr);
      if (cell < 0 || grid.free[cell] !== 1 || distance[cell] !== Infinity) continue;
      distance[cell] = next;
      queue[tail++] = cell;
    }
  }
  return distance;
}

interface CostFields {
  readonly field: Float64Array;
  readonly distance: Float64Array;
}

/** The fields depend only on the grid and on the cores taken: they are kept until those change. */
const FIELD_CACHE = new WeakMap<Grid, Map<string, CostFields>>();

function costFields(grid: Grid, taken: readonly boolean[]): CostFields {
  let byGrid = FIELD_CACHE.get(grid);
  if (byGrid === undefined) {
    byGrid = new Map();
    FIELD_CACHE.set(grid, byGrid);
  }
  const key = grid.cores.map((_, i) => (taken[i] === true ? '1' : '0')).join('');
  const known = byGrid.get(key);
  if (known !== undefined) return known;
  const total = grid.cols * grid.rows;
  const field = new Float64Array(total).fill(Infinity);
  const heap = new Heap();
  for (let i = 0; i < total; i++) {
    if (isTargetCell(grid, i, taken)) {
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
  const fields = { field, distance: pathLengths(grid, taken) };
  byGrid.set(key, fields);
  return fields;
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
  const { field, distance } = costFields(grid, taken);
  if (!Number.isFinite(field[start])) return null;

  const cells = [start];
  let current = start;
  let last: Direction | null = null;
  while (!isTargetCell(grid, current, taken)) {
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
  return { cells, legs: buildLegs(grid, cells, grid.map), core: grid.coreAt[current] ?? -1, field, distance };
}

/** Direction of the move between two adjacent cells. */
export function stepDirection(grid: Grid, from: number, to: number): Direction {
  const fromRow = Math.floor(from / grid.cols);
  const toRow = Math.floor(to / grid.cols);
  if (toRow === fromRow) return to > from ? 'right' : 'left';
  return toRow > fromRow ? 'down' : 'up';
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

/**
 * How far the player still is from the core along the route, read from the distance field
 * (walls ignored): the best of the free cells around it, each plus the way from the player to it.
 */
export function progressAt(grid: Grid, route: Route, x: number, y: number): number {
  const base = cellIndexAt(grid, x, y);
  if (base < 0) return Infinity;
  let best = Infinity;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const cell = neighbor(grid, base, dc, dr);
      if (cell < 0 || grid.free[cell] !== 1) continue;
      const c = cellCenter(grid, cell);
      best = Math.min(best, (route.distance[cell] ?? Infinity) + Math.hypot(c.x - x, c.y - y));
    }
  }
  if (best === Infinity) {
    const near = nearestFreeCell(grid, x, y);
    if (near >= 0) {
      const c = cellCenter(grid, near);
      best = (route.distance[near] ?? Infinity) + Math.hypot(c.x - x, c.y - y);
    }
  }
  return best;
}

/**
 * The direction that gets the player closer to the core from where it stands: the neighbor cell
 * with the shortest way to the core. On a tie the first of `prefer` wins, then the longest
 * straight run, then the neighbor closer to the middle of the corridor.
 */
export function unblockDirection(
  grid: Grid,
  route: Route,
  x: number,
  y: number,
  prefer: readonly Direction[] = [],
): Direction | null {
  const here = nearestFreeCell(grid, x, y);
  if (here < 0) return null;
  const start = route.distance[here] ?? Infinity;
  let best = Infinity;
  const found: { dir: Direction; field: number; run: number }[] = [];
  let sidestep: { dir: Direction; distance: number } | null = null;
  for (const n of NEIGHBORS) {
    const cell = neighbor(grid, here, n.dc, n.dr);
    if (cell < 0 || grid.free[cell] !== 1) continue;
    // A wall can close the way from where the player really stands, whatever the cell says.
    const from = { x, y };
    const to = walk(grid.map, from, n.dir, PROBE_LENGTH / PLAYER_SPEED);
    if (Math.hypot(to.x - x, to.y - y) < PROBE_OPEN) continue;
    const distance = route.distance[cell] ?? Infinity;
    if (sidestep === null || distance < sidestep.distance) sidestep = { dir: n.dir, distance };
    if (distance >= start - 1e-6) continue;
    if (distance < best - 1e-6) {
      best = distance;
      found.length = 0;
    }
    if (Math.abs(distance - best) < 1e-6) {
      // How far the way keeps going straight that way while it gets shorter.
      let run = 1;
      let at = cell;
      for (;;) {
        const next = neighbor(grid, at, n.dc, n.dr);
        if (next < 0 || grid.free[next] !== 1 || (route.distance[next] ?? Infinity) >= (route.distance[at] ?? Infinity) - 1e-6) break;
        run++;
        at = next;
      }
      found.push({ dir: n.dir, field: route.field[cell] ?? Infinity, run });
    }
  }
  if (found.length === 0) return sidestep?.dir ?? null;
  for (const dir of prefer) {
    if (found.some((f) => f.dir === dir)) return dir;
  }
  found.sort((a, b) => b.run - a.run || a.field - b.field);
  return found[0]?.dir ?? null;
}
