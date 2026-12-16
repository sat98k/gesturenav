import React from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Filter,
  Play,
  Sliders,
  Trash2,
  Zap,
} from 'lucide-react';
import type { OccupancyGrid } from '../core/planner';
import type {
  Obstacle,
  PipelineParams,
  Point2D,
  RobotState,
  WorkspaceConfig,
} from '../types/gesturenav';
import { RobotArenaCanvas } from './RobotArenaCanvas';
import { type WebcamSampleTelemetry, WebcamTracker } from './WebcamTracker';

interface StudioPageProps {
  workspace: WorkspaceConfig;
  robot: RobotState;
  obstacles: Obstacle[];
  calibrationQuad: [Point2D, Point2D, Point2D, Point2D];
  onCalibrationChange: (q: [Point2D, Point2D, Point2D, Point2D]) => void;
  onResetCalibration: () => void;
  cameraStrokeNorm: Point2D[];
  rawPathWorld: Point2D[];
  smoothedPathWorld: Point2D[];
  waypointsWorld: Point2D[];
  plannedPathWorld: Point2D[];
  groundTruthWorld: Point2D[];
  occupancyGrid: OccupancyGrid | null;
  params: PipelineParams;
  onUpdateParams: (patch: Partial<PipelineParams>) => void;
  onStrokePoint: (smoothedNorm: Point2D, rawNorm: Point2D) => void;
  onRotateStart: () => void;
  onRotateAngle: (deltaRad: number) => void;
  onRotateEnd: () => void;
  onClearStroke: () => void;
  onConfirmExecute: () => void;
  liveAutoChase: boolean;
  onToggleLiveAutoChase: () => void;
  telemetry: WebcamSampleTelemetry;
  onTelemetry: (t: WebcamSampleTelemetry) => void;
  drawingTimeSec: number;
  onGoToSimulation: () => void;
}

export const StudioPage: React.FC<StudioPageProps> = ({
  workspace,
  robot,
  obstacles,
  calibrationQuad,
  onCalibrationChange,
  onResetCalibration,
  cameraStrokeNorm,
  rawPathWorld,
  smoothedPathWorld,
  waypointsWorld,
  plannedPathWorld,
  groundTruthWorld,
  occupancyGrid,
  params,
  onUpdateParams,
  onStrokePoint,
  onRotateStart,
  onRotateAngle,
  onRotateEnd,
  onClearStroke,
  onConfirmExecute,
  liveAutoChase,
  onToggleLiveAutoChase,
  telemetry,
  onTelemetry,
  drawingTimeSec,
  onGoToSimulation,
}) => {
  return (
    <div className="space-y-4">
      {/* Top 8-Stage Pipeline Strip (Slide 10 & 12) */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-teal-600" />
            Real-Time GestureNav Software Pipeline
          </span>
          <span className="text-xs font-mono text-slate-500">
            Draw time: <strong className="text-slate-900">{drawingTimeSec.toFixed(1)}s</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
          {[
            {
              step: '1. Webcam',
              val: telemetry.handDetected ? `${telemetry.fps} fps` : 'Standby',
              active: telemetry.fps > 0,
            },
            {
              step: '2. MediaPipe',
              val: telemetry.handDetected ? '21 pts' : '0 pts',
              active: telemetry.handDetected,
            },
            {
              step: '3. 1€ Filter',
              val: params.smoothingEnabled ? 'ON' : 'RAW',
              active: params.smoothingEnabled,
            },
            {
              step: '4. State',
              val: telemetry.gesture,
              active: telemetry.gesture === 'DRAW' || telemetry.gesture === 'CONFIRM',
            },
            {
              step: '5. RDP',
              val: `${rawPathWorld.length} → ${waypointsWorld.length} wps`,
              active: waypointsWorld.length >= 2,
            },
            {
              step: '6. Homography',
              val: '4-pt H3x3',
              active: true,
            },
            {
              step: '7. Planner',
              val: params.plannerMode.toUpperCase(),
              active: plannedPathWorld.length >= 2,
            },
            {
              step: '8. Robot',
              val: robot.status,
              active: robot.status === 'FOLLOWING' || robot.status === 'COMPLETED',
            },
          ].map((item) => (
            <div
              key={item.step}
              className={`rounded-lg border px-2.5 py-1.5 ${
                item.active
                  ? 'bg-teal-50/70 border-teal-200 text-slate-900'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
              }`}
            >
              <div className="text-[10px] text-slate-500 truncate">{item.step}</div>
              <div
                className={`font-mono font-semibold text-[11px] truncate ${
                  item.active ? 'text-teal-700' : 'text-slate-700'
                }`}
              >
                {item.val}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Main Split View: Left Webcam Input, Right Live Robot Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 space-y-4">
          <WebcamTracker
            smoothingEnabled={params.smoothingEnabled}
            minCutoff={params.oneEuroMinCutoff}
            beta={params.oneEuroBeta}
            calibrationQuad={calibrationQuad}
            onCalibrationChange={onCalibrationChange}
            onResetCalibration={onResetCalibration}
            cameraStrokeNorm={cameraStrokeNorm}
            onStrokePoint={onStrokePoint}
            onRotateStart={onRotateStart}
            onRotateAngle={onRotateAngle}
            onRotateEnd={onRotateEnd}
            onClearStroke={onClearStroke}
            onConfirmExecute={onConfirmExecute}
            onTelemetry={onTelemetry}
          />

          {/* Quick Controls + 1€ Filter & RDP Sliders */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-teal-600" />
                <span className="text-sm font-semibold text-slate-800">
                  1€ Filter &amp; Simplification Controls
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  onUpdateParams({ smoothingEnabled: !params.smoothingEnabled })
                }
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  params.smoothingEnabled
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-orange-50 border-orange-300 text-orange-700'
                }`}
              >
                1€ Smoothing: {params.smoothingEnabled ? 'ON' : 'OFF (Raw)'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <div className="flex justify-between text-slate-600 mb-1">
                  <span>Min Cutoff (Jitter)</span>
                  <span className="font-mono font-semibold text-teal-700">
                    {params.oneEuroMinCutoff.toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={3.5}
                  step={0.1}
                  value={params.oneEuroMinCutoff}
                  onChange={(e) =>
                    onUpdateParams({ oneEuroMinCutoff: parseFloat(e.target.value) })
                  }
                  className="w-full accent-teal-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-600 mb-1">
                  <span>Beta (Speed Lag)</span>
                  <span className="font-mono font-semibold text-teal-700">
                    {params.oneEuroBeta.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.0}
                  max={0.5}
                  step={0.02}
                  value={params.oneEuroBeta}
                  onChange={(e) =>
                    onUpdateParams({ oneEuroBeta: parseFloat(e.target.value) })
                  }
                  className="w-full accent-teal-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-600 mb-1">
                  <span>RDP Epsilon</span>
                  <span className="font-mono font-semibold text-teal-700">
                    {(params.rdpEpsilonM * 100).toFixed(0)} cm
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
            </div>

            {/* Mode & action buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
              <button
                type="button"
                onClick={onToggleLiveAutoChase}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  liveAutoChase
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
                }`}
                title="When ON, the robot chases your fingertip path live as you draw or rotate without needing Pinch"
              >
                <Zap className={`w-3.5 h-3.5 ${liveAutoChase ? 'text-amber-600' : 'text-slate-400'}`} />
                Auto-Chase: {liveAutoChase ? 'LIVE ON' : 'OFF (Sketch-First)'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClearStroke}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear (Fist)
                </button>
                <button
                  type="button"
                  onClick={onConfirmExecute}
                  disabled={waypointsWorld.length < 2}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Execute Robot (Pinch)
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Robot Workspace Preview */}
        <div className="lg:col-span-6 flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 bg-slate-50">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-teal-600" />
              <span className="text-sm font-semibold text-slate-800">
                Live Mapped Robot Arena ({workspace.widthM}m × {workspace.heightM}m)
              </span>
            </div>

            <button
              type="button"
              onClick={onGoToSimulation}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-teal-700 hover:bg-slate-100 transition cursor-pointer"
            >
              Full Simulation Page <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 min-h-[340px] p-2 bg-slate-100">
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
              layers={{
                showGrid: true,
                showInflation: false,
                showRawStroke: true,
                showSmoothedStroke: true,
                showWaypoints: true,
                showPlannedPath: true,
                showRobotTrail: true,
                showLookahead: true,
                showGroundTruth: true,
              }}
            />
          </div>

          {/* Live Robot & Waypoint Summary Footer */}
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-600">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                Waypoints: <strong className="text-slate-900">{waypointsWorld.length}</strong>
              </span>
              <span className="flex items-center gap-1">
                <Sliders className="w-3.5 h-3.5 text-emerald-600" />
                v={robot.v.toFixed(2)}m/s
              </span>
            </div>
            <div className="text-slate-500">
              vL={robot.vLeft.toFixed(2)} | vR={robot.vRight.toFixed(2)} m/s
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
