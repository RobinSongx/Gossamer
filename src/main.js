import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createLightingBus } from './core/lightingBus.js';
import { createEnvironmentManager, sanitizeEnvId } from './core/environments.js';
import { createUIShell } from './core/uiShell.js';
import { createFurSimulation } from './sims/fur/index.js';
import { createClothSimulation } from './sims/cloth/index.js';
import { createFluidSimulation } from './sims/fluid/index.js';
import { createGrassSimulation } from './sims/grass/index.js';

const container = document.getElementById('canvas-container');
const uiContainer = document.getElementById('ui-root');
const hudHint = document.getElementById('hud-hint');

function setHudHint(text) {
  if (hudHint) hudHint.textContent = text;
}

// Parse URL query parameters (?sim=fur|cloth|fluid|grass&env=studio|meadow|highrise|ar&physics=lite|high)
const urlParams = new URLSearchParams(window.location.search);
const forceLite =
  urlParams.get('gpuFur') === '0' ||
  urlParams.get('mode') === 'webgl' ||
  urlParams.get('physics') === 'lite';
let gpuHighEnabled = !forceLite;

const SIM_CATALOG = [
  { id: 'fur', label: 'Fur', accentColor: '#ff8fb1', factory: createFurSimulation },
  { id: 'cloth', label: 'Cloth', accentColor: '#93c5fd', factory: createClothSimulation },
  { id: 'fluid', label: 'Fluid', accentColor: '#67e8f9', factory: createFluidSimulation },
  { id: 'grass', label: 'Grass', accentColor: '#4ade80', factory: createGrassSimulation }
];
const ALLOWED_SIM_IDS = new Set(SIM_CATALOG.map((s) => s.id));
const requestedSim = urlParams.get('sim');
const initialSimId = requestedSim && ALLOWED_SIM_IDS.has(requestedSim) ? requestedSim : 'fur';
const initialEnvId = sanitizeEnvId(urlParams.get('env'), 'studio');

// Shared lighting & wind state synchronized across environments, Three.js lights, and all simulation shaders
const lightingState = {
  environment: initialEnvId,
  keyColor: '#fff7ed',
  lightAngle: -74,
  lightIntensity: 1.35,
  rimIntensity: 1.35,
  windStrength: 0.95
};

// 1. Single Shared WebGL2 Renderer (alpha: true so CSS gradients or live AR webcam shine through)
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  alpha: true
});
let targetDPR = Math.min(window.devicePixelRatio || 1, 2);
let currentDPR = targetDPR;
let isRecordMode = false;
let autoFPSGuard = false;
let lowFpsFrames = 0;
let highFpsFrames = 0;

renderer.setPixelRatio(currentDPR);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// 2. Shared Scene, Camera & OrbitControls
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 85);
camera.position.set(0.0, 0.45, 6.4);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 1.4;
controls.maxDistance = 24.0;
controls.maxPolarAngle = Math.PI * 0.62;
controls.target.set(0, 0.05, 0);

// 3. Synchronized 3-Point Studio Lighting Rig + Shared Lighting Bus
const keyLight = new THREE.DirectionalLight('#fff7ed', lightingState.lightIntensity * 1.4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.bias = -0.0005;
keyLight.shadow.radius = 2.5;
keyLight.shadow.camera.left = -2.2;
keyLight.shadow.camera.right = 2.2;
keyLight.shadow.camera.top = 2.2;
keyLight.shadow.camera.bottom = -2.2;
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 10.0;
keyLight.shadow.camera.updateProjectionMatrix();
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight('#c4b5fd', lightingState.rimIntensity * 1.2);
rimLight.position.set(-2.4, 1.8, -3.2);
scene.add(rimLight);

const hemiLight = new THREE.HemisphereLight('#f5d0fe', '#1e1b4b', 0.85);
scene.add(hemiLight);

const lightingBus = createLightingBus(lightingState);

function syncLighting() {
  lightingBus.syncFromLightingState({ keyLight, rimLight }, lightingState);
}

// 4. Shared Multi-Environment Manager (Studio, Cloud Sky, Cozy Desk, AR Camera)
const envManager = createEnvironmentManager({
  scene,
  renderer,
  container,
  keyLight,
  rimLight,
  hemiLight,
  lightingBus,
  camera
});

// 5. Lazy Simulation Module Registry
const simInstances = new Map();
let activeSim = null;
let tapToPlaceEnabled = true;

function getOrCreateSimulation(simId) {
  if (simInstances.has(simId)) {
    return simInstances.get(simId);
  }
  const entry = SIM_CATALOG.find((s) => s.id === simId) || SIM_CATALOG[0];
  const instance = entry.factory({
    renderer,
    lightingBus,
    initialGpuHigh: gpuHighEnabled
  });
  scene.add(instance.root);
  simInstances.set(simId, instance);
  return instance;
}

function applyCameraFramingForActiveSim() {
  if (!activeSim) return;
  const isMobile = window.matchMedia('(max-width: 768px)').matches;
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const framing = activeSim.getCameraFraming(lightingState.environment, isMobile, aspect);
  if (!framing) return;
  controls.target.set(framing.target[0], framing.target[1], framing.target[2]);
  camera.position.set(framing.position[0], framing.position[1], framing.position[2]);
  controls.minDistance = framing.minDistance;
  controls.maxDistance = framing.maxDistance;
  controls.maxPolarAngle = activeSim.id === 'grass' ? Math.PI * 0.47 : Math.PI * 0.65;
  controls.update();
}

function applyEnvironmentPreset(envId) {
  const safeEnv = sanitizeEnvId(envId, 'studio');
  lightingState.environment = safeEnv;

  const envPreset = envManager.setEnvironment(safeEnv);
  if (envPreset) {
    if (envPreset.keyColor !== undefined) lightingState.keyColor = envPreset.keyColor;
    lightingState.lightAngle = envPreset.lightAngle;
    lightingState.lightIntensity = envPreset.lightIntensity;
    lightingState.rimIntensity = envPreset.rimIntensity;
    lightingState.windStrength = envPreset.windStrength;
  }

  if (activeSim && activeSim.applyEnvironment) {
    activeSim.applyEnvironment(safeEnv);
  }
  applyCameraFramingForActiveSim();
  syncLighting();
  uiShell.setActiveEnvironmentUI(safeEnv);
  uiShell.syncLightingUI();
  if (activeSim) {
    setHudHint(activeSim.getHintText(safeEnv));
  }
}

function switchSimulation(simId) {
  if (!ALLOWED_SIM_IDS.has(simId)) return;
  if (activeSim && activeSim.id === simId) return;

  if (activeSim) {
    activeSim.unmount();
  }

  activeSim = getOrCreateSimulation(simId);
  activeSim.setHighPhysicsMode(gpuHighEnabled);
  activeSim.applyEnvironment(lightingState.environment);
  activeSim.mount();

  uiShell.setActiveSimulationUI(simId);
  uiShell.renderModuleControls(activeSim, activeSim.state, (key, value) => {
    activeSim.onParamChange(key, value);
    if (key === 'fluidMode' || key === 'formMode') {
      applyCameraFramingForActiveSim();
      setHudHint(activeSim.getHintText(lightingState.environment));
    }
  });
  uiShell.syncModuleUI();

  applyCameraFramingForActiveSim();
  setHudHint(activeSim.getHintText(lightingState.environment));

  // Sync URL cleanly without page reload
  try {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('sim', simId);
    window.history.replaceState({}, '', nextUrl.toString());
  } catch (_e) {
    // Ignore history restrictions in sandboxed iframes
  }
}

// 6. Build Unified Schema-Driven Glass UI Shell
const uiShell = createUIShell({
  uiContainer,
  simulations: SIM_CATALOG,
  activeSimId: initialSimId,
  lightingState,
  gpuHighEnabled,
  onSelectSim: (simId) => switchSimulation(simId),
  onSelectEnv: (envId) => applyEnvironmentPreset(envId),
  onToggleGpuHigh: (enabled) => {
    gpuHighEnabled = Boolean(enabled);
    if (activeSim) {
      const actual = activeSim.setHighPhysicsMode(gpuHighEnabled);
      gpuHighEnabled = actual;
    }
    uiShell.setGpuHighUI(gpuHighEnabled);
    setHudHint(
      gpuHighEnabled
        ? 'GPU Physics: High · Full GPGPU resolution & high-iteration solvers'
        : 'Lite Mode · Lightweight solvers for maximum battery & frame rate'
    );
  },
  onLightingChange: () => {
    syncLighting();
  },
  onARAction: (action, value) => {
    switch (action) {
      case 'arToggleMirror':
        uiShell.setMirrorLabel(envManager.toggleMirror());
        break;
      case 'arFlipCamera':
        envManager.flipCamera();
        break;
      case 'arToggleTapPlace':
        tapToPlaceEnabled = Boolean(value);
        break;
      case 'arToggleLightEst':
        envManager.setLightEstimationEnabled(Boolean(value));
        setHudHint(
          value
            ? 'AR Light Estimation ON · Sampling webcam color temperature, key direction & brightness'
            : 'AR Light Estimation OFF · Restored neutral studio AR lighting'
        );
        break;
      case 'arResetPosition':
        if (activeSim && activeSim.onARReset) activeSim.onARReset();
        envManager.resetARAnchor();
        setHudHint('Reset AR anchor to center · Tap screen to place on detected surface');
        break;
      default:
        break;
    }
  }
});

// Wire AR live telemetry callbacks to UI Shell
envManager.onARStatusChange((statusText, isLive) => {
  uiShell.setARStatus(statusText, isLive);
});
envManager.onPlaneDetected((planeInfo) => {
  uiShell.setARPlaneStatus(
    planeInfo.surfaceType,
    planeInfo.planeY,
    planeInfo.confidence,
    planeInfo.featureCount
  );
});
envManager.onLightEstimated((lightInfo) => {
  if (lightingState.environment !== 'ar') return;
  if (!lightInfo.isManualReset && !envManager.isLightEstimationEnabled()) return;
  lightingState.keyColor = lightInfo.keyColor;
  lightingState.lightAngle = lightInfo.lightAngle;
  lightingState.lightIntensity = lightInfo.lightIntensity;
  lightingState.rimIntensity = lightInfo.rimIntensity;
  syncLighting();
  uiShell.setARLightStatus(lightInfo);
});

// Initialize default simulation & environment
switchSimulation(initialSimId);
applyEnvironmentPreset(initialEnvId);

// 7. Unified Interactive 3D Pointer Routing
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2(0, 0);
const pointerDownPos = { x: 0, y: 0 };
let lastClickTime = 0;

function isEventOnUIOverlay(e) {
  return Boolean(
    e.target &&
      typeof e.target.closest === 'function' &&
      (e.target.closest('#ui-root') ||
        e.target.closest('#page-nav') ||
        e.target.closest('#scene-nav') ||
        e.target.closest('#gpu-mode-pill') ||
        e.target.closest('#mobile-controls-btn') ||
        e.target.closest('#mobile-sheet-backdrop'))
  );
}

window.addEventListener('pointermove', (e) => {
  if (isEventOnUIOverlay(e)) return;
  pointerNDC.x = (e.clientX / window.innerWidth) * 2.0 - 1.0;
  pointerNDC.y = -(e.clientY / window.innerHeight) * 2.0 + 1.0;
  raycaster.setFromCamera(pointerNDC, camera);

  const consumed = activeSim
    ? activeSim.onPointerMove({ raycaster, pointerNDC, camera, container, event: e })
    : false;

  if (lightingState.environment === 'ar') {
    envManager.updateARCursor(pointerNDC.x, pointerNDC.y, !consumed && tapToPlaceEnabled);
  }
});

window.addEventListener('pointerdown', (e) => {
  pointerDownPos.x = e.clientX;
  pointerDownPos.y = e.clientY;
  if (isEventOnUIOverlay(e)) return;

  pointerNDC.x = (e.clientX / window.innerWidth) * 2.0 - 1.0;
  pointerNDC.y = -(e.clientY / window.innerHeight) * 2.0 + 1.0;
  raycaster.setFromCamera(pointerNDC, camera);

  if (activeSim && activeSim.onPointerDown({ raycaster, pointerNDC, camera, event: e })) {
    controls.enabled = false;
  }
});

window.addEventListener('pointerup', (e) => {
  controls.enabled = true;
  if (isEventOnUIOverlay(e)) return;

  const movedDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  const now = performance.now();
  const isDoubleClick = movedDist < 8 && now - lastClickTime < 340;
  if (movedDist < 8) lastClickTime = now;

  if (activeSim && activeSim.onPointerUp) {
    activeSim.onPointerUp({
      movedDist,
      isDoubleClick,
      envId: lightingState.environment,
      envManager,
      pointerNDC,
      camera,
      tapToPlaceEnabled,
      setHint: setHudHint
    });
  }
});

let wasMobileViewport = window.matchMedia('(max-width: 768px)').matches;
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(currentDPR);
  renderer.setSize(window.innerWidth, window.innerHeight);

  const isMobileNow = window.matchMedia('(max-width: 768px)').matches;
  if (isMobileNow || isMobileNow !== wasMobileViewport) {
    wasMobileViewport = isMobileNow;
    applyCameraFramingForActiveSim();
  }
});

// 8. Zero-GC Real-Time Render Loop
const clock = new THREE.Clock();
let elapsedTime = 0.0;

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.033);
  elapsedTime += dt;

  if (autoFPSGuard && !isRecordMode) {
    if (dt > 0.024) {
      lowFpsFrames++;
      highFpsFrames = 0;
      if (lowFpsFrames > 45 && currentDPR > 1.0) {
        currentDPR = 1.0;
        renderer.setPixelRatio(1.0);
        lowFpsFrames = 0;
        setHudHint('Auto-60 FPS Guard: Optimized resolution for smooth playback');
      }
    } else if (dt < 0.018) {
      highFpsFrames++;
      if (highFpsFrames > 300 && currentDPR < targetDPR) {
        currentDPR = targetDPR;
        renderer.setPixelRatio(targetDPR);
        highFpsFrames = 0;
      }
    }
  }

  controls.update();
  lightingBus.uniforms.uTime.value = elapsedTime;
  lightingBus.uniforms.uWindStrength.value = lightingState.windStrength;

  if (activeSim) {
    activeSim.update(dt, elapsedTime, {
      pointerNDC,
      camera,
      envId: lightingState.environment,
      windStrength: lightingState.windStrength
    });
    envManager.update(elapsedTime, lightingState.windStrength, activeSim.getShadowProxy());
  }

  renderer.render(scene, camera);
}

animate();
