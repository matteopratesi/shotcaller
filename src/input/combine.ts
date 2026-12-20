// SPDX-License-Identifier: Apache-2.0
import type { InputState } from '../game';

/** ORs the inputs field by field. With no inputs, nothing is pressed. */
export function combineInputs(...inputs: readonly InputState[]): InputState {
  return {
    left: inputs.some((i) => i.left),
    right: inputs.some((i) => i.right),
    up: inputs.some((i) => i.up),
    down: inputs.some((i) => i.down),
  };
}
