# Shotcaller

A cooperative mini game for an esports booth: one player moves in a dark map and sees only a circle of light, while the coach sees the whole map in another window and guides by voice. *One sees. One moves. Talk.*
Today there is one playable round in a single window, with the circle of light around the player. The coach window and the sync between windows via `BroadcastChannel` are planned, not yet available.

## Getting started

```sh
npm ci
npm run dev
```

Press an arrow key on the title screen to start. Move with the arrow keys and collect the 3 cores in 75 seconds, avoiding the patrol drones: each hit costs 5 seconds.
After the round, press an arrow key again (or wait) to return to the title; a key held from the previous game never starts a new one.

## Test and build

```sh
npm run typecheck
npm test
npm run build
```

The static build is written to `dist/` (`npm run preview` serves it).

## License

Apache-2.0, see [LICENSE](LICENSE).
