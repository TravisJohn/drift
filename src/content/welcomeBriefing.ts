/** Original ElevenLabs take approved for the optional welcome briefing. */
export const welcomeBriefing = {
  voiceName: 'Drift',
  voiceId: 'ndrVCLEiGEt2sN97W71J',
  generationId: 'casw5NDLK5enqW2b1oMg',
  duration: 21.641,
  captions: [
    {
      at: 0,
      text: 'Welcome aboard the Drift.',
    },
    {
      at: 1.974,
      text: 'The crew is asleep, but the ship is in your care.',
    },
    {
      at: 5.433,
      text: 'Explore as the maintenance drone on watch.',
    },
    {
      at: 8.429,
      text: 'At the command deck, choose a destination and let autopilot carry you.',
    },
    {
      at: 13.375,
      text: "Visit the learning lab, keep a traveller's log, or dim the lights and tune in to the radio.",
    },
    {
      at: 19.11,
      text: 'Take your time.',
    },
    {
      at: 20.295,
      text: 'Make yourself at home.',
    },
  ],
  stages: [
    {
      at: 0,
      title: 'Explore the ship',
      detail: 'You are the maintenance drone on watch. Roam the ship while the crew sleeps.',
    },
    {
      at: 8.429,
      title: 'Set your course',
      detail:
        'Choose a destination at the command deck. Autopilot carries the ship while you explore.',
    },
    {
      at: 13.375,
      title: 'Find your pace',
      detail:
        'Study in the Visual Learning Lab, keep a traveller’s log, or settle in with the radio and cabin lights.',
    },
  ],
} as const;
export function welcomeCaptionAt(seconds: number): string {
  let line: string = welcomeBriefing.captions[0].text;
  for (const cue of welcomeBriefing.captions) {
    if (cue.at > seconds) break;
    line = cue.text;
  }
  return line;
}
export function welcomeStageAt(seconds: number): number {
  let stage = 0;
  welcomeBriefing.stages.forEach((item, index) => {
    if (seconds >= item.at) stage = index;
  });
  return stage;
}
