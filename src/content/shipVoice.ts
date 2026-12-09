/** Bundled Vector recordings: measured word timings from the approved ElevenLabs takes. */
export interface VoiceCaption {
  readonly at: number;
  readonly text: string;
}
export const shipVoice = {
  departed: {
    generationId: 'HWlFIV8R9KfVtp3SvW4K',
    duration: 11.564,
    captions: [
      {
        at: 0,
        text: 'Navigation lock confirmed.',
      },
      {
        at: 1.788,
        text: 'Warp drive charging.',
      },
      {
        at: 3.228,
        text: 'Stand by for jump.',
      },
      {
        at: 4.853,
        text: 'Five.',
      },
      {
        at: 6.014,
        text: 'Four.',
      },
      {
        at: 7.094,
        text: 'Three.',
      },
      {
        at: 8.162,
        text: 'Two.',
      },
      {
        at: 9.253,
        text: 'One.',
      },
      {
        at: 10.194,
        text: 'Warp drive engaged.',
      },
    ],
  },
  cooldown: {
    generationId: 'eZjkPP6CqD4yNs3ot7vd',
    duration: 9.66,
    captions: [
      {
        at: 0,
        text: 'Routine power cooldown.',
      },
      {
        at: 1.869,
        text: 'Cabin lights dimming in five.',
      },
      {
        at: 4.075,
        text: 'Four.',
      },
      {
        at: 5.155,
        text: 'Three.',
      },
      {
        at: 6.235,
        text: 'Two.',
      },
      {
        at: 7.291,
        text: 'One.',
      },
      {
        at: 8.231,
        text: 'Entering low-power mode.',
      },
    ],
  },
  anchorage: {
    generationId: 'MUM2NkDy0EP2YTX23thl',
    duration: 8.638,
    captions: [
      {
        at: 0,
        text: 'Warp exit complete.',
      },
      {
        at: 1.637,
        text: 'Arrival confirmed at Anchorage Point.',
      },
      {
        at: 4.156,
        text: 'Quiet moorings ahead.',
      },
      {
        at: 5.782,
        text: 'Holding position.',
      },
      {
        at: 7.314,
        text: 'Welcome back, traveller.',
      },
    ],
  },
  aurelia: {
    generationId: 'KPoRLlDMxYTfqQAINHVE',
    duration: 9.195,
    captions: [
      {
        at: 0,
        text: 'Warp exit complete.',
      },
      {
        at: 1.892,
        text: 'Arrival confirmed at Aurelia.',
      },
      {
        at: 4.4,
        text: "The ice giant's pale rings are in view.",
      },
      {
        at: 7.291,
        text: 'Holding position for the survey.',
      },
    ],
  },
  cinder: {
    generationId: 'WigTxUcB87nH9nOmAgNm',
    duration: 10.124,
    captions: [
      {
        at: 0,
        text: 'Warp exit complete.',
      },
      {
        at: 1.892,
        text: 'Arrival confirmed at Cinder.',
      },
      {
        at: 4.214,
        text: 'Red star and asteroid field in view.',
      },
      {
        at: 6.966,
        text: 'Holding position.',
      },
      {
        at: 8.464,
        text: 'Warp drive on standby.',
      },
    ],
  },
  vesper: {
    generationId: 'htQW5FUW5R3RcSnhBlag',
    duration: 10.913,
    captions: [
      {
        at: 0,
        text: 'Warp exit complete.',
      },
      {
        at: 1.892,
        text: 'Arrival confirmed at Vesper Station.',
      },
      {
        at: 4.586,
        text: 'The relay is still transmitting a distress beacon.',
      },
      {
        at: 7.755,
        text: 'Holding position.',
      },
      {
        at: 9.3,
        text: 'Awaiting your instructions.',
      },
    ],
  },
} as const;
export type ShipVoiceKey = keyof typeof shipVoice;
export type ArrivalVoiceKey = Exclude<ShipVoiceKey, 'departed' | 'cooldown'>;
/** First word of “Warp drive engaged” and “Entering low-power mode”. */
export const WARP_ENGAGE_SECONDS = 10.194;
export const COOLDOWN_DIM_SECONDS = 8.231;
export function voiceCaption(key: ShipVoiceKey, seconds: number): string | null {
  const clip = shipVoice[key];
  if (seconds < 0 || seconds >= clip.duration) return null;
  let text: string | null = null;
  for (const cue of clip.captions) {
    if (cue.at > seconds) break;
    text = cue.text;
  }
  return text;
}
