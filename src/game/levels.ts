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
  /** Columns of rooms. */
  readonly cols: number;
  /** Rows of rooms. */
  readonly rows: number;
  /** Batteries (cores) to collect. */
  readonly cores: number;
  /** Shortest and longest tour through the core rooms, in room steps. */
  readonly tourMin: number;
  readonly tourMax: number;
  /**
   * Share of the inner grid sides closed by walls. The inner sides are
   * (cols−1)×rows + cols×(rows−1); with every room still connected the
   * highest share that can be reached is about 0.42.
   */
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
    cols: 8,
    rows: 4,
    cores: 3,
    tourMin: 14,
    tourMax: 24,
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
    cols: 8,
    rows: 4,
    cores: 4,
    tourMin: 18,
    tourMax: 30,
    wallShare: 0.35,
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    lightRadius: 110,
    drones: 5,
    droneSpeed: 170,
    roundSeconds: 90,
    maxHits: Infinity,
    cols: 10,
    rows: 5,
    cores: 5,
    tourMin: 30,
    tourMax: 46,
    wallShare: 0.4,
  },
  death: {
    id: 'death',
    label: 'DEATH MODE',
    lightRadius: 95,
    drones: 6,
    droneSpeed: 190,
    roundSeconds: 90,
    maxHits: 1,
    cols: 10,
    rows: 6,
    cores: 6,
    tourMin: 40,
    tourMax: 60,
    wallShare: 0.42,
  },
};

export function isLevelId(value: unknown): value is LevelId {
  return typeof value === 'string' && (LEVEL_IDS as readonly string[]).includes(value);
}
