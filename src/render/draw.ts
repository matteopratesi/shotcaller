// SPDX-License-Identifier: Apache-2.0
import { COLORS } from './palette';
import { drawBattery, drawBug, drawRobot } from './sprites';
import {
  CORE_RADIUS,
  DRONE_RADIUS,
  END_LOCK_SECONDS,
  LEVELS,
  LEVEL_IDS,
  PLAYER_SIZE,
  SELECT_SECONDS,
  coresTaken,
  type GameMap,
  type GameState,
} from '../game';

export const DARK = COLORS.background;
const FONT = 'system-ui, sans-serif';
const DRONE_COLOR = COLORS.drone;
const SECONDARY_COLOR = COLORS.textSoft;

export interface View {
  readonly scale: number;
  readonly ox: number;
  readonly oy: number;
}

/** Share of the view height taken by the HUD band at the top. */
export const HUD_BAND_SHARE = 0.09;

/** Height of the HUD band for a view of height `h`. */
export function hudBand(h: number): number {
  return h * HUD_BAND_SHARE;
}

/**
 * Fits the whole map into the canvas below a band of height `top`, keeping its aspect ratio and
 * centering it in the space that is left.
 */
export function fitView(map: GameMap, w: number, h: number, top = 0): View {
  const room = h - top;
  const scale = Math.min(w / map.width, room / map.height);
  return { scale, ox: (w - map.width * scale) / 2, oy: top + (room - map.height * scale) / 2 };
}

/** The robot is never smaller than this on screen, in CSS pixels. */
export const MIN_PLAYER_CSS_PX = 20;

/** One axis of `followView`: the map centered if it fits, else the player centered and clamped to the map edges. */
function followAxis(mapSize: number, pos: number, scale: number, start: number, room: number): number {
  const size = mapSize * scale;
  if (size <= room) return start + (room - size) / 2;
  const offset = room / 2 - pos * scale;
  return start + Math.min(0, Math.max(room - size, offset));
}

/**
 * Like `fitView`, but when the scale that fits the whole map is under `minScale` it uses `minScale`
 * and follows the player at (x, y), stopping at the map edges.
 */
export function followView(map: GameMap, x: number, y: number, w: number, h: number, top: number, minScale: number): View {
  const fit = fitView(map, w, h, top);
  if (fit.scale >= minScale) return fit;
  const room = h - top;
  return {
    scale: minScale,
    ox: followAxis(map.width, x, minScale, 0, w),
    oy: followAxis(map.height, y, minScale, top, room),
  };
}

/** Where the HUD text goes inside the band, and how big. Every line sits inside `[0, band]`. */
export function hudLayout(w: number, h: number): {
  readonly band: number;
  readonly y: number;
  readonly time: number;
  readonly side: number;
  readonly margin: number;
  readonly sideWidth: number;
} {
  const band = hudBand(h);
  return { band, y: band / 2, time: band * 0.7, side: band * 0.42, margin: w * 0.02, sideWidth: w * 0.37 };
}

export function text(
  c: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = 'normal',
): void {
  c.font = `${weight} ${size}px ${FONT}`;
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(value, x, y);
}

/** Texts are never smaller than this on screen, in CSS pixels. */
export const MIN_TEXT_CSS_PX = 14;
const FIT_SHARE = 0.92;

/**
 * Size to draw `value` at: `size`, raised to 14 CSS pixels, unless that does not fit in 92% of the
 * width `w`: then it shrinks until it does.
 */
export function readableSize(
  c: CanvasRenderingContext2D,
  value: string,
  size: number,
  weight: string,
  w: number,
  dpr: number,
): number {
  const min = MIN_TEXT_CSS_PX * dpr;
  if (size >= min) return size;
  c.font = `${weight} ${min}px ${FONT}`;
  const natural = c.measureText(value).width;
  return natural > w * FIT_SHARE ? (min * w * FIT_SHARE) / natural : min;
}

export function readable(
  c: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight: string,
  w: number,
  dpr: number,
): void {
  text(c, value, x, y, readableSize(c, value, size, weight, w, dpr), color, weight);
}

export interface RenderOptions {
  /** Touch screen: the level choice help talks about dragging and tapping. */
  readonly touch?: boolean;
  /** Solo game: the title and the end screen say so. */
  readonly solo?: boolean;
  /** False leaves the timer and the cores off the map (the solo panel shows them). */
  readonly hud?: boolean;
  /** Canvas pixels per CSS pixel (default 1). */
  readonly dpr?: number;
}

export const TITLE_PROMPT = 'Arrow keys, d-pad or tap to start';
export const END_PROMPT = 'Press an arrow key or tap';

function drawTitle(c: CanvasRenderingContext2D, w: number, h: number, solo: boolean, dpr: number): void {
  const u = Math.min(w, h * 1.6) / 100;
  text(c, 'SHOTCALLER', w / 2, h * 0.4, u * 10, COLORS.player, 'bold');
  readable(c, 'One sees. One moves. Talk.', w / 2, h * 0.52, u * 3.2, COLORS.text, 'normal', w, dpr);
  if (solo) readable(c, 'Solo mode: the caller tells you where to go', w / 2, h * 0.59, u * 2.2, COLORS.core, 'normal', w, dpr);
  readable(c, TITLE_PROMPT, w / 2, h * 0.67, u * 2.4, COLORS.textSoft, 'normal', w, dpr);
}

export const SOUND_KEY_HINT = 'M';

/** The sound state, small, at the top left of the title. */
export function drawSoundLine(c: CanvasRenderingContext2D, on: boolean, w: number, h: number, dpr = 1): void {
  const u = Math.min(w, h * 1.6) / 100;
  const label = `Sound ${on ? 'on' : 'off'} · ${SOUND_KEY_HINT}`;
  c.font = `normal ${readableSize(c, label, u * 1.8, 'normal', w, dpr)}px ${FONT}`;
  c.fillStyle = COLORS.textSoft;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText(label, w * 0.02, h * 0.04);
}

export const SELECT_HELP = '↑ ↓ level   → ← or tap: play now';
export const SELECT_HELP_TOUCH = 'Drag ↑ ↓: level   Tap: play now';
export const COACH_SELECT = 'The player is choosing the level';
const CORE_COLOR = COLORS.core;

/** The number shown by the level-choice countdown, from SELECT_SECONDS down to 1. */
export function selectCount(state: Pick<GameState, 'phaseTime'>): number {
  return Math.min(SELECT_SECONDS, Math.max(1, Math.ceil(SELECT_SECONDS - state.phaseTime)));
}

/** The four level names in a column, the chosen one big and highlighted, with the countdown to the right. */
export function drawSelect(
  c: CanvasRenderingContext2D,
  state: GameState,
  w: number,
  h: number,
  coach = false,
  dpr = 1,
  touch = false,
): void {
  const u = Math.min(w, h * 1.6) / 100;
  const chosen = u * (coach ? 3.6 : 5.4);
  const other = u * (coach ? 2.2 : 3.2);
  const top = coach ? 0.3 : 0.2;
  const gap = coach ? 0.12 : 0.15;
  LEVEL_IDS.forEach((id, i) => {
    const y = h * (top + i * gap);
    const label = LEVELS[id].label;
    if (id !== state.level) {
      readable(c, label, w / 2, y, other, SECONDARY_COLOR, 'bold', w, dpr);
      return;
    }
    const color = id === 'death' ? DRONE_COLOR : CORE_COLOR;
    const big = readableSize(c, label, chosen, 'bold', w, dpr);
    text(c, label, w / 2, y, big, color, 'bold');
    c.font = `bold ${big}px ${FONT}`;
    const half = c.measureText(label).width / 2 + big * 0.9;
    text(c, '>', w / 2 - half, y, big, color, 'bold');
    text(c, '<', w / 2 + half, y, big, color, 'bold');
  });
  text(c, String(selectCount(state)), w * 0.8, h * (top + gap * 1.5), u * (coach ? 12 : 22), COLORS.white, 'bold');
  if (coach) readable(c, COACH_SELECT, w / 2, h * 0.14, u * 3, CORE_COLOR, 'bold', w, dpr);
  else readable(c, touch ? SELECT_HELP_TOUCH : SELECT_HELP, w / 2, h * 0.9, u * 2.4, SECONDARY_COLOR, 'normal', w, dpr);
}

export function drawEnd(
  c: CanvasRenderingContext2D,
  state: GameState,
  w: number,
  h: number,
  showPrompt = true,
  solo = false,
  dpr = 1,
): void {
  const u = Math.min(w, h * 1.6) / 100;
  const taken = coresTaken(state);
  text(c, `Score ${state.score}`, w / 2, h * 0.25, u * 8, COLORS.player, 'bold');
  if (solo) readable(c, 'Solo game', w / 2, h * 0.33, u * 2.6, COLORS.core, 'bold', w, dpr);
  const lines = [
    `Batteries ${taken}/${state.cores.length}`,
    `Seconds left ${Math.floor(state.timeLeft)}`,
    `Hits taken ${state.hits}`,
  ];
  lines.forEach((line, i) => readable(c, line, w / 2, h * (0.4 + i * 0.1), u * 3.4, COLORS.text, 'normal', w, dpr));
  if (showPrompt && state.phaseTime >= END_LOCK_SECONDS) {
    readable(c, END_PROMPT, w / 2, h * 0.78, u * 2.6, COLORS.textSoft, 'normal', w, dpr);
  }
}

export function drawWorld(c: CanvasRenderingContext2D, state: GameState, view: View): void {
  const { scale, ox, oy } = view;
  c.fillStyle = COLORS.floor;
  c.fillRect(ox, oy, state.map.width * scale, state.map.height * scale);
  c.fillStyle = COLORS.wall;
  for (const wall of state.map.walls) {
    c.fillRect(ox + wall.x * scale, oy + wall.y * scale, wall.w * scale, wall.h * scale);
  }
  state.map.cores.forEach((core, i) => {
    if (state.cores[i]) return;
    const cx = ox + core.x * scale;
    const cy = oy + core.y * scale;
    drawBattery(c, cx, cy, CORE_RADIUS * scale);
  });
  state.drones.forEach((drone, i) => {
    const dx = ox + drone.x * scale;
    const dy = oy + drone.y * scale;
    drawBug(c, dx, dy, DRONE_RADIUS * scale, bugAngle(state, i));
  });
}

/** Direction from drone `i` to the path point it is heading to; 0 if missing or on the drone. */
export function bugAngle(state: GameState, i: number): number {
  const drone = state.drones[i];
  const point = drone ? state.map.dronePaths[i]?.[drone.target] : undefined;
  if (!drone || !point) return 0;
  const ddx = point.x - drone.x;
  const ddy = point.y - drone.y;
  if (ddx === 0 && ddy === 0) return 0;
  return Math.atan2(ddy, ddx);
}

/** Covers everything with darkness except a soft-edged circle around the player. */
function drawDarkness(
  c: CanvasRenderingContext2D,
  state: GameState,
  view: View,
  w: number,
  h: number,
): void {
  const cx = view.ox + state.x * view.scale;
  const cy = view.oy + state.y * view.scale;
  const radius = LEVELS[state.level].lightRadius * view.scale;
  const gradient = c.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius);
  gradient.addColorStop(0, 'rgba(11, 13, 18, 0)');
  gradient.addColorStop(1, 'rgba(11, 13, 18, 1)');
  c.fillStyle = gradient;
  c.fillRect(0, 0, w, h);
}

export function drawPlayer(c: CanvasRenderingContext2D, state: GameState, view: View): void {
  drawRobot(
    c,
    view.ox + state.x * view.scale,
    view.oy + state.y * view.scale,
    PLAYER_SIZE * view.scale,
    state.invulnerableLeft > 0,
  );
}

/** Colour of the level name: the colour of the drones at death mode, else the secondary text colour. */
export function levelColor(state: Pick<GameState, 'level'>): string {
  return state.level === 'death' ? DRONE_COLOR : SECONDARY_COLOR;
}

/** Writes the name of the level, small, centered at (x, y). */
export function drawLevelName(c: CanvasRenderingContext2D, state: GameState, x: number, y: number, size: number): void {
  text(c, LEVELS[state.level].label, x, y, size, levelColor(state), 'bold');
}

export interface HudSegment {
  readonly value: string;
  readonly color: string;
}

/** Draws `parts` in a row from `x` (left) or ending at `x` (right), shrunk to fit `maxWidth`. */
function hudRow(
  c: CanvasRenderingContext2D,
  parts: readonly HudSegment[],
  x: number,
  y: number,
  size: number,
  maxWidth: number,
  align: 'left' | 'right',
): void {
  const gap = size * 0.6;
  const measure = (px: number): number => {
    c.font = `bold ${px}px ${FONT}`;
    return parts.reduce((sum, p, i) => sum + c.measureText(p.value).width + (i > 0 ? px * 0.6 : 0), 0);
  };
  const natural = measure(size);
  const fitted = natural > maxWidth ? (size * maxWidth) / natural : size;
  c.font = `bold ${fitted}px ${FONT}`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  let cursor = align === 'left' ? x : x - measure(fitted);
  parts.forEach((p, i) => {
    if (i > 0) cursor += gap * (fitted / size);
    c.fillStyle = p.color;
    c.fillText(p.value, cursor, y);
    cursor += c.measureText(p.value).width;
  });
}

/** The HUD, on one row inside the band: cores on the left, time in the middle, level name on the right. */
export function drawHudBand(
  c: CanvasRenderingContext2D,
  state: GameState,
  w: number,
  h: number,
  left: readonly HudSegment[],
): void {
  const l = hudLayout(w, h);
  text(c, String(Math.ceil(state.timeLeft)), w / 2, l.y, l.time, COLORS.white, 'bold');
  hudRow(c, left, l.margin, l.y, l.side, l.sideWidth, 'left');
  hudRow(c, [{ value: LEVELS[state.level].label, color: levelColor(state) }], w - l.margin, l.y, l.side, l.sideWidth, 'right');
}

function drawHud(c: CanvasRenderingContext2D, state: GameState, w: number, h: number): void {
  drawHudBand(c, state, w, h, [{ value: `${coresTaken(state)}/${state.cores.length}`, color: COLORS.core }]);
}

/** Draws the whole frame for the current state. Pure with respect to the game state. */
export function render(
  c: CanvasRenderingContext2D,
  state: GameState,
  w: number,
  h: number,
  options: RenderOptions = {},
): void {
  const solo = options.solo === true;
  const dpr = options.dpr ?? 1;
  c.fillStyle = DARK;
  c.fillRect(0, 0, w, h);
  if (state.phase === 'title') {
    drawTitle(c, w, h, solo, dpr);
    return;
  }
  if (state.phase === 'select') {
    drawSelect(c, state, w, h, false, dpr, options.touch === true);
    return;
  }
  if (state.phase === 'end' || state.phase === 'naming') {
    drawEnd(c, state, w, h, state.phase === 'end', solo, dpr);
    return;
  }
  const top = options.hud === false ? 0 : hudBand(h);
  const view = followView(state.map, state.x, state.y, w, h, top, (MIN_PLAYER_CSS_PX * dpr) / PLAYER_SIZE);
  drawWorld(c, state, view);
  drawDarkness(c, state, view, w, h);
  drawPlayer(c, state, view);
  if (options.hud !== false) drawHud(c, state, w, h);
}
