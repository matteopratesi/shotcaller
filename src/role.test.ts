// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { parseBoardEdit, parseBoardLevel, parseRole, parseSeed, parseSoak } from './role';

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

describe('parseSeed', () => {
  it('accepts integers from 0 to 2^32 - 1', () => {
    expect(parseSeed('?seed=0')).toBe(0);
    expect(parseSeed('?seed=12345')).toBe(12345);
    expect(parseSeed('?role=solo&seed=4294967295')).toBe(4294967295);
  });

  it('ignores anything else', () => {
    for (const search of ['', '?seed=', '?seed=-1', '?seed=1.5', '?seed=4294967296', '?seed=abc', '?seed=1e3', '?seed=%201']) {
      expect(parseSeed(search), search).toBeNull();
    }
  });
});

describe('parseBoardLevel', () => {
  it('reads the four levels', () => {
    for (const level of ['easy', 'normal', 'hard', 'death']) {
      expect(parseBoardLevel(`?role=board&level=${level}`)).toBe(level);
    }
  });

  it('gives null for invalid or missing values', () => {
    expect(parseBoardLevel('')).toBeNull();
    expect(parseBoardLevel('?role=board')).toBeNull();
    expect(parseBoardLevel('?level=')).toBeNull();
    expect(parseBoardLevel('?level=EASY')).toBeNull();
    expect(parseBoardLevel('?level=impossible')).toBeNull();
  });
});

describe('parseBoardEdit', () => {
  it('is true only for edit=1', () => {
    expect(parseBoardEdit('?role=board&edit=1')).toBe(true);
  });

  it('is false for anything else', () => {
    for (const q of ['?role=board', '?role=board&edit=0', '?role=board&edit=true', '?role=board&edit=']) {
      expect(parseBoardEdit(q), q).toBe(false);
    }
  });
});
