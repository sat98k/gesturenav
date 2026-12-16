import React, { useState } from 'react';
import {
  Activity,
  Bot,
  CirclePlus,
  Compass,
  Eye,
  Gamepad2,
  MapPin,
  Move,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  ShieldAlert,
  Sliders,
  SquarePlus,
  Trash2,
  Zap,
} from 'lucide-react';
import { OBSTACLE_PRESETS } from '../core/metrics';
import type { OccupancyGrid } from '../core/planner';
import type {
  Obstacle,
  PipelineParams,
  Point2D,
  RobotState,
  ShapePresetId,
  WorkspaceConfig,
} from '../types/gesturenav';
import { type ArenaLayers, RobotArenaCanvas } from './RobotArenaCanvas';

interface SimulationPageProps {
  workspace: WorkspaceConfig;
  robot: RobotState;
  isSimRunning: boolean;
  liveAutoChase: boolean;
  onToggleLiveAutoChase: () => void;
  simSpeed: number;
  onToggleSim: () => void;
  onResetRobot: () => void;
  onChangeSimSpeed: (s: number) => void;
  onLoadShapePreset: (shape: ShapePresetId) => void;
  activeShapePreset: ShapePresetId;
  obstacles: Obstacle[];
  onSetObstacles: (obs: Obstacle[]) => void;
  rawPathWorld: Point2D[];
  smoothedPathWorld: Point2D[];
  waypointsWorld: Point2D[];
  plannedPathWorld: Point2D[];
  groundTruthWorld: Point2D[];
  occupancyGrid: OccupancyGrid | null;
  params: PipelineParams;
  onUpdateParams: (patch: Partial<PipelineParams>) => void;
  onPlaceRobot: (x: number, y: number) => void;
  onArenaDrawStart: (pt: Point2D) => void;
  onArenaDrawMove: (pt: Point2D) => void;
  onArenaDrawEnd: () => void;
  onClearPath: () => void;
  onExecutePath: () => void;
  onManualTeleop: (v: number, omega: number) => void;
  planningStats: { exploredNodes: number; planningTimeMs: number };
}

export const SimulationPage: React.FC<SimulationPageProps> = ({
  workspace,
  robot,
  isSimRunning,
  liveAutoChase,
  onToggleLiveAutoChase,
  simSpeed,
  onToggleSim,
  onResetRobot,
  onChangeSimSpeed,
  onLoadShapePreset,
  activeShapePreset,
  obstacles,
  onSetObstacles,
  rawPathWorld,
  smoothedPathWorld,
  waypointsWorld,
  plannedPathWorld,
  groundTruthWorld,
  occupancyGrid,
  params,
  onUpdateParams,
  onPlaceRobot,
  onArenaDrawStart,
  onArenaDrawMove,
  onArenaDrawEnd,
  onClearPath,
  onExecutePath,
  onManualTeleop,
  planningStats,
}) => {
  const [interactiveMode, setInteractiveMode] = useState<
    'view' | 'edit_obstacles' | 'draw_path' | 'place_robot'
  >('edit_obstacles');
  const [selectedObsId, setSelectedObsId] = useState<string | null>(null);
  const [layers, setLayers] = useState<ArenaLayers>({
    showGrid: true,
    showInflation: true,
    showRawStroke: true,
    showSmoothedStroke: true,
    showWaypoints: true,
    showPlannedPath: true,
    showRobotTrail: true,
    showLookahead: true,
    showGroundTruth: true,
  });

  const addObstacle = (shape: 'circle' | 'rect') => {
    const id = `obs-${Date.now()}`;
    const newObs: Obstacle =
      shape === 'circle'
        ? { id, shape: 'circle', x: 2.0, y: 1.5, r: 0.22, label: 'Pillar' }
        : { id, shape: 'rect', x: 2.0, y: 1.5, w: 0.45, h: 0.3, label: 'Block' };
    onSetObstacles([...obstacles, newObs]);
    setSelectedObsId(id);
    setInteractiveMode('edit_obstacles');
  };

  const deleteSelectedObstacle = () => {
    if (!selectedObsId) return;
    onSetObstacles(obstacles.filter((o) => o.id !== selectedObsId));
    setSelectedObsId(null);
  };

  const statusColor =
    robot.status === 'COMPLETED'
      ? 'text-blue-700 bg-blue-50 border-blue-200'
      : robot.status === 'COLLISION_STOP'
      ? 'text-rose-700 bg-rose-50 border-rose-200'
      : robot.status === 'AVOIDING'
      ? 'text-amber-700 bg-amber-50 border-amber-200'
      : robot.status === 'FOLLOWING'
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : 'text-slate-600 bg-slate-100 border-slate-200';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Main Interactive 2D Robot Simulation Arena */}
      <div className="xl:col-span-8 flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {/* Arena Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <Bot className="w-4 h-4 text-teal-600" />
            <span className="text-sm font-semibold text-slate-800">
              2D Differential-Drive Robot Simulator
            </span>
            <span
              className={`px-2 py-0.5 text-[11px] font-mono rounded-full border ${statusColor}`}
            >
              {robot.status}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleLiveAutoChase}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                liveAutoChase
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
              title="Automatically chase drawn/rotated path live without needing Run Path"
            >
              <Zap className={`w-3.5 h-3.5 ${liveAutoChase ? 'text-amber-600' : 'text-slate-400'}`} />
              Auto-Chase: {liveAutoChase ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={onExecutePath}
              disabled={waypointsWorld.length < 2}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Run Path
            </button>
            <button
              type="button"
              onClick={onToggleSim}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {isSimRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5" /> Pause
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" /> Resume
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onResetRobot}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
              title="Reset robot to path start"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Robot
            </button>
            <button
              type="button"
              onClick={onClearPath}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear Path
            </button>
          </div>
        </div>

        {/* Interactive Mode & Obstacle Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 bg-white text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-500 mr-1">Arena Tool:</span>
            <button
              type="button"
              onClick={() => setInteractiveMode('edit_obstacles')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border cursor-pointer ${
                interactiveMode === 'edit_obstacles'
                  ? 'bg-teal-50 border-teal-400 text-teal-700 font-medium'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Move className="w-3 h-3" /> Drag Obstacles
            </button>
            <button
              type="button"
              onClick={() => setInteractiveMode('draw_path')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border cursor-pointer ${
                interactiveMode === 'draw_path'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-700 font-medium'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Pencil className="w-3 h-3" /> Sketch on Floor
            </button>
            <button
              type="button"
              onClick={() => setInteractiveMode('place_robot')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border cursor-pointer ${
                interactiveMode === 'place_robot'
                  ? 'bg-amber-50 border-amber-400 text-amber-700 font-medium'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <MapPin className="w-3 h-3" /> Place Robot
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => addObstacle('circle')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <CirclePlus className="w-3.5 h-3.5 text-rose-600" /> + Pillar
            </button>
            <button
              type="button"
              onClick={() => addObstacle('rect')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <SquarePlus className="w-3.5 h-3.5 text-rose-600" /> + Block
            </button>
            {selectedObsId && (
              <button
                type="button"
                onClick={deleteSelectedObstacle}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-50 border border-rose-300 text-rose-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove Selected
              </button>
            )}
          </div>
        </div>

        {/* Canvas Viewport */}
        <div className="h-[460px] lg:h-[520px] p-2 bg-slate-100">
          <RobotArenaCanvas
            workspace={workspace}
            robot={robot}
            obstacles={obstacles}
            rawPathWorld={rawPathWorld}
            smoothedPathWorld={smoothedPathWorld}
            waypointsWorld={waypointsWorld}
            plannedPathWorld={plannedPathWorld}
            groundTruthWorld={groundTruthWorld}
            occupancyGrid={occupancyGrid}
            lookaheadDistM={params.lookaheadDistM}
            robotRadiusM={params.robotRadiusM}
            safetyMarginM={params.safetyMarginM}
            layers={layers}
            interactiveMode={interactiveMode}
            selectedObstacleId={selectedObsId}
            onSelectObstacle={setSelectedObsId}
            onMoveObstacle={(id, x, y) =>
              onSetObstacles(
                obstacles.map((o) => (o.id === id ? { ...o, x, y } : o))
              )
            }
            onPlaceRobot={(x, y) => {
              onPlaceRobot(x, y);
              setInteractiveMode('edit_obstacles');
            }}
            onArenaDrawStart={onArenaDrawStart}
            onArenaDrawMove={onArenaDrawMove}
            onArenaDrawEnd={onArenaDrawEnd}
          />
        </div>

        {/* Bottom Visualization Legend & Layer Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-slate-500 mr-1">
              <Eye className="w-3.5 h-3.5" /> Layers:
            </span>
            {(
              [
                ['showPlannedPath', 'A* Path', 'text-sky-700 bg-sky-50 border-sky-200'],
                ['showRobotTrail', 'Robot Trail', 'text-amber-700 bg-amber-50 border-amber-200'],
                ['showWaypoints', 'RDP Waypoints', 'text-teal-700 bg-teal-50 border-teal-200'],
                ['showSmoothedStroke', '1€ Stroke', 'text-emerald-700 bg-emerald-50 border-emerald-200'],
                ['showRawStroke', 'Raw Stroke', 'text-orange-700 bg-orange-50 border-orange-200'],
                ['showInflation', 'Safety Grid', 'text-rose-700 bg-rose-50 border-rose-200'],
                ['showLookahead', 'Pure Pursuit', 'text-blue-700 bg-blue-50 border-blue-200'],
                ['showGroundTruth', 'Template', 'text-violet-700 bg-violet-50 border-violet-200'],
              ] as [keyof ArenaLayers, string, string][]
            ).map(([key, label, activeClasses]) => (
              <button
                key={key}
                type="button"
                onClick={() =>
                  setLayers((prev) => ({ ...prev, [key]: !prev[key] }))
                }
                className={`px-2 py-0.5 rounded border transition cursor-pointer ${
                  layers[key]
                    ? activeClasses
                    : 'bg-white border-slate-200 text-slate-400 line-through'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 text-slate-600 font-mono">
            <span>Speed:</span>
            {[0.5, 1, 1.5, 2].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onChangeSimSpeed(sp)}
                className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                  simSpeed === sp
                    ? 'bg-teal-50 text-teal-700 border-teal-300 font-semibold'
                    : 'bg-white text-slate-500 border-slate-200'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Column: Robot Telemetry, Planner Tuning, Presets, Manual Teleop */}
      <div className="xl:col-span-4 space-y-4">
        {/* Live Differential-Drive Robot Telemetry (Matches Slide 8 & 12) */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <Activity className="w-4 h-4 text-teal-600" />
              2-Wheel Robot Telemetry (Virtual ESP32)
            </h3>
            <span className="text-xs font-mono text-slate-500">
              t = {robot.elapsedSec.toFixed(1)}s
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center font-mono">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
              <div className="text-[10px] text-slate-500">POSE (X, Y)</div>
              <div className="text-xs font-semibold text-slate-900">
                {robot.x.toFixed(2)}, {robot.y.toFixed(2)}m
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
              <div className="text-[10px] text-slate-500">HEADING θ</div>
              <div className="text-xs font-semibold text-blue-700">
                {((robot.theta * 180) / Math.PI).toFixed(0)}°
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
              <div className="text-[10px] text-slate-500">LINEAR VEL</div>
              <div className="text-xs font-semibold text-emerald-700">
                {robot.v.toFixed(2)} m/s
              </div>
            </div>
          </div>

          {/* Left & Right L298N Motor Channels */}
          <div className="space-y-2 pt-1">
            <div>
              <div className="flex justify-between text-[11px] font-mono mb-1">
                <span className="text-slate-600">Left DC Motor (vL / PWM)</span>
                <span className="text-sky-700 font-semibold">
                  {robot.vLeft.toFixed(2)} m/s ({robot.pwmLeft})
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 border border-slate-200 overflow-hidden">
                <div
                  className="h-full bg-sky-600 transition-all duration-75"
                  style={{
                    width: `${Math.min(100, (Math.abs(robot.pwmLeft) / 255) * 100)}%`,
                  }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-mono mb-1">
                <span className="text-slate-600">Right DC Motor (vR / PWM)</span>
                <span className="text-emerald-700 font-semibold">
                  {robot.vRight.toFixed(2)} m/s ({robot.pwmRight})
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 border border-slate-200 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-75"
                  style={{
                    width: `${Math.min(100, (Math.abs(robot.pwmRight) / 255) * 100)}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono pt-1 text-slate-500">
              <span className="flex items-center gap-1">
                <ShieldAlert
                  className={`w-3.5 h-3.5 ${
                    robot.minObstacleDistM < 0.25 ? 'text-amber-600' : 'text-slate-400'
                  }`}
                />
                Nearest Obstacle:{' '}
                {robot.minObstacleDistM > 50
                  ? 'Clear'
                  : `${(robot.minObstacleDistM * 100).toFixed(0)} cm`}
              </span>
              <span>Dist: {robot.distanceTraveled.toFixed(2)} m</span>
            </div>
          </div>
        </div>

        {/* Planner & Controller Parameters */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-teal-600" />
              Planner &amp; Pure-Pursuit Tuning
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {planningStats.exploredNodes} nodes / {planningStats.planningTimeMs.toFixed(1)}ms
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-xs">
            {(
              [
                ['astar', 'A* (Aware)'],
                ['dijkstra', 'Dijkstra'],
                ['direct', 'Direct'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateParams({ plannerMode: mode })}
                className={`py-1.5 rounded-lg font-medium border transition cursor-pointer ${
                  params.plannerMode === mode
                    ? 'bg-teal-50 border-teal-400 text-teal-700'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 text-xs">
            <div>
              <div className="flex justify-between text-slate-600 mb-1">
                <span>RDP Tolerance (Waypoints: {waypointsWorld.length})</span>
                <span className="font-mono font-semibold text-teal-700">
                  {(params.rdpEpsilonM * 100).toFixed(1)} cm
                </span>
              </div>
              <input
                type="range"
                min={0.01}
                max={0.18}
                step={0.01}
                value={params.rdpEpsilonM}
                onChange={(e) =>
                  onUpdateParams({ rdpEpsilonM: parseFloat(e.target.value) })
                }
                className="w-full accent-teal-600"
              />
            </div>

            <div>
              <div className="flex justify-between text-slate-600 mb-1">
                <span>Pure-Pursuit Lookahead (Ld)</span>
                <span className="font-mono font-semibold text-teal-700">
                  {params.lookaheadDistM.toFixed(2)} m
                </span>
              </div>
              <input
                type="range"
                min={0.14}
                max={0.65}
                step={0.02}
                value={params.lookaheadDistM}
                onChange={(e) =>
                  onUpdateParams({ lookaheadDistM: parseFloat(e.target.value) })
                }
                className="w-full accent-teal-600"
              />
            </div>

            <div>
              <div className="flex justify-between text-slate-600 mb-1">
                <span>Max Robot Speed</span>
                <span className="font-mono font-semibold text-teal-700">
                  {params.maxSpeedMps.toFixed(2)} m/s
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1.25}
                step={0.05}
                value={params.maxSpeedMps}
                onChange={(e) =>
                  onUpdateParams({ maxSpeedMps: parseFloat(e.target.value) })
                }
                className="w-full accent-teal-600"
              />
            </div>
          </div>
        </div>

        {/* Ground Truth Shapes & Obstacle Scenarios */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
            <Compass className="w-4 h-4 text-violet-600" />
            Scenarios &amp; Ground-Truth Templates
          </h3>

          <div>
            <div className="text-[11px] text-slate-500 mb-1.5">Obstacle Layouts:</div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {Object.entries(OBSTACLE_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSetObstacles(preset.obstacles)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 text-left cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-500 mb-1.5">
              Slide 11 Benchmark Shapes (Template / Auto-Load):
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['freehand', 'Freehand'],
                  ['line', 'Line'],
                  ['l_shape', 'L-Shape'],
                  ['circle', 'Circle'],
                  ['s_curve', 'S-Curve'],
                  ['square', 'Square'],
                ] as [ShapePresetId, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onLoadShapePreset(id)}
                  className={`px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                    activeShapePreset === id
                      ? 'bg-violet-50 border-violet-300 text-violet-700 font-medium'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Quick Manual D-Pad Teleop */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <Gamepad2 className="w-4 h-4 text-amber-600" />
              Manual Override Drive
            </h3>
            <span className="text-[11px] text-slate-400">Hold button</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 max-w-[190px] mx-auto text-xs font-mono">
            <div />
            <button
              type="button"
              onPointerDown={() => onManualTeleop(0.65, 0)}
              onPointerUp={() => onManualTeleop(0, 0)}
              onPointerLeave={() => onManualTeleop(0, 0)}
              className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-teal-100 border border-slate-300 text-slate-800 cursor-pointer"
            >
              FWD
            </button>
            <div />
            <button
              type="button"
              onPointerDown={() => onManualTeleop(0.18, -2.1)}
              onPointerUp={() => onManualTeleop(0, 0)}
              onPointerLeave={() => onManualTeleop(0, 0)}
              className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-teal-100 border border-slate-300 text-slate-800 cursor-pointer"
            >
              LEFT
            </button>
            <button
              type="button"
              onPointerDown={() => onManualTeleop(-0.4, 0)}
              onPointerUp={() => onManualTeleop(0, 0)}
              onPointerLeave={() => onManualTeleop(0, 0)}
              className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-teal-100 border border-slate-300 text-slate-800 cursor-pointer"
            >
              REV
            </button>
            <button
              type="button"
              onPointerDown={() => onManualTeleop(0.18, 2.1)}
              onPointerUp={() => onManualTeleop(0, 0)}
              onPointerLeave={() => onManualTeleop(0, 0)}
              className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-teal-100 border border-slate-300 text-slate-800 cursor-pointer"
            >
              RIGHT
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
