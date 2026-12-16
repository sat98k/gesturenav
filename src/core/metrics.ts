import type {
  Obstacle,
  Point2D,
  ShapePresetId,
  WorkspaceConfig,
} from '../types/gesturenav';
import { pathLength } from './rdp';

function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

function pointToPolylineDist(p: Point2D, polyline: Point2D[]): number {
  if (polyline.length === 0) return 0;
  if (polyline.length === 1) return Math.hypot(p.x - polyline[0].x, p.y - polyline[0].y);
  let best = Infinity;
  for (let i = 0; i < polyline.length - 1; i++) {
    const d = pointToSegmentDist(p, polyline[i], polyline[i + 1]);
    if (d < best) best = d;
  }
  return best;
}

export interface PathErrorMetrics {
  meanErrorCm: number;
  maxErrorCm: number;
  rmseCm: number;
  completionPct: number;
  pathLengthM: number;
}

/**
 * Evaluates executed robot trail against reference path (drawn or planned)
 * as specified on Slide 11 ("path error (drawn vs executed), task completion %").
 */
export function computePathErrorMetrics(
  referencePath: Point2D[],
  executedTrail: Point2D[]
): PathErrorMetrics {
  if (referencePath.length < 2 || executedTrail.length < 2) {
    return {
      meanErrorCm: 0,
      maxErrorCm: 0,
      rmseCm: 0,
      completionPct: 0,
      pathLengthM: 0,
    };
  }

  let sum = 0;
  let sumSq = 0;
  let maxD = 0;

  for (const pt of executedTrail) {
    const d = pointToPolylineDist(pt, referencePath);
    sum += d;
    sumSq += d * d;
    if (d > maxD) maxD = d;
  }

  const n = executedTrail.length;
  const meanM = sum / n;
  const rmseM = Math.sqrt(sumSq / n);

  // Task completion %: fraction of reference path arc-length covered up to robot's closest progress
  const totalRefLen = Math.max(pathLength(referencePath), 1e-4);
  const lastRobot = executedTrail[executedTrail.length - 1];
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < referencePath.length; i++) {
    const d = Math.hypot(referencePath[i].x - lastRobot.x, referencePath[i].y - lastRobot.y);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  const coveredLen = pathLength(referencePath.slice(0, bestIdx + 1));
  const distToEnd = Math.hypot(
    referencePath[referencePath.length - 1].x - lastRobot.x,
    referencePath[referencePath.length - 1].y - lastRobot.y
  );
  const completionPct =
    distToEnd < 0.14
      ? 100
      : Math.min(99, Math.round((coveredLen / totalRefLen) * 100));

  return {
    meanErrorCm: Number((meanM * 100).toFixed(2)),
    maxErrorCm: Number((maxD * 100).toFixed(2)),
    rmseCm: Number((rmseM * 100).toFixed(2)),
    completionPct,
    pathLengthM: Number(pathLength(executedTrail).toFixed(2)),
  };
}

/**
 * Generates ground-truth reference shapes from Slide 11:
 * line, L, circle, S-curve, square.
 */
export function generateGroundTruthShape(
  shape: ShapePresetId,
  workspace: WorkspaceConfig
): Point2D[] {
  const cx = workspace.widthM / 2;
  const cy = workspace.heightM / 2;

  switch (shape) {
    case 'line': {
      const pts: Point2D[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        pts.push({ x: 0.65 + t * (workspace.widthM - 1.3), y: cy });
      }
      return pts;
    }
    case 'l_shape': {
      const pts: Point2D[] = [];
      const x0 = 0.8;
      const x1 = workspace.widthM - 0.8;
      const y0 = 0.65;
      const y1 = workspace.heightM - 0.65;
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        pts.push({ x: x0, y: y0 + t * (y1 - y0) });
      }
      for (let i = 1; i <= 25; i++) {
        const t = i / 25;
        pts.push({ x: x0 + t * (x1 - x0), y: y1 });
      }
      return pts;
    }
    case 'circle': {
      const pts: Point2D[] = [];
      const r = Math.min(workspace.widthM, workspace.heightM) * 0.31;
      for (let i = 0; i <= 60; i++) {
        const a = -Math.PI + (i / 60) * Math.PI * 2;
        pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
      }
      return pts;
    }
    case 's_curve': {
      const pts: Point2D[] = [];
      for (let i = 0; i <= 55; i++) {
        const t = i / 55;
        const x = 0.65 + t * (workspace.widthM - 1.3);
        const y = cy - Math.sin(t * Math.PI * 2) * (workspace.heightM * 0.28);
        pts.push({ x, y });
      }
      return pts;
    }
    case 'square': {
      const s = Math.min(workspace.widthM, workspace.heightM) * 0.56;
      const x0 = cx - s / 2;
      const y0 = cy - s / 2;
      const corners: Point2D[] = [
        { x: x0, y: y0 },
        { x: x0 + s, y: y0 },
        { x: x0 + s, y: y0 + s },
        { x: x0, y: y0 + s },
        { x: x0, y: y0 },
      ];
      const pts: Point2D[] = [];
      for (let e = 0; e < 4; e++) {
        for (let i = 0; i < 15; i++) {
          const t = i / 15;
          pts.push({
            x: corners[e].x + (corners[e + 1].x - corners[e].x) * t,
            y: corners[e].y + (corners[e + 1].y - corners[e].y) * t,
          });
        }
      }
      pts.push(corners[0]);
      return pts;
    }
    default:
      return [];
  }
}

export const OBSTACLE_PRESETS: Record<
  'open' | 'slalom' | 'corridor' | 'warehouse',
  { label: string; obstacles: Obstacle[] }
> = {
  open: {
    label: 'Open Floor',
    obstacles: [],
  },
  slalom: {
    label: 'Slalom Cones',
    obstacles: [
      { id: 'obs-1', shape: 'circle', x: 1.35, y: 1.5, r: 0.22, label: 'Pillar A' },
      { id: 'obs-2', shape: 'circle', x: 2.15, y: 0.95, r: 0.22, label: 'Pillar B' },
      { id: 'obs-3', shape: 'circle', x: 2.75, y: 1.95, r: 0.24, label: 'Pillar C' },
    ],
  },
  corridor: {
    label: 'Chicane Wall',
    obstacles: [
      { id: 'obs-4', shape: 'rect', x: 1.45, y: 0.95, w: 0.3, h: 1.35, label: 'Wall 1' },
      { id: 'obs-5', shape: 'rect', x: 2.6, y: 2.05, w: 0.3, h: 1.35, label: 'Wall 2' },
    ],
  },
  warehouse: {
    label: 'Lab Racks',
    obstacles: [
      { id: 'obs-6', shape: 'rect', x: 1.3, y: 0.9, w: 0.65, h: 0.38, label: 'Rack A' },
      { id: 'obs-7', shape: 'rect', x: 2.65, y: 0.9, w: 0.65, h: 0.38, label: 'Rack B' },
      { id: 'obs-8', shape: 'circle', x: 2.0, y: 1.65, r: 0.25, label: 'Station' },
      { id: 'obs-9', shape: 'rect', x: 1.3, y: 2.25, w: 0.65, h: 0.35, label: 'Rack C' },
    ],
  },
};

export const SUS_QUESTIONS = [
  'I think that I would like to use GestureNav frequently.',
  'I found the gesture system unnecessarily complex.',
  'I thought GestureNav was easy to use.',
  'I think that I would need technical support to use this system.',
  'I found the webcam tracking, path planning, and robot simulator well integrated.',
  'I thought there was too much inconsistency in gesture recognition.',
  'I would imagine that most people would learn to use GestureNav very quickly.',
  'I found mid-air path drawing very cumbersome to use.',
  'I felt very confident controlling the robot with hand gestures.',
  'I needed to learn a lot of things before I could get going with GestureNav.',
];

export function computeSUSScore(answers: number[]): number {
  // Standard Brooke (1996) SUS scoring: odd items (idx 0,2,4,6,8) -> val - 1; even -> 5 - val; sum * 2.5
  let total = 0;
  for (let i = 0; i < 10; i++) {
    const val = answers[i] ?? 3;
    total += i % 2 === 0 ? val - 1 : 5 - val;
  }
  return Number((total * 2.5).toFixed(1));
}
