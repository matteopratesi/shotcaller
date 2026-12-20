// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { roleUrl } from './coachButton';

describe('roleUrl', () => {
  it('drops edit and the anchor, keeps the other parameters', () => {
    expect(roleUrl('http://localhost/index.html?role=player&edit=1&seed=5#x', 'board')).toBe(
      'http://localhost/index.html?role=board&seed=5',
    );
  });

  it('only changes the role when there is no edit', () => {
    expect(roleUrl('http://localhost/index.html?role=player&seed=5', 'board')).toBe(
      'http://localhost/index.html?role=board&seed=5',
    );
  });

  it('drops edit for the coach too', () => {
    expect(roleUrl('http://localhost/index.html?role=player&edit=1&seed=5#x', 'coach')).toBe(
      'http://localhost/index.html?role=coach&seed=5',
    );
  });
});
