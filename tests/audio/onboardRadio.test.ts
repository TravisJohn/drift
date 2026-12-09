import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnboardRadio, parseStation, type RadioMedia } from '../../src/audio/onboardRadio';

class Media extends EventTarget implements RadioMedia {
  volume = 1;
  currentTime = 0;
  preload: HTMLAudioElement['preload'] = '';
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  emit(name: string): void {
    this.dispatchEvent(new Event(name));
  }
}
const station = parseStation({
  name: 'Drift FM',
  tracks: [
    { title: 'Blue Nebula', artist: 'Traveller', url: '/audio/music/one.mp3' },
    { title: 'Distant Suns', artist: 'Traveller', url: 'https://example.com/two.mp3' },
  ],
});
function setup() {
  const media: Media[] = [];
  const radio = new OnboardRadio(() => {
    const m = new Media();
    media.push(m);
    return m;
  });
  radio.setStation(station);
  return { radio, media };
}
afterEach(() => vi.unstubAllGlobals());
describe('shared onboard station', () => {
  it('ducks beneath announcements without restarting songs or changing the saved music level', () => {
    const { radio, media } = setup();
    radio.configure(0.5, false);
    radio.toggle();
    media[0]!.emit('playing');
    media[0]!.currentTime = 31;
    radio.setDucked(true);
    expect(media[0]!.volume).toBeCloseTo(0.14);
    radio.configure(0.8, false);
    expect(media[0]!.volume).toBeCloseTo(0.224);
    radio.setDucked(false);
    expect(media[0]!.volume).toBe(0.8);
    expect(media[0]!.currentTime).toBe(31);
    expect(media[0]!.play).toHaveBeenCalledOnce();
    expect(radio.snapshot.broadcast).toBe(1);
    radio.dispose();
  });
  it('waits for Play and announces each actual track start, not buffering or resume', () => {
    const { radio, media } = setup();
    expect(media).toHaveLength(0);
    radio.toggle();
    expect(radio.snapshot.status).toBe('connecting');
    expect(radio.snapshot.broadcast).toBe(0);
    media[0]!.emit('playing');
    expect(radio.snapshot.broadcast).toBe(1);
    radio.toggle();
    radio.toggle();
    media[0]!.emit('playing');
    expect(radio.snapshot.broadcast).toBe(1);
    media[0]!.emit('ended');
    expect(radio.snapshot.track?.title).toBe('Distant Suns');
    expect(media[0]!.pause).toHaveBeenCalled();
    media[1]!.emit('playing');
    expect(radio.snapshot.broadcast).toBe(2);
    media[1]!.emit('ended');
    media[2]!.emit('playing');
    expect(radio.snapshot.track?.title).toBe('Blue Nebula');
    expect(radio.snapshot.broadcast).toBe(3);
    radio.dispose();
  });
  it('repeats a single song as a new transmission and ignores stale media events', () => {
    const { radio, media } = setup();
    radio.setStation({ ...station, tracks: [station.tracks[0]!] });
    radio.toggle();
    media[0]!.emit('playing');
    media[0]!.emit('ended');
    media[0]!.emit('error');
    media[0]!.emit('playing');
    expect(radio.snapshot.status).toBe('connecting');
    media[1]!.emit('playing');
    expect(radio.snapshot.broadcast).toBe(2);
    radio.dispose();
  });
  it('pauses a hidden tab unless background listening was explicitly enabled', () => {
    const { radio, media } = setup();
    radio.toggle();
    media[0]!.emit('playing');
    media[0]!.currentTime = 43;
    radio.visibility(true);
    expect(radio.snapshot.status).toBe('paused');
    radio.configure(0.2, true);
    expect(media[0]!.volume).toBe(0.2);
    expect(media[0]!.currentTime).toBe(43);
    media[0]!.emit('playing');
    radio.configure(0.2, false);
    expect(radio.snapshot.status).toBe('paused');
    radio.toggle(); // Explicit pause cancels automatic resume intent.
    radio.visibility(false);
    expect(radio.snapshot.status).toBe('paused');
    radio.dispose();
  });
  it('keeps sequential playback working in the background without a render loop', () => {
    const { radio, media } = setup();
    radio.configure(0.4, true);
    radio.toggle();
    media[0]!.emit('playing');
    radio.visibility(true);
    media[0]!.emit('ended');
    media[1]!.emit('playing');
    expect(radio.snapshot.status).toBe('playing');
    expect(radio.snapshot.track?.title).toBe('Distant Suns');
    radio.dispose();
  });
  it('bounds broken-track retries and offers a manual retry without announcing failures', () => {
    const { radio, media } = setup();
    radio.toggle();
    media[0]!.emit('error');
    media[1]!.emit('error');
    expect(media).toHaveLength(2);
    expect(radio.snapshot.status).toBe('error');
    expect(radio.snapshot.broadcast).toBe(0);
    radio.toggle();
    media[2]!.emit('playing');
    expect(radio.snapshot.status).toBe('playing');
    radio.dispose();
  });
  it('does not skip the playlist when a browser requires another play gesture', async () => {
    const { radio, media } = setup();
    radio.toggle();
    media[0]!.emit('playing');
    radio.toggle();
    media[0]!.play.mockRejectedValueOnce(new DOMException('Gesture required', 'NotAllowedError'));
    radio.toggle();
    await Promise.resolve();
    expect(radio.snapshot.status).toBe('paused');
    expect(media).toHaveLength(1);
    radio.dispose();
  });
  it('uses the author-managed shared folder when the manifest has no explicit songs', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: () => ({ name: 'Shared radio', tracks: [] }) })
        .mockResolvedValueOnce({
          ok: true,
          json: () => ({ music: ['audio/music/Deep%20Field.mp3?v=123'] }),
        }),
    );
    const { radio, media } = setup();
    await radio.load();
    expect(radio.snapshot.track).toMatchObject({
      title: 'Deep Field',
      url: '/audio/music/Deep%20Field.mp3?v=123',
    });
    expect(media).toHaveLength(0);
    radio.dispose();
  });
  it('leaves an empty public station on standby and ignores an aborted load', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => ({ tracks: [], music: [] }) }),
    );
    const { radio } = setup();
    await radio.load();
    expect(radio.snapshot.status).toBe('empty');
    radio.toggle();
    expect(radio.snapshot.status).toBe('empty');
    radio.setStation(station);
    const controller = new AbortController();
    controller.abort();
    await radio.load(controller.signal);
    expect(radio.snapshot.tracks).toHaveLength(2);
    radio.dispose();
  });
  it('accepts only local or HTTPS audio sources', () => {
    expect(
      parseStation({
        tracks: [
          { url: 'javascript:bad' },
          { url: '//untrusted/file' },
          { url: 'file:///x.mp3' },
          { url: '/audio/music/song.mp3' },
        ],
      }).tracks,
    ).toHaveLength(1);
  });
});
