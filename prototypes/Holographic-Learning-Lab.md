# Aged phosphor learning room — visual prototype

Visit `/prototypes/Holographic-Learning-Lab.html` on the local Vite server.
The prototype now imports the actual DRIFT renderer and ship assets, so open
it through that server rather than by double-clicking the HTML file.

This is a separate art-direction study. It does not change the game's
learning UI, save data, camera, audio or gameplay. Side telemetry is simulated.
The background is the actual Warm Retro Visual Learning Lab, built from the
game's ship layout, materials, environment, lighting, space scene, projector
and drone. `learning-room-background.ts` renders those visuals independently;
it never creates a Game, game input handlers or a progress/save instance.

The direction uses muted green phosphor, amber traces, faded cream hardware,
fine scanlines, worn projection edges, and secondary ship/drone schematics.
The centre remains the readable learning surface. The secondary displays
provide atmosphere and do not introduce lesson objectives.

An original local dot-matrix font, **DRIFT Phosphor**, styles headings,
controls and instrument values. Guidance paragraphs retain a readable
monospace face. The 5x7 glyph drawings and generated WOFF are covered by
the project's MIT license. Rebuild with
`python prototypes/create_phosphor_font.py` (fontTools required). No hosted
font service is used.

The background is capped at 30 frames/second and device pixel ratio 1 for
this UI study; it stops drawing in hidden tabs and honours reduced motion.
This does not establish the integrated game's performance budget.

Review controls:

- Learn/Activity and Continue/Back demonstrate the first Pareto experience.
- Select two bars in Activity; Check answer gives retry or success feedback.
- Projection adjusts the glass density; Screen age adjusts surface wear.
- Room view hides the projections so their contribution can be compared.
- Test signal previews a brief scanline tear and small horizontal drift.
- Automatic glitches affect one projection at a time for about a third of
  a second, with irregular 11–23 second quiet gaps. They defer while controls
  are hovered or keyboard-focused, stop in hidden tabs, and are disabled for
  reduced motion. Lesson data and answer state stay unchanged.
- Keyboard buttons and bars are operable; decorative motion honours reduced motion.

The approved treatment is now integrated in the game's actual learning
terminal (`/?learning` for the direct local preview), including live readings
for available ship/drone state. This prototype remains an independent visual
reference with simulated telemetry; its separate background renderer is not
used by the integrated terminal.
