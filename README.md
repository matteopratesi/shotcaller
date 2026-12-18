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

Open `index.html?role=solo`, or press **Play solo** on the title of the player window (next to **Open coach window**). During the round the window is split in two. On the left is the player's view, the dark map with the circle of light, with nothing drawn over it. On the right is a fixed panel, 22% of the window wide and never narrower than 220 CSS pixels, with a thin line between it and the map. From the top it shows a small `SOLO` label, the timer, the cores taken, and in the middle what the automatic caller says: `LEFT`, `RIGHT`, `UP` or `DOWN` with an arrow, `WAIT` when a drone is about to cross the way (a direction away from the drone, shown at once, when waiting would not be enough), `GO` when the danger has passed. In the demo the bottom of the panel reads "DEMO" and "Press an arrow key to play". Each direction stays on screen at least 0.8 seconds, and `WAIT` shows at once. The title and the end screen use the whole window. The caller knows only what a coach would see (the game state), and the end screen says that it was a solo game.

## Demo

On the title screen of the `player`, `solo` and `split` roles, after 20 seconds without any key, a bot plays a real round: the screen shows "DEMO" and "Press an arrow key to play". An arrow key stops the demo and goes back to the title; to play, release the key and press it again. When the round ends the usual end screen follows, then the title, and after another 20 seconds a new demo. A coach window shows the demo like any other game.

## The bot

`src/bot/` is pure and deterministic like `src/game/`: no DOM, clock or random numbers, and what it remembers between two steps is an object passed in and returned. The map becomes a grid of 10-unit cells; a cell is free when the player square, plus 3 units of margin, touches no wall. Each cell costs more the closer it is to a wall (a distance to the walls computed once for the map; a cell right against a wall costs 7 times a plain step, and the extra cost fades out at 100 units), and a little more near the patrol lines of the drones. One Dijkstra search from all cores still to take, over the free cells, gives the cost to the closest one (by path, not as the crow flies); the route descends that field from the player's cell. It runs through the middle of corridors and takes the way a person finds obvious. It costs one pass over at most 14,400 cells and runs when the player strays from the route (at most 6 times per second), or at once when the target core is taken. The bot follows that route cell by cell and the caller takes its words from the same route. The words come from straight legs: from each point the leg is stretched as far as the player square, with a margin, goes through without touching a wall (the leg may drift sideways by up to 50 units from the direction of its word), and a leg shorter than about 80 units is joined to its neighbor when it can be. The caller says a turn only when the road really turns. As long as the player gets closer to the core (the length of the way to it is read from a distance field), the caller does not correct it and the word does not change, even if the player is crooked or off the line of the leg. The word changes in three cases only: (a) the player enters the corner zone, about 60 units from the end of the leg (a little more for a slow player: the caller measures how long the player takes to follow a word), or passes it, and the caller says the direction of the next leg; (b) for about 0.7 seconds the player does not get closer, for instance because it presses against a wall, and the caller says the direction that frees it; (c) the player is more than about 100 units from the route, the route is recomputed from where it stands, and the caller says the direction of the first new leg. A direction stays on screen at least 0.8 seconds and is not turned into its opposite within 1.5 seconds, except when the player is stuck. A word replaced by a newer one never shows up late: there is no queue. The caller says `WAIT` at once when, following its patrol, a drone gets near the stretch of legs the player will cover in the next 2 seconds (plus the reaction time it has measured), so the warning comes before the drone is in the player's light; the danger distance is about 15 units wider than before. When waiting is not enough, because a drone on its patrol reaches the spot where the player stands within about 1.2 seconds, the caller says an escape: one of the four directions free of walls, the one that keeps the player furthest from the drones after walking for 1 second. An escape ignores the minimum times and the ban on reversing, and when it is over the caller says `GO` or the direction of the route as usual. `GO` still comes when the danger has passed.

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
