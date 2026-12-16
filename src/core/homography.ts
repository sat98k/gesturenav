import type { Point2D } from '../types/gesturenav';

export type HomographyMatrix = [
  number, number, number,
  number, number, number,
  number, number, number
];

/**
 * Default 4-point calibration quad in normalized mirrored camera space [0..1, 0..1].
 * Maps camera active drawing box -> robot 2D workspace [0..W, 0..H].
 */
export const DEFAULT_CALIBRATION_QUAD: [Point2D, Point2D, Point2D, Point2D] = [
  { x: 0.14, y: 0.14 }, // Top-Left
  { x: 0.86, y: 0.14 }, // Top-Right
  { x: 0.86, y: 0.86 }, // Bottom-Right
  { x: 0.14, y: 0.86 }, // Bottom-Left
];

/**
 * Solves 8x8 linear system A * x = b using Gaussian elimination with partial pivoting
 * to compute the 3x3 projective homography matrix H (with h33 = 1).
 */
export function computeHomography(
  src: [Point2D, Point2D, Point2D, Point2D],
  dst: [Point2D, Point2D, Point2D, Point2D]
): HomographyMatrix {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    // Partial pivot
    let pivotRow = col;
    let maxVal = Math.abs(A[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(A[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }

    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }

    const pivot = A[col][col];
    if (Math.abs(pivot) < 1e-10) {
      // Degenerate quad fallback to identity
      return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    }

    for (let row = col + 1; row < n; row++) {
      const factor = A[row][col] / pivot;
      for (let k = col; k < n; k++) {
        A[row][k] -= factor * A[col][k];
      }
      b[row] -= factor * b[col];
    }
  }

  const h = new Array<number>(8).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = b[row];
    for (let k = row + 1; k < n; k++) {
      sum -= A[row][k] * h[k];
    }
    h[row] = sum / A[row][row];
  }

  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function applyHomography(
  H: HomographyMatrix,
  pt: Point2D,
  clampBounds?: { widthM: number; heightM: number }
): Point2D {
  const denom = H[6] * pt.x + H[7] * pt.y + H[8];
  const safeDenom = Math.abs(denom) < 1e-8 ? 1e-8 : denom;
  let x = (H[0] * pt.x + H[1] * pt.y + H[2]) / safeDenom;
  let y = (H[3] * pt.x + H[4] * pt.y + H[5]) / safeDenom;

  if (clampBounds) {
    x = Math.max(0.08, Math.min(clampBounds.widthM - 0.08, x));
    y = Math.max(0.08, Math.min(clampBounds.heightM - 0.08, y));
  }
  return { x, y, t: pt.t };
}
