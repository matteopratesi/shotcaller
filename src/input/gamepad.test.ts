// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { STICK_THRESHOLD, createGamepadInput, padDirections, type GamepadLike } from './gamepad';

function pad(pressed: readonly number[] = [], axes: readonly number[] = [], connected = true): GamepadLike {
  const buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) }));
  return { connected, buttons, axes };
}

const dirs = (l: boolean, r: boolean, u: boolean, d: boolean) => ({ left: l, right: r, up: u, down: d });

describe('padDirections', () => {
  it('reads the d-pad', () => {
    expect(padDirections([pad([12])])).toEqual(dirs(false, false, true, false));
    expect(padDirections([pad([13])])).toEqual(dirs(false, false, false, true));
    expect(padDirections([pad([14])])).toEqual(dirs(true, false, false, false));
    expect(padDirections([pad([15])])).toEqual(dirs(false, true, false, false));
  });

  it('reads the stick beyond the threshold only', () => {
    expect(padDirections([pad([], [0.9, -0.9])])).toEqual(dirs(false, true, true, false));
    expect(padDirections([pad([], [-0.9, 0.9])])).toEqual(dirs(true, false, false, true));
    expect(padDirections([pad([], [STICK_THRESHOLD, -STICK_THRESHOLD])])).toEqual(dirs(false, false, false, false));
    expect(padDirections([pad([], [0.3, -0.3])])).toEqual(dirs(false, false, false, false));
  });

  it('ORs two pads', () => {
    expect(padDirections([pad([14]), pad([], [0, 0.8])])).toEqual(dirs(true, false, false, true));
  });

  it('ignores null and disconnected pads and missing inputs', () => {
    expect(padDirections([null, pad([15], [], false)])).toEqual(dirs(false, false, false, false));
    expect(padDirections([{ connected: true, buttons: [], axes: [] }])).toEqual(dirs(false, false, false, false));
    expect(padDirections([])).toEqual(dirs(false, false, false, false));
  });
});

describe('createGamepadInput', () => {
  function scripted(frames: readonly GamepadLike[]) {
    let i = 0;
    const input = createGamepadInput(() => [frames[Math.min(i, frames.length - 1)] ?? null]);
    return { input, next: () => void (i += 1) };
  }

  it('gives confirm once for a held button', () => {
    const { input, next } = scripted([pad([0]), pad([0]), pad([0])]);
    const got: (string | null)[] = [];
    for (let n = 0; n < 3; n += 1) {
      got.push(input.takeAction());
      next();
    }
    expect(got).toEqual(['confirm', null, null]);
  });

  it('gives skip on button 1', () => {
    const { input } = scripted([pad([1])]);
    expect(input.takeAction()).toBe('skip');
  });

  it('prefers confirm when both start together', () => {
    const { input } = scripted([pad([0, 1])]);
    expect(input.takeAction()).toBe('confirm');
  });

  it('gives nothing without presses', () => {
    const { input } = scripted([pad([])]);
    expect(input.takeAction()).toBeNull();
  });

  it('reads directions through the getter', () => {
    const input = createGamepadInput(() => [pad([15])]);
    expect(input.read().right).toBe(true);
  });

  it('survives a missing navigator.getGamepads', () => {
    const input = createGamepadInput();
    expect(input.read()).toEqual(dirs(false, false, false, false));
    expect(input.takeAction()).toBeNull();
  });
});
