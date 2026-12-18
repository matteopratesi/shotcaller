// SPDX-License-Identifier: Apache-2.0

export interface Vec {
  readonly x: number;
  readonly y: number;
}

/** Axis-aligned rectangle: top-left corner plus size. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Distance from a point to a rectangle (0 when the point is inside). */
export function distanceToRect(px: number, py: number, rect: Rect): number {
  const dx = Math.max(rect.x - px, 0, px - (rect.x + rect.w));
  const dy = Math.max(rect.y - py, 0, py - (rect.y + rect.h));
  return Math.hypot(dx, dy);
}

/** True when a circle and a rectangle overlap (touching does not count). */
export function circleOverlapsRect(cx: number, cy: number, radius: number, rect: Rect): boolean {
  return distanceToRect(cx, cy, rect) < radius;
}

/** True when a square centered on (cx, cy) overlaps a rectangle (touching does not count). */
export function squareOverlapsRect(cx: number, cy: number, size: number, rect: Rect): boolean {
  const half = size / 2;
  return (
    cx - half < rect.x + rect.w &&
    cx + half > rect.x &&
    cy - half < rect.y + rect.h &&
    cy + half > rect.y
  );
}

/** True when a circle touches or overlaps a centered square. */
export function circleTouchesSquare(
  cx: number,
  cy: number,
  radius: number,
  sx: number,
  sy: number,
  size: number,
): boolean {
  const half = size / 2;
  return distanceToRect(cx, cy, { x: sx - half, y: sy - half, w: size, h: size }) <= radius;
}
