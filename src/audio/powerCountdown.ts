import {
  announcementRecordings,
  type RecordedMedia,
  type RecordedMediaFactory,
} from './announcementRecordings';
import { shipVoice, voiceCaption } from '../content/shipVoice';

/** The spoken beats are recorded on one timeline, aligned to the cabin clock. */
export class PowerCountdown {
  private readonly clip: RecordedMedia;
  private active = false;
  private level = 1;
  private failed = false;
  private attempt = 0;

  constructor(factory: RecordedMediaFactory = (url) => new Audio(url)) {
    this.clip = factory(announcementRecordings.cooldown);
    this.clip.preload = 'auto';
    this.clip.volume = 0.75;
  }

  setLevel(level: number): void {
    this.level = Math.max(0, Math.min(1, level));
    this.clip.volume = 0.75 * this.level;
    if (!this.level) this.update(null);
  }

  get isSpeaking(): boolean {
    return this.active && this.level > 0 && !this.clip.paused && !this.clip.ended;
  }
  get subtitle(): string | null {
    return this.isSpeaking ? voiceCaption('cooldown', this.clip.currentTime) : null;
  }

  update(offset: number | null): void {
    if (offset === null || offset < 0 || offset >= shipVoice.cooldown.duration || !this.level) {
      if (this.active) this.clip.pause();
      if (this.active || this.failed) this.attempt++;
      this.active = false;
      this.failed = false;
      return;
    }
    if (this.failed) return;
    if (!this.active) {
      this.active = true;
      const attempt = ++this.attempt;
      this.clip.currentTime = offset;
      void this.clip.play().catch((error: unknown) => {
        if (attempt !== this.attempt) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        this.active = false;
        this.failed = true;
        console.warn('Drift audio: could not play the cooldown announcement', error);
      });
    } else if (this.clip.readyState >= 2 && Math.abs(this.clip.currentTime - offset) > 0.25) {
      this.clip.currentTime = offset;
    }
  }

  dispose(): void {
    this.update(null);
  }
}
