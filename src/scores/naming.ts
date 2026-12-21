// SPDX-License-Identifier: Apache-2.0
import { MAX_NAME_LENGTH, SKIPPED_NAME, cleanName, type Mode } from './score';

/** Seconds without a key after which what is typed gets saved. */
export const NAMING_IDLE_SECONDS = 30;
/** Seconds the position ("#3 today") stays on screen after saving. */
export const NAMING_RESULT_SECONDS = 3;

export type NamingStage = 'player' | 'coach' | 'saved';

/** State of the name entry. Pure: time only comes from the `dt` passed to `tickNaming`. */
export interface NamingState {
  readonly mode: Mode;
  readonly stage: NamingStage;
  /** Text typed in the current field. */
  readonly text: string;
  readonly player: string;
  readonly coach: string;
  /** Seconds since the last key (or since saving, once `saved`). */
  readonly idle: number;
}

export function createNaming(mode: Mode): NamingState {
  return { mode, stage: 'player', text: '', player: '', coach: '', idle: 0 };
}

/** The character a key adds, or null: only letters, digits, space and hyphen, in capitals. */
export function typedChar(key: string): string | null {
  if (key.length !== 1) return null;
  const upper = key.toUpperCase();
  return /^[A-Z0-9 -]$/.test(upper) ? upper : null;
}

/** Text typed in the phone keyboard field: allowed characters only, in capitals, cut to the maximum length. */
export function namingText(state: NamingState, value: string): NamingState {
  if (state.stage === 'saved') return state;
  const kept = Array.from(value)
    .map(typedChar)
    .filter((ch): ch is string => ch !== null)
    .join('')
    .slice(0, MAX_NAME_LENGTH);
  return { ...state, text: kept, idle: 0 };
}

/** Closes the current field with `name` and moves on; saves after the last one. */
function commit(state: NamingState, name: string): NamingState {
  if (state.stage === 'player') {
    if (state.mode === 'duo') return { ...state, stage: 'coach', player: name, text: '', idle: 0 };
    return { ...state, stage: 'saved', player: name, coach: '', text: '', idle: 0 };
  }
  return { ...state, stage: 'saved', coach: name, text: '', idle: 0 };
}

/** Applies a key press. Unknown keys are ignored but still count as activity; a held Enter or Esc does nothing. */
export function namingKey(state: NamingState, key: string, repeat: boolean = false): NamingState {
  if (state.stage === 'saved') return state;
  if (repeat && (key === 'Enter' || key === 'Escape')) return state;
  if (key === 'Enter') return commit(state, cleanName(state.text));
  if (key === 'Escape') return commit(state, SKIPPED_NAME);
  if (key === 'Backspace') return { ...state, text: state.text.slice(0, -1), idle: 0 };
  const char = typedChar(key);
  if (char === null || state.text.length >= MAX_NAME_LENGTH) return { ...state, idle: 0 };
  return { ...state, text: state.text + char, idle: 0 };
}

/** Advances the clock. After the idle timeout everything missing is saved: the typed text, `???` for the rest. */
export function tickNaming(state: NamingState, dt: number): NamingState {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const idle = state.idle + safeDt;
  if (state.stage === 'saved') return { ...state, idle };
  if (idle < NAMING_IDLE_SECONDS) return { ...state, idle };
  const first = commit(state, cleanName(state.text));
  return first.stage === 'coach' ? commit(first, SKIPPED_NAME) : first;
}

/** True once the names are saved and the position has been shown long enough. */
export function namingFinished(state: NamingState): boolean {
  return state.stage === 'saved' && state.idle >= NAMING_RESULT_SECONDS;
}
