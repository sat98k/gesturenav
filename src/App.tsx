import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Bot,
  Compass,
  Video,
} from 'lucide-react';
import { EvaluationPage } from './components/EvaluationPage';
import { GuidePage } from './components/GuidePage';
import { SimulationPage } from './components/SimulationPage';
import { StudioPage } from './components/StudioPage';
import type { WebcamSampleTelemetry } from './components/WebcamTracker';
import {
  applyHomography,
  computeHomography,
  DEFAULT_CALIBRATION_QUAD,
} from './core/homography';
import {
  generateGroundTruthShape,
  OBSTACLE_PRESETS,
} from './core/metrics';
import { planRobotPath } from './core/planner';
import { rotatePathAroundCentroid, simplifyRDP } from './core/rdp';
import {
  createInitialRobotState,
  stepRobot,
} from './core/robotController';
import type {
  AppPage,
  Obstacle,
  PipelineParams,
  Point2D,
  RobotState,
  ShapePresetId,
  TrialRecord,
  WorkspaceConfig,
} from './types/gesturenav';

const WORKSPACE: WorkspaceConfig = {
  widthM: 4.0,
  heightM: 3.0,
};

export function App() {
  const [page, setPage] = useState<AppPage>('studio');

  const [calibrationQuad, setCalibrationQuad] = useState<
    [Point2D, Point2D, Point2D, Point2D]
  >(DEFAULT_CALIBRATION_QUAD);

  const [params, setParams] = useState<PipelineParams>({
    smoothingEnabled: true,
    oneEuroMinCutoff: 1.2,
    oneEuroBeta: 0.08,
    rdpEpsilonM: 0.05,
    plannerMode: 'astar',
    lookaheadDistM: 0.32,
    maxSpeedMps: 0.75,
    robotRadiusM: 0.16,
    safetyMarginM: 0.06,
  });

  const [obstacles, setObstacles] = useState<Obstacle[]>(
    OBSTACLE_PRESETS.slalom.obstacles
  );
  const [activeShapePreset, setActiveShapePreset] =
    useState<ShapePresetId>('freehand');

  // Camera & world paths
  const [cameraStrokeNorm, setCameraStrokeNorm] = useState<Point2D[]>([]);
  const [rawPathWorld, setRawPathWorld] = useState<Point2D[]>([]);
  const [smoothedPathWorld, setSmoothedPathWorld] = useState<Point2D[]>([]);
  const [drawingTimeSec, setDrawingTimeSec] = useState(0);
  const drawStartTsRef = useRef<number | null>(null);
  const rotateSnapshotRef = useRef<{
    rawWorld: Point2D[];
    smoothedWorld: Point2D[];
    camNorm: Point2D[];
  } | null>(null);

  const [telemetry, setTelemetry] = useState<WebcamSampleTelemetry>({
    frameId: 0,
    rawNorm: null,
    smoothedNorm: null,
    gesture: 'IDLE',
    rawGesture: 'IDLE',
    holdProgress: 0,
    fps: 0,
    handDetected: false,
  });

  // Simulation & robot state
  const [liveAutoChase, setLiveAutoChase] = useState(false);
  const [robot, setRobot] = useState<RobotState>(() =>
    createInitialRobotState(0.55, 1.5, 0)
  );
  const robotRef = useRef(robot);
  robotRef.current = robot;
  const chaseAnchorRef = useRef<Point2D | null>(null);
  const [isSimRunning, setIsSimRunning] = useState(false);
  const [simSpeed, setSimSpeed] = useState(1);
  const manualInputRef = useRef<{ v: number; omega: number } | null>(null);
  const [trials, setTrials] = useState<TrialRecord[]>([]);

  // 4-point projective homography matrix H
  const homographyH = useMemo(() => {
    const dst: [Point2D, Point2D, Point2D, Point2D] = [
      { x: 0, y: 0 },
      { x: WORKSPACE.widthM, y: 0 },
      { x: WORKSPACE.widthM, y: WORKSPACE.heightM },
      { x: 0, y: WORKSPACE.heightM },
    ];
    return computeHomography(calibrationQuad, dst);
  }, [calibrationQuad]);

  const activeSourcePath = params.smoothingEnabled
    ? smoothedPathWorld
    : rawPathWorld;

  const waypointsWorld = useMemo(
    () => simplifyRDP(activeSourcePath, params.rdpEpsilonM),
    [activeSourcePath, params.rdpEpsilonM]
  );

  const plannerWaypoints = useMemo(() => {
    if (!liveAutoChase || !chaseAnchorRef.current || waypointsWorld.length === 0) {
      return waypointsWorld;
    }
    const anchor = chaseAnchorRef.current;
    const first = waypointsWorld[0];
    if (Math.hypot(anchor.x - first.x, anchor.y - first.y) > 0.25) {
      return [anchor, ...waypointsWorld];
    }
    return waypointsWorld;
  }, [liveAutoChase, waypointsWorld]);

  const planResult = useMemo(
    () =>
      planRobotPath(
        plannerWaypoints,
        WORKSPACE,
        obstacles,
        params.plannerMode,
        params.robotRadiusM + params.safetyMarginM
      ),
    [
      plannerWaypoints,
      obstacles,
      params.plannerMode,
      params.robotRadiusM,
      params.safetyMarginM,
    ]
  );

  const groundTruthWorld = useMemo(() => {
    if (activeShapePreset === 'freehand') return [];
    return generateGroundTruthShape(activeShapePreset, WORKSPACE);
  }, [activeShapePreset]);

  // Append stroke point from Webcam / Mouse Draw
  const handleStrokePoint = useCallback(
    (smoothedNorm: Point2D, rawNorm: Point2D) => {
      const worldSmoothed = applyHomography(homographyH, smoothedNorm, WORKSPACE);
      const worldRaw = applyHomography(homographyH, rawNorm, WORKSPACE);

      const now = performance.now();
      if (drawStartTsRef.current === null) {
        drawStartTsRef.current = now;
      }
      setDrawingTimeSec((now - drawStartTsRef.current) / 1000);

      setSmoothedPathWorld((prev) => {
        if (prev.length === 0) {
          chaseAnchorRef.current = {
            x: robotRef.current.x,
            y: robotRef.current.y,
          };
        }
        const last = prev[prev.length - 1];
        if (last && Math.hypot(worldSmoothed.x - last.x, worldSmoothed.y - last.y) < 0.02) {
          return prev;
        }
        setCameraStrokeNorm((cPrev) => [...cPrev, smoothedNorm]);
        setRawPathWorld((rPrev) => [...rPrev, worldRaw]);
        return [...prev, worldSmoothed];
      });
    },
    [homographyH]
  );

  const handleClearStroke = useCallback(() => {
    setCameraStrokeNorm([]);
    setRawPathWorld([]);
    setSmoothedPathWorld([]);
    setDrawingTimeSec(0);
    drawStartTsRef.current = null;
    rotateSnapshotRef.current = null;
    chaseAnchorRef.current = null;
    setIsSimRunning(false);
    setRobot((prev) => createInitialRobotState(prev.x, prev.y, prev.theta));
  }, []);

  const handleRotateStart = useCallback(() => {
    chaseAnchorRef.current = null;
    rotateSnapshotRef.current = {
      rawWorld: rawPathWorld.slice(),
      smoothedWorld: smoothedPathWorld.slice(),
      camNorm: cameraStrokeNorm.slice(),
    };
  }, [rawPathWorld, smoothedPathWorld, cameraStrokeNorm]);

  const handleRotateAngle = useCallback((deltaRad: number) => {
    const snap = rotateSnapshotRef.current;
    if (!snap || snap.smoothedWorld.length < 2) return;
    setRawPathWorld(rotatePathAroundCentroid(snap.rawWorld, deltaRad, WORKSPACE));
    setSmoothedPathWorld(
      rotatePathAroundCentroid(snap.smoothedWorld, deltaRad, WORKSPACE)
    );
    if (snap.camNorm.length >= 2) {
      setCameraStrokeNorm(
        rotatePathAroundCentroid(
          snap.camNorm,
          deltaRad,
          { widthM: 1, heightM: 1 },
          16 / 9
        )
      );
    }
  }, []);

  const handleRotateEnd = useCallback(() => {
    rotateSnapshotRef.current = null;
  }, []);

  const handleExecutePath = useCallback(() => {
    const path = planResult.plannedPath;
    if (path.length < 2) return;
    const p0 = path[0];
    const p1 = path[1];
    const initTheta = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    const fresh = createInitialRobotState(p0.x, p0.y, initTheta);
    fresh.status = 'FOLLOWING';
    setRobot(fresh);
    setIsSimRunning(true);
  }, [planResult.plannedPath]);

  const handleResetRobot = useCallback(() => {
    setIsSimRunning(false);
    if (planResult.plannedPath.length >= 2) {
      const p0 = planResult.plannedPath[0];
      const p1 = planResult.plannedPath[1];
      setRobot(
        createInitialRobotState(
          p0.x,
          p0.y,
          Math.atan2(p1.y - p0.y, p1.x - p0.x)
        )
      );
    } else {
      setRobot(createInitialRobotState(0.55, 1.5, 0));
    }
  }, [planResult.plannedPath]);

  const handleLoadShapePreset = useCallback((shape: ShapePresetId) => {
    setActiveShapePreset(shape);
    chaseAnchorRef.current = null;
    if (shape === 'freehand') return;
    const pts = generateGroundTruthShape(shape, WORKSPACE);
    setCameraStrokeNorm([]);
    setRawPathWorld(pts);
    setSmoothedPathWorld(pts);
    setDrawingTimeSec(0);
    drawStartTsRef.current = null;
    if (pts.length >= 2) {
      const initTheta = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      setRobot(createInitialRobotState(pts[0].x, pts[0].y, initTheta));
      setIsSimRunning(false);
    }
  }, []);

  // Direct drawing on simulation arena floor
  const handleArenaDrawStart = useCallback(
    (pt: Point2D) => {
      setActiveShapePreset('freehand');
      setCameraStrokeNorm([]);
      chaseAnchorRef.current = {
        x: robotRef.current.x,
        y: robotRef.current.y,
      };
      drawStartTsRef.current = performance.now();
      setDrawingTimeSec(0);
      setRawPathWorld([pt]);
      setSmoothedPathWorld([pt]);
      if (!liveAutoChase) {
        setIsSimRunning(false);
      }
    },
    [liveAutoChase]
  );

  const handleArenaDrawMove = useCallback((pt: Point2D) => {
    if (drawStartTsRef.current !== null) {
      setDrawingTimeSec((performance.now() - drawStartTsRef.current) / 1000);
    }
    setSmoothedPathWorld((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.025) {
        return prev;
      }
      setRawPathWorld((rPrev) => [...rPrev, pt]);
      return [...prev, pt];
    });
  }, []);

  const handleArenaDrawEnd = useCallback(() => {
    drawStartTsRef.current = null;
  }, []);

  const handleManualTeleop = useCallback((v: number, omega: number) => {
    if (Math.abs(v) < 0.001 && Math.abs(omega) < 0.001) {
      manualInputRef.current = null;
    } else {
      manualInputRef.current = { v, omega };
      setIsSimRunning(true);
    }
  }, []);

  // Live Auto-Chase: automatically chase updated/drawn/rotated path from current robot pose
  useEffect(() => {
    if (!liveAutoChase) return;
    const path = planResult.plannedPath;
    if (path.length < 2) return;

    const cur = robotRef.current;
    const goal = path[path.length - 1];
    const distToGoal = Math.hypot(goal.x - cur.x, goal.y - cur.y);
    if (distToGoal < 0.12) return;

    let bestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < path.length; i++) {
      const d = Math.hypot(path[i].x - cur.x, path[i].y - cur.y);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }

    setRobot((prev) => ({
      ...prev,
      status: 'FOLLOWING',
      targetWpIdx: bestIdx,
    }));
    setIsSimRunning(true);
  }, [liveAutoChase, planResult.plannedPath]);

  // Main 60Hz robot physics & Pure-Pursuit simulation loop
  useEffect(() => {
    if (!isSimRunning && !manualInputRef.current) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const dt = rawDt * simSpeed;

      setRobot((prev) => {
        const next = stepRobot(prev, {
          dt,
          path: planResult.plannedPath,
          obstacles,
          workspace: WORKSPACE,
          lookaheadDistM: params.lookaheadDistM,
          maxSpeedMps: params.maxSpeedMps,
          robotRadiusM: params.robotRadiusM,
          manualInput: manualInputRef.current,
        });
        if (
          !manualInputRef.current &&
          (next.status === 'COMPLETED' || next.status === 'COLLISION_STOP')
        ) {
          setIsSimRunning(false);
        }
        return next;
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isSimRunning,
    simSpeed,
    planResult.plannedPath,
    obstacles,
    params.lookaheadDistM,
    params.maxSpeedMps,
    params.robotRadiusM,
  ]);

  const navTabs: { id: AppPage; label: string; icon: React.ReactNode }[] = [
    { id: 'studio', label: 'Live Studio', icon: <Video className="w-4 h-4" /> },
    {
      id: 'simulation',
      label: 'Simulation',
      icon: <Compass className="w-4 h-4" />,
    },
    {
      id: 'evaluation',
      label: 'Evaluation',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    { id: 'guide', label: 'User Guide', icon: <BookOpen className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Brand + GestureNav Motif */}
          <div className="flex items-center gap-3">
            <div className="relative w-9 h-9 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
              <div className="w-4 h-3 border-2 border-rose-500 rounded-sm absolute top-1.5 left-1.5" />
              <div className="w-4 h-4 border-2 border-blue-600 rounded-sm absolute top-2.5 left-2.5" />
              <div className="w-3 h-3 border-2 border-emerald-600 rounded-sm absolute bottom-1.5 left-1.5" />
              <div className="w-3 h-2.5 border-2 border-amber-500 rounded-sm absolute right-1.5 top-3.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900">
                  GestureNav
                </h1>
                <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-teal-50 border border-teal-200 text-teal-700">
                  Software Edition
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Markerless Fingertip Path Definition &amp; Robot Simulator
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <nav className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
            {navTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPage(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                  page === tab.id
                    ? 'bg-white text-teal-700 shadow-sm border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </nav>

          {/* Live Robot Pill */}
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium">
            <Bot className="w-4 h-4 text-teal-600" />
            <span className="text-slate-500">Robot:</span>
            <span
              className={
                robot.status === 'COMPLETED'
                  ? 'text-blue-700 font-semibold'
                  : robot.status === 'COLLISION_STOP'
                  ? 'text-rose-600 font-semibold'
                  : robot.status === 'FOLLOWING'
                  ? 'text-emerald-700 font-semibold'
                  : 'text-slate-700 font-semibold'
              }
            >
              {robot.status}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4 sm:p-6">
        {page === 'studio' && (
          <StudioPage
            workspace={WORKSPACE}
            robot={robot}
            obstacles={obstacles}
            calibrationQuad={calibrationQuad}
            onCalibrationChange={setCalibrationQuad}
            onResetCalibration={() => setCalibrationQuad(DEFAULT_CALIBRATION_QUAD)}
            cameraStrokeNorm={cameraStrokeNorm}
            rawPathWorld={rawPathWorld}
            smoothedPathWorld={smoothedPathWorld}
            waypointsWorld={waypointsWorld}
            plannedPathWorld={planResult.plannedPath}
            groundTruthWorld={groundTruthWorld}
            occupancyGrid={planResult.grid}
            params={params}
            onUpdateParams={(patch) => setParams((p) => ({ ...p, ...patch }))}
            onStrokePoint={handleStrokePoint}
            onRotateStart={handleRotateStart}
            onRotateAngle={handleRotateAngle}
            onRotateEnd={handleRotateEnd}
            onClearStroke={handleClearStroke}
            onConfirmExecute={handleExecutePath}
            liveAutoChase={liveAutoChase}
            onToggleLiveAutoChase={() => setLiveAutoChase((v) => !v)}
            telemetry={telemetry}
            onTelemetry={setTelemetry}
            drawingTimeSec={drawingTimeSec}
            onGoToSimulation={() => setPage('simulation')}
          />
        )}

        {page === 'simulation' && (
          <SimulationPage
            workspace={WORKSPACE}
            robot={robot}
            isSimRunning={isSimRunning}
            liveAutoChase={liveAutoChase}
            onToggleLiveAutoChase={() => setLiveAutoChase((v) => !v)}
            simSpeed={simSpeed}
            onToggleSim={() => setIsSimRunning((r) => !r)}
            onResetRobot={handleResetRobot}
            onChangeSimSpeed={setSimSpeed}
            onLoadShapePreset={handleLoadShapePreset}
            activeShapePreset={activeShapePreset}
            obstacles={obstacles}
            onSetObstacles={setObstacles}
            rawPathWorld={rawPathWorld}
            smoothedPathWorld={smoothedPathWorld}
            waypointsWorld={waypointsWorld}
            plannedPathWorld={planResult.plannedPath}
            groundTruthWorld={groundTruthWorld}
            occupancyGrid={planResult.grid}
            params={params}
            onUpdateParams={(patch) => setParams((p) => ({ ...p, ...patch }))}
            onPlaceRobot={(x, y) => {
              setIsSimRunning(false);
              setRobot(createInitialRobotState(x, y, 0));
            }}
            onArenaDrawStart={handleArenaDrawStart}
            onArenaDrawMove={handleArenaDrawMove}
            onArenaDrawEnd={handleArenaDrawEnd}
            onClearPath={handleClearStroke}
            onExecutePath={handleExecutePath}
            onManualTeleop={handleManualTeleop}
            planningStats={{
              exploredNodes: planResult.exploredNodes,
              planningTimeMs: planResult.planningTimeMs,
            }}
          />
        )}

        {page === 'evaluation' && (
          <EvaluationPage
            robot={robot}
            rawPathWorld={rawPathWorld}
            waypointsWorld={waypointsWorld}
            plannedPathWorld={planResult.plannedPath}
            groundTruthWorld={groundTruthWorld}
            activeShapePreset={activeShapePreset}
            params={params}
            drawingTimeSec={drawingTimeSec}
            trials={trials}
            onSaveTrial={(t) => setTrials((prev) => [t, ...prev])}
            onClearTrials={() => setTrials([])}
          />
        )}

        {page === 'guide' && <GuidePage />}
      </main>
    </div>
  );
}

export default App;
