// SPDX-License-Identifier: Apache-2.0
import type { Role } from '../role';

export const COACH_WINDOW_NAME = 'shotcaller-coach';
export const COACH_BUTTON_LABEL = 'Open coach window';
export const COACH_INSTRUCTIONS =
  'Drag the coach window to the second screen, then click the player window.';

export interface CoachButton {
  /** Shows or hides the button and its instructions. */
  setVisible(visible: boolean): void;
  /** Removes the elements and the listener. */
  dispose(): void;
}

/** Same page with another `role`, keeping the rest of the URL. */
export function roleUrl(href: string, role: Role): string {
  const url = new URL(href);
  url.searchParams.set('role', role);
  url.hash = '';
  return url.toString();
}

/**
 * HTML overlay with a button that opens the coach in a popup. The popup is opened from the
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
    color: '#8a91a5',
    textAlign: 'center',
    padding: '0 16px',
  });
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = COACH_BUTTON_LABEL;
  Object.assign(button.style, {
    font: 'bold 18px system-ui, sans-serif',
    padding: '10px 22px',
    border: '2px solid #ffd34d',
    borderRadius: '8px',
    background: '#1b2133',
    color: '#ffd34d',
    cursor: 'pointer',
  });
  const hint = document.createElement('p');
  hint.textContent = COACH_INSTRUCTIONS;
  hint.style.margin = '0';
  box.append(button, hint);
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
  button.addEventListener('click', onClick);

  return {
    setVisible: (visible) => {
      box.style.display = visible ? 'flex' : 'none';
    },
    dispose: () => {
      button.removeEventListener('click', onClick);
      box.remove();
    },
  };
}
