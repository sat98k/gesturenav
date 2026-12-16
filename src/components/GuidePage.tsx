import React from 'react';
import {
  BarChart3,
  BookOpen,
  Bot,
  Camera,
  Compass,
  Cpu,
  Gamepad2,
  Hand,
  Layers,
  ShieldCheck,
  Sliders,
  Zap,
} from 'lucide-react';

export const GuidePage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-6">
      {/* Intro Banner */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-6">
        <div className="flex items-center gap-2.5 mb-2">
          <BookOpen className="w-5 h-5 text-teal-600" />
          <h2 className="text-lg font-bold text-slate-900">
            GestureNav Complete Operator Guide
          </h2>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          GestureNav lets you guide a 2-wheel differential-drive robot using your internal
          laptop webcam (no gloves, markers, or ESP32 hardware needed) or with your mouse.
          Follow this guide to switch between <strong>Sketch-First</strong> and{' '}
          <strong>Live Auto-Chase</strong> modes, use all 5 hand gestures, tune the A*
          planner &amp; Pure-Pursuit controller, and log evaluation trials.
        </p>
      </div>

      {/* Section 1: Operating Modes */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-600" />
          1. Choosing an Operating Mode
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
            <div className="font-semibold text-slate-900">
              Mode A: Sketch-First (Auto-Chase OFF — Default)
            </div>
            <p className="leading-relaxed">
              Best for planned routes, shape benchmarks, and clean HCI evaluation trials:
            </p>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Draw your full route in mid-air with <strong>☝ Index Up</strong> (or{' '}
                <em>Mouse Draw</em> / <em>Sketch on Floor</em>).
              </li>
              <li>
                Optionally adjust its orientation using <strong>✌️ Peace + Tilt</strong>.
              </li>
              <li>
                Hold <strong>🤏 Pinch</strong> (~0.55 s) or click{' '}
                <strong>Run Path / Execute Robot</strong> to place the robot at{' '}
                <code>START</code> and drive it to <code>GOAL</code>.
              </li>
            </ol>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 space-y-1.5">
            <div className="font-semibold text-amber-900">
              Mode B: Live Auto-Chase (Auto-Chase ON)
            </div>
            <p className="leading-relaxed">
              Best for real-time interactive steering — the robot chases your fingertip
              immediately without needing Pinch:
            </p>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Click <strong>Auto-Chase: OFF → LIVE ON</strong> in Live Studio or
                Simulation.
              </li>
              <li>
                Start drawing anywhere in the arena. If the robot is away from your stroke
                start, A* automatically plans a collision-free bridge around obstacles to
                join your path.
              </li>
              <li>
                Extend the stroke or tilt with <strong>✌️ Peace</strong> mid-run and the
                robot updates its route continuously from its current position.
              </li>
            </ol>
          </div>
        </div>
      </div>

      {/* Section 2: All 5 Hand Gestures */}
      <div className="space-y-2">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 px-1">
          <Hand className="w-4 h-4 text-teal-600" />
          2. Hand Gesture Controls (Webcam)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            {
              title: '1. Index Finger Up → DRAW',
              badge: 'Instant',
              color: 'border-emerald-200 bg-emerald-50 text-emerald-700',
              desc: 'Raise only your index finger (curl middle, ring, pinky). Move your fingertip inside the workspace quad to trace a path.',
            },
            {
              title: '2. Open Palm → PAUSE',
              badge: 'Instant',
              color: 'border-amber-200 bg-amber-50 text-amber-700',
              desc: 'Open 3 or more fingers to pause recording without clearing. Reposition your hand, then point Index Up again to continue.',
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
              desc: 'Make a closed fist and hold until the circular ring fills. Clears the stroke and resets the robot to IDLE.',
            },
            {
              title: '5. Pinch → EXECUTE',
              badge: 'Hold ~0.55s',
              color: 'border-blue-200 bg-blue-50 text-blue-700',
              desc: 'Touch thumb tip and index tip together until the ring fills to dispatch the robot from START to GOAL.',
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
              <h4 className="text-sm font-semibold text-slate-900">{card.title}</h4>
              <p className="text-xs text-slate-600 leading-relaxed">{card.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Section 3: Operating the Robot Simulator */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Bot className="w-4 h-4 text-teal-600" />
            3. Operating the Robot &amp; Arena
          </h3>
          <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <li className="flex items-start gap-2">
              <Compass className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-800">Arena Tools:</strong> Select{' '}
                <em>Drag Obstacles</em> to move pillars/blocks, <em>+ Pillar</em> /{' '}
                <em>+ Block</em> to add new obstacles, <em>Sketch on Floor</em> to draw
                directly on the map, or <em>Place Robot</em> to relocate the rover.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Layers className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-800">Planners (A* / Dijkstra / Direct):</strong>{' '}
                <strong>A*</strong> and <strong>Dijkstra</strong> route safely around the
                inflated red obstacle safety zone. <strong>Direct</strong> ignores
                obstacles and follows raw RDP waypoints (useful to test collision stops).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Gamepad2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-800">Manual Override &amp; Recovery:</strong>{' '}
                Hold <strong>FWD / LEFT / REV / RIGHT</strong> to drive manually anytime.
                If the robot enters <code>COLLISION_STOP</code>, back it out with{' '}
                <strong>REV</strong>, click <strong>Reset Robot</strong>, or drag the
                blocking obstacle aside.
              </span>
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-violet-600" />
            4. Tuning Filters &amp; Controller Parameters
          </h3>
          <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <li>
              <strong className="text-slate-800">1€ Min Cutoff (Jitter):</strong> Lower
              values (<code>0.5–1.0</code>) suppress hand shake during slow drawing; higher
              values reduce smoothing.
            </li>
            <li>
              <strong className="text-slate-800">1€ Beta (Speed Lag):</strong> Higher
              values (<code>0.08–0.25</code>) keep the cursor snappy during fast strokes.
            </li>
            <li>
              <strong className="text-slate-800">RDP Tolerance (cm):</strong> Controls
              waypoint count (target 10–30). Lower tolerance preserves fine curves; higher
              tolerance produces straighter segments.
            </li>
            <li>
              <strong className="text-slate-800">Pure-Pursuit Lookahead (Ld):</strong>{' '}
              Shorter lookahead (<code>0.16–0.24 m</code>) makes the robot hug sharp turns
              tightly; longer lookahead (<code>0.40–0.60 m</code>) creates smooth wide
              arcs.
            </li>
            <li>
              <strong className="text-slate-800">Max Robot Speed &amp; Sim Speed:</strong>{' '}
              Adjust physical rover velocity (<code>m/s</code>) and simulation playback
              multiplier (<code>0.5x–2x</code>).
            </li>
          </ul>
        </div>
      </div>

      {/* Section 4: Webcam Calibration & Evaluation */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Camera className="w-4 h-4 text-teal-600" />
            5. Webcam Setup &amp; 4-Point Calibration
          </h3>
          <ol className="space-y-1.5 text-xs text-slate-600 list-decimal list-inside leading-relaxed">
            <li>
              Sit <strong>40–70 cm</strong> from your webcam with even front lighting.
            </li>
            <li>
              If the camera doesn&apos;t start on a laptop (e.g. Lenovo LOQ), check the
              physical camera shutter switch on the side edge or <code>Fn + F8</code>.
            </li>
            <li>
              Click <strong>4-Pt Calibrate</strong> on the webcam panel to drag the 4
              corners (<code>TL</code>, <code>TR</code>, <code>BR</code>, <code>BL</code>)
              so your comfortable hand reach maps across the full 4 m × 3 m robot arena.
            </li>
          </ol>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-600" />
            6. Running Evaluation Trials
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                In <strong>Simulation</strong>, load Slide 11 shapes (<em>Line</em>,{' '}
                <em>L-Shape</em>, <em>Circle</em>, <em>S-Curve</em>, <em>Square</em>) and
                run with <strong>1€ Smoothing ON vs. OFF</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Cpu className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                Open <strong>Evaluation</strong> and click <strong>Log Current Run</strong>{' '}
                to record Mean Error, RMSE, Waypoints, and Completion %, then export your
                table with <strong>Export CSV</strong>.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
};
