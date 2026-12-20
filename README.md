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

## Maps

Every game has a new map, generated from a seed: rooms on an 8×4 grid, doors that always connect them, three cores in room corners and straight patrols for the drones. The seed and the level fully decide the map. The coach receives the level and the seed, not the map, and builds the same one. The `?seed=N` parameter of the player sets the seed of the first game; the next ones follow from it.

## Roles

The role is chosen by the URL: `index.html?role=player|coach|split|solo|board`. Without the parameter, or with an unknown value, the page is a `player`.

- **`player`** (default): plays the round and is the authority on the game state. It sends a snapshot of the state 30 times per second. On the title screen, the **Open coach window** button opens `?role=coach` in a popup; drag that window to the second screen, then click the player window to give it the keyboard back. If the browser blocks the popup, the page switches to `split` by itself.
- **`coach`**: has no game state of its own and draws the last snapshot received: the whole map without darkness, the drone routes, the player's trail of the last 3 seconds, the outline of the circle of light, timer, cores and score. If no snapshot arrives for 2 seconds (for example the player window is closed) it shows "Waiting for the player window…" and resumes by itself when a player window comes back. With two player windows open, the coach follows the first one it hears and changes only if that one is silent for 2 seconds. Several coach windows can be open at once.
- **`solo`**: one window and no coach, for a player who is alone. See [Solo mode](#solo-mode).
- **`board`**: the leaderboard for a third screen. See [Leaderboard](#names-and-leaderboard).
- **`split`**: one window, the player view on the left and the coach view on the right, both drawn from the same local state without `BroadcastChannel`. Use it when there is only one screen, or for the judges.

Arrow keys go only to the window that has the keyboard focus and are never forwarded. A player window without focus shows "Click here to play"; a coach window that receives an arrow key says that the keyboard is on the coach window.

The windows must belong to the same browser (same profile): `BroadcastChannel` does not cross browsers or private windows. Keep the player window visible, because browsers pause animation in hidden tabs, which stops the game and the snapshots.

## Solo mode

Open `index.html?role=solo`, or press **Play solo** on the title of the player window (next to **Open coach window**). During the round the window is split in two. On the left is the player's view, the dark map with the circle of light, with nothing drawn over it. On the right is a fixed panel, 22% of the window wide, at least 220 CSS pixels as long as that does not exceed half of the window, and never wider than half of the window (so the map stays visible in a narrow window), with a thin line between it and the map. From the top it shows a small `SOLO` label, the timer, the cores taken, and in the middle what the automatic caller says: `LEFT`, `RIGHT`, `UP` or `DOWN` with an arrow, `WAIT` at the last place where stopping is still safe before a drone crosses the way (a direction away from the drone, shown at once, only when stopping is not enough), `GO` when the way is free again. In the demo the bottom of the panel reads "DEMO" and "Press an arrow key or tap to play". Each direction stays on screen at least 0.8 seconds, and `WAIT` shows at once. The title and the end screen use the whole window. The caller knows only what a coach would see (the game state), and the end screen says that it was a solo game.

## Names and leaderboard

After a real game (not the demo, not the endless run) with more than 0 points that enters today's top 10 of its mode and level, the end screen is followed by the name entry in the player window: first **PLAYER NAME**, then **COACH NAME** (solo asks only the first). Type letters, digits, space and hyphen (capitals, at most 10 characters); Backspace deletes, Enter confirms, Esc skips and saves `???`. Arrow keys do nothing there and the screen does not return to the title by itself. After 30 seconds without a key what is typed is saved (an empty name becomes `???`). Then the place ("#3 today") is shown for 3 seconds and the title comes back clean: no trail, no half-typed names, no notices. The coach window shows the summary of the game and "Type your names on the player keyboard". The demo restarts after 20 seconds of title, as before. A game with 0 points, or one that does not enter the top 10, saves nothing and asks nothing.

### The board window

Open `index.html?role=board`, or press **Open leaderboard** on the title of the player window (if the browser blocks the popup, a line says to open `?role=board` by hand). To use it on a third screen, open that address in a window of the same browser and profile as the player, drag the window to the third screen and make it full screen (F11). It shows one level at a time, in turn every 10 seconds, with the level name under the title: today's top 10 and the all-time top 10 of the two-player mode for that level, and a smaller all-time top 5 of solo. The board jumps to the level of a new score. `?level=easy|normal|hard|death` keeps it on one level. A row reads `#1  LUCA & MARA  3,850  3/3` (place, names, points, cores). A score just saved is highlighted for 10 seconds. The board updates by itself when another window changes the archive (the `storage` event), with no reload. With no scores it says "No scores yet. Be the first!".

To delete a row (operator), the board must be opened with `?role=board&edit=1`: click the row to select it, press Delete or Backspace to remove it from the archive, Esc to deselect. The help line at the bottom of the board appears only with `edit=1`. There is no confirmation. The **Open leaderboard** button of the title opens the board without `edit`, so there clicks and keys delete nothing.

### Where the data is

Scores are saved only in this browser, on this PC, in `localStorage` under the key `shotcaller-scores-v2`: a JSON array of at most 500 entries (the lowest are dropped first), each with `id`, `mode` (`duo` or `solo`), `level` (`easy`, `normal`, `hard` or `death`), `player`, `coach` (empty in solo), `score`, `cores`, `secondsLeft`, `hits`, `day` (local `YYYY-MM-DD`) and `at` (milliseconds). Rankings are per level: a score only competes with the ones of its own level, and today's top 10 is per level too. Ties are broken by more seconds left, then by the older score. Every entry is validated when read: invalid ones are ignored and a broken JSON counts as an empty archive. If `localStorage` is missing, names are not asked and the game goes on without saving. If it is full, names are asked, then the screen says `NOT SAVED` and the game goes on. Clearing the site data of the browser clears the leaderboard. An archive `shotcaller-scores-v1` left by an earlier version is read only while `v2` does not exist, and it is never modified.

## Demo

On the title screen of the `player`, `solo` and `split` roles, after 20 seconds without any key, a bot plays a real round at Normal: the screen shows "DEMO" and "Press an arrow key or tap to play". An arrow key stops the demo and goes back to the title; to play, release the key and press it again. When the round ends the usual end screen follows, then the title, and after another 20 seconds a new demo. A coach window shows the demo like any other game.

## The bot

`src/bot/` is pure and deterministic like `src/game/`: no DOM, clock or random numbers, and what it remembers between two steps is an object passed in and returned. The map becomes a grid of 10-unit cells; a cell is free when the player square, plus 3 units of margin, touches no wall. Each cell costs more the closer it is to a wall (a cell right against a wall costs 7 times a plain step, and the extra cost fades out at 100 units), and a cell closer than 44 units to a patrol line of the drones (the drone radius, half the player and a 10-unit margin) costs 20 more: the route crosses the lanes of the drones, it does not run along them. One Dijkstra search from the cells within 10 units of the center of each core still to take gives the cost to the closest one (by path, not as the crow flies); the field is kept until a core is taken, and the route descends it from where the player will be when it can react to a new word. It runs when the player strays from the route (at most 6 times per second), when the caller asks for it, or at once when the target core is taken. The words come from straight legs: from each point the leg is stretched as far as the player square, with a margin, goes through without touching a wall (the leg may drift sideways by up to 50 units from the direction of its word), a leg shorter than about 80 units is joined to its neighbor when it can be, and a long leg does not run in swept cells for more than a quarter of its length. A turn in the open is moved by 12 to 48 units until it still works when the player turns 24 units early or late, or the leg is marked tight; a leg that ends against a wall less than 100 units away is a wall leg: the turn is called late and the wall does the rest.

The drones are deterministic, so the caller does not react to them: it plays the player forward. For every word it could say it simulates, in steps of 0.05 seconds, what the player will do, reaction time included, and says the first word that does not lead to a hit. The caller learns how the player reacts while the game goes on, from the word that is on screen and not from the word that was said: how long the player takes to start going the new way, to let go of the old key at a turn, and to stand still after `WAIT` (it starts from 0.35 seconds, between 0.15 and 0.8, and every new sample counts for half). Every check is simulated twice, with the player 0.08 seconds quicker and 0.08 seconds slower than expected, and only what is safe in both cases is said. The one exception is the fallback of an escape, which has two phases. First, if no direction is safe for the estimated reactions of the player, the caller accepts a direction that is safe for a quick player (0.15 seconds). Then, if it finds none even so, it compares the escape, `go` and `wait` with the estimated reactions and picks the one that is hit latest; that word is not guaranteed to be safe. The caller looks at most 6 times per second. While the player follows the route, nothing is said if following the legs for 1.8 seconds keeps every drone at least 5 units away, or if the player can still go on for a moment and then stop and stand 3 seconds at least 8 units away: `WAIT` comes at the last safe place to stop, not at the first alarm. When stopping is no longer safe the caller escapes. In `WAIT` it says `GO` when finishing the stop and then following the legs for 2.4 seconds keeps 8 units from every drone (after 2.5 seconds of waiting 5 units and the expected reaction are enough), and keeps waiting while standing still for 1.5 more seconds is safe. An escape is called only when neither going on nor stopping is safe: of the four directions free of walls, the one that is safe for this player and loses the least way; it ignores the minimum times and the ban on reversing, stays 0.5 seconds, then `WAIT`, and the route is computed again, and once more when the player stands still. The calm rules stay: a direction stays on screen at least 0.8 seconds, `WAIT` and `GO` at least 0.3, and a direction is not turned into its opposite within 1.5 seconds, except by an escape or when the player is stuck; the caller counts them in its simulation. A direction shown again after `WAIT` or `GO` keeps the age it had. Turns are called by the reflexes of the player: a turn in the open is said, before the corner, as long as the player takes to let go of the old key; a turn against a wall late, and the wall does the rest; a tight turn, or one that cannot be called in time for the word on screen to leave, is made from standing still, with `WAIT` at the corner and a new route. The word of a leg is said before its corner is called. For about 0.7 seconds without getting closer to the core, for instance because the player presses against a wall, the caller says the direction that frees it. The `WAIT` is never longer than 4 seconds in a row.

## Endless run

`?soak=1` (roles `player` and `solo` only) plays the demo again and again, 20 times faster (more steps per frame). A box shows the games played, the average time per frame over the last 60 frames and, if the browser exposes it, the JS memory in use. Without `?soak=1` nothing changes.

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
