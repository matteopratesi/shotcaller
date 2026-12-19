// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { DEMO_IDLE_SECONDS, advanceDemo, createDemo, type Demo } from './demo';
import { NO_INPUT, createState, step, type GameState, type InputState } from './game';

const DT = 1 / 60;
const RIGHT: InputState = { ...NO_INPUT, right: true };

/** One loop iteration, as main does it. */
function tick(demo: Demo, state: GameState, keys: InputState): { demo: Demo; state: GameState } {
  const frame = advanceDemo(demo, state, keys, DT);
  return { demo: frame.demo, state: step(frame.state, frame.input, DT) };
}

function idleUntilDemo(): { demo: Demo; state: GameState } {
  let current = { demo: createDemo(), state: createState() };
  for (let i = 0; i < Math.ceil(DEMO_IDLE_SECONDS / DT) + 5 && !current.demo.active; i++) {
    current = tick(current.demo, current.state, NO_INPUT);
  }
  return current;
}

describe('demo', () => {
  it('does not start before 20 seconds of idle title', () => {
    let current = { demo: createDemo(), state: createState() };
    for (let i = 0; i < Math.floor((DEMO_IDLE_SECONDS - 0.5) / DT); i++) {
      current = tick(current.demo, current.state, NO_INPUT);
    }
    expect(current.demo.active).toBe(false);
    expect(current.state.phase).toBe('title');
  });

  it('starts a real round after 20 seconds without keys', () => {
    const { demo, state } = idleUntilDemo();
    expect(demo.active).toBe(true);
    expect(state.phase).toBe('playing');
    expect(state.timeLeft).toBeGreaterThan(70);
  });

  it('restarts the wait when a key is pressed on the title', () => {
    let current = { demo: createDemo(), state: createState() };
    for (let i = 0; i < Math.floor(15 / DT); i++) current = tick(current.demo, current.state, NO_INPUT);
    current = tick(current.demo, current.state, RIGHT);
    expect(current.demo.idle).toBe(0);
  });

  it('plays by itself: the bot moves the player', () => {
    let { demo, state } = idleUntilDemo();
    const start = { x: state.x, y: state.y };
    for (let i = 0; i < 120; i++) ({ demo, state } = tick(demo, state, NO_INPUT));
    expect(Math.hypot(state.x - start.x, state.y - start.y)).toBeGreaterThan(20);
  });

  it('is interrupted by an arrow key and needs a fresh press to play', () => {
    let { demo, state } = idleUntilDemo();
    ({ demo, state } = tick(demo, state, RIGHT));
    expect(demo.active).toBe(false);
    expect(state.phase).toBe('title');
    // The key is still held: no round starts.
    for (let i = 0; i < 30; i++) ({ demo, state } = tick(demo, state, RIGHT));
    expect(state.phase).toBe('title');
    ({ demo, state } = tick(demo, state, NO_INPUT));
    ({ demo, state } = tick(demo, state, RIGHT));
    expect(state.phase).toBe('select');
    expect(demo.active).toBe(false);
  });

  it('does not start in select, even after 30 seconds without keys', () => {
    let current: { demo: Demo; state: GameState } = {
      demo: createDemo(),
      state: { ...createState(), phase: 'select', released: true },
    };
    for (let i = 0; i < Math.floor(30 / DT); i++) {
      current = tick(current.demo, current.state, NO_INPUT);
      expect(current.demo.active).toBe(false);
      if (current.state.phase === 'playing') break;
    }
  });

  it('starts the round, not the demo, after 5 seconds of select', () => {
    let current: { demo: Demo; state: GameState } = {
      demo: createDemo(),
      state: { ...createState(), phase: 'select', released: true },
    };
    for (let i = 0; i < Math.ceil(5 / DT) + 2 && current.state.phase === 'select'; i++) {
      current = tick(current.demo, current.state, NO_INPUT);
    }
    expect(current.state.phase).toBe('playing');
    expect(current.demo.active).toBe(false);
  });

  it('ends like a normal round, goes back to the title and waits again', () => {
    let { demo, state } = idleUntilDemo();
    let guard = 0;
    while (state.phase === 'playing' && guard++ < 100 * 60) ({ demo, state } = tick(demo, state, NO_INPUT));
    expect(state.phase).toBe('end');
    guard = 0;
    while (state.phase === 'end' && guard++ < 20 * 60) ({ demo, state } = tick(demo, state, NO_INPUT));
    expect(state.phase).toBe('title');
    expect(demo.active).toBe(false);
    expect(demo.idle).toBeLessThan(1);
    // And after another 20 seconds the next demo starts.
    guard = 0;
    while (!demo.active && guard++ < 25 * 60) ({ demo, state } = tick(demo, state, NO_INPUT));
    expect(demo.active).toBe(true);
  });
});
