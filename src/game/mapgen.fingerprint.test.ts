// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { LevelId, LevelRules } from './levels';
import { generateMap } from './mapgen';
import type { GameMap } from './maps';
import reference from './mapgen.fingerprints.json';

/** The rules of the first four levels, frozen: LEVELS changes, these must not. */
const TODAY: Readonly<Record<LevelId, LevelRules>> = {
  easy: { id: 'easy', label: 'EASY', lightRadius: 160, drones: 2, droneSpeed: 110, roundSeconds: 90, maxHits: Infinity, cols: 8, rows: 4, cores: 3, tourMin: 14, tourMax: 24, wallShare: 0.25 },
  normal: { id: 'normal', label: 'NORMAL', lightRadius: 130, drones: 3, droneSpeed: 140, roundSeconds: 75, maxHits: Infinity, cols: 8, rows: 4, cores: 3, tourMin: 14, tourMax: 24, wallShare: 0.3 },
  hard: { id: 'hard', label: 'HARD', lightRadius: 110, drones: 4, droneSpeed: 170, roundSeconds: 75, maxHits: Infinity, cols: 8, rows: 4, cores: 3, tourMin: 14, tourMax: 24, wallShare: 0.35 },
  death: { id: 'death', label: 'DEATH MODE', lightRadius: 95, drones: 4, droneSpeed: 190, roundSeconds: 75, maxHits: 1, cols: 8, rows: 4, cores: 3, tourMin: 14, tourMax: 24, wallShare: 0.35 },
};

const LEVEL_ORDER: readonly LevelId[] = ['easy', 'normal', 'hard', 'death'];

/** Two FNV-1a 32-bit hashes with different offsets, as 16 hex digits. */
function hash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

function fingerprint(map: GameMap): string {
  return hash(
    JSON.stringify({ walls: map.walls, cores: map.cores, dronePaths: map.dronePaths, playerStart: map.playerStart }),
  );
}

function current(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const id of LEVEL_ORDER) {
    out[id] = Array.from({ length: 200 }, (_, i) => fingerprint(generateMap(TODAY[id], i + 1)));
  }
  return out;
}

describe('map fingerprints', () => {
  it('match the maps generated with the rules of 8x4', () => {
    const now = current();
    for (const id of LEVEL_ORDER) expect(now[id], id).toEqual((reference as Record<string, string[]>)[id]);
  });
});
