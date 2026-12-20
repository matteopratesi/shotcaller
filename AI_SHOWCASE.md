# Shotcaller: how it was built with Junie

This file is for the bonus and as an explanation of the tools.

## In short

- Built from 17 to 20 December 2026.
- 30 Junie tasks, 103 commits, 7 pull requests.
- 384 tests.
- 25.94 dollars of JetBrains AI credits (AI Ultimate plan).
- Junie wrote all the code, tests and documentation in this repository, from written task specs. I chose the idea, decided the open design questions and approved every merge.
- Every task was checked before its pull request: typecheck, tests and build, a run in the browser for anything visible, and from phase 3A on a soak run with the bot. Each pull request got an automated review, and Junie fixed the valid findings before the merge.

## JetBrains tools and what each one did

- **Junie, the JetBrains agent, from the command line.** It wrote the code, the tests, the CI, the README, these documents and the commit messages.
- **WebStorm.** The repository is a WebStorm project, with the shared settings in `.idea`.
- **JetBrains AI (AI Ultimate).** It gives the credits and the models that Junie uses.

## How Junie ran

- One command per task, in headless mode.
- The spec was passed as the text of the task.
- The model was chosen with `--model`: Claude Sonnet 5.5 for 29 tasks, Claude Haiku 5.5 for one small fix.
- The effort was set with `--effort` (low or medium), with a cap on steps from `--max-steps`.
- The output was JSON with the cost of each call (`--output-format json`, `--log-prompt-usage`).
- Junie ran typecheck and the tests it touched, and made the commits on the branch of the phase.

## The loop of each phase

Spec, then a Junie task, then the checks, then a pull request, then the automated review, then one task of fixes, then the merge.

Junie wrote all the code, tests and documentation from the written specs. I chose the idea, decided the open design questions and approved every merge. Every task was checked before its pull request: typecheck, tests and build, a run in the browser for anything visible, and from phase 3A on a soak run with the bot. Each pull request got an automated review, and Junie fixed the valid findings before the merge.

## Phases and costs

Cost is as reported by Junie, in dollars.

| Phase | Dates | What Junie built | Tasks | Commits | Cost |
|---|---|---|---|---|---|
| 1 | 17 Dec | Skeleton: TypeScript, Vite, Vitest, fixed-timestep loop, keyboard | 3 | 7 | 0.27 |
| 2A | 18 Dec | A playable round: map, drones, light, collisions, score | 2 | 9 | 0.88 |
| 2B | 18 Dec | Coach window synced with `BroadcastChannel`, split mode | 2 | 9 | 0.90 |
| 3A | 18–19 Dec | Bot, automatic caller, solo mode, demo, endless run | 9 | 24 | 17.13 |
| 3B | 19 Dec | Names, local leaderboard, board window | 2 | 12 | 1.45 |
| 4A | 19 Dec | Four levels and generated maps | 7 | 28 | 4.05 |
| 4B | 20 Dec | Accessibility, gamepad and touch, sound, CI, GitHub Pages | 5 | 14 | 1.26 |
| Total | 17–20 Dec | | 30 | 103 | 25.94 |

These documents were written by Junie in a later task, which is not in the table.

## What worked and what did not

- 28 tasks out of 30 cost less than 1.70 dollars each. With a precise spec, Junie writes fast and for little.
- The two most expensive tasks were about the automatic caller. One tuned it by trial and error (7.47 dollars) and one rewrote it (4.79). Together they are almost half of the total. After that, the specs carried the values to use, and when a test did not pass Junie stopped and reported the numbers instead of tuning.
- In one task a test asked for by the spec was wrong. Junie reported it with the numbers instead of bending the code to make it pass.
- At the start Junie also ran the browser checks, and one task left headless browsers running. After that Junie ran only typecheck and tests, the browser checks were done separately, and a server is stopped only by its PID.
- The automated review of every pull request found real defects, which Junie fixed before the merge.

## How to repeat it

- One task at a time, with the files, the behavior, the tests and the commit messages written out.
- A low cap on steps.
- No tuning inside the tasks: if a value is wrong, stop and report numbers.
- A single round of fixes per pull request.
- Check by hand what is visible in the browser.
