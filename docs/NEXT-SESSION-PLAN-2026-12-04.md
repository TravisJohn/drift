# DRIFT — next-session development plan

Prepared 4 December 2026 (Sydney), updated after the first stabilisation increment.
The user now wants one development at a time: finish one increment, report its
checks and stop before starting the next. No publishing or media generation is
implied by this plan.

## Start here after the reset

Read this file, then the latest section of `CONTINUITY.md`. Inspect
the current files and diff before editing. Preserve all existing console,
learning, radio, atmosphere, traveller-log and Vector announcement work.

Repository: `D:\WEB PROJECTS\game_app_poc`; remote `TravisJohn/drift`.
Production: https://drift-psi-swart.vercel.app/
The checkout remains `experiment/hadal-ascent`; its original Git metadata is
read-only. Do not reset or clean it. The isolated publication metadata is
`.release/main-publication.git`; the earlier published baseline is `1b26c54`.
Read the actual current remote/head before preparing any future release.

Recommended order: stabilise -> combat controls -> collision rules -> opening
and First Watch -> exterior -> arrivals -> selected audio -> release review.
Finish one milestone and playtest it before expanding visual scope.

## What is ready, drafted or only proposed

| Work                                                             | Current state                                         | Next action                                           |
| ---------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------- |
| Warm bridge/hallway, ten-chart lab, frog activity, traveller log | Existing work; some earlier increments published      | Preserve and regression-check                         |
| Dense blue holographic code streams and physical console polish  | Implemented locally                                   | Include in later release inventory                    |
| Atmosphere controls, shared radio, Now Playing                   | Implemented locally                                   | Preserve manual playback and background opt-in        |
| Vector warp, cooldown and four destination announcements         | Six bundled recordings integrated locally             | Preserve timing, subtitles and radio ducking          |
| Original custom Drift welcome recording                          | Bundled locally                                       | Preserve under the new opening's optional welcome     |
| Cinematic opening and First Watch                                | Both integrated locally                              | Playtest entries; ship exterior polish is next         |
| Eight First Watch instruction recordings                         | Generated and split; files exist                      | Reuse them; do not regenerate                         |
| Ship exterior polish                                             | Approved visual direction; no active exterior upgrade | Implement lighting/materials first                    |
| Anchorage/Cinder cockpit arrivals                                | Visual concepts positively received                   | Prototype actual game views one destination at a time |
| Fullscreen, mouse lock, clearer reticle, sensitivity             | Implemented locally; desktop playtest pending         | Review real mouse capture and aiming feel              |
| Fatal player/asteroid collision                                  | Implemented locally; live playtest pending            | Review collision feel, then opening/First Watch        |
| Suno music/effects                                               | Connection verified; no Suno generation this session  | Choose a small preview before exporting assets        |

Current stabilisation checkpoint: 1,066 tests pass across 100 files, combining
976 tests in the full run with 90 tests in a targeted four-file rerun. Those four
workers initially timed out starting; rerunning with `--maxWorkers=2` passed.
Build/type check, lint, targeted formatting and diff checks pass. The opening
has 22 focused tests. Browser verification remains pending: two CUA requests
timed out and reset the kernel. HTTP localhost responds, but that does not prove
visual layout or native keyboard behaviour. First Watch is still not integrated.

## Milestone 0 — stabilise the parked work

Code and automated checks completed, 4 December. Stopped after this increment.
Browser review pending the connection becoming available. The implementation
hides unwired tour/preview controls, corrects unavailable-tour copy, preserves
preview labels after audio end/error, pauses welcome audio when About closes,
handles nested-details keyboard focus, hides the actual `#hint` behind the title,
and keeps footer content in the scroll flow. Parked source files were formatted
without connecting the tour. No combat, collision or exterior changes were made.

- Inventory changes against the publication baseline without overwriting local work.
- Run affected checks and identify actual failures before changing expectations.
- Update title tests around the new desired behaviour, retaining the existing
  playback/error/visibility/disposal coverage rather than simply deleting it.
- Format changed files only. Establish a clean type/build/lint baseline.
- Keep First Watch visibly unavailable until its complete entry/update/exit
  wiring works; no dead menu or pause buttons.

The active menu in `src/ui/titleScreen.ts` and `src/ui/welcome.css` is stabilised;
its full cinematic backdrop and guided tour remain unfinished. Game has no
`onFirstWatch` callback, so guided entry and newcomer preview are hidden. Its
title camera still looks from the bridge. The partial integration copy is saved under
`.release/first-watch-wip-2026-12-04/`; do not copy that old `game.ts` wholesale
onto newer work. Port the required changes deliberately. Title tests now match
the current menu and retain audio lifecycle coverage.

## Milestone 1 — combat controls and visibility

Implemented locally on 4 December. Combat now waits for explicit Play/Resume,
supports synchronous Pointer Lock/fullscreen requests with a free-cursor
fallback, and pauses/releases capture on Escape, focus/tab loss, fullscreen
exit, fight end and close. All three views use the shared outlined cyan/white
reticle with an amber, square-bracketed locked state. Sensitivity defaults to
55% and reticle size to 125%; both persist independently of voyage saves.
Switching views/resizing preserves gun aim until actual mouse movement.
Validation: 171 combat tests across 12 files plus 3 preferences tests pass.
Production build, final type/lint, targeted formatting and diff checks pass.
Full-suite attempts stalled before reporting results and were stopped; the
Milestone 0 full-suite checkpoint above is historical, not a new full run.
Native browser and physical multi-monitor playtesting remain pending because
the in-app browser timed out attaching to the existing and fresh game tabs.
Do not treat mock Pointer Lock tests as verification of hardware input feel.
No fatal-collision, opening/tour, exterior or audio work was added here.

Player problem: the aiming point is too faint, sensitivity is too high and the
system mouse escapes onto another monitor. Fullscreen alone does not fix these.

- Provide an explicit Play fullscreen action, with a windowed fallback when the
  browser cannot grant fullscreen. The current overlay already fills the browser
  viewport; true monitor fullscreen is the additional feature.
- Use browser Pointer Lock while actively playing combat. Hide the OS cursor;
  draw a custom, high-contrast aiming reticle entirely inside the canvas.
- Give the reticle a bright cyan/white core and dark outline, adjustable size,
  and distinct idle/acquiring/locked states. Do not rely on colour alone.
- Add a gentle default sensitivity, slider and Restore defaults. Save these
  preferences locally without coupling them to voyage progress.
- Interpret relative mouse movement consistently in tactical, cockpit and chase
  views. Bound the virtual aim point and prevent a jump when switching views,
  resizing or resuming. Preserve the existing gun-aiming/flight rules.
- Improve critical HUD/lock text sizing alongside the reticle.
- Escape releases pointer lock and pauses immediately; browser fullscreen exit
  may happen too. Clicking Resume is required before capturing input again.
- Losing focus, switching tabs, losing pointer lock, ending the fight or closing
  the overlay clears held firing/movement inputs and releases capture. No
  automatic recapture or lost-time damage on returning to the page.
- Scope capture to combat. Ship exploration retains right-mouse drag and free
  menu interaction. Pause, results and settings use an ordinary visible cursor.

Primary code: `src/ui/combatOverlay.ts`, `src/combat/combatRenderer.ts`,
`cockpitRenderer.ts`, `chaseRenderer.ts`, `combatView.ts`, `cockpitCamera.ts`,
`src/ui/styles.css`; add a small shared input/preferences helper where useful.

Acceptance: daughter can find the aiming point against stars, planets and rocks;
slow precise aiming works; the pointer cannot accidentally click another monitor
while captured; Escape always provides an exit; Resume and view changes are
predictable. Test real desktop browser input, including denial/fallback and a
multi-monitor playtest where available. Do not claim that unit tests prove
physical multi-monitor capture or subjective sensitivity.

## Milestone 2 — rock collision means game over

Implemented locally on 4 December. `CombatSim` now ends the drill on physical
player/asteroid contact, bypassing shields. Continuous sweeps account for both
translation and spin, with the same cached chipped silhouette used in the map,
cockpit and chase views. Projectile rock hits and raider avoidance retain their
existing rules. Spawn/recycle clearance and fresh Retry are checked. Terminal
damage/collision processing is guarded against duplicate results and late wins.
The collision screen offers Retry/Return to deck after a short impact cue;
capture releases immediately. Native browser playtesting remains pending: CUA
again timed out attaching to the local game. Stop after this increment for review.
Validation: 189 combat tests across 13 files pass. Type check, ESLint, production
build, targeted formatting and diff checks pass. Full suite not rerun here.

- A physical player-hull/asteroid collision ends the current combat run in every
  difficulty and view. Shields do not absorb this requested fatal collision.
- Give a readable 'Collision — ship lost' result, a restrained impact cue and
  quick Retry/Return controls. Release mouse capture on loss.
- Use the shared simulation as authority. A projectile hitting a rock is not a
  player collision; enemy rock avoidance is a separate behaviour.
- Keep visible rock contours/projection consistent with collision bounds in 2D,
  cockpit and chase views. Distinguish decorative distant rocks from hazards.
- Check swept movement at boost/high speed so rocks cannot be skipped between
  updates. Prevent immediate unavoidable collisions at spawn/recycling/retry.
- Emit loss/score/result once, including simultaneous damage/collision cases.
  Stop firing, collisions and damage processing once the run has ended.

Primary code: `src/combat/combatSim.ts`, `combatTypes.ts`, `rockCollision.ts`,
`gameConfig.ts`, `combatSounds.ts` and the results UI in `combatOverlay.ts`.

Acceptance: genuine hits cause one immediate loss, near misses survive, high-speed
hits register, Retry starts cleanly, and changing camera cannot change the rule.
No unrequested combat overhaul or new difficulty modes in this milestone.

## Milestone 3 — cinematic opening and playable First Watch

First Watch is now integrated locally (4 December). The opening enables its
guided entry and saved-voyage preview, and pause offers replay. Game observes
actual look/movement, deck/module state and underway travel; starting/replaying
the guide preserves progress and an existing course. Voice, captions, mute,
replay, skip, minimisation, priority, visibility and disposal are wired. Existing
eight recordings are bundled; none were generated again. See FIRST-WATCH.md.
The cinematic title-camera/backdrop is now integrated as a separate increment.
It reuses the real ship/planet renderer, idles space behind the title, freezes
motion for reduced motion and restores the actual journey on both entry routes.
Desktop and portrait compositions were reviewed at 1280x720 and 800x900.
All 72 focused tests across eight files pass, plus type/lint/build, formatting
and diff checks. No new full-suite run or FPS comparison is implied.
The local preview had stopped responding: it was restarted on 5174, and a fresh
tab verified First Watch entry and Continue. The old error tab was not used for
review. Keep the dev-server terminal running to use the local preview.
Native review confirmed the guided route using Skip for look/course, movement,
E, Atmosphere, Logbook, Training, completion, replay, mute and pause. Narrow
dashboard layout was checked at 800×850; desktop at 1280×720. Right-drag and
Engage/warp/arrival listening remain a manual pass. A fresh reload was needed
after CSS hot updates to review the latest completion banner.
Validation: full run 1,119 pass plus four fixture failures; all four were fixed
by supplying the newly required guide/input boundaries. Eight affected files
rerun with 83 tests pass; final 15 tour/Game tests pass too. Final type/lint,
build, formatting and diff checks pass. Full suite not repeated after the
targeted corrections. Eight clips are bundled without new media generation.

### Opening

Use the real existing hull and space renderer for the opening. The approved
composition places DRIFT and a restrained menu at left, the ship at right,
soft planetary scale behind it, blue phosphor detail and warm window lights.
Use slow, subtle motion, with a still reduced-motion alternative. Avoid the
previous large information panel covering most of the scene.

Menu paths:

- Begin first watch: guided introduction; prominent for new players.
- Continue voyage: existing checkpoint, when present.
- Explore freely: immediate unguided play.
- Preview newcomer view / replay guidance: test the first-time presentation
  without deleting a checkpoint or creating a new account.

Returning players can replay the guide from pause. No New Game/reset operation
is implied by First Watch. Starting it may reposition the drone safely on the
bridge, but must keep location, companions, mission rewards, journal, radio
library and preferences. A course changes only when the player presses Engage.
Restore the real location's space view when leaving decorative title artwork.

### Action-based tour

| Step                | Player action that advances it                                    | Existing clip suffix |
| ------------------- | ----------------------------------------------------------------- | -------------------- |
| Look around         | Actual right-mouse camera movement                                | `look`               |
| Move the drone      | Actual movement from WASD/vertical controls                       | `move`               |
| Command deck        | Reach the blue table marker and press E                           | `deck`               |
| Navigation          | Select a destination and Engage; existing underway replay handled | `course`             |
| Make it comfortable | Open Ship > Atmosphere                                            | `atmosphere`         |
| Traveller's journal | Open Logbook                                                      | `logbook`            |
| Learning activities | Open the Learning Lab from Training                               | `training`           |
| Completion          | Player chooses Explore the ship                                   | `complete`           |

Show one short instruction, control hint and spoken caption at a time in a small
blue holographic card. Keep the world visible. Include replay voice, voice mute,
skip step, skip guide and minimise/expand. No timed pressure or automatic action.
Use a gentle blue marker at the actual command table and bounded UI highlights
for the relevant dashboard tab. Do not cover the controls being taught.

Audio pauses when hidden/paused; manual mute remains respected. Warp/arrival
announcements have priority and the guide resumes afterwards. Defer a pending
cabin cooldown announcement while guidance speaks; avoid sound overlap and duck
radio only during actual speech. Text-only guidance must remain fully usable if
recordings fail or announcements are muted. Prevent stale play promises, orphaned
listeners/timers and playback after closing. Completion must not silently skip
back into the title screen or reset any game state.

### WIP inventory and wiring

Already drafted:
`src/state/firstWatch.ts`, `src/ui/firstWatchTour.ts`, `src/ui/firstWatch.css`,
`src/content/firstWatchVoice.ts`, `src/audio/firstWatchRecordings.ts`,
`src/travel/openingCamera.ts`, `src/world/ship/firstWatchBeacon.ts`.
Drone placement, dashboard/atmosphere state and pause replay helpers are now
active for the tour. OpeningCamera and SpaceScene/CelestialBodies title helpers
are now active for the opening too; restoreJourney removes its decorative view
before guided/free entry. The .release WIP copies are historical, not current.

Finish explicit Game start/update/pause/visibility/dispose wiring. Read actual
movement, dashboard state and course/terminal actions, not guessed elapsed time
or synthetic button presses. Keep developer shortcuts such as `?logbook` working
for unguided starts; guided starts should enter the tour instead. Add a safe
first-time preview shortcut with no storage deletion.

All eight `src/audio/announcements/drift-tour-*.mp3` files already exist. Source
voice: custom Drift; selected take `7KsWDohvJq2f0FziF7lx` (65.76 seconds before
splitting). Scripts and boundaries: `docs/voice/Drift-First-Watch.json`.
Two takes cost 1,918 credits already; do not spend more to reproduce them.
Check the split boundaries by listening before final integration. Keep the
original ElevenLabs delivery; the slower processed intercom preview was declined.
Vector remains the operational ship-announcement voice.

Acceptance: brand-new and saved users can enter each intended path; the tour
waits for actions, can be replayed/skipped and preserves saved progress; guide
voice and ship announcements never talk over each other; desktop/narrow screens,
keyboard focus, reduced motion, hidden tabs and audio failure all work.

## Milestone 4 — exterior ship and space polish

Keep the familiar broad working hull, blunt bow, side modules, dorsal spine and
radar dish. The image mockup is an art-direction target, not a replacement ship.

1. Lighting: warmer directional hull light, cool edge separation, controlled
   highlights and stronger depth in recesses. Keep the dark side readable.
2. Materials: remove the repetitive checkerboard impression; introduce deliberate
   panel hierarchy, roughness, repair patches, restrained wear and RV DRIFT markings.
3. Life: warm cabin windows, subtle navigation lights and low idle engine glow.
4. Space: finer stars, fewer large blurry points, restrained nebula contrast and
   meaningful distant scale. Gentle motion, no constant distracting particles.

Primary code: `src/world/space/shipExterior.ts`, `src/world/space/exterior/`,
`spaceScene.ts`, `starfield.ts`, `skyDome.ts`, `starLook.ts`, rendering/config.
Reuse current geometry/material systems before adding new models or heavy effects.
Inspect the ship from multiple exterior angles and through cabin windows.

Acceptance: recognizable original silhouette, better readability at rest and
underway, controlled bloom, no scene-position or window-visibility regressions.
Measure frame time before and after on the same device/viewport; honour existing
render budgets and reduced motion. Avoid promising the generated image's exact
fidelity or a frame rate before profiling the implementation.

## Milestone 5 — destinations and cockpit arrival reveals

Start with the two reviewed arrival concepts. These are views from the SAME
warm bridge; retain console layout, hologram, drone and live cockpit identity.

| Destination     | Proposed visual experience                                                                                         | Status                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Anchorage Point | Large aged ring/hub, docking arms, amber approach lights, readable industrial scale and quiet service activity     | Reviewed concept; implement first                             |
| Cinder          | Dying red sun with detailed surface/corona, restrained prominence, dark asteroid depth and warm cabin light spill  | Reviewed concept; implement second                            |
| Aurelia         | Pale ringed giant, atmospheric limb, layered rings and cool light                                                  | Existing destination; extension direction to prototype/review |
| Vesper Station  | Broken habitat ring, dark structure, sparse failing lamps and distress beacon; preserve stealth-mission continuity | Existing destination; extension direction to prototype/review |

Arrival sequence: warp streaks settle -> destination becomes legible -> ship
finishes its approach -> location-specific recorded announcement at actual
arrival. Ease scale/placement naturally; do not pop a flat image into the window.
Do not change travel timings, trigger duplicate arrivals or claim docked before
the state machine arrives. Existing announcements/timings remain authoritative.

Use large readable structures and layered distance before dense surface detail.
Cinder is a star, not a red planet or another docking station. Prefer economical
surface animation and a few meaningful foreground silhouettes. Tie local warm/
cool light spill to the real arrival state while respecting player brightness,
steady lighting, pause and reduced-motion preferences. Do not make the cabin
unreadably orange or dark.

Primary code: `celestialBodies.ts`, `bodyMaterials.ts`, `spaceScene.ts`,
`travelDirector.ts`, Game/render integration and the existing atmosphere layer.

The combat cockpit has its own projection/render pipeline. Its HUD, reticle,
rock depth and contrast need a matching polish pass; do not assume Three.js
bridge effects automatically appear there or require a wholesale 3D rewrite.

Acceptance: Anchorage and Cinder are immediately distinct, impressive through the
real window, and consistent from interior/exterior cameras; departure/arrival
and mid-journey pause/resume do not flicker or misplace the destination. Profile
performance before expanding Aurelia/Vesper.

## Milestone 6 — music and effects, with deliberate export use

Suno connection verified as `alwaysmoody1`, Pro. Last check showed 2,420 generation
credits and 27 download credits remaining; refresh balances before paid actions.
No Suno songs or effects have been generated in this planning sequence.

- Suno can create music plus Sounds one-shots/loops. Sounds currently produces
  two variations per request at one generation credit each (two total).
- Download allowance is separate. Current Pro documentation says 20 new song
  downloads/month, and repeat downloads of the same song do not use another.
  A separate Sounds exemption has NOT been established. Do not promise one.
- Preview inside Suno; export only selected assets. Use the official download
  tool without confirmation first to check whether a download credit is needed;
  if it reports `requires_credit`, obtain the user's approval before confirming.
  Do not substitute stream URLs to evade export restrictions.
- Once an approved file is bundled/hosted for DRIFT, ordinary playback, testing
  and deployments reuse that file; players do not consume Suno download credits.
- Use existing local synthesis for simple beeps/clicks. Keep ElevenLabs for Drift
  guidance and Vector announcements. No live-generation dependency in gameplay.

Proposed small effects queue (preview individually, choose before integrating):

| Cue                     | Intended sound                                               |
| ----------------------- | ------------------------------------------------------------ |
| Hologram open/close     | Gentle aged digital projection, brief and unobtrusive        |
| Target acquiring/locked | Clear two-state cue supporting the visible reticle           |
| Weapon/missile          | Short readable action effects that do not obscure guidance   |
| Rock collision          | Brief impact and failure cue, not a prolonged loud blast     |
| Warp/arrival            | Controlled charge/transition/settling beneath recorded comms |
| Docking/ambience        | Subtle mechanical mooring and optional steady engine layer   |

Check existing synthesis and recordings first to avoid duplicate sounds. Balance
levels with the music and voices, preserve sliders and no-autoplay behaviour,
and test repeated effects/focus changes. Do not start a batch of generations
without the user selecting it. User has requested capability checks and a plan,
not a paid bulk asset pack.

## Verification and release

- Add meaningful tests for collision outcomes, input capture lifecycle, settings,
  tutorial progression, save preservation, audio failures and clean disposal.
- After each milestone, run affected tests/type/build/lint as appropriate. Run
  the complete suite once the integrated work is ready; fix regressions rather
  than claiming an old pass. Format changed files only and check the diff.
- Browser-review real play: title -> newcomer preview -> guided start -> course
  -> Atmosphere -> Logbook -> Lab -> pause/replay; tactical/cockpit/chase ->
  capture -> aim/fire -> view change -> Escape -> Resume -> collision -> Retry.
- Recheck ten-chart lab, traveller log, radio/manual playback/Now Playing,
  announcement timing, theme, saved progress, Vesper and frog activity.
- Record frame time and exercise small/normal/wide viewports, reduced motion,
  hidden tabs, unavailable audio and denied fullscreen/pointer lock.
- Preserve optional private files in ignored `public/audio/`. Never deploy a
  local `dist/`, which may contain those files. Use a reviewed Git-connected
  release/clean build. Include intended bundled voice/effect files and provenance.
- Prepare an inventory and release notes for ALL intended local changes. Do not
  commit, push or deploy merely because this plan exists; publication is a later
  explicitly requested step. Verify main and the production URL after any release.

## Visual references and technical notes

These are concepts, not screenshots proving implemented features:

- [Opening and First Watch](https://chatgpt.com/library?file_id=libfile_4ad6d0cc5b8c8191a262da046a5b80ef&account_id=personal)
- [Exterior ship at Anchorage](https://chatgpt.com/library?file_id=libfile_8609cd70e11c8191b6d80d9dde60171b&account_id=personal)
- [Anchorage and Cinder arrivals](https://chatgpt.com/library?file_id=libfile_6d38acd4909c8191ae80b3bbd7574f62&account_id=personal)

Official behaviour checked in this discussion; recheck evolving service rules
when needed:

- https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API
- https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API/Guide
- https://help.suno.com/en/articles/13926209
- https://help.suno.com/en/articles/10625537

Deferred scope stays deferred: live open-source LLM tutor/conversation, additional
rooms/activities, new account infrastructure and unrelated game mechanics.

## Ready-to-use next-session instruction

> Continue DRIFT from docs/NEXT-SESSION-PLAN-2026-12-04.md and CONTINUITY.md.
> Preserve existing local work and private audio. Read the completed Milestone 0
> checkpoint and pending browser-review limitation, then
> improve combat mouse lock/fullscreen, sensitivity and reticle visibility before
> fatal asteroid collisions, First Watch, exterior and arrivals. Reuse the eight
> existing tour recordings. Complete only one agreed increment with appropriate
> checks, report the result, and stop for playtesting. No Git writes, bulk media generation or
> production deployment unless separately requested.
