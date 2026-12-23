# Shotcaller: how it was built with Junie

This is the case study for the Best AI-Powered Workflow Story bonus, and the explanation of the JetBrains tools used.

## In short

- Built from 17 to 21 December 2026.
- 43 Junie tasks, 129 commits, 11 pull requests.
- 423 tests.
- 28.89 dollars of JetBrains AI credits (AI Ultimate plan).
- Junie wrote all the code and tests and most of the documentation in this repository, from written task specs. I chose the idea, decided the open design questions and approved every merge.

## JetBrains tools and what each one did

- **Junie, the JetBrains agent, from the command line.** It wrote the code, the tests, the CI, most of the documentation and the commit messages of its tasks.
- **WebStorm.** The repository is a WebStorm project, with the shared settings in `.idea`.
- **JetBrains AI (AI Ultimate).** It gives the credits and the models that Junie uses.

## How Junie ran

- One command per task, in headless mode.
- The spec was passed as the text of the task.
- The model was chosen with `--model`: Claude Sonnet 5.5 for 42 tasks, Claude Haiku 5.5 for one small fix.
- The effort was set with `--effort` (low or medium), with a cap on steps from `--max-steps`.
- The output was JSON with the cost of each call (`--output-format json`, `--log-prompt-usage`).
- Junie ran typecheck and the tests it touched, and made the commits on the branch of the phase.

## The loop of each phase

Spec, then a Junie task, then the checks, then a pull request, then the automated review, then the fixes, then the merge.

Every task was checked before its pull request: typecheck, tests and build, a run in the browser for anything visible, and from phase 3A on a soak run with the bot. Each pull request got an automated review, and Junie fixed the valid findings before the merge.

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
| 5A | 20 Dec | README, methodology, this file, Devpost text, favicon | 3 | 8 | 0.37 |
| 5B | 20–21 Dec | Robot, bugs and batteries, harder levels, maps checked by the bot | 6 | 11 | 1.58 |
| 5C | 21 Dec | Playing on a phone | 2 | 5 | 0.69 |
| 5D | 21 Dec | Names typed with the phone keyboard | 2 | 2 | 0.31 |
| Total | 17–21 Dec | | 43 | 129 | 28.89 |

The last update of these documents, with the numbers above, is not a Junie task and is not in the table.

## What worked and what did not

- 41 tasks out of 43 cost less than 1.70 dollars each. With a precise spec, Junie writes fast and for little.
- The two most expensive tasks were about the automatic caller. One tuned it by trial and error (7.47 dollars) and one rewrote it (4.79). Together they are more than 40% of the total. After that, the specs carried the values to use, and when a test did not pass Junie stopped and reported the numbers instead of tuning.
- In one task a test asked for by the spec was wrong. Junie reported it with the numbers instead of bending the code to make it pass.
- Death mode was too easy: I finished it on the first try, playing with another person. The new values for the levels were measured before the task, and the spec carried them. At Hard and Death mode the game now picks only maps that the bot has finished without a hit.
- At the start Junie also ran the browser checks, and one task left headless browsers running. After that Junie ran only typecheck and tests, the browser checks were done separately, and a server is stopped only by its PID.
- The automated review of every pull request found real problems, which Junie fixed before the merge.

## How to repeat it

- One task at a time, with the files, the behavior, the tests and the commit messages written out.
- A low cap on steps.
- No tuning inside the tasks: if a value is wrong, stop and report numbers.
- A single round of fixes per pull request.
- Check by hand what is visible in the browser.
