// services/indoorNav/router.ts
//
// Navigo's indoor router: the way through a venue, across its floors, on
// the phone, from the published snapshot alone (so it works in a basement
// with no signal).
//
// Every floor is a walkability grid (grid.ts). Floors are joined where the
// venue's floor connectors are: an escalator, a lift, stairs or a ramp has
// a stop on each floor it serves, and stepping onto one moves you to any
// other stop of the same connector, at a cost in seconds that depends on
// what it is and how many floors it climbs. One A* search runs over all of
// it at once, in seconds (walking at a rider's pace), with the straight-line
// time to the destination as its heuristic, so it never explores floors it
// doesn't need. Grids are built lazily, the first time the search reaches
// a floor, and kept for the life of the snapshot.
//
// The path is smoothed per floor (string pulling over the grid), so it
// draws as the few straight lines a person would walk, not a staircase of
// cells.
import type { IndoorFeature, IndoorVenue } from "@/services/venues";
import { centroid, dist, frameAt, positionsOf, ringsOf, toLngLat, toXY, type Frame, type LngLat, type XY } from "./geo";
import { buildGrid, cellIndex, cellOf, centreOf, frontOf, inGrid, lineOfSight, nearestWalkable, WALKABLE_UNITS, type Grid } from "./grid";

/** How a rider moves: any way, without stairs, or step-free (lifts and ramps only). */
export type IndoorProfile = "default" | "noStairs" | "stepFree";

/** Where a route starts or ends: a space, door or point of the venue, or a spot on a floor. */
export type IndoorPlace = { featureId: string } | { levelId: string; at: LngLat; name?: string };

export interface RouteLeg {
  levelId: string;
  ordinal: number;
  /** The walk on this floor, smoothed: [lng, lat]. */
  coords: LngLat[];
  meters: number;
}

export interface RouteTransition {
  connectorId: string;
  kind: string;
  name: string | null;
  fromLevelId: string;
  toLevelId: string;
  fromOrdinal: number;
  toOrdinal: number;
  /** Where you step on, and where you step off. */
  at: LngLat;
  to: LngLat;
  seconds: number;
}

export interface IndoorRoute {
  legs: RouteLeg[];
  transitions: RouteTransition[];
  meters: number;
  seconds: number;
  /** The floors in the order the route visits them. */
  levels: string[];
  from: { levelId: string; at: LngLat; featureId?: string };
  to: { levelId: string; at: LngLat; featureId?: string };
  /** The map shows no way into the destination itself: this ends as close to it as the map allows. */
  partial?: boolean;
}

/** How far from a destination a route may stop when the map shows no way into it. */
const CLOSE_ENOUGH_M = 40;

export type RouteFailure = "unknown-place" | "no-floor" | "no-path";

/** Walking pace in metres per second; step-free is slower (a wheelchair, a pram, a cane). */
const PACE: Record<IndoorProfile, number> = { default: 1.25, noStairs: 1.2, stepFree: 1.0 };

/** What a connector costs in seconds: a fixed part (waiting for a lift) plus a part per floor. */
const CONNECTOR_COST: Record<string, { fixed: number; up: number; down: number }> = {
  elevator: { fixed: 30, up: 6, down: 6 },
  escalator: { fixed: 4, up: 18, down: 18 },
  stairs: { fixed: 2, up: 22, down: 15 },
  ramp: { fixed: 2, up: 26, down: 22 },
};
const OTHER_COST = { fixed: 5, up: 22, down: 18 };

/** Node ids: floor index × STRIDE + cell. Grids are capped well under it. */
const STRIDE = 1 << 18;

interface Stop {
  li: number;
  xy: XY;
  featureId: string;
}

interface Connector {
  id: string;
  kind: string;
  name: string | null;
  direction: string;
  accessible: boolean;
  stops: Stop[];
}

interface Floor {
  id: string;
  ordinal: number;
  units: IndoorFeature[];
  grid?: Grid;
  /** Cell → the connector stops snapped to it. */
  portals?: Map<number, { c: number; s: number }[]>;
}

/** A floor's search state: cost so far, where each cell was reached from, and generation stamps. */
interface Scratch {
  g: Float64Array;
  parent: Int32Array;
  stamp: Int32Array;
  closed: Int32Array;
}

/** A small binary min-heap of (key, node), with typed arrays so long searches don't churn the GC. */
class Heap {
  private keys = new Float64Array(1024);
  private vals = new Int32Array(1024);
  size = 0;
  push(key: number, val: number): void {
    if (this.size === this.keys.length) {
      const k = new Float64Array(this.size * 2); k.set(this.keys); this.keys = k;
      const v = new Int32Array(this.size * 2); v.set(this.vals); this.vals = v;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= key) break;
      this.keys[i] = this.keys[p]; this.vals[i] = this.vals[p]; i = p;
    }
    this.keys[i] = key; this.vals[i] = val;
  }
  pop(): number {
    const top = this.vals[0];
    const key = this.keys[--this.size];
    const val = this.vals[this.size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.keys[c + 1] < this.keys[c]) c++;
      if (this.keys[c] >= key) break;
      this.keys[i] = this.keys[c]; this.vals[i] = this.vals[c]; i = c;
    }
    this.keys[i] = key; this.vals[i] = val;
    return top;
  }
}

const NEIGHBOURS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

export class IndoorRouter {
  readonly frame: Frame;
  private floors: Floor[];
  private floorIdx = new Map<string, number>();
  private features = new Map<string, IndoorFeature>();
  private connectors: Connector[] = [];
  /** Per floor: the connectors with a stop on it. */
  private stopsOn: number[][] = [];
  /** Per floor: the search buffers, reused across routes. */
  private scratch: (Scratch | undefined)[] = [];
  private generation = 0;
  /** A connector stop's snapped cell, keyed connector × 64 + stop. */
  private stopCell = new Map<number, number>();

  constructor(readonly venue: IndoorVenue) {
    const pt = venue.venue.display_point?.coordinates ?? positionsOf(venue.venue.outline)[0] ?? [0, 0];
    this.frame = frameAt(pt[0], pt[1]);
    this.floors = [...venue.levels]
      .sort((a, b) => a.ordinal - b.ordinal)
      .map((l) => ({ id: l.id, ordinal: l.ordinal, units: [] }));
    this.floors.forEach((f, i) => this.floorIdx.set(f.id, i));
    this.stopsOn = this.floors.map(() => []);
    for (const f of venue.features.features) {
      this.features.set(f.properties.id, f);
      if (f.properties.kind === "unit") {
        const li = this.floorIdx.get(f.properties.level);
        if (li !== undefined) this.floors[li].units.push(f);
      }
    }
    for (const c of venue.connectors ?? []) {
      const stops: Stop[] = [];
      for (const s of c.stops.slice(0, 64)) {
        const li = this.floorIdx.get(s.level);
        const f = this.features.get(s.feature);
        if (li === undefined || !f) continue;
        stops.push({ li, xy: this.anchorOf(f), featureId: f.properties.id });
      }
      if (stops.length < 2) continue;
      const k = this.connectors.length;
      this.connectors.push({ id: c.id, kind: c.kind, name: c.name ?? null, direction: c.direction ?? "both", accessible: !!c.accessible, stops });
      for (const s of new Set(stops.map((x) => x.li))) this.stopsOn[s].push(k);
    }
  }

  /** A feature's own point: a point's position, a door's middle, a space's centre. */
  anchorOf(f: IndoorFeature): XY {
    const g = f.geometry;
    if (g.type === "Point") return toXY(this.frame, g.coordinates);
    if (g.type === "LineString" && g.coordinates.length) {
      const pts = g.coordinates.map((p) => toXY(this.frame, p));
      const m = pts.length >> 1;
      return pts.length % 2 ? pts[m] : [(pts[m - 1][0] + pts[m][0]) / 2, (pts[m - 1][1] + pts[m][1]) / 2];
    }
    const rings = ringsOf(this.frame, g);
    return rings.length ? centroid(rings[0]) : [0, 0];
  }

  private scratchOf(li: number): Scratch {
    let sc = this.scratch[li];
    if (!sc) {
      const n = this.gridOf(li).walk.length;
      sc = { g: new Float64Array(n), parent: new Int32Array(n), stamp: new Int32Array(n), closed: new Int32Array(n) };
      this.scratch[li] = sc;
    }
    return sc;
  }

  private nextGeneration(): number {
    if (this.generation >= 0x7ffffff0) {
      // Once in two billion routes: start the stamps again.
      this.generation = 0;
      for (const sc of this.scratch) if (sc) { sc.stamp.fill(0); sc.closed.fill(0); }
    }
    return ++this.generation;
  }

  /** The floor's grid, built the first time it's needed. */
  private gridOf(li: number): Grid {
    const fl = this.floors[li];
    if (fl.grid) return fl.grid;
    const level = this.venue.levels.find((l) => l.id === fl.id);
    const doors = this.venue.features.features
      .filter((f) => f.properties.level === fl.id && f.properties.kind === "opening" && f.geometry.type === "LineString")
      .map((f) => (f.geometry as GeoJSON.LineString).coordinates.map((p) => toXY(this.frame, p)));
    const grid = buildGrid({
      outline: ringsOf(this.frame, level?.outline ?? this.venue.venue.outline),
      units: fl.units.map((u) => ({ rings: ringsOf(this.frame, u.geometry), walkable: WALKABLE_UNITS.has(u.properties.category) })),
      doors,
      // Components people walk around (published with blocks set; a hanging sign or a bay marker doesn't).
      obstacles: this.venue.features.features
        .filter((f) => f.properties.level === fl.id && f.properties.kind === "fixture" && f.properties.blocks !== false)
        .map((f) => ringsOf(this.frame, f.geometry)),
    });
    fl.grid = grid;
    // Snap this floor's connector stops (a lift drawn inside its shaft, stairs inside a staff room).
    const portals = new Map<number, { c: number; s: number }[]>();
    for (const c of this.stopsOn[li]) {
      this.connectors[c].stops.forEach((s, si) => {
        if (s.li !== li) return;
        const cell = nearestWalkable(grid, s.xy, 20);
        if (cell < 0) return;
        const list = portals.get(cell) ?? [];
        list.push({ c, s: si });
        portals.set(cell, list);
        this.stopCell.set(c * 64 + si, cell);
      });
    }
    fl.portals = portals;
    return grid;
  }

  private allowed(c: Connector, profile: IndoorProfile, from: number, to: number): boolean {
    if (profile === "stepFree" && !(c.kind === "elevator" || c.kind === "ramp" || c.accessible)) return false;
    if (profile === "noStairs" && c.kind === "stairs") return false;
    const up = this.floors[to].ordinal > this.floors[from].ordinal;
    if (c.direction === "up" && !up) return false;
    if (c.direction === "down" && up) return false;
    return true;
  }

  /** Whether the connectors this profile may use join two floors (a breadth-first walk over floors). */
  private floorsJoined(from: number, to: number, profile: IndoorProfile): boolean {
    if (from === to) return true;
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length) {
      const li = queue.shift()!;
      for (const c of this.stopsOn[li]) {
        const con = this.connectors[c];
        for (const st of con.stops) {
          if (seen.has(st.li) || !this.allowed(con, profile, li, st.li)) continue;
          if (st.li === to) return true;
          seen.add(st.li);
          queue.push(st.li);
        }
      }
    }
    return false;
  }

  private connectorSeconds(c: Connector, a: Stop, b: Stop, pace: number): number {
    const cost = CONNECTOR_COST[c.kind] ?? OTHER_COST;
    const floors = Math.abs(this.floors[b.li].ordinal - this.floors[a.li].ordinal) || 1;
    const per = this.floors[b.li].ordinal > this.floors[a.li].ordinal ? cost.up : cost.down;
    // Never cheaper than walking the gap in a straight line: keeps the heuristic admissible.
    return Math.max(cost.fixed + per * floors, dist(a.xy, b.xy) / pace);
  }

  /** Where a place is: its floor, the cells that count as being there, and its own point. */
  private resolve(place: IndoorPlace): { li: number; cells: number[]; xy: XY; featureId?: string } | null {
    if ("featureId" in place) {
      const f = this.features.get(place.featureId);
      if (!f) return null;
      const li = this.floorIdx.get(f.properties.level);
      if (li === undefined) return null;
      const grid = this.gridOf(li);
      const xy = this.anchorOf(f);
      if (f.properties.kind === "unit" && !WALKABLE_UNITS.has(f.properties.category)) {
        const idx = this.floors[li].units.indexOf(f);
        const front = idx >= 0 ? frontOf(grid, idx) : [];
        if (front.length) return { li, cells: front, xy, featureId: f.properties.id };
      }
      const cell = nearestWalkable(grid, xy, 30);
      return cell < 0 ? null : { li, cells: [cell], xy, featureId: f.properties.id };
    }
    const li = this.floorIdx.get(place.levelId);
    if (li === undefined) return null;
    const xy = toXY(this.frame, place.at);
    const cell = nearestWalkable(this.gridOf(li), xy, 40);
    return cell < 0 ? null : { li, cells: [cell], xy };
  }

  route(from: IndoorPlace, to: IndoorPlace, profile: IndoorProfile = "default"): IndoorRoute | RouteFailure {
    const a = this.resolve(from);
    const b = this.resolve(to);
    if (!a || !b) return "unknown-place";
    // Floors first: when no allowed connector chain joins the two floors, there's nothing to search.
    if (!this.floorsJoined(a.li, b.li, profile)) return "no-path";
    const pace = PACE[profile];

    // The goal: any cell in front of the destination. The heuristic: straight-line time to its box.
    const goal = new Set(b.cells.map((c) => b.li * STRIDE + c));
    const gb = this.gridOf(b.li);
    let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
    for (const c of b.cells) {
      const [x, y] = centreOf(gb, c);
      if (x < gx0) gx0 = x; if (y < gy0) gy0 = y; if (x > gx1) gx1 = x; if (y > gy1) gy1 = y;
    }
    // Straight-line time to the goal's box: never more than the real time, so A* stays exact.
    const h = (x: number, y: number) => Math.hypot(Math.max(gx0 - x, 0, x - gx1), Math.max(gy0 - y, 0, y - gy1)) / pace;

    // Search state lives in per-floor buffers kept across routes; a generation stamp marks what this
    // search wrote, so nothing is allocated or cleared per route (a 300 m floor is ~100k cells).
    const gen = this.nextGeneration();
    const S = (li: number) => this.scratchOf(li);
    const gOf = (sc: Scratch, n: number) => (sc.stamp[n] === gen ? sc.g[n] : Infinity);

    const heap = new Heap();
    {
      const sa = S(a.li);
      const ga = this.gridOf(a.li);
      for (const c of a.cells) {
        sa.stamp[c] = gen; sa.g[c] = 0; sa.parent[c] = -1;
        heap.push(h(ga.x0 + ((c % ga.w) + 0.5) * ga.cell, ga.y0 + (((c / ga.w) | 0) + 0.5) * ga.cell), a.li * STRIDE + c);
      }
    }

    let reached = -1;
    // The closest the search got to the destination, on its floor: the fallback when there's no way in.
    let closest = -1;
    let closestH = Infinity;
    while (heap.size) {
      const node = heap.pop();
      const li = Math.floor(node / STRIDE);
      const cell = node - li * STRIDE;
      const sc = S(li);
      if (sc.closed[cell] === gen) continue;
      sc.closed[cell] = gen;
      if (goal.has(node)) { reached = node; break; }
      const grid = this.gridOf(li);
      const x = cell % grid.w, y = (cell / grid.w) | 0;
      if (li === b.li) {
        const hn = h(grid.x0 + (x + 0.5) * grid.cell, grid.y0 + (y + 0.5) * grid.cell);
        if (hn < closestH) { closestH = hn; closest = node; }
      }
      const g0 = sc.g[cell];
      const walk = grid.walk;
      const w = grid.w;

      // Walking to the eight cells around (no cutting a corner past a wall).
      for (let k = 0; k < 8; k++) {
        const nb = NEIGHBOURS[k];
        const dx = nb[0], dy = nb[1];
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= grid.h) continue;
        const n = ny * w + nx;
        if (!walk[n] || sc.closed[n] === gen) continue;
        if (dx && dy && (!walk[y * w + nx] || !walk[ny * w + x])) continue;
        const g = g0 + (nb[2] * grid.cell) / pace;
        if (g < gOf(sc, n)) {
          sc.stamp[n] = gen; sc.g[n] = g; sc.parent[n] = node;
          heap.push(g + h(grid.x0 + (nx + 0.5) * grid.cell, grid.y0 + (ny + 0.5) * grid.cell), li * STRIDE + n);
        }
      }

      // Stepping onto a connector: to every other floor it serves.
      const here = this.floors[li].portals?.get(cell);
      if (!here) continue;
      for (const { c, s } of here) {
        const con = this.connectors[c];
        const from = con.stops[s];
        con.stops.forEach((to, ti) => {
          if (ti === s || to.li === li || !this.allowed(con, profile, li, to.li)) return;
          const tg = this.gridOf(to.li);
          const tcell = this.stopCell.get(c * 64 + ti);
          if (tcell === undefined) return;
          const ts = S(to.li);
          if (ts.closed[tcell] === gen) return;
          const g = g0 + this.connectorSeconds(con, from, to, pace);
          if (g < gOf(ts, tcell)) {
            ts.stamp[tcell] = gen; ts.g[tcell] = g; ts.parent[tcell] = node;
            const [cx, cy] = centreOf(tg, tcell);
            heap.push(g + h(cx, cy), to.li * STRIDE + tcell);
          }
        });
      }
    }
    let partial = false;
    if (reached < 0) {
      if (closest < 0 || closestH * pace > CLOSE_ENOUGH_M) return "no-path";
      reached = closest;
      partial = true;
    }

    // Back from the goal, then forwards, split where the floor changes.
    const nodes: number[] = [];
    for (let n = reached; n >= 0;) {
      nodes.push(n);
      const li = Math.floor(n / STRIDE);
      n = S(li).parent[n - li * STRIDE];
    }
    nodes.reverse();
    const runs: { li: number; cells: number[] }[] = [];
    for (const n of nodes) {
      const li = Math.floor(n / STRIDE);
      const cell = n - li * STRIDE;
      if (!runs.length || runs[runs.length - 1].li !== li) runs.push({ li, cells: [] });
      runs[runs.length - 1].cells.push(cell);
    }

    const legs: RouteLeg[] = [];
    const transitions: RouteTransition[] = [];
    let meters = 0;
    runs.forEach((run, k) => {
      const grid = this.gridOf(run.li);
      let pts = run.cells.map((c) => centreOf(grid, c));
      // The route starts at the place itself when it can be seen from the first cell (a door, a point).
      if (k === 0 && lineOfSight(grid, a.xy, pts[0])) pts = [a.xy, ...pts];
      const smooth = pull(grid, pts);
      const m = smooth.reduce((s, p, i) => (i ? s + dist(smooth[i - 1], p) : 0), 0);
      meters += m;
      legs.push({ levelId: this.floors[run.li].id, ordinal: this.floors[run.li].ordinal, coords: smooth.map((p) => toLngLat(this.frame, p)), meters: m });
      if (k + 1 < runs.length) {
        const next = runs[k + 1];
        const fromCell = run.cells[run.cells.length - 1];
        const toCell = next.cells[0];
        const via = (this.floors[run.li].portals?.get(fromCell) ?? []).find(({ c }) =>
          this.connectors[c].stops.some((st, si) => st.li === next.li && this.stopCell.get(c * 64 + si) === toCell));
        const con = via ? this.connectors[via.c] : null;
        const toStop = con?.stops.find((s) => s.li === next.li);
        const fromStop = con?.stops.find((s) => s.li === run.li);
        transitions.push({
          connectorId: con?.id ?? "",
          kind: con?.kind ?? "connector",
          name: con?.name ?? null,
          fromLevelId: this.floors[run.li].id,
          toLevelId: this.floors[next.li].id,
          fromOrdinal: this.floors[run.li].ordinal,
          toOrdinal: this.floors[next.li].ordinal,
          at: toLngLat(this.frame, fromStop?.xy ?? centreOf(grid, fromCell)),
          to: toLngLat(this.frame, toStop?.xy ?? centreOf(this.gridOf(next.li), toCell)),
          seconds: con && fromStop && toStop ? this.connectorSeconds(con, fromStop, toStop, pace) : 0,
        });
      }
    });

    const goalCell = runs[runs.length - 1].cells[runs[runs.length - 1].cells.length - 1];
    return {
      legs,
      transitions,
      meters,
      seconds: S(b.li).g[goalCell],
      levels: runs.map((r) => this.floors[r.li].id),
      from: { levelId: this.floors[a.li].id, at: toLngLat(this.frame, a.xy), featureId: a.featureId },
      to: { levelId: this.floors[b.li].id, at: toLngLat(this.frame, b.xy), featureId: b.featureId },
      partial: partial || undefined,
    };
  }

  /** Grid stats for a floor (tests, the debug overlay). */
  gridStats(levelId: string): { cells: number; walkable: number; cell: number } | null {
    const li = this.floorIdx.get(levelId);
    if (li === undefined) return null;
    const g = this.gridOf(li);
    let walkable = 0;
    for (let i = 0; i < g.walk.length; i++) walkable += g.walk[i];
    return { cells: g.walk.length, walkable, cell: g.cell };
  }

  /** Which space is at a spot on a floor (for "I'm here" taps), if any. */
  unitAt(levelId: string, at: LngLat): IndoorFeature | null {
    const li = this.floorIdx.get(levelId);
    if (li === undefined) return null;
    const g = this.gridOf(li);
    const [cx, cy] = cellOf(g, toXY(this.frame, at));
    if (!inGrid(g, cx, cy)) return null;
    const idx = g.unit[cellIndex(g, cx, cy)];
    return idx >= 0 ? this.floors[li].units[idx] ?? null : null;
  }
}

/** String pulling: from each point, jump to the furthest later point in a straight walkable line. */
function pull(grid: Grid, pts: XY[]): XY[] {
  if (pts.length <= 2) return pts;
  const out: XY[] = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    // Gallop forwards, then binary-search back: line of sight is cheap but not free.
    let lo = i + 1, step = 1, hi = i + 1;
    while (hi < pts.length - 1 && lineOfSight(grid, pts[i], pts[Math.min(pts.length - 1, hi + step)])) {
      lo = hi = Math.min(pts.length - 1, hi + step);
      step *= 2;
    }
    let top = Math.min(pts.length - 1, hi + step);
    while (lo < top) {
      const mid = (lo + top + 1) >> 1;
      if (lineOfSight(grid, pts[i], pts[mid])) lo = mid; else top = mid - 1;
    }
    out.push(pts[lo]);
    i = lo;
  }
  return out;
}

/** One router per published snapshot: grids are built once and reused for every route. */
const routers = new WeakMap<IndoorVenue, IndoorRouter>();
export function routerFor(venue: IndoorVenue): IndoorRouter {
  let r = routers.get(venue);
  if (!r) { r = new IndoorRouter(venue); routers.set(venue, r); }
  return r;
}

export const isRoute = (r: IndoorRoute | RouteFailure): r is IndoorRoute => typeof r !== "string";
