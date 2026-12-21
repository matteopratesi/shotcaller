// SPDX-License-Identifier: Apache-2.0
import { LEVELS } from '../game';
import type { Level, Mode, Score } from './score';

/** Entries shown in a top list. */
export const TOP_SIZE = 10;

/** What a finished game needs to be ranked. */
export interface Candidate {
  readonly mode: Mode;
  readonly level: Level;
  readonly score: number;
  readonly secondsLeft: number;
}

/** Negative when `a` ranks above `b`: higher score, then more seconds left, then older. */
export function compareScores(a: Score, b: Score): number {
  return b.score - a.score || b.secondsLeft - a.secondsLeft || a.at - b.at;
}

function inBoard(s: Score, mode: Mode, level: Level): boolean {
  return s.mode === mode && s.level === level;
}

/** Best `n` scores of the given day for a mode and level. */
export function topToday(
  scores: readonly Score[],
  mode: Mode,
  level: Level,
  today: string,
  n: number = TOP_SIZE,
): Score[] {
  return scores
    .filter((s) => inBoard(s, mode, level) && s.day === today)
    .sort(compareScores)
    .slice(0, n);
}

/** Best `n` scores ever for a mode and level. */
export function topAllTime(
  scores: readonly Score[],
  mode: Mode,
  level: Level,
  n: number = TOP_SIZE,
): Score[] {
  return scores
    .filter((s) => inBoard(s, mode, level))
    .sort(compareScores)
    .slice(0, n);
}

/** Would this score enter today's top `n`? Zero never does; on a full tie the older entry wins. */
export function entersTopToday(
  scores: readonly Score[],
  candidate: Candidate,
  today: string,
  n: number = TOP_SIZE,
): boolean {
  if (candidate.score <= 0) return false;
  const top = topToday(scores, candidate.mode, candidate.level, today, n);
  if (top.length < n) return true;
  const last = top[top.length - 1];
  if (last === undefined) return true;
  return (
    candidate.score > last.score ||
    (candidate.score === last.score && candidate.secondsLeft > last.secondsLeft)
  );
}

/** 1-based place of a saved score among today's scores of its mode and level; null if absent. */
export function placeToday(scores: readonly Score[], id: string, today: string): number | null {
  const found = scores.find((s) => s.id === id);
  if (found === undefined) return null;
  const list = scores
    .filter((s) => inBoard(s, found.mode, found.level) && s.day === today)
    .sort(compareScores);
  const index = list.findIndex((s) => s.id === id);
  return index < 0 ? null : index + 1;
}

/** Ids present in `next` and not in `previous`. */
export function newIds(previous: readonly Score[], next: readonly Score[]): string[] {
  const known = new Set(previous.map((s) => s.id));
  return next.filter((s) => !known.has(s.id)).map((s) => s.id);
}

/** `3850` becomes `3,850`. */
export function formatPoints(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** One board row, for example `#1  LUCA & MARA  3,850  4/4`. */
export function formatRow(rank: number, s: Score): string {
  const who = s.mode === 'solo' ? s.player : `${s.player} & ${s.coach}`;
  return `#${rank}  ${who}  ${formatPoints(s.score)}  ${s.cores}/${LEVELS[s.level].cores}`;
}
