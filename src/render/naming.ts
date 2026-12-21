// SPDX-License-Identifier: Apache-2.0
import { COLORS } from './palette';
import type { NamingState } from '../scores';
import { readable } from './draw';

export const PLAYER_PROMPT = 'PLAYER NAME';
export const COACH_PROMPT = 'COACH NAME';
export const NAMING_HINT = 'Enter or tap: confirm   Esc: skip   Pad: A / B';
export const NAMING_HINT_TOUCH = 'Tap to type   Done: confirm';

/** Label above the field for the current stage. */
export function namingLabel(naming: NamingState): string {
  return naming.stage === 'coach' ? COACH_PROMPT : PLAYER_PROMPT;
}

/**
 * Name entry over the end screen. `place` is the text shown once saved ("#3 today");
 * `stored` is false when the write failed, and then `NOT SAVED` replaces it.
 * The cursor blinks from the idle time of the entry, so no clock is read here.
 */
export function drawNaming(
  c: CanvasRenderingContext2D,
  naming: NamingState,
  place: string | null,
  stored: boolean,
  w: number,
  h: number,
  steadyCursor = false,
  touch = false,
  dpr = 1,
): void {
  const u = Math.min(w, h * 1.6) / 100;
  c.fillStyle = 'rgba(11, 13, 18, 0.9)';
  c.fillRect(0, 0, w, h);
  if (naming.stage === 'saved') {
    if (!stored) {
      readable(c, 'NOT SAVED', w / 2, h * 0.45, u * 6, COLORS.textSoft, 'bold', w, dpr);
      return;
    }
    readable(c, 'SAVED', w / 2, h * 0.38, u * 4, COLORS.core, 'bold', w, dpr);
    if (place !== null) readable(c, place, w / 2, h * 0.52, u * 10, COLORS.player, 'bold', w, dpr);
    return;
  }
  readable(c, namingLabel(naming), w / 2, h * 0.3, u * 4.5, COLORS.core, 'bold', w, dpr);
  const cursor = steadyCursor || Math.floor(naming.idle * 2) % 2 === 0 ? '_' : ' ';
  readable(c, `${naming.text}${cursor}`, w / 2, h * 0.5, u * 9, COLORS.player, 'bold', w, dpr);
  readable(c, touch ? NAMING_HINT_TOUCH : NAMING_HINT, w / 2, h * 0.7, u * 2.4, COLORS.textSoft, 'normal', w, dpr);
}
