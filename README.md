# Shotcaller

A cooperative mini game for an esports booth: one player moves in a dark map and sees only a circle of light, while the coach sees the whole map in another window and guides by voice. *One sees. One moves. Talk.*
Today there is one playable round with the circle of light around the player, a coach window that mirrors the game live through `BroadcastChannel`, a `split` mode that shows both views in one window, a `solo` mode where an automatic caller plays the coach, and a demo that plays by itself on the title screen.

## Getting started

```sh
npm ci
npm run dev
```

Press an arrow key on the title screen to start. Move with the arrow keys and collect the 3 cores in 75 seconds, avoiding the patrol drones: each hit costs 5 seconds.
After the round, press an arrow key again (or wait) to return to the title; a key held from the previous game never starts a new one.

## Roles

The role is chosen by the URL: `index.html?role=player|coach|split|solo`. Without the parameter, or with an unknown value, the page is a `player`.

- **`player`** (default): plays the round and is the authority on the game state. It sends a snapshot of the state 30 times per second. On the title screen, the **Open coach window** button opens `?role=coach` in a popup; drag that window to the second screen, then click the player window to give it the keyboard back. If the browser blocks the popup, the page switches to `split` by itself.
- **`coach`**: has no game state of its own and draws the last snapshot received: the whole map without darkness, the drone routes, the player's trail of the last 3 seconds, the outline of the circle of light, timer, cores and score. If no snapshot arrives for 2 seconds (for example the player window is closed) it shows "Waiting for the player window…" and resumes by itself when a player window comes back. With two player windows open, the coach follows the first one it hears and changes only if that one is silent for 2 seconds. Several coach windows can be open at once.
- **`solo`**: one window and no coach, for a player who is alone. See [Solo mode](#solo-mode).
- **`split`**: one window, the player view on the left and the coach view on the right, both drawn from the same local state without `BroadcastChannel`. Use it when there is only one screen, or for the judges.

Arrow keys go only to the window that has the keyboard focus and are never forwarded. A player window without focus shows "Click here to play"; a coach window that receives an arrow key says that the keyboard is on the coach window.

The windows must belong to the same browser (same profile): `BroadcastChannel` does not cross browsers or private windows. Keep the player window visible, because browsers pause animation in hidden tabs, which stops the game and the snapshots.

## Solo mode

Open `index.html?role=solo`, or press **Play solo** on the title of the player window (next to **Open coach window**). During the round the window is split in two. On the left is the player's view, the dark map with the circle of light, with nothing drawn over it. On the right is a fixed panel, 22% of the window wide and never narrower than 220 CSS pixels, with a thin line between it and the map. From the top it shows a small `SOLO` label, the timer, the cores taken, and in the middle what the automatic caller says: `LEFT`, `RIGHT`, `UP` or `DOWN` with an arrow, `WAIT` when a drone is about to cross the way, `GO` when the danger has passed. In the demo the bottom of the panel reads "DEMO" and "Press an arrow key to play". Each word stays on screen at least half a second. The title and the end screen use the whole window. The caller knows only what a coach would see (the game state), and the end screen says that it was a solo game.

## Demo

On the title screen of the `player`, `solo` and `split` roles, after 20 seconds without any key, a bot plays a real round: the screen shows "DEMO" and "Press an arrow key to play". An arrow key stops the demo and goes back to the title; to play, release the key and press it again. When the round ends the usual end screen follows, then the title, and after another 20 seconds a new demo. A coach window shows the demo like any other game.

## The bot

`src/bot/` is pure and deterministic like `src/game/`: no DOM, clock or random numbers, and what it remembers between two steps is an object passed in and returned. The map becomes a grid of 10-unit cells; a cell is free when the player square, plus 3 units of margin, touches no wall. One breadth-first search from all cores still to take, over the free cells, gives the length of the path to the closest one (by path, not as the crow flies); the route descends that distance field from the player's cell, going straight when it can. It costs one pass over at most 14,400 cells and runs when the player strays from the route (at most 6 times per second), or at once when the target core is taken. The caller does not read the route cell by cell. The route is simplified into straight legs: steps in the same direction are merged and small zigzags (a detour of up to 30 units between two parallel stretches) are removed whenever the player square can go straight without touching a wall. The word is the direction of the current leg. It changes only when the player gets within about 30 units of the end of the leg, or passes it. A sideways offset of up to about 40 units does not change the word, as long as the player can still reach the end of the leg in a straight line; if it can not, the caller says the correction (the sideways direction back to the line). The caller also looks 0.3 seconds ahead, along the way the player is moving, as a coach does. If the player strays further than that, the route is recomputed from where it stands, at most 6 times per second; the bot itself can keep following the precise cell route. A direction never flips to its opposite within 1 second, unless the player is past the end of the leg. The caller says `WAIT` when, following its patrol, a drone gets near the stretch of legs the player will cover in the next second.

## Endless run

`?soak=1` (roles `player` and `solo` only) plays the demo again and again, 20 times faster (more steps per frame). A box shows the games played, the average time per frame over the last 60 frames and, if the browser exposes it, the JS memory in use. Without `?soak=1` nothing changes.

## Test and build

```sh
npm run typecheck
npm test
npm run soak
npm run build
```

`npm test` includes 5 bot games played with the pure `step`; `npm run soak` plays 200 and prints the average number of cores and the total time (it sets an environment variable, so it needs a POSIX shell).

The static build is written to `dist/` (`npm run preview` serves it).

## License

Apache-2.0, see [LICENSE](LICENSE).
