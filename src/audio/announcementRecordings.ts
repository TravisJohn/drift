import departed from './announcements/vector-departed.mp3';
import cooldown from './announcements/vector-cooldown.mp3';
import anchorage from './announcements/vector-anchorage.mp3';
import aurelia from './announcements/vector-aurelia.mp3';
import cinder from './announcements/vector-cinder.mp3';
import vesper from './announcements/vector-vesper.mp3';
import type { ShipVoiceKey } from '../content/shipVoice';

/** Vite bundles these owned project assets; no expiring ElevenLabs URLs at runtime. */
export const announcementRecordings = {
  departed,
  cooldown,
  anchorage,
  aurelia,
  cinder,
  vesper,
} satisfies Record<ShipVoiceKey, string>;
export type RecordedMedia = Pick<
  HTMLAudioElement,
  'volume' | 'currentTime' | 'preload' | 'paused' | 'ended' | 'readyState' | 'play' | 'pause'
> & { readonly error?: { readonly code: number } | null };
export type RecordedMediaFactory = (url: string) => RecordedMedia;
