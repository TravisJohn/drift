# First Watch

Refresh the local app and choose **Begin first watch**. The guide is a small blue
holographic intercom card over the rendered ship. **Explore freely / Continue
voyage** enters without guidance. Audio begins only after choosing a guided
entry or the optional welcome recording.

| Step         | Action                                                                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------------- |
| Look around  | Hold the right mouse button and drag the view.                                                                  |
| Move         | Move the drone using WASD, Space or Shift.                                                                      |
| Command deck | Follow the blue marker to the table and press E.                                                                |
| Navigation   | Select a destination and press Engage. An existing underway journey advances this step without changing course. |
| Atmosphere   | Open Ship, then Atmosphere.                                                                                     |
| Journal      | Open Logbook. Writing an entry is optional.                                                                     |
| Learning     | Open the Visual Learning Lab from Training.                                                                     |
| Finish       | Choose Explore the ship to dismiss the guide; an open learning activity stays open.                             |

Each step waits for an observed action. Listening to a clip, waiting or clicking
unrelated controls does not complete it. **Skip step** and **Skip guide** let the
player move at their own pace. **Minimise guide** keeps the voice running; Voice
off retains all written instructions. **Replay voice** repeats the current clip
while respecting the mute choice. A failed recording leaves the written guide
usable and can be retried.

Escape closes an open dashboard/activity first. Escape while roaming opens the
pause menu and pauses guidance. **Replay First Watch tour** in that menu starts
again near the command table. Replay keeps the current location, course,
companions, rewards, journal, radio library and preferences. The opening's
**Preview newcomer view** and `?firstwatch` are safe ways to inspect the first-time
presentation with a saved voyage.

Warp and arrival recordings preempt guidance, including while loading. The guide
resumes from its paused position afterwards. Before each guide clip, cabin speech
pauses; a pending low-power countdown waits until guidance finishes. Radio ducks
only during actual speech. Ship-announcement volume also controls guide volume.
Hidden tabs and the pause menu suspend guidance; closing the guide releases its
media, listeners, sizing observer and highlights. No live LLM or ElevenLabs calls
are made. All eight previously generated MP3s are bundled from
`src/audio/announcements/drift-tour-*.mp3`.

The command-table marker uses the real layout position and becomes still under
reduced motion. Dashboard hints stay clear of the command panel, with a stacked
layout on narrower screens. In the Learning Lab, a compact completion banner
leaves room for the chart. The guide mounts inside active modals so keyboard
focus can reach its controls.

Live review covered movement, E opening the deck, Atmosphere, Logbook, Training,
completion, pause/resume, mute and replay, at 1280×720 and an 800×850 dashboard.
The look and course steps were skipped in that review: native right-drag and
actual Engage/warp/arrival audio still need a manual listening/playtest pass.
Split-clip boundaries also need listening confirmation. Automated tests cover
those action gates, saved-state preservation, priority, stale playback, failures
and cleanup. The live exterior title backdrop is now integrated too.
