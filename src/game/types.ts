// SPDX-License-Identifier: Apache-2.0

/** Abstract movement intent, independent of any input device. */
export interface InputState {
  readonly left: boolean;
  readonly right: boolean;
  readonly up: boolean;
  readonly down: boolean;
}

export interface GameState {
  readonly x: number;
  readonly y: number;
}

export const NO_INPUT: InputState = { left: false, right: false, up: false, down: false };
