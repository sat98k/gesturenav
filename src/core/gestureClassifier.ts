import type { GestureState, NormalizedLandmark } from '../types/gesturenav';

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Checks whether a finger is extended by comparing tip-to-wrist distance
 * against PIP-to-wrist distance, plus MCP-to-tip distance normalized by palm size.
 */
function isFingerExtended(
  lm: NormalizedLandmark[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
  palmScale: number
): boolean {
  const wrist = lm[0];
  const tipWrist = dist2D(lm[tipIdx], wrist);
  const pipWrist = dist2D(lm[pipIdx], wrist);
  const tipMcp = dist2D(lm[tipIdx], lm[mcpIdx]);
  return tipWrist > pipWrist * 1.12 && tipMcp > palmScale * 0.55;
}

function isFingerCurled(
  lm: NormalizedLandmark[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
  palmScale: number
): boolean {
  const wrist = lm[0];
  const tipWrist = dist2D(lm[tipIdx], wrist);
  const pipWrist = dist2D(lm[pipIdx], wrist);
  const tipMcp = dist2D(lm[tipIdx], lm[mcpIdx]);
  return tipWrist < pipWrist * 1.05 || tipMcp < palmScale * 0.48;
}

/**
 * Classifies MediaPipe 21 hand landmarks into GestureNav's 5 command gestures:
 * - Pinch (thumb tip 4 + index tip 8) -> CONFIRM
 * - Index + Middle fingers up (peace sign) -> ROTATE (tilt hand to rotate path)
 * - Index finger up only -> DRAW
 * - Open palm (3+ fingers extended) -> PAUSE
 * - Fist (all 4 fingers curled) -> CLEAR
 */
export function classifyHandGesture(landmarks: NormalizedLandmark[] | null): GestureState {
  if (!landmarks || landmarks.length < 21) return 'IDLE';

  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  const palmScale = Math.max(dist2D(wrist, middleMcp), 0.04);

  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const pinchDist = dist2D(thumbTip, indexTip) / palmScale;

  const indexExt = isFingerExtended(landmarks, 5, 6, 8, palmScale);
  const middleExt = isFingerExtended(landmarks, 9, 10, 12, palmScale);
  const ringExt = isFingerExtended(landmarks, 13, 14, 16, palmScale);
  const pinkyExt = isFingerExtended(landmarks, 17, 18, 20, palmScale);

  const indexCurled = isFingerCurled(landmarks, 5, 6, 8, palmScale);
  const middleCurled = isFingerCurled(landmarks, 9, 10, 12, palmScale);
  const ringCurled = isFingerCurled(landmarks, 13, 14, 16, palmScale);
  const pinkyCurled = isFingerCurled(landmarks, 17, 18, 20, palmScale);

  // 1. Pinch check (CONFIRM): thumb tip & index tip touch closely, and not a tight fist
  const extendedOthers = [middleExt, ringExt, pinkyExt].filter(Boolean).length;
  if (pinchDist < 0.34 && (extendedOthers >= 1 || !middleCurled)) {
    return 'CONFIRM';
  }

  // 2. Fist check (CLEAR): all four main fingers curled
  if (indexCurled && middleCurled && ringCurled && pinkyCurled) {
    return 'CLEAR';
  }

  // 3. Peace sign (ROTATE): index + middle extended while ring & pinky are curled
  if (indexExt && middleExt && ringCurled && pinkyCurled) {
    return 'ROTATE';
  }

  // 4. Index finger up (DRAW): index extended while middle, ring, pinky are curled
  if (indexExt && middleCurled && ringCurled && pinkyCurled) {
    return 'DRAW';
  }

  // 5. Open palm (PAUSE): at least 3 fingers extended
  const totalExt = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;
  if (totalExt >= 3) {
    return 'PAUSE';
  }

  // Ambiguous transition frame -> pause safely rather than drawing stray spikes
  return 'PAUSE';
}

/**
 * Returns the hand tilt angle in radians using the vector from wrist (0)
 * to the midpoint of index tip (8) and middle tip (12).
 * Upright hand ~ -PI/2; tilting right (clockwise) increases angle.
 */
export function getHandTiltAngleRad(landmarks: NormalizedLandmark[]): number {
  const wrist = landmarks[0];
  const midX = (landmarks[8].x + landmarks[12].x) * 0.5;
  const midY = (landmarks[8].y + landmarks[12].y) * 0.5;
  return Math.atan2(midY - wrist.y, midX - wrist.x);
}

export interface StateMachineOutput {
  stableGesture: GestureState;
  holdProgress: number; // 0..1 when holding CLEAR or CONFIRM
  triggeredClear: boolean;
  triggeredConfirm: boolean;
}

/**
 * Temporal gesture state machine with dwell protection:
 * - DRAW / PAUSE switch rapidly (~90ms debounce)
 * - CLEAR requires holding Fist for 650ms
 * - CONFIRM requires holding Pinch for 550ms
 */
export class GestureStateMachine {
  private candidate: GestureState = 'IDLE';
  private candidateSinceMs = 0;
  private stable: GestureState = 'IDLE';
  private clearFiredForHold = false;
  private confirmFiredForHold = false;

  private readonly quickDebounceMs = 90;
  private readonly clearHoldMs = 650;
  private readonly confirmHoldMs = 550;

  update(rawGesture: GestureState, nowMs: number): StateMachineOutput {
    if (rawGesture !== this.candidate) {
      this.candidate = rawGesture;
      this.candidateSinceMs = nowMs;
      if (rawGesture !== 'CLEAR') this.clearFiredForHold = false;
      if (rawGesture !== 'CONFIRM') this.confirmFiredForHold = false;
    }

    const elapsed = nowMs - this.candidateSinceMs;
    let holdProgress = 0;
    let triggeredClear = false;
    let triggeredConfirm = false;

    if (rawGesture === 'CLEAR') {
      holdProgress = Math.min(1, elapsed / this.clearHoldMs);
      if (elapsed >= this.clearHoldMs) {
        this.stable = 'CLEAR';
        if (!this.clearFiredForHold) {
          this.clearFiredForHold = true;
          triggeredClear = true;
        }
      }
    } else if (rawGesture === 'CONFIRM') {
      holdProgress = Math.min(1, elapsed / this.confirmHoldMs);
      if (elapsed >= this.confirmHoldMs) {
        this.stable = 'CONFIRM';
        if (!this.confirmFiredForHold) {
          this.confirmFiredForHold = true;
          triggeredConfirm = true;
        }
      }
    } else if (rawGesture === 'IDLE') {
      if (elapsed >= this.quickDebounceMs) {
        this.stable = 'IDLE';
      }
    } else {
      if (elapsed >= this.quickDebounceMs) {
        this.stable = rawGesture;
      }
    }

    return {
      stableGesture: this.stable,
      holdProgress,
      triggeredClear,
      triggeredConfirm,
    };
  }

  reset(): void {
    this.candidate = 'IDLE';
    this.candidateSinceMs = 0;
    this.stable = 'IDLE';
    this.clearFiredForHold = false;
    this.confirmFiredForHold = false;
  }
}
