# DRIFT visual themes

Recorded 3 December 2026 (Sydney). Exploration and implementation brief.

## Direction selected

The author selected **Warm Retro** from three generated interior studies.
The author also wants to preserve all three directions so players can choose
their preferred look in the future. Warm Retro is the first candidate to
prototype, not an approved replacement for the whole game yet.

The approved reference is an art-direction concept, **not an actual DRIFT
screenshot or a promise of identical rendering**. It establishes materials,
colour relationships, atmosphere and console character; the existing ship
layout and camera remain the starting point.

Saved comparison image: [DRIFT: Three moods aboard a lonely starship](https://chatgpt.com/library?file_id=libfile_9303aa37c97481919feb8de6ea46b4a1&account_id=personal).

The image contains all three views, left to right: Warm Retro, Quiet Research,
Working Freighter. Keep this reference associated with the theme definitions.

## Theme catalogue

Stable IDs below are proposed for future code and saved preferences. Hex
values are starting design values, not colours measured from the image.

| ID | Display name | Surfaces and fittings | Lighting and displays | Mood |
| --- | --- | --- | --- | --- |
| `warm-retro` | Warm Retro | Warm ivory `#C8BBA2`, putty `#8B8070`, burnt orange `#B56335`, charcoal `#303331` | Amber practical lights `#FFD09A`, green readouts `#A8CA75`, cyan navigation/drone accents `#5CD8EE` | Nostalgic, tactile, quietly comforting; an ageing research vessel still cared for |
| `quiet-research` | Quiet Research | Pale grey `#C4CAC9`, cool grey `#869296`, charcoal `#30383D` | Soft neutral fixtures `#E9EFEA`, subdued cyan displays `#7FCBD7` | Precise, spacious, calm; purposeful science equipment |
| `working-freighter` | Working Freighter | Graphite `#454A45`, muted olive `#69705A`, worn ochre `#B89A4D` | Sodium amber fixtures `#EFB56A`, cyan displays `#6BC9D4`, sparse orange indicators | Practical, weathered and solitary; useful equipment and visible maintenance |

Retain the existing appearance as `classic` when introducing preferences.
Quiet Research is a separate proposed theme, not a renamed copy of the current look.

## Warm Retro visual recipe

- Paint: warm cream wall panels, darker putty kick plates and ceiling trim,
  occasional orange equipment housings. Break up large surfaces with panel
  seams and restrained wear; avoid a uniform brown or sepia overlay.
- Light: local amber pools from visible practical fixtures, quieter corners,
  readable walking routes and controls. Preserve the contrast between the
  warm cabin and the cool space outside.
- Screens: dark green backgrounds, green instrument graphics, physical
  bezels, a few chunky switches and indicator lamps. Keep text legible;
  scanlines and flicker are optional, subtle effects.
- Navigation: retain distinct interaction cues and safety/warning semantics.
  Cyan remains available for the drone and navigation hologram. Red continues
  to mean danger rather than becoming decorative room lighting.
- Props: start with the bridge console and one wall control panel. Add a
  few purposeful details inside existing collision footprints. Keep the
  quiet, maintained research-ship story rather than filling the cabin with clutter.
- Room identity: the bridge sets the style; later the lab can be cleaner,
  cargo more utilitarian, engineering warmer and cryo cooler within the
  same family of materials.

## What the current implementation requires

Inspected during this exploration:

| Area | Existing implementation | Needed change |
| --- | --- | --- |
| Structure and trim | `src/world/ship/shipBuilder.ts` owns surface, trim and room-light colours | Supply semantic theme values instead of fixed colours; allow a bridge-only override for the trial |
| Wall surfaces | `src/rendering/panelTextures.ts` generates an already-painted wall texture; the material is white | Generate a theme-aware palette/texture. A material tint alone cannot turn the current wall into clean ivory |
| Baked lighting | `src/world/ship/bakedLighting.ts` stores room light colour on geometry | Recompute or cache the affected lighting when a theme changes; an emissive-fixture recolour alone leaves the old light on the walls |
| Consoles and props | `src/world/ship/propVisuals.ts` has fixed case and glow colours | Theme the housings and display treatment; add small visual controls without changing collision |
| Screen artwork | `src/rendering/screenTextures.ts` uses procedural readouts plus coloured bridge instrument PNGs | Palette-aware readouts and suitable bridge-art variants; tinting existing multicolour artwork is insufficient for a coherent green screen |
| Geometry sharing | Ship structure is merged by surface kind | Give bridge trial surfaces independent material/texture ownership; avoid accidentally recolouring the whole ship |
| Environment and UI | Reflection environment and overlays are separate from ship surfaces | Review reflections and coordinate UI accents after the room works; preserve readable status colours |

The existing merged geometry, texture caches and baked lighting make theme
switching more involved than swapping CSS variables. They do not require a
new game engine.

## Staged implementation

### 1. Bridge trial

Build on a dedicated experiment branch. Use the actual bridge layout and
camera. Provide a development-only Classic / Warm Retro comparison under
the same destination, camera, exposure and power-cycle state.

Introduce the shared theme definition for the values this trial actually
uses: surface palette and finishes, trim, room lights, console cases and
display palette. Then implement the Warm Retro wall treatment, warm lighting
and console pass. Avoid creating a full settings system before the room works.

Review in motion: can the player see doors and controls, does the drone stand
out, does the room feel warm and lonely, and does it still perform well?
Compare normal operation, the dimmed power cycle and travel. The earlier
visual review reported a possible cruise bloom whiteout; reproduce and fix
it if present before judging the new lighting.

### 2. Interior rollout

After author playtest, extend the chosen visual language to corridors,
engineering, lab, cargo and cryo. Keep per-room accents and roles. Refine
console silhouettes and practical fixtures within the existing layout.
The concept's exact viewport, room proportions and furniture arrangement
would require separate modelling work if desired.

### 3. Player theme preferences

Proposed menu: **Settings > Appearance > Ship interior**.

Offer `classic` and `warm-retro` once each is implemented and reviewed.
Add Quiet Research and Working Freighter as their actual materials, screens
and fixtures become available; do not expose concept-only options as playable.

Store a versioned preference independently from mission progress, for example:

```json
{ "version": 1, "shipInteriorTheme": "warm-retro" }
```

Validate saved IDs and fall back to `classic` when data is invalid, missing
or no longer supported. Existing players keep their current appearance;
the new-player default is a later product decision.

For the first release, a short controlled ship-scene rebuild while paused
is acceptable: preserve gameplay state and dispose replaced GPU resources.
Measure that cost before promising instant switching. Cache or pre-bake only
if measurements justify the memory cost. Avoid unbounded texture/material
caches as players switch repeatedly.

Theme scope is initially the ship interior and coordinated UI accents.
Combat, Vesper and Hadal retain their own art directions until separately
designed. A preference should affect presentation, not difficulty, collision,
rewards, mission state or audio timing.

## Validation and guardrails

- Target remains 60 fps on Intel UHD P630 at minimum resolution. Measure
  the baseline and trial at the same resolution and camera; track frame
  time, draw calls, startup/rebuild time and resource use.
- Prefer texture detail, baked light and modest prop geometry. Heavy fog,
  real-time shadows and extra post-processing are not prerequisites.
- Exercise bridge entry, roaming, power dimming, warp and return from an
  away mission. Check cues and text in both normal and dim light.
- When preference code exists, test invalid/unknown IDs, storage failures,
  progress preservation and repeated switching/resource disposal. Run the
  normal tests, lint and build for implementation changes.
- Gameplay and personal save data remain independent of visual selection.
- Only author-approved work goes to main. No merge, push or deployment is
  authorised by this exploration brief.

## Current state

The bridge trial and first hallway extension are implemented locally. They
include theme-aware cream wall textures, warm floor and ceiling materials,
amber room/rib light, two wall practicals on the bridge with baked light pools,
cream/orange console housings, a few physical switches, an orange seat and
three original green instrument maps.
The navigation hologram and drone retain their cyan identity. The main hallway
now shares the cream wall panels, warm deck and ceiling, putty trim, amber
guide/rib lights and warm ceiling illumination. The first individual room,
the Visual Learning Lab, now shares that warm palette and includes a small
cyan holographic projector. Cargo, cryo and engineering retain their current
wall finishes and room lighting. See LEARNING-LAYER.md for the first activity.

The author approved the bridge's visual direction after playing it locally and
requested this hallway extension. Hallway visual review and hardware measurements
are still pending.

The reported jagged doorway patches were traced to the padded room floor slabs
overlapping at the same elevation. The renderer now subtracts shared areas so
each floor/ceiling location is drawn once, in both Classic and Warm Retro. It
preserves the original deck coverage, world-space texture alignment and movement
colliders. Geometry coverage and doorway raycast regression tests verify the fix;
an in-motion visual check remains pending.

Run `npm run dev:retro`, or double-click `Explore-Warm-Retro.cmd`. The dev URL
is `http://127.0.0.1:5173/?bridgeTheme=warm-retro` (use the port Vite prints if
5173 is already occupied). Begin/Continue starts directly on the bridge in
this study. **Esc > Ship interior study** offers Classic and Warm Retro;
choose one, then Resume to inspect it from the same position.

The study controls and URL override are development-only. Following production
rollout on 4 December, normal startup and production select Warm Retro for the
bridge, hallway and lab. The remaining rooms keep their existing appearance.
Development comparison choices are session-only; the
future saved-preference system remains planned. Only Classic and Warm Retro
are implemented. Both alternative concepts remain recorded above.

Switching builds the next ship visuals while paused, reapplies loaded art to
Classic surfaces, then swaps the visual group and disposes the previous
materials, geometry and owned theme textures. Gameplay controllers, journey
state, power-cycle state and mission progress are preserved. The painted
bridge and hallway surfaces take priority over optional general ship surface art during
this trial. Shared walls are partitioned by face normal: hallway-facing walls
are warm while reverse faces inside the remaining Classic rooms retain Classic.
Lighting can naturally spill through a doorway. A common doorway's small frame
may share the warm trim finish.

`src/config/interiorThemes.ts` is the first semantic theme definition;
`src/rendering/retroInstruments.ts` provides the new display artwork.
Frame-time and rebuild-time measurements still require a reachable live
browser. `debugSnapshot` includes `bridgeTheme` and `themeBuildMs` for that
measurement. The bridge visual direction has author approval; hallway appearance,
dim-light readability and the P630 budget are **not yet signed off**. The
automated preview could not reach the local server in this workspace.

The environment denied creation of the intended
`experiment/warm-retro-bridge` branch because Git metadata is read-only.
Changes remain uncommitted on `experiment/hadal-ascent`; nothing was merged,
pushed or deployed. Move the trial onto its own branch when Git writes are
available before committing it.

The initial bridge validation passed 964 tests / 85 files, lint, production
build and changed-code formatting. See the latest PROJECT_LOG.md entry for
hallway and doorway-fix validation. These checks do not replace the live visual
and hardware measurements listed above.
