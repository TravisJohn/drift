/**
 * Game - wires the systems together and owns the loop.
 *
 * M3 scope: the ship interior, the drone, interaction (helm), the
 * destination menu, and the ShipState journey running underneath.
 * M4 scope: the space scene behind the windows (layered render, D2), the
 * TravelDirector's visual read of the journey, and the exterior cinematic
 * camera (V during travel).
 * M5 scope: the lab terminal + pluggable puzzles (D5) and the ship AI's
 * subtitles via the NarrativeDirector.
 */
import * as THREE from 'three';
import { GameLoop } from './core/loop';
import { EventBus } from './core/events';
import { InputManager } from './core/input';
import { gameConfig } from './config/gameConfig';
import { initialBridgeTheme, type BridgeThemeId } from './config/interiorThemes';
import type { ArtSurface } from './content/artManifest';
import type { SurfaceArt } from './art/surfaceArt';
import { DroneController } from './player/droneController';
import { DroneVisual } from './player/droneVisual';
import { ShipCompanions } from './player/shipCompanions';
import { GameProgress } from './state/gameProgress';
import { FollowCamera } from './player/followCamera';
import { shipLayout } from './content/shipLayout';
import { buildShip, type ShipWorld } from './world/ship/shipBuilder';
import { CabinPowerCycle } from './world/ship/cabinLighting';
import { WarpIntercom } from './audio/warpIntercom';
import { PowerCountdown } from './audio/powerCountdown';
import { getLocation, locations } from './content/destinations';
import { ShipState } from './state/shipState';
import { PlayerMode } from './state/playerMode';
import { InteractionSystem } from './interaction/interactionSystem';
import type { Interactable } from './interaction/interactable';
import { Hud } from './ui/hud';
import { DestinationMenu } from './ui/destinationMenu';
import { SpaceScene } from './world/space/spaceScene';
import { RenderPipeline } from './rendering/renderPipeline';
import { AdaptiveResolution } from './rendering/adaptiveResolution';
import {
  fitRenderScale,
  graphicsNotice,
  isIntegratedGpu,
  shortGpuName,
} from './rendering/renderScale';
import { type InteriorEnvironment, createInteriorEnvironment } from './rendering/environment';
import {
  computeTravelView,
  type TravelShipSnapshot,
  type TravelView,
} from './travel/travelDirector';
import { CinematicCamera } from './travel/cinematicCamera';
import type { CameraPose } from './player/followCamera';
import { PuzzleRegistry } from './learning/puzzleRegistry';
import { VisualLearningLab } from './learning/visualLearningLab';
import { DbtLab } from './learning/dbtLab';
import { TravellerLog } from './state/travellerLog';
import { learningStationPose } from './world/ship/learningStation';
import { PuzzleOverlay } from './ui/puzzleOverlay';
import { NarrativeDirector } from './narrative/narrativeDirector';
import { AudioManager } from './audio/audioManager';
import { IntercomEffect } from './audio/intercomEffect';
import { ShipHum } from './audio/shipHum';
import { ShipAtmosphere } from './state/shipAtmosphere';
import { OnboardRadio } from './audio/onboardRadio';
import { RadioPlayer } from './ui/radioPlayer';
import { WarningBeep } from './audio/warningBeep';
import { WarningBeat } from './player/warningBeat';
import { chooseView } from './rendering/viewMode';
import { connectAudioLibrary } from './audio/audioLibrarySource';
import { connectArt } from './art/surfaceArt';
import type { RoomSpec } from './content/shipLayout';
import { AppState } from './state/appState';
import { TitleScreen } from './ui/titleScreen';
import { openingPose } from './travel/openingCamera';
import { FirstWatchTour, type TourContext } from './ui/firstWatchTour';
import { FirstWatchBeacon } from './world/ship/firstWatchBeacon';
import type { FirstWatchObservation } from './state/firstWatch';
import { PauseMenu } from './ui/pauseMenu';
import { DashboardOverlay, type DashboardTabId } from './ui/dashboardOverlay';
import { CombatOverlay, type CombatOutcome } from './ui/combatOverlay';
import { CombatSounds } from './combat/combatSounds';
import type { DifficultyId } from './combat/combatTypes';
import { type SalvageOutcome, VesperOverlay } from './ui/vesperOverlay';
import { VesperSounds } from './salvage/vesperSounds';
import { AscentOverlay } from './ui/ascentOverlay';
import { cellRoomIds, VESPER_LOCATION_ID } from './content/vesperDeckPlan';
import { type DashboardData, buildDashboardData } from './ui/dashboardModel';
import { type HologramPlacement, ShipHologram } from './world/ship/shipHologram';
import { dashboardPose } from './travel/dashboardCamera';
import { vec3 } from './physics/vec3';

const IDLE_INPUT = { moveX: 0, moveZ: 0, moveY: 0 } as const;
/** Wait for a window drag to stop before re-measuring. */
const RESIZE_SETTLE_MS = 500;

export class Game {
  readonly events = new EventBus();

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly loop: GameLoop;

  private readonly input: InputManager;
  private readonly drone: DroneController;
  private readonly droneVisual: DroneVisual;
  private readonly progress = new GameProgress();
  private readonly companions = new ShipCompanions();
  private companionTime = 0;
  private readonly followCamera: FollowCamera;
  private ship: ShipWorld;
  private readonly bridgeStudy =
    import.meta.env.DEV &&
    (new URLSearchParams(window.location.search).has('bridgeTheme') ||
      new URLSearchParams(window.location.search).has('learning') ||
      new URLSearchParams(window.location.search).has('logbook'));
  private readonly learningStudy =
    import.meta.env.DEV && new URLSearchParams(window.location.search).has('learning');
  private readonly dbtStudy =
    import.meta.env.DEV && new URLSearchParams(window.location.search).has('dbt');
  private readonly logbookStudy =
    import.meta.env.DEV && new URLSearchParams(window.location.search).has('logbook');
  private bridgeTheme: BridgeThemeId = initialBridgeTheme(
    new URLSearchParams(window.location.search).get('bridgeTheme'),
    import.meta.env.DEV,
  );
  private themeBuildMs = 0;
  private readonly surfaceArt = new Map<ArtSurface, SurfaceArt>();

  private readonly shipState: ShipState;
  private readonly spaceScene: SpaceScene;
  private readonly spaceCamera: THREE.PerspectiveCamera;
  private readonly pipeline: RenderPipeline;
  private readonly environment: InteriorEnvironment;
  private readonly resolution: AdaptiveResolution;
  // The hallway comparison uses one drawing pixel per CSS pixel at every frame.
  private readonly sharpHallway =
    new URLSearchParams(window.location.search).get('hallway') === 'sharp';
  private readonly gpuName: string;
  private showPerf = false;
  /** True once the player has dragged the view: they know how, hide the hint. */
  private hasLooked = false;
  private resizeTimer: number | undefined;
  private readonly cinematicCamera = new CinematicCamera();
  private cinematicPose: CameraPose | null = null;
  /** True while the follow camera is out in space, beyond the hull. */
  private droneOutside = false;
  /** True once the tether warning has been spoken for this excursion. */
  private tetherWarned = false;
  private travelView: TravelView;
  private travelTickMs = 0;
  private readonly warpIntercom = new WarpIntercom();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly playerMode = new PlayerMode();
  private readonly interaction = new InteractionSystem();
  private readonly interactables: Interactable[] = [];
  private readonly hud: Hud;
  private readonly menu = new DestinationMenu();
  private readonly puzzles = new PuzzleRegistry();
  private readonly puzzleOverlay = new PuzzleOverlay();
  private terminalView: { from: CameraPose; to: CameraPose; started: number } | null = null;
  private readonly narrative = new NarrativeDirector();
  private readonly intercom = new IntercomEffect();
  /** The ship's own synthesized hum: electrical, air, engine rumble. */
  private readonly hum = new ShipHum();
  /** The drone's tether alarm: one beat drives the beep and the antenna flash. */
  private readonly warningBeep = new WarningBeep();
  private readonly warningBeat = new WarningBeat();
  // Ship music is piped through the intercom. The Vesper score plays directly.
  private readonly audio = new AudioManager(
    undefined,
    undefined,
    undefined,
    (element, category) => {
      if (category === 'music' && element instanceof HTMLMediaElement)
        this.intercom.connect(element);
    },
  );
  private readonly cryoRoom: RoomSpec | null;
  /** Bow and stern of the deck plan, for where the drone is along the ship. */
  private readonly shipBowZ = Math.min(...shipLayout.rooms.map((r) => r.minZ));
  private readonly shipSternZ = Math.max(...shipLayout.rooms.map((r) => r.maxZ));
  private elapsed = 0;
  private readonly cabinPower = new CabinPowerCycle();
  private readonly powerCountdown = new PowerCountdown();
  private cryoGain = 0;

  // --- M7: app flow and the fps probe ---
  private readonly appState = new AppState();
  private readonly titleScreen = new TitleScreen();
  private openingSeconds = 0;
  private readonly firstWatch = new FirstWatchTour(
    undefined,
    () => this.returnGuideFocus(),
    () => this.releaseControls(),
    () => {
      this.powerCountdown.update(null);
      this.hud.setSubtitle(this.warpIntercom.subtitle);
    },
  );
  private readonly firstWatchBeacon: FirstWatchBeacon;
  private readonly pauseMenu = new PauseMenu();

  // --- Ship dashboard: bridge holo-table, forward view, ship hologram ---
  private readonly travellerLog = new TravellerLog();
  private readonly atmosphere = new ShipAtmosphere();
  private readonly radio = new OnboardRadio();
  private readonly radioPlayer = new RadioPlayer(this.radio);
  private readonly radioAbort = new AbortController();
  private atmosphereUnsubscribe: (() => void) | null = null;
  private readonly dashboard = new DashboardOverlay(this.travellerLog, {
    atmosphere: this.atmosphere,
    radio: this.radio,
  });
  // --- Tactical combat: a 2D fight on the hologram (src/combat) ---
  private readonly combatSounds = new CombatSounds();
  private readonly combat = new CombatOverlay({ audio: this.combatSounds });
  // --- Vesper Station blackout: the drone's away mission (src/salvage) ---
  private readonly salvageSounds = new VesperSounds(undefined, () =>
    this.audio.isLoopPlaying('music_vesper'),
  );
  private readonly salvage = new VesperOverlay({ audio: this.salvageSounds });
  // --- Hadal ascent: the diving robot's climb (src/ascent) ---
  private readonly ascent = new AscentOverlay();
  private readonly hologram = new ShipHologram(shipLayout);
  private readonly bridgeRoom: RoomSpec;
  private readonly hologramAtTable: HologramPlacement;
  private readonly hologramInView: HologramPlacement;
  private dashboardView: CameraPose | null = null;
  private dashboardRefresh = 0;
  /** True when any modal overlay was open at the end of the last step. */
  private lastOverlayOpen = false;
  private lastFrameAt: number | null = null;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fps = 0;

  private readonly onResize = (): void => {
    this.handleResize();
    // A different window size (or screen) means a different pixel count:
    // re-measure once the dragging stops.
    window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => this.calibrateResolution(), RESIZE_SETTLE_MS);
  };
  private readonly onCanvasClick = (): void => {
    // The first gesture also unlocks audio (browser autoplay rules, M6).
    this.audio.unlock();
    this.intercom.resume();
    this.hum.resume();
    this.warningBeep.resume();
    this.combatSounds.resume();
  };
  /** Silence inactive tabs, including the continuous synthesized ship hum. */
  private readonly onPageVisibility = (): void => {
    this.applyPageVisibility();
  };

  private applyPageVisibility(): void {
    this.radio.visibility(document.hidden);
    this.audio.setSuspended(document.hidden);
    if (document.hidden) {
      this.firstWatch.suspend();
      this.intercom.suspend();
      this.hum.suspend();
      this.warningBeep.suspend();
      this.combatSounds.suspend();
      this.salvageSounds.suspend();
      this.powerCountdown.update(null);
      this.warpIntercom.pause();
      this.radio.setDucked(false);
      this.releaseControls();
    } else {
      this.travelTickMs = performance.now();
      if (this.appState.state !== 'title') {
        this.intercom.resume();
        this.hum.resume();
        this.warningBeep.resume();
        this.combatSounds.resume();
        if (this.playerMode.mode === 'onSalvage') this.salvageSounds.resume();
        if (this.appState.isPlaying) this.warpIntercom.resume();
      }
    }
  }
  /** A hand on the view while it is being dragged round. */
  private readonly onLookChange = (looking: boolean): void => {
    this.renderer.domElement.style.cursor = looking ? 'grabbing' : '';
  };

  constructor(private readonly container: HTMLElement) {
    // No canvas anti-aliasing: the frame is drawn offscreen and smoothed
    // there (FXAA); multisampling the final copy would be paid for nothing.
    // On a laptop with two graphics chips, ask for the fast one. It is only
    // a request: the browser and Windows have the final say.
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.gpuName = this.readGpuName();
    this.resolution = new AdaptiveResolution({
      ...gameConfig.rendering.adaptive,
      minScale: this.sharpHallway ? 1 : gameConfig.rendering.adaptive.minScale,
      maxScale: this.sharpHallway ? 1 : gameConfig.rendering.maxPixelRatio,
    });
    this.renderer.setPixelRatio(this.resolution.calibrate(this.sharpestPixelRatio()));
    this.renderer.setClearColor(0x05060a);
    // Layered render (D2): we clear manually - space first, interior on top.
    this.renderer.autoClear = false;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.tabIndex = -1;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);

    // Gentle distance haze; makes the long corridor read deep and quiet.
    this.scene.fog = new THREE.FogExp2(0x05060a, 0.03);

    this.ship = buildShip(shipLayout, this.bridgeTheme); // throws on invalid layout content
    this.scene.add(this.ship.group);
    const applyAtmosphere = (): void => {
      const s = this.atmosphere.settings;
      this.radio.configure(s.music, s.background);
      this.warpIntercom.setLevel(s.announcements);
      this.powerCountdown.setLevel(s.announcements);
      if (this.firstWatch.isActive) this.updateFirstWatch();
      document.documentElement.style.setProperty(
        '--console-glow',
        String(0.25 + 0.75 * s.consoleGlow),
      );
    };
    this.atmosphereUnsubscribe = this.atmosphere.subscribe(applyAtmosphere);
    applyAtmosphere();
    this.radio.visibility(document.hidden);
    void this.radio.load(this.radioAbort.signal);
    // Author-supplied wall/floor/ceiling art, if any, replaces the generated look.
    void connectArt((surface, art) => {
      this.surfaceArt.set(surface, art);
      this.ship.applySurfaceArt(surface, art);
    }, gameConfig.art.derivedNormalStrength);
    // Something for the metal to reflect (baked once, no image files).
    this.environment = createInteriorEnvironment(this.renderer);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = gameConfig.rendering.environmentIntensity;

    // --- M4: the universe outside the windows ---
    this.spaceScene = new SpaceScene(locations, shipLayout);
    this.spaceCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
    this.pipeline = new RenderPipeline(
      this.renderer,
      { scene: this.spaceScene.scene, camera: this.spaceCamera },
      { scene: this.scene, camera: this.camera },
    );

    // Out in space the drone is kept within reach of the hull's box.
    const start = this.learningStudy
      ? vec3(-7.6, 1.15, -4.5)
      : this.bridgeStudy
        ? vec3(1.4, 1.15, -12.8)
        : this.progress.canContinue
          ? vec3(0, 1.3, -12.6)
          : this.ship.spawn;
    this.drone = new DroneController(start, this.spaceScene.hullBounds());
    this.droneVisual = new DroneVisual();
    for (const id of this.progress.snapshot.companions) this.companions.add(id, this.companionTime);
    this.scene.add(this.droneVisual.group, this.droneVisual.groundShadow, this.companions.group);

    this.followCamera = new FollowCamera(0, 0.35);
    if (this.bridgeStudy) this.followCamera.faceBow();
    this.input = new InputManager({ onLookChange: this.onLookChange });
    // Looking starts with a right-button press on the view itself.
    this.input.attach(window, this.renderer.domElement);
    this.renderer.domElement.addEventListener('click', this.onCanvasClick);

    // --- M3: journey state, HUD, and the helm interactable ---
    this.shipState = new ShipState(this.progress.snapshot.locationId, {
      departDuration: gameConfig.travel.departDuration,
      arriveDuration: gameConfig.travel.arriveDuration,
    });
    this.travelView = computeTravelView(this.shipSnapshot());
    this.spaceScene.update(0, this.travelView);
    this.hud = new Hud();
    this.refreshStatus();

    const helmProp = shipLayout.props.find((p) => p.id === 'helm');
    if (!helmProp) {
      throw new Error('Ship layout has no prop with id "helm"');
    }
    this.interactables.push({
      id: 'helm',
      position: helmProp.center,
      radius: gameConfig.interaction.helmRadius,
      promptText: '[E] Helm — set course',
      onInteract: () => this.openHelm(),
    });

    this.events.on('travel:requested', ({ destinationId }) => {
      // The helm is within reach through the forward glass while docked.
      // Require the drone to be on the cabin side before sealing that opening.
      const { x, y, z } = this.drone.snapshot.position;
      if (
        z < this.bridgeRoom.minZ + gameConfig.drone.radius ||
        x < this.bridgeRoom.minX ||
        x > this.bridgeRoom.maxX ||
        y < 0 ||
        y > shipLayout.ceilingHeight
      ) {
        this.hud.setPrompt('Return to the bridge to engage warp');
        return;
      }
      this.travelTickMs = performance.now();
      const cruise = getLocation(destinationId).travelTime * gameConfig.travel.cruiseScale;
      const change = this.shipState.beginTravel(destinationId, cruise);
      this.followCamera.faceBow();
      this.events.emit('ship:phaseChanged', change);
      this.events.emit('travel:departed', { destinationId });
      this.refreshStatus();
    });

    // --- M5: the lab terminal, pluggable puzzles and the ship AI ---
    this.puzzles.register(new VisualLearningLab());
    this.puzzles.register(new DbtLab());

    const terminalProp = shipLayout.props.find((p) => p.id === 'terminal-lab');
    if (!terminalProp) {
      throw new Error('Ship layout has no prop with id "terminal-lab"');
    }
    this.interactables.push({
      id: 'terminal-lab',
      position: terminalProp.center,
      radius: gameConfig.interaction.terminalRadius,
      promptText: '[E] Learning Lab - practise dbt',
      onInteract: () => this.openTerminal('terminal-lab', 'dbt-lab'),
    });

    // --- The ship dashboard: a holo-table on the bridge ---
    const bridge = shipLayout.rooms.find((r) => r.id === 'bridge');
    const tableProp = shipLayout.props.find((p) => p.id === 'dashboard');
    if (!bridge || !tableProp) {
      throw new Error('Ship layout needs a "bridge" room and a prop with id "dashboard"');
    }
    this.bridgeRoom = bridge;
    const holo = gameConfig.dashboard;
    this.hologramAtTable = {
      position: vec3(
        tableProp.center.x,
        tableProp.center.y + tableProp.size.y / 2 + holo.tableHologram.lift,
        tableProp.center.z,
      ),
      scale: holo.tableHologram.scale,
      tilt: holo.tableHologram.tilt,
    };
    this.hologramInView = {
      position: vec3(
        (bridge.minX + bridge.maxX) / 2,
        holo.viewHologram.height,
        bridge.minZ + (bridge.maxZ - bridge.minZ) * holo.viewHologram.forward,
      ),
      scale: holo.viewHologram.scale,
      tilt: holo.viewHologram.tilt,
    };
    this.hologram.setPlacement(this.hologramAtTable);
    this.scene.add(this.hologram.group);
    this.firstWatchBeacon = new FirstWatchBeacon(tableProp.center);
    this.scene.add(this.firstWatchBeacon.group);
    this.interactables.push({
      id: 'dashboard',
      position: tableProp.center,
      radius: gameConfig.interaction.dashboardRadius,
      promptText: '[E] Command deck — navigation, cameras, ship',
      onInteract: () => this.openDashboard(),
    });
    this.events.on('dashboard:opened', () => this.narrative.trigger('dashboardOpened'));
    this.events.on('player:modeChanged', () => this.updateHint());

    // The ship AI reacts to the journey; the director decides what it says.
    this.events.on('app:started', () => {
      if (!this.firstWatch.isActive) this.narrative.trigger('started');
    });
    this.events.on('travel:departed', ({ destinationId }) => {
      this.travellerLog.recordDeparture(
        getLocation(this.shipState.locationId).name,
        getLocation(destinationId).name,
      );
      this.narrative.trigger('departed');
      this.firstWatch.interrupt();
      this.powerCountdown.update(null);
      this.warpIntercom.play('departed');
    });
    this.events.on('ship:phaseChanged', ({ to }) => {
      if (to === 'cruising') this.narrative.trigger('cruising');
    });
    this.events.on('travel:arrived', ({ destinationId }) => {
      this.travellerLog.recordArrival(getLocation(destinationId).name);
      this.narrative.trigger('arrived');
      this.firstWatch.interrupt();
      this.powerCountdown.update(null);
      this.warpIntercom.play('arrived', destinationId);
      // Vesper's distress beacon: point the player at the away mission.
      if (destinationId === VESPER_LOCATION_ID) this.narrative.trigger('vesperBeacon');
    });
    this.events.on('terminal:opened', () => this.narrative.trigger('terminalOpened'));

    // --- M6: the soundscape follows the journey (author-supplied files) ---
    // The file listing arrives async and again whenever files change.
    connectAudioLibrary((library) => this.audio.setLibrary(library));
    this.cryoRoom = shipLayout.rooms.find((r) => r.id === 'cryo') ?? null;
    this.events.on('app:started', () => {
      this.audio.setLoopGain('amb_cryo_bay', 0); // swells only inside the bay
      this.setDockedSoundscape(true);
    });
    this.events.on('ship:phaseChanged', ({ to }) => {
      if (to === 'departing') {
        this.audio.playOnce('sfx_depart');
        this.audio.playLoop('amb_engine_cruise');
      } else if (to === 'docked') {
        this.audio.playOnce('sfx_arrive');
        this.audio.stopLoop('amb_engine_cruise');
      }
    });
    this.events.on('terminal:opened', () => this.audio.playOnce('sfx_terminal'));

    this.loop = new GameLoop(
      {
        update: (dt) => this.update(dt),
        render: (alpha) => this.render(alpha),
      },
      {
        updateHz: gameConfig.simulation.updateHz,
        maxCatchUpSteps: gameConfig.simulation.maxCatchUpSteps,
      },
    );

    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onPageVisibility);
    this.onPageVisibility();
    this.handleResize();
    this.updateHint();
  }

  /** Boot to the live exterior opening without advancing the saved journey. */
  start(entry?: 'guided' | 'free'): void {
    if (!entry)
      this.titleScreen.show({
        onBegin: () => this.beginSession(),
        onFirstWatch: () => this.beginSession(true),
        previewFirstTime: new URLSearchParams(window.location.search).has('firstwatch'),
        dockedAt: this.progress.canContinue
          ? getLocation(this.shipState.locationId).name
          : undefined,
        notice:
          graphicsNotice(this.gpuName) ??
          (this.bridgeStudy
            ? 'Interior study: press Esc to compare Classic and Warm Retro. Visit the Visual Learning Lab through the first left hallway door.'
            : null),
      });
    this.spaceScene.prepare(this.renderer);
    if (entry) this.beginSession(entry === 'guided');
    else this.spaceScene.showOpening();
    this.calibrateResolution();
    this.loop.start();
  }

  /** The Begin click: a real user gesture, so it may unlock audio. */
  private beginSession(guided = false): void {
    this.spaceScene.restoreJourney(this.travelView);
    this.audio.unlock();
    this.intercom.resume();
    this.hum.resume();
    this.warningBeep.resume();
    this.combatSounds.resume();
    this.appState.start();
    this.travellerLog.ensurePreface(getLocation(this.shipState.locationId).name);
    this.progress.dock(this.shipState.locationId);
    if (guided) this.startFirstWatch();
    this.events.emit('app:started');
    if (!guided && this.dbtStudy) this.openTerminal('dashboard', 'dbt-lab');
    else if (!guided && this.learningStudy) this.openTerminal('terminal-lab');
    else if (!guided && this.logbookStudy) this.openDashboard('logbook');
    else if (
      !guided &&
      import.meta.env.DEV &&
      new URLSearchParams(location.search).get('deck') === 'ship'
    )
      this.openDashboard('ship');
    // Dev shortcut while the climb is built (A1): `?ascent` drops straight
    // into the Hadal ascent so its feel can be tuned without the journey.
    if (
      !guided &&
      import.meta.env.DEV &&
      new URLSearchParams(window.location.search).has('ascent')
    ) {
      this.startAscent();
    }
  }

  dispose(): void {
    this.firstWatch.close();
    this.firstWatchBeacon.dispose();
    this.atmosphereUnsubscribe?.();
    this.radioAbort.abort();
    this.radio.dispose();
    this.radioPlayer.dispose();
    document.documentElement.style.removeProperty('--console-glow');
    this.loop.stop();
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onPageVisibility);
    window.clearTimeout(this.resizeTimer);
    this.renderer.domElement.removeEventListener('click', this.onCanvasClick);
    this.input.detach();
    this.menu.close();
    this.puzzleOverlay.close();
    this.titleScreen.close();
    this.pauseMenu.close();
    this.dashboard.close();
    this.combat.close();
    this.salvage.close();
    this.ascent.close();
    this.hologram.dispose();
    this.audio.dispose();
    this.powerCountdown.dispose();
    this.warpIntercom.dispose();
    this.intercom.dispose();
    this.hum.dispose();
    this.warningBeep.dispose();
    this.combatSounds.dispose();
    this.salvageSounds.dispose();
    this.hud.dispose();
    this.ship.dispose();
    this.spaceScene.dispose();
    this.pipeline.dispose();
    this.environment.dispose();
    this.droneVisual.dispose();
    this.companions.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** Read-only state for dev tooling and tests (see main.ts). */
  get debugSnapshot(): {
    position: { x: number; y: number; z: number };
    cameraYaw: number;
    shipPhase: string;
    locationId: string;
    playerMode: string;
    starDrift: number;
    appState: string;
    fps: number;
    bridgeTheme: BridgeThemeId;
    themeBuildMs: number;
    audioSuspended: boolean;
  } {
    const { position } = this.drone.snapshot;
    return {
      position,
      cameraYaw: this.followCamera.yaw,
      shipPhase: this.shipState.phase,
      locationId: this.shipState.locationId,
      playerMode: this.playerMode.mode,
      starDrift: this.travelView.driftSpeed,
      appState: this.appState.state,
      fps: this.fps,
      bridgeTheme: this.bridgeTheme,
      themeBuildMs: this.themeBuildMs,
      audioSuspended: this.audio.isSuspended,
    };
  }

  private update(dt: number): void {
    if (document.hidden) return;
    // Always consume edge presses so stale ones can't fire later.
    const interactPressed = this.input.consumePress('KeyE');
    const viewPressed = this.input.consumePress('KeyV');
    const escPressed = this.input.consumePress('Escape');
    if (this.input.consumePress('F2')) {
      this.showPerf = !this.showPerf;
      this.refreshPerf();
    }
    const overlayWasOpen = this.lastOverlayOpen;
    this.lastOverlayOpen =
      this.menu.isOpen ||
      this.puzzleOverlay.isOpen ||
      this.pauseMenu.isOpen ||
      this.dashboard.isOpen ||
      this.combat.isOpen ||
      this.salvage.isOpen ||
      this.ascent.isOpen;

    // Title / pause: time stands still, but the ship keeps breathing and
    // audio fades keep moving so nothing pops when the player returns.
    if (!this.appState.isPlaying) {
      this.firstWatch.suspend();
      if (this.titleScreen.isOpen) {
        const openingDt = this.reducedMotion.matches ? 0 : dt;
        this.openingSeconds += openingDt;
        this.spaceScene.update(openingDt, this.travelView);
      }
      this.animateCabin(dt);
      this.audio.update(dt);
      this.input.consumeLookDelta();
      return;
    }

    // Esc pauses - unless this press just closed an overlay (its own
    // listener handled it between steps) or we are mid-overlay.
    if (escPressed && this.playerMode.isRoaming && !overlayWasOpen) {
      this.openPause();
      return;
    }

    // The journey continues regardless of what the player is doing (D3).
    // Flight uses elapsed play time even when the physics loop drops catch-up steps.
    const now = performance.now();
    const travelDt = this.shipState.phase === 'docked' ? 0 : (now - this.travelTickMs) / 1000;
    this.travelTickMs = now;
    for (const change of this.shipState.update(travelDt)) {
      this.events.emit('ship:phaseChanged', change);
      if (change.from === 'departing')
        this.warpIntercom.syncDeparture(gameConfig.travel.departDuration);
      if (change.to === 'docked' && change.destinationId) {
        this.progress.dock(this.shipState.locationId);
        this.events.emit('travel:arrived', { destinationId: change.destinationId });
        // The exterior shot of a journey ends when the journey does.
        if (this.playerMode.mode === 'cinematic') this.exitCinematic();
      }
    }
    if (this.shipState.phase === 'departing')
      this.warpIntercom.syncDeparture(
        this.shipState.phaseProgress * gameConfig.travel.departDuration,
      );
    this.refreshStatus();
    this.updateTether(dt);
    this.updateFirstWatch();

    // M5: the ship AI's subtitle (null = silence).
    const narrativeSubtitle = this.narrative.update(dt);
    this.hud.setSubtitle(
      this.warpIntercom.subtitle ??
        this.powerCountdown.subtitle ??
        (this.firstWatch.isActive ? null : narrativeSubtitle),
    );

    // M6: breathing glows, light waver, and the soundscape.
    if (!this.atmosphere.settings.steady)
      this.cabinPower.advance(
        dt,
        this.cabinPower.voice && (this.warpIntercom.hasPriority || this.firstWatch.hasVoice),
      );
    this.animateCabin(dt);
    this.companionTime += dt;
    this.companions.update(this.companionTime);
    this.hologram.setMarker(this.drone.snapshot.position);

    // M4: space keeps drifting whatever the player is doing.
    this.travelView = computeTravelView(this.shipSnapshot());
    this.spaceScene.update(dt, this.travelView);
    this.updateAudio(dt);

    if (this.playerMode.mode === 'inCombat') {
      // The fight runs on the hologram; the bridge view waits behind it.
      this.dashboardView = dashboardPose(this.bridgeRoom, this.elapsed);
      this.combat.update(dt);
    }

    if (this.playerMode.mode === 'onSalvage') {
      // The drone is aboard Vesper; the ship waits, docked, behind the feed.
      this.salvage.update(dt);
    }

    if (this.playerMode.mode === 'onAscent') {
      // The robot climbs on Hadal; the ship waits behind the feed.
      this.ascent.update(dt);
    }

    if (this.playerMode.mode === 'atDashboard') {
      this.dashboardView = dashboardPose(this.bridgeRoom, this.elapsed);
      this.dashboardRefresh += dt;
      if (this.dashboardRefresh >= gameConfig.dashboard.refreshSeconds) {
        this.dashboardRefresh = 0;
        this.dashboard.update(this.dashboardData());
      }
    }

    if (this.playerMode.mode === 'cinematic') {
      if (viewPressed) {
        this.exitCinematic();
      } else {
        this.cinematicPose = this.cinematicCamera.update(dt);
      }
    } else if (viewPressed && this.playerMode.isRoaming) {
      this.enterCinematic();
    }

    let tourLook = 0;
    let tourMovement = 0;
    if (this.playerMode.isRoaming) {
      const look = this.input.consumeLookDelta();
      tourLook = Math.hypot(look.dx, look.dy);
      this.followCamera.applyLook(look);
      if (!this.hasLooked && (look.dx !== 0 || look.dy !== 0)) {
        this.hasLooked = true;
        this.updateHint();
      }
      const actions = this.input.sample();
      this.drone.update(dt, actions, this.followCamera.yaw, this.flightColliders);
      if (actions.moveX || actions.moveY || actions.moveZ) {
        const { position: p, prevPosition: prev } = this.drone.snapshot;
        tourMovement = Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
      }

      const focusChange = this.interaction.update(this.drone.snapshot.position, this.interactables);
      if (focusChange) {
        this.hud.setPrompt(focusChange.focused?.promptText ?? null);
        if (focusChange.blurred) {
          this.events.emit('interact:blurred', { interactableId: focusChange.blurred.id });
        }
        if (focusChange.focused) {
          this.events.emit('interact:focused', { interactableId: focusChange.focused.id });
        }
      }
      if (interactPressed && !overlayWasOpen) {
        this.interaction.focused?.onInteract();
      }
    } else {
      // Menus/overlays own the keys; the drone settles where it is.
      this.input.consumeLookDelta();
      this.drone.update(dt, IDLE_INPUT, this.followCamera.yaw, this.flightColliders);
    }
    this.updateFirstWatch({
      lookPixels: tourLook,
      movedMetres: tourMovement,
      deckOpen: this.dashboard.isOpen,
      underway: this.shipState.phase !== 'docked',
      atmosphereOpen: this.dashboard.isOpen && this.dashboard.isAtmosphereOpen,
      logbookOpen: this.dashboard.isOpen && this.dashboard.activeTab === 'logbook',
      learningOpen:
        this.puzzleOverlay.activeModuleId === 'visual-pareto' ||
        this.puzzleOverlay.activeModuleId === 'dbt-lab',
    });
  }

  private get flightColliders() {
    return this.shipState.phase === 'docked' ? this.ship.colliders : this.ship.sealedColliders;
  }

  private animateCabin(dt: number): void {
    this.elapsed += dt;
    const settings = this.atmosphere.settings;
    const level = settings.steady ? 1 : this.cabinPower.level;
    const hearCabin =
      this.appState.isPlaying &&
      !this.playerMode.isAway &&
      !this.warpIntercom.isSpeaking &&
      !this.firstWatch.hasVoice &&
      !settings.steady &&
      settings.announcements > 0;
    this.powerCountdown.update(hearCabin ? this.cabinPower.voiceOffset : null);
    this.radio.setDucked(
      this.warpIntercom.isSpeaking || this.powerCountdown.isSpeaking || this.firstWatch.isSpeaking,
    );
    this.scene.environmentIntensity =
      gameConfig.rendering.environmentIntensity *
      level *
      Math.max(0.08, settings.lights.whole.brightness);
    this.ship.update(this.elapsed, level, this.reducedMotion.matches, settings);
    this.hologram.update(this.elapsed, this.reducedMotion.matches);
  }

  /** Freeze the simulation and show the pause menu (Esc, M7). */
  private openPause(): void {
    this.firstWatch.suspend();
    this.powerCountdown.update(null);
    this.warpIntercom.pause();
    this.appState.pause();
    this.events.emit('app:paused');
    this.pauseMenu.open({
      onFirstWatch: () => this.startFirstWatch(),
      ...(this.bridgeStudy
        ? {
            bridgeStudy: {
              theme: this.bridgeTheme,
              onChange: (theme: BridgeThemeId) => this.changeBridgeTheme(theme),
            },
          }
        : {}),
      onResume: () => {
        this.travelTickMs = performance.now();
        this.warpIntercom.resume();
        this.appState.resume();
        this.events.emit('app:resumed');
        this.updateFirstWatch();
      },
    });
  }

  private startFirstWatch(): void {
    if (!this.appState.isPlaying || !this.playerMode.isRoaming) return;
    const table = shipLayout.props.find((p) => p.id === 'dashboard')!;
    this.releaseControls();
    this.powerCountdown.update(null);
    this.drone.place(vec3(table.center.x, 1.1, table.center.z + 3));
    this.followCamera.faceBow();
    this.firstWatch.start(document.body, this.firstWatchContext());
    this.renderer.domElement.focus();
    this.updateFirstWatch();
  }

  private firstWatchContext(): TourContext {
    return {
      suspended:
        document.hidden ||
        !this.appState.isPlaying ||
        this.playerMode.isAway ||
        this.combat.isOpen ||
        this.menu.isOpen ||
        this.playerMode.mode === 'cinematic',
      blocked: this.warpIntercom.hasPriority,
      level: this.atmosphere.settings.announcements,
      dashboardOpen: this.dashboard.isOpen,
      host: this.puzzleOverlay.guideHost ?? this.dashboard.guideHost ?? document.body,
    };
  }

  private updateFirstWatch(observation: FirstWatchObservation = {}): void {
    const context = this.firstWatchContext();
    this.firstWatch.update(observation, context);
    this.firstWatchBeacon.update(
      this.elapsed,
      this.firstWatch.isActive &&
        this.firstWatch.state.step?.id === 'deck' &&
        this.playerMode.isRoaming &&
        !context.suspended,
      this.reducedMotion.matches,
    );
  }

  private returnGuideFocus(): void {
    const host = this.puzzleOverlay.guideHost ?? this.dashboard.guideHost;
    if (host) host.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    else this.renderer.domElement.focus();
  }

  /** Presentation-only rebuild while paused. Controllers, travel, audio and saves stay in place. */
  private changeBridgeTheme(theme: BridgeThemeId): void {
    if (theme === this.bridgeTheme) return;
    const started = performance.now();
    const next = buildShip(shipLayout, theme);
    try {
      for (const [surface, art] of this.surfaceArt) next.applySurfaceArt(surface, art);
      next.update(
        this.elapsed,
        this.atmosphere.settings.steady ? 1 : this.cabinPower.level,
        this.reducedMotion.matches,
        this.atmosphere.settings,
      );
    } catch (error) {
      next.dispose();
      throw error;
    }
    const previous = this.ship;
    this.scene.add(next.group);
    this.scene.remove(previous.group);
    this.ship = next;
    this.bridgeTheme = theme;
    previous.dispose();
    this.themeBuildMs = performance.now() - started;
    this.lastFrameAt = null;
  }

  /** Crossfade these ship loops on leaving for Vesper and returning to the bridge. */
  private setDockedSoundscape(audible: boolean): void {
    for (const loop of ['amb_ship_hum', 'sfx_drone_hover', 'amb_cryo_bay']) {
      if (audible) this.audio.playLoop(loop);
      else this.audio.stopLoop(loop);
    }
  }

  /** Per-step audio gains: hover follows speed, cryo ambience proximity. */
  private updateAudio(dt: number): void {
    const mix = this.atmosphere.settings;
    this.audio.setLoopGain('amb_ship_hum', mix.hum);
    const { velocity, position } = this.drone.snapshot;
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    const factor = Math.min(1, speed / gameConfig.drone.maxSpeed);
    const idle = gameConfig.audio.hoverIdleGain;
    this.audio.setLoopGain('sfx_drone_hover', idle + (1 - idle) * factor);

    if (this.cryoRoom) {
      const inside =
        position.x >= this.cryoRoom.minX &&
        position.x <= this.cryoRoom.maxX &&
        position.z >= this.cryoRoom.minZ &&
        position.z <= this.cryoRoom.maxZ;
      const blend = 1 - Math.exp(-2 * dt);
      this.cryoGain += ((inside ? 1 : 0) - this.cryoGain) * blend;
      this.audio.setLoopGain('amb_cryo_bay', this.cryoGain * mix.air);
    }

    // The engine spools with the journey: louder and higher as speed builds.
    const cfg = gameConfig.audio;
    const way = this.travelView.driftSpeed;
    this.audio.setLoopGain(
      'amb_engine_cruise',
      (cfg.engineIdleGain + (1 - cfg.engineIdleGain) * way) * mix.engine,
    );
    this.audio.setLoopRate(
      'amb_engine_cruise',
      cfg.engineIdleRate + (1 - cfg.engineIdleRate) * way,
    );
    // The hum grows toward the engine room (0 at the bow, 1 at the stern).
    const nearEngine = (position.z - this.shipBowZ) / (this.shipSternZ - this.shipBowZ);
    this.hum.update({
      engine: way,
      nearEngine,
      outside: this.droneOutside,
      muted: this.playerMode.isAway,
      electricalGain: mix.hum,
      airGain: mix.air,
      rumbleGain: mix.engine,
    });
    this.audio.setLoopGain('music_vesper', this.salvageSounds.muted ? 0 : 1);
    this.audio.update(dt);
    this.intercom.setLevel(this.audio.categoryLevel('music'));
  }

  /** Enter the exterior travel shot (V during travel, M4). */
  private enterCinematic(): void {
    this.events.emit('player:modeChanged', this.playerMode.enterCinematic());
    const focusChange = this.interaction.clear();
    if (focusChange?.blurred) {
      this.events.emit('interact:blurred', { interactableId: focusChange.blurred.id });
    }
    this.cinematicCamera.reset();
    this.cinematicPose = this.cinematicCamera.update(0);
    this.updateExteriorVisibility();
    this.hud.setPrompt('[V] Return inside');
  }

  private exitCinematic(): void {
    this.events.emit('player:modeChanged', this.playerMode.exitToRoaming());
    this.cinematicPose = null;
    this.updateExteriorVisibility();
    this.hud.setPrompt(null);
  }

  /** The slice of ShipState the TravelDirector reads. */
  private shipSnapshot(): TravelShipSnapshot {
    return {
      phase: this.shipState.phase,
      phaseProgress: this.shipState.phaseProgress,
      locationId: this.shipState.locationId,
      destinationId: this.shipState.destinationId,
    };
  }

  /** Open the destination menu at the helm (only meaningful while docked). */
  private openHelm(): void {
    if (this.shipState.phase !== 'docked') {
      // Autopilot already has the helm; the ship AI says so (cooldown-gated).
      this.narrative.trigger('helmLocked');
      return;
    }
    this.events.emit('player:modeChanged', this.playerMode.enterHelm());
    this.releaseControls();

    this.audio.playOnce('sfx_ui_blip');
    const choices = locations.filter((l) => l.id !== this.shipState.locationId);
    this.menu.open(choices, {
      onSelect: (destinationId) => {
        this.events.emit('player:modeChanged', this.playerMode.exitToRoaming());
        this.events.emit('travel:requested', { destinationId });
      },
      onCancel: () => {
        this.events.emit('player:modeChanged', this.playerMode.exitToRoaming());
      },
    });
  }

  /** Hand the screen to an overlay: drop focus and prompt. */
  private releaseControls(): void {
    this.input.release();
    const focusChange = this.interaction.clear();
    if (focusChange?.blurred) {
      this.events.emit('interact:blurred', { interactableId: focusChange.blurred.id });
    }
    this.hud.setPrompt(null);
  }

  /** What the dashboard shows right now, from live game state. */
  private dashboardData(): DashboardData {
    const destinationId = this.shipState.destinationId;
    return buildDashboardData({
      companions: this.progress.snapshot.companions,
      power: this.atmosphere.settings.steady
        ? {
            ...this.cabinPower.snapshot,
            busy: false,
            status: 'Steady lighting · atmosphere override',
          }
        : this.cabinPower.snapshot,
      rooms: shipLayout.rooms,
      podCount: shipLayout.props.filter((p) => p.kind === 'pod').length,
      phase: this.shipState.phase,
      progress: this.shipState.progress,
      places: locations,
      locationId: this.shipState.locationId,
      destinationId: destinationId ?? null,
      cruiseScale: gameConfig.travel.cruiseScale,
      // Every registered module appears here: the AWS training entry point.
      training: this.puzzles.ids().map((id) => ({ id, title: this.puzzles.get(id).title })),
      salvageRecovered: this.progress.snapshot.vesperRecovered,
    });
  }

  /** Open the ship dashboard at the bridge holo-table, on one of its tabs. */
  private openDashboard(tab: DashboardTabId = 'navigation'): void {
    this.events.emit('player:modeChanged', this.playerMode.enterDashboard());
    this.releaseControls();
    this.audio.playOnce('sfx_ui_blip');
    this.dashboardView = dashboardPose(this.bridgeRoom, this.elapsed);
    this.dashboardRefresh = 0;
    this.hologram.setPlacement(this.hologramInView);
    this.events.emit('dashboard:opened');

    this.dashboard.open(
      this.dashboardData(),
      {
        onRoomSelected: (roomId) => this.hologram.setHighlight(roomId),
        onPowerCommand: (command) => {
          if (command !== 'voice')
            this.atmosphere.change((s) => {
              s.steady = false;
            });
          if (command === 'start') this.cabinPower.startNow();
          if (command === 'automatic')
            this.cabinPower.setAutomatic(!this.cabinPower.snapshot.automatic);
          if (command === 'voice') this.cabinPower.voice = !this.cabinPower.voice;
          this.dashboard.update(this.dashboardData());
        },
        onSetCourse: (destinationId) => this.setCourseFromDashboard(destinationId),
        onExteriorView: () => {
          this.closeDashboard();
          this.enterCinematic();
        },
        onCombat: (difficulty) => {
          this.closeDashboard();
          this.startCombat(difficulty);
        },
        onSalvage: () => {
          this.closeDashboard();
          this.startSalvage();
        },
        onTraining: (moduleId) => {
          this.closeDashboard();
          this.openTerminal('dashboard', moduleId);
        },
        onClose: () => this.closeDashboard(),
      },
      document.body,
      tab,
    );
  }

  /** Begin a tactical fight on the hologram (from the dashboard's tactical tab). */
  private startCombat(difficulty: DifficultyId): void {
    this.events.emit('player:modeChanged', this.playerMode.enterCombat());
    this.releaseControls();
    this.dashboardView = dashboardPose(this.bridgeRoom, this.elapsed);
    this.combatSounds.resume();
    this.combat.open(difficulty, {
      onEnd: (outcome, score) => this.endCombat(outcome, score),
    });
    this.events.emit('combat:started', { difficulty });
  }

  /** The player left the fight: back to the deck, on the tactical tab. */
  private endCombat(outcome: CombatOutcome, score: number): void {
    this.events.emit('combat:ended', { outcome, score });
    this.events.emit('player:modeChanged', this.playerMode.exitToRoaming());
    this.dashboardView = null;
    this.openDashboard('tactical');
  }

  /**
   * Send the drone aboard Vesper Station (the tactical tab offers this only
   * while docked there). Its camera feed covers the screen until it returns.
   */
  private startSalvage(): void {
    if (this.shipState.phase !== 'docked' || this.shipState.locationId !== VESPER_LOCATION_ID) {
      return;
    }
    this.events.emit('player:modeChanged', this.playerMode.enterSalvage());
    this.releaseControls();
    this.powerCountdown.update(null);
    this.warpIntercom.stop();
    this.setDockedSoundscape(false);
    this.audio.playLoop('music_vesper');
    this.salvageSounds.resume();
    this.salvage.open({ onEnd: (outcome, runs, cells) => this.endSalvage(outcome, runs, cells) });
    this.events.emit('salvage:started');
  }

  /**
   * Lower the diving robot for the Hadal ascent. Its feed covers the screen
   * until it is back. A1: reached only through the dev shortcut; A2 adds
   * the Hadal destination and the Tactical tab entry.
   */
  private startAscent(): void {
    this.events.emit('player:modeChanged', this.playerMode.enterAscent());
    this.releaseControls();
    this.powerCountdown.update(null);
    this.warpIntercom.stop();
    this.setDockedSoundscape(false);
    // The climb's feed is see-through, unlike Vesper's: hide the ship HUD under it.
    this.hud.setHidden(true);
    this.ascent.open({ onEnd: () => this.endAscent() });
  }

  /** The robot is back aboard (surfaced or recalled): the ship's sounds return. */
  private endAscent(): void {
    this.hud.setHidden(false);
    this.setDockedSoundscape(true);
    this.events.emit('player:modeChanged', this.playerMode.exitToRoaming());
  }

  /** The drone is back aboard: return to the deck, on the tactical tab. */
  private endSalvage(outcome: SalvageOutcome, runs: number, cells: number): void {
    const recruit =
      outcome === 'recovered' ? this.progress.recoverVesper(cells === cellRoomIds.length) : null;
    if (recruit !== null) this.companions.add(recruit, this.companionTime);
    this.audio.stopLoop('music_vesper');
    this.setDockedSoundscape(true);
    this.events.emit('salvage:ended', { outcome, runs, cells });
    this.events.emit('player:modeChanged', this.playerMode.exitToRoaming());
    this.narrative.trigger(
      recruit !== null
        ? 'scoutRecruited'
        : outcome === 'recovered'
          ? 'salvageRecovered'
          : 'salvageAbandoned',
    );
    this.openDashboard(recruit !== null ? 'ship' : 'tactical');
  }

  /** Navigation has dismissed its overlay. Hand control back to the drone. */
  private setCourseFromDashboard(destinationId: string): void {
    this.closeDashboard();
    if (this.shipState.phase !== 'docked') return;
    this.audio.playOnce('sfx_ui_blip');
    this.events.emit('travel:requested', { destinationId });
  }

  private closeDashboard(): void {
    this.events.emit('player:modeChanged', this.playerMode.exitToRoaming());
    this.dashboardView = null;
    this.hologram.setHighlight(null);
    this.hologram.group.visible = true;
    this.hologram.setPlacement(this.hologramAtTable);
    this.events.emit('dashboard:closed');
  }

  /** Open the training overlay on one module (M5, D5). */
  private openTerminal(terminalId: string, moduleId = 'visual-pareto'): void {
    this.events.emit('player:modeChanged', this.playerMode.enterTerminal());
    this.releaseControls();
    const terminal = shipLayout.props.find(
      (prop) => prop.id === terminalId && prop.id === 'terminal-lab',
    );
    if (terminal) {
      const direction = this.camera.getWorldDirection(new THREE.Vector3());
      this.terminalView = {
        from: {
          position: {
            x: this.camera.position.x,
            y: this.camera.position.y,
            z: this.camera.position.z,
          },
          lookAt: {
            x: this.camera.position.x + direction.x,
            y: this.camera.position.y + direction.y,
            z: this.camera.position.z + direction.z,
          },
        },
        to: learningStationPose(terminal.center),
        started: performance.now(),
      };
    }
    this.events.emit('terminal:opened', { terminalId });

    this.puzzleOverlay.open(this.puzzles.get(moduleId), {
      readTelemetry: () => ({
        location: getLocation(this.shipState.locationId).name,
        phase: this.shipState.phase,
        room: terminalId === 'terminal-lab' ? 'LAB / 03' : 'BRIDGE',
        power: this.cabinPower.level,
        crewPods: shipLayout.props.filter((prop) => prop.kind === 'pod').length,
        position: this.drone.snapshot.position,
        velocity: this.drone.snapshot.velocity,
        tetherStrain: this.drone.snapshot.tetherStrain,
        companions: this.progress.snapshot.companions.length,
      }),
      onComplete: () => this.narrative.trigger('terminalComplete'),
      onClose: () => {
        this.terminalView = null;
        this.events.emit('player:modeChanged', this.playerMode.exitToRoaming());
        this.events.emit('terminal:closed', { terminalId });
      },
    });
  }

  /** Keep the HUD's quiet status line in sync with the journey. */
  private refreshStatus(): void {
    const phase = this.shipState.phase;
    if (phase === 'docked') {
      this.hud.setStatus(`Docked — ${getLocation(this.shipState.locationId).name}`);
    } else {
      const dest = this.shipState.destinationId
        ? getLocation(this.shipState.destinationId).name
        : '';
      const remaining = Math.ceil(this.shipState.secondsToArrival);
      const eta = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
      const label =
        phase === 'departing' ? 'Departing' : phase === 'arriving' ? 'Arriving' : 'Cruising';
      this.hud.setStatus(`${label} - ${dest} · ETA ${eta} · Hull sealed`);
    }
  }

  private applyDriveVibration(camera: THREE.PerspectiveCamera, scale: number): void {
    const drive = this.travelView.driftSpeed;
    if (drive <= 0 || this.reducedMotion.matches) return;
    const t = this.travelTickMs / 1000;
    // Mount flex is slow and uneven, with a tighter vibration at ignition.
    const ignition = this.shipState.phase === 'departing' ? Math.sin(Math.PI * drive) ** 2 : 0;
    const strength = scale * (drive + 0.7 * ignition) * (0.78 + 0.22 * Math.sin(2.7 * t));
    camera.rotateZ(strength * (0.01 * Math.sin(11 * t) + 0.004 * Math.sin(29 * t)));
    camera.rotateX(strength * (0.006 * Math.sin(17 * t + 0.4) + 0.003 * Math.sin(35 * t)));
    camera.rotateY(strength * 0.004 * Math.sin(13 * t + 1.1));
  }

  private render(alpha: number): void {
    if (this.ascent.isOpen) {
      // The climb draws its own scene into the shared canvas; the ship view waits.
      this.ascent.render(this.renderer, alpha);
      this.lastFrameAt = null;
      return;
    }
    if (this.salvage.isOpen) {
      // Like a fight, the drone feed covers the screen: skip the 3D view.
      this.salvage.render();
      this.lastFrameAt = null;
      return;
    }
    if (this.combat.isOpen) {
      // The fight covers the screen: draw only the hologram, and leave the
      // 3D view (and its resolution tuning) alone until it closes.
      this.combat.render(performance.now());
      this.lastFrameAt = null;
      return;
    }
    // Rolling fps over ~30 frames, for the PRD performance check (M7).
    const now = performance.now();
    if (this.lastFrameAt !== null) {
      // Slow frames lower the drawn resolution; headroom raises it again.
      if (this.resolution.sample(now - this.lastFrameAt) !== null) {
        this.renderer.setPixelRatio(this.resolution.scale);
        this.handleResize();
      }
      this.fpsAccum += now - this.lastFrameAt;
      if (++this.fpsFrames >= 30) {
        this.fps = this.fpsAccum > 0 ? (1000 * this.fpsFrames) / this.fpsAccum : 0;
        this.refreshPerf();
        this.fpsFrames = 0;
        this.fpsAccum = 0;
      }
    }
    this.lastFrameAt = now;

    if (this.titleScreen.isOpen) {
      const { position, lookAt } = openingPose(
        this.openingSeconds,
        this.spaceCamera.aspect,
        this.reducedMotion.matches,
      );
      this.spaceCamera.position.set(position.x, position.y, position.z);
      this.spaceCamera.lookAt(lookAt.x, lookAt.y, lookAt.z);
      this.pipeline.render(false);
      return;
    }

    const snapshot = this.drone.snapshot;
    this.droneVisual.apply(snapshot, alpha, now / 1000, this.warningBeat.flash);

    // Cinematic: only the space scene, from the orbiting exterior camera.
    if (this.cinematicPose !== null) {
      const { position, lookAt } = this.cinematicPose;
      this.spaceCamera.position.set(position.x, position.y, position.z);
      this.spaceCamera.lookAt(lookAt.x, lookAt.y, lookAt.z);
      this.applyDriveVibration(this.spaceCamera, 0.55);
      this.pipeline.render(false);
      return;
    }

    if (this.terminalView !== null) {
      const { from, to, started } = this.terminalView;
      const t = this.reducedMotion.matches ? 1 : Math.min(1, (now - started) / 650);
      const eased = t * t * (3 - 2 * t);
      this.camera.position.set(
        THREE.MathUtils.lerp(from.position.x, to.position.x, eased),
        THREE.MathUtils.lerp(from.position.y, to.position.y, eased),
        THREE.MathUtils.lerp(from.position.z, to.position.z, eased),
      );
      this.camera.lookAt(
        THREE.MathUtils.lerp(from.lookAt.x, to.lookAt.x, eased),
        THREE.MathUtils.lerp(from.lookAt.y, to.lookAt.y, eased),
        THREE.MathUtils.lerp(from.lookAt.z, to.lookAt.z, eased),
      );
    } else if (this.dashboardView !== null) {
      // Dashboard: a fixed view from the bridge, looking ahead.
      const { position, lookAt } = this.dashboardView;
      this.camera.position.set(position.x, position.y, position.z);
      this.camera.lookAt(lookAt.x, lookAt.y, lookAt.z);
    } else {
      // Camera tracks the interpolated visual position for judder-free follow.
      const pose = this.followCamera.update(
        1 / gameConfig.simulation.updateHz,
        {
          x: this.droneVisual.group.position.x,
          y: this.droneVisual.group.position.y,
          z: this.droneVisual.group.position.z,
        },
        this.flightColliders,
      );
      this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      this.camera.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
    }

    this.applyDriveVibration(this.camera, 1);
    if (this.dashboard.isOpen) {
      this.hologram.frameInDashboard(
        this.camera,
        this.dashboard.activeTab === 'logbook',
        window.innerWidth,
        this.dashboard.focusAmount(this.reducedMotion.matches),
        this.dashboard.activeTab === 'ship',
      );
    }
    const view = chooseView({
      cinematic: false,
      dashboard: this.dashboardView !== null,
      cameraInsideHull: this.spaceScene.hullContains(this.camera.position),
    });
    this.setDroneOutside(view === 'exterior');
    if (view === 'exterior') {
      // Out in space: the ship from outside, the same hull the V shot shows,
      // with the drone beside it. Nothing of the interior is drawn.
      this.spaceCamera.position.copy(this.camera.position);
      this.spaceCamera.quaternion.copy(this.camera.quaternion);
      this.pipeline.render(false);
      return;
    }

    // Layered render (D2): space from the origin with the interior camera's
    // rotation, then depth cleared and the interior drawn on top - so space
    // is only visible through the real window openings.
    this.spaceCamera.position.set(0, 0, 0);
    this.spaceCamera.quaternion.copy(this.camera.quaternion);
    this.pipeline.render(true);
  }

  /**
   * Move the drone between the interior and the space scene as its camera
   * leaves or re-enters the ship. Outside, it is drawn and lit with the
   * hull (its headlight falls on the plating); its deck shadow is hidden,
   * as there is no deck under it.
   */
  private setDroneOutside(outside: boolean): void {
    if (outside === this.droneOutside) return;
    this.droneOutside = outside;
    (outside ? this.spaceScene.scene : this.scene).add(this.droneVisual.group);
    this.droneVisual.groundShadow.visible = !outside;
    this.updateExteriorVisibility();
  }

  /**
   * The tether alarm: the drone beeps (and its antenna flashes) faster the
   * nearer it is to the limit. The ship AI speaks once when the strain is
   * serious, and may speak again only after the drone has come back.
   */
  private updateTether(dt: number): void {
    const strain = this.drone.snapshot.tetherStrain;
    if (this.warningBeat.update(dt, strain)) this.warningBeep.beep(strain);
    if (!this.tetherWarned && strain >= gameConfig.drone.tether.speakAtStrain) {
      this.tetherWarned = true;
      this.narrative.trigger('tetherWarning');
    } else if (strain === 0) {
      this.tetherWarned = false;
    }
  }

  /** The hull is drawn whenever the ship is seen from outside. */
  private updateExteriorVisibility(): void {
    this.spaceScene.setExteriorVisible(this.cinematicPose !== null || this.droneOutside);
  }

  /** The sharpest pixel ratio this screen can show, within the game's cap. */
  private sharpestPixelRatio(): number {
    return Math.min(window.devicePixelRatio, gameConfig.rendering.maxPixelRatio);
  }

  /** The graphics chip the browser gave us, as a readable name. */
  private readGpuName(): string {
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const raw: unknown = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    return shortGpuName(typeof raw === 'string' ? raw : '');
  }

  private applyPixelRatio(scale: number): void {
    this.renderer.setPixelRatio(scale);
    this.handleResize();
  }

  /**
   * Choose the drawing resolution by measurement: time a frame at the
   * sharpest and at the softest setting, and take the sharpest one that
   * fits the frame budget. Run at startup and after a resize, so a weak
   * graphics chip is on the right setting before play begins.
   */
  private calibrateResolution(): void {
    if (this.sharpHallway) {
      this.applyPixelRatio(this.resolution.calibrate(1));
      return;
    }
    const cfg = gameConfig.rendering.adaptive;
    const sharpest = this.sharpestPixelRatio();
    if (sharpest <= cfg.minScale) {
      this.applyPixelRatio(this.resolution.calibrate(sharpest));
      return;
    }
    this.render(0); // place the camera, so the timed frames show the real view
    const time = (scale: number): { scale: number; frameMs: number } => {
      this.applyPixelRatio(scale);
      return { scale, frameMs: this.pipeline.measureFrameMs(cfg.calibrationFrames) };
    };
    const high = time(sharpest);
    const low = time(cfg.minScale);
    const chosen = this.resolution.calibrate(
      fitRenderScale(low, high, cfg.budgetMs, cfg.minScale, sharpest),
    );
    this.applyPixelRatio(chosen);
    // The clock must not count the measuring itself as one slow frame.
    this.lastFrameAt = null;
    console.info(
      `Drift graphics: ${this.gpuName}; a full-sharpness frame takes ${high.frameMs.toFixed(1)} ms; ` +
        `drawing at ${chosen.toFixed(2)}x` +
        (isIntegratedGpu(this.gpuName) && chosen < sharpest
          ? ' (integrated graphics: if this machine also has a dedicated graphics chip, ' +
            'set the browser to use it in Windows Graphics settings)'
          : ''),
    );
    this.refreshPerf();
  }

  /** Update the F2 readout: frame rate, drawing resolution, graphics chip. */
  private refreshPerf(): void {
    if (!this.showPerf) {
      this.hud.setPerf(null);
      return;
    }
    const canvas = this.renderer.domElement;
    this.hud.setPerf(
      // No rate until the first half second of frames has been counted.
      `${this.fps > 0 ? `${Math.round(this.fps)} fps` : 'measuring'}\n` +
        `${canvas.width}x${canvas.height} (${this.resolution.scale.toFixed(2)}x)\n` +
        this.gpuName,
    );
  }

  private handleResize(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.spaceCamera.aspect = width / height;
    this.spaceCamera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    const pixelRatio = this.renderer.getPixelRatio();
    this.pipeline.setSize(width, height, pixelRatio);
    this.spaceScene.setViewport(height * pixelRatio, this.spaceCamera.fov);
  }

  /** Show the controls hint until the player has looked around once. */
  private updateHint(): void {
    const hint = document.getElementById('hint');
    if (!hint) return;
    // The hint is about flying; it only belongs on screen while roaming.
    hint.style.opacity = this.hasLooked || !this.playerMode.isRoaming ? '0' : '1';
  }
}
