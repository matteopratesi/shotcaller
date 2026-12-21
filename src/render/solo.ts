// SPDX-License-Identifier: Apache-2.0
import { COLORS } from './palette';
import { LEVELS, LEVEL_IDS, coresTaken, type GameState } from '../game';
import type { CallWord } from '../bot';
import { DEMO_LABEL, DEMO_PROMPT, drawArrow, drawPause, wordLabel } from './caller';
import { DARK, drawLevelName, render, text } from './draw';
import { inBand, inRows } from './split';

/** Share of the window width taken by the solo panel. */
export const PANEL_SHARE = 0.22;
/** The panel never takes more than this share of the width: the map stays visible in a narrow window. */
export const PANEL_MAX_SHARE = 0.5;
/** The panel is never narrower than this, in CSS pixels (unless that is over half the width). */
export const PANEL_MIN_CSS_PX = 220;
const TEXT_MAX_SHARE = 0.9;
const LONGEST_WORD = 'RIGHT';
const LONGEST_LEVEL = LEVEL_IDS.map((id) => LEVELS[id].label).reduce((a, b) => (b.length > a.length ? b : a));
const SOLO_LABEL = 'SOLO';

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Font sizes, in canvas pixels. */
export interface PanelText {
  readonly label: number;
  readonly timer: number;
  readonly cores: number;
  readonly level: number;
  readonly word: number;
  readonly icon: number;
  readonly demoLabel: number;
  readonly demoPrompt: number;
}

export interface SoloLayout {
  /** True when the canvas is taller than wide: the panel is a band below the map. */
  readonly portrait: boolean;
  readonly map: Box;
  readonly panel: Box;
  readonly text: PanelText;
}

/** Share of the canvas height taken by the panel in portrait. */
export const PORTRAIT_PANEL_SHARE = 0.3;

/** Width of `value` set at `size` pixels. */
export type Measure = (value: string, size: number) => number;

/**
 * Splits the canvas (in canvas pixels, `dpr` per CSS pixel) into the map on the left and the
 * fixed panel on the right, and sizes the panel's text so every line fits its width.
 */
export function soloLayout(w: number, h: number, dpr: number, measure: Measure): SoloLayout {
  if (h > w) return portraitLayout(w, h, measure);
  const panelWidth = Math.min(w * PANEL_MAX_SHARE, Math.max(w * PANEL_SHARE, PANEL_MIN_CSS_PX * dpr));
  const mapWidth = w - panelWidth;
  const room = panelWidth * TEXT_MAX_SHARE;
  const fit = (value: string, size: number): number => {
    const natural = measure(value, size);
    return natural > room ? (size * room) / natural : size;
  };
  // Everything scales down together when the window is too short for the stack.
  const k = Math.min(1, h / (panelWidth * 2.2));
  const unit = panelWidth * k;
  const word = fit(LONGEST_WORD, unit * 0.16);
  return {
    portrait: false,
    map: { x: 0, y: 0, width: mapWidth, height: h },
    panel: { x: mapWidth, y: 0, width: panelWidth, height: h },
    text: {
      label: fit(SOLO_LABEL, unit * 0.07),
      timer: fit('88', unit * 0.3),
      cores: fit('10/10', unit * 0.13),
      level: fit(LONGEST_LEVEL, unit * 0.07),
      word,
      icon: Math.min(unit * 0.3, room),
      demoLabel: fit(DEMO_LABEL, unit * 0.12),
      demoPrompt: fit(DEMO_PROMPT, unit * 0.075),
    },
  };
}

function portraitLayout(w: number, h: number, measure: Measure): SoloLayout {
  const panelHeight = h * PORTRAIT_PANEL_SHARE;
  const room = w * TEXT_MAX_SHARE;
  const cell = (w / 4) * TEXT_MAX_SHARE;
  const fit = (value: string, size: number, max: number): number => {
    const natural = measure(value, size);
    return natural > max ? (size * max) / natural : size;
  };
  const ph = panelHeight;
  return {
    portrait: true,
    map: { x: 0, y: 0, width: w, height: h - panelHeight },
    panel: { x: 0, y: h - panelHeight, width: w, height: panelHeight },
    text: {
      label: fit(SOLO_LABEL, ph * 0.09, cell),
      timer: fit('88', ph * 0.14, cell),
      cores: fit('10/10', ph * 0.1, cell),
      level: fit(LONGEST_LEVEL, ph * 0.09, cell),
      word: fit(LONGEST_WORD, ph * 0.22, room),
      icon: Math.min(ph * 0.3, room),
      demoLabel: fit(DEMO_LABEL, ph * 0.1, room),
      demoPrompt: fit(DEMO_PROMPT, ph * 0.07, room),
    },
  };
}

function wordColor(word: CallWord): string {
  return word === 'wait' ? COLORS.drone : word === 'go' ? COLORS.core : COLORS.player;
}

export interface WordBlock {
  /** Top and bottom of the arrow and word block, in panel pixels. */
  readonly top: number;
  readonly bottom: number;
  /** Shrink factor applied to arrow and word together (1 = full size). */
  readonly scale: number;
  /** Top of the "DEMO" line (the panel bottom when the demo is off). */
  readonly demoTop: number;
  /** Bottom of the top row (SOLO, time, cores, level). */
  readonly rowBottom: number;
}

const WORD_MARGIN = 0.02;

/** Vertical placement of the caller arrow and word in the portrait panel. */
export function portraitWordBlock(layout: SoloLayout, demo: boolean, hasIcon = true): WordBlock {
  const { panel, text: t } = layout;
  const h = panel.height;
  const rowBottom = h * 0.12 + Math.max(t.label, t.timer, t.cores, t.level) / 2;
  const natural = (hasIcon ? t.icon * 1.2 : 0) + t.word;
  if (!demo) {
    const top = h * 0.5 - natural / 2;
    return { top, bottom: top + natural, scale: 1, demoTop: h, rowBottom };
  }
  const demoTop = h - h * 0.15 - t.demoPrompt - t.demoLabel / 2;
  const margin = h * WORD_MARGIN;
  const space = Math.max(0, demoTop - rowBottom - 2 * margin);
  const scale = natural > space ? space / natural : 1;
  const block = natural * scale;
  const top = rowBottom + margin + (space - block) / 2;
  return { top, bottom: top + block, scale, demoTop, rowBottom };
}

function drawPortraitPanel(
  c: CanvasRenderingContext2D,
  state: GameState,
  word: CallWord | null,
  demo: boolean,
  layout: SoloLayout,
): void {
  const { panel, text: t } = layout;
  const w = panel.width;
  const h = panel.height;
  c.save();
  c.translate(panel.x, panel.y);
  c.fillStyle = DARK;
  c.fillRect(0, 0, w, h);
  c.fillStyle = COLORS.wall;
  c.fillRect(0, 0, w, Math.max(1, Math.round(w / 220)));

  const rowY = h * 0.12;
  text(c, SOLO_LABEL, w * 0.125, rowY, t.label, COLORS.textSoft, 'bold');
  text(c, String(Math.ceil(state.timeLeft)), w * 0.375, rowY, t.timer, COLORS.white, 'bold');
  text(c, `${coresTaken(state)}/${state.cores.length}`, w * 0.625, rowY, t.cores, COLORS.core, 'bold');
  drawLevelName(c, state, w * 0.875, rowY, t.level);

  if (word !== null) {
    const color = wordColor(word);
    const hasIcon = word !== 'go';
    const wb = portraitWordBlock(layout, demo, hasIcon);
    const icon = t.icon * wb.scale;
    const size = t.word * wb.scale;
    let y = wb.top;
    if (hasIcon) {
      y += icon * 0.6;
      if (word === 'wait') drawPause(c, w / 2, y, icon, color);
      else drawArrow(c, word, w / 2, y, icon, color);
      y += icon * 0.6;
    }
    text(c, wordLabel(word), w / 2, y + size * 0.5, size, color, 'bold');
  }

  if (demo) {
    text(c, DEMO_LABEL, w / 2, h - h * 0.15 - t.demoPrompt, t.demoLabel, COLORS.drone, 'bold');
    text(c, DEMO_PROMPT, w / 2, h - h * 0.07, t.demoPrompt, COLORS.white, 'bold');
  }
  c.restore();
}

function drawPanel(
  c: CanvasRenderingContext2D,
  state: GameState,
  word: CallWord | null,
  demo: boolean,
  layout: SoloLayout,
): void {
  const { panel, text: t } = layout;
  if (layout.portrait) {
    drawPortraitPanel(c, state, word, demo, layout);
    return;
  }
  const cx = panel.x + panel.width / 2;
  const h = panel.height;
  c.fillStyle = DARK;
  c.fillRect(panel.x, 0, panel.width, h);
  c.fillStyle = COLORS.wall;
  c.fillRect(panel.x, 0, Math.max(1, Math.round(panel.width / 220)), h);

  text(c, SOLO_LABEL, cx, h * 0.05, t.label, COLORS.textSoft, 'bold');
  text(c, String(Math.ceil(state.timeLeft)), cx, h * 0.05 + t.label * 0.5 + t.timer * 0.7, t.timer, COLORS.white, 'bold');
  text(c, `${coresTaken(state)}/${state.cores.length}`, cx, h * 0.05 + t.label + t.timer * 1.5, t.cores, COLORS.core, 'bold');
  drawLevelName(c, state, cx, h * 0.05 + t.label + t.timer * 1.5 + t.cores * 0.9, t.level);

  if (word !== null) {
    const color = wordColor(word);
    const hasIcon = word !== 'go';
    const block = (hasIcon ? t.icon * 1.2 : 0) + t.word;
    let y = h / 2 - block / 2;
    if (hasIcon) {
      y += t.icon * 0.6;
      if (word === 'wait') drawPause(c, cx, y, t.icon, color);
      else drawArrow(c, word, cx, y, t.icon, color);
      y += t.icon * 0.6;
    }
    text(c, wordLabel(word), cx, y + t.word * 0.5, t.word, color, 'bold');
  }

  if (demo) {
    text(c, DEMO_LABEL, cx, h - h * 0.09 - t.demoPrompt, t.demoLabel, COLORS.drone, 'bold');
    text(c, DEMO_PROMPT, cx, h - h * 0.05, t.demoPrompt, COLORS.white, 'bold');
  }
}

/**
 * Solo frame. The title and the end screen use the whole canvas; during the round the map
 * keeps the left part with nothing on top of it and the fixed panel takes the right part.
 */
export function renderSolo(
  c: CanvasRenderingContext2D,
  state: GameState,
  w: number,
  h: number,
  dpr: number,
  word: CallWord | null,
  demo: boolean,
  touch = false,
): void {
  if (state.phase !== 'playing') {
    render(c, state, w, h, { solo: true, dpr, touch });
    return;
  }
  const layout = soloLayout(w, h, dpr, (value, size) => {
    c.font = `bold ${size}px system-ui, sans-serif`;
    return c.measureText(value).width;
  });
  c.fillStyle = DARK;
  c.fillRect(0, 0, w, h);
  const drawMap = (bw: number, bh: number): void => render(c, state, bw, bh, { solo: true, hud: false, dpr, touch });
  if (layout.portrait) inRows(c, layout.map.y, layout.map.width, layout.map.height, drawMap);
  else inBand(c, layout.map.x, layout.map.width, layout.map.height, drawMap);
  drawPanel(c, state, word, demo, layout);
}
