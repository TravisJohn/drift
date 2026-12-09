# dbt practice aboard DRIFT

This first prototype lives on `experiment/dbt-lab` in the separate
`.release/DRIFT-Experiments` repository. It implements the approved mockup:
one navy glass workspace over the blurred, live ship, with conversational
instructions on the left and a simple YAML editor on the right.

## Try it

Run `Explore-Dbt-Lab.cmd` in this experiment repository, or start:

```sh
npm run dev -- --host 127.0.0.1 --port 5197 --strictPort
```

Open `http://127.0.0.1:5197/?dbt` and choose Explore freely / Continue voyage.
The development shortcut opens practice over the existing cabin view. Normal
entry also offers **Training > dbt practice** on the command deck. In this
experiment the physical Learning Lab terminal opens dbt; the ten-chart archive
remains available through Training and the existing `?learning` shortcut.

The first authored conversation asks for a `schema.yml` entry naming and
describing `fuel_transfers`. A successful check introduces a second instruction:
document the `transfer_id` column. Descriptions accept the learner's own words.
Feedback checks structure and the presence of non-empty descriptions; it does
not assess the meaning of prose. Finish practice explicitly returns to roaming.
The header return button or Escape leaves at any time.

## Editor and guide

- Instructions stream from authored text. Show full message reveals them
  immediately; reduced motion uses immediate text. Hidden tabs pause streaming.
- Need a hint provides the current step's clue without replacing the editor.
- Enter retains space indentation; Tab moves keyboard focus. Ctrl/Command+Enter
  checks the file. The host contains keyboard input so typing cannot fly the drone.
- Reset asks for an inline confirmation before replacing the draft.
- The draft and current instruction save under `drift.dbt-lab.v1`, independently
  of voyage progress and the logbook. Storage failures fall back to this visit's
  memory. Completion must be checked again after editing or reopening.
- Ship rendering, travel and the existing soundscape continue. The interface
  does not start new music or override mute, volume or hidden-page behaviour.

## What Check file does

The browser's `yaml` parser validates syntax and parses properties before the
lesson checks its model/column requirements. Comments, quoted strings, flow
collections and folded descriptions are handled as YAML. Duplicate keys,
wrong property placement, blank descriptions, wrong names, excessive alias
expansion and oversized documents produce feedback. This is a local YAML
practice checker, without a dbt runtime, SQL execution, warehouse or live tutor.
It is not a complete validator for every dbt property.

The starter retains `version: 2` from the approved image. The property-file
version is optional for this exercise; if present it must be 2. It does not
identify the installed dbt version. This first exercise documents an assumed
SQL model; creating YAML alone does not transform or reconcile fuel data.

References consulted: [dbt model properties](https://docs.getdbt.com/reference/model-properties),
[descriptions](https://docs.getdbt.com/reference/resource-properties/description),
and the [YAML parser documentation](https://eemeli.org/yaml/).

## Implementation

`src/content/training/dbt.ts` owns the lesson and script. `DbtLab` implements
the existing `PuzzleModule` contract with `presentation: 'coding'`.
`PuzzleOverlay` supplies its modal, focus containment, close/completion lifecycle
and real location label; chart modules retain their existing presentation.
`dbtValidation.ts` owns pure lesson checks, and `dbtLab.css` scopes the layout.
There are no new rendering contexts, audio contexts or external runtime calls.
