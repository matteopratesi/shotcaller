// SPDX-License-Identifier: Apache-2.0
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

export interface BoardController {
  /** Draws the board for the clock reading `now` (milliseconds). */
  draw(c: CanvasRenderingContext2D, w: number, h: number, now: number): void;
  /** Removes every listener. */
  dispose(): void;
}

function listsFor(scores: readonly Score[], today: string): BoardLists {
  return {
    today: topToday(scores, 'duo', 'normal', today),
    all: topAllTime(scores, 'duo', 'normal'),
    solo: topAllTime(scores, 'solo', 'normal', 5),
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
): BoardController {
  let scores = loadScores(storage);
  const highlights = new Map<string, number>();
  let selected: string | null = null;
  let lastSize = { w: 1, h: 1 };
  let drawn: BoardLists = listsFor(scores, localDay(clock()));

  const reload = (): void => {
    const next = loadScores(storage);
    const until = clock() + HIGHLIGHT_MS;
    for (const id of newIds(scores, next)) highlights.set(id, until);
    scores = next;
    if (selected !== null && !scores.some((s) => s.id === selected)) selected = null;
  };

  const onStorage = (e: StorageEvent): void => {
    if (e.key === null || e.key === SCORES_KEY) reload();
  };
  const onClick = (e: MouseEvent): void => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * lastSize.w;
    const y = ((e.clientY - rect.top) / rect.height) * lastSize.h;
    const layout = boardLayout(drawn, lastSize.w, lastSize.h);
    selected = rowAt(layout, x, y)?.score.id ?? null;
  };
  const onKey = (e: KeyboardEvent): void => {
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
      for (const [id, until] of highlights) if (now >= until) highlights.delete(id);
      drawn = listsFor(scores, localDay(clock()));
      drawBoard(c, drawn, new Set(highlights.keys()), selected, w, h);
    },
    dispose: () => {
      target.removeEventListener('storage', onStorage);
      target.removeEventListener('keydown', onKey);
      canvas.removeEventListener('click', onClick);
    },
  };
}
