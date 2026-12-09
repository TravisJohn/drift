/**
 * DashboardOverlay - the ship's holographic command dashboard.
 *
 * The 3D hologram of the ship floats in the middle (drawn by the game).
 * Around it: a status column on the left (live journey and systems) and a
 * command panel on the right with six tabs - Navigation (star chart, set
 * course), Cameras (go outside), Ship (compartments, lit on the hologram),
 * Tactical (combat drills, and the Vesper away mission while docked
 * there), Training and the traveller's Logbook.
 *
 * Keyboard: 1-6 or A/D (←→) switch tabs; W/S (↑↓) move the selection;
 * Enter acts on it; T starts training from any tab; Esc or E closes.
 * Mouse: click a tab, hover or click an item, or use its button. The
 * overlay owns its own key listener while open so its keys never leak
 * into gameplay. Leaving for training or the outside view closes the
 * overlay first and reports only that action, not a close.
 */
import type { DashboardData, DashboardRow } from './dashboardModel';
import { NavigationPanel } from './dashboard/navigationPanel';
import {
  type DashboardPanel,
  type DashboardTabId,
  el,
  heading,
  wrapIndex,
} from './dashboard/panel';
import {
  CamerasPanel,
  ShipPanel,
  TacticalPanel,
  TrainingPanel,
  type PowerCommand,
} from './dashboard/simplePanels';
import type { DifficultyId } from '../combat/combatTypes';
import { TravellerLog } from '../state/travellerLog';
import { LogbookPanel } from './dashboard/logbookPanel';
import { DeckInstruments } from './dashboard/deckInstruments';
import type { ShipAtmosphere } from '../state/shipAtmosphere';
import type { OnboardRadio } from '../audio/onboardRadio';

export type { DashboardTabId } from './dashboard/panel';

export interface DashboardCallbacks {
  onPowerCommand(command: PowerCommand): void;
  /** A compartment was picked (lit on the hologram); null when none is. */
  onRoomSelected(roomId: string | null): void;
  /** Engage a course (only offered while docked). The dashboard has closed. */
  onSetCourse(destinationId: string): void;
  /** Go outside: the exterior camera. The dashboard has closed. */
  onExteriorView(): void;
  /** Start a tactical fight. The dashboard has closed. */
  onCombat(difficulty: DifficultyId): void;
  /** Send the drone aboard Vesper Station. The dashboard has closed. */
  onSalvage(): void;
  /** Start a training module. The dashboard has closed. */
  onTraining(moduleId: string): void;
  /** The player closed the dashboard. */
  onClose(): void;
}

const TAB_KEYS: Record<string, number> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
  Digit5: 4,
  Digit6: 5,
};

export class DashboardOverlay {
  constructor(
    private readonly logbook = new TravellerLog(),
    private readonly environment?: { atmosphere: ShipAtmosphere; radio: OnboardRadio },
  ) {}
  private root: HTMLDivElement | null = null;
  private callbacks: DashboardCallbacks | null = null;
  private panels: DashboardPanel[] = [];
  private tabs: HTMLButtonElement[] = [];
  private active = 0;
  private journeyBody: HTMLDivElement | null = null;
  private systemsBody: HTMLDivElement | null = null;
  private footer: HTMLDivElement | null = null;
  private data: DashboardData | null = null;
  private instruments: DeckInstruments | null = null;

  private expandButton: HTMLButtonElement | null = null;
  private expanded = false;
  private focusFrom = 0;
  private focusStart = 0;

  /** Match the 240 ms command-panel transition when framing the 3D projection. */
  focusAmount(reducedMotion: boolean): number {
    const target = Number(this.expanded || this.activeTab === 'ship');
    if (reducedMotion) return target;
    const t = Math.min(1, (performance.now() - this.focusStart) / 240);
    return target + (this.focusFrom - target) * (1 - t) ** 3;
  }

  get isOpen(): boolean {
    return this.root !== null;
  }
  get guideHost(): HTMLElement | null {
    return this.root;
  }

  /** The tab now showing (for the game and tests). */
  get activeTab(): DashboardTabId | null {
    return this.panels[this.active]?.id ?? null;
  }

  get isAtmosphereOpen(): boolean {
    const panel = this.panels[this.active];
    return panel instanceof ShipPanel && panel.isAtmosphereOpen;
  }

  open(
    data: DashboardData,
    callbacks: DashboardCallbacks,
    parent: HTMLElement = document.body,
    tab: DashboardTabId = 'navigation',
  ): void {
    if (this.root) this.close();
    if (data.rooms.length === 0) {
      throw new Error('DashboardOverlay: no compartments to show');
    }
    this.data = data;
    this.callbacks = callbacks;

    this.panels = [
      new NavigationPanel(data, (id) => this.leave((c) => c.onSetCourse(id))),
      new CamerasPanel(data, () => this.leave((c) => c.onExteriorView())),
      new ShipPanel(
        data,
        (id) => this.callbacks?.onRoomSelected(id),
        (command) => this.callbacks?.onPowerCommand(command),
        this.environment,
      ),
      new TacticalPanel(data, (engagement) =>
        this.leave((c) =>
          engagement.kind === 'salvage' ? c.onSalvage() : c.onCombat(engagement.difficulty),
        ),
      ),
      new TrainingPanel(data, (id) => this.leave((c) => c.onTraining(id))),
      new LogbookPanel(data, this.logbook),
    ];

    this.root = el('div');
    this.root.id = 'dashboard';

    const header = el('div', 'header');
    header.append(el('div', 'title', `Command deck · ${data.vessel}`));
    const tabBar = el('div', 'tabs');
    tabBar.setAttribute('role', 'tablist');
    this.tabs = this.panels.map((panel, index) => {
      const button = el('button', 'tab');
      button.type = 'button';
      button.setAttribute('role', 'tab');
      button.id = `dashboard-tab-${panel.id}`;
      button.setAttribute('aria-controls', `dashboard-panel-${panel.id}`);
      panel.element.id = `dashboard-panel-${panel.id}`;
      panel.element.setAttribute('role', 'tabpanel');
      panel.element.setAttribute('aria-labelledby', button.id);
      button.append(el('span', 'key', String(index + 1)), el('span', '', panel.label));
      button.addEventListener('click', () => this.showTab(index));
      tabBar.appendChild(button);
      return button;
    });
    const leaveDeck = el('button', 'leave-deck', 'Return to bridge');
    leaveDeck.type = 'button';
    leaveDeck.addEventListener('click', () => this.requestClose());
    header.append(tabBar, leaveDeck);

    // --- Left: live status ---
    const status = el('div', 'holo left');
    this.journeyBody = el('div');
    this.systemsBody = el('div');
    status.append(heading('Journey'), this.journeyBody, heading('Systems'), this.systemsBody);

    // --- Right: the command panel, one tab at a time ---
    const command = el('div', 'holo right');
    this.expandButton = el('button', 'command-size', 'Expand');
    this.expandButton.type = 'button';
    this.expandButton.setAttribute('aria-expanded', 'false');
    this.expandButton.addEventListener('click', () => this.setExpanded(!this.expanded));
    const body = el('div', 'command-body');
    for (const panel of this.panels) body.appendChild(panel.element);
    command.append(this.expandButton, body);
    // Clicking the instrument surface opens it. Controls keep their original first click.
    body.addEventListener('click', (event) => {
      if (
        event.target instanceof Element &&
        !event.target.closest('button, input, select, textarea, label, a, .item')
      ) {
        this.setExpanded(true);
      }
    });

    this.footer = el('div', 'footer');
    this.instruments = new DeckInstruments(data.vessel);
    this.root.append(header, status, this.instruments.element, command, this.footer);
    parent.appendChild(this.root);
    document.addEventListener('keydown', this.onKeyDown);
    this.renderLive();
    this.showTab(
      Math.max(
        0,
        this.panels.findIndex((p) => p.id === tab),
      ),
    );
  }

  /** Refresh the live readouts and every tab while open. */
  update(data: DashboardData): void {
    if (!this.root) return;
    this.data = data;
    this.renderLive();
    for (const panel of this.panels) panel.update(data);
    this.renderFooter();
  }

  /** Remove the overlay without telling anyone (the caller knows). */
  close(): void {
    document.removeEventListener('keydown', this.onKeyDown);
    for (const panel of this.panels) panel.dispose?.();
    this.instruments?.dispose();
    this.instruments = null;
    this.root?.remove();
    this.root = null;
    this.callbacks = null;
    this.panels = [];
    this.expandButton = null;
    this.expanded = false;
    this.focusFrom = 0;
    this.tabs = [];
    this.journeyBody = null;
    this.systemsBody = null;
    this.footer = null;
    this.data = null;
  }

  private showTab(index: number): void {
    if (!this.callbacks) return;
    const next = wrapIndex(index, this.panels.length);
    const ship = this.panels[next]?.id === 'ship';
    if (ship !== (this.activeTab === 'ship')) {
      this.focusFrom = this.focusAmount(false);
      this.focusStart = performance.now();
    }
    this.active = next;
    this.root?.classList.toggle('ship-console-active', ship);
    if (this.expandButton) this.expandButton.hidden = ship;
    this.panels.forEach((panel, i) => {
      panel.element.hidden = i !== this.active;
      this.tabs[i]?.classList.toggle('active', i === this.active);
      this.tabs[i]?.setAttribute('aria-selected', String(i === this.active));
    });
    const panel = this.panels[this.active];
    this.root?.classList.toggle('logbook-active', panel?.id === 'logbook');
    if (panel) this.expandButton?.setAttribute('aria-controls', panel.element.id);
    this.instruments?.setActive(panel?.id === 'logbook');
    // Only the ship tab lights a compartment on the hologram.
    if (panel?.id !== 'ship') this.callbacks.onRoomSelected(null);
    panel?.show();
    this.renderFooter();
  }

  /** Close the overlay, then report an action that takes the player elsewhere. */
  private leave(action: (callbacks: DashboardCallbacks) => void): void {
    const callbacks = this.callbacks;
    this.close();
    if (callbacks) action(callbacks);
  }

  private setExpanded(expanded: boolean): void {
    if (!this.root || this.activeTab === 'ship' || expanded === this.expanded) return;
    this.focusFrom = this.focusAmount(false);
    this.focusStart = performance.now();
    this.expanded = expanded;
    this.root.classList.toggle('command-expanded', expanded);
    if (this.expandButton) {
      this.expandButton.textContent = expanded ? 'Restore' : 'Expand';
      this.expandButton.setAttribute('aria-expanded', String(expanded));
    }
    this.renderFooter();
  }

  private requestClose(): void {
    this.leave((c) => c.onClose());
  }

  private renderLive(): void {
    if (!this.data || !this.journeyBody || !this.systemsBody) return;
    this.journeyBody.replaceChildren(...this.data.journey.map((row) => this.row(row)));
    this.systemsBody.replaceChildren(...this.data.systems.map((row) => this.row(row)));
  }

  private renderFooter(): void {
    const panel = this.panels[this.active];
    if (this.footer && panel)
      this.footer.textContent = `1-${this.panels.length} tabs · ${panel.hint} · Esc ${this.expanded && this.activeTab !== 'ship' ? 'restore' : 'close'}`;
  }

  private row(row: DashboardRow): HTMLDivElement {
    const line = el('div', 'row');
    line.append(el('span', 'label', row.label), el('span', `value ${row.tone}`, row.value));
    return line;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // Writing must keep letters, numbers, arrows and Enter in the editor.
    const target = event.target;
    if (event.code === 'Escape' && this.expanded && this.activeTab !== 'ship') {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) {
        this.setExpanded(false);
        this.expandButton?.focus();
      }
      return;
    }
    if (
      target instanceof HTMLElement &&
      target.closest('input, textarea, select, [contenteditable="true"]')
    ) {
      event.stopPropagation();
      if (event.code === 'Escape') {
        event.preventDefault();
        this.requestClose();
      }
      return;
    }
    if (
      target instanceof HTMLButtonElement &&
      (event.code === 'Enter' || event.code === 'Space')
    ) {
      event.stopPropagation();
      return; // Use the focused button, including the sizing control and the tab bar.
    }
    // A held key repeats: the E that opened the dashboard must not close it.
    if (event.repeat) return;
    const panel = this.panels[this.active];
    const tabKey = TAB_KEYS[event.code];
    if (tabKey !== undefined) {
      this.showTab(tabKey);
    } else {
      switch (event.code) {
        case 'ArrowLeft':
        case 'KeyA':
          this.showTab(this.active - 1);
          break;
        case 'ArrowRight':
        case 'KeyD':
          this.showTab(this.active + 1);
          break;
        case 'ArrowUp':
        case 'KeyW':
          panel?.move(-1);
          break;
        case 'ArrowDown':
        case 'KeyS':
          panel?.move(1);
          break;
        case 'Enter':
          if (event.target instanceof HTMLButtonElement && event.target.closest('.power-controls'))
            return;
          panel?.activate();
          this.renderFooter();
          break;
        case 'KeyT': {
          const first = this.data?.training[0];
          if (first) this.leave((c) => c.onTraining(first.id));
          break;
        }
        case 'Escape':
        case 'KeyE':
          this.requestClose();
          break;
        default:
          return;
      }
    }
    event.preventDefault();
    event.stopPropagation();
  };
}
