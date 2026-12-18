// SPDX-License-Identifier: Apache-2.0

/** `?soak=1` runs this many game steps per time step. */
export const SOAK_SPEED = 20;

export interface FrameMeter {
  add(millis: number): void;
  /** Average of the last `size` values (0 when empty). */
  average(): number;
}

/** Rolling average of the last `size` frame times. */
export function createFrameMeter(size = 60): FrameMeter {
  const values: number[] = [];
  let next = 0;
  let sum = 0;
  return {
    add(millis) {
      if (!Number.isFinite(millis)) return;
      if (values.length < size) {
        values.push(millis);
        sum += millis;
      } else {
        sum += millis - (values[next] ?? 0);
        values[next] = millis;
        next = (next + 1) % size;
      }
    },
    average: () => (values.length === 0 ? 0 : sum / values.length),
  };
}
