// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { NO_INPUT } from '../game';
import { combineInputs } from './combine';

describe('combineInputs', () => {
  it('is all false with no arguments', () => {
    expect(combineInputs()).toEqual({ left: false, right: false, up: false, down: false });
  });

  it('ORs field by field', () => {
    const a = { ...NO_INPUT, left: true };
    const b = { ...NO_INPUT, down: true };
    const c = { ...NO_INPUT, left: true, up: true };
    expect(combineInputs(a, b, c)).toEqual({ left: true, right: false, up: true, down: true });
  });

  it('returns a single input unchanged', () => {
    const a = { left: false, right: true, up: false, down: true };
    expect(combineInputs(a)).toEqual(a);
  });
});
