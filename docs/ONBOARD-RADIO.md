# Onboard radio and ship atmosphere

Open the command deck, select **Ship → Atmosphere**, then press **Play radio**.
Lighting and sound controls apply immediately. Night Watch, Quiet Study and
Deep Cruise set a mood without starting music. Each sound layer has its own
slider and mute button. Steady lighting holds the cabin lights and disables
fixture flicker; the existing power-cycle controls remain under Ship → Systems.
Changing those controls leaves steady mode.

Preferences are saved on the current device when Remember my settings is on.
Playback always begins on standby. Background listening is a separate opt-in
for the current visit; it keeps only the radio playing while the hidden game's
simulation and other sounds wait. Returning resumes the same track. A new song
shows a brief Now Playing transmission; the small transport stays with the
drone across rooms and activities.

## Curating the shared station

All players receive the same station playlist, with independent playback clocks.
This is a repeating playlist, not a synchronized live broadcast or a public
upload service.

The station is configured in `public/radio/station.json`. With an empty `tracks`
array, it reads the existing `public/audio/music/` folder listing. Drop MP3 files
there for local testing, then use **Reload station** in the atmosphere terminal.
The title comes from the filename, without the extension. Several songs rotate
in filename order and repeat; one song repeats on its own.

For the public station, list hosted tracks explicitly with their title and artist:

```json
{
  "name": "Drift FM · Deep Space Radio",
  "tracks": [
    {
      "title": "Your song title",
      "artist": "Your artist name",
      "url": "https://your-media-host.example/your-song.mp3"
    }
  ]
}
```

Replace the example URL with an actual HTTPS media URL that permits playback
from the production site. Same-site paths beginning with `/` also work when the
corresponding audio asset is deliberately included in that deployment. Host the
audio as audio/mpeg and allow byte ranges for efficient MP3 loading. The player
loads one song at a time and skips unavailable files, stopping with a retry
message if the entire station is unavailable. An empty deployment shows an
honest awaiting-transmission state.

The existing ignored local soundtrack files remain private. A Git-connected
Vercel build does not contain those MP3s; publish the selected station tracks on
your media host and commit only their station metadata. Do not upload a local
`dist/` that contains private drop-in audio. Update the station JSON and redeploy
when changing the public playlist. Browser uploads, accounts, shared storage,
and an administrator music-management UI are outside this first version.

## Technical seams

- `src/audio/onboardRadio.ts`: manual-start media transport, ended-event rotation,
  actual-playback notifications, bounded error recovery, visibility policy.
- `src/state/shipAtmosphere.ts`: local preferences; never persists playback or
  background-listening consent.
- `src/ui/dashboard/atmospherePanel.ts`: controls and shared station list.
- `src/ui/radioPlayer.ts`: transient transmission and persistent transport.
- `src/world/ship/atmosphereLighting.ts`: shared room uniforms; no mesh rebuilds
  when moving sliders. Brightness retains a faint navigation floor.

The radio is separate from game sound effects and mission scores. The previous
automatic roaming/cruise music requests are replaced by manual radio playback.
