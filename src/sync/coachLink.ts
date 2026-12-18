// SPDX-License-Identifier: Apache-2.0
import { createCoachTracker, type CoachView } from './coachTracker';
import { PROTOCOL_VERSION, parseMessage } from './protocol';
import type { Transport } from './transport';

export interface CoachLink {
  /** What the coach should show at `now` (milliseconds). */
  view(now: number): CoachView;
  /** Stops listening and releases the transport. */
  dispose(): void;
}

/** Connects a transport to the coach logic. Asks for a snapshot right away when created. */
export function createCoachLink(
  transport: Transport,
  id: string,
  clock: () => number,
  timeoutMs?: number,
): CoachLink {
  const tracker = createCoachTracker(timeoutMs);
  const unsubscribe = transport.subscribe((data) => {
    const message = parseMessage(data);
    if (message !== null) tracker.handle(message, clock());
  });
  transport.post({ type: 'request', version: PROTOCOL_VERSION, sender: id });
  return {
    view: (now) => tracker.view(now),
    dispose: () => {
      unsubscribe();
      transport.close();
    },
  };
}
