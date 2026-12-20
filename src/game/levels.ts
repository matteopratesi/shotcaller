// SPDX-License-Identifier: Apache-2.0

export type LevelId = 'easy' | 'normal' | 'hard' | 'death';

export const LEVEL_IDS: readonly LevelId[] = ['easy', 'normal', 'hard', 'death'];

export const DEFAULT_LEVEL: LevelId = 'normal';

export interface LevelRules {
  readonly id: LevelId;
  /** Text for the screen. */
  readonly label: string;
  readonly lightRadius: number;
  readonly drones: number;
  readonly droneSpeed: number;
  readonly roundSeconds: number;
  /** Hits that end the round; Infinity when hits only cost time. */
  readonly maxHits: number;
  /** Share of the 52 inner grid sides closed by walls. */
  readonly wallShare: number;
}

export const LEVELS: Readonly<Record<LevelId, LevelRules>> = {
  easy: {
    id: 'easy',
    label: 'EASY',
    lightRadius: 160,
    drones: 2,
    droneSpeed: 110,
    roundSeconds: 90,
    maxHits: Infinity,
    wallShare: 0.25,
  },
  normal: {
    id: 'normal',
    label: 'NORMAL',
    lightRadius: 130,
    drones: 3,
    droneSpeed: 140,
    roundSeconds: 75,
    maxHits: Infinity,
    wallShare: 0.3,
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    lightRadius: 110,
    drones: 4,
    droneSpeed: 170,
    roundSeconds: 75,
    maxHits: Infinity,
    wallShare: 0.35,
  },
  death: {
    id: 'death',
    label: 'DEATH MODE',
    lightRadius: 95,
    drones: 4,
    droneSpeed: 190,
    roundSeconds: 75,
    maxHits: 1,
    wallShare: 0.35,
  },
};

export function isLevelId(value: unknown): value is LevelId {
  return typeof value === 'string' && (LEVEL_IDS as readonly string[]).includes(value);
}
