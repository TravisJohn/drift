/**
 * The smaller dashboard tabs: cameras, the ship's compartments, tactical,
 * training.
 *
 * Each is a list with one selected item. Cameras, tactical and training
 * leave the dashboard when used (the overlay closes first); the ship tab
 * lights the selected compartment on the hologram.
 */
import type {
  DashboardCamera,
  DashboardData,
  DashboardEngagement,
  DashboardRoom,
  DashboardTraining,
} from '../dashboardModel';
import { type DashboardPanel, el, heading, wrapIndex } from './panel';
import { companionColor, companionName } from '../../player/companionPatrol';
import type { ShipAtmosphere } from '../../state/shipAtmosphere';
import type { OnboardRadio } from '../../audio/onboardRadio';
import { AtmospherePanel, habitatPages, type HabitatPage } from './atmospherePanel';

/** A selectable list: the shared behaviour of the three tabs below. */
abstract class ListPanel<T> implements DashboardPanel {
  abstract readonly id: DashboardPanel['id'];
  abstract readonly label: string;
  abstract readonly hint: string;
  readonly element: HTMLElement;
  protected readonly list: HTMLDivElement;
  protected items: readonly T[] = [];
  protected selected = 0;
  private itemEls: HTMLElement[] = [];

  constructor(className: string, title: string) {
    this.element = el('section', `tab-panel ${className}`);
    this.list = el('div', 'list');
    this.element.append(heading(title), this.list);
  }

  abstract update(data: DashboardData): void;
  abstract activate(): void;
  protected abstract renderItem(item: T): HTMLElement;

  move(step: number): void {
    if (this.items.length > 0) this.select(this.selected + step);
  }

  show(): void {
    if (this.items.length > 0) this.select(this.selected);
  }

  /** Rebuild the list from `items`, keeping the selection in range. */
  protected renderList(empty: string): void {
    this.selected = Math.min(this.selected, Math.max(0, this.items.length - 1));
    this.itemEls = this.items.map((item, index) => {
      const node = this.renderItem(item);
      node.classList.add('item');
      node.addEventListener('mouseenter', () => this.select(index));
      node.addEventListener('click', () => {
        this.select(index);
        this.onClickItem();
      });
      return node;
    });
    this.list.replaceChildren(
      ...(this.itemEls.length > 0 ? this.itemEls : [el('div', 'empty', empty)]),
    );
    this.markSelected();
  }

  protected select(index: number): void {
    this.selected = wrapIndex(index, this.items.length);
    this.markSelected();
    this.onSelect(this.items[this.selected] as T);
  }

  /** A click on an item: by default, act on it. */
  protected onClickItem(): void {
    this.activate();
  }

  protected onSelect(_item: T): void {}

  private markSelected(): void {
    this.itemEls.forEach((node, i) => node.classList.toggle('selected', i === this.selected));
  }
}

export class CamerasPanel extends ListPanel<DashboardCamera> {
  readonly id = 'cameras';
  readonly label = 'Cameras';
  readonly hint = 'Enter go outside · V returns';

  constructor(
    data: DashboardData,
    private readonly onExteriorView: () => void,
  ) {
    super('cameras', 'Ship cameras');
    this.update(data);
  }

  update(data: DashboardData): void {
    this.items = data.cameras;
    this.renderList('No cameras online.');
  }

  activate(): void {
    if (this.items[this.selected]?.id === 'exterior') this.onExteriorView();
  }

  protected renderItem(camera: DashboardCamera): HTMLElement {
    const node = el('div', 'camera');
    const top = el('div', 'dest-top');
    top.append(el('span', 'dest-name', camera.title), el('span', 'eta live', 'Live'));
    node.append(top, el('div', 'dest-blurb', camera.detail), el('div', 'cta', 'Go outside ▸'));
    return node;
  }
}

export type PowerCommand = 'start' | 'automatic' | 'voice';

export class ShipPanel extends ListPanel<DashboardRoom> {
  readonly id = 'ship';
  readonly label = 'Ship';
  get hint(): string { return this.page === 'rooms' ? '↑↓ compartment' : 'Tab controls'; }
  private readonly detail: HTMLDivElement;
  private readonly powerStatus = el('div', 'power-status');
  private readonly automatic = el('button', '', 'Auto · 2 min');
  private readonly start = el('button', '', 'Cycle now');
  private readonly voice = el('button', '', 'Voice');
  private readonly companionStatus = el('div', 'power-status');
  private readonly companionList = el('ul', 'companion-list');
  private companions: readonly number[] | null = null;
  private atmospherePanel: AtmospherePanel | null = null;
  private page: 'rooms' | 'engineering' | HabitatPage = 'rooms';

  get isAtmosphereOpen(): boolean { return this.page !== 'rooms' && this.page !== 'engineering'; }

  constructor(
    data: DashboardData,
    private readonly onRoomSelected: (roomId: string | null) => void,
    onPowerCommand: (command: PowerCommand) => void,
    environment?: { atmosphere: ShipAtmosphere; radio: OnboardRadio },
  ) {
    super('ship', 'Compartments');
    this.detail = el('div', 'detail');
    this.element.appendChild(this.detail);
    const controls = el('div', 'power-controls');
    for (const [button, command] of [
      [this.automatic, 'automatic'],
      [this.start, 'start'],
      [this.voice, 'voice'],
    ] as const) {
      button.type = 'button';
      button.addEventListener('click', () => onPowerCommand(command));
      controls.append(button);
    }
    const rooms = el('section', 'ship-rooms');
    rooms.append(el('h2', '', 'Compartments'), this.list, this.detail);
    const engineering = el('section', 'ship-engineering');
    engineering.append(el('h2', '', 'Engineering'), heading('Cabin power'), this.powerStatus, controls,
      heading('Companions'), this.companionStatus, this.companionList);
    const index = el('nav', 'ship-index');
    index.setAttribute('aria-label', 'Ship controls');
    const work = el('div', 'ship-work');
    work.id = 'ship-work';
    work.append(rooms, engineering);
    if (environment) {
      this.atmospherePanel = new AtmospherePanel(environment.atmosphere, environment.radio, this.onRoomSelected);
      work.append(this.atmospherePanel.element);
    }

    const selectPage = (page: typeof this.page) => {
      this.page = page;
      rooms.hidden = page !== 'rooms';
      engineering.hidden = page !== 'engineering';
      if (this.atmospherePanel) {
        this.atmospherePanel.element.hidden = !this.isAtmosphereOpen;
        if (page !== 'rooms' && page !== 'engineering') this.atmospherePanel.showPage(page);
      }
      for (const node of index.querySelectorAll('button'))
        node.setAttribute('aria-pressed', String(node.dataset.page === page));
      this.show();
      work.scrollTop = 0;
    };
    const addButton = (page: typeof this.page, label: string) => {
      const node = el('button', '', label);
      node.type = 'button';
      node.dataset.page = page;
      node.setAttribute('aria-controls', work.id);
      node.addEventListener('click', () => selectPage(page));
      index.append(node);
    };
    index.append(el('span', 'ship-index-label', 'Vessel'));
    addButton('rooms', 'Compartments');
    addButton('engineering', 'Engineering');
    if (environment) {
      index.append(el('span', 'ship-index-label', 'Habitat'));
      for (const id of Object.keys(habitatPages) as HabitatPage[]) addButton(id, habitatPages[id]);
    }
    this.element.replaceChildren(index, work);
    selectPage('rooms');
    this.update(data);
  }

  update(data: DashboardData): void {
    if (this.companions !== data.companions) {
      this.companions = data.companions;
      this.companionStatus.textContent = data.companions.length
        ? 'Autonomous console inspections'
        : 'Bring all three Vesper cells aboard to recruit a scout.';
      this.companionList.hidden = data.companions.length === 0;
      this.companionList.replaceChildren(
        ...data.companions.map((id) => {
          const item = el('li', '', companionName(id));
          const dot = el('span');
          dot.style.backgroundColor = `#${companionColor(id).toString(16).padStart(6, '0')}`;
          dot.setAttribute('aria-hidden', 'true');
          item.prepend(dot);
          return item;
        }),
      );
    }
    this.powerStatus.textContent = data.power.status;
    this.start.disabled = data.power.busy;
    this.automatic.setAttribute('aria-pressed', String(data.power.automatic));
    this.voice.setAttribute('aria-pressed', String(data.power.voice));
    this.voice.textContent = data.power.voice ? 'Voice on' : 'Voice off';
    this.automatic.textContent = data.power.automatic ? 'Auto · 2 min' : 'Auto off';
    // Compartments never change during play; only build the list once.
    if (this.items.length === data.rooms.length) return;
    this.items = data.rooms;
    this.renderList('No compartments.');
  }

  override move(step: number): void {
    if (this.page === 'rooms') super.move(step);
  }
  override show(): void {
    if (this.page === 'rooms') super.show();
    else this.onRoomSelected(this.page === 'lighting' ? this.atmospherePanel?.selectedRoom ?? null : null);
  }
  activate(): void {}

  dispose(): void {
    this.atmospherePanel?.dispose();
  }

  /** Clicking a compartment only selects it. */
  protected override onClickItem(): void {}

  protected override onSelect(room: DashboardRoom): void {
    this.detail.textContent = room.detail;
    this.onRoomSelected(room.id);
  }

  protected renderItem(room: DashboardRoom): HTMLElement {
    const button = el('button', 'room', room.name);
    button.type = 'button';
    return button;
  }
}

export class TacticalPanel extends ListPanel<DashboardEngagement> {
  readonly id = 'tactical';
  readonly label = 'Tactical';
  readonly hint = '↑↓ choose · Enter engage';

  constructor(
    data: DashboardData,
    private readonly onEngage: (engagement: DashboardEngagement) => void,
  ) {
    super('tactical', 'Operations');
    this.update(data);
  }

  update(data: DashboardData): void {
    // Rebuild only when the offer changes (docking at Vesper adds the away mission).
    const same =
      this.items.length === data.tactical.length &&
      this.items.every((item, i) => item.detail === data.tactical[i]?.detail);
    if (same && this.items.length > 0) return;
    this.items = data.tactical;
    this.renderList('No operations available.');
  }

  activate(): void {
    const engagement = this.items[this.selected];
    if (engagement) this.onEngage(engagement);
  }

  protected renderItem(engagement: DashboardEngagement): HTMLElement {
    const node = el('div', `engagement ${engagement.kind}`);
    node.append(
      el('div', 'dest-name', engagement.title),
      el('div', 'dest-blurb', engagement.detail),
      el('div', 'cta', engagement.kind === 'salvage' ? 'Deploy drone ▸' : 'Engage ▸'),
    );
    return node;
  }
}

export class TrainingPanel extends ListPanel<DashboardTraining> {
  readonly id = 'training';
  readonly label = 'Training';
  readonly hint = 'Enter start module';

  constructor(
    data: DashboardData,
    private readonly onTraining: (moduleId: string) => void,
  ) {
    super('training', 'Training modules');
    this.update(data);
  }

  update(data: DashboardData): void {
    if (this.items.length === data.training.length && this.items.length > 0) return;
    this.items = data.training;
    this.renderList('No modules installed.');
  }

  activate(): void {
    const module = this.items[this.selected];
    if (module) this.onTraining(module.id);
  }

  protected renderItem(module: DashboardTraining): HTMLElement {
    return el('div', 'training', module.title);
  }
}
