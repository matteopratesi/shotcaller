// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { createFrameMeter } from './soak';

describe('frame meter', () => {
  it('averages what it has so far', () => {
    const meter = createFrameMeter(60);
    expect(meter.average()).toBe(0);
    meter.add(2);
    meter.add(4);
    expect(meter.average()).toBe(3);
  });

  it('keeps only the last values', () => {
    const meter = createFrameMeter(3);
    for (const v of [100, 1, 2, 3]) meter.add(v);
    expect(meter.average()).toBe(2);
  });

  it('ignores values that are not finite', () => {
    const meter = createFrameMeter(3);
    meter.add(Number.NaN);
    meter.add(6);
    expect(meter.average()).toBe(6);
  });
});
