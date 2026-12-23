# Shotcaller

A cooperative mini game for an esports booth: one player moves in a dark map and sees only a circle of light, while the coach sees the whole map in another window and guides by voice. *One sees. One moves. Talk.*
Today there are four levels on a new generated map every game, with the circle of light around the player, a coach window that mirrors the game live through `BroadcastChannel`, a `split` mode that shows both views in one window, a `solo` mode where an automatic caller plays the coach, a demo that plays by itself on the title screen, and a leaderboard with names, saved in the browser and shown in a `board` window.

Play online: https://matteopratesi.github.io/shotcaller/ (published from `main` with GitHub Actions).

Method: [METHODOLOGY.md](METHODOLOGY.md). How it was built with Junie: [AI_SHOWCASE.md](AI_SHOWCASE.md).

## How to play

One player moves in the dark and sees only a circle of light. The other sees the whole map in the coach window and can only talk.
Guide the little robot to the batteries before the time runs out (3 at Easy up to 6 at Death mode; 90 seconds, 75 at Normal), and avoid the bugs on patrol.
Use the arrow keys, the gamepad d-pad or a dragged finger. **M** turns the sound off.
Press an arrow key on the title screen to open the level choice. Each bug hit costs 5 seconds (at Death mode one hit ends the round).
After the round, press an arrow key again (or wait) to return to the title, where the level is back to Normal; a key held from the previous game never starts anything.

## At the booth

**Setups**

- Two screens: the player on one, the coach on the other, opened with **Open coach window**.
- Three screens: the same, plus the leaderboard opened with **Open leaderboard** and shown full screen with F11.
- One screen: open `?role=split`.
- A visitor alone: **Play solo**.

**Windows:** use the same browser and the same profile, and keep the player window visible. The reason is in [Roles](#roles).

**Nothing to reset between players**

- At the end of a game the title comes back clean by itself.
- A key held down starts nothing.
- After 20 seconds on the title the demo starts.
- Names are typed on the player keyboard.

**Operator:** a leaderboard row is deleted with `?role=board&edit=1`. See [Names and leaderboard](docs/DETAILS.md#names-and-leaderboard).

**Network**

- Once loaded, the page does not use the network: the windows talk through `BroadcastChannel` and the leaderboard is stored in the browser.
- For a booth without internet, run `npm ci` and `npm run build` on that PC while it is still online, then `npm run preview` at the booth.

## Controls

- **Keyboard:** the arrow keys. In the names screen, Enter confirms and Esc skips.
- **Gamepad:** the d-pad or the left stick moves. `A` counts as an arrow key on the title, in the level choice and at the end of a game; in the names screen `A` confirms and `B` skips.
- **Touch:** put a finger down and drag to move. Outside the game a tap counts as an arrow key, and in the names screen it opens the phone keyboard (Done confirms). The mouse does not move. On a phone the player view follows the robot instead of showing the whole map, and in portrait the caller panel of solo and the coach view of split sit below the map.

## Levels

| Level | Batteries | Grid | Light radius | Bugs | Bug speed | Time | Max hits |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Easy | 3 | 8×4 | 160 | 2 | 110 | 90 s | no limit |
| Normal | 4 | 8×4 | 130 | 3 | 140 | 75 s | no limit |
| Hard | 5 | 10×5 | 110 | 5 | 170 | 90 s | no limit |
| Death mode | 6 | 10×6 | 95 | 6 | 190 | 90 s | 1 |

At Hard and Death mode every map is one the bot has finished without a hit, so every map can be won.

This version starts a new leaderboard (`shotcaller-scores-v3`); older scores stay in the browser but are not shown.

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

The windows must belong to the same browser (same profile): `BroadcastChannel` does not cross browsers or private windows. They must also run the same version of the game: after an update, reload every window, because a coach left on the older version keeps waiting and does not follow the new player. Keep the player window visible, because browsers pause animation in hidden tabs, which stops the game and the snapshots.

## Accessibility

- Texts have a contrast of at least 4.5:1 on the background; walls, bugs, batteries and the robot have at least 3:1. The tests check this.
- The robot, the bugs and the batteries are also told apart by shape: a square robot with a visor, a round bug with six legs, an upright battery.
- The player never blinks: while invulnerable it is semi-transparent with an outline.
- With the system "reduce motion" preference, the naming cursor does not blink.

## Sound

The sounds are synthesized in the browser: there are no audio files. They play when a battery is taken, on a hit, on each tick of the level-choice countdown, when the level changes, when a round starts, and when a round ends, won or out of time. They play only in the window that plays, and never during the demo. **M** turns them on and off (not while the names are being typed). The sound starts after the first key press, click or tap: browsers do not let a gamepad button start it. The choice stays in the browser.

## Development

In the code the batteries are called cores and the bugs drones.

```sh
npm ci
npm run dev
```

```sh
npm run typecheck
npm test
npm run soak
npm run build
```

`npm test` includes 5 bot games played with the pure `step`; `npm run soak` also runs the checks on 200 generated maps per level with the bot alone and on 20 maps per level for each style of fake player, and takes about 2.5 minutes (153 s measured). It sets an environment variable, so it needs a POSIX shell.

Pull requests run typecheck, tests and build (`CI`).

The static build is written to `dist/` (`npm run preview` serves it).

## How it was built

Junie wrote all the code and tests and most of the documentation in this repository, from written task specs. I chose the idea, decided the open design questions and approved every merge.
The project is a WebStorm project, with the shared settings in `.idea`.
Junie ran from the command line.
Details: [AI_SHOWCASE.md](AI_SHOWCASE.md).

## More details

[docs/DETAILS.md](docs/DETAILS.md) has the sections moved out of this file: Maps, Solo mode, Names and leaderboard (the board window and where the data is), Demo, The bot and Endless run.

## License

Copyright 2026 Matteo Pratesi. Apache-2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE).

Shotcaller is an independent entry to the Cloud9 x JetBrains "Sky's The Limit" hackathon. It is not affiliated with, endorsed or sponsored by Cloud9 or JetBrains.
