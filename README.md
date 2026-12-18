# Shotcaller

A cooperative mini game for an esports booth: one player moves in a dark map and sees only a circle of light, while the coach sees the whole map in another window and guides by voice. *One sees. One moves. Talk.*
Today there is one playable round with the circle of light around the player, a coach window that mirrors the game live through `BroadcastChannel`, and a `split` mode that shows both views in one window.

## Getting started

```sh
npm ci
npm run dev
```

Press an arrow key on the title screen to start. Move with the arrow keys and collect the 3 cores in 75 seconds, avoiding the patrol drones: each hit costs 5 seconds.
After the round, press an arrow key again (or wait) to return to the title; a key held from the previous game never starts a new one.

## Roles

The role is chosen by the URL: `index.html?role=player|coach|split`. Without the parameter, or with an unknown value, the page is a `player`.

- **`player`** (default): plays the round and is the authority on the game state. It sends a snapshot of the state 30 times per second. On the title screen, the **Open coach window** button opens `?role=coach` in a popup; drag that window to the second screen, then click the player window to give it the keyboard back. If the browser blocks the popup, the page switches to `split` by itself.
- **`coach`**: has no game state of its own and draws the last snapshot received: the whole map without darkness, the drone routes, the player's trail of the last 3 seconds, the outline of the circle of light, timer, cores and score. If no snapshot arrives for 2 seconds (for example the player window is closed) it shows "Waiting for the player window…" and resumes by itself when a player window comes back. With two player windows open, the coach follows the first one it hears and changes only if that one is silent for 2 seconds. Several coach windows can be open at once.
- **`split`**: one window, the player view on the left and the coach view on the right, both drawn from the same local state without `BroadcastChannel`. Use it when there is only one screen, or for the judges.

Arrow keys go only to the window that has the keyboard focus and are never forwarded. A player window without focus shows "Click here to play"; a coach window that receives an arrow key says that the keyboard is on the coach window.

The windows must belong to the same browser (same profile): `BroadcastChannel` does not cross browsers or private windows. Keep the player window visible, because browsers pause animation in hidden tabs, which stops the game and the snapshots.

## Test and build

```sh
npm run typecheck
npm test
npm run build
```

The static build is written to `dist/` (`npm run preview` serves it).

## License

Apache-2.0, see [LICENSE](LICENSE).
