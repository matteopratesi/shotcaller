// SPDX-License-Identifier: Apache-2.0
import type { InputState } from '../game';

export interface GamepadLike {
  readonly connected: boolean;
  readonly buttons: readonly { readonly pressed: boolean }[];
  readonly axes: readonly number[];
}

export type PadAction = 'confirm' | 'skip';
type GetPads = () => readonly (GamepadLike | null)[];

export const STICK_THRESHOLD = 0.5;

const BUTTON_CONFIRM = 0;
const BUTTON_SKIP = 1;
const BUTTON_UP = 12;
const BUTTON_DOWN = 13;
const BUTTON_LEFT = 14;
const BUTTON_RIGHT = 15;

export interface GamepadInput {
  /** Returns the current direction state. */
  read(): InputState;
  /** Returns the action started since the previous call, if any. */
  takeAction(): PadAction | null;
}

const held = (pad: GamepadLike, index: number): boolean => pad.buttons[index]?.pressed === true;
const axis = (pad: GamepadLike, index: number): number => pad.axes[index] ?? 0;

/** ORs the d-pad and the left stick of every connected pad. */
export function padDirections(pads: readonly (GamepadLike | null)[]): InputState {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  for (const pad of pads) {
    if (pad === null || !pad.connected) continue;
    up ||= held(pad, BUTTON_UP) || axis(pad, 1) < -STICK_THRESHOLD;
    down ||= held(pad, BUTTON_DOWN) || axis(pad, 1) > STICK_THRESHOLD;
    left ||= held(pad, BUTTON_LEFT) || axis(pad, 0) < -STICK_THRESHOLD;
    right ||= held(pad, BUTTON_RIGHT) || axis(pad, 0) > STICK_THRESHOLD;
  }
  return { left, right, up, down };
}

function browserPads(): readonly (GamepadLike | null)[] {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      return Array.from(navigator.getGamepads());
    }
  } catch {
    // Fall through to no pads.
  }
  return [];
}

export function createGamepadInput(getPads: GetPads = browserPads): GamepadInput {
  let wasConfirm = false;
  let wasSkip = false;
  return {
    read: () => padDirections(getPads()),
    takeAction: () => {
      const pads = getPads().filter((p): p is GamepadLike => p !== null && p.connected);
      const confirm = pads.some((p) => held(p, BUTTON_CONFIRM));
      const skip = pads.some((p) => held(p, BUTTON_SKIP));
      const action: PadAction | null = confirm && !wasConfirm ? 'confirm' : skip && !wasSkip ? 'skip' : null;
      wasConfirm = confirm;
      wasSkip = skip;
      return action;
    },
  };
}
