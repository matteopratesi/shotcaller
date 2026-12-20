// SPDX-License-Identifier: Apache-2.0
import { MAX_CORE_COUNT, LEVELS, isLevelId, type LevelId } from '../game';

export type Mode = 'duo' | 'solo';
export type Level = LevelId;

export const MODES: readonly Mode[] = ['duo', 'solo'];
export const MAX_NAME_LENGTH = 10;
/** Name saved when a player skips or leaves the field empty. */
export const SKIPPED_NAME = '???';

export interface Score {
  /** Random identifier, unique enough to tell entries apart. */
  readonly id: string;
  readonly mode: Mode;
  readonly level: Level;
  readonly player: string;
  /** Empty in solo mode. */
  readonly coach: string;
  readonly score: number;
  readonly cores: number;
  /** Whole seconds left at the end of the round. */
  readonly secondsLeft: number;
  readonly hits: number;
  /** Local day, `YYYY-MM-DD`. */
  readonly day: string;
  /** Milliseconds since the epoch at which the score was saved. */
  readonly at: number;
}

const NAME_CHARS = /^[A-Z0-9 -]+$/;
const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ID_LENGTH = 64;
const MAX_SCORE = 1_000_000;
const MAX_HITS = 100_000;

/** True for a name the archive may hold: 1 to 10 allowed characters, or the skip marker. */
export function isValidName(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value === SKIPPED_NAME) return true;
  return value.length >= 1 && value.length <= MAX_NAME_LENGTH && NAME_CHARS.test(value);
}

/** Uppercases and drops forbidden characters; does not cut or trim. */
export function filterName(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9 -]/g, '');
}

/** Clean name from typed text: filtered, trimmed, at most 10 characters; empty becomes `???`. */
export function cleanName(raw: string): string {
  const name = filterName(raw).slice(0, MAX_NAME_LENGTH).trim();
  return name === '' ? SKIPPED_NAME : name;
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY_FORMAT.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= (lengths[month - 1] ?? 0);
}

/** Validates one archive entry; returns a clean copy or null. Never throws. */
export function parseScore(value: unknown): Score | null {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const v = value as Record<string, unknown>;
    const { id, mode, level, player, coach, score, cores, secondsLeft, hits, day, at } = v;
    if (typeof id !== 'string' || id.length < 1 || id.length > MAX_ID_LENGTH) return null;
    if (mode !== 'duo' && mode !== 'solo') return null;
    if (!isLevelId(level)) return null;
    if (!isValidName(player)) return null;
    if (mode === 'solo' ? coach !== '' : !isValidName(coach)) return null;
    if (typeof coach !== 'string') return null;
    if (!isInt(score, 0, MAX_SCORE)) return null;
    if (!isInt(cores, 0, MAX_CORE_COUNT)) return null;
    if (!isInt(secondsLeft, 0, LEVELS[level].roundSeconds)) return null;
    if (!isInt(hits, 0, Math.min(MAX_HITS, LEVELS[level].maxHits))) return null;
    if (!isDay(day)) return null;
    if (!isInt(at, 0, Number.MAX_SAFE_INTEGER)) return null;
    return { id, mode, level, player, coach, score, cores, secondsLeft, hits, day, at };
  } catch {
    return null;
  }
}

/** Local day as `YYYY-MM-DD` for a time in milliseconds. */
export function localDay(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Random identifier for a score. */
export function createScoreId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
