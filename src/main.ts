// SPDX-License-Identifier: Apache-2.0
import { createSound, loadSoundOn, saveSoundOn, soundEvents, type Sound } from './audio';
import { EMPTY_HOLD, botStep, createBotMemory, gridFor, type BotMemory, type WordHold } from './bot';
import { advanceDemo, createDemo, type Demo } from './demo';
import { NO_INPUT, ROUND_MAP, coresTaken, createState, enterNaming, nextSeed, startRoundOn, step, type GameState } from './game';
import { combineInputs } from './input/combine';
import { createGamepadInput } from './input/gamepad';
import { createKeyboardInput } from './input/keyboard';
import { createTouchInput } from './input/touch';
import { drawDemoOverlay, drawNaming, drawNotice, drawSoundLine, drawStick, render, renderCoach, renderSolo, renderSplit } from './render';
import { createBoard, type BoardController } from './board';
import { parseBoardEdit, parseBoardLevel, parseRole, parseSeed, parseSoak } from './role';
import {
  addScore,
  browserStorage,
  createNaming,
  createScoreId,
  entersTopToday,
  loadScores,
  localDay,
  namingFinished,
  namingKey,
  namingText,
  placeToday,
  tickNaming,
  type Mode,
  type NamingState,
} from './scores';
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

const STEADY_CURSOR =
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const STEP_SECONDS = 1 / 60;
const MAX_STEPS_PER_FRAME = 5;
const COACH_KEY_WARNING_MS = 3000;
const TOUCH_SCREEN = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
const CLICK_TO_PLAY = TOUCH_SCREEN ? 'Tap here to play' : 'Click here to play';
const KEYBOARD_ON_COACH = 'The keyboard is on the coach window: click the player window';
const TAP_PULSE_STEPS = 6;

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

function createNameField(): HTMLInputElement {
  const field = document.createElement('input');
  field.type = 'text';
  field.setAttribute('autocapitalize', 'characters');
  field.setAttribute('autocomplete', 'off');
  field.setAttribute('autocorrect', 'off');
  field.setAttribute('spellcheck', 'false');
  field.setAttribute('enterkeyhint', 'done');
  field.setAttribute('aria-label', 'Name');
  field.maxLength = 10;
  Object.assign(field.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '1px',
    height: '1px',
    opacity: '0',
    fontSize: '16px',
    border: '0',
    padding: '0',
  });
  document.body.appendChild(field);
  return field;
}

/** A tap on the names screen opens the phone keyboard; focus() must run inside the pointer event. */
function onCanvasTap(): void {
  if (nameField === null || state.phase !== 'naming') return;
  if (namingEntry === null || namingEntry.stage === 'saved') return;
  nameField.value = namingEntry.text;
  nameField.focus();
}

const windowId = createWindowId();
const keyboard = role === 'coach' || role === 'board' ? null : createKeyboardInput();
const playsLocally = role === 'player' || role === 'split' || role === 'solo';
const gamepad = playsLocally && !soak ? createGamepadInput() : null;
const nameField: HTMLInputElement | null = TOUCH_SCREEN && playsLocally && !soak ? createNameField() : null;
const touch = playsLocally && !soak ? createTouchInput(canvas, undefined, onCanvasTap) : null;
const storage = browserStorage();
const sound: Sound | null = playsLocally && !soak ? createSound() : null;
sound?.setOn(loadSoundOn(storage));
const gameMode: Mode = role === 'solo' ? 'solo' : 'duo';
const board: BoardController | null =
  role === 'board' ? createBoard(canvas, storage, () => Date.now(), window, parseBoardLevel(window.location.search), parseBoardEdit(window.location.search)) : null;
// The accelerated soak run stays off the channel: a coach window must keep following the real game.
const playerTransport = role === 'player' && !soak ? openTransport() : null;
const playerLink: PlayerLink | null =
  playerTransport === null ? null : createPlayerLink(playerTransport, windowId);
const coachTransport = role === 'coach' ? openTransport() : null;
const coachLink: CoachLink | null =
  coachTransport === null ? null : createCoachLink(coachTransport, windowId, () => performance.now());
const coachButton = role === 'player' && !soak ? createCoachButton() : null;
// Split mode feeds the coach logic from the local state, with no channel involved.
const localTracker = role === 'split' ? createCoachTracker() : null;

const soakPanel = soak ? createSoakPanel() : null;
const frameMeter = createFrameMeter(60);

const usesBot = role === 'player' || role === 'split' || role === 'solo';
let state: GameState = createState(parseSeed(window.location.search) ?? Math.floor(Math.random() * 0x100000000));
let warmedMap = state.map;
if (usesBot) gridFor(state.map);
let demo: Demo = createDemo();
let soloMemory: BotMemory = createBotMemory();
let wordHold: WordHold = EMPTY_HOLD;
let gamesPlayed = 0;
let localSeq = 0;
let focused = document.hasFocus();
let coachKeyWarningUntil = 0;
// Names are asked only after a real game (never the demo, never the endless run) that earned a place.
let namingEntry: NamingState | null = null;
let namingPending = false;
let namingSaved = false;
let namingStored = false;
let placeText: string | null = null;
let tapSteps = 0;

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
const onNameKey = (e: KeyboardEvent): void => {
  if (namingEntry === null || state.phase !== 'naming') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target === nameField && e.key !== 'Enter' && e.key !== 'Escape') return;
  e.preventDefault();
  namingEntry = namingKey(namingEntry, e.key, e.repeat);
  saveNamesOnce();
  syncNameField();
};
const onNameInput = (): void => {
  if (nameField === null || namingEntry === null || state.phase !== 'naming') return;
  namingEntry = namingText(namingEntry, nameField.value);
  nameField.value = namingEntry.text;
};
const onUnlock = (): void => sound?.unlock();
const onSoundKey = (e: KeyboardEvent): void => {
  if (sound === null || state.phase === 'naming') return;
  if (e.key !== 'm' && e.key !== 'M') return;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  sound.setOn(!sound.isOn());
  saveSoundOn(storage, sound.isOn());
};
window.addEventListener('resize', resize);
if (sound !== null) {
  window.addEventListener('keydown', onUnlock);
  window.addEventListener('pointerdown', onUnlock);
  window.addEventListener('keydown', onSoundKey);
}
if (keyboard !== null && !soak) window.addEventListener('keydown', onNameKey);
nameField?.addEventListener('input', onNameInput);
window.addEventListener('focus', onFocus);
window.addEventListener('blur', onBlur);
if (role === 'coach') window.addEventListener('keydown', onCoachKey);
resize();

let last = performance.now();
let accumulator = 0;
let frameId = 0;

/** Builds the bot grid of each new title or selection map once, so it is ready before the round. */
function warmGrid(): void {
  if (!usesBot || (state.phase !== 'title' && state.phase !== 'select') || state.map === warmedMap) return;
  warmedMap = state.map;
  gridFor(state.map);
}

/** The soak run stays on the hand-made map. */
function soakMap(s: GameState): GameState {
  return soak && s.phase === 'playing' && s.map !== ROUND_MAP ? startRoundOn(ROUND_MAP) : s;
}

/** Back to a clean title: nothing of the previous game is left. */
function resetToTitle(): void {
  state = createState(nextSeed(state.seed));
  warmGrid();
  demo = createDemo();
  soloMemory = createBotMemory();
  wordHold = EMPTY_HOLD;
  namingEntry = null;
  namingPending = false;
  namingSaved = false;
  namingStored = false;
  placeText = null;
  syncNameField();
  coachKeyWarningUntil = 0;
}

/** Keeps the hidden field in step with the names: cleared while typing the coach, closed when done. */
let fieldKey = '';
function syncNameField(): void {
  if (nameField === null) return;
  const key = state.phase === 'naming' && namingEntry !== null && namingEntry.stage !== 'saved' ? namingEntry.stage : '';
  if (key === fieldKey) return;
  fieldKey = key;
  nameField.value = '';
  if (key === '') nameField.blur();
}

/** Writes the score once, as soon as the names are complete. */
function saveNamesOnce(): void {
  if (namingEntry === null || namingEntry.stage !== 'saved' || namingSaved) return;
  namingSaved = true;
  const now = Date.now();
  const day = localDay(now);
  const id = createScoreId();
  const saved = addScore(storage, {
    id,
    mode: namingEntry.mode,
    level: state.level,
    player: namingEntry.player,
    coach: namingEntry.coach,
    score: state.score,
    cores: coresTaken(state),
    secondsLeft: Math.floor(state.timeLeft),
    hits: state.hits,
    day,
    at: now,
  });
  namingStored = saved !== null;
  syncNameField();
  if (saved === null) return;
  const place = placeToday(saved, id, day);
  if (place !== null) placeText = `#${place} today`;
}

/** Does this finished game earn a name entry? Only real games with points in today's top 10. */
function earnsNames(finished: GameState, wasDemo: boolean): boolean {
  if (wasDemo || soak || storage === null || finished.score <= 0) return false;
  return entersTopToday(
    loadScores(storage),
    { mode: gameMode, level: finished.level, score: finished.score, secondsLeft: Math.floor(finished.timeLeft) },
    localDay(Date.now()),
  );
}

/** Taps and pad buttons, once per frame: they confirm names, or press "right" for a moment elsewhere. */
function takeActions(): void {
  const tap = touch?.takeTap() ?? false;
  const action = gamepad?.takeAction() ?? null;
  if (action !== null) sound?.unlock();
  if (state.phase === 'naming' && namingEntry !== null) {
    if ((tap && nameField === null) || action === 'confirm') namingEntry = namingKey(namingEntry, 'Enter', false);
    else if (action === 'skip') namingEntry = namingKey(namingEntry, 'Escape', false);
    else return;
    saveNamesOnce();
    return;
  }
  const phase = state.phase;
  if ((phase === 'title' || phase === 'select' || phase === 'end' || demo.active) && (tap || action === 'confirm')) {
    tapSteps = TAP_PULSE_STEPS;
  }
}

function advance(): void {
  if (keyboard === null) return;
  takeActions();
  const maxAccumulated = STEP_SECONDS * MAX_STEPS_PER_FRAME * speed;
  if (accumulator > maxAccumulated) accumulator = maxAccumulated;
  while (accumulator >= STEP_SECONDS) {
    const pulse = { ...NO_INPUT, right: tapSteps > 0 };
    if (tapSteps > 0) tapSteps -= 1;
    const input = combineInputs(keyboard.read(), gamepad?.read() ?? NO_INPUT, touch?.read() ?? NO_INPUT, pulse);
    const demoBefore = demo.active;
    const stateBefore = state;
    const frame = advanceDemo(demo, state, input, STEP_SECONDS);
    demo = frame.demo;
    const before = frame.state.phase;
    state = soakMap(step(frame.state, frame.input, STEP_SECONDS));
    if (sound !== null && !demoBefore && !frame.demo.active) {
      for (const id of soundEvents(stateBefore, state)) sound.play(id);
    }
    warmGrid();
    if (before === 'playing' && state.phase === 'end') {
      gamesPlayed += 1;
      namingPending = earnsNames(state, frame.demo.active);
    }
    if (before === 'end' && state.phase === 'title' && namingPending) {
      state = enterNaming(frame.state);
      namingEntry = createNaming(gameMode);
      namingPending = false;
      namingSaved = false;
      placeText = null;
    }
    if (state.phase === 'naming' && namingEntry !== null) {
      namingEntry = tickNaming(namingEntry, STEP_SECONDS);
      saveNamesOnce();
      if (namingFinished(namingEntry)) resetToTitle();
    }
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
  if (role === 'board') {
    board?.draw(ctx, w, h, Date.now());
  } else if (role === 'coach') {
    const view = coachLink?.view(now) ?? { state: null, trail: [] };
    renderCoach(ctx, view.state, view.trail, w, h);
    if (now < coachKeyWarningUntil && focused) drawNotice(ctx, KEYBOARD_ON_COACH, w, h);
  } else if (role === 'split' && localTracker !== null) {
    localTracker.handle(
      { type: 'snapshot', version: PROTOCOL_VERSION, sender: windowId, seq: localSeq++, state },
      now,
    );
    const view = localTracker.view(now);
    renderSplit(ctx, state, view.trail, w, h, window.devicePixelRatio || 1, TOUCH_SCREEN, (c, bw, bh) => {
      if (demo.active && state.phase === 'playing') drawDemoOverlay(c, bw, bh);
      if (namingEntry !== null && state.phase === 'naming') drawNaming(c, namingEntry, placeText, namingStored, bw, bh, STEADY_CURSOR, TOUCH_SCREEN, window.devicePixelRatio || 1);
      if (!focused) drawNotice(c, CLICK_TO_PLAY, bw, bh);
      if (sound !== null && state.phase === 'title') drawSoundLine(c, sound.isOn(), bw, bh, window.devicePixelRatio || 1);
    });
  } else {
    if (role === 'solo') {
      renderSolo(ctx, state, w, h, window.devicePixelRatio || 1, wordHold.word, demo.active, TOUCH_SCREEN);
    } else {
      render(ctx, state, w, h, { dpr: window.devicePixelRatio || 1, touch: TOUCH_SCREEN });
      if (demo.active && state.phase === 'playing') drawDemoOverlay(ctx, w, h);
    }
    if (namingEntry !== null && state.phase === 'naming') drawNaming(ctx, namingEntry, placeText, namingStored, w, h, STEADY_CURSOR, TOUCH_SCREEN, window.devicePixelRatio || 1);
    if (!focused) drawNotice(ctx, CLICK_TO_PLAY, w, h);
    if (sound !== null && state.phase === 'title') drawSoundLine(ctx, sound.isOn(), w, h, window.devicePixelRatio || 1);
    coachButton?.setVisible(state.phase === 'title');
  }
  syncNameField();
  const stick = touch?.stick() ?? null;
  if (stick !== null) drawStick(ctx, stick, window.devicePixelRatio || 1);
  frameMeter.add(performance.now() - workStart);
  soakPanel?.update({ games: gamesPlayed, frameMillis: frameMeter.average() });
  frameId = requestAnimationFrame(frame);
}
frameId = requestAnimationFrame(frame);

function dispose(): void {
  cancelAnimationFrame(frameId);
  keyboard?.dispose();
  touch?.dispose();
  board?.dispose();
  playerLink?.dispose();
  coachLink?.dispose();
  coachButton?.dispose();
  soakPanel?.dispose();
  nameField?.removeEventListener('input', onNameInput);
  nameField?.remove();
  window.removeEventListener('resize', resize);
  window.removeEventListener('focus', onFocus);
  window.removeEventListener('blur', onBlur);
  window.removeEventListener('keydown', onCoachKey);
  window.removeEventListener('keydown', onNameKey);
  window.removeEventListener('keydown', onUnlock);
  window.removeEventListener('pointerdown', onUnlock);
  window.removeEventListener('keydown', onSoundKey);
}

if (import.meta.hot) {
  import.meta.hot.dispose(dispose);
}
