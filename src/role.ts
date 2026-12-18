// SPDX-License-Identifier: Apache-2.0

export type Role = 'player' | 'coach' | 'split';

export const DEFAULT_ROLE: Role = 'player';

/** Reads the role from a URL query string (e.g. `?role=coach`); unknown or missing means `player`. */
export function parseRole(search: string): Role {
  const value = new URLSearchParams(search).get('role');
  if (value === 'player' || value === 'coach' || value === 'split') return value;
  return DEFAULT_ROLE;
}
