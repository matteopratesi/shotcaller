// SPDX-License-Identifier: Apache-2.0
import { MAP_HEIGHT, MAP_WIDTH } from './config';
import type { Rect, Vec } from './geometry';

export interface GameMap {
  readonly width: number;
  readonly height: number;
  /** Solid walls, axis-aligned. */
  readonly walls: readonly Rect[];
  /** Player start, center of the player. */
  readonly playerStart: Vec;
  /** Core centers. */
  readonly cores: readonly Vec[];
  /** One closed patrol loop per drone; the last point links back to the first. */
  readonly dronePaths: readonly (readonly Vec[])[];
}

/**
 * Hand-made map. Layout (x to the right, y down):
 * - a switchback lane on the left, starting in the top-left corner;
 * - a bottom corridor with two staggered baffles;
 * - a top band with a dead-end room below it (core 2);
 * - a right-hand strip leading to a walled room with a single door (core 3).
 */
export const ROUND_MAP: GameMap = {
  width: MAP_WIDTH,
  height: MAP_HEIGHT,
  walls: [
    // Left lane switchbacks.
    { x: 0, y: 200, w: 200, h: 30 },
    { x: 100, y: 420, w: 200, h: 30 },
    { x: 0, y: 640, w: 200, h: 30 },
    // Wall between the left lane and the middle area.
    { x: 300, y: 0, w: 30, h: 640 },
    // Roof of the bottom corridor.
    { x: 330, y: 640, w: 600, h: 30 },
    // Baffles in the bottom corridor.
    { x: 620, y: 670, w: 30, h: 150 },
    { x: 800, y: 750, w: 30, h: 150 },
    // Top of the dead-end room (opening at x 780..900).
    { x: 330, y: 300, w: 450, h: 30 },
    // Divider between the middle area and the right strip.
    { x: 900, y: 130, w: 30, h: 540 },
    // Right room: top, bottom and a left wall with a door at y 470..550.
    { x: 1100, y: 380, w: 500, h: 30 },
    { x: 1100, y: 610, w: 500, h: 30 },
    { x: 1100, y: 410, w: 30, h: 60 },
    { x: 1100, y: 550, w: 30, h: 60 },
  ],
  playerStart: { x: 80, y: 80 },
  cores: [
    { x: 400, y: 150 },
    { x: 420, y: 500 },
    { x: 1480, y: 510 },
  ],
  dronePaths: [
    // Square patrol between the two baffles of the bottom corridor.
    [
      { x: 690, y: 740 },
      { x: 770, y: 740 },
      { x: 770, y: 860 },
      { x: 690, y: 860 },
    ],
    // Vertical sweep of the right strip, past the door of the right room.
    [
      { x: 1000, y: 60 },
      { x: 1000, y: 560 },
    ],
    // Loop around core 1 in the top band, next to the dead-end room opening.
    [
      { x: 480, y: 70 },
      { x: 820, y: 70 },
      { x: 820, y: 240 },
      { x: 480, y: 240 },
    ],
  ],
};
