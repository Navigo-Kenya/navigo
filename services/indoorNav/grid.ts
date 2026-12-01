// services/indoorNav/grid.ts
//
// One floor as a walkability grid: the floor's outline (its corridors and
// halls) is walkable, every shop, kitchen, staff room and void cut out of
// it, doors carved back through walls, and parking added (people walk
// through car parks to get in). Cells are about a metre: a mall's narrowest
// corridor is three.
//
// Filled with a scanline per polygon, so building a 300 m floor takes a few
// milliseconds, and stored in typed arrays (about 100k cells, a few hundred
// KB) so the router can walk it without allocating.
import { insideRings, type XY } from "./geo";

/** Space categories people can walk through. Anything else is a place you go *to*. */
export const WALKABLE_UNITS = new Set([
  "walkway", "corridor", "lobby", "parking", "concourse", "platform", "waitingroom", "ramp", "plaza", "atrium", "openspace",
]);

export interface GridInput {
  /** The floor's outline: the corridor everything else sits on. */
  outline: XY[][];
  /** The spaces drawn on the floor, with their rings and whether people walk through them. */
  units: { rings: XY[][]; walkable: boolean }[];
  /** Doors, as polylines. */
  doors: XY[][];
  /** Components people walk around (a kiosk, a planter, a bench): their footprints' rings. */
  obstacles?: XY[][][];
  /** Target cell size in metres (it grows on very large floors to stay under maxCells). */
  cell?: number;
  maxCells?: number;
}

export interface Grid {
  x0: number;
  y0: number;
  cell: number;
  w: number;
  h: number;
  /** 1 where people can walk. */
  walk: Uint8Array;
  /** The index (in GridInput.units) of the space covering each cell, else -1. */
  unit: Int32Array;
  /** Each space's cell box: x0, y0, x1, y1 (x0 > x1 when it has no cells). */
  unitBox: Int32Array;
}

export const cellIndex = (g: Grid, cx: number, cy: number): number => cy * g.w + cx;
export const cellOf = (g: Grid, p: XY): [number, number] => [Math.floor((p[0] - g.x0) / g.cell), Math.floor((p[1] - g.y0) / g.cell)];
export const centreOf = (g: Grid, i: number): XY => [g.x0 + ((i % g.w) + 0.5) * g.cell, g.y0 + (Math.floor(i / g.w) + 0.5) * g.cell];
export const inGrid = (g: Grid, cx: number, cy: number): boolean => cx >= 0 && cy >= 0 && cx < g.w && cy < g.h;

/** Calls fill(row, fromCol, toCol) for every run of cells whose centre is inside the rings (even-odd). */
function scanline(g: Pick<Grid, "x0" | "y0" | "cell" | "w" | "h">, rings: XY[][], fill: (cy: number, a: number, b: number) => void): void {
  let ymin = Infinity, ymax = -Infinity;
  for (const r of rings) for (const p of r) { if (p[1] < ymin) ymin = p[1]; if (p[1] > ymax) ymax = p[1]; }
  if (!Number.isFinite(ymin)) return;
  const cy0 = Math.max(0, Math.floor((ymin - g.y0) / g.cell));
  const cy1 = Math.min(g.h - 1, Math.ceil((ymax - g.y0) / g.cell));
  const xs: number[] = [];
  for (let cy = cy0; cy <= cy1; cy++) {
    const y = g.y0 + (cy + 0.5) * g.cell;
    xs.length = 0;
    for (const r of rings) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i];
        const [xj, yj] = r[j];
        if (yi > y !== yj > y) xs.push(xi + ((y - yi) * (xj - xi)) / (yj - yi));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      // Cells whose centre lies in [xs[k], xs[k+1]).
      const a = Math.max(0, Math.ceil((xs[k] - g.x0) / g.cell - 0.5));
      const b = Math.min(g.w - 1, Math.ceil((xs[k + 1] - g.x0) / g.cell - 0.5) - 1);
      if (b >= a) fill(cy, a, b);
    }
  }
}

/** Marks every cell within radius metres of a polyline. */
function stroke(g: Grid, line: XY[], radius: number, mark: (i: number) => void): void {
  const r = Math.max(1, Math.ceil(radius / g.cell));
  for (let s = 0; s + 1 < line.length || (line.length === 1 && s === 0); s++) {
    const a = line[s];
    const b = line[s + 1] ?? a;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / (g.cell / 2)));
    for (let k = 0; k <= n; k++) {
      const p: XY = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      const [cx, cy] = cellOf(g, p);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r * r || !inGrid(g, cx + dx, cy + dy)) continue;
          mark(cellIndex(g, cx + dx, cy + dy));
        }
      }
    }
  }
}

export function buildGrid(input: GridInput): Grid {
  const pts: XY[] = [];
  for (const r of input.outline) pts.push(...r);
  for (const u of input.units) for (const r of u.rings) pts.push(...r);
  for (const d of input.doors) pts.push(...d);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  if (!Number.isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 1; }

  const maxCells = input.maxCells ?? 160_000;
  const pad = 3;
  let cell = input.cell ?? 1;
  while (((x1 - x0) / cell + 2 * pad) * ((y1 - y0) / cell + 2 * pad) > maxCells) cell *= 1.25;
  const w = Math.ceil((x1 - x0) / cell) + 2 * pad;
  const h = Math.ceil((y1 - y0) / cell) + 2 * pad;
  const g: Grid = { x0: x0 - pad * cell, y0: y0 - pad * cell, cell, w, h, walk: new Uint8Array(w * h), unit: new Int32Array(w * h).fill(-1), unitBox: new Int32Array(input.units.length * 4) };
  for (let k = 0; k < input.units.length; k++) g.unitBox.set([w, h, -1, -1], k * 4);

  // The floor.
  scanline(g, input.outline, (cy, a, b) => g.walk.fill(1, cy * w + a, cy * w + b + 1));
  // Spaces: walkable ones join the floor (a car park beyond the building's outline too),
  // the rest are cut out of it and remember which space they are.
  input.units.forEach((u, idx) => {
    scanline(g, u.rings, (cy, a, b) => {
      const row = cy * w;
      const bx = idx * 4;
      if (a < g.unitBox[bx]) g.unitBox[bx] = a;
      if (cy < g.unitBox[bx + 1]) g.unitBox[bx + 1] = cy;
      if (b > g.unitBox[bx + 2]) g.unitBox[bx + 2] = b;
      if (cy > g.unitBox[bx + 3]) g.unitBox[bx + 3] = cy;
      g.unit.fill(idx, row + a, row + b + 1);
      g.walk.fill(u.walkable ? 1 : 0, row + a, row + b + 1);
    });
  });
  // Components that block: cut out of the floor, without becoming a place to go to.
  for (const rings of input.obstacles ?? []) {
    scanline(g, rings, (cy, a, b) => g.walk.fill(0, cy * w + a, cy * w + b + 1));
  }
  // Doors open a way through whatever wall they're drawn on.
  for (const d of input.doors) stroke(g, d, 0.9, (i) => { g.walk[i] = 1; });
  return g;
}

/** The walkable cell nearest to a point (within maxMeters), searching outwards ring by ring. */
export function nearestWalkable(g: Grid, p: XY, maxMeters = 25): number {
  const [cx, cy] = cellOf(g, p);
  const R = Math.ceil(maxMeters / g.cell);
  let best = -1;
  let bestD = Infinity;
  for (let r = 0; r <= R; r++) {
    // Once a ring is further than the best found, nothing further out can be nearer.
    if (best >= 0 && (r - 1) * g.cell > bestD) break;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx, y = cy + dy;
        if (!inGrid(g, x, y)) continue;
        const i = cellIndex(g, x, y);
        if (!g.walk[i]) continue;
        const c = centreOf(g, i);
        const d = Math.hypot(c[0] - p[0], c[1] - p[1]);
        if (d < bestD) { bestD = d; best = i; }
      }
    }
  }
  return best;
}

/** The walkable cells touching a space: where you are when you've reached its shop front. */
export function frontOf(g: Grid, unitIdx: number): number[] {
  const out: number[] = [];
  const bx = unitIdx * 4;
  for (let y = g.unitBox[bx + 1]; y <= g.unitBox[bx + 3]; y++) for (let x = g.unitBox[bx]; x <= g.unitBox[bx + 2]; x++) {
    const i = cellIndex(g, x, y);
    if (g.unit[i] !== unitIdx) continue;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && inGrid(g, x + dx, y + dy)) {
          const j = cellIndex(g, x + dx, y + dy);
          if (g.walk[j] && g.unit[j] !== unitIdx) out.push(j);
        }
      }
    }
  }
  return [...new Set(out)];
}

/** True when the straight line a→b crosses only walkable cells (for smoothing a path). */
export function lineOfSight(g: Grid, a: XY, b: XY): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(len / (g.cell * 0.35)));
  for (let k = 0; k <= n; k++) {
    const p: XY = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
    const [cx, cy] = cellOf(g, p);
    if (!inGrid(g, cx, cy) || !g.walk[cellIndex(g, cx, cy)]) return false;
  }
  return true;
}

export { insideRings };
