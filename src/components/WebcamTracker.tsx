import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import {
  Camera,
  CameraOff,
  Crosshair,
  Hand,
  MousePointerClick,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  classifyHandGesture,
  GestureStateMachine,
  getHandTiltAngleRad,
} from '../core/gestureClassifier';
import { OneEuroFilter2D } from '../core/oneEuroFilter';
import type {
  GestureState,
  NormalizedLandmark,
  Point2D,
} from '../types/gesturenav';

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export interface WebcamSampleTelemetry {
  frameId: number;
  rawNorm: Point2D | null;
  smoothedNorm: Point2D | null;
  gesture: GestureState;
  rawGesture: GestureState;
  holdProgress: number;
  fps: number;
  handDetected: boolean;
}

interface WebcamTrackerProps {
  smoothingEnabled: boolean;
  minCutoff: number;
  beta: number;
  calibrationQuad: [Point2D, Point2D, Point2D, Point2D];
  onCalibrationChange: (quad: [Point2D, Point2D, Point2D, Point2D]) => void;
  onResetCalibration: () => void;
  cameraStrokeNorm: Point2D[];
  onStrokePoint: (normPt: Point2D, rawNormPt: Point2D) => void;
  onRotateStart: () => void;
  onRotateAngle: (deltaRad: number) => void;
  onRotateEnd: () => void;
  onClearStroke: () => void;
  onConfirmExecute: () => void;
  onTelemetry: (t: WebcamSampleTelemetry) => void;
  compact?: boolean;
}

const GESTURE_BADGE_COLORS: Record<GestureState, string> = {
  IDLE: 'bg-slate-100 text-slate-600 border-slate-300',
  DRAW: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  PAUSE: 'bg-amber-50 text-amber-700 border-amber-300',
  ROTATE: 'bg-violet-50 text-violet-700 border-violet-300',
  CLEAR: 'bg-rose-50 text-rose-700 border-rose-300',
  CONFIRM: 'bg-blue-50 text-blue-700 border-blue-300',
};

function normalizeAngleRad(a: number): number {
  let out = a;
  while (out > Math.PI) out -= 2 * Math.PI;
  while (out < -Math.PI) out += 2 * Math.PI;
  return out;
}

export const WebcamTracker: React.FC<WebcamTrackerProps> = ({
  smoothingEnabled,
  minCutoff,
  beta,
  calibrationQuad,
  onCalibrationChange,
  onResetCalibration,
  cameraStrokeNorm,
  onStrokePoint,
  onRotateStart,
  onRotateAngle,
  onRotateEnd,
  onClearStroke,
  onConfirmExecute,
  onTelemetry,
  compact = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const filterRef = useRef(new OneEuroFilter2D(minCutoff, beta, 1.0));
  const stateMachineRef = useRef(new GestureStateMachine());
  const frameIdRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const fpsCounterRef = useRef({ frames: 0, lastTs: performance.now(), fps: 0 });
  const latestLandmarksRef = useRef<NormalizedLandmark[] | null>(null);
  const latestRawTipRef = useRef<Point2D | null>(null);
  const latestSmoothedTipRef = useRef<Point2D | null>(null);
  const latestGestureRef = useRef<GestureState>('IDLE');
  const latestHoldRef = useRef(0);
  const rotateRef = useRef({
    active: false,
    startAngle: 0,
    smoothedAngle: 0,
    currentDelta: 0,
  });

  // Keep latest callbacks/props in refs for smooth rAF loop without restarts
  const propsRef = useRef({
    smoothingEnabled,
    calibrationQuad,
    cameraStrokeNorm,
    onStrokePoint,
    onRotateStart,
    onRotateAngle,
    onRotateEnd,
    onClearStroke,
    onConfirmExecute,
    onTelemetry,
  });
  propsRef.current = {
    smoothingEnabled,
    calibrationQuad,
    cameraStrokeNorm,
    onStrokePoint,
    onRotateStart,
    onRotateAngle,
    onRotateEnd,
    onClearStroke,
    onConfirmExecute,
    onTelemetry,
  };

  const [cameraActive, setCameraActive] = useState(false);
  const [modelStatus, setModelStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [calibrating, setCalibrating] = useState(false);
  const [mouseDrawMode, setMouseDrawMode] = useState(false);
  const [draggingCornerIdx, setDraggingCornerIdx] = useState<number | null>(null);
  const isMouseDrawingRef = useRef(false);

  const [hud, setHud] = useState<WebcamSampleTelemetry>({
    frameId: 0,
    rawNorm: null,
    smoothedNorm: null,
    gesture: 'IDLE',
    rawGesture: 'IDLE',
    holdProgress: 0,
    fps: 0,
    handDetected: false,
  });

  useEffect(() => {
    filterRef.current.updateParams(minCutoff, beta);
  }, [minCutoff, beta]);

  // Load MediaPipe HandLandmarker from local /wasm and /models
  useEffect(() => {
    let cancelled = false;
    async function initLandmarker() {
      try {
        setModelStatus('loading');
        const vision = await FilesetResolver.forVisionTasks('/wasm');
        let hl: HandLandmarker;
        try {
          hl = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/models/hand_landmarker.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
        } catch {
          hl = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/models/hand_landmarker.task',
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
        }
        if (cancelled) {
          hl.close();
          return;
        }
        landmarkerRef.current = hl;
        setModelStatus('ready');
      } catch (err) {
        if (!cancelled) {
          setModelStatus('error');
          setErrorMsg(
            err instanceof Error
              ? `Hand tracker failed to load: ${err.message}`
              : 'Hand tracker failed to load.'
          );
        }
      }
    }
    initLandmarker();
    return () => {
      cancelled = true;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    latestLandmarksRef.current = null;
    latestGestureRef.current = 'IDLE';
    stateMachineRef.current.reset();
    filterRef.current.reset();
  }, []);

  const startCamera = useCallback(
    async (deviceIdOverride?: string) => {
      try {
        setErrorMsg(null);
        stopCamera();

        if (!navigator.mediaDevices?.getUserMedia) {
          setErrorMsg('Webcam API (getUserMedia) is unavailable in this browser context.');
          return;
        }

        const targetId = deviceIdOverride ?? selectedDeviceId;
        const constraints: MediaStreamConstraints = {
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
            ...(targetId ? { deviceId: { exact: targetId } } : { facingMode: 'user' }),
          },
          audio: false,
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        // Refresh camera list after permission is granted
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const cams = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(cams);
        if (!targetId && cams.length > 0) {
          setSelectedDeviceId(cams[0].deviceId);
        }

        setCameraActive(true);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? `Could not access webcam: ${err.message}. You can enable Mouse Draw Mode below to test the full robot pipeline.`
            : 'Could not access webcam.'
        );
        setCameraActive(false);
      }
    },
    [selectedDeviceId, stopCamera]
  );

  // Auto-start internal webcam once model is ready
  useEffect(() => {
    if (modelStatus === 'ready' && !cameraActive && !errorMsg) {
      startCamera();
    }
  }, [modelStatus, cameraActive, errorMsg, startCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Draw overlay & run MediaPipe inference loop
  useEffect(() => {
    let active = true;

    const renderLoop = () => {
      if (!active) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;
      const now = performance.now();

      if (cameraActive && video && video.readyState >= 2 && landmarkerRef.current) {
        if (video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;
          frameIdRef.current += 1;

          // FPS calculation
          fpsCounterRef.current.frames += 1;
          if (now - fpsCounterRef.current.lastTs >= 500) {
            fpsCounterRef.current.fps = Math.round(
              (fpsCounterRef.current.frames * 1000) /
                (now - fpsCounterRef.current.lastTs)
            );
            fpsCounterRef.current.frames = 0;
            fpsCounterRef.current.lastTs = now;
          }

          const res = landmarkerRef.current.detectForVideo(video, now);
          const rawLms = res.landmarks?.[0] ?? null;

          if (rawLms) {
            // Mirror X coordinate to match mirrored webcam display
            const mirroredLms: NormalizedLandmark[] = rawLms.map((lm) => ({
              x: 1 - lm.x,
              y: lm.y,
              z: lm.z,
            }));
            latestLandmarksRef.current = mirroredLms;

            const rawTip: Point2D = {
              x: mirroredLms[8].x,
              y: mirroredLms[8].y,
              t: now,
            };
            const smoothedTip = propsRef.current.smoothingEnabled
              ? filterRef.current.filter(rawTip, now)
              : { ...rawTip };

            latestRawTipRef.current = rawTip;
            latestSmoothedTipRef.current = smoothedTip;

            const rawGesture = classifyHandGesture(mirroredLms);
            const sm = stateMachineRef.current.update(rawGesture, now);
            latestGestureRef.current = sm.stableGesture;
            latestHoldRef.current = sm.holdProgress;

            if (sm.triggeredClear) {
              propsRef.current.onClearStroke();
            }
            if (sm.triggeredConfirm) {
              propsRef.current.onConfirmExecute();
            }
            if (sm.stableGesture === 'ROTATE' && !mouseDrawMode) {
              const rawAngle = getHandTiltAngleRad(mirroredLms);
              if (!rotateRef.current.active) {
                rotateRef.current = {
                  active: true,
                  startAngle: rawAngle,
                  smoothedAngle: rawAngle,
                  currentDelta: 0,
                };
                propsRef.current.onRotateStart();
              } else {
                const diff = normalizeAngleRad(
                  rawAngle - rotateRef.current.smoothedAngle
                );
                const nextSmoothed =
                  rotateRef.current.smoothedAngle + 0.32 * diff;
                const delta = normalizeAngleRad(
                  nextSmoothed - rotateRef.current.startAngle
                );
                rotateRef.current.smoothedAngle = nextSmoothed;
                rotateRef.current.currentDelta = delta;
                propsRef.current.onRotateAngle(delta);
              }
            } else {
              if (rotateRef.current.active) {
                rotateRef.current.active = false;
                rotateRef.current.currentDelta = 0;
                propsRef.current.onRotateEnd();
              }
              if (sm.stableGesture === 'DRAW' && !mouseDrawMode) {
                propsRef.current.onStrokePoint(smoothedTip, rawTip);
              }
            }

            const sample: WebcamSampleTelemetry = {
              frameId: frameIdRef.current,
              rawNorm: rawTip,
              smoothedNorm: smoothedTip,
              gesture: sm.stableGesture,
              rawGesture,
              holdProgress: sm.holdProgress,
              fps: fpsCounterRef.current.fps,
              handDetected: true,
            };
            if (frameIdRef.current % 3 === 0) {
              setHud(sample);
              propsRef.current.onTelemetry(sample);
            }
          } else {
            if (rotateRef.current.active) {
              rotateRef.current.active = false;
              rotateRef.current.currentDelta = 0;
              propsRef.current.onRotateEnd();
            }
            latestLandmarksRef.current = null;
            latestRawTipRef.current = null;
            latestSmoothedTipRef.current = null;
            const sm = stateMachineRef.current.update('IDLE', now);
            latestGestureRef.current = sm.stableGesture;
            latestHoldRef.current = 0;
            if (frameIdRef.current % 6 === 0) {
              const sample: WebcamSampleTelemetry = {
                frameId: frameIdRef.current,
                rawNorm: null,
                smoothedNorm: null,
                gesture: 'IDLE',
                rawGesture: 'IDLE',
                holdProgress: 0,
                fps: fpsCounterRef.current.fps,
                handDetected: false,
              };
              setHud(sample);
              propsRef.current.onTelemetry(sample);
            }
          }
        }
      }

      // Draw overlay canvas every animation frame
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(320, Math.round(rect.width));
        const h = Math.max(180, Math.round(rect.height));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);

          // 1. Draw 4-point Homography Calibration Quad
          const quad = propsRef.current.calibrationQuad;
          ctx.save();
          ctx.beginPath();
          quad.forEach((pt, idx) => {
            const px = pt.x * w;
            const py = pt.y * h;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.closePath();
          ctx.fillStyle = calibrating
            ? 'rgba(34, 211, 238, 0.08)'
            : 'rgba(34, 211, 238, 0.02)';
          ctx.fill();
          ctx.strokeStyle = calibrating
            ? 'rgba(34, 211, 238, 0.9)'
            : 'rgba(56, 189, 248, 0.35)';
          ctx.lineWidth = calibrating ? 2 : 1.2;
          ctx.setLineDash(calibrating ? [] : [6, 5]);
          ctx.stroke();
          ctx.setLineDash([]);

          const cornerLabels = ['TL (0,0)', 'TR (W,0)', 'BR (W,H)', 'BL (0,H)'];
          quad.forEach((pt, idx) => {
            const px = pt.x * w;
            const py = pt.y * h;
            ctx.beginPath();
            ctx.arc(px, py, calibrating ? 8 : 4, 0, Math.PI * 2);
            ctx.fillStyle = calibrating ? '#22d3ee' : 'rgba(56, 189, 248, 0.65)';
            ctx.fill();
            if (calibrating) {
              ctx.strokeStyle = '#082f49';
              ctx.lineWidth = 2;
              ctx.stroke();
              ctx.fillStyle = '#e0f2fe';
              ctx.font = '600 10px JetBrains Mono, monospace';
              ctx.fillText(cornerLabels[idx], px + 10, py - 8);
            }
          });
          ctx.restore();

          // 2. Draw active camera-space drawn stroke
          const stroke = propsRef.current.cameraStrokeNorm;
          if (stroke.length > 1) {
            ctx.save();
            ctx.beginPath();
            stroke.forEach((pt, i) => {
              const px = pt.x * w;
              const py = pt.y * h;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.strokeStyle = '#34d399';
            ctx.lineWidth = 3.5;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.shadowColor = 'rgba(16, 185, 129, 0.6)';
            ctx.shadowBlur = 8;
            ctx.stroke();

            // Start & End markers
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.arc(stroke[0].x * w, stroke[0].y * h, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#38bdf8';
            ctx.fill();
            ctx.restore();
          }

          // 3. Draw 21 Hand Landmarks + Skeleton + Fingertip Cursor
          const lms = latestLandmarksRef.current;
          if (lms) {
            ctx.save();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
            ctx.lineWidth = 1.6;
            for (const [a, b] of HAND_CONNECTIONS) {
              ctx.beginPath();
              ctx.moveTo(lms[a].x * w, lms[a].y * h);
              ctx.lineTo(lms[b].x * w, lms[b].y * h);
              ctx.stroke();
            }

            lms.forEach((lm, idx) => {
              const px = lm.x * w;
              const py = lm.y * h;
              ctx.beginPath();
              ctx.arc(px, py, idx === 8 || idx === 4 ? 4.5 : 2.8, 0, Math.PI * 2);
              ctx.fillStyle =
                idx === 8 ? '#34d399' : idx === 4 ? '#38bdf8' : '#cbd5e1';
              ctx.fill();
            });

            // Raw tip (faint orange dot) vs 1€ Smoothed tip (bright ring)
            const rawTip = latestRawTipRef.current;
            const smTip = latestSmoothedTipRef.current;
            if (rawTip && smTip) {
              ctx.beginPath();
              ctx.arc(rawTip.x * w, rawTip.y * h, 4, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(251, 146, 60, 0.7)';
              ctx.fill();

              const gx = smTip.x * w;
              const gy = smTip.y * h;
              const gState = latestGestureRef.current;
              const cursorColor =
                gState === 'DRAW'
                  ? '#10b981'
                  : gState === 'ROTATE'
                  ? '#7c3aed'
                  : gState === 'CONFIRM'
                  ? '#2563eb'
                  : gState === 'CLEAR'
                  ? '#e11d48'
                  : '#d97706';

              ctx.beginPath();
              ctx.arc(gx, gy, 11, 0, Math.PI * 2);
              ctx.strokeStyle = cursorColor;
              ctx.lineWidth = 2.5;
              ctx.stroke();

              // Peace-sign Tilt Rotation Dial HUD
              if (gState === 'ROTATE') {
                const wx = lms[0].x * w;
                const wy = lms[0].y * h;
                const mx = ((lms[8].x + lms[12].x) * 0.5) * w;
                const my = ((lms[8].y + lms[12].y) * 0.5) * h;

                ctx.save();
                ctx.beginPath();
                ctx.moveTo(wx, wy);
                ctx.lineTo(mx, my);
                ctx.strokeStyle = '#7c3aed';
                ctx.lineWidth = 3;
                ctx.stroke();

                const deg = Math.round(
                  (rotateRef.current.currentDelta * 180) / Math.PI
                );
                ctx.fillStyle = '#7c3aed';
                ctx.beginPath();
                ctx.roundRect(mx - 36, my - 30, 72, 20, 6);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.font = '600 11px JetBrains Mono, monospace';
                ctx.textAlign = 'center';
                ctx.fillText(
                  `${deg >= 0 ? '+' : ''}${deg}°`,
                  mx,
                  my - 16
                );
                ctx.restore();
              }

              // Dwell progress arc for CLEAR / CONFIRM
              if (latestHoldRef.current > 0.02) {
                ctx.beginPath();
                ctx.arc(
                  gx,
                  gy,
                  18,
                  -Math.PI / 2,
                  -Math.PI / 2 + Math.PI * 2 * latestHoldRef.current
                );
                ctx.strokeStyle =
                  latestHoldRef.current > 0.85 ? '#ffffff' : cursorColor;
                ctx.lineWidth = 3.5;
                ctx.stroke();
              }
            }
            ctx.restore();
          }
        }
      }

      rafRef.current = requestAnimationFrame(renderLoop);
    };

    rafRef.current = requestAnimationFrame(renderLoop);
    return () => {
      active = false;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [cameraActive, calibrating, mouseDrawMode]);

  // Pointer handlers for 4-point quad calibration OR fallback mouse drawing
  const getNormCoords = (e: React.PointerEvent<HTMLCanvasElement>): Point2D => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height)),
      t: performance.now(),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormCoords(e);
    if (calibrating) {
      let bestIdx = -1;
      let bestDist = 0.06;
      calibrationQuad.forEach((c, idx) => {
        const d = Math.hypot(c.x - pt.x, c.y - pt.y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      if (bestIdx !== -1) {
        setDraggingCornerIdx(bestIdx);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      return;
    }

    if (mouseDrawMode) {
      isMouseDrawingRef.current = true;
      filterRef.current.reset();
      const sm = smoothingEnabled ? filterRef.current.filter(pt, pt.t!) : pt;
      onStrokePoint(sm, pt);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormCoords(e);
    if (calibrating && draggingCornerIdx !== null) {
      const next = [...calibrationQuad] as [Point2D, Point2D, Point2D, Point2D];
      next[draggingCornerIdx] = { x: pt.x, y: pt.y };
      onCalibrationChange(next);
      return;
    }
    if (mouseDrawMode && isMouseDrawingRef.current) {
      const sm = smoothingEnabled ? filterRef.current.filter(pt, pt.t!) : pt;
      onStrokePoint(sm, pt);
    }
  };

  const handlePointerUp = () => {
    setDraggingCornerIdx(null);
    isMouseDrawingRef.current = false;
  };

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 bg-slate-50">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <Hand className="w-4 h-4 text-teal-600" />
            <span>Webcam Gesture Input</span>
          </div>
          <span
            className={`px-2 py-0.5 text-[11px] font-mono rounded-full border ${
              GESTURE_BADGE_COLORS[hud.gesture]
            }`}
          >
            {hud.gesture}
            {hud.holdProgress > 0.05
              ? ` ${Math.round(hud.holdProgress * 100)}%`
              : ''}
          </span>
          {cameraActive && (
            <span className="text-[11px] font-mono text-slate-500">
              {hud.fps} FPS
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {devices.length > 1 && (
            <select
              value={selectedDeviceId}
              onChange={(e) => {
                setSelectedDeviceId(e.target.value);
                startCamera(e.target.value);
              }}
              className="bg-white border border-slate-300 text-xs text-slate-700 rounded-lg px-2 py-1 max-w-[160px]"
            >
              {devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Camera ${i + 1}`}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setMouseDrawMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
              mouseDrawMode
                ? 'bg-blue-50 border-blue-300 text-blue-700'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
            title="Draw directly with mouse/touch on the camera frame as fallback"
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            Mouse Draw
          </button>

          <button
            type="button"
            onClick={() => setCalibrating((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
              calibrating
                ? 'bg-teal-50 border-teal-400 text-teal-700'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
            title="Drag the 4 workspace corners for homography mapping"
          >
            <Crosshair className="w-3.5 h-3.5" />
            {calibrating ? 'Done Calibrating' : '4-Pt Calibrate'}
          </button>

          {calibrating && (
            <button
              type="button"
              onClick={onResetCalibration}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs bg-white border border-slate-300 text-slate-600 hover:text-slate-900 cursor-pointer"
              title="Reset calibration corners"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => (cameraActive ? stopCamera() : startCamera())}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
              cameraActive
                ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                : 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            {cameraActive ? (
              <>
                <CameraOff className="w-3.5 h-3.5" /> Stop Cam
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5" /> Start Cam
              </>
            )}
          </button>
        </div>
      </div>

      {/* Video + Canvas Viewport */}
      <div
        className={`relative w-full bg-slate-900 ${
          compact ? 'aspect-[16/10]' : 'aspect-video'
        } select-none overflow-hidden`}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          className="absolute inset-0 w-full h-full object-cover"
          style={{ transform: 'scaleX(-1)' }}
        />

        {!cameraActive && !mouseDrawMode && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-50">
            <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center justify-center mb-3">
              <Camera className="w-6 h-6 text-teal-600" />
            </div>
            <p className="text-sm font-semibold text-slate-800 mb-1">
              {modelStatus === 'loading'
                ? 'Loading MediaPipe 21-Landmark Hand Model...'
                : 'Internal Webcam Paused or Unavailable'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mb-4">
              {errorMsg ??
                'Click Start Cam to track your index fingertip in real time, or turn on Mouse Draw to sketch a path directly.'}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => startCamera()}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 text-white hover:bg-teal-700 transition cursor-pointer"
              >
                Enable Internal Webcam
              </button>
              <button
                type="button"
                onClick={() => setMouseDrawMode(true)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                Use Mouse Draw
              </button>
            </div>
          </div>
        )}

        {!cameraActive && mouseDrawMode && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-50 pointer-events-none">
            <p className="text-xs font-medium text-slate-400">
              Mouse Draw Pad — Click and drag anywhere inside the dashed workspace to draw
            </p>
          </div>
        )}

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`absolute inset-0 w-full h-full ${
            calibrating
              ? 'cursor-grab active:cursor-grabbing'
              : mouseDrawMode
              ? 'cursor-crosshair'
              : 'pointer-events-none'
          }`}
        />

        {/* Top-left telemetry pill matching Slide 12 sample */}
        <div className="absolute top-2.5 left-2.5 pointer-events-none rounded-lg bg-white/90 backdrop-blur-sm border border-slate-200 shadow-sm px-2.5 py-1.5 text-[10px] font-mono text-slate-700 space-y-0.5">
          <div className="flex items-center gap-1.5 text-teal-700 font-semibold">
            <Sparkles className="w-3 h-3" />
            <span>frame_id: {hud.frameId}</span>
            <span className="text-slate-400">|</span>
            <span>{hud.handDetected ? 'HAND LOCKED' : 'NO HAND'}</span>
          </div>
          <div>
            lm8 raw:{' '}
            {hud.rawNorm
              ? `(${hud.rawNorm.x.toFixed(3)}, ${hud.rawNorm.y.toFixed(3)})`
              : '(--, --)'}
          </div>
          <div>
            1€ smooth:{' '}
            {hud.smoothedNorm
              ? `(${hud.smoothedNorm.x.toFixed(3)}, ${hud.smoothedNorm.y.toFixed(3)})`
              : '(--, --)'}
          </div>
        </div>

        {/* Bottom Gesture Legend */}
        <div className="absolute bottom-2.5 left-2.5 right-2.5 pointer-events-none flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5 bg-white/90 backdrop-blur-sm border border-slate-200 shadow-sm rounded-lg px-2.5 py-1.5 text-[11px] text-slate-700">
            <span>
              <strong className="text-emerald-700">☝ Index Up:</strong> Draw
            </span>
            <span className="text-slate-300">•</span>
            <span>
              <strong className="text-amber-700">🖐 Open Palm:</strong> Pause
            </span>
            <span className="text-slate-300">•</span>
            <span>
              <strong className="text-violet-700">✌️ Peace + Tilt:</strong> Rotate
            </span>
            <span className="text-slate-300">•</span>
            <span>
              <strong className="text-rose-700">✊ Fist (hold):</strong> Clear
            </span>
            <span className="text-slate-300">•</span>
            <span>
              <strong className="text-blue-700">🤏 Pinch (hold):</strong> Execute
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
