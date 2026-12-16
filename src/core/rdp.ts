import type { Point2D } from '../types/gesturenav';

function perpendicularDistance(pt: Point2D, lineStart: Point2D, lineEnd: Point2D): number {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) {
    return Math.hypot(pt.x - lineStart.x, pt.y - lineStart.y);
  }
  const num = Math.abs(dy * pt.x - dx * pt.y + lineEnd.x * lineStart.y - lineEnd.y * lineStart.x);
  return num / Math.sqrt(lenSq);
}

/**
 * Ramer-Douglas-Peucker polyline simplification (Ramer 1972, Douglas & Peucker 1973).
 * Reduces dense raw/smoothed fingertip strokes into clean robot waypoints.
 */
export function simplifyRDP(points: Point2D[], epsilon: number): Point2D[] {
  if (points.length <= 2) return points.slice();

  let maxDist = 0;
  let index = 0;
  const start = points[0];
  const end = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], start, end);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyRDP(points.slice(0, index + 1), epsilon);
    const right = simplifyRDP(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [start, end];
}

export function pathLength(points: Point2D[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return len;
}

/**
 * Rotates a polyline around its centroid by angleRad radians.
 * Optionally clamps rotated coordinates inside workspace bounds.
 */
export function rotatePathAroundCentroid(
  points: Point2D[],
  angleRad: number,
  bounds?: { widthM: number; heightM: number },
  aspectX = 1
): Point2D[] {
  if (points.length === 0 || Math.abs(angleRad) < 1e-5) return points.slice();

  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= points.length;
  cy /= points.length;

  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);

  return points.map((p) => {
    const dx = (p.x - cx) * aspectX;
    const dy = p.y - cy;
    let nx = cx + (dx * cosA - dy * sinA) / aspectX;
    let ny = cy + (dx * sinA + dy * cosA);
    if (bounds) {
      nx = Math.max(0.08, Math.min(bounds.widthM - 0.08, nx));
      ny = Math.max(0.08, Math.min(bounds.heightM - 0.08, ny));
    }
    return { x: nx, y: ny, t: p.t };
  });
}
