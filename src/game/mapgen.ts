// SPDX-License-Identifier: Apache-2.0
import { MAP_HEIGHT, MAP_WIDTH } from './config';
import type { Rect, Vec } from './geometry';
import { LEVELS } from './levels';
import type { LevelId, LevelRules } from './levels';
import { ROUND_MAP } from './maps';
import type { GameMap } from './maps';

const COLS = 8;
const ROWS = 4;
const ROOMS = COLS * ROWS;
const ROOM_W = MAP_WIDTH / COLS;
const ROOM_H = MAP_HEIGHT / ROWS;
const V_SIDES = (COLS - 1) * ROWS;
const H_SIDES = COLS * (ROWS - 1);
const SIDES = V_SIDES + H_SIDES;
const WALL = 30;
const HALF_WALL = WALL / 2;
const ATTEMPTS = 50;
const WALL_DRAWS = 400;
const CORE_COUNT = 3;
const CORE_TRIALS = 40;
const CORE_DRAWS = 12;
const CORE_MIN_STEPS = 3;
const TOUR_MIN = 14;
const TOUR_MAX = 24;
const CORE_INSET = 35;
const CORE_INSET_ALT = 40;
const DRONE_MIN_STEPS = 2;
const PATROL_OFFSET = 60;
const PATROL_EDGE_OFFSET = 45;
const RUN_LENGTHS = [1, 2, 2, 3];
const CACHE_SIZE = 4;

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

const roomOf = (r: number, c: number): number => r * COLS + c;
const rowOf = (room: number): number => Math.floor(room / COLS);
const colOf = (room: number): number => room % COLS;

/** Wall flags of the inner grid sides. Vertical line i (1..7) in row r; horizontal line j (1..3) in column c. */
interface Grid {
  readonly v: boolean[];
  readonly h: boolean[];
}

const vIndex = (i: number, r: number): number => r * (COLS - 1) + (i - 1);
const hIndex = (j: number, c: number): number => (j - 1) * COLS + c;

function neighbors(grid: Grid, room: number): number[] {
  const r = rowOf(room);
  const c = colOf(room);
  const out: number[] = [];
  if (r > 0 && !grid.h[hIndex(r, c)]) out.push(roomOf(r - 1, c));
  if (c > 0 && !grid.v[vIndex(c, r)]) out.push(roomOf(r, c - 1));
  if (c < COLS - 1 && !grid.v[vIndex(c + 1, r)]) out.push(roomOf(r, c + 1));
  if (r < ROWS - 1 && !grid.h[hIndex(r + 1, c)]) out.push(roomOf(r + 1, c));
  return out;
}

/** Breadth-first search through open sides: steps and parents (-1 when unreachable / root). */
function bfs(grid: Grid, from: number): { dist: number[]; parent: number[] } {
  const dist: number[] = new Array<number>(ROOMS).fill(-1);
  const parent: number[] = new Array<number>(ROOMS).fill(-1);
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

function buildWalls(rules: LevelRules, rng: Rng): { grid: Grid; walls: Rect[] } {
  const grid: Grid = {
    v: new Array<boolean>(V_SIDES).fill(false),
    h: new Array<boolean>(H_SIDES).fill(false),
  };
  const target = Math.round(rules.wallShare * SIDES);
  let count = 0;
  for (let draw = 0; draw < WALL_DRAWS && count < target; draw++) {
    const vertical = rng(SIDES) < V_SIDES;
    let run = RUN_LENGTHS[rng(RUN_LENGTHS.length)] as number;
    const line = vertical ? rng(COLS - 1) + 1 : rng(ROWS - 1) + 1;
    let pos = vertical ? rng(ROWS) : rng(COLS);
    const limit = vertical ? ROWS : COLS;
    const flags = vertical ? grid.v : grid.h;
    while (run > 0 && count < target && pos < limit) {
      const idx = vertical ? vIndex(line, pos) : hIndex(line, pos);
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

  const walls: Rect[] = [];
  for (let i = 1; i < COLS; i++) {
    for (let r = 0; r < ROWS; r++) {
      if (!grid.v[vIndex(i, r)]) continue;
      let end = r;
      while (end + 1 < ROWS && grid.v[vIndex(i, end + 1)]) end++;
      walls.push(clip({ x: i * ROOM_W - HALF_WALL, y: r * ROOM_H - HALF_WALL, w: WALL, h: (end - r + 1) * ROOM_H + WALL }));
      r = end;
    }
  }
  for (let j = 1; j < ROWS; j++) {
    for (let c = 0; c < COLS; c++) {
      if (!grid.h[hIndex(j, c)]) continue;
      let end = c;
      while (end + 1 < COLS && grid.h[hIndex(j, end + 1)]) end++;
      walls.push(clip({ x: c * ROOM_W - HALF_WALL, y: j * ROOM_H - HALF_WALL, w: (end - c + 1) * ROOM_W + WALL, h: WALL }));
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
  const r = rowOf(room);
  const c = colOf(room);
  const top = r === 0 || grid.h[hIndex(r, c)] === true;
  const bottom = r === ROWS - 1 || grid.h[hIndex(r + 1, c)] === true;
  const left = c === 0 || grid.v[vIndex(c, r)] === true;
  const right = c === COLS - 1 || grid.v[vIndex(c + 1, r)] === true;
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

function corePosition(room: number, corner: Corner): Vec {
  const r = rowOf(room);
  const c = colOf(room);
  const left = c === 0 ? 0 : c * ROOM_W + HALF_WALL;
  const right = c === COLS - 1 ? MAP_WIDTH : (c + 1) * ROOM_W - HALF_WALL;
  const top = r === 0 ? 0 : r * ROOM_H + HALF_WALL;
  const bottom = r === ROWS - 1 ? MAP_HEIGHT : (r + 1) * ROOM_H - HALF_WALL;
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
  const candidates: number[] = [];
  for (let room = 0; room < ROOMS; room++) {
    if ((startDist[room] as number) >= CORE_MIN_STEPS && closedCorners(grid, room).length > 0) candidates.push(room);
  }
  if (candidates.length < CORE_COUNT) return null;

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
    for (let draw = 0; draw < CORE_DRAWS && kept.length < CORE_COUNT; draw++) {
      const room = candidates[rng(candidates.length)] as number;
      if (kept.includes(room)) continue;
      const dist = search(room).dist;
      if (kept.some((k) => (dist[k] as number) < CORE_MIN_STEPS)) continue;
      kept.push(room);
    }
    if (kept.length < CORE_COUNT) continue;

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
    if (total < TOUR_MIN || total > TOUR_MAX) continue;

    const positions: Vec[] = [];
    for (const room of kept) {
      const corners = closedCorners(grid, room);
      positions.push(corePosition(room, corners[rng(corners.length)] as Corner));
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
  const out: Patrol[] = [];
  for (let len = 3; len <= 4; len++) {
    for (let r = 0; r < ROWS; r++) {
      for (let c0 = 0; c0 + len <= COLS; c0++) {
        let open = true;
        for (let c = c0 + 1; c < c0 + len; c++) if (grid.v[vIndex(c, r)]) open = false;
        if (!open) continue;
        const rooms: number[] = [];
        for (let c = c0; c < c0 + len; c++) rooms.push(roomOf(r, c));
        for (const low of [true, false]) {
          const gr = low ? r - 1 : r + 1;
          const guards = gr < 0 || gr >= ROWS ? [] : rooms.map((room) => roomOf(gr, colOf(room)));
          out.push({ horizontal: true, rooms, guards, low });
        }
      }
    }
    for (let c = 0; c < COLS; c++) {
      for (let r0 = 0; r0 + len <= ROWS; r0++) {
        let open = true;
        for (let r = r0 + 1; r < r0 + len; r++) if (grid.h[hIndex(r, c)]) open = false;
        if (!open) continue;
        const rooms: number[] = [];
        for (let r = r0; r < r0 + len; r++) rooms.push(roomOf(r, c));
        for (const low of [true, false]) {
          const gc = low ? c - 1 : c + 1;
          const guards = gc < 0 || gc >= COLS ? [] : rooms.map((room) => roomOf(rowOf(room), gc));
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

function patrolPath(p: Patrol, rng: Rng): Vec[] {
  const first = p.rooms[0] as number;
  const last = p.rooms[p.rooms.length - 1] as number;
  const center = (room: number): Vec => ({
    x: colOf(room) * ROOM_W + ROOM_W / 2,
    y: rowOf(room) * ROOM_H + ROOM_H / 2,
  });
  const a = center(first);
  const b = center(last);
  let points: Vec[];
  if (p.horizontal) {
    const r = rowOf(first);
    const y = p.low
      ? r === 0 ? PATROL_EDGE_OFFSET : r * ROOM_H + PATROL_OFFSET
      : r === ROWS - 1 ? MAP_HEIGHT - PATROL_EDGE_OFFSET : (r + 1) * ROOM_H - PATROL_OFFSET;
    points = [
      { x: roundCoord(a.x, MAP_WIDTH), y },
      { x: roundCoord(b.x, MAP_WIDTH), y },
    ];
  } else {
    const c = colOf(first);
    const x = p.low
      ? c === 0 ? PATROL_EDGE_OFFSET : c * ROOM_W + PATROL_OFFSET
      : c === COLS - 1 ? MAP_WIDTH - PATROL_EDGE_OFFSET : (c + 1) * ROOM_W - PATROL_OFFSET;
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
    paths.push(patrolPath(pick, rng));
  }
  return paths;
}

function attempt(rules: LevelRules, droneCount: number, seed: number): GameMap | null {
  const rng = makeRng(seed);
  const { grid, walls } = buildWalls(rules, rng);

  const corners = [0, COLS - 1, (ROWS - 1) * COLS, ROOMS - 1];
  const start = corners[rng(corners.length)] as number;
  const startDist = bfs(grid, start).dist;
  const playerStart: Vec = {
    x: colOf(start) * ROOM_W + ROOM_W / 2,
    y: rowOf(start) * ROOM_H + ROOM_H / 2,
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
  for (let drones = rules.drones; drones >= 1; drones--) {
    for (let k = 0; k < ATTEMPTS; k++) {
      const map = attempt(rules, drones, (base ^ Math.imul(k, 0x9e3779b1)) >>> 0);
      if (map !== null) return map;
    }
  }
  return ROUND_MAP;
}

const cache: { key: string; map: GameMap }[] = [];

/** Same as generateMap for a level, remembering the last few results. */
export function mapFor(level: LevelId, seed: number): GameMap {
  const key = `${level}:${seed}`;
  const hit = cache.find((entry) => entry.key === key);
  if (hit !== undefined) return hit.map;
  const map = generateMap(LEVELS[level], seed);
  cache.push({ key, map });
  if (cache.length > CACHE_SIZE) cache.shift();
  return map;
}
