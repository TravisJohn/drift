# Home Between Stars

The default landing page is the warm cabin. Each opening independently chooses
Stars, Nebula or Planet with equal probability. Repeated views can occur by chance.
The scene stays on that view until the player changes it or opens the page again.
The Window buttons let the player choose a different view for the current visit;
an old saved window preference does not override the random opening.

The transparent cabin artwork sits in front of separate space layers. Cursor
parallax, Pause motion, reduced-motion preferences and visibility suspension apply
to all three views. The welcome recording remains optional. Guided and free entry
use the existing game flow and preserve saved progress.

For visual checks, `?view=stars`, `?view=nebula` and `?view=planet` select a fixed
view. `?landing=cabin` selects the same cabin explicitly; `?landing=exterior`
keeps the previous exterior landing available for comparison. Existing nebula
and orbit preview routes remain available.

Production uses the existing main-branch CI checks (tests, lint and build) and
the existing Vercel Vite deployment. The cabin art, nebula and horizon are bundled
assets; no remote image service or generated voice call is needed at runtime.
