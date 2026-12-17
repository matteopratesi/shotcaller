// SPDX-License-Identifier: Apache-2.0
import type { GameState } from './types';

export const MAP_WIDTH = 1600;
export const MAP_HEIGHT = 900;
export const PLAYER_SIZE = 32;
export const PLAYER_SPEED = 240;

export function createState(): GameState {
  return { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 };
}
