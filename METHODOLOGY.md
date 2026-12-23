# Shotcaller: methodology

This file explains how Shotcaller answers the problem of the category.

## The problem of the category

The category asks for a game that a fan plays in a few minutes while waiting at a booth. Ideally it lasts under 3 minutes, and the controls are clear without a tutorial. It must hold up under repeated use and reset cleanly between one player and the next. Two things count as extra points: a local leaderboard on a separate screen that works without Wi-Fi, and a skill that is useful to competitive players.

## The observation

Booth games are often aim or reflex tests for one person (the category page itself suggests aim trainers and reaction games), and the queue watches. Shotcalling is the core of the work of a coach and of an in-game leader: one person guides the others. Fans never get to try it.

## The idea

Shotcaller is an asymmetric cooperative game for two. The player, a little robot, sees only a circle of light and can only move. The coach sees the whole map and can only talk. The goal is simple: take the batteries (3 at Easy up to 6 at Death mode) before the time runs out and avoid the bugs on patrol. Each bug hit costs 5 seconds, and at Death mode one hit ends the round. The skill it trains is communication under pressure: short and clear directions, when to stop, when to go.

## How it answers each request

- **Short game:** a round lasts 90 seconds (75 at Normal). The full loop of title, level choice, round, score, names and leaderboard usually takes under 3 minutes.
- **No tutorial:** the title says "One sees. One moves. Talk." and the controls are the arrow keys.
- **Ready for the booth:** the title is clean after every game, and the demo starts after 20 seconds. The `?soak=1` mode plays by itself, 20 times faster. A durability test runs on 200 generated maps per level.
- **Leaderboard:** the `board` window is for the third screen. For each level it shows the top 10 of today and of all time for two-player games, and the all-time top 5 of solo, updates by itself, is saved in the browser and needs no network.
- **Replay value:** every game has a new map, and there are four levels: Easy, Normal, Hard and Death mode. The levels also grow in the number of batteries and in the size of the maze.
- **A visitor alone:** solo mode has an automatic caller that sees only what a coach would see.
- **Spectators:** the coach window shows everything, so the queue can follow the game.
- **Input:** keyboard, gamepad and touch.
- **Accessibility:** contrasts are checked by the tests, shapes are used besides colors, the player never blinks, and "reduce motion" is respected. The sounds are synthesized, and the M key turns them off.
- **No server:** two windows of the same browser are enough.

## How it was verified so far

There are 423 automatic tests, plus the durability tests. The game was tried in Chrome and in Firefox. I also played it with another person: we finished Death mode on the first try, so the levels were made harder, with more batteries and bigger mazes. It has not been tried at a real booth yet.
