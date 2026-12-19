// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { startRound, type GameState } from '../game';
import { createCoachLink } from './coachLink';
import { TRAIL_SECONDS, createCoachTracker } from './coachTracker';
import { createPlayerLink } from './playerLink';
import { PROTOCOL_VERSION, SILENCE_TIMEOUT_MS, type SnapshotMessage } from './protocol';
import type { Transport } from './transport';

/** In-memory bus: a message posted by one transport reaches all the others, not itself. */
function createBus(): () => Transport {
  const all = new Set<{ listeners: Set<(data: unknown) => void> }>();
  return () => {
    const me = { listeners: new Set<(data: unknown) => void>() };
    all.add(me);
    return {
      post: (message) => {
        for (const other of all) {
          if (other === me) continue;
          for (const listener of [...other.listeners]) listener(structuredClone(message));
        }
      },
      subscribe: (listener) => {
        me.listeners.add(listener);
        return () => me.listeners.delete(listener);
      },
      close: () => {
        me.listeners.clear();
        all.delete(me);
      },
    };
  };
}

function snap(sender: string, seq: number, patch: Partial<GameState> = {}): SnapshotMessage {
  return { type: 'snapshot', version: PROTOCOL_VERSION, sender, seq, state: { ...startRound('normal', 1), ...patch } };
}

describe('coach tracker', () => {
  it('starts waiting', () => {
    expect(createCoachTracker().view(0).status).toBe('waiting');
  });

  it('shows the last snapshot while the player keeps talking', () => {
    const t = createCoachTracker();
    t.handle(snap('a', 0, { x: 100 }), 1000);
    t.handle(snap('a', 1, { x: 120 }), 1033);
    const v = t.view(1050);
    expect(v.status).toBe('live');
    expect(v.state?.x).toBe(120);
  });

  it('goes to waiting after 2 s of silence and resumes by itself', () => {
    const t = createCoachTracker();
    t.handle(snap('a', 0), 0);
    expect(t.view(SILENCE_TIMEOUT_MS - 1).status).toBe('live');
    expect(t.view(SILENCE_TIMEOUT_MS).status).toBe('waiting');
    expect(t.view(60_000).status).toBe('waiting');
    t.handle(snap('b', 0, { x: 50 }), 60_000);
    const v = t.view(60_010);
    expect(v.status).toBe('live');
    expect(v.state?.x).toBe(50);
  });

  it('resumes with the same player too', () => {
    const t = createCoachTracker();
    t.handle(snap('a', 5), 0);
    t.handle(snap('a', 6), 5000);
    expect(t.view(5001).status).toBe('live');
  });

  it('stays on the first player when a second one appears', () => {
    const t = createCoachTracker();
    t.handle(snap('a', 0, { x: 10 }), 0);
    t.handle(snap('b', 0, { x: 999 }), 10);
    t.handle(snap('a', 1, { x: 20 }), 33);
    t.handle(snap('b', 1, { x: 998 }), 40);
    expect(t.view(50).state?.x).toBe(20);
  });

  it('switches to the other player only when the first has been silent for 2 s', () => {
    const t = createCoachTracker();
    t.handle(snap('a', 0, { x: 10 }), 0);
    t.handle(snap('b', 0, { x: 700 }), 1000);
    t.handle(snap('b', 1, { x: 701 }), 1900);
    expect(t.view(1950).state?.x).toBe(10);
    t.handle(snap('b', 2, { x: 702 }), 2100);
    expect(t.view(2110).state?.x).toBe(702);
    // The old one coming back does not steal the coach while b is alive.
    t.handle(snap('a', 1, { x: 11 }), 2200);
    expect(t.view(2210).state?.x).toBe(702);
  });

  it('ignores stale and repeated sequence numbers from the followed player', () => {
    const t = createCoachTracker();
    t.handle(snap('a', 5, { x: 50 }), 0);
    t.handle(snap('a', 4, { x: 40 }), 10);
    t.handle(snap('a', 5, { x: 41 }), 20);
    expect(t.view(30).state?.x).toBe(50);
  });

  it('ignores requests', () => {
    const t = createCoachTracker();
    t.handle({ type: 'request', version: PROTOCOL_VERSION, sender: 'c' }, 0);
    expect(t.view(1).status).toBe('waiting');
  });

  it('keeps a trail of the last 3 seconds only, cleared outside the round', () => {
    const t = createCoachTracker();
    for (let i = 0; i <= 50; i++) {
      t.handle(snap('a', i, { phase: 'playing', x: i * 10 }), i * 100);
    }
    const trail = t.view(5000).trail;
    expect(trail.length).toBe(TRAIL_SECONDS * 10 + 1);
    expect(trail[0]?.x).toBe(200);
    expect(trail[trail.length - 1]?.x).toBe(500);
    t.handle(snap('a', 51, { phase: 'end' }), 5100);
    expect(t.view(5100).trail).toEqual([]);
  });

  it('drops the trail while waiting', () => {
    const t = createCoachTracker();
    t.handle(snap('a', 0, { phase: 'playing' }), 0);
    expect(t.view(10).trail.length).toBe(1);
    expect(t.view(5000).trail).toEqual([]);
  });
});

describe('player and coach over a fake channel', () => {
  it('sends a snapshot every 2 steps with growing sequence numbers', () => {
    const bus = createBus();
    const received: unknown[] = [];
    const listener = bus();
    listener.subscribe((d) => received.push(d));
    const player = createPlayerLink(bus(), 'p1');
    for (let i = 0; i < 6; i++) player.publish(startRound('normal', 1));
    expect(received.length).toBe(3);
    expect(received.map((m) => (m as SnapshotMessage).seq)).toEqual([0, 1, 2]);
    expect(received.every((m) => (m as SnapshotMessage).sender === 'p1')).toBe(true);
  });

  it('answers a coach request immediately, without waiting for the next tick', () => {
    const bus = createBus();
    const player = createPlayerLink(bus(), 'p1');
    player.publish(startRound('normal', 1));
    player.publish(startRound('normal', 1));
    let now = 0;
    const coach = createCoachLink(bus(), 'c1', () => now);
    expect(coach.view(now).status).toBe('live');
    now = 10;
    expect(coach.view(now).status).toBe('live');
  });

  it('does not answer a request before it has any state', () => {
    const bus = createBus();
    createPlayerLink(bus(), 'p1');
    const coach = createCoachLink(bus(), 'c1', () => 0);
    expect(coach.view(0).status).toBe('waiting');
  });

  it('serves two coaches and survives one of them closing', () => {
    const bus = createBus();
    const player = createPlayerLink(bus(), 'p1');
    const clock = { now: 0 };
    const c1 = createCoachLink(bus(), 'c1', () => clock.now);
    const c2 = createCoachLink(bus(), 'c2', () => clock.now);
    player.publish(startRound('normal', 1));
    expect(c1.view(0).status).toBe('live');
    expect(c2.view(0).status).toBe('live');
    c1.dispose();
    expect(() => player.publish(startRound('normal', 1))).not.toThrow();
    player.publish(startRound('normal', 1));
    clock.now = 33;
    expect(c2.view(33).status).toBe('live');
  });

  it('ignores garbage on the channel', () => {
    const bus = createBus();
    const raw = bus();
    const coach = createCoachLink(bus(), 'c1', () => 0);
    raw.post({ nonsense: true });
    raw.post(null);
    raw.post({ type: 'snapshot', version: 1, sender: 'x', seq: NaN, state: {} });
    expect(coach.view(0).status).toBe('waiting');
  });

  it('shows waiting when the player disappears and live again when it returns', () => {
    const bus = createBus();
    const clock = { now: 0 };
    const coach = createCoachLink(bus(), 'c1', () => clock.now);
    let player = createPlayerLink(bus(), 'p1');
    player.publish(startRound('normal', 1));
    expect(coach.view(clock.now).status).toBe('live');
    player.dispose();
    clock.now = 2500;
    expect(coach.view(clock.now).status).toBe('waiting');
    player = createPlayerLink(bus(), 'p2');
    player.publish(startRound('normal', 1));
    expect(coach.view(clock.now).status).toBe('live');
  });

  it('stops delivering after dispose', () => {
    const bus = createBus();
    const player = createPlayerLink(bus(), 'p1');
    const coach = createCoachLink(bus(), 'c1', () => 0);
    coach.dispose();
    player.publish(startRound('normal', 1));
    expect(coach.view(0).status).toBe('waiting');
  });
});
