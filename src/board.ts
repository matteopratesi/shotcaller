// SPDX-License-Identifier: Apache-2.0
import { LEVEL_IDS, type LevelId } from './game';
import { boardLayout, drawBoard, rowAt, type BoardLists } from './render';
import {
  SCORES_KEY,
  loadScores,
  localDay,
  newIds,
  removeScore,
  topAllTime,
  topToday,
  type KeyValueStorage,
  type Score,
} from './scores';

/** Seconds a freshly saved score stays highlighted. */
export const HIGHLIGHT_MS = 10_000;
/** Milliseconds the board stays on one level before it shows the next. */
export const BOARD_ROTATE_MS = 10_000;

/** Levels with at least one saved score, in any mode, in the order of `LEVEL_IDS`; `normal` when there are none. */
export function boardLevels(scores: readonly Score[]): LevelId[] {
  const found = LEVEL_IDS.filter((level) => scores.some((s) => s.level === level));
  return found.length === 0 ? ['normal'] : found;
}

export interface BoardController {
  /** Draws the board for the clock reading `now` (milliseconds). */
  draw(c: CanvasRenderingContext2D, w: number, h: number, now: number): void;
  /** Removes every listener. */
  dispose(): void;
}

function listsFor(scores: readonly Score[], today: string, level: LevelId): BoardLists {
  return {
    level,
    today: topToday(scores, 'duo', level, today),
    all: topAllTime(scores, 'duo', level),
    solo: topAllTime(scores, 'solo', level, 5),
  };
}

/**
 * The board window: reads the archive, follows changes made by other windows (`storage`
 * event) and lets the operator delete a row. `canvas` is used to map clicks to rows.
 */
export function createBoard(
  canvas: HTMLCanvasElement,
  storage: KeyValueStorage | null,
  clock: () => number,
  target: Window = window,
  fixedLevel: LevelId | null = null,
  editable = false,
): BoardController {
  let scores = loadScores(storage);
  const highlights = new Map<string, number>();
  let selected: string | null = null;
  let lastSize = { w: 1, h: 1 };
  let level: LevelId = fixedLevel ?? boardLevels(scores)[0] ?? 'normal';
  let shownSince: number | null = null;
  let drawn: BoardLists = listsFor(scores, localDay(clock()), level);

  const show = (next: LevelId, since: number): void => {
    if (next !== level) selected = null;
    level = next;
    shownSince = since;
  };

  const reload = (): void => {
    const next = loadScores(storage);
    const until = clock() + HIGHLIGHT_MS;
    const fresh = newIds(scores, next);
    for (const id of fresh) highlights.set(id, until);
    scores = next;
    if (fixedLevel === null) {
      let latest: Score | undefined;
      for (const s of next) {
        if (fresh.includes(s.id) && (latest === undefined || s.at > latest.at)) latest = s;
      }
      if (latest !== undefined) show(latest.level, clock());
    }
    if (selected !== null && !scores.some((s) => s.id === selected)) selected = null;
  };

  const onStorage = (e: StorageEvent): void => {
    if (e.key === null || e.key === SCORES_KEY) reload();
  };
  const onClick = (e: MouseEvent): void => {
    if (!editable) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * lastSize.w;
    const y = ((e.clientY - rect.top) / rect.height) * lastSize.h;
    const layout = boardLayout(drawn, lastSize.w, lastSize.h);
    selected = rowAt(layout, x, y)?.score.id ?? null;
  };
  const onKey = (e: KeyboardEvent): void => {
    if (!editable) return;
    if (e.key === 'Escape') {
      selected = null;
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected !== null) {
      e.preventDefault();
      const next = removeScore(storage, selected);
      if (next !== null) scores = next;
      selected = null;
    }
  };

  target.addEventListener('storage', onStorage);
  target.addEventListener('keydown', onKey);
  canvas.addEventListener('click', onClick);

  return {
    draw: (c, w, h, now) => {
      lastSize = { w, h };
      if (fixedLevel === null) {
        const levels = boardLevels(scores);
        if (shownSince === null || !levels.includes(level)) {
          show(levels.includes(level) ? level : (levels[0] ?? 'normal'), now);
        } else if (now - shownSince >= BOARD_ROTATE_MS) {
          show(levels[(levels.indexOf(level) + 1) % levels.length] ?? 'normal', now);
        }
      }
      for (const [id, until] of highlights) if (now >= until) highlights.delete(id);
      drawn = listsFor(scores, localDay(clock()), level);
      drawBoard(c, drawn, new Set(highlights.keys()), selected, w, h, editable);
    },
    dispose: () => {
      target.removeEventListener('storage', onStorage);
      target.removeEventListener('keydown', onKey);
      canvas.removeEventListener('click', onClick);
    },
  };
}
