// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { STICK_RADIUS_PX, createTouchInput, stickDirections } from './touch';

const dirs = (l: boolean, r: boolean, u: boolean, d: boolean) => ({ left: l, right: r, up: u, down: d });

describe('stickDirections', () => {
  it('maps drags to directions', () => {
    expect(stickDirections(30, 0)).toEqual(dirs(false, true, false, false));
    expect(stickDirections(0, -30)).toEqual(dirs(false, false, true, false));
    expect(stickDirections(30, 30)).toEqual(dirs(false, true, false, true));
    expect(stickDirections(-30, 30)).toEqual(dirs(true, false, false, true));
    expect(stickDirections(30, 10)).toEqual(dirs(false, true, false, false));
    expect(stickDirections(10, 30)).toEqual(dirs(false, false, false, true));
  });

  it('ignores the dead zone', () => {
    expect(stickDirections(5, 5)).toEqual(dirs(false, false, false, false));
  });
});

function pointer(type: string, pointerType: string, x: number, y: number, pointerId = 1): Event {
  const e = new Event(type, { cancelable: true });
  return Object.assign(e, { pointerType, pointerId, clientX: x, clientY: y });
}

function setup() {
  const target = new EventTarget();
  const clock = { t: 0 };
  const input = createTouchInput(target, () => clock.t);
  return { target, clock, input };
}

describe('createTouchInput', () => {
  it('reports a quick tap once', () => {
    const { target, clock, input } = setup();
    target.dispatchEvent(pointer('pointerdown', 'touch', 100, 100));
    clock.t = 100;
    target.dispatchEvent(pointer('pointerup', 'touch', 100, 100));
    expect(input.takeTap()).toBe(true);
    expect(input.takeTap()).toBe(false);
  });

  it('does not tap when released far from where it started', () => {
    const { target, input } = setup();
    target.dispatchEvent(pointer('pointerdown', 'touch', 100, 100));
    target.dispatchEvent(pointer('pointerup', 'touch', 160, 100));
    expect(input.takeTap()).toBe(false);
  });

  it('does not tap on a slow touch', () => {
    const { target, clock, input } = setup();
    target.dispatchEvent(pointer('pointerdown', 'touch', 100, 100));
    clock.t = 400;
    target.dispatchEvent(pointer('pointerup', 'touch', 100, 100));
    expect(input.takeTap()).toBe(false);
  });

  it('reads a drag, then nothing after release', () => {
    const { target, clock, input } = setup();
    const down = pointer('pointerdown', 'touch', 100, 100);
    target.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    target.dispatchEvent(pointer('pointermove', 'touch', 140, 100));
    expect(input.read()).toEqual(dirs(false, true, false, false));
    expect(input.stick()).toEqual({ ox: 100, oy: 100, x: 140, y: 100 });
    target.dispatchEvent(pointer('pointermove', 'touch', 400, 100));
    expect(input.stick()).toEqual({ ox: 100, oy: 100, x: 100 + STICK_RADIUS_PX, y: 100 });
    target.dispatchEvent(pointer('pointermove', 'touch', 140, 100));
    clock.t = 100;
    target.dispatchEvent(pointer('pointerup', 'touch', 140, 100));
    expect(input.read()).toEqual(dirs(false, false, false, false));
    expect(input.stick()).toBeNull();
    expect(input.takeTap()).toBe(false);
  });

  it('follows only the first finger', () => {
    const { target, input } = setup();
    target.dispatchEvent(pointer('pointerdown', 'touch', 100, 100, 1));
    target.dispatchEvent(pointer('pointerdown', 'touch', 300, 300, 2));
    target.dispatchEvent(pointer('pointermove', 'touch', 300, 340, 2));
    expect(input.read()).toEqual(dirs(false, false, false, false));
  });

  it('ignores the mouse', () => {
    const { target, input } = setup();
    const down = pointer('pointerdown', 'mouse', 100, 100);
    target.dispatchEvent(down);
    target.dispatchEvent(pointer('pointermove', 'mouse', 160, 100));
    expect(down.defaultPrevented).toBe(false);
    expect(input.read()).toEqual(dirs(false, false, false, false));
    expect(input.stick()).toBeNull();
    target.dispatchEvent(pointer('pointerup', 'mouse', 160, 100));
    expect(input.takeTap()).toBe(false);
  });
});
