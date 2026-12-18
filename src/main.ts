// SPDX-License-Identifier: Apache-2.0
import { createState, step, type GameState } from './game';
import { createKeyboardInput } from './input/keyboard';
import { drawNotice, render, renderCoach, renderSplit } from './render';
import { parseRole } from './role';
import {
  createBroadcastTransport,
  createCoachLink,
  createCoachTracker,
  createPlayerLink,
  createWindowId,
  PROTOCOL_VERSION,
  type CoachLink,
  type PlayerLink,
  type Transport,
} from './sync';
import { createCoachButton } from './ui/coachButton';

const STEP_SECONDS = 1 / 60;
const MAX_STEPS_PER_FRAME = 5;
const COACH_KEY_WARNING_MS = 3000;
const CLICK_TO_PLAY = 'Click here to play';
const KEYBOARD_ON_COACH = 'The keyboard is on the coach window: click the player window';

const role = parseRole(window.location.search);

const canvasElement = document.getElementById('game');
if (!(canvasElement instanceof HTMLCanvasElement)) throw new Error('Canvas #game not found');
const canvas: HTMLCanvasElement = canvasElement;
const context = canvas.getContext('2d');
if (context === null) throw new Error('2D context unavailable');
const ctx: CanvasRenderingContext2D = context;

function openTransport(): Transport | null {
  try {
    return createBroadcastTransport();
  } catch {
    // No BroadcastChannel: the player still plays, the coach just keeps waiting.
    return null;
  }
}

const windowId = createWindowId();
const keyboard = role === 'coach' ? null : createKeyboardInput();
const playerTransport = role === 'player' ? openTransport() : null;
const playerLink: PlayerLink | null =
  playerTransport === null ? null : createPlayerLink(playerTransport, windowId);
const coachTransport = role === 'coach' ? openTransport() : null;
const coachLink: CoachLink | null =
  coachTransport === null ? null : createCoachLink(coachTransport, windowId, () => performance.now());
const coachButton = role === 'player' ? createCoachButton() : null;
// Split mode feeds the coach logic from the local state, with no channel involved.
const localTracker = role === 'split' ? createCoachTracker() : null;

let state: GameState = createState();
let localSeq = 0;
let focused = document.hasFocus();
let coachKeyWarningUntil = 0;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
  canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
}
const onFocus = (): void => {
  focused = true;
};
const onBlur = (): void => {
  focused = false;
};
const onCoachKey = (e: KeyboardEvent): void => {
  if (e.key.startsWith('Arrow')) coachKeyWarningUntil = performance.now() + COACH_KEY_WARNING_MS;
};
window.addEventListener('resize', resize);
window.addEventListener('focus', onFocus);
window.addEventListener('blur', onBlur);
if (role === 'coach') window.addEventListener('keydown', onCoachKey);
resize();

let last = performance.now();
let accumulator = 0;
let frameId = 0;

function advance(): void {
  if (keyboard === null) return;
  const maxAccumulated = STEP_SECONDS * MAX_STEPS_PER_FRAME;
  if (accumulator > maxAccumulated) accumulator = maxAccumulated;
  while (accumulator >= STEP_SECONDS) {
    state = step(state, keyboard.read(), STEP_SECONDS);
    playerLink?.publish(state);
    accumulator -= STEP_SECONDS;
  }
}

function frame(now: number): void {
  accumulator += Math.max(0, (now - last) / 1000);
  last = now;
  advance();
  const w = canvas.width;
  const h = canvas.height;
  if (role === 'coach') {
    const view = coachLink?.view(now) ?? { state: null, trail: [] };
    renderCoach(ctx, view.state, view.trail, w, h);
    if (now < coachKeyWarningUntil && focused) drawNotice(ctx, KEYBOARD_ON_COACH, w, h);
  } else if (role === 'split' && localTracker !== null) {
    localTracker.handle(
      { type: 'snapshot', version: PROTOCOL_VERSION, sender: windowId, seq: localSeq++, state },
      now,
    );
    const view = localTracker.view(now);
    renderSplit(ctx, state, view.trail, w, h, (c, bw, bh) => {
      if (!focused) drawNotice(c, CLICK_TO_PLAY, bw, bh);
    });
  } else {
    render(ctx, state, w, h);
    if (!focused) drawNotice(ctx, CLICK_TO_PLAY, w, h);
    coachButton?.setVisible(state.phase === 'title');
  }
  frameId = requestAnimationFrame(frame);
}
frameId = requestAnimationFrame(frame);

function dispose(): void {
  cancelAnimationFrame(frameId);
  keyboard?.dispose();
  playerLink?.dispose();
  coachLink?.dispose();
  coachButton?.dispose();
  window.removeEventListener('resize', resize);
  window.removeEventListener('focus', onFocus);
  window.removeEventListener('blur', onBlur);
  window.removeEventListener('keydown', onCoachKey);
}

if (import.meta.hot) {
  import.meta.hot.dispose(dispose);
}
