// SPDX-License-Identifier: Apache-2.0
import type { InputState } from '../game';

export interface KeyboardInput {
  /** Returns the current input state. */
  read(): InputState;
  /** Removes all listeners. */
  dispose(): void;
}

const KEY_MAP: Readonly<Record<string, keyof InputState>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

export function createKeyboardInput(target: Window = window): KeyboardInput {
  const pressed = new Set<keyof InputState>();

  const onKeyDown = (e: KeyboardEvent): void => {
    const dir = KEY_MAP[e.key];
    if (dir === undefined) return;
    e.preventDefault();
    pressed.add(dir);
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    const dir = KEY_MAP[e.key];
    if (dir === undefined) return;
    pressed.delete(dir);
  };
  const release = (): void => pressed.clear();

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', release);

  return {
    read: () => ({
      left: pressed.has('left'),
      right: pressed.has('right'),
      up: pressed.has('up'),
      down: pressed.has('down'),
    }),
    dispose: () => {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', release);
      pressed.clear();
    },
  };
}
