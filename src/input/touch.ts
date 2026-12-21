// SPDX-License-Identifier: Apache-2.0
import type { InputState } from '../game';

export const DEAD_ZONE_PX = 18;
export const STICK_RADIUS_PX = 56;
export const TAP_MS = 250;

export interface TouchStick {
  /** Origin of the touch, in CSS pixels. */
  readonly ox: number;
  readonly oy: number;
  /** Knob position, within STICK_RADIUS_PX of the origin. */
  readonly x: number;
  readonly y: number;
}

export interface TouchInput {
  read(): InputState;
  /** True once after a quick touch that stayed in place. */
  takeTap(): boolean;
  stick(): TouchStick | null;
  dispose(): void;
}

const NONE: InputState = { left: false, right: false, up: false, down: false };

/** Eight-way direction of a drag; y points down. */
export function stickDirections(dx: number, dy: number, deadZone = DEAD_ZONE_PX): InputState {
  if (Math.hypot(dx, dy) < deadZone) return { ...NONE };
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const abs = Math.abs(angle);
  return {
    right: abs < 67.5,
    left: abs > 112.5,
    down: angle > 22.5 && angle < 157.5,
    up: angle > -157.5 && angle < -22.5,
  };
}

interface PointerLike extends Event {
  readonly pointerType: string;
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
}

interface Touch {
  id: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
  start: number;
  maxMove: number;
}

export function createTouchInput(
  target: EventTarget,
  now: () => number = () => performance.now(),
  onTap: (() => void) | null = null,
): TouchInput {
  let touch: Touch | null = null;
  let tap = false;

  const accepts = (e: PointerLike): boolean => e.pointerType === 'touch' || e.pointerType === 'pen';

  const onDown = (event: Event): void => {
    const e = event as PointerLike;
    if (!accepts(e)) return;
    e.preventDefault();
    if (touch !== null) return;
    touch = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY, start: now(), maxMove: 0 };
  };
  const onMove = (event: Event): void => {
    const e = event as PointerLike;
    if (!accepts(e) || touch === null || e.pointerId !== touch.id) return;
    e.preventDefault();
    touch.x = e.clientX;
    touch.y = e.clientY;
    touch.maxMove = Math.max(touch.maxMove, Math.hypot(touch.x - touch.ox, touch.y - touch.oy));
  };
  const onUp = (event: Event): void => {
    const e = event as PointerLike;
    if (!accepts(e) || touch === null || e.pointerId !== touch.id) return;
    e.preventDefault();
    if (e.type === 'pointerup') touch.maxMove = Math.max(touch.maxMove, Math.hypot(e.clientX - touch.ox, e.clientY - touch.oy));
    if (e.type === 'pointerup' && now() - touch.start < TAP_MS && touch.maxMove < DEAD_ZONE_PX) {
      tap = true;
      onTap?.();
    }
    touch = null;
  };

  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onUp);

  return {
    read: () => (touch === null ? { ...NONE } : stickDirections(touch.x - touch.ox, touch.y - touch.oy)),
    takeTap: () => {
      const was = tap;
      tap = false;
      return was;
    },
    stick: () => {
      if (touch === null) return null;
      const dx = touch.x - touch.ox;
      const dy = touch.y - touch.oy;
      const length = Math.hypot(dx, dy);
      const k = length > STICK_RADIUS_PX ? STICK_RADIUS_PX / length : 1;
      return { ox: touch.ox, oy: touch.oy, x: touch.ox + dx * k, y: touch.oy + dy * k };
    },
    dispose: () => {
      target.removeEventListener('pointerdown', onDown);
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      touch = null;
      tap = false;
    },
  };
}
