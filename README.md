# Shotcaller

A cooperative mini game for an esports booth: one player moves in a dark map and sees only a circle of light, while the coach sees the whole map in another window and guides by voice. *One sees. One moves. Talk.*
The limited vision and the sync between windows via `BroadcastChannel` are planned, not yet available: today the page draws the whole map, and a square moves with the arrow keys.

## Getting started

```sh
npm ci
npm run dev
```

Move the square with the arrow keys.

## Test and build

```sh
npm run typecheck
npm test
npm run build
```

The static build is written to `dist/` (`npm run preview` serves it).

## License

Apache-2.0, see [LICENSE](LICENSE).
