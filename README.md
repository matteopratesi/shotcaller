# Shotcaller

A cooperative mini game for an esports booth: one player moves in a dark map and sees only a circle of light, while the coach sees the whole map in another window and guides by voice. *One sees. One moves. Talk.*
It runs as a static page; windows of the same browser sync via `BroadcastChannel`, with no server and no network.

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
