// SPDX-License-Identifier: Apache-2.0
import { CHANNEL_NAME } from './protocol';

/** Minimal message transport between windows; the real one is a BroadcastChannel. */
export interface Transport {
  /** Sends a message to every other window. */
  post(message: unknown): void;
  /** Registers a receiver of raw (unvalidated) messages; returns the function that removes it. */
  subscribe(listener: (data: unknown) => void): () => void;
  /** Releases the underlying channel. */
  close(): void;
}

/** Transport over a BroadcastChannel; messages are delivered to other windows of the same browser only. */
export function createBroadcastTransport(name: string = CHANNEL_NAME): Transport {
  const channel = new BroadcastChannel(name);
  const listeners = new Set<(event: MessageEvent<unknown>) => void>();
  return {
    post: (message) => {
      try {
        channel.postMessage(message);
      } catch {
        // A closed channel or an unclonable message must never break the game.
      }
    },
    subscribe: (listener) => {
      const onMessage = (event: MessageEvent<unknown>): void => listener(event.data);
      listeners.add(onMessage);
      channel.addEventListener('message', onMessage);
      return () => {
        listeners.delete(onMessage);
        channel.removeEventListener('message', onMessage);
      };
    },
    close: () => {
      for (const onMessage of listeners) channel.removeEventListener('message', onMessage);
      listeners.clear();
      channel.close();
    },
  };
}
