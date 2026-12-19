// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { parseRole, parseSoak } from './role';

describe('parseRole', () => {
  it('accepts the five known roles', () => {
    expect(parseRole('?role=player')).toBe('player');
    expect(parseRole('?role=coach')).toBe('coach');
    expect(parseRole('?role=split')).toBe('split');
    expect(parseRole('?role=solo')).toBe('solo');
    expect(parseRole('?role=board')).toBe('board');
  });

  it('defaults to player without a parameter', () => {
    expect(parseRole('')).toBe('player');
    expect(parseRole('?other=1')).toBe('player');
  });

  it('defaults to player for unknown or malformed values', () => {
    expect(parseRole('?role=admin')).toBe('player');
    expect(parseRole('?role=')).toBe('player');
    expect(parseRole('?role=COACH')).toBe('player');
    expect(parseRole('?role=Solo')).toBe('player');
    expect(parseRole('?role=coach%00')).toBe('player');
  });

  it('works with other parameters around it', () => {
    expect(parseRole('?a=1&role=coach&b=2')).toBe('coach');
  });
});

describe('parseSoak', () => {
  it('is on only with soak=1 in the player and solo roles', () => {
    expect(parseSoak('?soak=1', 'player')).toBe(true);
    expect(parseSoak('?role=solo&soak=1', 'solo')).toBe(true);
    expect(parseSoak('?soak=1', 'coach')).toBe(false);
    expect(parseSoak('?soak=1', 'split')).toBe(false);
  });

  it('is off without the parameter or with another value', () => {
    expect(parseSoak('', 'player')).toBe(false);
    expect(parseSoak('?soak=0', 'player')).toBe(false);
    expect(parseSoak('?soak=true', 'solo')).toBe(false);
  });
});
