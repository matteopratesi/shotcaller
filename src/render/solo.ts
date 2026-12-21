// SPDX-License-Identifier: Apache-2.0
import { COLORS } from './palette';
import { LEVELS, LEVEL_IDS, coresTaken, type GameState } from '../game';
import type { CallWord } from '../bot';
import { DEMO_LABEL, DEMO_PROMPT, drawArrow, drawPause, wordLabel } from './caller';
import { DARK, drawLevelName, render, text } from './draw';
import { inBand } from './split';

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
  readonly map: Box;
  readonly panel: Box;
  readonly text: PanelText;
}

/** Width of `value` set at `size` pixels. */
export type Measure = (value: string, size: number) => number;

/**
 * Splits the canvas (in canvas pixels, `dpr` per CSS pixel) into the map on the left and the
 * fixed panel on the right, and sizes the panel's text so every line fits its width.
 */
export function soloLayout(w: number, h: number, dpr: number, measure: Measure): SoloLayout {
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

function wordColor(word: CallWord): string {
  return word === 'wait' ? COLORS.drone : word === 'go' ? COLORS.core : COLORS.player;
}

function drawPanel(
  c: CanvasRenderingContext2D,
  state: GameState,
  word: CallWord | null,
  demo: boolean,
  layout: SoloLayout,
): void {
  const { panel, text: t } = layout;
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
): void {
  if (state.phase !== 'playing') {
    render(c, state, w, h, { solo: true });
    return;
  }
  const layout = soloLayout(w, h, dpr, (value, size) => {
    c.font = `bold ${size}px system-ui, sans-serif`;
    return c.measureText(value).width;
  });
  c.fillStyle = DARK;
  c.fillRect(0, 0, w, h);
  inBand(c, layout.map.x, layout.map.width, layout.map.height, (bw, bh) =>
    render(c, state, bw, bh, { solo: true, hud: false, dpr }),
  );
  drawPanel(c, state, word, demo, layout);
}
