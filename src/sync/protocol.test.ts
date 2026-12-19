// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { createState, startRound } from '../game';
import { parseMessage, parseState, type SnapshotMessage } from './protocol';

function snapshot(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: 'snapshot',
    version: 1,
    sender: 'abc',
    seq: 7,
    state: { ...startRound('normal', 1) },
    ...overrides,
  };
}

function withState(patch: Record<string, unknown>): Record<string, unknown> {
  return snapshot({ state: { ...startRound('normal', 1), ...patch } });
}

describe('parseMessage: valid messages', () => {
  it('accepts a snapshot and returns an equal copy', () => {
    const msg = parseMessage(snapshot()) as SnapshotMessage;
    expect(msg.type).toBe('snapshot');
    expect(msg.sender).toBe('abc');
    expect(msg.seq).toBe(7);
    expect(msg.state).toEqual(startRound('normal', 1));
  });

  it('accepts a title and a JSON round-tripped state', () => {
    expect(parseMessage(snapshot({ state: createState() }))).not.toBeNull();
    const viaJson: unknown = JSON.parse(JSON.stringify(snapshot()));
    expect(parseMessage(viaJson)).not.toBeNull();
  });

  it('accepts a request', () => {
    expect(parseMessage({ type: 'request', version: 1, sender: 'c1' })).toEqual({
      type: 'request',
      version: 1,
      sender: 'c1',
    });
  });

  it('drops unknown extra fields', () => {
    const msg = parseMessage(snapshot({ extra: 1, state: { ...startRound('normal', 1), evil: 'x' } }));
    expect(msg).not.toBeNull();
    expect(msg).not.toHaveProperty('extra');
    expect(msg).not.toHaveProperty('state.evil');
  });
});

describe('parseMessage: invalid shapes', () => {
  it.each([null, undefined, 42, 'text', true, [], [snapshot()], () => 1])('rejects %s', (value) => {
    expect(parseMessage(value)).toBeNull();
  });

  it('rejects unknown type or version', () => {
    expect(parseMessage(snapshot({ type: 'other' }))).toBeNull();
    expect(parseMessage(snapshot({ version: 2 }))).toBeNull();
    expect(parseMessage({ version: 1, sender: 'a' })).toBeNull();
  });

  it('rejects missing fields', () => {
    for (const key of ['sender', 'seq', 'state', 'version', 'type']) {
      const msg = snapshot();
      delete msg[key];
      expect(parseMessage(msg), key).toBeNull();
    }
    for (const key of ['phase', 'x', 'y', 'cores', 'drones', 'timeLeft', 'hits', 'score']) {
      const state: Record<string, unknown> = { ...startRound('normal', 1) };
      delete state[key];
      expect(parseMessage(snapshot({ state })), key).toBeNull();
    }
  });

  it('rejects wrong types', () => {
    expect(parseMessage(snapshot({ sender: 5 }))).toBeNull();
    expect(parseMessage(snapshot({ seq: '7' }))).toBeNull();
    expect(parseMessage(snapshot({ state: 'x' }))).toBeNull();
    expect(parseMessage(snapshot({ state: null }))).toBeNull();
    expect(parseMessage(snapshot({ state: [] }))).toBeNull();
    expect(parseMessage(withState({ phase: 'paused' }))).toBeNull();
    expect((parseMessage(withState({ phase: 'naming' })) as SnapshotMessage).state.phase).toBe('naming');
    expect(parseMessage(withState({ x: '10' }))).toBeNull();
    expect(parseMessage(withState({ released: 1 }))).toBeNull();
    expect(parseMessage(withState({ cores: [1, 0, 1] }))).toBeNull();
    expect(parseMessage(withState({ cores: 'abc' }))).toBeNull();
    expect(parseMessage(withState({ drones: [null, null, null] }))).toBeNull();
  });

  it('rejects an empty or oversized sender', () => {
    expect(parseMessage(snapshot({ sender: '' }))).toBeNull();
    expect(parseMessage(snapshot({ sender: 'a'.repeat(65) }))).toBeNull();
  });
});

describe('parseMessage: numbers', () => {
  it('rejects NaN and Infinity everywhere', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(parseMessage(snapshot({ seq: bad }))).toBeNull();
      for (const key of ['x', 'y', 'timeLeft', 'hits', 'invulnerableLeft', 'score', 'phaseTime']) {
        expect(parseMessage(withState({ [key]: bad })), `${key}=${bad}`).toBeNull();
      }
      const drones = startRound('normal', 1).drones.map((d, i) => (i === 0 ? { ...d, x: bad } : d));
      expect(parseMessage(withState({ drones }))).toBeNull();
    }
  });

  it('accepts a very large title clock', () => {
    for (const phaseTime of [1_000_001, 1e12]) {
      const msg = parseMessage(withState({ phase: 'title', phaseTime })) as SnapshotMessage;
      expect(msg.state.phaseTime).toBe(phaseTime);
    }
  });

  it('rejects values outside the allowed ranges', () => {
    expect(parseMessage(snapshot({ seq: -1 }))).toBeNull();
    expect(parseMessage(snapshot({ seq: 1.5 }))).toBeNull();
    expect(parseMessage(withState({ x: -1 }))).toBeNull();
    expect(parseMessage(withState({ x: 1e9 }))).toBeNull();
    expect(parseMessage(withState({ y: 901 }))).toBeNull();
    expect(parseMessage(withState({ timeLeft: -0.5 }))).toBeNull();
    expect(parseMessage(withState({ timeLeft: 1000 }))).toBeNull();
    expect(parseMessage(withState({ hits: 1.5 }))).toBeNull();
    expect(parseMessage(withState({ hits: -1 }))).toBeNull();
    expect(parseMessage(withState({ invulnerableLeft: 99 }))).toBeNull();
    expect(parseMessage(withState({ score: -5 }))).toBeNull();
    expect(parseMessage(withState({ phaseTime: -1 }))).toBeNull();
  });

  it('rejects a drone target outside its path', () => {
    const drones = startRound('normal', 1).drones.map((d, i) => (i === 1 ? { ...d, target: 2 } : d));
    expect(parseMessage(withState({ drones }))).toBeNull();
    const fractional = startRound('normal', 1).drones.map((d, i) => (i === 0 ? { ...d, target: 0.5 } : d));
    expect(parseMessage(withState({ drones: fractional }))).toBeNull();
  });
});

describe('parseMessage: list lengths', () => {
  it('rejects lists that are too long or too short', () => {
    const base = startRound('normal', 1);
    expect(parseMessage(withState({ cores: [...base.cores, false] }))).toBeNull();
    expect(parseMessage(withState({ cores: base.cores.slice(1) }))).toBeNull();
    expect(parseMessage(withState({ cores: [] }))).toBeNull();
    expect(parseMessage(withState({ drones: [...base.drones, base.drones[0]] }))).toBeNull();
    expect(parseMessage(withState({ drones: base.drones.slice(1) }))).toBeNull();
    expect(parseMessage(withState({ cores: new Array<boolean>(100000).fill(true) }))).toBeNull();
  });
});

describe('parseMessage: hostile objects', () => {
  it('ignores objects whose getters throw', () => {
    const hostile = {
      get type(): string {
        throw new Error('boom');
      },
    };
    expect(parseMessage(hostile)).toBeNull();
    const hostileState = snapshot({
      state: {
        get phase(): string {
          throw new Error('boom');
        },
      },
    });
    expect(parseMessage(hostileState)).toBeNull();
  });

  it('ignores a revoked proxy', () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(parseMessage(proxy)).toBeNull();
  });

  it('parseState returns null for non-objects', () => {
    expect(parseState(undefined)).toBeNull();
    expect(parseState(3)).toBeNull();
  });
});
