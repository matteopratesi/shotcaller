// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { parseRole } from './role';

describe('parseRole', () => {
  it('accepts the three known roles', () => {
    expect(parseRole('?role=player')).toBe('player');
    expect(parseRole('?role=coach')).toBe('coach');
    expect(parseRole('?role=split')).toBe('split');
  });

  it('defaults to player without a parameter', () => {
    expect(parseRole('')).toBe('player');
    expect(parseRole('?other=1')).toBe('player');
  });

  it('defaults to player for unknown or malformed values', () => {
    expect(parseRole('?role=admin')).toBe('player');
    expect(parseRole('?role=')).toBe('player');
    expect(parseRole('?role=COACH')).toBe('player');
    expect(parseRole('?role=coach%00')).toBe('player');
  });

  it('works with other parameters around it', () => {
    expect(parseRole('?a=1&role=coach&b=2')).toBe('coach');
  });
});
