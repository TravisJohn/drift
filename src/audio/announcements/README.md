# Recorded ship voices

`drift-welcome.mp3` is the original approved **Drift** welcome take, using
voice `ndrVCLEiGEt2sN97W71J` and `eleven_multilingual_v2`. It plays only when
the player chooses the optional landing briefing. No tempo or intercom DSP is
applied. Its sentence timings live in `src/content/welcomeBriefing.ts`; source
provenance is in `docs/voice/Drift-Welcome-Preview.json`.

## Vector ship comms

These six recordings are the first takes approved for DRIFT in the ElevenLabs
review flow. They use **Vector - Tec Voice**, voice ID
`NoiYxL9g25M4orC8Q0ls`, with `eleven_multilingual_v2`.

The selected generation IDs, measured durations and subtitle cues are recorded
in `docs/voice/Vector-Integrated-Announcements.json`. Runtime timing data lives
in `src/content/shipVoice.ts`; keep it aligned with these files when replacing a
take. Vite bundles the MP3s through `announcementRecordings.ts`.

- `vector-departed.mp3`: full warp preamble, countdown and engaged line.
- `vector-cooldown.mp3`: routine cabin power cooldown and low-power line.
- `vector-anchorage.mp3`, `vector-aurelia.mp3`, `vector-cinder.mp3`,
  `vector-vesper.mp3`: separate location-specific arrivals.

No ElevenLabs credentials, signed download links or live generation calls ship
with the game. The optional private radio music remains in its separate ignored
folder. These recordings are excluded from the project's MIT grant, as described
in the main README's license section.
