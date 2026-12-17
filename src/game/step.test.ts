// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { MAP_HEIGHT, MAP_WIDTH, PLAYER_SIZE, PLAYER_SPEED, createState } from './state';
import { step } from './step';
import { NO_INPUT, type InputState } from './types';

const press = (p: Partial<InputState>): InputState => ({ ...NO_INPUT, ...p });
const half = PLAYER_SIZE / 2;

describe('step', () => {
  const start = createState();

  it.each([
    ['left', { left: true }, -1, 0],
    ['right', { right: true }, 1, 0],
    ['up', { up: true }, 0, -1],
    ['down', { down: true }, 0, 1],
  ])('moves %s at constant speed', (_name, input, ux, uy) => {
    const next = step(start, press(input), 0.5);
    expect(next.x).toBeCloseTo(start.x + ux * PLAYER_SPEED * 0.5);
    expect(next.y).toBeCloseTo(start.y + uy * PLAYER_SPEED * 0.5);
  });

  it('does not move without input', () => {
    expect(step(start, NO_INPUT, 1)).toEqual(start);
  });

  it('cancels opposite keys', () => {
    expect(step(start, press({ left: true, right: true }), 1)).toEqual(start);
  });

  it('normalizes diagonal movement', () => {
    const next = step(start, press({ right: true, down: true }), 1);
    expect(Math.hypot(next.x - start.x, next.y - start.y)).toBeCloseTo(PLAYER_SPEED);
    expect(next.x - start.x).toBeCloseTo(next.y - start.y);
  });

  it('keeps the player inside the map', () => {
    const tl = step({ x: half, y: half }, press({ left: true, up: true }), 1);
    expect(tl).toEqual({ x: half, y: half });
    const br = step({ x: MAP_WIDTH - half, y: MAP_HEIGHT - half }, press({ right: true, down: true }), 1);
    expect(br).toEqual({ x: MAP_WIDTH - half, y: MAP_HEIGHT - half });
  });

  it('does not move when dt is zero', () => {
    expect(step(start, press({ right: true, down: true }), 0)).toEqual(start);
  });

  it('clamps to the edge when dt is huge', () => {
    expect(step(start, press({ right: true, down: true }), 1e6)).toEqual({
      x: MAP_WIDTH - half,
      y: MAP_HEIGHT - half,
    });
  });

  it('ignores negative and non-finite dt', () => {
    expect(step(start, press({ right: true }), -1)).toEqual(start);
    expect(step(start, press({ right: true }), Number.NaN)).toEqual(start);
  });
});
