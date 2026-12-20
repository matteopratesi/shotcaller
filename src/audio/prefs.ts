// SPDX-License-Identifier: Apache-2.0
import type { KeyValueStorage } from '../scores';

export const SOUND_KEY = 'shotcaller-sound-v1';

/** Sound is on unless the saved value is `'off'`. */
export function loadSoundOn(storage: KeyValueStorage | null): boolean {
  if (storage === null) return true;
  try {
    return storage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveSoundOn(storage: KeyValueStorage | null, on: boolean): void {
  if (storage === null) return;
  try {
    storage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    // The choice just is not remembered.
  }
}
