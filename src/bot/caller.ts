// SPDX-License-Identifier: Apache-2.0
import { LEVELS, PLAYER_SPEED, type GameMap, type GameState, type Vec } from '../game';
import type { Grid } from './grid';
import { OFF_ROUTE_DISTANCE, TURN_ERROR, distanceToLegs, oppositeOf, unitOf, type Leg } from './legs';
import { heading, progressAt, unblockDirection, type Direction, type Route } from './route';
import {
  WALL_LATE,
  axisTravel,
  droneTimeline,
  followAct,
  holdAct,
  simulate,
  walk,
  type Act,
  type DroneTimeline,
  type SimContext,
} from './sim';
import { isSwept } from './grid';

/** What the caller says. */
export type CallWord = Direction | 'wait' | 'go';

/** Seconds a direction stays on screen at least. */
export const MIN_WORD_SECONDS = 0.8;
/** Seconds `wait` and `go` stay on screen at least before something else replaces them. */
export const MIN_STATUS_SECONDS = 0.3;
/** A direction does not turn into its opposite within this many seconds, unless the player is stuck. */
export const FLIP_SECONDS = 1.5;
/** The player is stuck when it has not got closer to the core for this long. */
export const STUCK_SECONDS = 0.7;
/** Getting closer by less than this (units of path) does not count as progress. */
const PROGRESS_EPSILON = 2;
/** After a new word the stuck clock waits this long more: the player needs a moment to hear it. */
const WORD_GRACE_SECONDS = 0.3;
/** After a word that frees the player, the caller waits this long more before another one. */
const UNBLOCK_REST_SECONDS = 1.5;
/** A player that has moved further than this from where it last got closer is not pressed against a wall. */
const STUCK_RADIUS = 25;

/** The caller looks at the drones at most this often, in seconds. */
export const CHECK_SECONDS = 1 / 6;
/** Every check is simulated twice, with the player reacting this much sooner and later than expected. */
export const REACTION_SPREAD = 0.08;
/** How close a drone may come while the route is followed (`route`), and while waiting is started or left. */
const ROUTE_MARGIN = 5;
const STOP_MARGIN = 8;
const ROUTE_HORIZON = 1.8;
const GO_HORIZON = 2.4;
/** The player is thought to stand still this long when a plan ends with it standing. */
const STILL_SECONDS = 3;
const STAY_SECONDS = 1.5;
/** A `go` is not said before the `wait` has been on screen this long. */
const MIN_WAIT_BEFORE_GO = 0.4;
/** After this long in `wait` the caller accepts the narrower margin and the estimated reaction. */
const PATIENT_SECONDS = 2.5;
/** An escape word stays this long, then the caller says `wait`. */
const ESCAPE_SECONDS = 0.5;
/** An escape that moves the player less than this runs into a wall. */
const ESCAPE_MIN_MOVE = 40;
/** The reaction of the quick player an escape is still accepted for. */
const QUICK_REACTION = 0.15;

/** The player counts as on a later leg when it is this close to it, and has gone this far along it. */
const SYNC_DISTANCE = 25;
const SYNC_TRAVEL = 20;

const DEFAULT_REACTION = 0.35;
const MIN_REACTION = 0.15;
const MAX_REACTION = 0.8;
/** Until a turn in the open has been measured, a turn takes the start reaction plus this. */
const TURN_EXTRA = 0.1;
/** A reaction is only measured when the word before had been on screen this long... */
const MIN_PREVIOUS_SECONDS = 0.5;
/** ...and the player could still walk this far the old way (a wall has not stopped it). */
const FREE_ROOM = 7;
const PROBE_SECONDS = 2;

/** What the caller has learned of how the player reacts to what is on screen. */
export interface PlayerModel {
  /** Seconds from a direction shown to the player moving that way. */
  readonly start: number;
  /** Seconds from a direction shown to the old key being released (how far it goes straight on). */
  readonly turn: number;
  /** Seconds from `wait` shown to the player standing still. */
  readonly stop: number;
  /** True once a turn in the open has been measured. */
  readonly turnMeasured: boolean;
  /** True once a stop has been measured; before, a player stops as fast as it starts. */
  readonly stopMeasured: boolean;
}

export const DEFAULT_MODEL: PlayerModel = {
  start: DEFAULT_REACTION,
  turn: DEFAULT_REACTION,
  stop: DEFAULT_REACTION,
  turnMeasured: false,
  stopMeasured: false,
};

export function startReaction(model: PlayerModel): number {
  return model.start;
}

export function turnReaction(model: PlayerModel): number {
  return model.turnMeasured ? model.turn : Math.min(MAX_REACTION, model.start + TURN_EXTRA);
}

export function stopReaction(model: PlayerModel): number {
  return model.stopMeasured ? model.stop : Math.max(model.stop, model.start);
}

function blend(previous: number, sample: number): number {
  return Math.min(MAX_REACTION, Math.max(MIN_REACTION, 0.5 * previous + 0.5 * sample));
}

/** What the player is watched doing since a word came on screen. */
interface Probe {
  readonly word: CallWord;
  /** The direction the player was walking when the word came. */
  readonly from: Direction;
  readonly start: boolean;
  readonly turn: boolean;
  readonly stop: boolean;
}

export type Mode = 'route' | 'wait' | 'escape';
type Cause = 'drone' | 'corner' | 'escape';

/** What the caller remembers between two steps. */
export interface CallerMemory {
  /** The leg whose word is being said. */
  readonly legIndex: number;
  /** The direction being said, or null before the first one. */
  readonly word: Direction | null;
  /** True when the word comes from a stuck player: it may reverse the word on screen. */
  readonly unblocks: boolean;
  /** The direction of the escape being said, in the `escape` mode. */
  readonly out: Direction | null;
  readonly mode: Mode;
  /** Seconds in this mode. */
  readonly modeAge: number;
  /** Why the caller waits: a drone, a corner it could not call in time, or an escape. */
  readonly cause: Cause;
  /** True once the route has been recomputed from the standing player (after a corner or an escape). */
  readonly replanned: boolean;
  /** True after a stop at a corner, until the next corner has been called: it is not stopped for again. */
  readonly cornerStopped: boolean;
  /** True while `go` has still to come on screen. */
  readonly resume: boolean;
  /** Seconds since the drones were last looked at. */
  readonly sinceCheck: number;
  /** Smallest path distance to the core seen so far, and for how long it has not got smaller. */
  readonly best: number;
  readonly stuck: number;
  /** Where the player was when it last got closer; it counts as stuck only while it stays near here. */
  readonly anchor: Vec | null;
  /** Where the player was at the previous step, to see how it moves. */
  readonly last: Vec | null;
  /** The direction the player last walked. */
  readonly moving: Direction | null;
  readonly model: PlayerModel;
  readonly probe: Probe | null;
  /** Seconds since `go` came on screen (Infinity when it did not). */
  readonly goAge: number;
  /** The word on screen at the previous step and how long the one before it had been there. */
  readonly shown: CallWord | null;
  readonly shownBefore: number;
}

export function createCaller(): CallerMemory {
  return {
    legIndex: 0,
    word: null,
    unblocks: false,
    out: null,
    mode: 'route',
    modeAge: 0,
    cause: 'drone',
    replanned: true,
    cornerStopped: false,
    resume: false,
    sinceCheck: Infinity,
    best: Infinity,
    stuck: 0,
    anchor: null,
    last: null,
    moving: null,
    model: DEFAULT_MODEL,
    probe: null,
    goAge: Infinity,
    shown: null,
    shownBefore: 0,
  };
}

/** The caller on a new route: starts from its first leg and says that direction. */
export function rerouteCaller(previous: CallerMemory | null, route: Route): CallerMemory {
  const base = previous ?? createCaller();
  const first = route.legs[0]?.dir ?? base.word;
  return {
    ...base,
    legIndex: 0,
    word: first,
    unblocks: false,
    sinceCheck: Infinity,
    best: Infinity,
    stuck: 0,
    anchor: null,
  };
}

export interface WordHold {
  /** The word on screen. */
  readonly word: CallWord | null;
  /** Seconds the word has been on screen. */
  readonly age: number;
  /** The direction that was on screen before a `wait` or `go`, with the age it had. */
  readonly kept?: { readonly word: Direction; readonly age: number };
}

export const EMPTY_HOLD: WordHold = { word: null, age: 0 };

export interface CallerContext {
  /** True when the previous advice was `wait`. */
  readonly waiting: boolean;
  /** True to never say `wait` (the player has waited long enough). */
  readonly suppressWait: boolean;
  /** What the caller remembered at the previous step. */
  readonly caller?: CallerMemory | null;
  /** Seconds since the previous step. */
  readonly dt?: number;
  /** The word the player reads, and for how long. */
  readonly hold?: WordHold;
}

export interface Advice {
  readonly word: CallWord;
  /** What the player should press now (the word, unless lining up with the route). */
  readonly move: Direction | null;
  /** True when the player is too far from the legs and the route should be recomputed. */
  readonly offRoute: boolean;
  /** True when the route should be recomputed now, from where the player will be. */
  readonly replan?: boolean;
  /** True when the word is an escape: it must be shown at once. */
  readonly escape?: boolean;
  readonly caller: CallerMemory;
}

function isStatus(word: CallWord | null): word is 'wait' | 'go' {
  return word === 'wait' || word === 'go';
}

function isDirection(word: CallWord | null): word is Direction {
  return word !== null && !isStatus(word);
}

/** Seconds until the word on screen allows `word` to replace it (without being urgent). */
function secondsUntilShown(hold: WordHold, word: CallWord): number {
  if (hold.word === null || hold.word === word) return 0;
  if (isStatus(hold.word)) return Math.max(0, MIN_STATUS_SECONDS - hold.age);
  const reverses = isDirection(word) && word === oppositeOf(hold.word);
  return Math.max(0, (reverses ? FLIP_SECONDS : MIN_WORD_SECONDS) - hold.age);
}

/** The direction of a velocity along its stronger axis, null when it is almost still. */
function directionOf(vx: number, vy: number): Direction | null {
  if (Math.hypot(vx, vy) < 0.3 * PLAYER_SPEED) return null;
  if (Math.abs(vx) >= Math.abs(vy)) return vx > 0 ? 'right' : 'left';
  return vy > 0 ? 'down' : 'up';
}

/** True when a wall is right ahead of the player going `dir`. */
function pushed(map: GameMap, here: Vec, dir: Direction): boolean {
  const ahead = walk(map, here, dir, FREE_ROOM / PLAYER_SPEED);
  return Math.hypot(ahead.x - here.x, ahead.y - here.y) < FREE_ROOM - 0.1;
}

/** The probe of a word that has just come on screen, or null when nothing can be learned from it. */
function startProbe(map: GameMap, word: CallWord | null, memory: CallerMemory, here: Vec, speed: number): Probe | null {
  const from = memory.moving;
  if (word === null || word === 'go' || from === null) return null;
  if (memory.shownBefore < MIN_PREVIOUS_SECONDS || speed < 0.5 * PLAYER_SPEED) return null;
  if (pushed(map, here, from)) return null;
  if (word === 'wait') return { word, from, start: false, turn: false, stop: true };
  if (word === from) return null;
  const across = (word === 'left' || word === 'right') !== (from === 'left' || from === 'right');
  return { word, from, start: true, turn: across, stop: false };
}

interface Seen {
  readonly memory: CallerMemory;
  readonly here: Vec;
  readonly speed: number;
}

/** Looks at how the player moved since the last step and learns from it how it reacts. */
function watchPlayer(memory: CallerMemory, state: GameState, hold: WordHold, dt: number): Seen {
  const here: Vec = { x: state.x, y: state.y };
  const last = memory.last;
  const vx = last !== null && dt > 0 ? (here.x - last.x) / dt : 0;
  const vy = last !== null && dt > 0 ? (here.y - last.y) / dt : 0;
  const speed = Math.hypot(vx, vy);
  let { model, probe, shown, shownBefore, goAge } = memory;
  goAge += dt;
  let stuck = memory.stuck;
  if (hold.word !== shown) {
    probe = startProbe(state.map, hold.word, memory, here, speed);
    if (hold.word === 'go') goAge = 0;
    shown = hold.word;
    // The player needs a moment to hear the new word: the stuck clock starts again.
    stuck = Math.min(stuck, -WORD_GRACE_SECONDS);
  }
  shownBefore = hold.age;
  if (probe !== null && dt > 0) {
    const age = hold.age;
    const along = (d: Direction): number => (vx * unitOf(d).x + vy * unitOf(d).y) / PLAYER_SPEED;
    let { start, turn, stop } = probe;
    if (start && isDirection(probe.word) && along(probe.word) >= 0.5) {
      model = { ...model, start: blend(model.start, age) };
      start = false;
    }
    if (turn && along(probe.from) < 0.5) {
      // A player held by a wall stops going straight on for no reason of its own: nothing is learned.
      if (!pushed(state.map, here, probe.from)) model = { ...model, turn: blend(turnReaction(model), age), turnMeasured: true };
      turn = false;
    }
    if (stop && speed < 0.5 * PLAYER_SPEED) {
      if (!pushed(state.map, here, probe.from)) model = { ...model, stop: blend(stopReaction(model), age), stopMeasured: true };
      stop = false;
    }
    probe = age > PROBE_SECONDS || !(start || turn || stop) ? null : { ...probe, start, turn, stop };
  }
  const moving = directionOf(vx, vy) ?? memory.moving;
  return { memory: { ...memory, model, probe, shown, shownBefore, goAge, moving, last: here, stuck }, here, speed };
}

/** What the caller looks at when it decides: the player, the legs, the drones, what is on screen. */
interface Scene {
  readonly map: GameMap;
  /** Speed of the drones at the level of the round. */
  readonly speed: number;
  readonly here: Vec;
  readonly legs: readonly Leg[];
  readonly index: number;
  readonly timeline: DroneTimeline;
  readonly model: PlayerModel;
  readonly hold: WordHold;
  readonly immune: number;
  /** Seconds since the player was told to go, when it has not yet moved (else Infinity). */
  readonly sinceGo: number;
  /** Seconds the next turn will be late because its word cannot be shown in time. */
  readonly turnLate: number;
  /** True shortly after a `go`: the plan that justified it holds for the reaction it was made with. */
  readonly committed: boolean;
}

/** How late the next turn comes, because the word on screen has not been there long enough to leave. */
function lateTurn(memory: CallerMemory, legs: readonly Leg[], hold: WordHold, state: GameState): number {
  const leg = legs[memory.legIndex];
  const next = legs[memory.legIndex + 1];
  if (leg === undefined || next === undefined || leg.overrun !== undefined || hold.word !== leg.dir) return 0;
  const timeToCall = Math.max(0, (callPoint(leg, memory.model) - axisTravel(leg, { x: state.x, y: state.y })) / PLAYER_SPEED);
  return Math.max(0, secondsUntilShown(hold, next.dir) - timeToCall);
}

function sceneOf(state: GameState, memory: CallerMemory, legs: readonly Leg[], hold: WordHold, standing: boolean): Scene {
  // The player is on the leg whose word it is walking; a turn that is called but not made yet is on the one before.
  const ahead = legs[memory.legIndex];
  const before = legs[memory.legIndex - 1];
  const index =
    ahead !== undefined && ahead.dir === memory.moving
      ? memory.legIndex
      : before !== undefined && before.dir === memory.moving
        ? memory.legIndex - 1
        : memory.legIndex;
  return {
    map: state.map,
    speed: LEVELS[state.level].droneSpeed,
    here: { x: state.x, y: state.y },
    legs,
    index,
    timeline: droneTimeline(state),
    model: memory.model,
    hold,
    immune: state.invulnerableLeft,
    sinceGo: standing ? memory.goAge : Infinity,
    committed: memory.goAge < GO_HORIZON,
    turnLate: lateTurn(memory, legs, hold, state),
  };
}

/** Seconds until the first hit of a plan, the worse of a player reacting sooner and later than expected. */
function worstHit(scene: Scene, plan: (r: number) => readonly Act[], margin: number): number {
  const context = contextOf(scene);
  let worst = Infinity;
  for (const r of scene.committed ? [0] : [-REACTION_SPREAD, REACTION_SPREAD]) {
    worst = Math.min(worst, simulate(scene.map, scene.speed, scene.here, plan(r), context, scene.timeline, margin, scene.immune).hitAt);
  }
  return worst;
}

function isSafe(scene: Scene, plan: (r: number) => readonly Act[], margin: number): boolean {
  return worstHit(scene, plan, margin) === Infinity;
}

const later = (seconds: number): number => Math.max(0, seconds);

function contextOf(scene: Scene): SimContext {
  return { legs: scene.legs, index: scene.index, firstTurnLate: scene.turnLate };
}

/** Seconds a player told to go still stands before it moves. */
function startingLeft(scene: Scene, r: number): number {
  return Number.isFinite(scene.sinceGo) ? later(startReaction(scene.model) + r - scene.sinceGo) : 0;
}

/** Following the legs for 1.8 seconds keeps every drone at least 5 units away. */
function routeIsClear(scene: Scene): boolean {
  return isSafe(scene, (r) => [holdAct(null, startingLeft(scene, r)), followAct(ROUTE_HORIZON, r)], ROUTE_MARGIN);
}

/** The player can go on for a little more, then stop and stand still safely: no need to speak yet. */
function canGoOnThenStop(scene: Scene): boolean {
  const stop = stopReaction(scene.model);
  return isSafe(
    scene,
    (r) => [holdAct(null, startingLeft(scene, r)), followAct(CHECK_SECONDS + 0.2, r), followAct(later(stop + r), r), holdAct(null, STILL_SECONDS)],
    STOP_MARGIN,
  );
}

/** Saying `wait` now is safe: the player walks on for its stop reaction, then stands. */
function canStopNow(scene: Scene): boolean {
  const stop = stopReaction(scene.model);
  return isSafe(scene, (r) => [holdAct(null, startingLeft(scene, r)), followAct(later(stop + r), r), holdAct(null, STILL_SECONDS)], STOP_MARGIN);
}

/** Seconds the player still walks before it stands, given how long `wait` has been on screen. */
function stoppingLeft(scene: Scene, r: number): number {
  const shown = scene.hold.word === 'wait' ? scene.hold.age : 0;
  return later(stopReaction(scene.model) + r - shown);
}

/** The plan of a `go`: the player finishes stopping, starts again, then follows the legs. */
function goPlan(scene: Scene): (r: number) => readonly Act[] {
  return (r) => [
    followAct(stoppingLeft(scene, r), r),
    holdAct(null, startReaction(scene.model) + r),
    followAct(GO_HORIZON, r),
  ];
}

function canStayStill(scene: Scene): boolean {
  return isSafe(scene, (r) => [followAct(stoppingLeft(scene, r), r), holdAct(null, STAY_SECONDS)], ROUTE_MARGIN);
}

interface Escape {
  readonly word: CallWord;
}

const ESCAPES: readonly Direction[] = ['left', 'right', 'up', 'down'];

/** Where the player is after it has gone on for `seconds` following the legs. */
function afterGoingOn(scene: Scene, seconds: number): Vec {
  const context = contextOf(scene);
  return simulate(scene.map, scene.speed, scene.here, [followAct(seconds, 0)], context, scene.timeline, 0).end;
}

function escapePlan(scene: Scene, dir: Direction, reaction: (r: number) => number): (r: number) => readonly Act[] {
  return (r) => [followAct(later(reaction(r)), r), holdAct(dir, ESCAPE_SECONDS), holdAct(null, STILL_SECONDS)];
}

/**
 * The way out when neither going on nor stopping is safe. Of the directions that are safe for this
 * player and not blocked by a wall, the one that loses the least way; else the ones safe for a
 * quick player; else whatever is hit the latest of an escape, `go` and `wait`.
 */
function chooseEscape(scene: Scene, grid: Grid, route: Route, suppressWait = false): Escape {
  const turn = turnReaction(scene.model);
  const mid = afterGoingOn(scene, turn);
  const open: { dir: Direction; progress: number }[] = [];
  for (const dir of ESCAPES) {
    const moved = walk(scene.map, mid, dir, ESCAPE_SECONDS);
    if (Math.hypot(moved.x - mid.x, moved.y - mid.y) < ESCAPE_MIN_MOVE) continue;
    open.push({ dir, progress: progressAt(grid, route, moved.x, moved.y) });
  }
  const cheapest = (safe: readonly Direction[]): Direction | null => {
    let best: Direction | null = null;
    let bestProgress = Infinity;
    for (const o of open) {
      if (safe.includes(o.dir) && o.progress < bestProgress) {
        best = o.dir;
        bestProgress = o.progress;
      }
    }
    return best;
  };
  const mine = cheapest(open.filter((o) => isSafe(scene, escapePlan(scene, o.dir, (r) => turn + r), ROUTE_MARGIN)).map((o) => o.dir));
  if (mine !== null) return { word: mine };
  const context = contextOf(scene);
  const quick = cheapest(
    open
      .filter((o) => simulate(scene.map, scene.speed, scene.here, escapePlan(scene, o.dir, () => QUICK_REACTION)(0), context, scene.timeline, ROUTE_MARGIN, scene.immune).hitAt === Infinity)
      .map((o) => o.dir),
  );
  if (quick !== null) return { word: quick };
  let best: CallWord = 'wait';
  let bestHit = simulate(scene.map, scene.speed, scene.here, [followAct(stopReaction(scene.model)), holdAct(null, STILL_SECONDS)], context, scene.timeline, 0, scene.immune).hitAt;
  const goHit = simulate(scene.map, scene.speed, scene.here, [followAct(STILL_SECONDS + 0.5)], context, scene.timeline, 0, scene.immune).hitAt;
  if (suppressWait || goHit > bestHit) {
    best = 'go';
    bestHit = goHit;
  }
  for (const o of open) {
    const hit = simulate(scene.map, scene.speed, scene.here, escapePlan(scene, o.dir, (r) => turn + r)(0), context, scene.timeline, 0, scene.immune).hitAt;
    if (hit > bestHit) {
      best = o.dir;
      bestHit = hit;
    }
  }
  return { word: best };
}

/** The mode and word the caller moves to. */
interface Decision {
  readonly mode: Mode;
  readonly cause: Cause;
  /** An escape direction, when the mode is `escape`. */
  readonly escape: Direction | null;
  /** True when the caller starts saying the route again after `wait`. */
  readonly resume: boolean;
}

const KEEP_ROUTE: Decision = { mode: 'route', cause: 'drone', escape: null, resume: false };
const START_WAIT: Decision = { mode: 'wait', cause: 'drone', escape: null, resume: false };

function fromEscape(word: CallWord): Decision {
  if (word === 'wait') return START_WAIT;
  if (word === 'go') return { ...KEEP_ROUTE, resume: true };
  return { mode: 'escape', cause: 'escape', escape: word, resume: false };
}

/** The decision while following the route. */
function decideOnRoute(scene: Scene, grid: Grid, route: Route, suppressWait: boolean): Decision {
  if (routeIsClear(scene)) return KEEP_ROUTE;
  if (canGoOnThenStop(scene)) return KEEP_ROUTE;
  if (!suppressWait && canStopNow(scene)) return START_WAIT;
  return fromEscape(chooseEscape(scene, grid, route, suppressWait).word);
}

/** The decision while waiting: go when the way is free, stay while standing is safe, else escape. */
function decideWhileWaiting(scene: Scene, grid: Grid, route: Route, memory: CallerMemory, suppressWait: boolean): Decision {
  const stay: Decision = { mode: 'wait', cause: memory.cause, escape: null, resume: false };
  const go: Decision = { ...KEEP_ROUTE, resume: true };
  if (suppressWait) return go;
  const readyToGo = memory.cause === 'drone' || memory.replanned;
  const waited = scene.hold.word === 'wait' ? scene.hold.age : 0;
  const plan = goPlan(scene);
  if (readyToGo && waited >= MIN_WAIT_BEFORE_GO && isSafe(scene, plan, STOP_MARGIN)) return go;
  if (readyToGo && memory.modeAge >= PATIENT_SECONDS && simulate(scene.map, scene.speed, scene.here, plan(0), contextOf(scene), scene.timeline, ROUTE_MARGIN, scene.immune).hitAt === Infinity) return go;
  if (canStayStill(scene)) return stay;
  return fromEscape(chooseEscape(scene, grid, route, suppressWait).word);
}

/** Where, along the leg, the caller calls the turn at its end, in units from the start of the leg. */
function callPoint(leg: Leg, model: PlayerModel): number {
  if (leg.overrun !== undefined) {
    return leg.length + leg.overrun - Math.max(0.1, startReaction(model) - WALL_LATE) * PLAYER_SPEED;
  }
  return leg.length - turnReaction(model) * PLAYER_SPEED;
}

interface Corner {
  readonly legIndex: number;
  readonly word: Direction | null;
  /** True when the turn cannot be called in time: the player is stopped at the corner. */
  readonly stop: boolean;
}

/**
 * The corners. The word of a leg is said before its corner is called; a turn in the open is called
 * `turnReaction` before the corner, one against a wall late (the wall does the rest). A tight turn,
 * or one called too soon for the word on screen to leave, is made from standing still.
 */
function callCorner(scene: Scene, grid: Grid, memory: CallerMemory, suppressWait: boolean): Corner {
  const keep: Corner = { legIndex: memory.legIndex, word: memory.word, stop: false };
  const leg = scene.legs[memory.legIndex];
  const next = scene.legs[memory.legIndex + 1];
  // The next corner is only looked at once the player has made the turn before it.
  if (leg === undefined || next === undefined || memory.word !== leg.dir || scene.index !== memory.legIndex) return keep;
  // The word of a leg is on screen before its corner is called.
  if (scene.hold.word !== leg.dir) return keep;
  const travel = axisTravel(leg, scene.here);
  const call = callPoint(leg, scene.model);
  const timeToCall = Math.max(0, (call - travel) / PLAYER_SPEED);
  // A leg that ends at a wall may be called late: the wall holds the player until the word comes.
  const tooSoon = leg.overrun === undefined && secondsUntilShown(scene.hold, next.dir) > timeToCall + TURN_ERROR / PLAYER_SPEED;
  const awkward = leg.narrow === true || tooSoon;
  if (awkward && !suppressWait && !memory.cornerStopped) {
    const stopsAt = travel + stopReaction(scene.model) * PLAYER_SPEED;
    if (stopsAt < leg.length) return keep;
    // Standing at the corner has to be safe too (the corner may be in a lane); else the turn is called all the same.
    if (!isSwept(grid, leg.to.x, leg.to.y) || canStopNow(scene)) return { ...keep, stop: true };
  }
  if (travel < call) return keep;
  return { legIndex: memory.legIndex + 1, word: next.dir, stop: false };
}

/** Distance from a point to a leg, as a segment. */
function distanceToLeg(leg: Leg, p: Vec): number {
  return distanceToLegs([leg], p.x, p.y);
}

/**
 * A player that is on a later leg (it has turned without the caller having called the corner, as a
 * player who knows the way does) moves the caller on to that leg: the plans start from the right one.
 */
function syncLeg(memory: CallerMemory, legs: readonly Leg[], here: Vec): CallerMemory {
  // A player that walks the way of the called leg, or of the one before, is where the caller thinks.
  if (memory.moving === null || memory.moving === legs[memory.legIndex]?.dir || memory.moving === legs[memory.legIndex - 1]?.dir) return memory;
  for (let j = legs.length - 1; j > memory.legIndex; j--) {
    const leg = legs[j];
    if (leg === undefined || distanceToLeg(leg, here) > SYNC_DISTANCE || axisTravel(leg, here) < SYNC_TRAVEL) continue;
    return { ...memory, legIndex: j, word: leg.dir, unblocks: false, cornerStopped: false };
  }
  return memory;
}

/** Progress of the stuck clock: it runs while the player does not get closer to the core. */
function stuckClock(memory: CallerMemory, grid: Grid, route: Route, here: Vec, dt: number): CallerMemory {
  let { best, stuck, anchor } = memory;
  const progress = progressAt(grid, route, here.x, here.y);
  if (progress < best - PROGRESS_EPSILON || !Number.isFinite(best)) {
    best = progress;
    stuck = Math.min(0, stuck);
    anchor = here;
  } else if (anchor !== null && Math.hypot(here.x - anchor.x, here.y - anchor.y) > STUCK_RADIUS) {
    // Walking, only not towards the core (a corner overshot, say): not pressed against anything.
    stuck = Math.min(0, stuck);
    anchor = here;
  } else {
    stuck += dt;
  }
  return { ...memory, best, stuck, anchor };
}

/** A stuck player gets the direction that frees it. */
function unblock(memory: CallerMemory, grid: Grid, route: Route, here: Vec): CallerMemory {
  if (memory.stuck < STUCK_SECONDS) return memory;
  const legs = route.legs;
  const free = unblockDirection(grid, route, here.x, here.y, [
    ...(legs[memory.legIndex + 1] === undefined ? [] : [legs[memory.legIndex + 1]?.dir ?? 'left']),
    ...(legs[memory.legIndex] === undefined ? [] : [legs[memory.legIndex]?.dir ?? 'left']),
  ]);
  const best = progressAt(grid, route, here.x, here.y);
  if (free === null) return { ...memory, stuck: 0, best };
  return { ...memory, word: free, unblocks: true, stuck: -UNBLOCK_REST_SECONDS, best };
}

/** The word to say on the route: the newest one, unless it would reverse a word still too young. */
function routeWord(memory: CallerMemory, hold: WordHold, fallback: Direction, moving: Direction | null): CallWord {
  const word = memory.word ?? fallback;
  // A player that goes on the way it was walking is told `go`; one that turns is told the new way.
  if (memory.resume && (word === moving || moving === null)) return 'go';
  if (!memory.unblocks && isDirection(hold.word) && word === oppositeOf(hold.word) && hold.age < FLIP_SECONDS) return hold.word;
  return word;
}

function advanceTime(memory: CallerMemory, dt: number): CallerMemory {
  return { ...memory, modeAge: memory.modeAge + dt, sinceCheck: memory.sinceCheck + dt };
}

function enter(memory: CallerMemory, decision: Decision): CallerMemory {
  const mode = decision.mode;
  const sameMode = mode === memory.mode;
  return {
    ...memory,
    mode,
    modeAge: sameMode ? memory.modeAge : 0,
    cause: sameMode && mode === 'wait' ? memory.cause : decision.cause,
    replanned: sameMode ? memory.replanned : mode !== 'wait' || decision.cause === 'drone',
    out: decision.escape,
    resume: decision.resume,
    stuck: sameMode ? memory.stuck : 0,
    best: sameMode ? memory.best : Infinity,
    anchor: sameMode ? memory.anchor : null,
  };
}

/**
 * The advice a coach would give, from the game state, the route and what the player reads. Pure.
 * The drones are deterministic, so the caller plays the player forward, reaction time included,
 * and says the first word that does not lead to a hit: `wait` at the last safe place to stop, `go`
 * when the way is free, an escape only when stopping is not enough. Turns are called by how fast
 * the player reacts. Null when there is nothing to say (route finished).
 */
export function advise(state: GameState, grid: Grid, route: Route, context: CallerContext): Advice | null {
  const h = heading(grid, route, state.x, state.y);
  if (h === null) return null;
  const dt = context.dt ?? 0;
  const hold = context.hold ?? EMPTY_HOLD;
  const legs = route.legs;
  const base = context.caller ?? rerouteCaller(null, route);
  const offRoute = distanceToLegs(legs, state.x, state.y) > OFF_ROUTE_DISTANCE;
  if (legs[0] === undefined) {
    // A route of a single cell has no legs: fall back to the step direction.
    return { word: context.waiting ? 'go' : h.step, move: h.move, offRoute: false, caller: base };
  }

  const seen = watchPlayer(base, state, hold, dt);
  let memory = advanceTime({ ...seen.memory, legIndex: Math.min(seen.memory.legIndex, legs.length - 1) }, dt);
  if (memory.resume && hold.word === 'go') memory = { ...memory, resume: false };
  const here = seen.here;
  let replan = false;
  let escape: Direction | null = null;

  if (memory.mode === 'escape') {
    if (memory.modeAge >= ESCAPE_SECONDS) {
      memory = enter(memory, { ...START_WAIT, cause: 'escape' });
      replan = true;
    } else {
      escape = memory.out;
    }
  }
  memory = syncLeg(memory, legs, here);
  const scene = sceneOf(state, memory, legs, hold, seen.speed < 0.5 * PLAYER_SPEED);
  if (memory.mode !== 'escape' && memory.sinceCheck >= CHECK_SECONDS - 1e-9) {
    const decision =
      memory.mode === 'wait'
        ? decideWhileWaiting(scene, grid, route, memory, context.suppressWait)
        : decideOnRoute(scene, grid, route, context.suppressWait);
    memory = { ...enter(memory, decision), sinceCheck: 0 };
    if (decision.mode === 'escape') {
      memory = { ...memory, last: here };
      escape = decision.escape;
      replan = false;
    }
  } else if (memory.mode === 'wait' && context.suppressWait) {
    memory = { ...enter(memory, { ...KEEP_ROUTE, resume: true }), sinceCheck: 0 };
  }

  if (memory.mode === 'wait') {
    // After a corner or an escape the route is computed again once the player stands still.
    const standing = hold.word === 'wait' && hold.age >= stopReaction(memory.model) + 0.1;
    if (!memory.replanned && standing) {
      memory = { ...memory, replanned: true };
      replan = true;
    }
    return { word: 'wait', move: null, offRoute, replan, caller: memory };
  }
  if (memory.mode === 'escape') {
    const dir = escape ?? memory.out ?? h.step;
    return { word: dir, move: dir, offRoute, replan, escape: true, caller: memory };
  }

  memory = stuckClock(memory, grid, route, here, dt);
  memory = unblock(memory, grid, route, here);
  const corner = callCorner(scene, grid, memory, context.suppressWait);
  if (corner.stop) {
    memory = { ...enter(memory, { ...START_WAIT, cause: 'corner' }), cornerStopped: true };
    return { word: 'wait', move: null, offRoute, caller: memory };
  }
  if (corner.legIndex !== memory.legIndex) {
    memory = { ...memory, legIndex: corner.legIndex, word: corner.word, unblocks: false, cornerStopped: false, stuck: Math.min(memory.stuck, 0) };
  }
  const word = routeWord(memory, hold, h.step, memory.moving);
  return { word, move: h.move, offRoute, replan, caller: memory };
}

/**
 * What is shown: `wait` at once (it is a danger), any other word after the one on screen has
 * had its minimum time. An escape (`urgent`) is shown at once, like `wait`. There is no queue: the
 * caller says its newest word at every step, so a word that has been replaced by a newer one
 * never shows up late. A direction shown again after `wait` or `go` has the age it had before.
 */
export function holdWord(hold: WordHold, said: CallWord | null, dt: number, urgent = false): WordHold {
  if (hold.word === null) return said === null ? hold : { word: said, age: 0 };
  const age = hold.age + dt;
  if (said === null || said === hold.word) return { ...hold, age };
  const minimum = isStatus(hold.word) ? MIN_STATUS_SECONDS : MIN_WORD_SECONDS;
  if (!(said === 'wait' || urgent || age >= minimum)) return { ...hold, age };
  const kept = isDirection(hold.word) ? { word: hold.word, age } : hold.kept;
  if (isStatus(said)) return kept === undefined ? { word: said, age: 0 } : { word: said, age: 0, kept };
  if (isStatus(hold.word) && kept !== undefined && kept.word === said) return { word: said, age: kept.age };
  return { word: said, age: 0 };
}

/** Where the player will be when it can react to a new word: the route is computed from there. */
export function predictedStart(state: GameState, memory: CallerMemory | null, hold: WordHold): Vec {
  const here: Vec = { x: state.x, y: state.y };
  if (memory === null || memory.moving === null) return here;
  const stop = stopReaction(memory.model);
  const left = memory.mode === 'wait' ? (hold.word === 'wait' ? later(stop - hold.age) : stop) : startReaction(memory.model);
  return walk(state.map, here, memory.moving, left);
}
