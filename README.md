# Shotcaller

A cooperative mini game for an esports booth: one player moves in a dark map and sees only a circle of light, while the coach sees the whole map in another window and guides by voice. *One sees. One moves. Talk.*
Today there are four levels on a new generated map every game, with the circle of light around the player, a coach window that mirrors the game live through `BroadcastChannel`, a `split` mode that shows both views in one window, a `solo` mode where an automatic caller plays the coach, a demo that plays by itself on the title screen, and a leaderboard with names, saved in the browser and shown in a `board` window.

Play online: https://matteopratesi.github.io/shotcaller/ (published from `main` with GitHub Actions).

## Getting started

```sh
npm ci
npm run dev
```

Press an arrow key on the title screen to open the level choice. Move with the arrow keys and collect the 3 cores before the time runs out, avoiding the patrol drones: each hit costs 5 seconds (at Death mode one hit ends the round).
After the round, press an arrow key again (or wait) to return to the title, where the level is back to Normal; a key held from the previous game never starts anything.

## Controls

- **Keyboard:** the arrow keys, as described above. In the names screen, Enter confirms and Esc skips.
- **Gamepad:** the d-pad or the left stick moves. `A` counts as an arrow key on the title, in the level choice and at the end of a game; in the names screen `A` confirms and `B` skips.
- **Touch:** put a finger down and drag to move. Outside the game a tap counts as an arrow key, and in the names screen it confirms. The mouse does not move.

## Levels

| Level | Light radius | Drones | Drone speed | Time | Max hits |
| --- | --- | --- | --- | --- | --- |
| Easy | 160 | 2 | 110 | 90 s | no limit |
| Normal | 130 | 3 | 140 | 75 s | no limit |
| Hard | 110 | 4 | 170 | 75 s | no limit |
| Death mode | 95 | 4 | 190 | 75 s | 1 |

Light radius and speed are in map units (the map is 1600×900; the player moves at 240 per second). Below the limit a hit costs 5 seconds; at Death mode one hit closes the round.

### Choosing the level

The first arrow key on the title opens the choice, at Normal. Up and down move through the list (no wrap: up goes towards Easy, down towards Death mode), and every press moves one level; the map changes with it. Right or left start the round at once; with no key the round starts after 5 seconds. The title demo always plays at Normal, after 20 seconds on the title; it never starts during the choice. The coach window shows the same list and the countdown.

## Roles

The role is chosen by the URL: `index.html?role=player|coach|split|solo|board`. Without the parameter, or with an unknown value, the page is a `player`.

- **`player`** (default): plays the round and is the authority on the game state. It sends a snapshot of the state 30 times per second. On the title screen, the **Open coach window** button opens `?role=coach` in a popup; drag that window to the second screen, then click the player window to give it the keyboard back. If the browser blocks the popup, the page switches to `split` by itself.
- **`coach`**: has no game state of its own and draws the last snapshot received: the whole map without darkness, the drone routes, the player's trail of the last 3 seconds, the outline of the circle of light, timer, cores and score. If no snapshot arrives for 2 seconds (for example the player window is closed) it shows "Waiting for the player window…" and resumes by itself when a player window comes back. With two player windows open, the coach follows the first one it hears and changes only if that one is silent for 2 seconds. Several coach windows can be open at once.
- **`solo`**: one window and no coach, for a player who is alone. See [Solo mode](docs/DETAILS.md#solo-mode).
- **`board`**: the leaderboard for a third screen. See [Leaderboard](docs/DETAILS.md#names-and-leaderboard).
- **`split`**: one window, the player view on the left and the coach view on the right, both drawn from the same local state without `BroadcastChannel`. Use it when there is only one screen, or for the judges.

Arrow keys go only to the window that has the keyboard focus and are never forwarded. A player window without focus shows "Click here to play"; a coach window that receives an arrow key says that the keyboard is on the coach window.

The windows must belong to the same browser (same profile): `BroadcastChannel` does not cross browsers or private windows. Keep the player window visible, because browsers pause animation in hidden tabs, which stops the game and the snapshots.

## Accessibility

- Texts have a contrast of at least 4.5:1 on the background; walls, drones, cores and the player have at least 3:1. The tests check this.
- Drones, cores and the player are also told apart by shape: a red disc with a dark X, a diamond, a square.
- The player never blinks: while invulnerable it is semi-transparent with an outline.
- With the system "reduce motion" preference, the naming cursor does not blink.

## Sound

The sounds are synthesized in the browser: there are no audio files. They play when a core is taken, on a hit, on each tick of the level-choice countdown, when the level changes, when a round starts, and when a round ends, won or out of time. They play only in the window that plays, and never during the demo. **M** turns them on and off (not while the names are being typed). The sound starts after the first key press, click or tap: browsers do not let a gamepad button start it. The choice stays in the browser.

## Test and build

```sh
npm run typecheck
npm test
npm run soak
npm run build
```

`npm test` includes 5 bot games played with the pure `step`; `npm run soak` also runs the checks on 200 generated maps per level with the bot alone and on 20 maps per level for each style of fake player, and takes about 1.5 minutes (76 s measured). It sets an environment variable, so it needs a POSIX shell.

Pull requests run typecheck, tests and build (`CI`).

The static build is written to `dist/` (`npm run preview` serves it).

## License

Apache-2.0, see [LICENSE](LICENSE).
