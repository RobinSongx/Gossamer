<div align="center">

<h1>⊞ Gossamer</h1>

<p><strong>Real-Time 3D Soft-Matter Physics &amp; Physical Optics Lab in the Browser</strong></p>

<p>
  Zero external 3D models. Zero bitmap textures. 100% procedural WebGL2 GPGPU + CPU soft-matter
  simulations spanning five tactile materials, four live environments, and built-in EN / 中文 i18n.
</p>

<p>
  <a href="https://gossamer-3d.vercel.app/">
    <img src="https://img.shields.io/badge/Live_Demo-gossamer--3d.vercel.app-6366f1?style=for-the-badge" alt="Live Demo" />
  </a>
  <img src="https://img.shields.io/badge/Version-3.0.0-111827?style=for-the-badge" alt="Version 3.0.0" />
  <img src="https://img.shields.io/badge/Engine-WebGL2%20%C2%B7%20GPGPU-0ea5e9?style=for-the-badge" alt="WebGL2 GPGPU" />
  <img src="https://img.shields.io/badge/Assets-100%25%20Procedural-10b981?style=for-the-badge" alt="100% Procedural" />
</p>

<p>
  <strong><a href="https://gossamer-3d.vercel.app/">Launch Live Demo</a></strong>
  &nbsp;·&nbsp;
  <a href="#simulation-suites">Simulations</a>
  &nbsp;·&nbsp;
  <a href="#environments--ar-pipeline">Environments &amp; AR</a>
  &nbsp;·&nbsp;
  <a href="#quick-start">Quick Start</a>
  &nbsp;·&nbsp;
  <a href="./docs/ARCHITECTURE.md">Architecture</a>
  &nbsp;·&nbsp;
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

</div>

---

<p align="center">
  <a href="https://gossamer-3d.vercel.app/?sim=fur&env=studio"><img src="./docs/screenshots/fur-studio.png" width="49%" alt="Mochi-Puff Fur — 64 Volumetric Shells and 60,000 Marschner Hair Strands" /></a>
  <a href="https://gossamer-3d.vercel.app/?sim=jelly&env=highrise"><img src="./docs/screenshots/jelly-purin.png" width="49%" alt="Jelly Mochi Caramel Purin — 3D Cage Softbody in Cozy Desk Tilt-Shift View" /></a>
</p>
<p align="center">
  <a href="https://gossamer-3d.vercel.app/?sim=cloth&env=studio"><img src="./docs/screenshots/cloth-organza.png" width="49%" alt="Wet Organza and Silk Cloth — 96x96 Float32 XPBD with Capillary Wetness and Tear-Safe Seams" /></a>
  <a href="https://gossamer-3d.vercel.app/?sim=fluid&env=studio"><img src="./docs/screenshots/fluid-bubbles.png" width="49%" alt="Soap Bubble Plateau Cluster — Spherical Navier-Stokes and Thin-Film Interference" /></a>
</p>
<p align="center">
  <a href="https://gossamer-3d.vercel.app/?sim=fluid&env=studio"><img src="./docs/screenshots/fluid-caustics.png" width="49%" alt="Crystal Lagoon Shallow Water — Real-Time GPU Area-Ratio Caustics and Floating Mochi" /></a>
  <a href="https://gossamer-3d.vercel.app/?sim=grass&env=meadow"><img src="./docs/screenshots/grass-meadow.png" width="49%" alt="GPU Meadow Brush — 100,000 V-Folded Grass Blades under Cloud Sky" /></a>
</p>

<p align="center">
  <em>Click any preview above to launch that scene live at <a href="https://gossamer-3d.vercel.app/">gossamer-3d.vercel.app</a>.</em>
</p>

---

## Highlights

- **100% Procedural, Zero Asset Downloads** — Every creature mesh, follicle mask, fabric weave micro-normal, Sobel loam soil map, sky dome, and dusk desk scene is synthesized mathematically at runtime with zero `.glb`, `.hdr`, or image downloads.
- **Hybrid GPGPU + Zero-GC Physics** — Combines WebGL2 floating-point Ping-Pong FBO solvers (`128²` spherical Verlet fur, `96²` Float32 XPBD cloth & capillary wetness, `256²` spherical Navier-Stokes & shallow-water PDE) with allocation-free CPU solvers (`5×5×5` volumetric cage softbody with polar-decomposition shape matching, surface-tension raindrops).
- **Physically Inspired Optical Shading** — Marschner / Kajiya-Kay dual-lobe hair BSDF (`R / TRT / TT`), anisotropic warp/weft silk & Charlie Sheen velvet, wet-fiber total internal reflection darkening, $n = 1.333$ soap-film thin-film interference, Evan Wallace area-ratio dispersive GPU caustics, and Beer-Lambert subsurface gelatin absorption.
- **Unified Single-Renderer Studio** — All five modules share one `THREE.WebGLRenderer`, a synchronized 3-point lighting & 3D tilt-gravity uniform bus, dynamic `import()` lazy loading, an adaptive `GPU: High` / `Lite Mode` toggle, Works Gallery (`G`), Zen Mode (`Z`), and instant zero-reload EN / 中文 switching.

---

## Simulation Suites

| Module | Physics Solver | Rendering & Physical Optics | Direct Interactions & Presets | Live |
| :--- | :--- | :--- | :--- | :---: |
| **Fur**<br>`Mochi-Puff Fur` | `128×128` spherical Verlet Ping-Pong GPGPU + creature inertial coupling | 64 instanced volumetric shells + 60,000 20-segment cylindrical billboard strands, Marschner `R / TRT / TT`, Beer-Lambert volumetric self-shadowing | Pet & comb with comb-memory sheen, click to trigger boop shockwaves, AR tap-to-place<br>*Presets:* `Sakura Mochi`, `Golden Fluff`, `Midnight Velvet`, `Matcha Puff` | [Launch](https://gossamer-3d.vercel.app/?sim=fur&env=studio) |
| **Cloth**<br>`Wet Organza & Cape` | `96×96` Float32 XPBD/Verlet (8 substeps structural, shear & bend + analytical Mochi SDF collision) + `96×96` capillary wetness diffusion | Tear-safe per-cell topology (zero stringing), wet-fiber TIR darkening & translucency boost, warp/weft micro-normals, dual-axis silk sheen, Charlie Sheen velvet, iridescence | Switch `Veil Curtain` / `Mochi Cape`, `Grab`, `Wind`, `Wet Spray` (wet cling), `Tear` live seams, draggable `Push Glass Orb`<br>*Presets:* `Gossamer Organza`, `Liquid Silk`, `Midnight Velvet`, `Cashmere Knit` | [Launch](https://gossamer-3d.vercel.app/?sim=cloth&env=studio) |
| **Fluid**<br>`Bubbles, Basin & Rain Drops` | **Bubble:** `256²` spherical Navier-Stokes (`128²` Jacobi pressure) + 14-bubble Plateau cluster<br>**Basin:** `256²` 2.5D shallow-water wave PDE<br>**Drops:** Zero-GC surface-tension droplets (220 dynamic + 560 trails) with volume-conserving merge | **Bubble:** Thin-film soap interference ($n = 1.333$) + Plateau contact flats<br>**Basin:** Evan Wallace area-ratio dispersive GPU caustics + Beer-Lambert depth absorption<br>**Drops:** Wipeable condensation fog + hemispherical inverted lens refraction & crescent caustics | Swirl iridescence, drag bubbles to merge, double-click to pop; carve ripples & splash buoyant Mochi; draw droplets, wipe fog & steer slides with tilt gravity<br>*Presets:* `Opal Soap`, `Bubble Cluster`, `Crystal Lagoon`, `Rainy Window` | [Launch](https://gossamer-3d.vercel.app/?sim=fluid&env=studio) |
| **Jelly**<br>`Jelly Mochi & Purin` | Zero-GC embedded `5×5×5` 3D volumetric cage XPBD + 5-step quaternion polar-decomposition Oriented Shape Matching + sticky plate bounce | Trilinear skinning driving 2,451 body vertices & facial features, Beer-Lambert gelatin thickness absorption, backlit SSS, 2-layer parallax micro-bubbles, dripping caramel crown glaze | Pull & stretch ears or cheeks, click to slap & wobble, `Drop & Bounce`, toggle `Dessert Plate`, steer wobble with tilt gravity<br>*Presets:* `Caramel Purin`, `White Peach`, `Matcha Pudding`, `Starlight Slime` | [Launch](https://gossamer-3d.vercel.app/?sim=jelly&env=highrise) |
| **Grass**<br>`GPU Meadow Brush` | `256×256` live brush RGBA `DataTexture` (growth height, comb direction & tint) | 100,000 instanced 14-segment V-folded grass blades (45k in Lite), arc-length-preserving wind bend, procedural `512×512` seamless Sobel loam soil | Direct left-drag to `Grow`, `Mow / Cut`, and `Comb` blades; `Shift + Drag` to orbit; one-click `Clear Dirt` / `Fill Meadow`<br>*Presets:* `Spring Meadow`, `Golden Steppe`, `Cyber Grove`, `Sakura Lawn` | [Launch](https://gossamer-3d.vercel.app/?sim=grass&env=meadow) |

---

## Environments & AR Pipeline

Every simulation adapts its framing, lighting response, and real-time shadow proxy across four procedural environments sharing a unified lighting bus:

| Environment | Query Param | Highlights | Live |
| :--- | :--- | :--- | :---: |
| **Studio** | `?env=studio` | Dark cyclorama stage with high-contrast 3-point studio lighting to emphasize specular lobes, thin-film iridescence, and caustics. | [Try Studio](https://gossamer-3d.vercel.app/?sim=fur&env=studio) |
| **Cloud Sky** | `?env=meadow` | 360° procedural sunlit sky dome with drifting volumetric-style clouds and cool sky hemisphere scatter. | [Try Cloud Sky](https://gossamer-3d.vercel.app/?sim=grass&env=meadow) |
| **Cozy Desk** | `?env=highrise` | Miniature dusk walnut desk scene (`0.25×` tabletop framing) with analytical smooth-union soft shadows and zero-WebGL-cost CSS tilt-shift bokeh. | [Try Cozy Desk](https://gossamer-3d.vercel.app/?sim=jelly&env=highrise) |
| **AR View** | `?env=ar` | Live webcam feed with lightweight client-side `160×90` CV light temperature/direction estimation (10 Hz), horizon & feature-point plane detection, mirror/flip controls, and tap-to-place anchors. | [Try AR View](https://gossamer-3d.vercel.app/?sim=fur&env=ar) |

> [!TIP]
> **AR View** requires HTTPS (or `localhost`) for browser camera access. If camera permissions are declined or unavailable, Gossamer seamlessly falls back to a simulated AR room feed so lighting estimation and placement remain testable.

---

## Controls, Shortcuts & URL Deep-Linking

### Keyboard & Sensor Controls

| Input | Action |
| :--- | :--- |
| `G` | Open or close the **Works Gallery** card showcase |
| `Z` | Toggle **Zen Mode** (hides all HUD chrome for distraction-free viewing) |
| `Esc` | Close the Works Gallery or exit Zen Mode |
| `↑` `↓` `←` `→` *(with `Tilt: ON`)* | Steer 3D gravity on desktop (mobile devices bind directly to `DeviceOrientationEvent` gyroscope, including iOS permission flow) |
| `Shift + Drag` *(Grass)* | Orbit camera while left-drag remains dedicated to terrain painting |

### URL Query Parameters

Share or embed any specific combination of simulation, environment, physics tier, and UI language:

| Parameter | Values | Default |
| :--- | :--- | :--- |
| `sim` | `fur` \| `cloth` \| `fluid` \| `jelly` \| `grass` | `fur` |
| `env` | `studio` \| `meadow` \| `highrise` \| `ar` | `studio` |
| `physics` | `high` \| `lite` *(also supports legacy `gpuFur=0` / `mode=webgl`)* | `high` |
| `lang` | `en` \| `zh` *(persisted in `localStorage`, auto-detects browser locale)* | Auto |

**Example deep links:**

- Caramel Purin on the dusk desk: `https://gossamer-3d.vercel.app/?sim=jelly&env=highrise`
- Wet Organza cloth in Lite mode: `https://gossamer-3d.vercel.app/?sim=cloth&env=studio&physics=lite`
- GPU Meadow Brush in Chinese UI: `https://gossamer-3d.vercel.app/?sim=grass&env=meadow&lang=zh`

---

## Quick Start

### Prerequisites

- **Node.js** `20+`
- Any modern **WebGL2**-capable browser (Chrome, Edge, Safari, or Firefox)

### Run Locally

```bash
git clone https://github.com/RobinSongx/Gossamer.git
cd Gossamer
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Build & Self-Host

```bash
npm run lint    # Static type check (tsc --noEmit)
npm run build   # Code-split production bundle -> dist/
npm start       # Zero-dependency Node ESM server (PORT=3000, serves dist/)
```

> [!NOTE]
> `npm run build` outputs a pure static bundle in `dist/` with per-module dynamic `import()` splitting—ready for zero-config deployment on Vercel, Netlify, or Cloudflare Pages. For containerized or Node hosting, `server.js` provides a zero-dependency ESM static server with SPA routing fallback, traversal guards, and `/healthz` health checks.

---

## Architecture Overview

Gossamer runs as a **single-renderer SPA**: one shared WebGL2 `THREE.WebGLRenderer` and `THREE.Scene` coordinate five lazily mounted simulation modules. Inactive modules are unmounted from the render graph and skip all GPGPU passes, keeping VRAM low and module switching instantaneous.

```mermaid
flowchart TD
  Main["src/main.js (SPA Orchestrator & Zero-GC Loop)"]
  Bus["src/core/lightingBus.js (Lighting, Wind & Gravity Bus)"]
  Gravity["src/core/gravitySensor.js (Gyroscope & Key Tilt)"]
  Env["src/core/environments.js (Studio / Cloud Sky / Cozy Desk / AR CV)"]
  UI["src/core/uiShell.js (Schema-Driven Glass UI & i18n)"]
  Solver["src/core/gpgpuSolver.js (WebGL2 Ping-Pong / WebGPU-Ready Contract)"]

  Main --> Bus & Gravity & Env & UI
  Main --> Fur["src/sims/fur (64 Shells + 60k Strands + 128² Verlet)"]
  Main --> Cloth["src/sims/cloth (96² Float32 XPBD + Wetness + Tear)"]
  Main --> Fluid["src/sims/fluid (Bubble NS + Water Caustics + Rain Drops)"]
  Main --> Jelly["src/sims/jelly (5³ Cage PBD + Polar Shape Matching)"]
  Main --> Grass["src/sims/grass (100k V-Folded Blades + Live Brush)"]

  Gravity --> Bus
  Bus --> Env & Fur & Cloth & Fluid & Jelly & Grass
  Fur & Cloth & Fluid -.-> Solver
```

### Project Layout

```text
Gossamer/
├── index.html                  # Primary SPA entry point
├── grass.html                  # Legacy shortcut redirecting to ?sim=grass
├── server.js                   # Zero-dependency Node ESM production server (/healthz)
├── style.css                   # Glassmorphic UI, Zen mode, Works Gallery & mobile sheet styles
├── docs/
│   ├── ARCHITECTURE.md         # Deep dive: GLSL optics, FBO budgets & WebGPU/TSL roadmap
│   └── screenshots/            # Live captured visuals for all five modules
└── src/
    ├── main.js                 # Lazy module registry, pointer raycast router & render loop
    ├── core/
    │   ├── environments.js     # 4 procedural environments + 160x90 AR CV lighting/plane tracker
    │   ├── gpgpuSolver.js      # Float/HalfFloat RTT probing, Ping-Pong FBOs & solver contract
    │   ├── gravitySensor.js    # Cross-platform 3D gravity vector (DeviceOrientation + Arrow keys)
    │   ├── i18n.js             # Zero-reload EN / 中文 dictionary & locale persistence
    │   ├── lightingBus.js      # Shared lighting, time, wind & gravity uniforms
    │   ├── mathUtils.js        # Deterministic PRNG, sanitization & shared Mochi SDF GLSL
    │   └── uiShell.js          # Schema-driven controls, Works Gallery, Zen mode & Bottom Sheet
    └── sims/
        ├── fur/                # Mochi-Puff geometry, 64 shells, 60k strands & spherical Verlet
        ├── cloth/              # Float32 XPBD, capillary wetness, tear-safe mesh & micro-fiber BRDF
        ├── fluid/              # Bubble NS, 14-bubble Plateau cluster, water caustics & rain drops
        ├── jelly/              # 5x5x5 volumetric cage softbody, trilinear skinning & gelatin shaders
        └── grass/              # 100k instanced grass blades, live paint DataTexture & Sobel soil
```

### Performance & Hardware Adaptation

- **Graceful Precision Fallback**: `probeFloatRTTSupport()` automatically negotiates `FloatType` (`EXT_color_buffer_float`) → `HalfFloatType` → `CPU Lite` so every simulation stays playable across desktop GPUs and mobile browsers.
- **GPU High / Lite Mode**: One-click toggle in the bottom-left dock scales solver iteration counts and blade/strand density for battery-friendly playback across desktop and mobile devices.
- **WebGPU / TSL Ready**: Solvers expose a clean `descriptor` / `step()` / `getStateTextures()` / `dispose()` contract designed for future Three.js `WebGPURenderer` compute shader upgrades while retaining WebGL2 fallback.

> [!NOTE]
> For detailed mathematical formulations (Marschner BSDF, XPBD tear masks, thin-film optical path difference, Evan Wallace area-ratio caustics, and per-module FBO memory budgets), read **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**.
