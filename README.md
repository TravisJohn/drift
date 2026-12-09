# DRIFT

DRIFT is a quiet browser space game. You are a maintenance drone aboard a research vessel whose crew is in cryosleep. Explore the ship, fly tactical combat drills, and warp to Vesper Station to recover energy cells from a station under blackout.

**Play now: [drift-psi-swart.vercel.app](https://drift-psi-swart.vercel.app)** (desktop browser with keyboard and mouse)

Built with Three.js, TypeScript and Vite. No backend, no accounts, no environment variables.

## Project status

Version 0.1.0 is a playable prototype.

| Area                                                        | State                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Ship exploration, helm travel, cinematic flight             | Playable                                                                                                                 |
| Command deck (navigation, power, tactical, ship tabs)       | Playable                                                                                                                 |
| Tactical and cockpit combat drills                          | Playable                                                                                                                 |
| Vesper Station blackout away mission and companions         | Playable                                                                                                                 |
| Browser save (docked location, Vesper progress, companions) | Playable                                                                                                                 |
| Visual Learning Lab                                        | Ten beginner chart lessons and activities. See [docs/LEARNING-LAYER.md](docs/LEARNING-LAYER.md). |
| Traveller's Log                                           | Personal notes, retained drafts and journey records in the blue holographic command deck. |
| Touch and mobile controls                                   | Not supported                                                                                                            |

## Play

Use a desktop browser with WebGL, a keyboard and a mouse. Choose **Begin first watch** for a guided introduction, or **Explore freely / Continue voyage** to enter directly. Hold the right mouse button to look around, move with **WASD**, use **Space** and **Shift** to change altitude, and press **E** to interact. Press **V** to switch to the exterior view.

At the bridge command deck, set a course for **Vesper Station**. After docking, open **Tactical** and deploy on the **Vesper Station blackout** mission. The game saves docked progress and recovered companions in your browser.

Combat drills now begin at **Ready to fly**. Choose **Play** to lock the mouse
inside the game, or **Play fullscreen** for monitor fullscreen. **Esc** releases
the mouse and pauses; click **Resume** to capture it again. Losing focus or
switching tabs also pauses. If the browser cannot grant mouse lock, choose
**Play with free cursor**; moving outside the play area pauses this fallback.
The pause/start screen provides **Locked mouse sensitivity**, **Reticle size**
and **Restore defaults**. These preferences save on this device separately
from voyage progress. **C** cycles tactical, cockpit and chase views.

Touching a solid asteroid ends the combat drill, even with full shields. The
**Collision — Ship lost** screen offers **Retry** or **Return to deck**. Retry
starts a fresh drill and waits for Play before locking the mouse again. Dim
distant debris is background scenery.

## Run locally

Install [Node.js 24 LTS](https://nodejs.org/) and run these commands from the project folder.

```sh
npm ci
npm run dev
```

Open `http://localhost:5173`. On Windows, `Play-DRIFT.cmd` installs dependencies when needed and opens the local game.

### Warm Retro bridge and hallway study (local exploration)

Run `npm run dev:retro`, or double-click `Explore-Warm-Retro.cmd`, to start
directly on the bridge. Press **Esc**, choose **Classic** or **Warm Retro**
under **Ship interior study**, then **Resume** to compare from the same
position. Warm Retro is the normal local and production appearance for the bridge,
main hallway and Visual Learning Lab. The development comparison does not save
a theme preference; the other rooms retain their existing appearance. See
[the visual theme brief](docs/VISUAL-THEMES.md) for the three reference looks
and the remaining playtest and performance checks.

### dbt practice experiment

Run `Explore-Dbt-Lab.cmd`, then Explore freely / Continue voyage, to open a
simple YAML editor over the softly blurred live ship. Scripted instructions
guide model and column documentation with local YAML checks, hints and saved
drafts. Ship ambience continues with your existing settings. Return to ship or
Esc closes practice. The command deck's Training tab also offers dbt practice;
the physical Learning Lab terminal opens it in this experiment. The chart
archive remains available through Training. See [the practice guide](docs/DBT-LAB.md).

### First learning room

At the command deck, choose **Training > Visual Learning Lab** to open the
chart archive. The room's west-wall terminal opens dbt in this experiment;
the `?learning` shortcut still opens the charts directly in the lab.
The **Chart library** selector and Previous/Next chart controls
navigate ten displays: Pareto, learning curve, confusion matrix, ROC,
precision–recall, residual, box plot, correlation heatmap, calibration and
feature importance. Each uses fictional space data. Choose **Learn** for
three short explanations, or **Activity** for one beginner question.
Pareto uses two selectable bars; the other charts use a single answer.
Hints, retries and instant text reveal are available. Close with **Esc** or
the close button; after a correct answer, **Return to the room** finishes the
session. The rendered room and ship audio continue around the screen.

The station uses the approved aged phosphor design: a local digital font,
translucent green projections, amber chart traces and a worn cream control
strip. Side displays read live ship power/location and drone position, speed,
tether strain and companion count. Their schematic traces are decorative.
**Projection** and **Screen age** adjust the look for this visit; **Test signal**
previews the occasional brief transmission glitch. **Room view** hides the
projections while keeping the station open; **Close** / **Esc** returns to roaming.
Reduced motion disables signal glitches. No appearance setting is saved yet.
Switching charts starts a fresh lesson; learning history is not saved.
Hidden tabs pause recordings, synthesized hum and intercom static. Radio also
pauses unless Background listening is enabled for this visit; returning resumes
at the existing track position. Active-app audio continues during chart
navigation. Radio requires its own Play action after Begin/Continue.

For a direct local preview, run `npm run dev:learning` or double-click
`Explore-Learning-Lab.cmd`. Begin/Continue opens the station in the warm lab.
The `?learning` shortcut is development-only. The command deck's **Training**
tab also opens the lesson. No LLM, account, score history or backend is used.

### Traveller's logbook

At the bridge command deck, open **Logbook** (tab **6**). The archive uses
an aged blue phosphor display, numbered records, local dates and a split index/reading
view. Departure and arrival records appear as journeys happen. **New entry**
opens a personal note; **Seal entry** adds it to the archive with the current
location. An unfinished draft is retained when you switch tabs, close the
dashboard or leave the page.

The ship projection uses the actual exterior hull, modules, dish and engine
geometry. Three independently paced Python streams fill a full-height side
projection, with processing banners, a queue, event playback, spectrum bars and
buffer blocks around every dashboard tab. Journey and system readings remain
live in the lower rail. The code and peripheral traces are decorative playback
and are never executed. Hidden pages and reduced motion pause the instruments;
compact screens give the archive and controls priority over decorative panels.

The three bridge consoles have worn chamfered bezels, recessed blue displays,
physical keys, vents and amber indicators. Navigation survey, command/vessel
schematic and reactor diagnostics have distinct artwork, with a moving ticker
and a small processing strip. Their textures are generated once; the existing
render loop animates shader uniforms without extra lights or a second renderer.

The archive is saved in this browser on this device, separately from ship
progress. If browser storage is unavailable, the screen reports session-only
memory. No account, remote service or generated diary text is used.

For a direct local look, run `npm run dev:logbook` or double-click
`Explore-Traveller-Log.cmd`, then Begin/Continue. The `?logbook` development
shortcut opens the warm bridge directly on the archive.

## Develop

The command deck's **Ship → Atmosphere** terminal controls cabin lighting,
sound layers and the shared onboard radio. Press Play to start music; Now
Playing transmissions announce each new song while a small player follows
you around the ship. See [the station guide](docs/ONBOARD-RADIO.md) to curate
the public playlist and configure background listening.

The opening frames the actual RV DRIFT hull against a vast procedural planet,
with a sunlit horizon, thin atmosphere and sparse stars. The orbital menu uses
aged digital lettering. A slow camera move becomes still with reduced motion; narrower windows
place the ship above the menu. Entering restores the saved location's space view.
Choose **Explore freely**, or **Continue voyage** when a checkpoint exists.
Open **About your voyage > Hear the welcome** for an optional 22-second
recording in the custom Drift voice, with captions, pause/resume, replay and a
written transcript. Collapsing About pauses playback; reopening it waits for
Resume. Audio never starts automatically, pauses when the tab is hidden, and
stops before gameplay begins.

**Begin first watch** starts a small blue holographic guide with eight existing
Drift recordings. Each step waits for a player action: look, move, open the deck,
engage a course, visit Atmosphere and Logbook, then open the Learning Lab.
Voice mute/replay, minimise, Skip step and Skip guide are always available.
**Esc > Replay First Watch tour** restarts the guide while keeping the voyage,
companions, journal and preferences. The opening's **Preview newcomer view**
also preserves saved progress; `?firstwatch` selects that presentation directly.
See [the First Watch guide](docs/FIRST-WATCH.md) for playback and tour behaviour.

For the local preview used in this session, run
`npm run dev -- --host 127.0.0.1 --port 5174 --strictPort` and keep that terminal
open. Vite prints the active address; an already-open tab can show an old screen
after its server stops, while a fresh load cannot connect.

Vector's recorded announcements now cover warp departure, cabin power cooldown
and each destination's arrival. Their subtitles follow the recordings; the radio
briefly dips underneath speech. Departure lasts about 10.2 seconds to match the
countdown, and cabin dimming starts on the low-power line. Ship announcements
honour the atmosphere volume control, pause/hidden-tab behaviour and steady
lighting preference. Playback uses bundled MP3s without live ElevenLabs calls.

```sh
npm test          # Vitest
npm run lint      # ESLint
npm run build     # TypeScript check and production build into dist/
npm run preview   # serve the built dist/ locally
```

Run Prettier on the files you change rather than the whole tree, for example `npx prettier --write src/learning/myPuzzle.ts`.

Where things live:

| Folder                                         | What it holds                                                |
| ---------------------------------------------- | ------------------------------------------------------------ |
| `src/core`                                     | Game loop, input, event bus                                  |
| `src/state`                                    | Pure state machines and the browser save (`gameProgress.ts`) |
| `src/world`, `src/rendering`                   | Ship geometry, space scene, renderer                         |
| `src/player`, `src/physics`, `src/interaction` | Drone, collisions, press-E interactions, companions          |
| `src/travel`                                   | Helm destinations, warp, cinematic camera                    |
| `src/combat`                                   | Tactical and cockpit combat drills                           |
| `src/salvage`                                  | Vesper Station blackout (pure rules, 2D renderer, sounds)    |
| `src/learning`                                 | Learning-layer plug-in seam (placeholder only)               |
| `src/narrative`, `src/content`                 | Ship AI lines and all game content as data                   |
| `src/audio`, `src/ui`                          | Sound, overlays, menus, command deck                         |
| `src/config/gameConfig.ts`                     | Every tuning number in one place                             |
| `tests/`                                       | Mirrors `src/`                                               |

More background:

- [PRD.md](PRD.md) - the original goal and scope
- [ARCHITECTURE.md](ARCHITECTURE.md) - module structure and contracts
- [PROJECT_LOG.md](PROJECT_LOG.md) - every decision and milestone, newest at the bottom
- [docs/LEARNING-LAYER.md](docs/LEARNING-LAYER.md) - how to continue the learning side
- [docs/Vesper-Handoff.md](docs/Vesper-Handoff.md) - Vesper mission design notes

## Deploy

The build is a static site in `dist/`.

**Vercel (recommended).** Import this GitHub repository at [vercel.com/new](https://vercel.com/new). `vercel.json` already sets the Vite framework preset, `npm ci`, `npm run build` and the `dist` output folder, and `package.json` pins Node.js 24. Every push to `main` then redeploys.

**Any static host.** Run `npm run build` and upload the contents of `dist/`.

### Keep local media private

Vite copies everything in `public/` into the build. Optional soundtrack files you drop into `public/audio/` are git-ignored, so Git-connected deploys never include them. A build made on your own machine does include them, so deploy from GitHub (or a clean clone) rather than uploading a local `dist/`. `.vercelignore` keeps them out of Vercel CLI uploads too. See [the audio folder guide](public/audio/README.txt). The public build uses the built-in ship ambience and Vesper synth score.

## Contributing

Issues and pull requests are welcome. Keep tuning values in `gameConfig.ts`, keep game rules pure and tested, and add tests with every change. CI runs tests, lint and the build on each push and pull request.

## License

DRIFT's project code and documentation are available under the [MIT License](LICENSE). Third-party dependencies retain their own licenses. The included artwork and cabin voice recordings are supplied for running DRIFT and are excluded from the MIT grant. Optional drop-in soundtrack recordings are distributed separately by their respective rights holders.
