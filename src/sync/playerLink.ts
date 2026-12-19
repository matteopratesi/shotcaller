// SPDX-License-Identifier: Apache-2.0
import type { GameState } from '../game';
import { PROTOCOL_VERSION, SNAPSHOT_EVERY_STEPS, parseMessage, toWireState, type WireSnapshotMessage } from './protocol';
import type { Transport } from './transport';

export interface PlayerLink {
  /** Call once per game step with the state after the step; sends a snapshot every other step. */
  publish(state: GameState): void;
  /** Stops listening and releases the transport. */
  dispose(): void;
}

/** The player window is the authority: it only sends snapshots and answers requests. */
export function createPlayerLink(transport: Transport, id: string): PlayerLink {
  let seq = 0;
  let steps = 0;
  let latest: GameState | null = null;

  const send = (state: GameState): void => {
    const message: WireSnapshotMessage = { type: 'snapshot', version: PROTOCOL_VERSION, sender: id, seq, state: toWireState(state) };
    transport.post(message);
    seq += 1;
  };

  const unsubscribe = transport.subscribe((data) => {
    const message = parseMessage(data);
    if (message?.type === 'request' && latest !== null) send(latest);
  });

  return {
    publish: (state) => {
      latest = state;
      if (steps % SNAPSHOT_EVERY_STEPS === 0) send(state);
      steps += 1;
    },
    dispose: () => {
      unsubscribe();
      transport.close();
    },
  };
}
