// SPDX-License-Identifier: Apache-2.0
import { compareScores } from './board';
import { parseScore, type Score } from './score';

/** Versioned key: bump the suffix when the stored format changes. */
export const SCORES_KEY = 'shotcaller-scores-v1';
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

/** Best first, keeping at most `MAX_SCORES`: the lowest ones go. */
export function trimScores(scores: readonly Score[]): Score[] {
  return [...scores].sort(compareScores).slice(0, MAX_SCORES);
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
