/**
 * AscentLevel - the Hadal climb as a tile grid, parsed from text rows
 * (content/hadalLevel.ts). Pure TypeScript, no Three.js.
 *
 * Legend:
 *   #  rock: solid from every side
 *   =  platform: solid from every side like rock, but drawn apart from it
 *   S  start (one): the robot stands on whatever is beneath it
 *   C  checkpoint: a marker the robot passes through
 *   E  surface exit: reaching any E cell completes the climb
 *   R  enemy robot: patrols open water to either side of this cell
 *   .  open water (any other character is rejected)
 *
 * Coordinates: x right, y up, one unit per tile. Rows are written top
 * first, but row 0 is the bottom of the level. Tile (col, row) covers
 * [col, col + 1] by [row, row + 1]. Outside the grid, the sides and the
 * floor count as rock and above the top is open water, so the robot can
 * never leave through a wall or the sea floor.
 */

export type Tile = 'empty' | 'rock' | 'platform';

/**
 * Does this tile block the robot, the extractor bolt and enemy patrols?
 * Every tile but open water does, from every side: the robot can never
 * pass through a platform, only go around it or stand on it.
 */
export function isSolid(tile: Tile): boolean {
  return tile !== 'empty';
}

export interface TilePoint {
  readonly col: number;
  readonly row: number;
}

export interface Checkpoint extends TilePoint {
  /** 0 for the start, then 1, 2, ... from the bottom up. */
  readonly index: number;
}

export interface AscentLevel {
  readonly width: number;
  readonly height: number;
  readonly start: TilePoint;
  /** The start first, then every C marker from the lowest up. */
  readonly checkpoints: readonly Checkpoint[];
  readonly exits: readonly TilePoint[];
  /** Enemy robots' home cells (R), bottom up. */
  readonly enemies: readonly TilePoint[];
  tileAt(col: number, row: number): Tile;
  isExit(col: number, row: number): boolean;
}

const LEGEND = new Set(['#', '=', 'S', 'C', 'E', 'R', '.']);

/** Turn text rows (top first) into a level. Throws on malformed content. */
export function parseAscentLevel(rows: readonly string[]): AscentLevel {
  const [first] = rows;
  if (first === undefined) throw new Error('AscentLevel: no rows');
  const width = first.length;
  if (width === 0) throw new Error('AscentLevel: empty first row');
  const height = rows.length;

  const tiles: Tile[] = new Array<Tile>(width * height).fill('empty');
  const exitCells = new Set<number>();
  const starts: TilePoint[] = [];
  const markers: TilePoint[] = [];
  const exits: TilePoint[] = [];
  const enemies: TilePoint[] = [];

  rows.forEach((line, lineIndex) => {
    if (line.length !== width) {
      throw new Error(`AscentLevel: row ${lineIndex} is ${line.length} wide, expected ${width}`);
    }
    const row = height - 1 - lineIndex;
    [...line].forEach((ch, col) => {
      if (!LEGEND.has(ch)) {
        throw new Error(`AscentLevel: unknown tile '${ch}' at row ${lineIndex}, column ${col}`);
      }
      const index = row * width + col;
      if (ch === '#') tiles[index] = 'rock';
      else if (ch === '=') tiles[index] = 'platform';
      else if (ch === 'S') starts.push({ col, row });
      else if (ch === 'C') markers.push({ col, row });
      else if (ch === 'R') enemies.push({ col, row });
      else if (ch === 'E') {
        exits.push({ col, row });
        exitCells.add(index);
      }
    });
  });

  const [start] = starts;
  if (!start || starts.length !== 1) {
    throw new Error(`AscentLevel: needs exactly one start, found ${starts.length}`);
  }
  if (exits.length === 0) throw new Error('AscentLevel: needs at least one exit');

  const checkpoints: Checkpoint[] = [
    { ...start, index: 0 },
    ...markers
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .map((point, i) => ({ ...point, index: i + 1 })),
  ];

  const tileAt = (col: number, row: number): Tile => {
    if (row >= height) return 'empty';
    if (col < 0 || col >= width || row < 0) return 'rock';
    return tiles[row * width + col] ?? 'empty';
  };

  const isExit = (col: number, row: number): boolean =>
    col >= 0 && col < width && row >= 0 && row < height && exitCells.has(row * width + col);

  enemies.sort((a, b) => a.row - b.row || a.col - b.col);
  return { width, height, start, checkpoints, exits, enemies, tileAt, isExit };
}

/**
 * Where a robot stands at a marker: centred in the marker's cell, feet on
 * the tile beneath (returned as the feet position). Throws when that tile
 * is open water, which would spawn the robot mid-fall.
 */
export function standingSpot(level: AscentLevel, point: TilePoint): { x: number; y: number } {
  if (!isSolid(level.tileAt(point.col, point.row - 1))) {
    throw new Error(
      `AscentLevel: marker at column ${point.col}, row ${point.row} has nothing to stand on`,
    );
  }
  return { x: point.col + 0.5, y: point.row };
}
