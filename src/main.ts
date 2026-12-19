// SPDX-License-Identifier: Apache-2.0
import { EMPTY_HOLD, botStep, createBotMemory, type BotMemory, type WordHold } from './bot';
import { advanceDemo, createDemo, type Demo } from './demo';
import { createState, step, type GameState } from './game';
import { createKeyboardInput } from './input/keyboard';
import { drawDemoOverlay, drawNotice, render, renderCoach, renderSolo, renderSplit } from './render';
import { parseRole, parseSoak } from './role';
import { SOAK_SPEED, createFrameMeter } from './soak';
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
import { createSoakPanel } from './ui/soakPanel';

const STEP_SECONDS = 1 / 60;
const MAX_STEPS_PER_FRAME = 5;
const COACH_KEY_WARNING_MS = 3000;
const CLICK_TO_PLAY = 'Click here to play';
const KEYBOARD_ON_COACH = 'The keyboard is on the coach window: click the player window';

const role = parseRole(window.location.search);
const soak = parseSoak(window.location.search, role);
const speed = soak ? SOAK_SPEED : 1;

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
// The accelerated soak run stays off the channel: a coach window must keep following the real game.
const playerTransport = role === 'player' && !soak ? openTransport() : null;
const playerLink: PlayerLink | null =
  playerTransport === null ? null : createPlayerLink(playerTransport, windowId);
const coachTransport = role === 'coach' ? openTransport() : null;
const coachLink: CoachLink | null =
  coachTransport === null ? null : createCoachLink(coachTransport, windowId, () => performance.now());
const coachButton = role === 'player' ? createCoachButton() : null;
// Split mode feeds the coach logic from the local state, with no channel involved.
const localTracker = role === 'split' ? createCoachTracker() : null;

const soakPanel = soak ? createSoakPanel() : null;
const frameMeter = createFrameMeter(60);

let state: GameState = createState();
let demo: Demo = createDemo();
let soloMemory: BotMemory = createBotMemory();
let wordHold: WordHold = EMPTY_HOLD;
let gamesPlayed = 0;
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
  const maxAccumulated = STEP_SECONDS * MAX_STEPS_PER_FRAME * speed;
  if (accumulator > maxAccumulated) accumulator = maxAccumulated;
  while (accumulator >= STEP_SECONDS) {
    const frame = advanceDemo(demo, state, keyboard.read(), STEP_SECONDS);
    demo = frame.demo;
    const before = frame.state.phase;
    state = step(frame.state, frame.input, STEP_SECONDS);
    if (before === 'playing' && state.phase === 'end') gamesPlayed += 1;
    if (role === 'solo') {
      if (demo.active) {
        wordHold = state.phase === 'playing' ? demo.memory.hold : EMPTY_HOLD;
      } else {
        // The caller needs to know what the player reads and since when: it keeps the word on screen.
        const bot = botStep(soloMemory, state, STEP_SECONDS);
        soloMemory = bot.memory;
        wordHold = state.phase === 'playing' ? bot.memory.hold : EMPTY_HOLD;
      }
    }
    playerLink?.publish(state);
    accumulator -= STEP_SECONDS;
  }
}

function frame(now: number): void {
  const workStart = performance.now();
  accumulator += (Math.max(0, now - last) / 1000) * speed;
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
      if (demo.active && state.phase === 'playing') drawDemoOverlay(c, bw, bh);
      if (!focused) drawNotice(c, CLICK_TO_PLAY, bw, bh);
    });
  } else {
    if (role === 'solo') {
      renderSolo(ctx, state, w, h, window.devicePixelRatio || 1, wordHold.word, demo.active);
    } else {
      render(ctx, state, w, h);
      if (demo.active && state.phase === 'playing') drawDemoOverlay(ctx, w, h);
    }
    if (!focused) drawNotice(ctx, CLICK_TO_PLAY, w, h);
    coachButton?.setVisible(state.phase === 'title');
  }
  frameMeter.add(performance.now() - workStart);
  soakPanel?.update({ games: gamesPlayed, frameMillis: frameMeter.average() });
  frameId = requestAnimationFrame(frame);
}
frameId = requestAnimationFrame(frame);

function dispose(): void {
  cancelAnimationFrame(frameId);
  keyboard?.dispose();
  playerLink?.dispose();
  coachLink?.dispose();
  coachButton?.dispose();
  soakPanel?.dispose();
  window.removeEventListener('resize', resize);
  window.removeEventListener('focus', onFocus);
  window.removeEventListener('blur', onBlur);
  window.removeEventListener('keydown', onCoachKey);
}

if (import.meta.hot) {
  import.meta.hot.dispose(dispose);
}
