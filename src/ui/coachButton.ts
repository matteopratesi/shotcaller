// SPDX-License-Identifier: Apache-2.0
import { COLORS } from '../render/palette';
import type { Role } from '../role';

export const COACH_WINDOW_NAME = 'shotcaller-coach';
export const COACH_BUTTON_LABEL = 'Open coach window';
export const SOLO_BUTTON_LABEL = 'Play solo';
export const BOARD_BUTTON_LABEL = 'Open leaderboard';
export const BOARD_WINDOW_NAME = 'shotcaller-board';
export const BOARD_BLOCKED =
  'The popup was blocked. Open the same address with ?role=board in another window by hand.';
export const COACH_INSTRUCTIONS =
  'Drag the coach window to the second screen, then click the player window.';

export interface CoachButton {
  /** Shows or hides the button and its instructions. */
  setVisible(visible: boolean): void;
  /** Removes the elements and the listener. */
  dispose(): void;
}

/** Same page with another `role`, without `edit` or the anchor, keeping the other parameters. */
export function roleUrl(href: string, role: Role): string {
  const url = new URL(href);
  url.searchParams.set('role', role);
  url.searchParams.delete('edit');
  url.hash = '';
  return url.toString();
}

function styleButton(button: HTMLButtonElement): void {
  button.type = 'button';
  Object.assign(button.style, {
    font: 'bold 18px system-ui, sans-serif',
    padding: '10px 22px',
    border: `2px solid ${COLORS.player}`,
    borderRadius: '8px',
    background: COLORS.floor,
    color: COLORS.player,
    cursor: 'pointer',
  });
}

/**
 * HTML overlay with a button that opens the coach in a popup, one that starts a solo game and one that opens the leaderboard. The popup is opened from the
 * click itself (a user gesture); if the browser blocks it, the page switches to split mode.
 */
export function createCoachButton(parent: HTMLElement = document.body): CoachButton {
  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed',
    left: '0',
    right: '0',
    bottom: '8%',
    display: 'none',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '10px',
    font: '16px system-ui, sans-serif',
    color: COLORS.textSoft,
    textAlign: 'center',
    padding: '0 16px',
  });
  const row = document.createElement('div');
  Object.assign(row.style, { display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' });
  const button = document.createElement('button');
  button.textContent = COACH_BUTTON_LABEL;
  styleButton(button);
  const soloButton = document.createElement('button');
  soloButton.textContent = SOLO_BUTTON_LABEL;
  styleButton(soloButton);
  const boardButton = document.createElement('button');
  boardButton.textContent = BOARD_BUTTON_LABEL;
  styleButton(boardButton);
  row.append(button, soloButton, boardButton);
  const hint = document.createElement('p');
  hint.textContent = COACH_INSTRUCTIONS;
  hint.style.margin = '0';
  const blocked = document.createElement('p');
  blocked.textContent = BOARD_BLOCKED;
  Object.assign(blocked.style, { margin: '0', color: COLORS.drone, display: 'none' });
  box.append(row, hint, blocked);
  parent.append(box);

  const onClick = (): void => {
    const popup = window.open(
      roleUrl(window.location.href, 'coach'),
      COACH_WINDOW_NAME,
      'popup=yes,width=1100,height=680',
    );
    if (popup === null || popup.closed) {
      window.location.assign(roleUrl(window.location.href, 'split'));
    }
  };
  const onSolo = (): void => {
    window.location.assign(roleUrl(window.location.href, 'solo'));
  };
  const onBoard = (): void => {
    const popup = window.open(
      roleUrl(window.location.href, 'board'),
      BOARD_WINDOW_NAME,
      'popup=yes,width=1280,height=720',
    );
    blocked.style.display = popup === null || popup.closed ? 'block' : 'none';
  };
  button.addEventListener('click', onClick);
  boardButton.addEventListener('click', onBoard);
  soloButton.addEventListener('click', onSolo);

  return {
    setVisible: (visible) => {
      box.style.display = visible ? 'flex' : 'none';
      if (!visible) blocked.style.display = 'none';
    },
    dispose: () => {
      button.removeEventListener('click', onClick);
      soloButton.removeEventListener('click', onSolo);
      boardButton.removeEventListener('click', onBoard);
      box.remove();
    },
  };
}
