import type {
  Obstacle,
  Point2D,
  RobotState,
  WorkspaceConfig,
} from '../types/gesturenav';
import { pointInsideObstacle } from './planner';

export const ROBOT_WHEELBASE_M = 0.24; // distance between left & right DC wheels
export const ROBOT_WHEEL_RADIUS_M = 0.035;
export const ROBOT_BODY_LENGTH_M = 0.32;
export const ROBOT_BODY_WIDTH_M = 0.26;

export function createInitialRobotState(
  x = 0.6,
  y = 1.5,
  theta = 0
): RobotState {
  return {
    x,
    y,
    theta,
    v: 0,
    omega: 0,
    vLeft: 0,
    vRight: 0,
    wheelLeftAngle: 0,
    wheelRightAngle: 0,
    pwmLeft: 0,
    pwmRight: 0,
    status: 'IDLE',
    targetWpIdx: 0,
    lookaheadPoint: null,
    trail: [{ x, y }],
    elapsedSec: 0,
    distanceTraveled: 0,
    minObstacleDistM: 99,
  };
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= 2 * Math.PI;
  while (out < -Math.PI) out += 2 * Math.PI;
  return out;
}

export function minDistanceToObstacles(
  x: number,
  y: number,
  obstacles: Obstacle[],
  robotRadiusM: number
): number {
  let minD = 99;
  for (const obs of obstacles) {
    if (obs.shape === 'circle') {
      const d = Math.hypot(x - obs.x, y - obs.y) - (obs.r ?? 0.2) - robotRadiusM;
      if (d < minD) minD = d;
    } else {
      const hw = (obs.w ?? 0.4) / 2;
      const hh = (obs.h ?? 0.4) / 2;
      const dx = Math.max(Math.abs(x - obs.x) - hw, 0);
      const dy = Math.max(Math.abs(y - obs.y) - hh, 0);
      const d = Math.hypot(dx, dy) - robotRadiusM;
      if (d < minD) minD = d;
    }
  }
  return minD;
}

function findLookaheadPoint(
  robotX: number,
  robotY: number,
  path: Point2D[],
  startIdx: number,
  lookaheadDistM: number
): { point: Point2D; nextIdx: number } {
  if (path.length === 0) {
    return { point: { x: robotX, y: robotY }, nextIdx: 0 };
  }

  // Advance closest index forward monotonically so robot doesn't backtrack on loops
  let closestIdx = Math.min(startIdx, path.length - 1);
  let bestDist = Math.hypot(path[closestIdx].x - robotX, path[closestIdx].y - robotY);
  const searchCap = Math.min(path.length - 1, closestIdx + 25);

  for (let i = closestIdx + 1; i <= searchCap; i++) {
    const d = Math.hypot(path[i].x - robotX, path[i].y - robotY);
    if (d <= bestDist + 0.02) {
      bestDist = d;
      closestIdx = i;
    }
  }

  // Scan forward from closestIdx for first point >= lookaheadDistM away
  for (let i = closestIdx; i < path.length - 1; i++) {
    const p1 = path[i];
    const p2 = path[i + 1];
    const d2 = Math.hypot(p2.x - robotX, p2.y - robotY);
    if (d2 >= lookaheadDistM) {
      // Linearly interpolate exact intersection on segment [p1, p2]
      const d1 = Math.hypot(p1.x - robotX, p1.y - robotY);
      const span = Math.max(d2 - d1, 1e-6);
      const alpha = Math.max(0, Math.min(1, (lookaheadDistM - d1) / span));
      return {
        point: {
          x: p1.x + (p2.x - p1.x) * alpha,
          y: p1.y + (p2.y - p1.y) * alpha,
        },
        nextIdx: closestIdx,
      };
    }
  }

  return { point: path[path.length - 1], nextIdx: closestIdx };
}

export interface StepParams {
  dt: number;
  path: Point2D[];
  obstacles: Obstacle[];
  workspace: WorkspaceConfig;
  lookaheadDistM: number;
  maxSpeedMps: number;
  robotRadiusM: number;
  manualInput?: { v: number; omega: number } | null;
}

/**
 * Steps the 2-wheel differential-drive robot forward by dt seconds
 * using Pure-Pursuit path tracking (or manual teleop override).
 */
export function stepRobot(state: RobotState, params: StepParams): RobotState {
  const {
    dt,
    path,
    obstacles,
    workspace,
    lookaheadDistM,
    maxSpeedMps,
    robotRadiusM,
    manualInput,
  } = params;

  let targetV = 0;
  let targetOmega = 0;
  let status = state.status;
  let nextIdx = state.targetWpIdx;
  let lookaheadPoint = state.lookaheadPoint;

  if (manualInput && (Math.abs(manualInput.v) > 0.001 || Math.abs(manualInput.omega) > 0.001)) {
    targetV = manualInput.v;
    targetOmega = manualInput.omega;
    status = 'FOLLOWING';
  } else if (path.length >= 2 && state.status !== 'COMPLETED' && state.status !== 'COLLISION_STOP') {
    const goal = path[path.length - 1];
    const distToGoal = Math.hypot(goal.x - state.x, goal.y - state.y);

    if (
      distToGoal < 0.09 &&
      (path.length <= 10 || state.targetWpIdx >= Math.max(0, path.length - 10))
    ) {
      return {
        ...state,
        v: 0,
        omega: 0,
        vLeft: 0,
        vRight: 0,
        pwmLeft: 0,
        pwmRight: 0,
        status: 'COMPLETED',
        lookaheadPoint: goal,
      };
    }

    const la = findLookaheadPoint(
      state.x,
      state.y,
      path,
      state.targetWpIdx,
      lookaheadDistM
    );
    lookaheadPoint = la.point;
    nextIdx = la.nextIdx;

    const dx = la.point.x - state.x;
    const dy = la.point.y - state.y;
    const distLa = Math.max(Math.hypot(dx, dy), 1e-4);

    // Transform lookahead point into robot frame
    const cosT = Math.cos(state.theta);
    const sinT = Math.sin(state.theta);
    const localX = cosT * dx + sinT * dy;
    const localY = -sinT * dx + cosT * dy;

    const headingErr = normalizeAngle(Math.atan2(dy, dx) - state.theta);

    // If robot is facing far away from initial path direction, pivot smoothly in place first
    if (Math.abs(headingErr) > Math.PI * 0.42 && localX < 0.05) {
      targetV = 0.08;
      targetOmega = Math.sign(headingErr) * 2.4;
    } else {
      const curvature = (2 * localY) / (distLa * distLa);
      const goalBrake = distToGoal < 0.35 ? Math.max(0.28, distToGoal / 0.35) : 1.0;
      const turnBrake = 1 / (1 + 1.4 * Math.abs(curvature));
      targetV = maxSpeedMps * goalBrake * turnBrake;
      targetOmega = Math.max(-3.2, Math.min(3.2, targetV * curvature));
    }
    status = 'FOLLOWING';
  }

  // Smooth velocity ramping (DC motor inertia)
  const accelV = 2.2;
  const accelW = 8.0;
  const dv = Math.max(-accelV * dt, Math.min(accelV * dt, targetV - state.v));
  const dw = Math.max(-accelW * dt, Math.min(accelW * dt, targetOmega - state.omega));
  const v = state.v + dv;
  const omega = state.omega + dw;

  const newTheta = normalizeAngle(state.theta + omega * dt);
  const midTheta = state.theta + 0.5 * omega * dt;
  const newX = Math.max(
    robotRadiusM,
    Math.min(workspace.widthM - robotRadiusM, state.x + v * Math.cos(midTheta) * dt)
  );
  const newY = Math.max(
    robotRadiusM,
    Math.min(workspace.heightM - robotRadiusM, state.y + v * Math.sin(midTheta) * dt)
  );

  // Check collision against obstacles
  let collided = false;
  for (const obs of obstacles) {
    if (pointInsideObstacle(newX, newY, obs, robotRadiusM * 0.92)) {
      collided = true;
      break;
    }
  }

  const minObsDist = minDistanceToObstacles(newX, newY, obstacles, robotRadiusM);
  if (!collided && minObsDist < 0.14 && status === 'FOLLOWING') {
    status = 'AVOIDING';
  }

  if (collided && !manualInput) {
    return {
      ...state,
      v: 0,
      omega: 0,
      vLeft: 0,
      vRight: 0,
      pwmLeft: 0,
      pwmRight: 0,
      status: 'COLLISION_STOP',
      minObstacleDistM: Math.max(0, minObsDist),
    };
  }

  const finalX = collided ? state.x : newX;
  const finalY = collided ? state.y : newY;
  const stepDist = Math.hypot(finalX - state.x, finalY - state.y);

  const vLeft = v - (omega * ROBOT_WHEELBASE_M) / 2;
  const vRight = v + (omega * ROBOT_WHEELBASE_M) / 2;
  const wheelLeftAngle = state.wheelLeftAngle + (vLeft / ROBOT_WHEEL_RADIUS_M) * dt;
  const wheelRightAngle = state.wheelRightAngle + (vRight / ROBOT_WHEEL_RADIUS_M) * dt;

  const pwmScale = 255 / Math.max(maxSpeedMps, 0.3);
  const pwmLeft = Math.round(Math.max(-255, Math.min(255, vLeft * pwmScale)));
  const pwmRight = Math.round(Math.max(-255, Math.min(255, vRight * pwmScale)));

  const lastTrail = state.trail[state.trail.length - 1];
  const shouldAppendTrail =
    !lastTrail || Math.hypot(finalX - lastTrail.x, finalY - lastTrail.y) >= 0.025;

  return {
    x: finalX,
    y: finalY,
    theta: newTheta,
    v,
    omega,
    vLeft,
    vRight,
    wheelLeftAngle,
    wheelRightAngle,
    pwmLeft,
    pwmRight,
    status,
    targetWpIdx: nextIdx,
    lookaheadPoint,
    trail: shouldAppendTrail
      ? [...state.trail, { x: finalX, y: finalY }]
      : state.trail,
    elapsedSec: state.elapsedSec + (status === 'FOLLOWING' || status === 'AVOIDING' ? dt : 0),
    distanceTraveled: state.distanceTraveled + stepDist,
    minObstacleDistM: minObsDist,
  };
}
