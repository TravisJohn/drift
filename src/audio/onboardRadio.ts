export interface RadioTrack {
  id: string;
  title: string;
  artist: string;
  url: string;
}
export interface RadioStation {
  name: string;
  tracks: RadioTrack[];
}
export interface RadioSnapshot {
  station: string;
  track: RadioTrack | null;
  tracks: readonly RadioTrack[];
  status: 'loading' | 'empty' | 'paused' | 'connecting' | 'playing' | 'error';
  message: string;
  /** Increments only when a new track actually starts, including playlist repeats. */
  broadcast: number;
}
export type RadioMedia = Pick<
  HTMLAudioElement,
  | 'volume'
  | 'currentTime'
  | 'preload'
  | 'play'
  | 'pause'
  | 'addEventListener'
  | 'removeEventListener'
>;
export function parseStation(value: unknown): RadioStation {
  if (!value || typeof value !== 'object') throw new Error('Station is unavailable.');
  const data = value as { name?: unknown; tracks?: unknown };
  if (!Array.isArray(data.tracks)) throw new Error('Station playlist is invalid.');
  const tracks = data.tracks.flatMap((item: unknown, i): RadioTrack[] => {
    if (!item || typeof item !== 'object') return [];
    const t = item as Record<string, unknown>;
    if (typeof t.url !== 'string' || !/^(https:\/\/|\/(?!\/))/.test(t.url)) return [];
    return [
      {
        id: String(i),
        url: t.url,
        title: typeof t.title === 'string' ? t.title.slice(0, 160) : 'Untitled transmission',
        artist: typeof t.artist === 'string' ? t.artist.slice(0, 160) : 'Onboard archive',
      },
    ];
  });
  return { name: typeof data.name === 'string' ? data.name.slice(0, 80) : 'Drift FM', tracks };
}
/** A shared curated playlist, independently paused from the game's sound effects. */
export class OnboardRadio {
  private state: RadioSnapshot = {
    station: 'Drift FM',
    tracks: [],
    track: null,
    status: 'loading',
    message: 'Tuning the receiver…',
    broadcast: 0,
  };
  private readonly listeners = new Set<() => void>();
  private media: RadioMedia | null = null;
  private cleanup: (() => void) | null = null;
  private index = 0;
  private wanted = false;
  private hidden = false;
  private background = false;
  private volume = 0.5;
  private ducked = false;
  private failures = 0;
  private started = false;
  private disposed = false;
  private loadVersion = 0;
  get snapshot(): RadioSnapshot {
    return this.state;
  }
  constructor(private readonly factory: (url: string) => RadioMedia = (url) => new Audio(url)) {}
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  async load(signal: AbortSignal = new AbortController().signal): Promise<void> {
    const version = ++this.loadVersion;
    try {
      const response = await fetch('/radio/station.json', { signal, cache: 'no-cache' });
      if (!response.ok) throw new Error('Station is unavailable.');
      const station = parseStation(await response.json());
      // Existing author-managed shared music folder is the default station.
      if (!station.tracks.length) {
        const library = await fetch('/audio/library.json', { signal });
        if (!library.ok) throw new Error('Station library is unavailable.');
        const data = (await library.json()) as { music?: unknown };
        if (Array.isArray(data.music))
          station.tracks = data.music.flatMap((url: unknown, i): RadioTrack[] => {
            if (typeof url !== 'string' || !/^\/?audio\/music\//.test(url)) return [];
            let title = url.split('?')[0]!.split('/').at(-1) ?? 'Unknown transmission';
            try {
              title = decodeURIComponent(title);
            } catch {
              /* Keep the original filename. */
            }
            return [
              {
                id: String(i),
                url: url.startsWith('/') ? url : `/${url}`,
                title: title.replace(/\.[^.]+$/, ''),
                artist: 'Onboard archive',
              },
            ];
          });
      }
      if (!signal.aborted && !this.disposed && version === this.loadVersion)
        this.setStation(station);
    } catch {
      if (!signal.aborted && !this.disposed && version === this.loadVersion)
        this.publish({
          status: 'error',
          message: 'Station unavailable. Select Reload station to retry.',
        });
    }
  }
  setStation(station: RadioStation): void {
    this.wanted = false;
    this.release();
    this.index = 0;
    this.publish({
      station: station.name,
      tracks: station.tracks,
      track: station.tracks[0] ?? null,
      status: station.tracks.length ? 'paused' : 'empty',
      message: station.tracks.length
        ? 'Press Play to tune in.'
        : 'Awaiting the first transmission. Add songs to the shared station.',
    });
  }
  configure(volume: number, background: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.background = background;
    if (this.media) this.media.volume = this.playbackVolume;
    this.visibility(this.hidden);
  }
  /** Keep music beneath live cabin announcements without pausing or restarting it. */
  setDucked(value: boolean): void {
    if (this.ducked === value) return;
    this.ducked = value;
    if (this.media) this.media.volume = this.playbackVolume;
  }
  private get playbackVolume(): number {
    return this.volume * (this.ducked ? 0.28 : 1);
  }
  visibility(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.wanted) return;
    if (hidden && !this.background) {
      this.media?.pause();
      this.publish({ status: 'paused', message: 'Paused while the ship is in the background.' });
    } else if (this.state.status === 'paused') this.resume();
  }
  toggle(): void {
    if (!this.state.tracks.length || this.disposed) return;
    if (this.wanted) {
      this.wanted = false;
      this.media?.pause();
      this.publish({ status: 'paused', message: 'Receiver on standby.' });
    } else {
      this.wanted = true;
      this.failures = 0;
      this.resume();
    }
  }
  skip(step: number): void {
    if (!this.state.tracks.length) return;
    this.index = (this.index + step + this.state.tracks.length) % this.state.tracks.length;
    this.release();
    this.publish({
      track: this.state.tracks[this.index]!,
      status: 'paused',
      message: 'Transmission selected.',
    });
    if (this.wanted) this.resume();
  }
  dispose(): void {
    this.disposed = true;
    this.wanted = false;
    this.release();
    this.listeners.clear();
  }
  private publish(patch: Partial<RadioSnapshot>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  private release(): void {
    this.cleanup?.();
    this.cleanup = null;
    this.media?.pause();
    this.media = null;
    this.started = false;
  }
  private resume(): void {
    if (!this.wanted || (this.hidden && !this.background) || this.disposed) return;
    if (!this.media) {
      const track = this.state.tracks[this.index];
      if (!track) return;
      const media = this.factory(track.url);
      this.media = media;
      media.preload = 'metadata';
      media.volume = this.playbackVolume;
      const playing = () => {
        if (this.media !== media || !this.wanted || (this.hidden && !this.background)) {
          media.pause();
          return;
        }
        const first = !this.started;
        this.started = true;
        this.failures = 0;
        this.publish({
          status: 'playing',
          message: 'Receiving · continuous rotation',
          broadcast: this.state.broadcast + (first ? 1 : 0),
        });
      };
      const ended = () => {
        if (this.media === media && this.wanted) this.skip(1);
      };
      const error = () => {
        if (this.media === media) this.failed();
      };
      media.addEventListener('playing', playing);
      media.addEventListener('ended', ended);
      media.addEventListener('error', error);
      this.cleanup = () => {
        media.removeEventListener('playing', playing);
        media.removeEventListener('ended', ended);
        media.removeEventListener('error', error);
      };
    }
    const current = this.media;
    this.publish({ status: 'connecting', message: 'Establishing downlink…' });
    void current.play().catch((error: unknown) => {
      if (this.media !== current || !this.wanted || (this.hidden && !this.background)) return;
      const name = (error as { name?: string })?.name;
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError') {
        this.wanted = false;
        this.publish({ status: 'paused', message: 'Press Play to enable the receiver.' });
      } else this.failed();
    });
  }
  private failed(): void {
    this.failures++;
    if (this.failures >= this.state.tracks.length) {
      this.wanted = false;
      this.release();
      this.publish({
        status: 'error',
        message: 'No signal. Check the station files, then press Play to retry.',
      });
    } else this.skip(1);
  }
}
