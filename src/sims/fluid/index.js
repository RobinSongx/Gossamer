import * as THREE from 'three';
import { createBubbleFluidSolver } from './bubbleSolver.js';
import { BUBBLE_VERTEX_SHADER, BUBBLE_FRAGMENT_SHADER } from './bubbleShaders.js';
import { createWaterHeightSolver } from './waterSolver.js';
import {
  CAUSTICS_VERTEX_SHADER,
  CAUSTICS_FRAGMENT_SHADER,
  BASIN_FLOOR_VERTEX_SHADER,
  BASIN_FLOOR_FRAGMENT_SHADER,
  WATER_SURFACE_VERTEX_SHADER,
  WATER_SURFACE_FRAGMENT_SHADER
} from './waterShaders.js';
import { FLUID_PRESETS } from './fluidPresets.js';
import { createBlobCreature } from '../fur/blobCreature.js';
import { probeFloatRTTSupport } from '../../core/gpgpuSolver.js';

const BASIN_SIZE = 5.4;

export function createFluidSimulation({ renderer, lightingBus, initialGpuHigh }) {
  const state = {
    ...FLUID_PRESETS[0],
    raindrops: true,
    reflectingWalls: true,
    floatingMochi: true,
    gpuHigh: Boolean(initialGpuHigh)
  };

  const root = new THREE.Group();
  root.name = 'SimFluidRoot';
  root.visible = false;

  const bus = lightingBus.uniforms;

  // =========================================================================
  // MODE A: GOSSAMER SOAP BUBBLE (SPHERICAL NAVIER-STOKES + THIN-FILM OPTICS)
  // =========================================================================
  const bubbleGroup = new THREE.Group();
  bubbleGroup.name = 'FluidBubbleGroup';
  root.add(bubbleGroup);

  const bubbleSolver = createBubbleFluidSolver(renderer);

  const bubbleUniforms = {
    uFilmTex: { value: bubbleSolver.getStateTextures().film },
    uVelocityTex: { value: bubbleSolver.getStateTextures().velocity },
    uTime: bus.uTime,
    uWindStrength: bus.uWindStrength,
    uPokeImpulse: { value: 0.0 },
    uPokeDir: { value: new THREE.Vector3(0, 0, 1) },
    uTintColor: { value: new THREE.Color(state.tintColor) },
    uDeepColor: { value: new THREE.Color(state.deepColor) },
    uFilmThickness: { value: state.filmThickness },
    uIridescence: { value: state.iridescence },
    uKeyLightDir: bus.uKeyLightDir,
    uKeyLightColor: bus.uKeyLightColor,
    uKeyLightIntensity: bus.uKeyLightIntensity,
    uRimLightDir: bus.uRimLightDir,
    uRimLightColor: bus.uRimLightColor,
    uRimIntensity: bus.uRimIntensity,
    uEnvSkyColor: bus.uEnvSkyColor,
    uEnvGroundColor: bus.uEnvGroundColor,
    uEnvTintStrength: bus.uEnvTintStrength
  };

  const bubbleGeo = new THREE.SphereGeometry(1.18, 96, 72);
  const bubbleMat = new THREE.ShaderMaterial({
    vertexShader: BUBBLE_VERTEX_SHADER,
    fragmentShader: BUBBLE_FRAGMENT_SHADER,
    uniforms: bubbleUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const bubbleMesh = new THREE.Mesh(bubbleGeo, bubbleMat);
  bubbleMesh.name = 'GossamerSoapBubble';
  bubbleMesh.renderOrder = 4;
  bubbleGroup.add(bubbleMesh);

  // Pop & Blow burst droplet particles
  const burstCount = 160;
  const burstPos = new Float32Array(burstCount * 3);
  const burstVel = new Float32Array(burstCount * 3);
  const burstGeo = new THREE.BufferGeometry();
  burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
  const burstMat = new THREE.PointsMaterial({
    color: '#e0f2fe',
    size: 0.065,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const burstPoints = new THREE.Points(burstGeo, burstMat);
  burstPoints.visible = false;
  bubbleGroup.add(burstPoints);

  let bubblePopTimer = 0.0;
  let bubbleScaleAnim = 1.0;
  let pokeImpulse = 0.0;

  function triggerPopAndBlow() {
    bubblePopTimer = 1.0;
    bubbleScaleAnim = 0.05;
    burstPoints.visible = true;
    burstMat.opacity = 0.95;
    for (let i = 0; i < burstCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2.0;
      const phi = Math.acos(2.0 * v - 1.0);
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      burstPos[i * 3] = nx * 1.18;
      burstPos[i * 3 + 1] = ny * 1.18;
      burstPos[i * 3 + 2] = nz * 1.18;
      const spd = 1.6 + Math.random() * 2.2;
      burstVel[i * 3] = nx * spd;
      burstVel[i * 3 + 1] = ny * spd + 0.5;
      burstVel[i * 3 + 2] = nz * spd;
    }
    burstGeo.attributes.position.needsUpdate = true;
    bubbleSolver.reset(Math.random() * 20.0);
  }

  // =========================================================================
  // MODE B: SHALLOW WATER RIPPLE & REAL-TIME GPU CAUSTICS BASIN
  // =========================================================================
  const basinGroup = new THREE.Group();
  basinGroup.name = 'FluidBasinGroup';
  basinGroup.visible = false;
  root.add(basinGroup);

  const waterSolver = createWaterHeightSolver(renderer);

  // Real-Time GPU Refracted Area-Ratio Caustics Render Target (256x256)
  const rttProbe = probeFloatRTTSupport(renderer);
  const causticsRT = new THREE.WebGLRenderTarget(256, 256, {
    type: rttProbe.type,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false
  });
  const causticsScene = new THREE.Scene();
  const causticsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const causticsUniforms = {
    uHeightTex: { value: waterSolver.getStateTextures().height },
    uTexelSize: { value: new THREE.Vector2(1.0 / 256, 1.0 / 256) },
    uKeyLightDir: bus.uKeyLightDir
  };
  const causticsGeo = new THREE.PlaneGeometry(1, 1, 127, 127);
  const causticsMat = new THREE.ShaderMaterial({
    vertexShader: CAUSTICS_VERTEX_SHADER,
    fragmentShader: CAUSTICS_FRAGMENT_SHADER,
    uniforms: causticsUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    extensions: { derivatives: true }
  });
  const causticsMesh = new THREE.Mesh(causticsGeo, causticsMat);
  causticsScene.add(causticsMesh);

  // Basin stone rim + submerged ceramic mosaic floor
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.42,
    metalness: 0.12
  });
  const wallThick = 0.24;
  const wallH = 0.72;
  const halfB = BASIN_SIZE * 0.5;
  const wallSpecs = [
    [BASIN_SIZE + wallThick * 2, wallH, wallThick, 0, -0.18, -halfB - wallThick * 0.5],
    [BASIN_SIZE + wallThick * 2, wallH, wallThick, 0, -0.18, halfB + wallThick * 0.5],
    [wallThick, wallH, BASIN_SIZE, -halfB - wallThick * 0.5, -0.18, 0],
    [wallThick, wallH, BASIN_SIZE, halfB + wallThick * 0.5, -0.18, 0]
  ];
  for (const [w, h, d, x, y, z] of wallSpecs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rimMat);
    wall.position.set(x, y, z);
    basinGroup.add(wall);
  }

  const floorUniforms = {
    uCausticsTex: { value: causticsRT.texture },
    uShallowColor: { value: new THREE.Color(state.tintColor) },
    uDeepColor: { value: new THREE.Color(state.deepColor) },
    uCausticIntensity: { value: state.causticIntensity },
    uKeyLightColor: bus.uKeyLightColor,
    uKeyLightIntensity: bus.uKeyLightIntensity,
    uMochiActive: { value: state.floatingMochi ? 1.0 : 0.0 },
    uMochiUV: { value: new THREE.Vector2(0.5, 0.5) }
  };
  const floorGeo = new THREE.PlaneGeometry(BASIN_SIZE, BASIN_SIZE, 1, 1);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMesh = new THREE.Mesh(
    floorGeo,
    new THREE.ShaderMaterial({
      vertexShader: BASIN_FLOOR_VERTEX_SHADER,
      fragmentShader: BASIN_FLOOR_FRAGMENT_SHADER,
      uniforms: floorUniforms
    })
  );
  floorMesh.position.y = -0.48;
  basinGroup.add(floorMesh);

  const waterUniforms = {
    uHeightTex: { value: waterSolver.getStateTextures().height },
    uTexelSize: { value: new THREE.Vector2(1.0 / 256, 1.0 / 256) },
    uCausticsTex: { value: causticsRT.texture },
    uShallowColor: { value: new THREE.Color(state.tintColor) },
    uDeepColor: { value: new THREE.Color(state.deepColor) },
    uCausticIntensity: { value: state.causticIntensity },
    uKeyLightDir: bus.uKeyLightDir,
    uKeyLightColor: bus.uKeyLightColor,
    uKeyLightIntensity: bus.uKeyLightIntensity,
    uRimLightDir: bus.uRimLightDir,
    uRimLightColor: bus.uRimLightColor,
    uRimIntensity: bus.uRimIntensity,
    uEnvSkyColor: bus.uEnvSkyColor,
    uEnvGroundColor: bus.uEnvGroundColor,
    uEnvTintStrength: bus.uEnvTintStrength
  };
  const waterGeo = new THREE.PlaneGeometry(BASIN_SIZE, BASIN_SIZE, 128, 128);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_SURFACE_VERTEX_SHADER,
    fragmentShader: WATER_SURFACE_FRAGMENT_SHADER,
    uniforms: waterUniforms,
    transparent: true,
    depthWrite: false
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = 0.04;
  waterMesh.renderOrder = 3;
  basinGroup.add(waterMesh);

  // Floating Buoyant Mochi-Puff inside the Basin
  const floatMochi = createBlobCreature();
  floatMochi.skinMaterial.color.set('#f472b6');
  floatMochi.setEnvironmentScale(0.42, 0.0, 0.0);
  floatMochi.root.visible = state.floatingMochi;
  basinGroup.add(floatMochi.root);

  let mochiSplashVel = 0.0;
  let rainTimer = 0.0;

  // Shared pointer tracking state (Zero-GC)
  const pointerUV = new THREE.Vector2(0.5, 0.5);
  const prevPointerUV = new THREE.Vector2(0.5, 0.5);
  const pointerDelta = new THREE.Vector2(0, 0);
  const dropUV = new THREE.Vector2(0.5, 0.5);
  const mochiUV = new THREE.Vector2(0.5, 0.5);
  const clearBlack = new THREE.Color(0, 0, 0);
  const prevClearColor = new THREE.Color();
  const shadowProxy = {
    x: 0,
    y: 0,
    z: 0,
    scaleX: 0.25,
    scaleY: 0.25,
    rotY: 0,
    rotZ: 0,
    shadowStrength: 0.3,
    showStudioShadow: true
  };

  let isPointerOverFluid = false;
  let isPointerDown = false;
  let currentEnvId = 'studio';

  function syncModeVisibility() {
    const isBubble = state.fluidMode === 'bubble';
    bubbleGroup.visible = isBubble;
    basinGroup.visible = !isBubble;
  }
  syncModeVisibility();

  const uiSchema = [
    {
      title: 'Fluid Presets',
      items: [{ type: 'presets', presets: FLUID_PRESETS }]
    },
    {
      title: 'Fluid Mode',
      items: [
        {
          type: 'segmented',
          key: 'fluidMode',
          options: [
            { value: 'bubble', label: 'Soap Bubble (NS)' },
            { value: 'basin', label: 'Caustics Basin' }
          ]
        },
        {
          type: 'actions',
          actions: [
            { action: 'popOrSplash', label: 'Pop Bubble / Splash' },
            { action: 'resetFluid', label: 'Reset Fluid' }
          ]
        }
      ]
    },
    {
      title: 'Optics & Thin-Film',
      items: [
        {
          type: 'colorPair',
          colors: [
            { key: 'tintColor', label: 'Surface / Film Tint', fallback: '#e0f2fe' },
            { key: 'deepColor', label: 'Deep / Rim Hue', fallback: '#38bdf8' }
          ]
        },
        {
          type: 'slider',
          key: 'filmThickness',
          label: 'Bubble Film Thickness',
          min: 0.08,
          max: 1.0,
          step: 0.01,
          format: (v) => `${Math.round(220 + v * 520)} nm`
        },
        {
          type: 'slider',
          key: 'iridescence',
          label: 'Interference Vividness',
          min: 0.0,
          max: 1.4,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'causticIntensity',
          label: 'Basin Caustics Glow',
          min: 0.2,
          max: 2.2,
          step: 0.05,
          format: (v) => Number(v).toFixed(2)
        }
      ]
    },
    {
      title: 'Navier-Stokes & Wave Dynamics',
      items: [
        {
          type: 'slider',
          key: 'vorticity',
          label: 'Swirl Vorticity',
          min: 4.0,
          max: 48.0,
          step: 1.0,
          format: (v) => Math.round(v).toString()
        },
        {
          type: 'slider',
          key: 'viscosity',
          label: 'Fluid Persistence',
          min: 0.95,
          max: 0.998,
          step: 0.001,
          format: (v) => Number(v).toFixed(3)
        },
        {
          type: 'slider',
          key: 'waveDamping',
          label: 'Ripple Persistence',
          min: 0.95,
          max: 0.995,
          step: 0.001,
          format: (v) => Number(v).toFixed(3)
        },
        {
          type: 'toggles',
          toggles: [
            { key: 'raindrops', label: 'Raindrops' },
            { key: 'floatingMochi', label: 'Floating Mochi' }
          ]
        }
      ]
    }
  ];

  function applyEnvironment(envId) {
    currentEnvId = envId;
    const isDesk = envId === 'highrise';
    const isAR = envId === 'ar';

    // Bubble framing
    const bs = isDesk || isAR ? 0.24 : 1.0;
    const ox = isDesk ? -0.14 : 0.0;
    const oz = isDesk ? 0.4 : 0.0;
    bubbleGroup.scale.setScalar(bs);
    bubbleGroup.position.set(ox, isDesk ? -0.58 : isAR ? -0.56 : 0.14, oz);

    // Basin framing
    const ws = isDesk ? 0.18 : isAR ? 0.24 : 1.0;
    basinGroup.scale.setScalar(ws);
    basinGroup.position.set(ox, isDesk ? -0.85 : isAR ? -0.82 : -0.15, oz);
  }

  function getCameraFraming(envId, isMobile, aspect) {
    const mobileZoomOut = isMobile ? Math.max(1.38, Math.min(1.9, 0.82 / Math.max(0.42, aspect))) : 1.0;
    const isBubble = state.fluidMode === 'bubble';

    if (envId === 'highrise') {
      return isBubble
        ? {
            target: [-0.14, -0.58, 0.4],
            position: [-0.14, -0.45, 1.9 * mobileZoomOut],
            minDistance: 0.7,
            maxDistance: 4.5 * mobileZoomOut
          }
        : {
            target: [-0.14, -0.84, 0.4],
            position: [-0.14, -0.12, 1.85 * mobileZoomOut],
            minDistance: 0.75,
            maxDistance: 5.0 * mobileZoomOut
          };
    }

    if (envId === 'ar') {
      return {
        target: [0.0, -0.6, 0.0],
        position: [0.0, 0.8, 5.2 * mobileZoomOut],
        minDistance: 1.4,
        maxDistance: 13.0 * mobileZoomOut
      };
    }

    if (isBubble) {
      return {
        target: [0.0, 0.14, 0.0],
        position: [0.0, 0.4, 5.1 * mobileZoomOut],
        minDistance: 2.2,
        maxDistance: 14.0 * mobileZoomOut
      };
    }

    return {
      target: [0.0, -0.15, 0.0],
      position: [0.0, 4.4 * mobileZoomOut, 6.2 * mobileZoomOut],
      minDistance: 2.4,
      maxDistance: 18.0 * mobileZoomOut
    };
  }

  function getHintText() {
    if (state.fluidMode === 'bubble') {
      return 'Drag across soap bubble to swirl iridescent thin-film Navier-Stokes · Click to poke · Double-click to pop';
    }
    return 'Drag across water to carve ripples & real-time GPU caustics · Click floating Mochi to splash';
  }

  function onParamChange(key, value) {
    switch (key) {
      case 'fluidMode':
        syncModeVisibility();
        break;
      case 'tintColor':
        bubbleUniforms.uTintColor.value.set(value);
        floorUniforms.uShallowColor.value.set(value);
        waterUniforms.uShallowColor.value.set(value);
        break;
      case 'deepColor':
        bubbleUniforms.uDeepColor.value.set(value);
        floorUniforms.uDeepColor.value.set(value);
        waterUniforms.uDeepColor.value.set(value);
        break;
      case 'filmThickness':
        bubbleUniforms.uFilmThickness.value = value;
        break;
      case 'iridescence':
        bubbleUniforms.uIridescence.value = value;
        break;
      case 'causticIntensity':
        floorUniforms.uCausticIntensity.value = value;
        waterUniforms.uCausticIntensity.value = value;
        break;
      case 'floatingMochi':
        floatMochi.root.visible = Boolean(value);
        floorUniforms.uMochiActive.value = value ? 1.0 : 0.0;
        break;
      case 'popOrSplash':
        if (state.fluidMode === 'bubble') {
          triggerPopAndBlow();
        } else {
          mochiSplashVel = 0.34;
          if (state.floatingMochi) floatMochi.triggerBoop();
        }
        break;
      case 'resetFluid':
        if (state.fluidMode === 'bubble') {
          bubbleSolver.reset(Math.random() * 15.0);
        } else {
          waterSolver.reset();
        }
        break;
      default:
        break;
    }
  }

  function onPointerMove({ raycaster, container }) {
    const targetMesh = state.fluidMode === 'bubble' ? bubbleMesh : waterMesh;
    const hits = raycaster.intersectObject(targetMesh, false);
    if (hits.length > 0 && hits[0].uv) {
      prevPointerUV.copy(pointerUV);
      pointerUV.copy(hits[0].uv);
      if (isPointerOverFluid) {
        let dx = pointerUV.x - prevPointerUV.x;
        if (state.fluidMode === 'bubble') {
          dx -= Math.floor(dx + 0.5);
        }
        const dy = pointerUV.y - prevPointerUV.y;
        pointerDelta.set(dx * 55.0, dy * 55.0);
      }
      isPointerOverFluid = true;
      container.style.cursor = 'pointer';
      return true;
    }
    isPointerOverFluid = false;
    pointerDelta.multiplyScalar(0.5);
    container.style.cursor = 'grab';
    return false;
  }

  function onPointerDown({ raycaster }) {
    if (state.fluidMode === 'basin' && state.floatingMochi) {
      const mHits = raycaster.intersectObject(floatMochi.bodyMesh, false);
      if (mHits.length > 0) {
        floatMochi.triggerBoop();
        mochiSplashVel = 0.32;
        return true;
      }
    }

    if (isPointerOverFluid) {
      isPointerDown = true;
      if (state.fluidMode === 'bubble') {
        const hits = raycaster.intersectObject(bubbleMesh, false);
        if (hits.length > 0) {
          bubbleUniforms.uPokeDir.value.copy(hits[0].point);
          bubbleGroup.worldToLocal(bubbleUniforms.uPokeDir.value).normalize();
          pokeImpulse = 1.0;
        }
      }
      return true;
    }
    return false;
  }

  function onPointerUp({ movedDist, isDoubleClick }) {
    isPointerDown = false;
    if (state.fluidMode === 'bubble' && isDoubleClick && isPointerOverFluid && movedDist < 8) {
      triggerPopAndBlow();
    }
  }

  function renderCausticsPass() {
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    renderer.setRenderTarget(causticsRT);
    renderer.setClearColor(clearBlack, 1.0);
    renderer.clear(true, false, false);
    renderer.autoClear = false;
    causticsUniforms.uHeightTex.value = waterSolver.getStateTextures().height;
    renderer.render(causticsScene, causticsCam);

    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.autoClear = prevAutoClear;
  }

  function update(dt, elapsedTime, { pointerNDC, camera, envId, windStrength }) {
    pointerDelta.multiplyScalar(Math.exp(-dt * 10.0));

    if (state.fluidMode === 'bubble') {
      if (pokeImpulse > 0.001) {
        pokeImpulse *= Math.exp(-dt * 3.4);
      } else {
        pokeImpulse = 0.0;
      }
      bubbleUniforms.uPokeImpulse.value = pokeImpulse;

      // Animate Pop & Blow particle burst + elastic reinflation
      if (bubblePopTimer > 0.001) {
        bubblePopTimer = Math.max(0.0, bubblePopTimer - dt * 1.15);
        for (let i = 0; i < burstCount; i++) {
          burstPos[i * 3] += burstVel[i * 3] * dt;
          burstPos[i * 3 + 1] += burstVel[i * 3 + 1] * dt;
          burstPos[i * 3 + 2] += burstVel[i * 3 + 2] * dt;
          burstVel[i * 3 + 1] -= 2.4 * dt;
        }
        burstGeo.attributes.position.needsUpdate = true;
        burstMat.opacity = bubblePopTimer * 0.9;
        if (bubblePopTimer <= 0.002) {
          burstPoints.visible = false;
        }
      }
      bubbleScaleAnim += (1.0 - bubbleScaleAnim) * Math.min(1.0, dt * 6.5);
      bubbleMesh.scale.setScalar(bubbleScaleAnim);
      bubbleMesh.position.y = Math.sin(elapsedTime * 1.35) * 0.09;

      bubbleSolver.step({
        dt,
        time: elapsedTime,
        vorticity: state.vorticity,
        viscosity: state.viscosity,
        windStrength,
        pointerActive: isPointerOverFluid,
        pointerUV,
        pointerDelta,
        jacobiIters: state.gpuHigh ? 18 : 10
      });

      const tex = bubbleSolver.getStateTextures();
      bubbleUniforms.uFilmTex.value = tex.film;
      bubbleUniforms.uVelocityTex.value = tex.velocity;
    } else {
      // Shallow Water Basin Mode
      let dropActive = false;
      if (state.raindrops) {
        rainTimer += dt;
        if (rainTimer > 0.24) {
          rainTimer = 0.0;
          dropActive = true;
          dropUV.set(0.12 + Math.random() * 0.76, 0.12 + Math.random() * 0.76);
        }
      }

      let mochiImp = 0.0;
      if (state.floatingMochi) {
        floatMochi.update(dt, pointerNDC, camera.position, envId === 'ar');
        const mx = Math.sin(elapsedTime * 0.65) * 0.38;
        const mz = Math.cos(elapsedTime * 0.52) * 0.34;
        const buoyY = 0.14 + Math.sin(elapsedTime * 2.4) * 0.045;
        floatMochi.root.position.set(mx, buoyY, mz);
        mochiUV.set(mx / BASIN_SIZE + 0.5, 0.5 - mz / BASIN_SIZE);
        floorUniforms.uMochiUV.value.copy(mochiUV);
        mochiImp = mochiSplashVel + Math.sin(elapsedTime * 2.4) * 0.012;
        mochiSplashVel *= Math.exp(-dt * 6.0);
      }

      const ptrStr = isPointerDown ? 0.14 : Math.min(0.08, pointerDelta.length() * 0.02 + 0.03);
      waterSolver.step({
        damping: state.waveDamping,
        reflectingWalls: state.reflectingWalls,
        pointerActive: isPointerOverFluid && (isPointerDown || pointerDelta.lengthSq() > 0.04),
        pointerUV,
        pointerStrength: ptrStr,
        dropActive,
        dropUV,
        dropStrength: 0.13,
        mochiActive: state.floatingMochi,
        mochiUV,
        mochiImpulse: mochiImp,
        substeps: state.gpuHigh ? 2 : 1
      });

      waterUniforms.uHeightTex.value = waterSolver.getStateTextures().height;
      renderCausticsPass();
    }
  }

  function getShadowProxy() {
    const isBubble = state.fluidMode === 'bubble';
    const grp = isBubble ? bubbleGroup : basinGroup;
    shadowProxy.x = grp.position.x;
    shadowProxy.y = grp.position.y;
    shadowProxy.z = grp.position.z;
    shadowProxy.scaleX = 0.25;
    shadowProxy.scaleY = 0.25;
    shadowProxy.rotY = 0;
    shadowProxy.rotZ = 0;
    shadowProxy.shadowStrength = isBubble ? 0.28 : 0.0;
    shadowProxy.showStudioShadow = isBubble;
    return shadowProxy;
  }

  return {
    id: 'fluid',
    label: 'Fluid',
    panelTitle: 'Fluid & Optical Caustics',
    accentColor: '#67e8f9',
    root,
    state,
    uiSchema,
    solverDescriptor: bubbleSolver.descriptor,
    mount() {
      root.visible = true;
      syncModeVisibility();
    },
    unmount() {
      root.visible = false;
      isPointerOverFluid = false;
      isPointerDown = false;
    },
    applyEnvironment,
    getCameraFraming,
    getHintText,
    onParamChange,
    setHighPhysicsMode(enabled) {
      state.gpuHigh = Boolean(enabled);
      return state.gpuHigh;
    },
    setRecordMode() {},
    onPointerMove,
    onPointerDown,
    onPointerUp,
    update,
    getShadowProxy,
    dispose() {
      bubbleSolver.dispose();
      waterSolver.dispose();
      causticsRT.dispose();
      bubbleGeo.dispose();
      bubbleMat.dispose();
      burstGeo.dispose();
      burstMat.dispose();
      causticsGeo.dispose();
      causticsMat.dispose();
      floorGeo.dispose();
      waterGeo.dispose();
      waterMat.dispose();
    }
  };
}
