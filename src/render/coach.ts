// SPDX-License-Identifier: Apache-2.0
import {
  LEVELS,
  coresTaken,
  type GameState,
  type Vec,
} from '../game';
import { DARK, drawEnd, drawLevelName, drawPlayer, drawWorld, fitView, text, type View } from './draw';
import { drawNotice } from './notice';

export const COACH_TITLE = 'Coach screen. You see everything. Guide the player with your voice.';
export const COACH_NAMING = 'Type your names on the player keyboard';
export const COACH_WAITING = 'Waiting for the player window…';

/** Faint patrol routes, so the coach can warn about where drones will go. */
function drawDronePaths(c: CanvasRenderingContext2D, state: GameState, view: View): void {
  c.save();
  c.strokeStyle = 'rgba(255, 77, 94, 0.3)';
  c.lineWidth = Math.max(1, 2 * view.scale);
  c.setLineDash([8 * view.scale, 8 * view.scale]);
  for (const path of state.map.dronePaths) {
    const first = path[0];
    if (first === undefined) continue;
    c.beginPath();
    c.moveTo(view.ox + first.x * view.scale, view.oy + first.y * view.scale);
    for (const p of path.slice(1)) c.lineTo(view.ox + p.x * view.scale, view.oy + p.y * view.scale);
    // A single-point-pair path is a back-and-forth segment; longer ones are closed loops.
    if (path.length > 2) c.closePath();
    c.stroke();
  }
  c.restore();
}

function drawTrail(c: CanvasRenderingContext2D, trail: readonly Vec[], view: View): void {
  if (trail.length < 2) return;
  c.save();
  c.strokeStyle = 'rgba(255, 211, 77, 0.45)';
  c.lineWidth = Math.max(2, 6 * view.scale);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.beginPath();
  trail.forEach((p, i) => {
    const px = view.ox + p.x * view.scale;
    const py = view.oy + p.y * view.scale;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  });
  c.stroke();
  c.restore();
}

/** Outline of what the player can see. */
function drawLightOutline(c: CanvasRenderingContext2D, state: GameState, view: View): void {
  c.save();
  c.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  c.lineWidth = Math.max(1, 2 * view.scale);
  c.setLineDash([6 * view.scale, 6 * view.scale]);
  c.beginPath();
  c.arc(view.ox + state.x * view.scale, view.oy + state.y * view.scale, LEVELS[state.level].lightRadius * view.scale, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

function drawCoachHud(c: CanvasRenderingContext2D, state: GameState, w: number, h: number): void {
  const u = Math.min(w, h * 1.6) / 100;
  text(c, String(Math.ceil(state.timeLeft)), w / 2, u * 4, u * 6, '#ffffff', 'bold');
  drawLevelName(c, state, w / 2, u * 9.5, u * 2);
  text(c, `Cores ${coresTaken(state)}/${state.cores.length}`, w * 0.2, u * 4, u * 3, '#4dffd0', 'bold');
  text(c, `Score ${state.score}`, w * 0.8, u * 4, u * 3, '#ffd34d', 'bold');
}

/**
 * Draws the coach screen: the whole map, no darkness. `state` is null while waiting
 * for the player window.
 */
export function renderCoach(
  c: CanvasRenderingContext2D,
  state: GameState | null,
  trail: readonly Vec[],
  w: number,
  h: number,
): void {
  c.fillStyle = DARK;
  c.fillRect(0, 0, w, h);
  if (state === null) {
    drawNotice(c, COACH_WAITING, w, h, false);
    return;
  }
  const u = Math.min(w, h * 1.6) / 100;
  if (state.phase === 'title') {
    text(c, 'SHOTCALLER', w / 2, h * 0.4, u * 10, '#ffd34d', 'bold');
    text(c, COACH_TITLE, w / 2, h * 0.55, u * 2.4, '#d7dbe6');
    return;
  }
  if (state.phase === 'end') {
    drawEnd(c, state, w, h, false);
    return;
  }
  if (state.phase === 'naming') {
    drawEnd(c, state, w, h, false);
    text(c, COACH_NAMING, w / 2, h * 0.82, u * 3, '#4dffd0', 'bold');
    return;
  }
  const view = fitView(state.map, w, h);
  drawWorld(c, state, view);
  drawDronePaths(c, state, view);
  drawTrail(c, trail, view);
  drawLightOutline(c, state, view);
  drawPlayer(c, state, view);
  drawCoachHud(c, state, w, h);
}
