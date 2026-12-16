# GestureNav — Markerless Fingertip-Driven Path Definition for Human-Guided Robot Navigation

A software-only web implementation of **GestureNav** (HCI Digital Assignment 1, Topic No. 10 — VIT Chennai). Track your index fingertip in real time using a standard internal laptop webcam (no markers, gloves, or external hardware required), convert air-drawn strokes into obstacle-aware robot waypoints, and execute them on a simulated 2-wheel differential-drive robot.

---

## System Pipeline

GestureNav runs an 8-stage real-time pipeline completely inside your browser:

1. **Mirrored Webcam Capture (`getUserMedia`)** — Captures frames from your internal or USB webcam (target 720p @ 30 FPS) with mirror flip.
2. **Hand Landmark Detection (`@mediapipe/tasks-vision`)** — Detects 21 3D hand keypoints in real time using bundled local WASM & `hand_landmarker.task` assets.
3. **Adaptive Fingertip Smoothing (1€ Filter)** — Applies Casiez et al. (2012) 1€ low-pass filtering to Landmark #8 (index fingertip) to suppress jitter at slow speeds while minimizing lag during fast motion.
4. **Gesture State Machine** — Debounced temporal state machine with dwell rings (`DRAW`, `PAUSE`, `CLEAR`, `CONFIRM`).
5. **Path Simplification (Ramer–Douglas–Peucker)** — Compresses dense fingertip strokes into clean robot waypoints controlled by `rdpEpsilonM`.
6. **Coordinate Mapping (4-Point Projective Homography)** — Computes a 3×3 homography matrix $H$ via Direct Linear Transform (DLT) from a draggable 4-corner calibration quad to a $4.0\,\text{m} \times 3.0\,\text{m}$ robot arena.
7. **Obstacle-Aware Path Planning (A\* / Dijkstra / Direct)** — Builds a 2D occupancy grid with robot-radius + safety-margin inflation and plans collision-free trajectories using A\* with line-of-sight string-pulling (plus Dijkstra baseline and Direct mode).
8. **Differential-Drive Robot Simulator (Pure Pursuit)** — Drives a 2-wheel rover ($0.32\,\text{m} \times 0.26\,\text{m}$, rear caster, animated DC wheels, sensor cone, simulated L298N PWM telemetry) along the planned trajectory.

---

## Prerequisites

- **Node.js** v18+ (tested on v24.14.1) and **npm** v9+
- A modern Chromium browser (**Google Chrome** or **Microsoft Edge** recommended for WebGL + webcam access)
- An internal or USB **webcam** *(optional — a built-in **Mouse Draw** mode and **Floor Sketch** tool are also included for testing without a camera)*

---

## Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/sat98k/gesturenav.git
   cd gesturenav
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```
   *(MediaPipe WASM runtime files in `public/wasm/` and the `hand_landmarker.task` model in `public/models/` are already included in the repository for reliable local loading.)*

3. **Start the development server**
   ```bash
   npm run dev
   ```
   Open the local URL printed in the terminal (by default `http://localhost:5173/`).

4. **Build for production (optional)**
   ```bash
   npm run build
   npm run preview
   ```

---

## How to Use

### 1. Live Studio (Webcam Gesture Input & Operating Modes)
1. Open the app and grant **Camera** permission when your browser prompts.
2. Sit roughly **40–70 cm** from your webcam with even front lighting.
3. Choose an operating mode:
   - **Sketch-First (`Auto-Chase: OFF`, default):** Draw your full path first, optionally rotate it with **✌️ Peace + Tilt**, then hold **🤏 Pinch** (or click **Execute Robot**) to launch from `START` to `GOAL`.
   - **Live Auto-Chase (`Auto-Chase: LIVE ON`):** The robot chases your fingertip path immediately as you draw or rotate without needing Pinch, bridging safely around obstacles from its current position via A\*.
4. *(Optional)* Click **4-Pt Calibrate** and drag the four corner handles (`TL`, `TR`, `BR`, `BL`) to frame the region in front of your webcam, then click **Done Calibrating**.
5. Control the stroke using mid-air hand gestures:

| Hand Gesture | State | Hold Time | Action |
| :--- | :--- | :--- | :--- |
| **Index finger up** (middle, ring, pinky curled) | `DRAW` | Instant (~90 ms) | Records fingertip coordinates into the path |
| **Open palm** (3+ fingers extended) | `PAUSE` | Instant (~90 ms) | Pauses drawing without clearing the stroke |
| **Peace sign + hand tilt** (index + middle up, ring + pinky curled) | `ROTATE` | Live dial | Tilt your hand left/right to rotate the entire drawn path around its center |
| **Closed fist** (all 4 fingers curled) | `CLEAR` | Hold ~0.65 s | Clears the active stroke and resets the robot |
| **Pinch** (thumb tip + index tip touching) | `CONFIRM` | Hold ~0.55 s | Simplifies waypoints, runs planner, and starts the robot |

- **No camera / dim lighting?** Click **Mouse Draw** on the webcam toolbar to draw directly on the video canvas with your mouse or trackpad, or use the **Clear (Fist)** / **Execute Robot (Pinch)** buttons below the controls.
- **Compare Smoothing:** Toggle **1€ Smoothing: ON / OFF** and adjust **Min Cutoff**, **Beta**, and **RDP Epsilon** sliders in real time.

### 2. Simulation Page
Switch to the **Simulation** tab for the full robotics arena:
- **Arena Tools:**
  - **Drag Obstacles:** Reposition circular pillars or rectangular blocks anywhere on the $4.0\,\text{m} \times 3.0\,\text{m}$ floor, or click **+ Pillar** / **+ Block** / **Remove Selected**.
  - **Sketch on Floor:** Draw a route directly onto the metric arena floor with your mouse.
  - **Place Robot:** Click anywhere on the floor to reposition the robot.
- **Planner & Controller Tuning:** Switch between **A\* (Aware)**, **Dijkstra**, and **Direct**; tune **RDP Tolerance**, **Pure-Pursuit Lookahead ($L_d$)**, and **Max Robot Speed**.
- **Scenarios & Benchmark Shapes:** Load obstacle layouts (*Open Floor*, *Slalom Cones*, *Chicane Wall*, *Lab Racks*) or Slide 11 benchmark shapes (*Line*, *L-Shape*, *Circle*, *S-Curve*, *Square*).
- **Telemetry & Manual Override:** Inspect live pose $(x, y, \theta)$, left/right DC wheel velocities ($v_L, v_R$) and simulated PWM, obstacle clearance, or drive manually with the **FWD / LEFT / REV / RIGHT** D-pad.

### 3. Evaluation Page
Switch to the **Evaluation** tab to measure HCI & navigation performance:
- View live **Mean Path Error (cm)**, **Max Error (cm)**, **RMSE (cm)**, **RDP Compression Ratio**, **Drawing & Execution Time (s)**, and **Task Completion (%)**.
- Click **Log Current Run** after executing a path to record trials into the comparison table (**1€ ON avg** vs. **1€ OFF avg**) and export results via **Export CSV**.
- Complete the interactive **SUS (System Usability Scale)** and **NASA-TLX** workload panels.

---

## Troubleshooting Internal Webcams (Windows / Lenovo)

If the app reports *"Internal Webcam Paused or Unavailable"* or `"Could not access webcam"`:
1. **Check physical camera kill switch / privacy shutter:** Many laptops (such as Lenovo LOQ / IdeaPad / Legion) have a physical electronic camera switch on the side edge of the chassis or an `Fn + F8` camera hotkey that disconnects the USB camera from Windows. Flip it **ON**.
2. **Check Windows Privacy Settings:** Go to *Settings → Privacy & security → Camera* and ensure **Camera access** and **Let desktop apps access your camera** are enabled.
3. **Use Chrome or Edge:** Ensure no other app (Zoom, Teams, Camera app) holds an exclusive lock on the camera, and open `http://localhost:5173/` in Chrome or Edge.

---

## Project Structure

```text
gesturenav/
├── public/
│   ├── models/hand_landmarker.task   # Local MediaPipe 21-landmark hand model
│   └── wasm/                         # Local MediaPipe Tasks Vision WASM files
├── src/
│   ├── core/
│   │   ├── oneEuroFilter.ts          # 1€ adaptive low-pass filter (Casiez et al.)
│   │   ├── gestureClassifier.ts      # 21-landmark classifier & dwell state machine
│   │   ├── rdp.ts                    # Ramer-Douglas-Peucker simplification
│   │   ├── homography.ts             # 4-point DLT homography solver
│   │   ├── planner.ts                # Occupancy grid, A*, Dijkstra & string-pulling
│   │   ├── robotController.ts        # Differential-drive kinematics & Pure Pursuit
│   │   └── metrics.ts                # Path error, shapes, presets, SUS scoring
│   ├── components/
│   │   ├── WebcamTracker.tsx         # Webcam capture, MediaPipe loop & 4-pt calibration
│   │   ├── RobotArenaCanvas.tsx      # 2D arena & articulated rover renderer
│   │   ├── StudioPage.tsx            # Live Studio split view + pipeline strip
│   │   ├── SimulationPage.tsx        # Full simulation controls & telemetry
│   │   ├── EvaluationPage.tsx        # Error metrics, trial logger, CSV, SUS/NASA-TLX
│   │   └── GuidePage.tsx             # Built-in user guide
│   ├── types/gesturenav.ts           # TypeScript interfaces
│   └── App.tsx                       # Main application state & 60 Hz sim loop
├── package.json
└── vite.config.ts
```

---

## License

MIT
