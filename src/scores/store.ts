// SPDX-License-Identifier: Apache-2.0
import { compareScores, topAllTime, topToday } from './board';
import { parseScore, type Score } from './score';

/** Versioned key: bump the suffix when the stored format changes. */
export const SCORES_KEY = 'shotcaller-scores-v2';
/** Read-only fallback: the archive of older builds, never written or removed. */
export const LEGACY_SCORES_KEY = 'shotcaller-scores-v1';
export const MAX_SCORES = 500;

/** The small part of `localStorage` the game uses. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** `localStorage`, or null when the browser does not offer it. */
export function browserStorage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Reads the archive. Invalid entries are dropped; missing, broken or unreadable storage is empty. */
export function loadScores(storage: KeyValueStorage | null): Score[] {
  if (storage === null) return [];
  let raw: string | null;
  try {
    raw = storage.getItem(SCORES_KEY);
    if (raw === null) raw = storage.getItem(LEGACY_SCORES_KEY);
  } catch {
    return [];
  }
  if (raw === null) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const scores: Score[] = [];
  for (const item of data as unknown[]) {
    const score = parseScore(item);
    if (score === null || seen.has(score.id)) continue;
    seen.add(score.id);
    scores.push(score);
  }
  return scores;
}

/**
 * Best first, keeping at most `MAX_SCORES`. The all-time top 10 and the top 10 of the latest day
 * (per mode and level) are always kept; the rest is filled with the best of the others.
 */
export function trimScores(scores: readonly Score[]): Score[] {
  const sorted = [...scores].sort(compareScores);
  if (sorted.length <= MAX_SCORES) return sorted;
  let latest: Score | undefined;
  for (const s of sorted) if (latest === undefined || s.at > latest.at) latest = s;
  const protectedIds = new Set<string>();
  const boards = new Set(sorted.map((s) => `${s.mode}|${s.level}`));
  for (const key of boards) {
    const [mode, level] = key.split('|') as [Score['mode'], Score['level']];
    for (const s of topAllTime(sorted, mode, level)) protectedIds.add(s.id);
    if (latest !== undefined) {
      for (const s of topToday(sorted, mode, level, latest.day)) protectedIds.add(s.id);
    }
  }
  let room = MAX_SCORES - protectedIds.size;
  return sorted.filter((s) => {
    if (protectedIds.has(s.id)) return true;
    if (room <= 0) return false;
    room -= 1;
    return true;
  });
}

/** Writes the archive; false when storage is missing or full. */
export function saveScores(storage: KeyValueStorage | null, scores: readonly Score[]): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(SCORES_KEY, JSON.stringify(trimScores(scores)));
    return true;
  } catch {
    return false;
  }
}

/** Adds a score and saves; returns the new archive, or null if it could not be saved. */
export function addScore(storage: KeyValueStorage | null, score: Score): Score[] | null {
  const next = trimScores([...loadScores(storage), score]);
  return saveScores(storage, next) ? next : null;
}

/** Removes a score by id and saves; returns the new archive, or null if it could not be saved. */
export function removeScore(storage: KeyValueStorage | null, id: string): Score[] | null {
  const next = loadScores(storage).filter((s) => s.id !== id);
  return saveScores(storage, next) ? next : null;
}
