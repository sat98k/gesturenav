import type {
  Obstacle,
  PlannerMode,
  Point2D,
  WorkspaceConfig,
} from '../types/gesturenav';

export interface OccupancyGrid {
  cols: number;
  rows: number;
  resolutionM: number;
  blocked: Uint8Array; // 1 = obstacle (inflated), 0 = free
}

export function pointInsideObstacle(
  x: number,
  y: number,
  obs: Obstacle,
  inflationM: number
): boolean {
  if (obs.shape === 'circle') {
    const r = (obs.r ?? 0.2) + inflationM;
    return Math.hypot(x - obs.x, y - obs.y) <= r;
  }
  const halfW = (obs.w ?? 0.4) / 2 + inflationM;
  const halfH = (obs.h ?? 0.4) / 2 + inflationM;
  return Math.abs(x - obs.x) <= halfW && Math.abs(y - obs.y) <= halfH;
}

export function buildOccupancyGrid(
  workspace: WorkspaceConfig,
  obstacles: Obstacle[],
  inflationM: number,
  resolutionM = 0.05
): OccupancyGrid {
  const cols = Math.max(10, Math.ceil(workspace.widthM / resolutionM));
  const rows = Math.max(10, Math.ceil(workspace.heightM / resolutionM));
  const blocked = new Uint8Array(cols * rows);

  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * resolutionM;
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * resolutionM;
      // Keep tiny boundary margin
      if (
        x < 0.06 ||
        y < 0.06 ||
        x > workspace.widthM - 0.06 ||
        y > workspace.heightM - 0.06
      ) {
        blocked[r * cols + c] = 1;
        continue;
      }
      for (let i = 0; i < obstacles.length; i++) {
        if (pointInsideObstacle(x, y, obstacles[i], inflationM)) {
          blocked[r * cols + c] = 1;
          break;
        }
      }
    }
  }

  return { cols, rows, resolutionM, blocked };
}

function toCell(pt: Point2D, grid: OccupancyGrid): { c: number; r: number } {
  const c = Math.max(
    0,
    Math.min(grid.cols - 1, Math.floor(pt.x / grid.resolutionM))
  );
  const r = Math.max(
    0,
    Math.min(grid.rows - 1, Math.floor(pt.y / grid.resolutionM))
  );
  return { c, r };
}

function toWorld(c: number, r: number, grid: OccupancyGrid): Point2D {
  return {
    x: (c + 0.5) * grid.resolutionM,
    y: (r + 0.5) * grid.resolutionM,
  };
}

function findNearestFreeCell(
  startC: number,
  startR: number,
  grid: OccupancyGrid
): { c: number; r: number } {
  if (grid.blocked[startR * grid.cols + startC] === 0) {
    return { c: startC, r: startR };
  }
  const maxRadius = Math.max(grid.cols, grid.rows);
  for (let rad = 1; rad < maxRadius; rad++) {
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nc = startC + dc;
        const nr = startR + dr;
        if (nc >= 0 && nc < grid.cols && nr >= 0 && nr < grid.rows) {
          if (grid.blocked[nr * grid.cols + nc] === 0) {
            return { c: nc, r: nr };
          }
        }
      }
    }
  }
  return { c: startC, r: startR };
}

function hasLineOfSight(
  a: Point2D,
  b: Point2D,
  grid: OccupancyGrid
): boolean {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(2, Math.ceil(dist / (grid.resolutionM * 0.45)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = a.x + (b.x - a.x) * t;
    const py = a.y + (b.y - a.y) * t;
    const { c, r } = toCell({ x: px, y: py }, grid);
    if (grid.blocked[r * grid.cols + c] === 1) return false;
  }
  return true;
}

function stringPullPath(path: Point2D[], grid: OccupancyGrid): Point2D[] {
  if (path.length <= 2) return path;
  const out: Point2D[] = [path[0]];
  let anchor = 0;
  while (anchor < path.length - 1) {
    let farthest = anchor + 1;
    for (let probe = path.length - 1; probe > anchor + 1; probe--) {
      if (hasLineOfSight(path[anchor], path[probe], grid)) {
        farthest = probe;
        break;
      }
    }
    out.push(path[farthest]);
    anchor = farthest;
  }
  return out;
}

class MinHeap {
  private items: { idx: number; f: number }[] = [];

  get size(): number {
    return this.items.length;
  }

  push(idx: number, f: number): void {
    this.items.push({ idx, f });
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].f <= this.items[i].f) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }

  pop(): number | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0].idx;
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      const len = this.items.length;
      while (true) {
        let smallest = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < len && this.items[l].f < this.items[smallest].f) smallest = l;
        if (r < len && this.items[r].f < this.items[smallest].f) smallest = r;
        if (smallest === i) break;
        [this.items[i], this.items[smallest]] = [this.items[smallest], this.items[i]];
        i = smallest;
      }
    }
    return top;
  }
}

const DIRS_8: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

function graphSearchSegment(
  startPt: Point2D,
  goalPt: Point2D,
  grid: OccupancyGrid,
  useHeuristic: boolean
): { path: Point2D[]; exploredCount: number } {
  const sRaw = toCell(startPt, grid);
  const gRaw = toCell(goalPt, grid);
  const s = findNearestFreeCell(sRaw.c, sRaw.r, grid);
  const g = findNearestFreeCell(gRaw.c, gRaw.r, grid);

  const total = grid.cols * grid.rows;
  const gScore = new Float64Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);

  const startIdx = s.r * grid.cols + s.c;
  const goalIdx = g.r * grid.cols + g.c;
  gScore[startIdx] = 0;

  const open = new MinHeap();
  const h0 = useHeuristic ? Math.hypot(g.c - s.c, g.r - s.r) : 0;
  open.push(startIdx, h0);

  let exploredCount = 0;

  while (open.size > 0) {
    const curr = open.pop()!;
    if (closed[curr]) continue;
    closed[curr] = 1;
    exploredCount++;

    if (curr === goalIdx) {
      const cells: Point2D[] = [];
      let p = goalIdx;
      while (p !== -1) {
        const cr = Math.floor(p / grid.cols);
        const cc = p % grid.cols;
        cells.push(toWorld(cc, cr, grid));
        p = cameFrom[p];
      }
      cells.reverse();
      if (cells.length > 0) {
        cells[0] = grid.blocked[sRaw.r * grid.cols + sRaw.c] === 0 ? startPt : cells[0];
        cells[cells.length - 1] =
          grid.blocked[gRaw.r * grid.cols + gRaw.c] === 0
            ? goalPt
            : cells[cells.length - 1];
      }
      return { path: stringPullPath(cells, grid), exploredCount };
    }

    const cr = Math.floor(curr / grid.cols);
    const cc = curr % grid.cols;

    for (let i = 0; i < DIRS_8.length; i++) {
      const [dc, dr, stepCost] = DIRS_8[i];
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      const nIdx = nr * grid.cols + nc;
      if (closed[nIdx] || grid.blocked[nIdx] === 1) continue;

      // Prevent diagonal corner cutting through blocked adjacent cells
      if (dc !== 0 && dr !== 0) {
        if (
          grid.blocked[cr * grid.cols + nc] === 1 ||
          grid.blocked[nr * grid.cols + cc] === 1
        ) {
          continue;
        }
      }

      const tentative = gScore[curr] + stepCost;
      if (tentative < gScore[nIdx]) {
        gScore[nIdx] = tentative;
        cameFrom[nIdx] = curr;
        const h = useHeuristic ? Math.hypot(g.c - nc, g.r - nr) : 0;
        open.push(nIdx, tentative + h);
      }
    }
  }

  // Fallback direct segment if completely unreachable
  return { path: [startPt, goalPt], exploredCount };
}

export interface PlanResult {
  plannedPath: Point2D[];
  grid: OccupancyGrid;
  exploredNodes: number;
  planningTimeMs: number;
}

/**
 * Plans an obstacle-aware trajectory through simplified waypoints using:
 * - 'astar': A* heuristic search (Hart, Nilsson & Raphael 1968)
 * - 'dijkstra': Dijkstra baseline (Dijkstra 1959)
 * - 'direct': Pure waypoint passthrough (no obstacle avoidance)
 */
export function planRobotPath(
  waypoints: Point2D[],
  workspace: WorkspaceConfig,
  obstacles: Obstacle[],
  mode: PlannerMode,
  inflationM: number
): PlanResult {
  const t0 = performance.now();
  const grid = buildOccupancyGrid(workspace, obstacles, inflationM, 0.05);

  if (waypoints.length < 2 || mode === 'direct') {
    return {
      plannedPath: waypoints.slice(),
      grid,
      exploredNodes: 0,
      planningTimeMs: performance.now() - t0,
    };
  }

  const useHeuristic = mode === 'astar';
  const combined: Point2D[] = [];
  let exploredNodes = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const seg = graphSearchSegment(
      waypoints[i],
      waypoints[i + 1],
      grid,
      useHeuristic
    );
    exploredNodes += seg.exploredCount;
    if (i === 0) {
      combined.push(...seg.path);
    } else {
      combined.push(...seg.path.slice(1));
    }
  }

  // Densify slightly for smooth pure-pursuit lookahead sampling
  const dense: Point2D[] = [];
  const stepMax = 0.08;
  for (let i = 0; i < combined.length; i++) {
    if (i === 0) {
      dense.push(combined[0]);
      continue;
    }
    const prev = combined[i - 1];
    const curr = combined[i];
    const d = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const segs = Math.max(1, Math.ceil(d / stepMax));
    for (let s = 1; s <= segs; s++) {
      const ratio = s / segs;
      dense.push({
        x: prev.x + (curr.x - prev.x) * ratio,
        y: prev.y + (curr.y - prev.y) * ratio,
      });
    }
  }

  return {
    plannedPath: dense,
    grid,
    exploredNodes,
    planningTimeMs: performance.now() - t0,
  };
}
