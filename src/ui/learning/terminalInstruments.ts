import type { Vec3 } from '../../physics/vec3';

export interface TerminalTelemetry {
  readonly location: string;
  readonly phase: string;
  readonly room: string;
  readonly power: number;
  readonly crewPods: number;
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly tetherStrain: number;
  readonly companions: number;
}

// Original schematic artwork from the approved prototype, kept as static markup.
const SHIP_SVG =
  '<svg class="technical" viewBox="0 0 180 195" aria-label="Ship deck schematic">\n          <g fill="none" stroke="currentColor" stroke-width=".9">\n            <path\n              d="M90 16 109 36 112 57 128 67 128 141 112 155 109 176 71 176 68 155 52 141V67L68 57 71 36Z"\n            />\n            <path d="M75 43H105V152H75ZM54 82H126M54 117H126M75 66H105M75 135H105" />\n            <path\n              d="M66 177v8h15v-8m18 0v8h15v-8M58 66 41 72V142L56 149M122 66 139 72V142L124 149"\n            />\n            <rect x="80" y="92" width="20" height="18" fill="#c0d5a033" />\n            <circle cx="90" cy="101" r="4" fill="#d9dba2" />\n            <path d="M88 100 21 89M106 45h37M113 164h30" stroke-dasharray="2 3" />\n          </g>\n          <text x="3" y="85">LAB / 03</text>\n          <text x="146" y="48">BRDG</text>\n          <text x="146" y="167">ENG</text>\n          <text x="5" y="188" opacity=".6">FRAME 07 / DECK A</text>\n        </svg>';
const DRONE_SVG =
  '<svg\n          class="technical"\n          viewBox="0 0 180 150"\n          aria-label="Maintenance drone diagnostic schematic"\n        >\n          <g fill="none" stroke="currentColor" stroke-width=".9">\n            <ellipse cx="90" cy="75" rx="42" ry="28" />\n            <ellipse cx="90" cy="75" rx="36" ry="22" stroke-dasharray="2 3" />\n            <path\n              d="M53 63 64 44Q89 29 116 44L127 63M53 65q36 22 74 0M51 80q39 28 78 0M88 34V20m-5 0h10"\n            />\n            <ellipse cx="90" cy="47" rx="9" ry="5" />\n            <path d="M52 62 35 55m17 28-17 9m93-30 17-7m-17 28 17 9" />\n            <ellipse cx="29" cy="53" rx="12" ry="7" />\n            <ellipse cx="29" cy="96" rx="12" ry="7" />\n            <ellipse cx="151" cy="53" rx="12" ry="7" />\n            <ellipse cx="151" cy="96" rx="12" ry="7" />\n            <path d="M29 59v9m0 35v9m122-53v9m0 35v9" stroke="#9acaca" />\n            <path d="M90 108v18h45M105 38l28-16h35" stroke-dasharray="2 3" />\n          </g>\n          <text x="140" y="128">CORE</text>\n          <text x="135" y="18">OPTICS</text>\n          <text x="5" y="142" opacity=".6">SERVICE UNIT / MK.II</text>\n        </svg>';
const ARRAY_SVG =
  '<svg class="technical" viewBox="0 0 180 38" aria-hidden="true">\n            <path d="M0 19h180M0 9h180M0 29h180" stroke="currentColor" opacity=".15" />\n            <polyline\n              class="signal"\n              points="0,21 10,21 14,17 20,22 30,20 36,21 41,5 45,31 49,18 57,20 72,20 79,16 86,21 99,20 107,20 112,12 118,24 127,19 141,20 149,19 159,21 180,20"\n              fill="none"\n              stroke="currentColor"\n              stroke-width="1.1"\n            />\n          </svg>';
const GYRO_SVG =
  '<svg class="technical" viewBox="0 0 180 64" aria-hidden="true">\n            <g fill="none" stroke="currentColor" stroke-width=".7">\n              <circle cx="46" cy="30" r="23" />\n              <ellipse cx="46" cy="30" rx="12" ry="23" />\n              <ellipse cx="46" cy="30" rx="23" ry="9" />\n              <path\n                d="M16 30h60M46 1v58M95 45V17m9 28V25m9 20V12m9 33V20m9 25V16m9 29V27m9 18V22m9 23V11"\n              />\n              <path d="M91 50h72" opacity=".4" />\n            </g>\n          </svg>';

export class TerminalInstruments {
  readonly ship = document.createElement('aside');
  readonly drone = document.createElement('aside');

  constructor() {
    this.ship.className = 'side left holo';
    this.ship.setAttribute('aria-label', 'Ship status');
    this.drone.className = 'side right holo';
    this.drone.setAttribute('aria-label', 'Drone status');
    const row = (label: string, key: string): string =>
      `<div class="instrument-row"><span>${label}</span><b data-reading="${key}">—</b></div>`;
    // Only trusted, authored artwork enters these templates. Live values use textContent below.
    this.ship.innerHTML = `<i class="corner tl"></i><i class="corner br"></i>
      <div class="panel-id"><span>VESSEL / SYS-01</span><span data-reading="link">REFERENCE</span></div>
      <h3>SHIP STATUS</h3>${SHIP_SVG}
      <div class="module-label"><span>CABIN POWER</span><span data-reading="power">—</span></div>
      <div class="meter"><i data-meter="power"></i></div>
      ${row('PHASE', 'phase')}${row('CRYO PODS', 'pods')}${row('TERMINAL', 'room')}
      <section class="module"><div class="module-label">PASSIVE ARRAY / AMBIENT TRACE</div>
      ${ARRAY_SVG}<p class="tiny" data-reading="location">AWAITING SHIP LINK</p></section>`;
    this.drone.innerHTML = `<i class="corner tr"></i><i class="corner bl"></i>
      <div class="panel-id"><span>SERVICE UNIT / DR-01</span><span data-reading="link">REFERENCE</span></div>
      <h3>DRONE LINK</h3>${DRONE_SVG}
      <div class="module-label"><span>TETHER STRAIN</span><span data-reading="tether">—</span></div>
      <div class="meter"><i data-meter="tether"></i></div>
      ${row('ALTITUDE', 'altitude')}${row('SPEED', 'speed')}${row('COMPANIONS', 'companions')}
      <section class="module"><div class="module-label">GYRO / DIAGNOSTIC REFERENCE</div>${GYRO_SVG}
      <p class="tiny" data-reading="coordinates">POSITION / —</p></section>
      <section class="module"><div class="module-label">LEARNING CHANNEL</div>
      <p class="tiny">ONE CHART / YOUR PACE<br>ESC RETURNS TO THE SHIP</p></section>`;
  }

  update(data: TerminalTelemetry): void {
    const set = (key: string, value: string): void => {
      for (const root of [this.ship, this.drone])
        for (const node of root.querySelectorAll(`[data-reading="${key}"]`))
          if (node.textContent !== value) node.textContent = value;
    };
    const percent = (value: number): number => Math.round(Math.min(1, Math.max(0, value)) * 100);
    set('link', 'LIVE');
    set('power', `${percent(data.power)}%`);
    set('tether', `${percent(data.tetherStrain)}%`);
    set('phase', data.phase.toUpperCase());
    set('pods', String(data.crewPods).padStart(2, '0'));
    set('room', data.room.toUpperCase());
    set('location', data.location.toUpperCase());
    set('altitude', `${data.position.y.toFixed(2)} m`);
    set('speed', `${Math.hypot(data.velocity.x, data.velocity.y, data.velocity.z).toFixed(2)} m/s`);
    set('companions', String(data.companions).padStart(2, '0'));
    set('coordinates', `X ${data.position.x.toFixed(1)} / Z ${data.position.z.toFixed(1)}`);
    this.ship.querySelector<HTMLElement>('[data-meter="power"]')!.style.width =
      `${percent(data.power)}%`;
    this.drone.querySelector<HTMLElement>('[data-meter="tether"]')!.style.width =
      `${percent(data.tetherStrain)}%`;
  }
}
