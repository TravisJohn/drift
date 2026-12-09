import {
  announcementRecordings,
  type RecordedMedia,
  type RecordedMediaFactory,
} from './announcementRecordings';
import { shipVoice, voiceCaption, type ShipVoiceKey } from '../content/shipVoice';

/** Vector's recorded travel comms. Each arrival names the actual destination. */
export class WarpIntercom {
  private readonly clips = new Map<ShipVoiceKey, RecordedMedia>();
  private active: { key: ShipVoiceKey; clip: RecordedMedia } | null = null;
  private level = 1;

  setLevel(level: number): void {
    this.level = Math.max(0, Math.min(1, level));
    for (const clip of this.clips.values()) clip.volume = 0.85 * this.level;
    if (!this.level) this.stop();
  }

  constructor(factory: RecordedMediaFactory = (url) => new Audio(url)) {
    for (const key of ['departed', 'anchorage', 'aurelia', 'cinder', 'vesper'] as const) {
      const clip = factory(announcementRecordings[key]);
      clip.preload = 'auto';
      clip.volume = 0.85;
      this.clips.set(key, clip);
    }
  }

  get isSpeaking(): boolean {
    return (
      this.active !== null && this.level > 0 && !this.active.clip.paused && !this.active.clip.ended
    );
  }

  /** Reserve priority while a requested recording is still loading. */
  get hasPriority(): boolean {
    return (
      this.active !== null && this.level > 0 && !this.active.clip.ended && !this.active.clip.error
    );
  }

  get subtitle(): string | null {
    return this.isSpeaking && this.active
      ? voiceCaption(this.active.key, this.active.clip.currentTime)
      : null;
  }

  /** Correct a cold-load or frame-stall offset against the ship's departure clock. */
  syncDeparture(seconds: number): void {
    if (this.active?.key !== 'departed' || !this.isSpeaking || this.active.clip.readyState < 2)
      return;
    const offset = Math.max(0, Math.min(shipVoice.departed.duration, seconds));
    if (Math.abs(this.active.clip.currentTime - offset) > 0.25)
      this.active.clip.currentTime = offset;
  }

  play(cue: 'departed'): void;
  play(cue: 'arrived', destinationId: string): void;
  play(cue: 'departed' | 'arrived', destinationId?: string): void {
    this.stop();
    if (!this.level) return;
    const key = cue === 'departed' ? 'departed' : destinationId;
    const clip = this.clips.get(key as ShipVoiceKey);
    if (!clip || !key || !(key in shipVoice)) return;
    this.active = { key: key as ShipVoiceKey, clip };
    clip.currentTime = 0;
    this.resume();
  }

  resume(): void {
    const active = this.active;
    if (active && !active.clip.ended && this.level > 0) {
      void active.clip.play().catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (this.active !== active) return;
        this.active = null;
        console.warn('Drift audio: could not play the warp announcement', error);
      });
    }
  }

  pause(): void {
    this.active?.clip.pause();
  }

  stop(): void {
    this.pause();
    this.active = null;
  }

  dispose(): void {
    this.stop();
    for (const clip of this.clips.values()) clip.pause();
    this.clips.clear();
  }
}
