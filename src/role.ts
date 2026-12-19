// SPDX-License-Identifier: Apache-2.0

import { isLevelId, type LevelId } from './game';

export type Role = 'player' | 'coach' | 'split' | 'solo' | 'board';

export const DEFAULT_ROLE: Role = 'player';

/** Reads the role from a URL query string (e.g. `?role=coach`); unknown or missing means `player`. */
export function parseRole(search: string): Role {
  const value = new URLSearchParams(search).get('role');
  if (value === 'player' || value === 'coach' || value === 'split' || value === 'solo' || value === 'board') return value;
  return DEFAULT_ROLE;
}

/** True for `?soak=1` in the roles that can run the endless demo (`player` and `solo`). */
export function parseSoak(search: string, role: Role): boolean {
  if (role !== 'player' && role !== 'solo') return false;
  return new URLSearchParams(search).get('soak') === '1';
}

/** Reads `?seed=N` (an integer from 0 to 2^32 - 1); anything else is ignored and gives null. */
export function parseSeed(search: string): number | null {
  const value = new URLSearchParams(search).get('seed');
  if (value === null || !/^\d+$/.test(value)) return null;
  const seed = Number(value);
  return Number.isSafeInteger(seed) && seed <= 0xffffffff ? seed : null;
}

/** Reads `?level=` (one of the four levels); missing or invalid gives null. */
export function parseBoardLevel(search: string): LevelId | null {
  const value = new URLSearchParams(search).get('level');
  return isLevelId(value) ? value : null;
}

/** True only for `?edit=1`: the board deletes rows only when the operator asks for it. */
export function parseBoardEdit(search: string): boolean {
  return new URLSearchParams(search).get('edit') === '1';
}
