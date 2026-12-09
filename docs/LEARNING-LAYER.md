# Learning layer - status and how to continue

Experiment update, 8 December 2026: this copy also registers the approved
dbt coding workspace. Training offers both modules, while the physical lab
terminal opens dbt. `?learning` retains direct chart access. See
[DBT-LAB.md](DBT-LAB.md) for the new presentation, local checks and draft storage.
The chart-specific notes below describe the existing archive.

DRIFT started as an experiment in whether a calm space game could be a way
to study (see [PRD.md](../PRD.md), section 1). The game side is playable.
**The Visual Learning Lab now contains ten navigable chart lessons.**
Each uses fictional space data, three introductory concepts and one activity.
This remains one learning room, without a score history or external tutor.

This note is the starting point for whoever picks the learning layer up next.

## What exists today

| Piece                | File                                                                | State                                                                                             |
| -------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Module contract      | `src/learning/puzzleModule.ts`                                      | Done. `PuzzleModule` (mount/unmount) and `PuzzleHost` (close/complete).                           |
| Registry             | `src/learning/puzzleRegistry.ts`                                    | Done. Throws on duplicate ids and unknown lookups.                                                |
| Chart archive        | `src/learning/visualLearningLab.ts`, `src/learning/chartPuzzle.ts`, `src/learning/chartRenderer.ts`, `src/content/training/charts.ts` | Ten chart entries with direct selection and Previous/Next navigation; shared authored lesson flow and numeric SVG charts. |
| First real module    | `src/learning/paretoPuzzle.ts`, `src/content/training/pareto.ts`       | Three guided concepts; one selectable-chart activity; hint, retry, explanation and streaming authored text. |
| Placeholder module   | `src/learning/placeholderPuzzle.ts`                                 | Legacy stand-in, retained for seam tests; no longer registered in the game. |
| Overlay host         | `src/ui/puzzleOverlay.ts`, `src/ui/learning/`                        | Integrated approved phosphor interface, local digital font, live instruments, appearance controls and signal glitches. |
| Learning lab terminal | `src/game.ts` (search `terminal-lab`)                              | Press E near the west-wall projector to open `visual-pareto`; the camera eases towards the station. |
| Room presentation   | `src/world/ship/learningStation.ts`, `src/config/interiorThemes.ts`   | Three-mesh projector; warm lab surfaces in the development interior study. No new realtime lights. |
| Command deck entry   | Dashboard Training tab (`src/ui/dashboardOverlay.ts`, `onTraining`) | Done. Lists every registered module, so a new module appears there automatically.                 |
| Ship AI reactions    | `src/content/aiLines.ts` (`terminalOpened`, `terminalComplete`)     | Quiet learning-room greetings and farewell lines; no claim that a learning session was saved. |
| Tests                | `tests/learning/`, `tests/ui/puzzleOverlay.test.ts`, `tests/world/learningStation.test.ts` | Cover grading, cumulative percentages, streaming teardown, reduced motion, input/focus, game entry/exit, camera placement and projector budget. |

Events already emitted: `terminal:opened` and `terminal:closed` (with
`terminalId`). `puzzle:completed` is planned in ARCHITECTURE.md but not
emitted yet; completion currently goes through the overlay's `onComplete`
callback to the narrative director.

## Adding a real module (the smallest useful step)

1. Create `src/learning/<name>Puzzle.ts` implementing `PuzzleModule`.
   Build all DOM inside `mount(body, host)`. Remove listeners and timers in
   `unmount()`. Call `host.complete()` when the player finishes a session and
   `host.close()` to leave early.
2. Keep question content as data, not code. Suggested home:
   `src/content/training/<topic>.ts`, validated at load like the other
   content files (fail loud on a bad entry).
3. Register it next to `VisualLearningLab` in `src/game.ts`
   (`this.puzzles.register(...)`). It will show up on the Training tab.
4. If the lab terminal should open it instead of the placeholder, change the
   default `moduleId` passed by the `terminal-lab` interactable.
5. Add `tests/learning/<name>Puzzle.test.ts` (jsdom). Test mount builds the
   UI, answering calls `complete`, and `unmount` leaves the body empty.

The module owns only lesson DOM and its text timer. The host owns entry/exit
and camera focus. Gameplay, ship simulation and audio keep running; opening
the station does not mute or restart music. Modules need no knowledge of
travel, movement, rendering or the audio manager.

## First visit

- Normal route: bridge → main hallway → first left door → west-wall projector,
  then E. The command deck Training tab is an additional entry point.
- Direct local preview: `npm run dev:learning` / `Explore-Learning-Lab.cmd`,
  then Begin/Continue. Development-only `?learning` starts beside the terminal
  with Warm Retro and opens the station. Normal startup is unaffected.
- Learn: bars and the left count axis, descending order, cumulative percentage
  and the right axis. Advance manually; Previous and instant reveal are available.
- Activity: choose exactly two categories, then Check answer. Wrong selections
  receive a clue and can be changed. Correct selections show the 68% explanation
  and the chart's limits before the player explicitly returns to the room.
- The dataset is fictional and original: 44, 24, 16, 10 and 6 incidents,
  with cumulative shares 44%, 68%, 84%, 94% and 100%. No fixed 80/20 rule is assumed.
- Conversations are authored, with a streaming text effect. Reduced motion
  reveals text immediately. No live model or external request is involved.
- Session state resets on a new visit. Learning history and rewards are future work.

## Decisions still open (decide before building much)

- **Content and licensing.** The original target was AWS Machine Learning
  Engineer exam practice. Exam questions are copyrighted by their owners, so
  an open-source repo should ship only original questions written for DRIFT
  or content under a compatible license.
- **Further content.** The holographic Learn/Activity format now covers ten
  chart types. Additional questions and deeper concepts remain later work.
- **Progress.** Whether to save scores and spaced-repetition state. If so,
  extend `src/state/gameProgress.ts` (browser localStorage, key
  `drift.checkpoint.v1`). Bump the key version or migrate when the shape
  changes so existing saves still load.
- **Game tie-in.** Whether finishing training should matter in the game (for
  example power, companions or new destinations) or stay a quiet side
  activity. Any tie-in should go through events, not direct calls, so the
  learning modules stay independent of game state.
- **Further rooms.** One lab is implemented now. Additional rooms and topic
  placement remain later work.

## Ten-chart archive

The existing `visual-pareto` registry id now opens `VisualLearningLab`; the id
is retained for existing terminal and command-deck entry points. Its compact
selector and Previous/Next chart buttons stay inside the same overlay. Switching
unmounts the old lesson before mounting the next, cancelling its text timer.
No camera change, audio restart or game completion occurs just from browsing.
Each selected chart starts at Station; session state is intentionally temporary.

| Chart | Space example | First reading skill |
| --- | --- | --- |
| Pareto | Maintenance incidents | Descending bars and cumulative share |
| Learning curve | Engine fault model | Training/validation error and their gap |
| Confusion matrix | Sector hazard scans | Actual rows, predicted columns, missed hazards |
| ROC | Debris warnings | True-positive/false-positive trade-off |
| Precision–recall | Rare distress beacons | Warnings that are real versus real calls found |
| Residual | Fuel use estimates | Actual minus predicted and the zero line |
| Box plot | Drone repair times | Median, quartiles, Tukey whiskers and outliers |
| Correlation heatmap | Engine telemetry | Off-diagonal linear association; no causal claim |
| Calibration | Shield failure risk | Predicted risk versus observed frequency |
| Feature importance | Engine failure model | Error increase after permuting an input |

Pareto retains its two-bar interaction. The nine new charts have three Learn
steps and one authored single-answer Activity, with hints, retry and explanation.
SVG positions are calculated from the numeric data. ROC and calibration have
different diagonal references; PR uses the simulated 10% prevalence reference.
Confusion and correlation matrices label their orientation, and the box-plot
legend states its whisker convention. All examples and questions are original.

To add another chart of an existing rendering type, add a `ChartLesson` in
`src/content/training/charts.ts`. The archive discovers it automatically. A new
visual form also needs a `LearningChart` variant and a renderer branch; unrelated
training modules can still use the generic registry contract above.

## Inactive-page audio

`Game` owns a visibility listener. Hidden pages suspend `AudioManager` recordings,
the ship hum, intercom/static, warning and combat contexts and Vesper synthesized
audio; countdown and warp clips pause too. Simulation updates are skipped while
hidden, and the travel clock is rebased on returning. This prevents hidden
preview tabs from continuing their soundscape or scheduling new announcements.

`AudioManager.setSuspended()` preserves loop targets, fade level and track time.
It blocks one-shots, playlist handovers and async library updates from starting
sound while hidden. Returning resumes only wanted loops. A title-screen page
does not unlock audio automatically. The active learning screen keeps its ship
audio through lesson navigation. Entry-module replacement also disposes Game,
so a development reload cannot leave an orphan soundtrack behind.

## Live verification and remaining review

The browser playtest covered all three lesson steps, selecting the chart bars,
an incorrect answer and retry, the correct 68% explanation, returning to the
room, and reopening via E. Screens were inspected at 1280×720 and 1024×768.
The panel was tightened so activity controls remain visible at both sizes,
with the rendered room around the screen. Percentage labels have a dark
outline to remain legible over the highlighted bars.

Ship audio loops are left running by entry/exit, covered by the integration
check; audible continuity still needs the author's own review. P630 frame-time
measurements are pending. Learning history is not persisted in this increment.

## Approved phosphor design integration

The separate `prototypes/Holographic-Learning-Lab.html` study is now integrated
into the actual terminal host. The game keeps its existing renderer, room,
drone, camera and soundscape; the terminal does not instantiate the prototype's
independent background scene. The Pareto module retains its authored learning
steps, streaming text, hints, grading and explicit completion.

`terminal.css` scopes the translucent green/amber projection, scanlines,
weathered cream desk, corner marks and local DRIFT Phosphor font to the
terminal. `terminalInstruments.ts` contains the approved static schematics.
Numeric readouts come from a read-only game callback refreshed twice a second:
location, phase, cabin power, cryo pod count, terminal, drone altitude/speed,
tether strain, coordinates and companions. Unimplemented battery, temperature
and hull-health values from the mock-up are not presented as live readings.

Room view makes the hidden projection inert; mouse exit and Escape remain
available. Keyboard focus includes the two sliders and stays within the
station. Appearance changes are session-only. Closing unmounts the lesson,
clears telemetry polling, disposes signal timers and removes their listeners.

`hologramSignal.ts` carries over the approved brief, local scanline/shift
effect with irregular 11–23 second quiet gaps. It defers while controls are
operated, stops in hidden tabs, stays off in room view and honours reduced
motion. It never changes chart values, answers, input targets or game state.

## Out of scope until decided

Live AI or LLM tutoring, accounts, and any backend. DRIFT is a static site
with no server, and adding one changes how it deploys.
