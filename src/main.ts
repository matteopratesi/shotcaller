// SPDX-License-Identifier: Apache-2.0
import { MAP_HEIGHT, MAP_WIDTH, PLAYER_SIZE, createState, step } from './game';
import { createKeyboardInput } from './input/keyboard';

const STEP_SECONDS = 1 / 60;
const MAX_STEPS_PER_FRAME = 5;

const canvasElement = document.getElementById('game');
if (!(canvasElement instanceof HTMLCanvasElement)) throw new Error('Canvas #game not found');
const canvas: HTMLCanvasElement = canvasElement;
const context = canvas.getContext('2d');
if (context === null) throw new Error('2D context unavailable');
const ctx: CanvasRenderingContext2D = context;

const keyboard = createKeyboardInput();
let state = createState();

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
  canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
}
window.addEventListener('resize', resize);
resize();

function render(): void {
  const c = ctx;
  const w = canvas.width;
  const h = canvas.height;
  c.fillStyle = '#0b0d12';
  c.fillRect(0, 0, w, h);
  // Fit the whole map into the window, keeping its aspect ratio.
  const scale = Math.min(w / MAP_WIDTH, h / MAP_HEIGHT);
  const ox = (w - MAP_WIDTH * scale) / 2;
  const oy = (h - MAP_HEIGHT * scale) / 2;
  c.fillStyle = '#141824';
  c.fillRect(ox, oy, MAP_WIDTH * scale, MAP_HEIGHT * scale);
  c.fillStyle = '#ffd34d';
  const size = PLAYER_SIZE * scale;
  c.fillRect(ox + state.x * scale - size / 2, oy + state.y * scale - size / 2, size, size);
}

let last = performance.now();
let accumulator = 0;
let frameId = 0;

function frame(now: number): void {
  accumulator += Math.max(0, (now - last) / 1000);
  last = now;
  const maxAccumulated = STEP_SECONDS * MAX_STEPS_PER_FRAME;
  if (accumulator > maxAccumulated) accumulator = maxAccumulated;
  while (accumulator >= STEP_SECONDS) {
    state = step(state, keyboard.read(), STEP_SECONDS);
    accumulator -= STEP_SECONDS;
  }
  render();
  frameId = requestAnimationFrame(frame);
}
frameId = requestAnimationFrame(frame);

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cancelAnimationFrame(frameId);
    keyboard.dispose();
    window.removeEventListener('resize', resize);
  });
}
