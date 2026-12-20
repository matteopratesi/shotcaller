// SPDX-License-Identifier: Apache-2.0
import { COLORS } from './palette';
import { LEVELS, type LevelId } from '../game';
import { formatRow, type Score } from '../scores';
import { DARK, levelColor, text } from './draw';

export const BOARD_TITLE = 'SHOTCALLER LEADERBOARD';
export const BOARD_EMPTY = 'No scores yet. Be the first!';
export const BOARD_HINT = 'Click a row, then press Delete to remove it. Esc: deselect.';

const TITLE_UNITS = 5.5;

export type BoardSection = 'today' | 'all' | 'solo';

export interface BoardRow {
  readonly section: BoardSection;
  readonly score: Score;
  readonly rank: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Font size for the row text. */
  readonly font: number;
}

export interface BoardLists {
  /** The level the three lists belong to. */
  readonly level: LevelId;
  readonly today: readonly Score[];
  readonly all: readonly Score[];
  readonly solo: readonly Score[];
}

export interface BoardLayout {
  /** The level name under the title. */
  readonly levelName: { readonly label: string; readonly x: number; readonly y: number; readonly font: number };
  readonly rows: readonly BoardRow[];
  readonly headers: readonly { readonly label: string; readonly x: number; readonly y: number; readonly font: number }[];
}

/** Where every row goes on a canvas of `w` by `h`. Pure, so clicks can be matched to rows. */
export function boardLayout(lists: BoardLists, w: number, h: number): BoardLayout {
  const rows: BoardRow[] = [];
  const headers: { label: string; x: number; y: number; font: number }[] = [];
  const colWidth = w * 0.46;
  const u = Math.min(w, h * 1.6) / 100;
  // The level name sits under the title with free space above it of half the title's height.
  const titleY = h * 0.06;
  const titleSize = u * TITLE_UNITS;
  const nameFont = u * 3;
  const nameY = titleY + titleSize / 2 + titleSize / 2 + nameFont / 2;
  const nameBottom = nameY + nameFont / 2;
  // Lists start under the level name; ten rows must still end above the solo list.
  const bigRow = Math.min(h * 0.057, (h * 0.815 - nameBottom - u * 0.5) / 11.15);
  const listTop = nameBottom + u * 0.5 + bigRow * 1.15;
  const smallRow = h * 0.03;
  const place = (
    section: BoardSection,
    list: readonly Score[],
    x: number,
    top: number,
    rowHeight: number,
    label: string,
  ): void => {
    headers.push({ label, x: x + colWidth / 2, y: top - rowHeight * 0.8, font: rowHeight * 0.7 });
    list.forEach((score, i) => {
      rows.push({
        section,
        score,
        rank: i + 1,
        x,
        y: top + i * rowHeight,
        width: colWidth,
        height: rowHeight,
        font: rowHeight * 0.62,
      });
    });
  };
  place('today', lists.today, w * 0.03, listTop, bigRow, 'TODAY  (2 PLAYERS)');
  place('all', lists.all, w * 0.51, listTop, bigRow, 'ALL TIME  (2 PLAYERS)');
  place('solo', lists.solo, w * 0.03, h * 0.855, smallRow, 'SOLO TOP 5');
  const levelName = { label: LEVELS[lists.level].label, x: w / 2, y: nameY, font: nameFont };
  return { rows, headers, levelName };
}

/** The row under a point, or null. */
export function rowAt(layout: BoardLayout, x: number, y: number): BoardRow | null {
  for (const row of layout.rows) {
    if (x >= row.x && x < row.x + row.width && y >= row.y && y < row.y + row.height) return row;
  }
  return null;
}

/** Identity of a row on screen: the same score can show in two lists. */
function isSelected(row: BoardRow, selected: string | null): boolean {
  return selected !== null && row.score.id === selected;
}

/** Draws the whole board. `highlighted` holds the ids of freshly saved scores. */
export function drawBoard(
  c: CanvasRenderingContext2D,
  lists: BoardLists,
  highlighted: ReadonlySet<string>,
  selected: string | null,
  w: number,
  h: number,
  editable: boolean,
): void {
  c.fillStyle = DARK;
  c.fillRect(0, 0, w, h);
  const u = Math.min(w, h * 1.6) / 100;
  text(c, BOARD_TITLE, w / 2, h * 0.06, u * TITLE_UNITS, COLORS.player, 'bold');
  const { levelName } = boardLayout(lists, w, h);
  text(c, levelName.label, levelName.x, levelName.y, levelName.font, levelColor({ level: lists.level }), 'bold');
  const empty = lists.today.length === 0 && lists.all.length === 0 && lists.solo.length === 0;
  if (empty) {
    text(c, BOARD_EMPTY, w / 2, h / 2, u * 4, COLORS.text, 'bold');
    return;
  }
  const layout = boardLayout(lists, w, h);
  for (const header of layout.headers) text(c, header.label, header.x, header.y, header.font, COLORS.textSoft, 'bold');
  for (const row of layout.rows) {
    const fresh = highlighted.has(row.score.id);
    const chosen = isSelected(row, selected);
    if (fresh || chosen) {
      c.fillStyle = chosen ? 'rgba(255, 77, 94, 0.35)' : 'rgba(77, 255, 208, 0.25)';
      c.fillRect(row.x, row.y, row.width, row.height * 0.92);
    }
    const label = formatRow(row.rank, row.score);
    let font = row.font;
    c.font = `bold ${font}px system-ui, sans-serif`;
    const natural = c.measureText(label).width;
    const room = row.width * 0.96;
    if (natural > room) font *= room / natural;
    c.font = `bold ${font}px system-ui, sans-serif`;
    c.fillStyle = fresh ? COLORS.core : row.rank === 1 ? COLORS.player : COLORS.white;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(label, row.x + row.width * 0.02, row.y + row.height * 0.46);
  }
  if (editable) text(c, BOARD_HINT, w * 0.75, h * 0.93, u * 1.4, COLORS.textSoft);
}
