import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckSquare,
  Download,
  PlusCircle,
  Trash2,
} from 'lucide-react';
import {
  computePathErrorMetrics,
  computeSUSScore,
  SUS_QUESTIONS,
} from '../core/metrics';
import type {
  PipelineParams,
  Point2D,
  RobotState,
  ShapePresetId,
  TrialRecord,
} from '../types/gesturenav';

interface EvaluationPageProps {
  robot: RobotState;
  rawPathWorld: Point2D[];
  waypointsWorld: Point2D[];
  plannedPathWorld: Point2D[];
  groundTruthWorld: Point2D[];
  activeShapePreset: ShapePresetId;
  params: PipelineParams;
  drawingTimeSec: number;
  trials: TrialRecord[];
  onSaveTrial: (t: TrialRecord) => void;
  onClearTrials: () => void;
}

export const EvaluationPage: React.FC<EvaluationPageProps> = ({
  robot,
  rawPathWorld,
  waypointsWorld,
  plannedPathWorld,
  groundTruthWorld,
  activeShapePreset,
  params,
  drawingTimeSec,
  trials,
  onSaveTrial,
  onClearTrials,
}) => {
  const referencePath =
    groundTruthWorld.length >= 2 && activeShapePreset !== 'freehand'
      ? groundTruthWorld
      : plannedPathWorld.length >= 2
      ? plannedPathWorld
      : rawPathWorld;

  const liveMetrics = useMemo(
    () => computePathErrorMetrics(referencePath, robot.trail),
    [referencePath, robot.trail]
  );

  const [susAnswers, setSusAnswers] = useState<number[]>([
    4, 2, 5, 1, 5, 2, 5, 2, 4, 1,
  ]);
  const susScore = useMemo(() => computeSUSScore(susAnswers), [susAnswers]);

  const [tlx, setTlx] = useState({
    mental: 25,
    physical: 35,
    temporal: 20,
    performance: 20,
    effort: 30,
    frustration: 15,
  });
  const tlxMean = Math.round(
    (tlx.mental +
      tlx.physical +
      tlx.temporal +
      tlx.performance +
      tlx.effort +
      tlx.frustration) /
      6
  );

  const handleRecordTrial = () => {
    const record: TrialRecord = {
      id: `trial-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString(),
      shape: activeShapePreset,
      smoothingEnabled: params.smoothingEnabled,
      plannerMode: params.plannerMode,
      rawPoints: rawPathWorld.length,
      waypointCount: waypointsWorld.length,
      plannedPoints: plannedPathWorld.length,
      drawingTimeSec: Number(drawingTimeSec.toFixed(2)),
      executionTimeSec: Number(robot.elapsedSec.toFixed(2)),
      meanErrorCm: liveMetrics.meanErrorCm,
      maxErrorCm: liveMetrics.maxErrorCm,
      rmseCm: liveMetrics.rmseCm,
      completionPct: liveMetrics.completionPct,
      pathLengthM: liveMetrics.pathLengthM,
    };
    onSaveTrial(record);
  };

  const exportCSV = () => {
    const header = [
      'Timestamp',
      'Shape',
      '1E_Smoothing',
      'Planner',
      'Raw_Points',
      'RDP_Waypoints',
      'Draw_Time_s',
      'Exec_Time_s',
      'Mean_Error_cm',
      'Max_Error_cm',
      'RMSE_cm',
      'Completion_%',
      'Length_m',
    ].join(',');
    const rows = trials.map((t) =>
      [
        t.timestamp,
        t.shape,
        t.smoothingEnabled ? 'ON' : 'OFF',
        t.plannerMode,
        t.rawPoints,
        t.waypointCount,
        t.drawingTimeSec,
        t.executionTimeSec,
        t.meanErrorCm,
        t.maxErrorCm,
        t.rmseCm,
        t.completionPct,
        t.pathLengthM,
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gesturenav-trials-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const smoothedTrials = trials.filter((t) => t.smoothingEnabled);
  const rawTrials = trials.filter((t) => !t.smoothingEnabled);
  const avgErr = (list: TrialRecord[]) =>
    list.length === 0
      ? '--'
      : `${(
          list.reduce((s, r) => s + r.meanErrorCm, 0) / list.length
        ).toFixed(1)} cm`;

  return (
    <div className="space-y-4">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Mean Path Error',
            value: `${liveMetrics.meanErrorCm.toFixed(1)} cm`,
            sub: 'Drawn vs Executed',
            color: 'text-teal-700',
          },
          {
            label: 'Path RMSE',
            value: `${liveMetrics.rmseCm.toFixed(1)} cm`,
            sub: `Max: ${liveMetrics.maxErrorCm.toFixed(1)} cm`,
            color: 'text-emerald-700',
          },
          {
            label: 'RDP Compression',
            value: `${rawPathWorld.length} → ${waypointsWorld.length}`,
            sub:
              rawPathWorld.length > 0
                ? `${Math.max(
                    0,
                    Math.round((1 - waypointsWorld.length / rawPathWorld.length) * 100)
                  )}% reduced`
                : 'No stroke yet',
            color: 'text-blue-700',
          },
          {
            label: 'Drawing Time',
            value: `${drawingTimeSec.toFixed(2)} s`,
            sub: `Exec: ${robot.elapsedSec.toFixed(2)} s`,
            color: 'text-amber-700',
          },
          {
            label: 'Task Completion',
            value: `${liveMetrics.completionPct}%`,
            sub: `Len: ${liveMetrics.pathLengthM.toFixed(2)} m`,
            color: 'text-violet-700',
          },
          {
            label: 'SUS Usability',
            value: `${susScore} / 100`,
            sub: `NASA-TLX: ${tlxMean}/100`,
            color: 'text-emerald-700',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white shadow-sm p-3.5"
          >
            <div className="text-xs text-slate-500">{kpi.label}</div>
            <div className={`text-lg font-mono font-bold mt-0.5 ${kpi.color}`}>
              {kpi.value}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Trial Logger & Smoothing Comparison */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-teal-600" />
              Experiment Trial Logger (Slide 11 Benchmark)
            </h3>
            <p className="text-xs text-slate-500">
              Record runs across shapes (line, L, circle, S-curve, square) and compare 1€
              Smoothing ON vs OFF.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="px-3 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-600">
              1€ ON avg: <strong className="text-emerald-700">{avgErr(smoothedTrials)}</strong>{' '}
              | OFF avg: <strong className="text-orange-700">{avgErr(rawTrials)}</strong>
            </div>
            <button
              type="button"
              onClick={handleRecordTrial}
              disabled={robot.trail.length < 2}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" /> Log Current Run
            </button>
            <button
              type="button"
              onClick={exportCSV}
              disabled={trials.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            {trials.length > 0 && (
              <button
                type="button"
                onClick={onClearTrials}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-rose-50 border border-rose-200 text-rose-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-mono text-[11px]">
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">Shape</th>
                <th className="py-2 pr-3">1€ Filter</th>
                <th className="py-2 pr-3">Planner</th>
                <th className="py-2 pr-3">Raw → WPs</th>
                <th className="py-2 pr-3">Draw / Exec</th>
                <th className="py-2 pr-3">Mean Err</th>
                <th className="py-2 pr-3">RMSE</th>
                <th className="py-2">Done %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {trials.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400 font-sans">
                    No trials logged yet. Draw or load a path, execute the robot, and click
                    "Log Current Run".
                  </td>
                </tr>
              ) : (
                trials.map((t) => (
                  <tr key={t.id} className="text-slate-700">
                    <td className="py-2 pr-3 text-slate-500">{t.timestamp}</td>
                    <td className="py-2 pr-3 capitalize">{t.shape.replace('_', ' ')}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          t.smoothingEnabled
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-orange-50 text-orange-700 border border-orange-200'
                        }`}
                      >
                        {t.smoothingEnabled ? 'ON' : 'OFF'}
                      </span>
                    </td>
                    <td className="py-2 pr-3 uppercase">{t.plannerMode}</td>
                    <td className="py-2 pr-3">
                      {t.rawPoints} → {t.waypointCount}
                    </td>
                    <td className="py-2 pr-3">
                      {t.drawingTimeSec}s / {t.executionTimeSec}s
                    </td>
                    <td className="py-2 pr-3 text-teal-700 font-semibold">
                      {t.meanErrorCm} cm
                    </td>
                    <td className="py-2 pr-3">{t.rmseCm} cm</td>
                    <td className="py-2 text-emerald-700 font-semibold">
                      {t.completionPct}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SUS Questionnaire & NASA-TLX Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-teal-600" />
              SUS Usability Questionnaire (Brooke 1996)
            </h3>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-mono font-semibold text-emerald-700">
              Score: {susScore} / 100
            </span>
          </div>

          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {SUS_QUESTIONS.map((q, idx) => (
              <div
                key={idx}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs"
              >
                <span className="text-slate-700">
                  {idx + 1}. {q}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        const next = [...susAnswers];
                        next[idx] = val;
                        setSusAnswers(next);
                      }}
                      className={`w-6 h-6 rounded font-mono text-[11px] border transition cursor-pointer ${
                        susAnswers[idx] === val
                          ? 'bg-teal-600 text-white border-teal-600 font-bold'
                          : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              NASA-TLX Workload Rating (Hart &amp; Staveland 1988)
            </h3>
            <span className="px-2.5 py-0.5 rounded-full bg-violet-50 border border-violet-200 text-xs font-mono font-semibold text-violet-700">
              Workload: {tlxMean}/100
            </span>
          </div>

          <div className="space-y-3 text-xs pt-1">
            {(
              [
                ['mental', 'Mental Demand'],
                ['physical', 'Physical Demand (Arm Fatigue)'],
                ['temporal', 'Temporal Demand'],
                ['performance', 'Performance Failure (Lower = Better)'],
                ['effort', 'Effort'],
                ['frustration', 'Frustration'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <div className="flex justify-between text-slate-600 mb-1">
                  <span>{label}</span>
                  <span className="font-mono font-semibold text-violet-700">{tlx[key]}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={tlx[key]}
                  onChange={(e) =>
                    setTlx((prev) => ({
                      ...prev,
                      [key]: parseInt(e.target.value, 10),
                    }))
                  }
                  className="w-full accent-violet-600"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
