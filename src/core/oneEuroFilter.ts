import type { Point2D } from '../types/gesturenav';

/**
 * 1-Euro Filter (Casiez, Roussel & Vogel, CHI 2012)
 * Adaptive low-pass filter: strong smoothing at slow speeds (reduces fingertip jitter),
 * weaker smoothing at fast speeds (minimizes lag).
 */
class LowPassFilter {
  private yPrev: number | null = null;

  filter(value: number, alpha: number): number {
    if (this.yPrev === null) {
      this.yPrev = value;
      return value;
    }
    const filtered = alpha * value + (1 - alpha) * this.yPrev;
    this.yPrev = filtered;
    return filtered;
  }

  lastValue(): number | null {
    return this.yPrev;
  }

  reset(): void {
    this.yPrev = null;
  }
}

function smoothingFactor(te: number, cutoff: number): number {
  const r = 2 * Math.PI * cutoff * te;
  return r / (r + 1);
}

export class OneEuroFilter1D {
  private xFilter = new LowPassFilter();
  private dxFilter = new LowPassFilter();
  private tPrev: number | null = null;

  public minCutoff: number;
  public beta: number;
  public dCutoff: number;

  constructor(minCutoff = 1.2, beta = 0.08, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  filter(x: number, timestampMs: number): number {
    if (this.tPrev === null) {
      this.tPrev = timestampMs;
      this.dxFilter.filter(0, 1);
      return this.xFilter.filter(x, 1);
    }

    const te = Math.max((timestampMs - this.tPrev) / 1000, 1e-4);
    this.tPrev = timestampMs;

    const prevX = this.xFilter.lastValue() ?? x;
    const dx = (x - prevX) / te;
    const edx = this.dxFilter.filter(dx, smoothingFactor(te, this.dCutoff));

    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(x, smoothingFactor(te, cutoff));
  }

  reset(): void {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.tPrev = null;
  }
}

export class OneEuroFilter2D {
  private fx: OneEuroFilter1D;
  private fy: OneEuroFilter1D;

  constructor(minCutoff = 1.2, beta = 0.08, dCutoff = 1.0) {
    this.fx = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter1D(minCutoff, beta, dCutoff);
  }

  updateParams(minCutoff: number, beta: number): void {
    this.fx.minCutoff = minCutoff;
    this.fy.minCutoff = minCutoff;
    this.fx.beta = beta;
    this.fy.beta = beta;
  }

  filter(pt: Point2D, timestampMs: number): Point2D {
    return {
      x: this.fx.filter(pt.x, timestampMs),
      y: this.fy.filter(pt.y, timestampMs),
      t: timestampMs,
    };
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
  }
}
