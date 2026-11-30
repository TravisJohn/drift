# Drift - Architecture Proposal

Status: APPROVED v1.0 (2026-11-15). Building starts at milestone M0.
Scope: the v0 vibe prototype described in PRD.md.

---

## 1. Stack

| Concern         | Choice                          | Why |
|-----------------|---------------------------------|-----|
| Language        | TypeScript (strict mode)        | Type safety across many interacting systems |
| Rendering       | Three.js (used directly)        | Direct control of the game loop and render order (see D2) |
| Build / dev     | Vite                            | Instant reload; serves static assets from `public/` |
| Tests           | Vitest (+ jsdom for UI tests)   | Same config as Vite; fast |
| Lint / format   | ESLint + Prettier               | Consistent style across sessions and models |
| UI overlays     | Plain HTML/CSS layered over the canvas | Menus and text are easier and sharper in DOM than in WebGL |
| Collision       | Custom sphere-vs-box (see D1)   | The ship is built on a grid of boxes; no physics engine needed |

No backend and no secrets in v0. Tunable values (speeds, travel duration,
debug flags) go in `src/config/`. Vite `.env` files are used only for
debug toggles (`VITE_DEBUG=true`).

---

## 2. Key design decisions (please review)

**D1 - Custom collision instead of a physics engine.**
The drone is a sphere, and the ship is built from grid-aligned boxes (walls,
floors, props). Sphere-vs-box collision with sliding is about 100 lines,
predictable and fully unit-testable.
Trade-off: no physics on loose objects. If we later want crates the drone can
push, add Rapier then. That only touches the `physics/` module.

**D2 - Two scenes, rendered in layers. This is how the windows work.**
- `SpaceScene`: stars, planets, nebula, and the ship's exterior hull.
- `InteriorScene`: the inside of the ship.

Each frame renders SpaceScene first (with the camera rotated to match the
interior view), clears depth, then renders InteriorScene on top. Windows are
openings in the interior geometry, so space shows through them. During
autopilot the ship never actually moves: the SpaceScene content moves around
the ship, so the interior stays still and collision stays simple.
The cinematic "outside" view renders only SpaceScene from an orbiting camera.

**D3 - Three separate state machines, kept apart on purpose.**
- `AppState`: Title, Playing, Paused.
- `ShipState`: Docked → Departing → Cruising → Arriving → Docked, carrying
  the current destination and travel progress (0..1).
- `PlayerMode`: Roaming, AtHelm, AtTerminal, CinematicView.

Because these are independent, you can roam (PlayerMode) while cruising
(ShipState), which is the core idea of the PRD. All three are pure
TypeScript with no Three.js imports, so they can be tested exhaustively.

**D4 - Content is data, not code.**
Ship layout, destinations, AI voice lines, the audio list and terminal
placement live in `src/content/` as typed data. Tuning the vibe (new line,
longer trip, moved room) should not need logic changes.

**D5 - Puzzles plug in behind an interface.**
The AWS MLE side quest connects through a `PuzzleModule` interface and a
`PuzzleRegistry`. v0 ships one `PlaceholderPuzzle`. Adding a real puzzle
means adding a module and registering it, with no changes to movement,
camera or travel code (PRD success criterion 4).

**D6 - Systems talk through a typed event bus.**
Example: the helm emits `travel:requested`; the TravelDirector,
NarrativeDirector and AudioManager each react independently. This keeps
modules decoupled; the trade-off is that flows are harder to trace, so each
event type is documented in `core/events.ts`.

**D7 - Build in grey boxes first, swap in art second.**
The full loop is built with plain boxes and spheres first (milestones M1-M5),
then the CC0 models and lighting go in (M6). This lets us test the feel of
movement, pacing and travel early, before art time is spent.

**D8 - A fixed-timestep simulation.**
Game logic updates at a fixed 60 Hz, and rendering interpolates between
updates. Movement then behaves the same at any frame rate, and logic tests
are deterministic.

---

## 3. Folder structure

```
drift/  (project root: D:\WEB PROJECTS\game_app_poc)
  PRD.md
  ARCHITECTURE.md
  PROJECT_LOG.md
  ASSETS.md                  credits + license for every third-party asset
  index.html
  package.json, tsconfig.json, vite.config.ts, .eslintrc, .prettierrc
  public/
    models/                  CC0 .glb files
    audio/                   author-supplied music and ambience (see section 6)
    textures/
  src/
    main.ts                  bootstraps Game
    game.ts                  wires systems together; owns the loop
    config/
      gameConfig.ts          speeds, durations, camera tuning, debug flags
    core/
      loop.ts                fixed-timestep loop
      events.ts              typed event bus + event catalog
      input.ts               keyboard/mouse, right-drag look, action mapping
      assets.ts              GLTF/texture loading with progress + error reporting
    state/
      appState.ts
      shipState.ts
      playerMode.ts
    physics/
      colliders.ts           box colliders built from the ship layout
      sphereCollision.ts     sphere-vs-box resolve-and-slide
    rendering/
      renderer.ts            layered render: SpaceScene then InteriorScene
      lighting.ts            interior mood lighting, flicker effects
    world/
      ship/
        shipBuilder.ts       layout data -> meshes + colliders
        cryoPods.ts          sleeping crew props, breathing glow
      space/
        spaceScene.ts
        starfield.ts         parallax stars, speed streaks during cruise
        celestialBodies.ts   planets/star/nebula for destinations
    player/
      droneController.ts     hover movement: acceleration, damping, bob, tilt
      droneVisual.ts         places the model, runs its animation, lights + ground shadow
      droneModel.ts          the drone's geometry: hull, visor eye, thrusters, antenna
      droneAnimation.ts      blink, beacon, thruster tilt and glow, eye glance (pure)
      followCamera.ts        orbit camera with wall-avoidance
    interaction/
      interactable.ts        Interactable interface
      interactionSystem.ts   proximity, focus, "Press E" prompt
      helm.ts                opens destination menu, starts autopilot
      terminal.ts            opens puzzle overlay via PuzzleRegistry
    travel/
      travelDirector.ts      departure -> cruise -> arrival timeline
      cinematicCamera.ts     exterior orbit shots during travel
    learning/
      puzzleModule.ts        PuzzleModule interface
      puzzleRegistry.ts
      puzzles/placeholderPuzzle.ts
    narrative/
      narrativeDirector.ts   event -> AI line triggers, cooldowns, no repeats
    audio/
      audioManager.ts        music/ambience layers, crossfades, volume, missing-file warnings
      audioLibrary.ts        which files exist per folder (pure; shared with the Vite plugin)
      audioLibrarySource.ts  startup fetch + live pushed updates of the file listing
      trackRotation.ts       which file of a folder plays next (pure)
    ui/
      hud.ts                 interaction prompt, subtitle line for AI voice
      destinationMenu.ts
      terminalOverlay.ts
      titleScreen.ts
      pauseMenu.ts
      styles.css
    content/
      shipLayout.ts          room grid, doors, windows, prop placement
      destinations.ts
      aiLines.ts
      audioManifest.ts
      terminals.ts           which terminal sits where, and which puzzle it opens
  tests/                     mirrors src/; e.g. tests/state/shipState.test.ts
```

---

## 4. Module responsibilities and contracts (summary)

| Module | Input | Output | Notes |
|---|---|---|---|
| `core/loop` | requestAnimationFrame | `update(dt)` at fixed 60 Hz, `render(alpha)` | Caps catch-up steps to avoid a spiral after a tab switch |
| `core/input` | DOM events | Action state (`move`, `look`, `interact`, `pause`, `toggleView`) | Gameplay never reads raw key codes |
| `state/*` | Events | New state + emitted transition events | Pure, no Three.js; invalid transitions throw in dev |
| `physics/*` | Sphere position/velocity, colliders | Corrected position/velocity | Pure math, heavily tested |
| `player/droneController` | Actions, dt, colliders | Drone transform | Movement disabled outside Roaming mode |
| `interaction/*` | Drone position, Interactables | Focused target, `interact:*` events | |
| `travel/travelDirector` | `travel:requested` | ShipState progress, SpaceScene motion, arrival event | Duration from config (60-120 s) |
| `learning/*` | Terminal id | Overlay content; `puzzle:completed` (future) | v0: placeholder only |
| `narrative/narrativeDirector` | Game events | Subtitle lines + optional voice audio | Data-driven from `content/aiLines.ts` |
| `audio/audioManager` | Events, manifest | Playback | A missing file logs a warning and stays silent; never crashes or fails without a log |
| `rendering/renderer` | Both scenes, active camera | Frame | Owns the layered render order (D2) |

---

## 5. Testing strategy

- **Unit (most tests):** the state machines, collision math, the travel
  timeline (progress at time t, phase changes), the interaction focus rules,
  the puzzle registry, narrative trigger rules (cooldowns, no repeats), the
  input mapping, and audio manifest checks.
- **Content validation tests:** every destination has a body and arrival
  line, every terminal points to a registered puzzle, the ship layout has no
  unreachable rooms, and every audio entry has a path. These catch broken
  data before playtesting.
- **UI (jsdom):** menus open and close and send the correct events.
- **Manual playtest checklist** in `PROJECT_LOG.md` for each milestone: feel,
  pacing, no soft-locks, and frame rate (shown on a debug overlay).
- Rule: every milestone adds tests alongside the feature, and the suite must
  pass before moving on.

---

## 6. Audio you'll supply

Each key below is a folder under `public/audio/`. Drop `.ogg`, `.mp3` or
`.wav` files into it under any name; several files in a folder take turns.
The extra `music/` folder is a shared playlist for every music key that has
no files of its own. Files can be added, replaced and deleted while
`npm run dev` is running: `tools/audioLibraryPlugin.ts` lists the folders
(`/audio/library.json`) and pushes each change to the running game, and
`AudioManager.setLibrary()` applies it without a reload. A build includes
the files present at build time. An empty folder means that sound runs
silent with one logged warning. (`.mp3` adds a few ms of padding, so prefer
`.ogg` or `.wav` for a single-file loop that clicks.)

| Key                 | Type   | Use |
|---------------------|--------|-----|
| `music_roaming`     | loop   | Quiet music while docked or wandering |
| `music_cruise`      | loop   | Music during autopilot travel (crossfades in) |
| `amb_ship_hum`      | loop   | Constant interior hum |
| `amb_engine_cruise` | loop   | Engine rumble layered on during travel |
| `amb_cryo_bay`      | loop   | Pod hum / breathing machines (cryo bay only) |
| `sfx_drone_hover`   | loop   | Drone hover; pitch follows speed |
| `sfx_ui_blip`       | one-shot | Menu and prompt sounds |
| `sfx_depart`        | one-shot | Autopilot engage |
| `sfx_arrive`        | one-shot | Arrival sting |
| `sfx_terminal`      | one-shot | Terminal on/off |

Optional: short AI voice clips per line. Subtitles work without them.

---

## 6b. Rendering additions after v0 (2026-11-16)

Added by the visual pass; details and measurements are in PROJECT_LOG.md.

- `rendering/renderPipeline.ts`: offscreen HDR frame, bloom, ACES tone
  mapping, FXAA. The layered draw (D2) is unchanged.
- `rendering/interiorPass.ts`: depth pre-pass so hidden pixels are not lit.
- `rendering/adaptiveResolution.ts`: holds frame rate by adjusting pixels.
- `rendering/panelTextures.ts`, `rendering/environment.ts`,
  `rendering/glslNoise.ts`: generated surfaces, reflections, shared noise.
- `world/ship/bakedLighting.ts`, `boxesGeometry.ts`, `trim.ts`: room light
  and shadow computed once at startup; merged textured structure; trim.
- `world/space/starLook.ts`, `skyDome.ts`, `bodyMaterials.ts`: star look,
  distant sky and nebula, procedural planet/sun/ring shaders.

Added later the same day:

- `audio/intercomEffect.ts`: music routed through a Web Audio "intercom".
- Ship dashboard: `travel/dashboardCamera.ts`, `world/ship/shipHologram.ts`,
  `ui/dashboardModel.ts`, `ui/dashboardOverlay.ts`, `content/shipSystems.ts`.
  It lists PuzzleRegistry modules: the entry point for AWS training.
- `rendering/screenTextures.ts`: generated console readouts.
- Author-supplied art: `content/artManifest.ts`, `art/surfaceArt.ts`,
  `tools/artLibraryPlugin.ts`, `tools/mediaScan.ts`; prompts in
  `ART_PROMPTS.md`. Folders under `public/art/`.

Added 2026-11-18 (experiment branches, not yet on main):

- Drone: `player/droneModel.ts` (geometry), `player/droneAnimation.ts`
  (blink, beacon, thruster tilt; pure).
- Ship exterior: `world/space/exterior/hullPlan.ts` (hull shape derived
  from the room layout; pure), `hullGeometry.ts` (loft, chamfered blocks,
  surface detail), `hullTexture.ts` (generated plating). `shipExterior.ts`
  assembles them.
- `audio/shipHum.ts`: the ship hum synthesized live with Web Audio.
- Shared: `core/random.ts` (seeded random), `rendering/pulse.ts` (blink timing).
- Tether: `physics/tether.ts` (soft limit outside; pure), `player/warningBeat.ts`
  (alarm rhythm; pure), `audio/warningBeep.ts` (synthesized beep).
- Command deck (branch experiment/holo-dashboard): the dashboard is the
  hub. `ui/dashboardOverlay.ts` is the shell (tabs, keys, status column);
  each tab is a panel in `ui/dashboard/` (`panel.ts` interface,
  `navigationPanel.ts` + `starChart.ts`, `simplePanels.ts` for cameras,
  ship, tactical and training). Set course from it uses the same travel request as
  the helm; places carry a `chart` position in `content/destinations.ts`.
- Tactical combat (2026-11-18, branch experiment/combat; PRD section 10):
  a 2D top-down fight on the hologram, reached from the dashboard's
  Tactical tab. `src/combat/` holds the rules and nothing else touches
  them: `combatSim.ts` (one fixed step in, CombatEvents out; seeded
  random), `flight.ts` (forward flight: speed and drift notches, the
  ship never rotates), `weapons.ts` (laser heat, aim-based lock,
  missiles), `enemyAi.ts` (raiders circle, lead their shots and launch
  homing missiles), `combatMath.ts` + `vec2.ts`
  (aim-ahead and swept hit tests, ported from the STARFALL prototype),
  `combatTypes.ts`. Reacting to events: `combatRenderer.ts` (Canvas 2D
  hologram, particles), `combatSounds.ts` (synthesized),
  `content/combatLines.ts` (the AI's lines). `ui/combatOverlay.ts` owns
  the screen, keys and mouse; the game steps it in `update` and draws it
  in `render`, and skips the 3D view while it is open. Three views share
  one fight behind `combatView.ts` (`CombatView`): `combatRenderer.ts`
  (tactical, top-down), `cockpitRenderer.ts` (first person, ported
  from STARFALL), with `cockpitCamera.ts` for its projection and
  screen-to-aim maths, and `chaseRenderer.ts` (third person, from just
  behind the pilot's fighter; experiment/chase-view), which extends the
  cockpit renderer through its protected hooks and places the eye with
  `chaseCamera.ts`. C steps tactical, cockpit, chase. `holoMap.ts` draws the small 2D map
  of everything around the ship, used as the tactical corner radar and
  the cockpit's console hologram. Space is endless: no arena edge, rocks
  recycle around the ship. Player mode
  `inCombat`; events `combat:started` / `combat:ended`. All tuning in
  `gameConfig.combat` (and `audio.combatSounds`).

Rule of thumb for new work: anything static should be baked at startup,
not paid for per frame - the target includes integrated graphics.

---

## 6c. Hadal ascent (approved 2026-11-29, branch experiment/hadal-ascent)

An underwater climbing away mission (PRD section 11). `src/ascent/` holds
it, and like `combat/` and `salvage/` nothing else touches its rules.

| File | Job |
|---|---|
| `content/hadalLevel.ts` | The climb as text rows: rock, platforms (solid like rock), start, checkpoints, surface exit |
| `ascent/ascentLevel.ts` | Rows to a tile grid, plus validation (pure) |
| `ascent/tilePhysics.ts` | Box-vs-tile collision, one axis at a time; ground and ceiling contact. Every solid tile (`isSolid`: rock and platforms) blocks every side (pure) |
| `ascent/robotController.ts` | Run, jump (coyote time, jump buffer), swim strokes, slow sink (pure) |
| `ascent/ascentRun.ts` | `step(dt, input)` returns events: jumped, landed, checkpoint, fell, surfaced (pure) |
| `ascent/enemies.ts` | Enemy patrols from R cells, bumps (knockback, a stroke lost, a moment of safety), respawn away from the robot (pure) |
| `ascent/extractor.ts` | Aim direction, the travelling bolt, hits on enemies, solid tiles stop it (pure) |
| `ascent/fightVisuals.ts` | Enemies, bolt, aim arc and arrow, hit bursts: built once, moved per frame |
| `ascent/ascentCamera.ts` | Side follow camera with look-ahead and an upward lean (pure maths) |
| `ascent/robotPose.ts` | `RobotAnimator`: the frog-bot's leg and body pose from what the robot does (stand, hop, leap, kick, sink, land) (pure) |
| `ascent/robotModel.ts` | The armoured mech with frog-style hind legs, 28 small meshes, posed each frame from a `RobotPose` |
| `ascent/seaLook.ts` | Depth rules for the look: water colour and daylight by depth, per-tile shade, exposed tops, marine snow drift (pure) |
| `ascent/ascentScene.ts` | The world, built once: instanced rock and platforms with baked shade, sediment tops, glowing platform strips, an unlit backdrop, marine snow, daylight and the robot's headlamp |
| `ascent/ascentRenderer.ts` | Draws its own scene through the game's existing WebGLRenderer |
| `ascent/ascentSounds.ts` | Synthesized effects; optional `music_hadal` folder (A4) |
| `ui/ascentOverlay.ts` | Depth and battery HUD, pause, results; owns its keys while open |

Coordinates: x right, y up, one unit per tile; the level's bottom row is
y = 0. The robot is an axis-aligned box (its centre and half size).

Decisions:
- One renderer: the mission renders through the game's WebGLRenderer, not
  a second GL context. While it is open the ship view is skipped, as for
  Vesper and combat.
- Save: the "Hadal surfaced" flag is optional in the checkpoint record, so
  saves made before it still load (A2).
- Wiring (A2): player mode `onAscent`; events `ascent:started` /
  `ascent:ended`; destination `hadal` with an `ocean` body kind; Tactical
  tab entry while docked there. Tuning in `gameConfig.ascent`.

Milestones: A1 grey boxes (level, physics, controller, run, plain boxes,
dev shortcut), A2 story wiring, A3 look (measured on the P630), A4 sound,
HUD polish and playtest fixes. After the fight was added, a playtest pass
(2026-11-30) did B1 solid platforms, B2 the taller branching map, B3 the
frog-bot and B4 the dark sea, which together are most of A3. A2 and A4
remain.

---

## 7. Build milestones (for Fable)

Each milestone ends with: tests passing, a playable build, a PROJECT_LOG.md
entry, and a git commit.

| # | Milestone | Done when |
|---|---|---|
| M0 | Scaffold: Vite + TS + Vitest + ESLint, git init, folder skeleton, loop + event bus | `npm run dev` shows a canvas; `npm test` passes |
| M1 | Drone in a grey box room: input, hover controller, collision, follow camera | Moving around feels good; no clipping through walls |
| M2 | Full ship in grey boxes from `shipLayout.ts`: 5 rooms, corridors, windows | Every room reachable; content validation tests pass |
| M3 | Interaction + helm + destination menu + ShipState | Can pick a destination and engage autopilot |
| M4 | SpaceScene, layered render, TravelDirector, cinematic camera, arrival | Stars visible through windows; can roam during cruise; arrival changes the view |
| M5 | Terminal + PuzzleRegistry + placeholder overlay; NarrativeDirector + subtitles | Full v0 loop playable start to finish in grey boxes |
| M6 | Art + atmosphere: CC0 models, lighting, cryo pods, audio manager wired to your files | Ready for the vibe test |
| M7 | Title/pause menus, performance pass (60 fps), playtest against PRD success criteria | v0 complete |

M5 is the first point where the whole loop can be judged. If the feel isn't
working there, we adjust before spending time on art.

---

## 8. Risks

- **The vibe is subjective.** Mitigation: grey-box playtests from M1 onward,
  with tuning values kept in config so changes are quick.
- **Mixing CC0 packs** from different authors can look inconsistent.
  Mitigation: pick one main kit for the interior, keep the rest minimal, and
  unify the look with lighting and color.
- **Layered rendering (D2)** can show seams at window edges or a camera
  mismatch. Mitigation: prototype it early in M4 and fall back to a cubemap
  skybox if needed.
- **Browser audio autoplay rules:** audio can only start after a user click.
  The title screen "Start" button unlocks it.
