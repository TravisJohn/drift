/**
 * Tile physics for the Hadal ascent: an axis-aligned box moving through
 * the level's tile grid. Pure TypeScript.
 *
 * The move is split by axis, x first then y, so the box slides along
 * whatever it touches. Each call must move less than one tile on each
 * axis (the controller's speed caps and the fixed 60 Hz step keep it
 * under a quarter tile), which lets each axis test only the row or column
 * its leading edge has just entered.
 *
 * Rock blocks every side. A ledge blocks only a box coming down onto it
 * from above, so the robot can jump up through it and land on top.
 */
import type { AscentLevel } from './ascentLevel';

export interface Body {
  /** Centre of the box. */
  x: number;
  y: number;
  readonly halfWidth: number;
  readonly halfHeight: number;
}

export interface MoveResult {
  readonly hitWall: boolean;
  readonly landed: boolean;
  readonly hitCeiling: boolean;
}

/** Edges this close to a tile boundary count as touching, not overlapping. */
const SKIN = 1e-6;

export function moveBody(level: AscentLevel, body: Body, dx: number, dy: number): MoveResult {
  if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
    throw new Error(`tilePhysics: a move must stay under one tile (got ${dx}, ${dy})`);
  }
  const hitWall = dx !== 0 && moveX(level, body, dx);
  let landed = false;
  let hitCeiling = false;
  if (dy < 0) landed = moveDown(level, body, dy);
  else if (dy > 0) hitCeiling = moveUp(level, body, dy);
  return { hitWall, landed, hitCeiling };
}

/** Every tile cell the box overlaps (at most four for a box under a tile in size). */
export function coveredCells(body: Body): { col: number; row: number }[] {
  const [bottom, top] = rowSpan(body);
  const [left, right] = colSpan(body);
  const cells: { col: number; row: number }[] = [];
  for (let row = bottom; row <= top; row += 1) {
    for (let col = left; col <= right; col += 1) cells.push({ col, row });
  }
  return cells;
}

/** Rows the box covers, as an inclusive range. */
function rowSpan(body: Body): [number, number] {
  return [Math.floor(body.y - body.halfHeight + SKIN), Math.floor(body.y + body.halfHeight - SKIN)];
}

/** Columns the box covers, as an inclusive range. */
function colSpan(body: Body): [number, number] {
  return [Math.floor(body.x - body.halfWidth + SKIN), Math.floor(body.x + body.halfWidth - SKIN)];
}

function moveX(level: AscentLevel, body: Body, dx: number): boolean {
  body.x += dx;
  const [bottom, top] = rowSpan(body);
  const col =
    dx > 0
      ? Math.floor(body.x + body.halfWidth - SKIN)
      : Math.floor(body.x - body.halfWidth + SKIN);
  for (let row = bottom; row <= top; row += 1) {
    if (level.tileAt(col, row) === 'rock') {
      body.x = dx > 0 ? col - body.halfWidth : col + 1 + body.halfWidth;
      return true;
    }
  }
  return false;
}

function moveDown(level: AscentLevel, body: Body, dy: number): boolean {
  const previousBottom = body.y - body.halfHeight;
  body.y += dy;
  const row = Math.floor(body.y - body.halfHeight);
  const surface = row + 1;
  // A ledge holds only a box that was at or above its top before this step.
  const wasAbove = previousBottom >= surface - SKIN;
  const [left, right] = colSpan(body);
  for (let col = left; col <= right; col += 1) {
    const tile = level.tileAt(col, row);
    if (tile === 'rock' || (tile === 'ledge' && wasAbove)) {
      body.y = surface + body.halfHeight;
      return true;
    }
  }
  return false;
}

function moveUp(level: AscentLevel, body: Body, dy: number): boolean {
  body.y += dy;
  const row = Math.floor(body.y + body.halfHeight - SKIN);
  const [left, right] = colSpan(body);
  for (let col = left; col <= right; col += 1) {
    if (level.tileAt(col, row) === 'rock') {
      body.y = row - body.halfHeight;
      return true;
    }
  }
  return false;
}
