// SPDX-License-Identifier: Apache-2.0
export { createCoachLink, type CoachLink } from './coachLink';
export { createCoachTracker, TRAIL_SECONDS, type CoachTracker, type CoachView } from './coachTracker';
export { createPlayerLink, type PlayerLink } from './playerLink';
export { parseMessage, PROTOCOL_VERSION, SILENCE_TIMEOUT_MS, type SyncMessage } from './protocol';
export { createBroadcastTransport, type Transport } from './transport';

/** Random identifier for this window; not used for anything but telling windows apart. */
export function createWindowId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
