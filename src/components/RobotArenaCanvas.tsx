import React, { useEffect, useRef, useState } from 'react';
import type { OccupancyGrid } from '../core/planner';
import {
  ROBOT_BODY_LENGTH_M,
  ROBOT_BODY_WIDTH_M,
  ROBOT_WHEELBASE_M,
} from '../core/robotController';
import type {
  Obstacle,
  Point2D,
  RobotState,
  WorkspaceConfig,
} from '../types/gesturenav';

export interface ArenaLayers {
  showGrid: boolean;
  showInflation: boolean;
  showRawStroke: boolean;
  showSmoothedStroke: boolean;
  showWaypoints: boolean;
  showPlannedPath: boolean;
  showRobotTrail: boolean;
  showLookahead: boolean;
  showGroundTruth: boolean;
}

interface RobotArenaCanvasProps {
  workspace: WorkspaceConfig;
  robot: RobotState;
  obstacles: Obstacle[];
  rawPathWorld: Point2D[];
  smoothedPathWorld: Point2D[];
  waypointsWorld: Point2D[];
  plannedPathWorld: Point2D[];
  groundTruthWorld: Point2D[];
  occupancyGrid: OccupancyGrid | null;
  lookaheadDistM: number;
  robotRadiusM: number;
  safetyMarginM: number;
  layers: ArenaLayers;
  interactiveMode?: 'view' | 'edit_obstacles' | 'draw_path' | 'place_robot';
  selectedObstacleId?: string | null;
  onSelectObstacle?: (id: string | null) => void;
  onMoveObstacle?: (id: string, x: number, y: number) => void;
  onPlaceRobot?: (x: number, y: number) => void;
  onArenaDrawStart?: (pt: Point2D) => void;
  onArenaDrawMove?: (pt: Point2D) => void;
  onArenaDrawEnd?: () => void;
  className?: string;
}

export const RobotArenaCanvas: React.FC<RobotArenaCanvasProps> = ({
  workspace,
  robot,
  obstacles,
  rawPathWorld,
  smoothedPathWorld,
  waypointsWorld,
  plannedPathWorld,
  groundTruthWorld,
  occupancyGrid,
  lookaheadDistM,
  robotRadiusM,
  safetyMarginM,
  layers,
  interactiveMode = 'view',
  selectedObstacleId = null,
  onSelectObstacle,
  onMoveObstacle,
  onPlaceRobot,
  onArenaDrawStart,
  onArenaDrawMove,
  onArenaDrawEnd,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draggingObsId, setDraggingObsId] = useState<string | null>(null);
  const isDrawingRef = useRef(false);

  // Compute metric <-> pixel transform helpers
  const getLayout = (w: number, h: number) => {
    const pad = 28;
    const availW = Math.max(100, w - pad * 2);
    const availH = Math.max(100, h - pad * 2);
    const scale = Math.min(availW / workspace.widthM, availH / workspace.heightM);
    const arenaW = workspace.widthM * scale;
    const arenaH = workspace.heightM * scale;
    const originX = (w - arenaW) / 2;
    const originY = (h - arenaH) / 2;
    return { scale, originX, originY, arenaW, arenaH };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = container.getBoundingClientRect();
    const cssW = Math.max(320, Math.round(rect.width));
    const cssH = Math.max(240, Math.round(rect.height));

    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, cssW, cssH);

    const { scale, originX, originY, arenaW, arenaH } = getLayout(cssW, cssH);
    const toPx = (pt: Point2D) => ({
      x: originX + pt.x * scale,
      y: originY + pt.y * scale,
    });

    // Arena floor
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(originX, originY, arenaW, arenaH);

    // 1. Occupancy grid inflation overlay
    if (layers.showInflation && occupancyGrid) {
      ctx.save();
      ctx.fillStyle = 'rgba(225, 29, 72, 0.08)';
      const cellPx = occupancyGrid.resolutionM * scale;
      for (let r = 0; r < occupancyGrid.rows; r++) {
        for (let c = 0; c < occupancyGrid.cols; c++) {
          if (occupancyGrid.blocked[r * occupancyGrid.cols + c] === 1) {
            ctx.fillRect(
              originX + c * cellPx,
              originY + r * cellPx,
              cellPx + 0.5,
              cellPx + 0.5
            );
          }
        }
      }
      ctx.restore();
    }

    // 2. Metric grid
    if (layers.showGrid) {
      ctx.save();
      const minorStep = 0.25;
      for (let x = 0; x <= workspace.widthM + 1e-4; x += minorStep) {
        const px = originX + x * scale;
        const isMajor = Math.abs(x - Math.round(x * 2) / 2) < 1e-4;
        ctx.beginPath();
        ctx.moveTo(px, originY);
        ctx.lineTo(px, originY + arenaH);
        ctx.strokeStyle = isMajor ? '#cbd5e1' : '#e2e8f0';
        ctx.lineWidth = isMajor ? 1 : 0.6;
        ctx.stroke();

        if (Math.abs(x - Math.round(x)) < 1e-4) {
          ctx.fillStyle = '#64748b';
          ctx.font = '500 10px JetBrains Mono, monospace';
          ctx.fillText(`${x.toFixed(0)}m`, px - 6, originY - 8);
        }
      }

      for (let y = 0; y <= workspace.heightM + 1e-4; y += minorStep) {
        const py = originY + y * scale;
        const isMajor = Math.abs(y - Math.round(y * 2) / 2) < 1e-4;
        ctx.beginPath();
        ctx.moveTo(originX, py);
        ctx.lineTo(originX + arenaW, py);
        ctx.strokeStyle = isMajor ? '#cbd5e1' : '#e2e8f0';
        ctx.lineWidth = isMajor ? 1 : 0.6;
        ctx.stroke();

        if (Math.abs(y - Math.round(y)) < 1e-4) {
          ctx.fillStyle = '#64748b';
          ctx.font = '500 10px JetBrains Mono, monospace';
          ctx.fillText(`${y.toFixed(0)}m`, originX - 24, py + 3);
        }
      }
      ctx.restore();
    }

    // Arena outer border
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(originX, originY, arenaW, arenaH);

    // 3. Ground-truth shape template (if enabled)
    if (layers.showGroundTruth && groundTruthWorld.length > 1) {
      ctx.save();
      ctx.beginPath();
      groundTruthWorld.forEach((pt, idx) => {
        const p = toPx(pt);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle = 'rgba(124, 58, 237, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Obstacles + safety halo
    obstacles.forEach((obs) => {
      const c = toPx({ x: obs.x, y: obs.y });
      const isSelected = obs.id === selectedObstacleId;
      const inflation = robotRadiusM + safetyMarginM;

      ctx.save();
      if (obs.shape === 'circle') {
        const rPx = (obs.r ?? 0.2) * scale;
        const infPx = ((obs.r ?? 0.2) + inflation) * scale;

        // Safety boundary ring
        ctx.beginPath();
        ctx.arc(c.x, c.y, infPx, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(225, 29, 72, 0.35)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);

        // Body
        ctx.beginPath();
        ctx.arc(c.x, c.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe4e6';
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#0284c7' : '#e11d48';
        ctx.lineWidth = isSelected ? 2.5 : 1.8;
        ctx.stroke();

        // Inner ring detail
        ctx.beginPath();
        ctx.arc(c.x, c.y, rPx * 0.6, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(225, 29, 72, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        const wPx = (obs.w ?? 0.4) * scale;
        const hPx = (obs.h ?? 0.4) * scale;
        const infPx = inflation * scale;

        ctx.strokeStyle = 'rgba(225, 29, 72, 0.35)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.strokeRect(
          c.x - wPx / 2 - infPx,
          c.y - hPx / 2 - infPx,
          wPx + infPx * 2,
          hPx + infPx * 2
        );
        ctx.setLineDash([]);

        ctx.fillStyle = '#ffe4e6';
        ctx.fillRect(c.x - wPx / 2, c.y - hPx / 2, wPx, hPx);
        ctx.strokeStyle = isSelected ? '#0284c7' : '#e11d48';
        ctx.lineWidth = isSelected ? 2.5 : 1.8;
        ctx.strokeRect(c.x - wPx / 2, c.y - hPx / 2, wPx, hPx);
      }

      if (obs.label) {
        ctx.fillStyle = '#9f1239';
        ctx.font = '600 10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(obs.label, c.x, c.y + 3);
      }
      ctx.restore();
    });

    // Helper for drawing paths
    const drawPolyline = (
      pts: Point2D[],
      color: string,
      width: number,
      dash: number[] = []
    ) => {
      if (pts.length < 2) return;
      ctx.save();
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const p = toPx(pt);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.restore();
    };

    // 5. Raw fingertip stroke (world)
    if (layers.showRawStroke) {
      drawPolyline(rawPathWorld, 'rgba(234, 88, 12, 0.55)', 1.5, [3, 3]);
    }

    // 6. 1€ smoothed stroke (world)
    if (layers.showSmoothedStroke) {
      drawPolyline(smoothedPathWorld, 'rgba(5, 150, 105, 0.7)', 2.4);
    }

    // 7. A* / Dijkstra planned path
    if (layers.showPlannedPath) {
      drawPolyline(plannedPathWorld, '#0284c7', 3);
    }

    // 8. Robot executed trail
    if (layers.showRobotTrail) {
      drawPolyline(robot.trail, '#d97706', 2.8);
    }

    // 9. RDP waypoints
    if (layers.showWaypoints && waypointsWorld.length > 0) {
      ctx.save();
      waypointsWorld.forEach((wp, idx) => {
        const p = toPx(wp);
        const isStart = idx === 0;
        const isEnd = idx === waypointsWorld.length - 1;

        ctx.beginPath();
        if (isStart || isEnd) {
          ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
          ctx.fillStyle = isStart ? '#059669' : '#e11d48';
        } else {
          ctx.moveTo(p.x, p.y - 4.5);
          ctx.lineTo(p.x + 4.5, p.y);
          ctx.lineTo(p.x, p.y + 4.5);
          ctx.lineTo(p.x - 4.5, p.y);
          ctx.closePath();
          ctx.fillStyle = '#0d9488';
        }
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (isStart || isEnd || waypointsWorld.length <= 22) {
          ctx.fillStyle = '#334155';
          ctx.font = '600 9px JetBrains Mono, monospace';
          ctx.fillText(isStart ? 'START' : isEnd ? 'GOAL' : `W${idx}`, p.x + 7, p.y - 6);
        }
      });
      ctx.restore();
    }

    // 10. Pure-Pursuit Lookahead circle & carrot
    const robotPx = toPx({ x: robot.x, y: robot.y });
    if (layers.showLookahead && robot.lookaheadPoint) {
      const laPx = toPx(robot.lookaheadPoint);
      ctx.save();
      ctx.beginPath();
      ctx.arc(robotPx.x, robotPx.y, lookaheadDistM * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(2, 132, 199, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(robotPx.x, robotPx.y);
      ctx.lineTo(laPx.x, laPx.y);
      ctx.strokeStyle = 'rgba(2, 132, 199, 0.75)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(laPx.x, laPx.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#0284c7';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // 11. Articulated 2-Wheel Differential-Drive Robot (with caster, ESP32, LiDAR cone)
    ctx.save();
    ctx.translate(robotPx.x, robotPx.y);
    ctx.rotate(robot.theta);

    const bodyLen = ROBOT_BODY_LENGTH_M * scale;
    const bodyWid = ROBOT_BODY_WIDTH_M * scale;
    const halfL = bodyLen / 2;
    const halfW = bodyWid / 2;
    const wheelOffsetY = (ROBOT_WHEELBASE_M / 2) * scale;
    const wheelW = 0.08 * scale;
    const wheelH = 0.032 * scale;

    // Front ultrasonic / obstacle sensor cone
    const coneLen = 0.48 * scale;
    const coneGrad = ctx.createRadialGradient(halfL * 0.7, 0, 2, halfL * 0.7, 0, coneLen);
    const sensorWarning = robot.minObstacleDistM < 0.35;
    coneGrad.addColorStop(
      0,
      sensorWarning ? 'rgba(245, 158, 11, 0.28)' : 'rgba(34, 211, 238, 0.2)'
    );
    coneGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(halfL * 0.7, 0);
    ctx.arc(halfL * 0.7, 0, coneLen, -0.42, 0.42);
    ctx.closePath();
    ctx.fill();

    // Rear caster wheel
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(-halfL * 0.78, 0, Math.max(3, 0.022 * scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Helper to draw a spinning DC drive wheel with tread stripes
    const drawWheel = (wy: number, spinAngle: number, speedMps: number) => {
      ctx.save();
      ctx.translate(0.02 * scale, wy);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle =
        Math.abs(speedMps) > 0.02 ? '#38bdf8' : '#64748b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-wheelW / 2, -wheelH / 2, wheelW, wheelH, 3);
      ctx.fill();
      ctx.stroke();

      // Animated tire tread notches driven by wheelLeftAngle / wheelRightAngle
      const phase = ((spinAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const offsetFrac = (phase / (Math.PI * 2)) * (wheelW * 0.35);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      for (let tx = -wheelW * 0.35 + offsetFrac; tx <= wheelW * 0.35; tx += wheelW * 0.35) {
        ctx.beginPath();
        ctx.moveTo(tx, -wheelH * 0.42);
        ctx.lineTo(tx, wheelH * 0.42);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawWheel(-wheelOffsetY, robot.wheelLeftAngle, robot.vLeft);
    drawWheel(wheelOffsetY, robot.wheelRightAngle, robot.vRight);

    // Main Robot Chassis (rounded differential-drive rover)
    ctx.fillStyle = '#334155';
    ctx.strokeStyle =
      robot.status === 'COLLISION_STOP'
        ? '#e11d48'
        : robot.status === 'COMPLETED'
        ? '#0284c7'
        : robot.status === 'AVOIDING'
        ? '#d97706'
        : '#059669';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-halfL, -halfW, bodyLen, bodyWid, bodyWid * 0.28);
    ctx.fill();
    ctx.stroke();

    // Inner ESP32 / L298N deck silhouette
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-halfL * 0.45, -halfW * 0.45, bodyLen * 0.48, bodyWid * 0.9, 3);
    ctx.fill();
    ctx.stroke();

    // Status LED ring + forward heading chevron
    const ledColor =
      robot.status === 'COLLISION_STOP'
        ? '#f43f5e'
        : robot.status === 'COMPLETED'
        ? '#38bdf8'
        : robot.status === 'AVOIDING'
        ? '#fbbf24'
        : robot.status === 'FOLLOWING'
        ? '#34d399'
        : '#94a3b8';
    ctx.beginPath();
    ctx.arc(-halfL * 0.05, 0, Math.max(3, 0.028 * scale), 0, Math.PI * 2);
    ctx.fillStyle = ledColor;
    ctx.fill();

    // Front bumper & heading chevron
    ctx.beginPath();
    ctx.moveTo(halfL * 0.82, 0);
    ctx.lineTo(halfL * 0.42, -halfW * 0.34);
    ctx.lineTo(halfL * 0.42, halfW * 0.34);
    ctx.closePath();
    ctx.fillStyle = '#38bdf8';
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }, [
    workspace,
    robot,
    obstacles,
    rawPathWorld,
    smoothedPathWorld,
    waypointsWorld,
    plannedPathWorld,
    groundTruthWorld,
    occupancyGrid,
    lookaheadDistM,
    robotRadiusM,
    safetyMarginM,
    layers,
    selectedObstacleId,
  ]);

  const clientToWorld = (e: React.PointerEvent<HTMLCanvasElement>): Point2D | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const { scale, originX, originY } = getLayout(rect.width, rect.height);
    const x = (e.clientX - rect.left - originX) / scale;
    const y = (e.clientY - rect.top - originY) / scale;
    return {
      x: Math.max(0.08, Math.min(workspace.widthM - 0.08, x)),
      y: Math.max(0.08, Math.min(workspace.heightM - 0.08, y)),
      t: performance.now(),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientToWorld(e);
    if (!pt) return;

    if (interactiveMode === 'place_robot') {
      onPlaceRobot?.(pt.x, pt.y);
      return;
    }

    if (interactiveMode === 'draw_path') {
      isDrawingRef.current = true;
      onArenaDrawStart?.(pt);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (interactiveMode === 'edit_obstacles') {
      const hit = obstacles.find((obs) => {
        if (obs.shape === 'circle') {
          return Math.hypot(pt.x - obs.x, pt.y - obs.y) <= (obs.r ?? 0.2) + 0.08;
        }
        return (
          Math.abs(pt.x - obs.x) <= (obs.w ?? 0.4) / 2 + 0.06 &&
          Math.abs(pt.y - obs.y) <= (obs.h ?? 0.4) / 2 + 0.06
        );
      });
      if (hit) {
        onSelectObstacle?.(hit.id);
        setDraggingObsId(hit.id);
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        onSelectObstacle?.(null);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientToWorld(e);
    if (!pt) return;

    if (interactiveMode === 'draw_path' && isDrawingRef.current) {
      onArenaDrawMove?.(pt);
      return;
    }

    if (interactiveMode === 'edit_obstacles' && draggingObsId) {
      onMoveObstacle?.(draggingObsId, pt.x, pt.y);
    }
  };

  const handlePointerUp = () => {
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      onArenaDrawEnd?.();
    }
    setDraggingObsId(null);
  };

  const cursorClass =
    interactiveMode === 'draw_path'
      ? 'cursor-crosshair'
      : interactiveMode === 'place_robot'
      ? 'cursor-cell'
      : interactiveMode === 'edit_obstacles'
      ? draggingObsId
        ? 'cursor-grabbing'
        : 'cursor-grab'
      : 'cursor-default';

  return (
    <div ref={containerRef} className={`relative w-full h-full ${className}`}>
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`w-full h-full block rounded-xl ${cursorClass}`}
      />
    </div>
  );
};
