// SPDX-License-Identifier: Apache-2.0
import { coresTaken, type GameState } from '../game';
import { selectCount } from '../render/draw';

export type SoundId = 'core' | 'hit' | 'tick' | 'move' | 'start' | 'win' | 'over';

/** The sounds to play for the step from `prev` to `next`, in a fixed order. */
export function soundEvents(prev: GameState, next: GameState): SoundId[] {
  const ids: SoundId[] = [];
  if (prev.phase !== 'playing' && next.phase === 'playing') ids.push('start');
  const levelChanged = prev.level !== next.level;
  if (prev.phase === 'select' && next.phase === 'select' && levelChanged) ids.push('move');
  if (next.phase === 'select' && !levelChanged && (prev.phase !== 'select' || selectCount(prev) !== selectCount(next))) {
    ids.push('tick');
  }
  if (prev.phase === 'playing') {
    if (coresTaken(next) > coresTaken(prev)) ids.push('core');
    if (next.hits > prev.hits) ids.push('hit');
    if (next.phase === 'end') ids.push(next.cores.every(Boolean) ? 'win' : 'over');
  }
  return ids;
}
