import React from 'react';
import {
  BookOpen,
  Camera,
  Compass,
  Cpu,
  Hand,
  Layers,
  ShieldCheck,
} from 'lucide-react';

export const GuidePage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-6">
        <div className="flex items-center gap-2.5 mb-2">
          <BookOpen className="w-5 h-5 text-teal-600" />
          <h2 className="text-lg font-bold text-slate-900">
            GestureNav Software-Only User Guide
          </h2>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          GestureNav lets you draw a robot navigation path in mid-air using your internal
          laptop webcam — no gloves, markers, or physical ESP32 hardware required. All
          computer vision, 1€ smoothing, Ramer–Douglas–Peucker simplification, 4-point
          homography, A* obstacle planning, and Pure-Pursuit differential-drive robot
          simulation run directly in your browser.
        </p>
      </div>

      {/* Gesture Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            title: '1. Index Finger Up → DRAW',
            badge: 'Instant',
            color: 'border-emerald-200 bg-emerald-50 text-emerald-700',
            desc: 'Raise only your index finger (curl middle, ring, pinky). Move your fingertip in the air inside the workspace box to sketch a path.',
          },
          {
            title: '2. Open Palm → PAUSE',
            badge: 'Instant',
            color: 'border-amber-200 bg-amber-50 text-amber-700',
            desc: 'Open 3 or more fingers to pause drawing without clearing. Use this to reposition your hand safely.',
          },
          {
            title: '3. Peace + Tilt → ROTATE',
            badge: 'Live Dial',
            color: 'border-violet-200 bg-violet-50 text-violet-700',
            desc: 'Hold up Index + Middle fingers (✌️) and tilt your hand left or right like a dial to rotate the drawn path around its center.',
          },
          {
            title: '4. Closed Fist → CLEAR',
            badge: 'Hold ~0.65s',
            color: 'border-rose-200 bg-rose-50 text-rose-700',
            desc: 'Make a closed fist and hold until the circular ring fills up. Clears the current stroke and resets the robot.',
          },
          {
            title: '5. Pinch (Thumb+Index) → EXECUTE',
            badge: 'Hold ~0.55s',
            color: 'border-blue-200 bg-blue-50 text-blue-700',
            desc: 'Touch your thumb tip and index fingertip together and hold briefly. Simplifies waypoints, runs A*, and dispatches the robot!',
          },
        ].map((card) => (
          <div
            key={card.title}
            className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 space-y-2"
          >
            <span
              className={`inline-block px-2 py-0.5 text-[10px] font-mono font-semibold rounded-full border ${card.color}`}
            >
              {card.badge}
            </span>
            <h3 className="text-sm font-semibold text-slate-900">{card.title}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </div>

      {/* Step-by-Step Workflow */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Camera className="w-4 h-4 text-teal-600" />
            Step-by-Step Quickstart (Internal Webcam)
          </h3>
          <ol className="space-y-2 text-xs text-slate-600 list-decimal list-inside leading-relaxed">
            <li>
              <strong className="text-slate-800">Allow Webcam Access:</strong> On the{' '}
              <strong>Live Studio</strong> tab, grant browser camera permission. Your feed
              is mirror-flipped automatically so right-hand movements match screen direction.
            </li>
            <li>
              <strong className="text-slate-800">Optional 4-Point Calibration:</strong>{' '}
              Click <em>4-Pt Calibrate</em> to drag the 4 corner pins to match the
              comfortable area in front of your webcam. The 3×3 homography maps this quad
              to the 4.0m × 3.0m robot arena.
            </li>
            <li>
              <strong className="text-slate-800">Air-Draw Your Path:</strong> Hold up your{' '}
              <em>index finger</em> and trace a route. Watch the orange raw tip vs green
              1€ smoothed cursor.
            </li>
            <li>
              <strong className="text-slate-800">Pinch to Launch:</strong> Pinch thumb
              &amp; index for half a second (or click <em>Execute Robot</em>). Switch to
              the <strong>Simulation</strong> tab anytime to watch the full arena.
            </li>
          </ol>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Compass className="w-4 h-4 text-emerald-600" />
            Using the Simulation &amp; Evaluation Pages
          </h3>
          <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <li className="flex items-start gap-2">
              <Layers className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-800">Obstacle-Aware A* vs Direct:</strong>{' '}
                Add pillars/blocks or pick a preset (Slalom, Chicane, Lab Racks) in the
                Simulation tab. Toggle <em>A*</em> vs <em>Dijkstra</em> vs <em>Direct</em>{' '}
                to see the robot reroute safely around inflated obstacle margins.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Hand className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-800">Mouse Draw &amp; Floor Sketching:</strong>{' '}
                If you are in dim lighting or want exact benchmark shapes, use{' '}
                <em>Mouse Draw</em> on the webcam view, <em>Sketch on Floor</em> in
                Simulation, or load Slide 11 benchmark shapes (Line, L, Circle, S-Curve,
                Square).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-800">Evaluation Metrics:</strong> Open the{' '}
                <strong>Evaluation</strong> tab to log runs, compare 1€ Filter ON vs OFF,
                export CSV data, and score usability with SUS &amp; NASA-TLX.
              </span>
            </li>
          </ul>
        </div>
      </div>

      {/* Tips for Best Tracking */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5 flex items-start gap-3">
        <Cpu className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 space-y-1">
          <div className="font-semibold text-slate-900">
            Tips for Reliable Internal Webcam Tracking
          </div>
          <p>
            Keep your hand 40–70 cm from the webcam with even front lighting (avoid a
            bright window directly behind you). Keep your palm generally facing the camera
            so MediaPipe cleanly separates index, middle, ring, and pinky landmarks.
          </p>
        </div>
      </div>
    </div>
  );
};
