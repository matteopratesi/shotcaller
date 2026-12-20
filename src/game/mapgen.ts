// SPDX-License-Identifier: Apache-2.0
import { MAP_HEIGHT, MAP_WIDTH } from './config';
import type { Rect, Vec } from './geometry';
import { LEVELS } from './levels';
import type { LevelId, LevelRules } from './levels';
import { ROUND_MAP } from './maps';
import type { GameMap } from './maps';
import { VERIFIED_SEEDS } from './verifiedSeeds';

const WALL = 30;
const HALF_WALL = WALL / 2;
const ATTEMPTS = 150;
const WALL_DRAWS = 400;
const CORE_TRIALS = 40;
const CORE_DRAWS = 12;
const CORE_MIN_STEPS = 3;
const CORE_INSET = 35;
const CORE_INSET_ALT = 40;
const DRONE_MIN_STEPS = 2;
const PATROL_MIN_LENGTH = 400;
const PATROL_MAX_LENGTH = 680;
const PATROL_LANE = 60;
const PATROL_LANE_MIN = 35;
const PATROL_EDGE_LESS = 15;
const RUN_LENGTHS = [1, 2, 2, 3];
const CACHE_SIZE = 4;

/** Size of the maze, taken from the level rules. */
interface Dims {
  readonly cols: number;
  readonly rows: number;
  readonly rooms: number;
  readonly vSides: number;
  readonly hSides: number;
  readonly sides: number;
  /** Grid line positions, rounded to 5 units; xs[0] = 0 and xs[cols] = MAP_WIDTH. */
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly coreCount: number;
  readonly tourMin: number;
  readonly tourMax: number;
}

function lines(count: number, size: number): number[] {
  return Array.from({ length: count + 1 }, (_, i) => (i === 0 ? 0 : i === count ? size : Math.round((i * size) / count / 5) * 5));
}

function dimsOf(rules: LevelRules): Dims {
  const { cols, rows } = rules;
  const vSides = (cols - 1) * rows;
  const hSides = cols * (rows - 1);
  return {
    cols,
    rows,
    rooms: cols * rows,
    vSides,
    hSides,
    sides: vSides + hSides,
    xs: lines(cols, MAP_WIDTH),
    ys: lines(rows, MAP_HEIGHT),
    coreCount: rules.cores,
    tourMin: rules.tourMin,
    tourMax: rules.tourMax,
  };
}

/** Next 32-bit seed of the linear congruential sequence. */
export function nextSeed(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

type Rng = (n: number) => number;

/** mulberry32; returns an integer in [0, n). */
function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

const roomOf = (d: Dims, r: number, c: number): number => r * d.cols + c;
const rowOf = (d: Dims, room: number): number => Math.floor(room / d.cols);
const colOf = (d: Dims, room: number): number => room % d.cols;
const centerX = (d: Dims, room: number): number => ((d.xs[colOf(d, room)] as number) + (d.xs[colOf(d, room) + 1] as number)) / 2;
const centerY = (d: Dims, room: number): number => ((d.ys[rowOf(d, room)] as number) + (d.ys[rowOf(d, room) + 1] as number)) / 2;

/** Wall flags of the inner grid sides. Vertical line i (1..7) in row r; horizontal line j (1..3) in column c. */
interface Grid {
  readonly d: Dims;
  readonly v: boolean[];
  readonly h: boolean[];
}

const vIndex = (d: Dims, i: number, r: number): number => r * (d.cols - 1) + (i - 1);
const hIndex = (d: Dims, j: number, c: number): number => (j - 1) * d.cols + c;

function neighbors(grid: Grid, room: number): number[] {
  const d = grid.d;
  const r = rowOf(d, room);
  const c = colOf(d, room);
  const out: number[] = [];
  if (r > 0 && !grid.h[hIndex(d, r, c)]) out.push(roomOf(d, r - 1, c));
  if (c > 0 && !grid.v[vIndex(d, c, r)]) out.push(roomOf(d, r, c - 1));
  if (c < d.cols - 1 && !grid.v[vIndex(d, c + 1, r)]) out.push(roomOf(d, r, c + 1));
  if (r < d.rows - 1 && !grid.h[hIndex(d, r + 1, c)]) out.push(roomOf(d, r + 1, c));
  return out;
}

/** Breadth-first search through open sides: steps and parents (-1 when unreachable / root). */
function bfs(grid: Grid, from: number): { dist: number[]; parent: number[] } {
  const dist: number[] = new Array<number>(grid.d.rooms).fill(-1);
  const parent: number[] = new Array<number>(grid.d.rooms).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const room = queue[head] as number;
    for (const next of neighbors(grid, room)) {
      if (dist[next] !== -1) continue;
      dist[next] = (dist[room] as number) + 1;
      parent[next] = room;
      queue.push(next);
    }
  }
  return { dist, parent };
}

function allConnected(grid: Grid): boolean {
  return bfs(grid, 0).dist.every((d) => d >= 0);
}

function buildWalls(d: Dims, rules: LevelRules, rng: Rng): { grid: Grid; walls: Rect[] } {
  const grid: Grid = {
    d,
    v: new Array<boolean>(d.vSides).fill(false),
    h: new Array<boolean>(d.hSides).fill(false),
  };
  const target = Math.round(rules.wallShare * d.sides);
  let count = 0;
  for (let draw = 0; draw < WALL_DRAWS && count < target; draw++) {
    const vertical = rng(d.sides) < d.vSides;
    let run = RUN_LENGTHS[rng(RUN_LENGTHS.length)] as number;
    const line = vertical ? rng(d.cols - 1) + 1 : rng(d.rows - 1) + 1;
    let pos = vertical ? rng(d.rows) : rng(d.cols);
    const limit = vertical ? d.rows : d.cols;
    const flags = vertical ? grid.v : grid.h;
    while (run > 0 && count < target && pos < limit) {
      const idx = vertical ? vIndex(d, line, pos) : hIndex(d, line, pos);
      pos++;
      if (flags[idx]) continue;
      flags[idx] = true;
      if (!allConnected(grid)) {
        flags[idx] = false;
        break;
      }
      count++;
      run--;
    }
  }

  const { xs, ys } = d;
  const walls: Rect[] = [];
  for (let i = 1; i < d.cols; i++) {
    for (let r = 0; r < d.rows; r++) {
      if (!grid.v[vIndex(d, i, r)]) continue;
      let end = r;
      while (end + 1 < d.rows && grid.v[vIndex(d, i, end + 1)]) end++;
      const y0 = ys[r] as number;
      walls.push(clip({ x: (xs[i] as number) - HALF_WALL, y: y0 - HALF_WALL, w: WALL, h: (ys[end + 1] as number) - y0 + WALL }));
      r = end;
    }
  }
  for (let j = 1; j < d.rows; j++) {
    for (let c = 0; c < d.cols; c++) {
      if (!grid.h[hIndex(d, j, c)]) continue;
      let end = c;
      while (end + 1 < d.cols && grid.h[hIndex(d, j, end + 1)]) end++;
      const x0 = xs[c] as number;
      walls.push(clip({ x: x0 - HALF_WALL, y: (ys[j] as number) - HALF_WALL, w: (xs[end + 1] as number) - x0 + WALL, h: WALL }));
      c = end;
    }
  }
  return { grid, walls };
}

function clip(rect: Rect): Rect {
  const x0 = Math.max(0, rect.x);
  const y0 = Math.max(0, rect.y);
  const x1 = Math.min(MAP_WIDTH, rect.x + rect.w);
  const y1 = Math.min(MAP_HEIGHT, rect.y + rect.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

type Corner = 'tl' | 'tr' | 'bl' | 'br';

function closedCorners(grid: Grid, room: number): Corner[] {
  const d = grid.d;
  const r = rowOf(d, room);
  const c = colOf(d, room);
  const top = r === 0 || grid.h[hIndex(d, r, c)] === true;
  const bottom = r === d.rows - 1 || grid.h[hIndex(d, r + 1, c)] === true;
  const left = c === 0 || grid.v[vIndex(d, c, r)] === true;
  const right = c === d.cols - 1 || grid.v[vIndex(d, c + 1, r)] === true;
  const out: Corner[] = [];
  if (top && left) out.push('tl');
  if (top && right) out.push('tr');
  if (bottom && left) out.push('bl');
  if (bottom && right) out.push('br');
  return out;
}

/** Distance of a core from a face, 35 unless the coordinate would not end in 5. */
function inset(face: number, sign: 1 | -1): number {
  const near = face + sign * CORE_INSET;
  return near % 10 === 5 ? near : face + sign * CORE_INSET_ALT;
}

function corePosition(d: Dims, room: number, corner: Corner): Vec {
  const r = rowOf(d, room);
  const c = colOf(d, room);
  const left = c === 0 ? 0 : (d.xs[c] as number) + HALF_WALL;
  const right = c === d.cols - 1 ? MAP_WIDTH : (d.xs[c + 1] as number) - HALF_WALL;
  const top = r === 0 ? 0 : (d.ys[r] as number) + HALF_WALL;
  const bottom = r === d.rows - 1 ? MAP_HEIGHT : (d.ys[r + 1] as number) - HALF_WALL;
  const west = corner === 'tl' || corner === 'bl';
  const north = corner === 'tl' || corner === 'tr';
  return {
    x: west ? inset(left, 1) : inset(right, -1),
    y: north ? inset(top, 1) : inset(bottom, -1),
  };
}

interface CoreChoice {
  readonly rooms: number[];
  readonly positions: Vec[];
  /** Rooms the tour passes through, in order. */
  readonly tour: number[];
}

function chooseCores(grid: Grid, start: number, startDist: number[], rng: Rng): CoreChoice | null {
  const d = grid.d;
  const candidates: number[] = [];
  for (let room = 0; room < d.rooms; room++) {
    if ((startDist[room] as number) >= CORE_MIN_STEPS && closedCorners(grid, room).length > 0) candidates.push(room);
  }
  if (candidates.length < d.coreCount) return null;

  const searches = new Map<number, { dist: number[]; parent: number[] }>();
  const search = (room: number): { dist: number[]; parent: number[] } => {
    let s = searches.get(room);
    if (s === undefined) {
      s = bfs(grid, room);
      searches.set(room, s);
    }
    return s;
  };

  for (let trial = 0; trial < CORE_TRIALS; trial++) {
    const kept: number[] = [];
    for (let draw = 0; draw < CORE_DRAWS && kept.length < d.coreCount; draw++) {
      const room = candidates[rng(candidates.length)] as number;
      if (kept.includes(room)) continue;
      const dist = search(room).dist;
      if (kept.some((k) => (dist[k] as number) < CORE_MIN_STEPS)) continue;
      kept.push(room);
    }
    if (kept.length < d.coreCount) continue;

    const remaining = kept.slice();
    const tour = [start];
    let current = start;
    let total = 0;
    while (remaining.length > 0) {
      const { dist, parent } = search(current);
      let best = -1;
      for (const room of remaining) {
        if (best === -1) best = room;
        else {
          const d = dist[room] as number;
          const bd = dist[best] as number;
          if (d < bd || (d === bd && room < best)) best = room;
        }
      }
      total += dist[best] as number;
      const leg: number[] = [];
      for (let room = best; room !== current; room = parent[room] as number) leg.push(room);
      tour.push(...leg.reverse());
      remaining.splice(remaining.indexOf(best), 1);
      current = best;
    }
    if (total < d.tourMin || total > d.tourMax) continue;

    const positions: Vec[] = [];
    for (const room of kept) {
      const corners = closedCorners(grid, room);
      positions.push(corePosition(d, room, corners[rng(corners.length)] as Corner));
    }
    return { rooms: kept, positions, tour };
  }
  return null;
}

interface Patrol {
  readonly horizontal: boolean;
  readonly rooms: number[];
  readonly guards: number[];
  /** True for up / left, false for down / right. */
  readonly low: boolean;
}

function patrolCandidates(grid: Grid): Patrol[] {
  const d = grid.d;
  const out: Patrol[] = [];
  const inRange = (dist: number): boolean => dist >= PATROL_MIN_LENGTH && dist <= PATROL_MAX_LENGTH;
  const maxLen = Math.max(d.cols, d.rows);
  for (let len = 2; len <= maxLen; len++) {
    for (let r = 0; r < d.rows; r++) {
      for (let c0 = 0; c0 + len <= d.cols; c0++) {
        const reach = centerX(d, roomOf(d, r, c0 + len - 1)) - centerX(d, roomOf(d, r, c0));
        if (!inRange(reach)) continue;
        let open = true;
        for (let c = c0 + 1; c < c0 + len; c++) if (grid.v[vIndex(d, c, r)]) open = false;
        if (!open) continue;
        const rooms: number[] = [];
        for (let c = c0; c < c0 + len; c++) rooms.push(roomOf(d, r, c));
        for (const low of [true, false]) {
          const gr = low ? r - 1 : r + 1;
          const guards = gr < 0 || gr >= d.rows ? [] : rooms.map((room) => roomOf(d, gr, colOf(d, room)));
          out.push({ horizontal: true, rooms, guards, low });
        }
      }
    }
    for (let c = 0; c < d.cols; c++) {
      for (let r0 = 0; r0 + len <= d.rows; r0++) {
        const reach = centerY(d, roomOf(d, r0 + len - 1, c)) - centerY(d, roomOf(d, r0, c));
        if (!inRange(reach)) continue;
        let open = true;
        for (let r = r0 + 1; r < r0 + len; r++) if (grid.h[hIndex(d, r, c)]) open = false;
        if (!open) continue;
        const rooms: number[] = [];
        for (let r = r0; r < r0 + len; r++) rooms.push(roomOf(d, r, c));
        for (const low of [true, false]) {
          const gc = low ? c - 1 : c + 1;
          const guards = gc < 0 || gc >= d.cols ? [] : rooms.map((room) => roomOf(d, rowOf(d, room), gc));
          out.push({ horizontal: false, rooms, guards, low });
        }
      }
    }
  }
  return out;
}

function roundCoord(value: number, size: number): number {
  return value < size / 2 ? Math.floor(value / 10) * 10 : Math.ceil(value / 10) * 10;
}

/** Distance of a patrol lane from the grid line; side is the size of the room across the lane. */
function laneOffset(side: number): number {
  return Math.max(PATROL_LANE_MIN, Math.floor(Math.min(PATROL_LANE, side - 110) / 5) * 5);
}

function patrolPath(d: Dims, p: Patrol, rng: Rng): Vec[] {
  const first = p.rooms[0] as number;
  const last = p.rooms[p.rooms.length - 1] as number;
  const a: Vec = { x: centerX(d, first), y: centerY(d, first) };
  const b: Vec = { x: centerX(d, last), y: centerY(d, last) };
  let points: Vec[];
  if (p.horizontal) {
    const r = rowOf(d, first);
    const top = d.ys[r] as number;
    const bottom = d.ys[r + 1] as number;
    const offset = laneOffset(bottom - top);
    const edge = offset - PATROL_EDGE_LESS;
    const y = p.low
      ? r === 0 ? edge : top + offset
      : r === d.rows - 1 ? MAP_HEIGHT - edge : bottom - offset;
    points = [
      { x: roundCoord(a.x, MAP_WIDTH), y },
      { x: roundCoord(b.x, MAP_WIDTH), y },
    ];
  } else {
    const c = colOf(d, first);
    const left = d.xs[c] as number;
    const right = d.xs[c + 1] as number;
    const offset = laneOffset(right - left);
    const edge = offset - PATROL_EDGE_LESS;
    const x = p.low
      ? c === 0 ? edge : left + offset
      : c === d.cols - 1 ? MAP_WIDTH - edge : right - offset;
    points = [
      { x, y: roundCoord(a.y, MAP_HEIGHT) },
      { x, y: roundCoord(b.y, MAP_HEIGHT) },
    ];
  }
  // The drone starts on path[0] and heads for path[1].
  return rng(2) === 0 ? points : [points[1] as Vec, points[0] as Vec];
}

function chooseDrones(
  grid: Grid,
  startDist: number[],
  cores: CoreChoice,
  count: number,
  rng: Rng,
): Vec[][] | null {
  const coreRooms = new Set(cores.rooms);
  const tourRooms = new Set(cores.tour);
  const candidates = patrolCandidates(grid).filter((p) =>
    p.rooms.every((room) => (startDist[room] as number) >= DRONE_MIN_STEPS && !coreRooms.has(room)),
  );
  const crossesTour = (p: Patrol): boolean => {
    const rooms = new Set(p.rooms);
    const guards = new Set(p.guards);
    for (let i = 1; i < cores.tour.length; i++) {
      const a = cores.tour[i - 1] as number;
      const b = cores.tour[i] as number;
      if ((rooms.has(a) && guards.has(b)) || (guards.has(a) && rooms.has(b))) return true;
    }
    return false;
  };

  const chosen: Patrol[] = [];
  const paths: Vec[][] = [];
  const taken = new Set<number>();
  const guarded = new Set<number>();
  for (let n = 0; n < count; n++) {
    const pool = candidates.filter(
      (p) =>
        p.rooms.every((room) => !taken.has(room) && !guarded.has(room)) &&
        p.guards.every((room) => !taken.has(room)),
    );
    if (pool.length === 0) return null;
    let group = pool.filter(crossesTour);
    if (group.length === 0) group = pool.filter((p) => p.rooms.some((room) => tourRooms.has(room)));
    if (group.length === 0) group = pool;
    const pick = group[rng(group.length)] as Patrol;
    chosen.push(pick);
    for (const room of pick.rooms) taken.add(room);
    for (const room of pick.guards) guarded.add(room);
    paths.push(patrolPath(grid.d, pick, rng));
  }
  return paths;
}

function attempt(d: Dims, rules: LevelRules, droneCount: number, seed: number): GameMap | null {
  const rng = makeRng(seed);
  const { grid, walls } = buildWalls(d, rules, rng);

  const corners = [0, d.cols - 1, (d.rows - 1) * d.cols, d.rooms - 1];
  const start = corners[rng(corners.length)] as number;
  const startDist = bfs(grid, start).dist;
  const playerStart: Vec = {
    x: centerX(d, start),
    y: centerY(d, start),
  };

  const cores = chooseCores(grid, start, startDist, rng);
  if (cores === null) return null;
  const dronePaths = chooseDrones(grid, startDist, cores, droneCount, rng);
  if (dronePaths === null) return null;

  return {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    walls,
    playerStart,
    cores: cores.positions,
    dronePaths,
  };
}

/** Builds a map from the level rules and a seed; pure and deterministic. */
export function generateMap(rules: LevelRules, seed: number): GameMap {
  const base = seed >>> 0;
  const d = dimsOf(rules);
  for (let drones = rules.drones; drones >= 1; drones--) {
    for (let k = 0; k < ATTEMPTS; k++) {
      const map = attempt(d, rules, drones, (base ^ Math.imul(k, 0x9e3779b1)) >>> 0);
      if (map !== null) return map;
    }
  }
  return ROUND_MAP;
}

/** At hard and death the generator seed comes from the list of maps the bot has finished without a hit. */
export function generatorSeedFor(level: LevelId, seed: number): number {
  if (level !== 'hard' && level !== 'death') return seed;
  const list = VERIFIED_SEEDS[level];
  if (list.length === 0) return seed;
  return list[(seed >>> 0) % list.length] as number;
}

const cache: { key: string; map: GameMap }[] = [];

/** Same as generateMap for a level, remembering the last few results. */
export function mapFor(level: LevelId, seed: number): GameMap {
  const key = `${level}:${seed}`;
  const hit = cache.find((entry) => entry.key === key);
  if (hit !== undefined) return hit.map;
  const map = generateMap(LEVELS[level], generatorSeedFor(level, seed));
  cache.push({ key, map });
  if (cache.length > CACHE_SIZE) cache.shift();
  return map;
}
