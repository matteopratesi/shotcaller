# Shotcaller: Devpost text

Play online: https://matteopratesi.github.io/shotcaller/

## Inspiration

Booth games are often aim or reflex tests for one person, and the queue watches. Shotcalling, one person guiding the others, is the core of the work of a coach and of an in-game leader, but fans never get to try it. I wanted a game for the wait at a booth that lets them try it.

## What it does

Shotcaller is a cooperative game for two. The player is a little robot that moves in the dark and sees only a circle of light. The coach sees the whole map in another window and can only talk. They take the batteries (3 at Easy up to 6 at Death mode) before the time runs out (90 seconds, 75 at Normal) and avoid the bugs on patrol.

There are four levels (Easy, Normal, Hard, Death mode) and a new generated map every game. A visitor alone can play solo, with an automatic caller. A local leaderboard with names runs in its own window and works without a network. The full loop, from title to leaderboard, usually takes under 3 minutes. It plays with keyboard, gamepad or touch.

How the game answers the brief is in [METHODOLOGY.md](https://github.com/matteopratesi/shotcaller/blob/main/METHODOLOGY.md).

## How I built it

Junie wrote all the code and tests and most of the documentation in this repository, from written task specs. I chose the idea, decided the open design questions and approved every merge. Every task was checked before its pull request: typecheck, tests and build, a run in the browser for anything visible, and from phase 3A on a soak run with the bot. Each pull request got an automated review, and Junie fixed the valid findings before the merge.

It took 43 Junie tasks, 129 commits and 11 pull requests, from 17 to 21 December 2026, for 28.89 dollars of JetBrains AI credits. The project is a WebStorm project, and Junie ran from the command line. The details are in [AI_SHOWCASE.md](https://github.com/matteopratesi/shotcaller/blob/main/AI_SHOWCASE.md).

## Challenges I ran into

- An automatic caller that says the words in time for a human player.
- Generated maps that can always be crossed.
- Two windows kept in sync without a server.

## Accomplishments that I'm proud of

- 423 automatic tests, plus durability tests on 200 generated maps per level.
- A booth that needs no reset between players: the title comes back clean, and the demo starts after 20 seconds.
- Everything runs in the browser with no server, and the leaderboard is saved in the browser.
- Contrasts checked by the tests, shapes besides colors, the player never blinks.

## What I learned

A precise spec makes Junie fast and cheap: 41 of 43 tasks cost less than 1.70 dollars each. The two most expensive tasks were about the automatic caller: one tuned it by trial and error, one rewrote it. The automated review of each pull request found real problems, and Junie fixed them before the merge.

## What's next for Shotcaller

Two phones, one for the player and one for the coach. Today it plays on a phone, but both windows must be in the same browser.

Built with: TypeScript, Canvas 2D, Web Audio, BroadcastChannel, Vite, Vitest, GitHub Actions, GitHub Pages, Junie, WebStorm.
