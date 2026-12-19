// SPDX-License-Identifier: Apache-2.0
import {
  INVULNERABILITY_SECONDS,
  LEVELS,
  isLevelId,
  mapFor,
  type Drone,
  type GameMap,
  type GameState,
  type Phase,
} from '../game';

/** Versioned channel name: bump the suffix when the message format changes. */
export const CHANNEL_NAME = 'shotcaller-v2';
/** Protocol version carried by every message. */
export const PROTOCOL_VERSION = 2;
/** Game steps (of 1/60 s) between two snapshots: 30 snapshots per second. */
export const SNAPSHOT_EVERY_STEPS = 2;
/** Milliseconds without snapshots after which the coach shows "waiting". */
export const SILENCE_TIMEOUT_MS = 2000;

const MAX_ID_LENGTH = 64;
const MAX_COUNTER = 1_000_000;
const MAX_SEQ = Number.MAX_SAFE_INTEGER;

/** The state as it travels: the map is not sent, the coach rebuilds it from level and seed. */
export type WireState = Omit<GameState, 'map'>;

/** A snapshot as the player window sends it. */
export interface WireSnapshotMessage {
  readonly type: 'snapshot';
  readonly version: typeof PROTOCOL_VERSION;
  readonly sender: string;
  readonly seq: number;
  readonly state: WireState;
}

/** A snapshot as the coach receives it, with the map rebuilt. */
export interface SnapshotMessage {
  readonly type: 'snapshot';
  readonly version: typeof PROTOCOL_VERSION;
  /** Identifier of the player window that produced the snapshot. */
  readonly sender: string;
  readonly seq: number;
  readonly state: GameState;
}

/** Sent by a coach window when it opens, to get a snapshot right away. */
export interface RequestMessage {
  readonly type: 'request';
  readonly version: typeof PROTOCOL_VERSION;
  readonly sender: string;
}

export type SyncMessage = SnapshotMessage | RequestMessage;

/** The state without its map, ready to be sent. */
export function toWireState(state: GameState): WireState {
  const { map: _map, ...wire } = state;
  void _map;
  return wire;
}

type Obj = Record<string, unknown>;

function isObject(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isInt(value: unknown, min: number, max: number): value is number {
  return inRange(value, min, max) && Number.isInteger(value);
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= MAX_ID_LENGTH;
}

function isPhase(value: unknown): value is Phase {
  return value === 'title' || value === 'select' || value === 'playing' || value === 'end' || value === 'naming';
}

function parseDrones(value: unknown, map: GameMap): readonly Drone[] | null {
  if (!Array.isArray(value) || value.length !== map.dronePaths.length) return null;
  const drones: Drone[] = [];
  for (let i = 0; i < value.length; i++) {
    const item: unknown = value[i];
    const path = map.dronePaths[i];
    if (path === undefined || !isObject(item)) return null;
    const { x, y, target } = item;
    if (!inRange(x, 0, map.width) || !inRange(y, 0, map.height)) return null;
    if (!isInt(target, 0, path.length - 1)) return null;
    drones.push({ x, y, target });
  }
  return drones;
}

function parseCores(value: unknown, map: GameMap): readonly boolean[] | null {
  if (!Array.isArray(value) || value.length !== map.cores.length) return null;
  const cores: boolean[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'boolean') return null;
    cores.push(item);
  }
  return cores;
}

/** Validates a game state received from the network; returns a clean copy or null. */
export function parseState(value: unknown): GameState | null {
  if (!isObject(value)) return null;
  const { phase, level, seed, x, y, timeLeft, hits, invulnerableLeft, score, phaseTime, released } = value;
  if (!isPhase(phase)) return null;
  if (!isLevelId(level) || !isInt(seed, 0, 0xffffffff)) return null;
  const map = mapFor(level, seed);
  if (!inRange(x, 0, map.width) || !inRange(y, 0, map.height)) return null;
  if (!inRange(timeLeft, 0, LEVELS[level].roundSeconds)) return null;
  if (!isInt(hits, 0, Math.min(MAX_COUNTER, LEVELS[level].maxHits))) return null;
  if (!inRange(invulnerableLeft, 0, INVULNERABILITY_SECONDS)) return null;
  if (!isInt(score, 0, MAX_COUNTER * 100)) return null;
  if (!inRange(phaseTime, 0, Number.MAX_VALUE)) return null;
  if (typeof released !== 'boolean') return null;
  const cores = parseCores(value['cores'], map);
  const drones = parseDrones(value['drones'], map);
  if (cores === null || drones === null) return null;
  return { phase, level, seed, map, x, y, cores, drones, timeLeft, hits, invulnerableLeft, score, phaseTime, released };
}

/** Validates anything received from the channel; returns a clean message or null. Never throws. */
export function parseMessage(value: unknown): SyncMessage | null {
  try {
    if (!isObject(value)) return null;
    if (value['version'] !== PROTOCOL_VERSION) return null;
    const sender = value['sender'];
    if (!isId(sender)) return null;
    if (value['type'] === 'request') {
      return { type: 'request', version: PROTOCOL_VERSION, sender };
    }
    if (value['type'] === 'snapshot') {
      const seq = value['seq'];
      if (!isInt(seq, 0, MAX_SEQ)) return null;
      const state = parseState(value['state']);
      if (state === null) return null;
      return { type: 'snapshot', version: PROTOCOL_VERSION, sender, seq, state };
    }
    return null;
  } catch {
    // Hostile objects (throwing getters, proxies) are simply ignored.
    return null;
  }
}
