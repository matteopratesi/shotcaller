// SPDX-License-Identifier: Apache-2.0
import { MAP_HEIGHT, MAP_WIDTH, PLAYER_SIZE, PLAYER_SPEED } from './state';
import type { GameState, InputState } from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Advances the game by `dt` seconds. Pure: returns a new state. */
export function step(state: GameState, input: InputState, dt: number): GameState {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (dx !== 0 && dy !== 0) {
    const inv = Math.SQRT1_2;
    dx *= inv;
    dy *= inv;
  }
  const half = PLAYER_SIZE / 2;
  return {
    x: clamp(state.x + dx * PLAYER_SPEED * safeDt, half, MAP_WIDTH - half),
    y: clamp(state.y + dy * PLAYER_SPEED * safeDt, half, MAP_HEIGHT - half),
  };
}
