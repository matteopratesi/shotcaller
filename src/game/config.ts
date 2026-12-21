// SPDX-License-Identifier: Apache-2.0

import { LEVEL_IDS, LEVELS } from './levels';

/** Map width in world units. */
export const MAP_WIDTH = 1600;
/** Map height in world units. */
export const MAP_HEIGHT = 900;
/** Round length in seconds. */
export const ROUND_SECONDS = 75;
/** Side of the (square) player in world units. */
export const PLAYER_SIZE = 32;
/** Player speed in world units per second. */
export const PLAYER_SPEED = 240;
/** Radius of the circle of light around the player. */
export const LIGHT_RADIUS = 130;
/** Number of patrol drones (one patrol path per drone in the map). */
export const DRONE_COUNT = 3;
/** Drone speed in world units per second. */
export const DRONE_SPEED = 140;
/** Drone radius in world units. */
export const DRONE_RADIUS = 18;
/** Number of cores in the hand-made map (one position per core). */
export const ROUND_MAP_CORE_COUNT = 3;
/** Most cores any level asks for; used to validate scores and snapshots. */
export const MAX_CORE_COUNT = Math.max(...LEVEL_IDS.map((id) => LEVELS[id].cores));
/** Core radius in world units. */
export const CORE_RADIUS = 14;
/** Seconds removed from the timer when a drone hits the player. */
export const HIT_PENALTY_SECONDS = 5;
/** Seconds of invulnerability after a hit. */
export const INVULNERABILITY_SECONDS = 1.5;
/** Score awarded for each collected core. */
export const CORE_SCORE = 1000;
/** Bonus per whole second left, only when all cores are collected. */
export const TIME_BONUS_PER_SECOND = 50;
/** Seconds the end screen ignores the arrow keys. */
export const END_LOCK_SECONDS = 2;
/** Seconds after which the end screen returns to the title on its own. */
export const END_AUTO_RETURN_SECONDS = 15;
/** Seconds the level choice waits before the round starts on its own. */
export const SELECT_SECONDS = 5;
