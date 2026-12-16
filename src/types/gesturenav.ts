export interface Point2D {
  x: number;
  y: number;
  t?: number;
}

export type GestureState = 'IDLE' | 'DRAW' | 'PAUSE' | 'ROTATE' | 'CLEAR' | 'CONFIRM';

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
}

export interface HandTrackingResult {
  detected: boolean;
  rawTip: Point2D | null;
  smoothedTip: Point2D | null;
  rawGesture: GestureState;
  stableGesture: GestureState;
  holdProgress: number; // 0..1 for CLEAR / CONFIRM dwell
  landmarks: NormalizedLandmark[] | null;
  confidence: number;
  fps: number;
}

export interface WorkspaceConfig {
  widthM: number;
  heightM: number;
}

export interface Obstacle {
  id: string;
  shape: 'rect' | 'circle';
  x: number; // center x in meters
  y: number; // center y in meters
  w?: number; // width in meters (for rect)
  h?: number; // height in meters (for rect)
  r?: number; // radius in meters (for circle)
  label?: string;
}

export type RobotStatus =
  | 'IDLE'
  | 'FOLLOWING'
  | 'AVOIDING'
  | 'COMPLETED'
  | 'COLLISION_STOP';

export interface RobotState {
  x: number; // meters
  y: number; // meters
  theta: number; // radians
  v: number; // linear velocity (m/s)
  omega: number; // angular velocity (rad/s)
  vLeft: number; // left wheel linear vel (m/s)
  vRight: number; // right wheel linear vel (m/s)
  wheelLeftAngle: number; // radians for visual spin
  wheelRightAngle: number; // radians for visual spin
  pwmLeft: number; // -255..255 simulated L298N PWM
  pwmRight: number; // -255..255 simulated L298N PWM
  status: RobotStatus;
  targetWpIdx: number;
  lookaheadPoint: Point2D | null;
  trail: Point2D[];
  elapsedSec: number;
  distanceTraveled: number;
  minObstacleDistM: number;
}

export type ShapePresetId =
  | 'freehand'
  | 'line'
  | 'l_shape'
  | 'circle'
  | 's_curve'
  | 'square';

export type PlannerMode = 'astar' | 'dijkstra' | 'direct';

export interface PipelineParams {
  smoothingEnabled: boolean;
  oneEuroMinCutoff: number;
  oneEuroBeta: number;
  rdpEpsilonM: number;
  plannerMode: PlannerMode;
  lookaheadDistM: number;
  maxSpeedMps: number;
  robotRadiusM: number;
  safetyMarginM: number;
}

export interface TrialRecord {
  id: string;
  timestamp: string;
  shape: ShapePresetId;
  smoothingEnabled: boolean;
  plannerMode: PlannerMode;
  rawPoints: number;
  waypointCount: number;
  plannedPoints: number;
  drawingTimeSec: number;
  executionTimeSec: number;
  meanErrorCm: number;
  maxErrorCm: number;
  rmseCm: number;
  completionPct: number;
  pathLengthM: number;
}

export type AppPage = 'studio' | 'simulation' | 'evaluation' | 'guide';
