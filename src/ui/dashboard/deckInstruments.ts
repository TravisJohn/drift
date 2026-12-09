import { el } from './panel';

const PROGRAMS = [
  {
    name: 'ROUTE_SOLVER.PY',
    channel: 'PROC 01 / NAV',
    pace: 1,
    lines: [
      'from navigation import star_map',
      '',
      'def solve_route(origin, target):',
      '    graph = star_map.local_sector()',
      '    route = graph.trace(origin, target)',
      '    for waypoint in route:',
      '        navigator.align(waypoint)',
      '        yield waypoint.signal',
      '',
      'while ship.on_watch:',
      '    solve_route(origin, target)',
      '    archive.flush()',
    ],
  },
  {
    name: 'WATCHKEEPER.PY',
    channel: 'PROC 02 / ARCHIVE',
    pace: 2,
    lines: [
      'from vessel import telemetry',
      '',
      'def keep_watch():',
      '    for packet in telemetry.listen():',
      '        position = packet.coordinates',
      '        archive.append(position)',
      '        yield packet.signal',
      '',
      'for signal in keep_watch():',
      '    beacon.pulse(signal)',
      '    await_next_transmission()',
    ],
  },
  {
    name: 'SENSOR_BUS.PY',
    channel: 'PROC 03 / RELAY',
    pace: 3,
    lines: [
      'from instruments import receiver',
      '',
      'def read_frame(channel):',
      '    packet = receiver.sample(channel)',
      '    data = parse_frame(packet)',
      '    calibration.apply(data)',
      '    return data',
      '',
      'for channel in receiver.channels:',
      '    buffer.write(read_frame(channel))',
      '    relay.transmit(buffer.checksum)',
      '    receiver.await_frame()',
    ],
  },
] as const;

interface Stream {
  readonly rows: readonly { number: HTMLElement; text: HTMLElement }[];
  readonly program: (typeof PROGRAMS)[number];
  line: number;
  character: number;
  hold: number;
}

/** Silent authored playback. No code is evaluated and no network is used. */
export class DeckInstruments {
  readonly element = el('div', 'deck-instruments');
  private readonly motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  private readonly streams: Stream[] = [];
  private readonly eventRows: HTMLElement[] = [];
  private timer: number | null = null;
  private active = false;
  private tickCount = 0;

  constructor(vessel: string) {
    this.element.setAttribute('aria-hidden', 'true');
    const processes = el('aside', 'deck-processes');
    const mast = el('div', 'deck-process-mast');
    mast.append(el('strong', '', 'PYTHON / OPERATIONS'), el('span', '', 'PLAYBACK'));
    processes.append(mast);
    for (const [index, program] of PROGRAMS.entries()) {
      const root = el('section', 'deck-code');
      const title = el('div', 'deck-code-mast');
      title.append(el('strong', '', program.name), el('span', '', 'RUN'));
      const code = el('div', 'deck-code-lines');
      const rows = Array.from({ length: 6 }, (_, i) => {
        const row = el('div', i === 5 ? 'typing' : '');
        const number = el('span', 'deck-code-number');
        const text = el('span');
        row.append(number, text);
        code.append(row);
        return { number, text };
      });
      const meta = el('div', 'deck-code-meta');
      meta.append(el('span', '', program.channel), el('span', '', `PID ${4187 + index * 29}`));
      root.append(title, code, meta, signal(24, index));
      processes.append(root);
      this.streams.push({ rows, program, line: 5 + index, character: 8, hold: 0 });
    }
    const queue = el('div', 'deck-process-queue');
    queue.append(el('strong', '', 'PROCESS QUEUE / 04'));
    for (const [i, file] of [
      'attitude_filter.py',
      'thermal_model.py',
      'cargo_index.py',
      'life_support.py',
    ].entries()) {
      const row = el('div');
      const meter = el('i');
      meter.style.setProperty('--load', String(0.42 + i * 0.13));
      meter.style.setProperty('--delay', `${i * -1.7}s`);
      row.append(el('span', '', file), meter);
      queue.append(row);
    }
    processes.append(
      queue,
      el('small', 'deck-process-tail', '[> /srv/drift/ops/ · ROUTINE SIMULATION'),
    );
    const rail = el('div', 'deck-processing-rail');
    for (const [label, value] of [
      ['SHIP PROC', '03 RUN / 04 QUEUED'],
      ['ARCHIVE BUS', 'SYNC / 0x7A31'],
      ['RELAY', 'RX ─ TX ─ ACK'],
    ]) {
      const item = el('div');
      item.append(
        el('span', '', label),
        el('strong', '', value),
        signal(14, rail.childElementCount),
      );
      rail.append(item);
    }
    const projection = el('div', 'deck-projection-label');
    projection.append(
      el('span', '', 'VESSEL RECONSTRUCTION / 01'),
      el('strong', '', vessel),
      el('small', '', 'EXTERIOR GEOMETRY · ROTATIONAL SURVEY'),
    );
    const reticle = el('div', 'deck-projection-reticle');
    reticle.append(el('i'), el('i'), el('span', '', 'HOLO / MODEL LINK'));
    const footer = el('div', 'deck-instrument-rail');
    const events = pane('EVENT STREAM / SIM');
    for (const line of [
      'SYS  sensor_bus: frame received',
      'NAV  route_solver: sector indexed',
      'OPS  watchkeeper: archive flushed',
      'COM  receiver: checksum passed',
    ]) {
      const row = el('div', 'deck-event', line);
      this.eventRows.push(row);
      events.append(row);
    }
    const spectrum = pane('SPECTRUM / RELAY');
    spectrum.append(signal(38, 5), el('small', '', '410 ─ 720 nm / INSTRUMENT LOOP'));
    const memory = pane('BUFFER MAP / SIM');
    const blocks = el('div', 'deck-memory');
    for (let i = 0; i < 48; i++) {
      const block = el('i', i % 7 < 2 ? 'dim' : '');
      block.style.setProperty('--delay', `${i * -0.37}s`);
      blocks.append(block);
    }
    memory.append(blocks, el('small', '', 'CODE / DATA / STACK / FREE'));
    footer.append(events, spectrum, memory);
    const edge = el(
      'div',
      'deck-edge-banner',
      'BUS A ─ 0x7A31 ─ FRAME SYNC ─ ARCHIVE ─ RX / TX ─ BUS B ─ 0x7A32',
    );
    this.element.append(processes, rail, projection, reticle, footer, edge);
    this.motion?.addEventListener('change', this.onMotionChange);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.render();
  }

  setActive(active: boolean): void {
    this.active = active;
    this.sync();
  }

  dispose(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.motion?.removeEventListener('change', this.onMotionChange);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private readonly onMotionChange = (): void => {
    this.render();
    this.sync();
  };
  private readonly onVisibilityChange = (): void => this.sync();

  private sync(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const running = this.active && !document.hidden && !this.motion?.matches;
    this.element.classList.toggle('deck-running', running);
    if (running) this.timer = window.setInterval(() => this.tick(), 90);
  }

  private tick(): void {
    this.tickCount++;
    for (const stream of this.streams) {
      if (this.tickCount % stream.program.pace !== 0) continue;
      if (stream.hold > 0) {
        stream.hold--;
        continue;
      }
      stream.character += 2;
      if (stream.character > stream.program.lines[stream.line]!.length) {
        stream.character = 0;
        stream.line = (stream.line + 1) % stream.program.lines.length;
        stream.hold = stream.line === 0 ? 14 : 2;
      }
      this.renderStream(stream);
    }
    if (this.tickCount % 14 === 0)
      for (const [i, row] of this.eventRows.entries())
        row.classList.toggle(
          'active',
          i === Math.floor(this.tickCount / 14) % this.eventRows.length,
        );
  }

  private render(): void {
    for (const stream of this.streams) this.renderStream(stream);
  }

  private renderStream(stream: Stream): void {
    const end = this.motion?.matches ? 7 : stream.line;
    for (const [i, row] of stream.rows.entries()) {
      const index = (end - 5 + i + stream.program.lines.length) % stream.program.lines.length;
      const line = stream.program.lines[index]!;
      const text = i === 5 && !this.motion?.matches ? line.slice(0, stream.character) : line || ' ';
      if (row.text.textContent !== text) row.text.textContent = text;
      row.number.textContent = String(index + 1).padStart(3, '0');
    }
  }
}

function signal(count: number, seed: number): HTMLDivElement {
  const node = el('div', 'deck-signal');
  for (let i = 0; i < count; i++) {
    const bar = el('i');
    bar.style.setProperty('--bar', String(18 + ((i * 17 + seed * 13 + 9) % 70)));
    bar.style.setProperty('--delay', `${i * -0.13 - seed}s`);
    node.append(bar);
  }
  return node;
}

function pane(title: string): HTMLDivElement {
  const node = el('div', 'deck-instrument-pane');
  node.append(el('strong', '', title));
  return node;
}
