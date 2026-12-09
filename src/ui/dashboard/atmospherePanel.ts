import {
  ShipAtmosphere,
  LIGHT_ZONES,
  type LightZone,
  type AtmosphereMixKey,
} from '../../state/shipAtmosphere';
import { shipLayout } from '../../content/shipLayout';
import { OnboardRadio } from '../../audio/onboardRadio';
import { el } from './panel';

function button(text: string, action: () => void): HTMLButtonElement {
  const node = el('button', '', text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}
export const habitatPages = {
  lighting: 'Atmosphere',
  mixer: 'Sound mixer',
  radio: 'Radio',
  presets: 'Preferences',
} as const;
export type HabitatPage = keyof typeof habitatPages;

/** Live controls share one store with the cabin, sound graph and roaming player. */
export class AtmospherePanel {
  readonly element = el('section', 'atmosphere');
  private zone: LightZone = 'whole';
  get selectedRoom(): string | null {
    return this.zone === 'whole' ? null : this.zone;
  }
  private readonly sync: (() => void)[] = [];
  private readonly cleanups: (() => void)[] = [];
  constructor(
    private readonly atmosphere: ShipAtmosphere,
    private readonly radio: OnboardRadio,
    private readonly onZoneSelected?: (room: string | null) => void,
  ) {
    const s = atmosphere.settings;
    const presets = el('div', 'atmosphere-presets');
    for (const name of ['Night Watch', 'Quiet Study', 'Deep Cruise'] as const)
      presets.append(button(name, () => atmosphere.preset(name)));

    const lights = el('section', 'atmosphere-section');
    lights.append(el('h2', '', 'Cabin lighting'));
    const zones = el('div', 'atmosphere-zones');
    for (const id of LIGHT_ZONES) {
      const node = button(
        { whole: 'Whole ship', bridge: 'Bridge', corridor: 'Hallway', lab: 'Lab' }[id],
        () => this.selectZone(id),
      );
      this.sync.push(() => node.setAttribute('aria-pressed', String(this.zone === id)));
      zones.append(node);
    }
    const zonePicker = el('div', 'light-zone-picker');
    const plan = el('div', 'light-deck-plan');
    plan.setAttribute('aria-label', 'Lighting zones on the deck plan');
    plan.setAttribute('role', 'group');
    // Bow points left. Use the same compartment footprints as the playable ship.
    const rooms = shipLayout.rooms;
    const bow = Math.min(...rooms.map((r) => r.minZ));
    const stern = Math.max(...rooms.map((r) => r.maxZ));
    const port = Math.min(...rooms.map((r) => r.minX));
    const starboard = Math.max(...rooms.map((r) => r.maxX));
    for (const room of rooms) {
      const zone = LIGHT_ZONES.find((id) => id === room.id);
      const tile = zone ? button('', () => this.selectZone(zone)) : el('span');
      tile.className = 'plan-room';
      tile.title = room.name;
      if (zone) tile.setAttribute('aria-label', 'Adjust lighting in ' + room.name);
      tile.style.left = (100 * (room.minZ - bow)) / (stern - bow) + '%';
      tile.style.top = (100 * (room.minX - port)) / (starboard - port) + '%';
      tile.style.width = (100 * (room.maxZ - room.minZ)) / (stern - bow) + '%';
      tile.style.height = (100 * (room.maxX - room.minX)) / (starboard - port) + '%';
      this.sync.push(() => {
        const selected = this.zone === 'whole' || this.zone === zone;
        tile.classList.toggle('lit', selected);
        if (zone) tile.setAttribute('aria-pressed', String(this.zone === zone));
      });
      plan.append(tile);
    }
    const zoneControls = el('div');
    zoneControls.append(el('h3', '', 'Lighting zone'), zones);
    zonePicker.append(plan, zoneControls);
    lights.append(zonePicker);
    this.slider(
      lights,
      'Cabin brightness',
      () => s.lights[this.zone].brightness,
      (v) => {
        s.lights[this.zone].brightness = v;
      },
    );
    this.slider(
      lights,
      'Light warmth',
      () => s.lights[this.zone].warmth,
      (v) => {
        s.lights[this.zone].warmth = v;
      },
      (v) => (v === 0.5 ? 'Neutral' : v > 0.5 ? 'Warm' : 'Cool'),
    );
    lights.append(
      el('p', 'atmosphere-note', 'Whole ship sets the base; room brightness scales it.'),
    );
    this.slider(
      lights,
      'Console glow',
      () => s.consoleGlow,
      (v) => {
        s.consoleGlow = v;
      },
    );
    this.toggle(
      lights,
      'Steady lighting',
      () => s.steady,
      (v) => {
        s.steady = v;
      },
    );
    this.toggle(
      lights,
      'Night guide lights',
      () => s.guides,
      (v) => {
        s.guides = v;
      },
    );
    const sound = el('section', 'atmosphere-section');
    sound.append(el('h2', '', 'Sound mixer'));
    for (const [key, label] of [
      ['music', 'Radio / music'],
      ['hum', 'Ship hum'],
      ['engine', 'Engine rumble'],
      ['air', 'Ventilation'],
      ['announcements', 'Ship announcements'],
    ] as const)
      this.mixer(sound, key, label);

    const station = el('section', 'atmosphere-radio');
    const stationName = el('h2', '', 'Onboard radio');
    const title = el('div', 'radio-song');
    const detail = el('div', 'atmosphere-note');
    const spectrum = el('div', 'radio-spectrum');
    spectrum.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 32; i++) {
      const bar = el('i');
      bar.style.setProperty('--i', String(i));
      spectrum.append(bar);
    }
    const controls = el('div', 'radio-transport');
    const previous = button('‹ Previous', () => radio.skip(-1));
    const play = button('Play radio', () => radio.toggle());
    const next = button('Next ›', () => radio.skip(1));
    controls.append(
      previous,
      play,
      next,
      button('Reload station', () => {
        void radio.load();
      }),
    );
    const queue = el('details', 'radio-queue');
    const summary = el('summary', '', 'Station playlist');
    const list = el('ol');
    queue.append(summary, list);
    let tracks: readonly unknown[] | null = null;
    const refreshRadio = () => {
      const state = radio.snapshot;
      stationName.textContent = state.station;
      title.textContent = state.track
        ? `${state.track.title} — ${state.track.artist}`
        : 'No transmission yet';
      detail.textContent = state.message;
      const active = state.status === 'playing' || state.status === 'connecting';
      play.textContent = active ? 'Pause radio' : 'Play radio';
      for (const node of [previous, play, next]) node.disabled = !state.tracks.length;
      spectrum.classList.toggle('receiving', state.status === 'playing');
      if (tracks !== state.tracks) {
        tracks = state.tracks;
        list.replaceChildren(
          ...state.tracks.map((track) => el('li', '', `${track.title} · ${track.artist}`)),
        );
      }
    };
    station.append(stationName, title, detail, spectrum, controls, queue);
    this.toggle(
      station,
      'Background listening',
      () => s.background,
      (v) => {
        s.background = v;
      },
    );
    station.append(
      el(
        'p',
        'atmosphere-note',
        'Opt in to keep the radio playing in another tab. Flight waits while the app is hidden.',
      ),
    );

    const footer = el('div', 'atmosphere-actions');
    this.toggle(
      footer,
      'Remember my settings',
      () => s.remember,
      (v) => {
        s.remember = v;
      },
    );
    footer.append(button('Restore defaults', () => atmosphere.reset()));
    const persistence = el('div', 'atmosphere-note');
    this.sync.push(() => {
      persistence.textContent = !atmosphere.storageAvailable
        ? 'Settings apply this visit; browser storage is unavailable.'
        : s.remember
          ? 'Preferences saved on this device · radio always starts on standby'
          : 'Preferences apply this visit only';
    });
    const preferences = el('section', 'habitat-preferences');
    preferences.append(
      el('h2', '', 'Preferences'),
      el('h3', '', 'Cabin presets'),
      presets,
      footer,
      persistence,
    );
    this.pages = { lighting: lights, mixer: sound, radio: station, presets: preferences };
    for (const page of Object.values(this.pages)) this.element.append(page);
    this.showPage('lighting');
    this.cleanups.push(
      atmosphere.subscribe(() => this.refresh()),
      radio.subscribe(refreshRadio),
    );
    this.refresh();
    refreshRadio();
  }
  private readonly pages: Record<HabitatPage, HTMLElement>;
  showPage(id: HabitatPage): void {
    for (const [key, pane] of Object.entries(this.pages)) pane.hidden = key !== id;
  }
  dispose(): void {
    for (const cleanup of this.cleanups) cleanup();
  }
  private selectZone(zone: LightZone): void {
    this.zone = zone;
    this.onZoneSelected?.(this.selectedRoom);
    this.refresh();
  }
  private refresh(): void {
    for (const sync of this.sync) sync();
  }
  private slider(
    parent: HTMLElement,
    text: string,
    get: () => number,
    set: (value: number) => void,
    format = (v: number) => `${Math.round(v * 100)}%`,
  ): void {
    const label = el('label', 'atmosphere-slider');
    const output = el('output');
    const input = el('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '1';
    input.setAttribute('aria-label', text);
    const line = el('span');
    line.append(el('span', '', text), output);
    label.append(line, input);
    input.addEventListener('input', () =>
      this.atmosphere.change(() => set(Number(input.value) / 100)),
    );
    this.sync.push(() => {
      input.value = String(Math.round(get() * 100));
      output.textContent = format(get());
    });
    parent.append(label);
  }
  private toggle(
    parent: HTMLElement,
    text: string,
    get: () => boolean,
    set: (value: boolean) => void,
  ): void {
    const label = el('label', 'atmosphere-toggle');
    const input = el('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => this.atmosphere.change(() => set(input.checked)));
    this.sync.push(() => {
      input.checked = get();
    });
    label.append(input, document.createTextNode(text));
    parent.append(label);
  }
  private mixer(parent: HTMLElement, key: AtmosphereMixKey, text: string): void {
    const row = el('div', 'atmosphere-mixer');
    const settings = this.atmosphere.settings;
    let previous = settings[key] || 0.5;
    this.slider(
      row,
      text,
      () => settings[key],
      (v) => {
        settings[key] = v;
        if (v) previous = v;
      },
    );
    const mute = button(`Mute ${text}`, () =>
      this.atmosphere.change((s) => {
        s[key] = s[key] ? 0 : previous;
      }),
    );
    this.sync.push(() => {
      mute.textContent = settings[key] ? 'Mute' : 'Unmute';
      mute.setAttribute('aria-label', `${settings[key] ? 'Mute' : 'Unmute'} ${text}`);
      mute.setAttribute('aria-pressed', String(settings[key] === 0));
    });
    row.append(mute);
    parent.append(row);
  }
}
