import * as THREE from 'three';
import { createBubbleFluidSolver } from './bubbleSolver.js';
import {
  BUBBLE_VERTEX_SHADER,
  BUBBLE_FRAGMENT_SHADER,
  BURST_BUBBLE_VERTEX_SHADER,
  BURST_BUBBLE_FRAGMENT_SHADER
} from './bubbleShaders.js';
import { createBubbleCluster } from './bubbleCluster.js';
import { createWaterHeightSolver } from './waterSolver.js';
import {
  CAUSTICS_VERTEX_SHADER,
  CAUSTICS_FRAGMENT_SHADER,
  BASIN_FLOOR_VERTEX_SHADER,
  BASIN_FLOOR_FRAGMENT_SHADER,
  WATER_SURFACE_VERTEX_SHADER,
  WATER_SURFACE_FRAGMENT_SHADER
} from './waterShaders.js';
import {
  createDropsSolver,
  MAX_TOTAL_DROPS,
  FOG_RES
} from './dropsSolver.js';
import {
  GLASS_PANE_VERTEX_SHADER,
  GLASS_PANE_FRAGMENT_SHADER,
  DROPLET_VERTEX_SHADER,
  DROPLET_FRAGMENT_SHADER
} from './dropsShaders.js';
import { FLUID_PRESETS } from './fluidPresets.js';
import { createBlobCreature } from '../fur/blobCreature.js';
import { probeFloatRTTSupport } from '../../core/gpgpuSolver.js';

const BASIN_SIZE = 5.4;
const PANE_WIDTH = 3.9;
const PANE_HEIGHT = 2.6;

export function createFluidSimulation({ renderer, lightingBus, initialGpuHigh }) {
  const state = {
    ...FLUID_PRESETS[0],
    raindrops: true,
    reflectingWalls: true,
    floatingMochi: true,
    wipeFogTool: false,
    gpuHigh: Boolean(initialGpuHigh)
  };

  const root = new THREE.Group();
  root.name = 'SimFluidRoot';
  root.visible = false;

  const bus = lightingBus.uniforms;

  // =========================================================================
  // MODE A: GOSSAMER SOAP BUBBLE (SINGLE HERO & MULTI-BUBBLE PLATEAU CLUSTER)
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
    uContactCount: { value: 0 },
    uContactPlanes: {
      value: [
        new THREE.Vector4(0, 1, 0, 10),
        new THREE.Vector4(0, 1, 0, 10),
        new THREE.Vector4(0, 1, 0, 10),
        new THREE.Vector4(0, 1, 0, 10)
      ]
    },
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

  const bubbleGeo = new THREE.SphereGeometry(1.18, 84, 64);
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

  // Multi-Bubble Plateau Cluster sub-group
  const cluster = createBubbleCluster(bubbleGeo, bubbleMat);
  bubbleGroup.add(cluster.group);

  // Pop & Blow iridescent mini-bubble burst particles (custom spherical thin-film shader)
  const burstCount = 160;
  const burstPos = new Float32Array(burstCount * 3);
  const burstVel = new Float32Array(burstCount * 3);
  const burstSize = new Float32Array(burstCount);
  const burstHue = new Float32Array(burstCount);
  for (let i = 0; i < burstCount; i++) {
    // Mix of tiny mist droplets and buoyant mini soap bubbles
    burstSize[i] = 0.075 + Math.pow(Math.random(), 1.45) * 0.21;
    burstHue[i] = Math.random();
  }
  const burstGeo = new THREE.BufferGeometry();
  burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
  burstGeo.setAttribute('aSize', new THREE.BufferAttribute(burstSize, 1));
  burstGeo.setAttribute('aHue', new THREE.BufferAttribute(burstHue, 1));
  const burstUniforms = {
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uLife: { value: 0.0 },
    uTime: { value: 0.0 },
    uOpacity: { value: 0.95 },
    uKeyLightColor: bus.uKeyLightColor
  };
  const burstMat = new THREE.ShaderMaterial({
    vertexShader: BURST_BUBBLE_VERTEX_SHADER,
    fragmentShader: BURST_BUBBLE_FRAGMENT_SHADER,
    uniforms: burstUniforms,
    transparent: true,
    depthWrite: false
  });
  const burstPoints = new THREE.Points(burstGeo, burstMat);
  burstPoints.renderOrder = 6;
  burstPoints.frustumCulled = false;
  burstPoints.visible = false;
  bubbleGroup.add(burstPoints);

  let bubblePopTimer = 0.0;
  let bubbleScaleAnim = 1.0;
  let pokeImpulse = 0.0;

  function triggerBurstAt(centerVec, radius = 1.18) {
    bubblePopTimer = 1.0;
    burstPoints.visible = true;
    burstUniforms.uLife.value = 1.0;
    burstUniforms.uPixelRatio.value = renderer.getPixelRatio();
    for (let i = 0; i < burstCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2.0;
      const phi = Math.acos(2.0 * v - 1.0);
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      const radialJitter = radius * (0.94 + Math.random() * 0.14);
      burstPos[i * 3] = centerVec.x + nx * radialJitter;
      burstPos[i * 3 + 1] = centerVec.y + ny * radialJitter;
      burstPos[i * 3 + 2] = centerVec.z + nz * radialJitter;
      const spd = 1.05 + Math.random() * 1.95;
      burstVel[i * 3] = nx * spd;
      burstVel[i * 3 + 1] = ny * spd + 0.55;
      burstVel[i * 3 + 2] = nz * spd;
      burstSize[i] = 0.075 + Math.pow(Math.random(), 1.45) * 0.21;
      burstHue[i] = Math.random();
    }
    burstGeo.attributes.position.needsUpdate = true;
    burstGeo.attributes.aSize.needsUpdate = true;
    burstGeo.attributes.aHue.needsUpdate = true;
  }

  const originZero = new THREE.Vector3(0, 0, 0);
  function triggerPopAndBlow() {
    if (state.bubbleCluster) {
      const rx = (Math.random() - 0.5) * 1.1;
      const ry = (Math.random() - 0.5) * 0.8;
      const rz = (Math.random() - 0.5) * 0.6;
      const spawned = cluster.spawnBubble(new THREE.Vector3(rx, ry, rz), 0.34 + Math.random() * 0.24);
      if (!spawned) {
        cluster.resetCluster();
      }
      return;
    }
    bubbleScaleAnim = 0.05;
    triggerBurstAt(originZero, 1.18);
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

  const rimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.42, metalness: 0.12 });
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

  const floatMochi = createBlobCreature();
  floatMochi.skinMaterial.color.set('#f472b6');
  floatMochi.setEnvironmentScale(0.42, 0.0, 0.0);
  floatMochi.root.visible = state.floatingMochi;
  basinGroup.add(floatMochi.root);

  // =========================================================================
  // MODE C: RAIN DROPS ON GLASS (SURFACE-TENSION HYSTERESIS + OPTICAL LENS)
  // =========================================================================
  const dropsGroup = new THREE.Group();
  dropsGroup.name = 'FluidDropsGroup';
  dropsGroup.visible = false;
  root.add(dropsGroup);

  const dropsSolver = createDropsSolver(4219);
  const fogTex = new THREE.DataTexture(dropsSolver.fogData, FOG_RES, FOG_RES, THREE.RGBAFormat, THREE.UnsignedByteType);
  fogTex.minFilter = THREE.LinearFilter;
  fogTex.magFilter = THREE.LinearFilter;
  fogTex.wrapS = THREE.ClampToEdgeWrapping;
  fogTex.wrapT = THREE.ClampToEdgeWrapping;
  fogTex.needsUpdate = true;

  const glassPaneUniforms = {
    uFogTex: { value: fogTex },
    uTintColor: { value: new THREE.Color(state.tintColor) },
    uDeepColor: { value: new THREE.Color(state.deepColor) },
    uEnvSkyColor: bus.uEnvSkyColor,
    uEnvGroundColor: bus.uEnvGroundColor,
    uKeyLightColor: bus.uKeyLightColor,
    uKeyLightIntensity: bus.uKeyLightIntensity,
    uTime: bus.uTime,
    uBackdropOpacity: { value: 0.42 }
  };
  const glassPaneGeo = new THREE.PlaneGeometry(PANE_WIDTH, PANE_HEIGHT, 1, 1);
  const glassPaneMat = new THREE.ShaderMaterial({
    vertexShader: GLASS_PANE_VERTEX_SHADER,
    fragmentShader: GLASS_PANE_FRAGMENT_SHADER,
    uniforms: glassPaneUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const glassPaneMesh = new THREE.Mesh(glassPaneGeo, glassPaneMat);
  glassPaneMesh.renderOrder = 2;
  dropsGroup.add(glassPaneMesh);

  const unitQuad = new THREE.PlaneGeometry(2, 2);
  const dropletsGeo = new THREE.InstancedBufferGeometry();
  dropletsGeo.index = unitQuad.index;
  dropletsGeo.attributes.position = unitQuad.attributes.position;
  const dropPosRadAttr = new THREE.InstancedBufferAttribute(dropsSolver.instancePosRad, 4);
  const dropVelPhaseAttr = new THREE.InstancedBufferAttribute(dropsSolver.instanceVelPhase, 4);
  dropPosRadAttr.setUsage(THREE.DynamicDrawUsage);
  dropVelPhaseAttr.setUsage(THREE.DynamicDrawUsage);
  dropletsGeo.setAttribute('aDropPosRad', dropPosRadAttr);
  dropletsGeo.setAttribute('aDropVelPhase', dropVelPhaseAttr);
  dropletsGeo.instanceCount = MAX_TOTAL_DROPS;

  const dropletUniforms = {
    uPaneHalfSize: { value: new THREE.Vector2(PANE_WIDTH * 0.5, PANE_HEIGHT * 0.5) },
    uTintColor: { value: new THREE.Color(state.tintColor) },
    uDeepColor: { value: new THREE.Color(state.deepColor) },
    uEnvSkyColor: bus.uEnvSkyColor,
    uKeyLightDir: bus.uKeyLightDir,
    uKeyLightColor: bus.uKeyLightColor,
    uKeyLightIntensity: bus.uKeyLightIntensity,
    uTime: bus.uTime
  };
  const dropletMat = new THREE.ShaderMaterial({
    vertexShader: DROPLET_VERTEX_SHADER,
    fragmentShader: DROPLET_FRAGMENT_SHADER,
    uniforms: dropletUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const dropletsMesh = new THREE.Mesh(dropletsGeo, dropletMat);
  dropletsMesh.frustumCulled = false;
  dropletsMesh.renderOrder = 4;
  dropsGroup.add(dropletsMesh);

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
  const clusterDragPlane = new THREE.Plane();
  const clusterDragWorld = new THREE.Vector3();
  const clusterDragLocal = new THREE.Vector3();
  const camDirTmp = new THREE.Vector3();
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
  let draggedBubbleIdx = -1;

  function syncModeVisibility() {
    const isBubble = state.fluidMode === 'bubble';
    const isBasin = state.fluidMode === 'basin';
    const isDrops = state.fluidMode === 'drops';
    bubbleGroup.visible = isBubble;
    bubbleMesh.visible = isBubble && !state.bubbleCluster;
    cluster.group.visible = isBubble && state.bubbleCluster;
    basinGroup.visible = isBasin;
    dropsGroup.visible = isDrops;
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
          compact: true,
          options: [
            { value: 'bubble', label: 'Bubble' },
            { value: 'basin', label: 'Caustics' },
            { value: 'drops', label: 'Rain Drops' }
          ]
        },
        {
          type: 'toggles',
          toggles: [
            { key: 'bubbleCluster', label: 'Cluster' },
            { key: 'wipeFogTool', label: 'Wipe Fog' }
          ]
        },
        {
          type: 'actions',
          actions: [
            { action: 'popOrSplash', label: 'Pop / Blow / Splash' },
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
        },
        {
          type: 'slider',
          key: 'rainRate',
          label: 'Rain Drizzle Rate',
          min: 0.0,
          max: 2.5,
          step: 0.05,
          format: (v) => `${Math.round(v * 100)}%`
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
            { key: 'raindrops', label: 'Basin Rain' },
            { key: 'floatingMochi', label: 'Floating Mochi' }
          ]
        }
      ]
    }
  ];

  function applyEnvironment(envId) {
    const isDesk = envId === 'highrise';
    const isAR = envId === 'ar';

    const bs = isDesk || isAR ? 0.24 : 1.0;
    const ox = isDesk ? -0.14 : 0.0;
    const oz = isDesk ? 0.4 : 0.0;
    bubbleGroup.scale.setScalar(bs);
    bubbleGroup.position.set(ox, isDesk ? -0.58 : isAR ? -0.56 : 0.14, oz);

    const ws = isDesk ? 0.18 : isAR ? 0.24 : 1.0;
    basinGroup.scale.setScalar(ws);
    basinGroup.position.set(ox, isDesk ? -0.85 : isAR ? -0.82 : -0.15, oz);

    const ds = isDesk ? 0.26 : isAR ? 0.46 : 1.0;
    dropsGroup.scale.setScalar(ds);
    dropsGroup.position.set(ox, isDesk ? -0.52 : isAR ? -0.35 : 0.06, oz);
    glassPaneUniforms.uBackdropOpacity.value = isAR || isDesk ? 0.14 : 0.42;
  }

  function getCameraFraming(envId, isMobile, aspect) {
    const mobileZoomOut = isMobile ? Math.max(1.38, Math.min(1.9, 0.82 / Math.max(0.42, aspect))) : 1.0;

    if (envId === 'highrise') {
      if (state.fluidMode === 'basin') {
        return {
          target: [-0.14, -0.84, 0.4],
          position: [-0.14, -0.12, 1.85 * mobileZoomOut],
          minDistance: 0.75,
          maxDistance: 5.0 * mobileZoomOut
        };
      }
      return {
        target: [-0.14, -0.54, 0.4],
        position: [-0.14, -0.42, 1.95 * mobileZoomOut],
        minDistance: 0.7,
        maxDistance: 4.6 * mobileZoomOut
      };
    }

    if (envId === 'ar') {
      return {
        target: [0.0, -0.5, 0.0],
        position: [0.0, 0.5, 4.8 * mobileZoomOut],
        minDistance: 1.4,
        maxDistance: 13.0 * mobileZoomOut
      };
    }

    if (state.fluidMode === 'drops') {
      return {
        target: [0.0, 0.06, 0.0],
        position: [0.0, 0.08, 4.55 * mobileZoomOut],
        minDistance: 2.0,
        maxDistance: 11.0 * mobileZoomOut
      };
    }
    if (state.fluidMode === 'bubble') {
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
    if (state.fluidMode === 'drops') {
      return state.wipeFogTool
        ? 'Wipe Fog: Drag across frosted window to clear condensation & push beads · Try Tilt Gravity'
        : 'Rain Drops: Drag glass to draw & merge surface-tension droplets · Enable Tilt Gravity to steer slides';
    }
    if (state.fluidMode === 'bubble') {
      return state.bubbleCluster
        ? 'Bubble Cluster: Drag bubbles into each other to merge · Double-click a bubble to pop · Click Blow to spawn'
        : 'Soap Bubble: Drag to swirl thin-film Navier-Stokes · Click to poke · Double-click to pop';
    }
    return 'Caustics Basin: Drag water to carve ripples & GPU caustics · Click floating Mochi to splash';
  }

  function onParamChange(key, value) {
    switch (key) {
      case 'fluidMode':
      case 'bubbleCluster':
        syncModeVisibility();
        break;
      case 'tintColor':
        bubbleUniforms.uTintColor.value.set(value);
        floorUniforms.uShallowColor.value.set(value);
        waterUniforms.uShallowColor.value.set(value);
        glassPaneUniforms.uTintColor.value.set(value);
        dropletUniforms.uTintColor.value.set(value);
        break;
      case 'deepColor':
        bubbleUniforms.uDeepColor.value.set(value);
        floorUniforms.uDeepColor.value.set(value);
        waterUniforms.uDeepColor.value.set(value);
        glassPaneUniforms.uDeepColor.value.set(value);
        dropletUniforms.uDeepColor.value.set(value);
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
        } else if (state.fluidMode === 'drops') {
          for (let k = 0; k < 10; k++) {
            dropsSolver.interactAt((Math.random() - 0.5) * 1.6, 0.35 + Math.random() * 0.5, 0, -0.3, false);
          }
        } else {
          mochiSplashVel = 0.34;
          if (state.floatingMochi) floatMochi.triggerBoop();
        }
        break;
      case 'resetFluid':
        if (state.fluidMode === 'bubble') {
          if (state.bubbleCluster) cluster.resetCluster();
          else bubbleSolver.reset(Math.random() * 15.0);
        } else if (state.fluidMode === 'drops') {
          dropsSolver.reset();
        } else {
          waterSolver.reset();
        }
        break;
      default:
        break;
    }
  }

  function onPointerMove({ raycaster, container }) {
    if (state.fluidMode === 'bubble' && state.bubbleCluster && draggedBubbleIdx >= 0) {
      if (raycaster.ray.intersectPlane(clusterDragPlane, clusterDragWorld)) {
        clusterDragLocal.copy(clusterDragWorld);
        bubbleGroup.worldToLocal(clusterDragLocal);
        container.style.cursor = 'grabbing';
        return true;
      }
    }

    if (state.fluidMode === 'drops') {
      const hits = raycaster.intersectObject(glassPaneMesh, false);
      if (hits.length > 0 && hits[0].uv) {
        prevPointerUV.copy(pointerUV);
        pointerUV.copy(hits[0].uv);
        const dx = (pointerUV.x - prevPointerUV.x) * 2.0;
        const dy = (pointerUV.y - prevPointerUV.y) * 2.0;
        isPointerOverFluid = true;
        container.style.cursor = state.wipeFogTool ? 'cell' : 'crosshair';
        if (isPointerDown) {
          dropsSolver.interactAt(pointerUV.x * 2.0 - 1.0, pointerUV.y * 2.0 - 1.0, dx * 28.0, dy * 28.0, state.wipeFogTool);
        }
        return true;
      }
      isPointerOverFluid = false;
      container.style.cursor = 'grab';
      return false;
    }

    if (state.fluidMode === 'bubble' && state.bubbleCluster) {
      const hits = raycaster.intersectObjects(cluster.getActiveMeshes(), false);
      if (hits.length > 0) {
        isPointerOverFluid = true;
        container.style.cursor = 'pointer';
        return true;
      }
      isPointerOverFluid = false;
      container.style.cursor = 'grab';
      return false;
    }

    const targetMesh = state.fluidMode === 'bubble' ? bubbleMesh : waterMesh;
    const hits = raycaster.intersectObject(targetMesh, false);
    if (hits.length > 0 && hits[0].uv) {
      prevPointerUV.copy(pointerUV);
      pointerUV.copy(hits[0].uv);
      if (isPointerOverFluid) {
        let dx = pointerUV.x - prevPointerUV.x;
        if (state.fluidMode === 'bubble') dx -= Math.floor(dx + 0.5);
        pointerDelta.set(dx * 55.0, (pointerUV.y - prevPointerUV.y) * 55.0);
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

  function onPointerDown({ raycaster, camera }) {
    if (state.fluidMode === 'drops') {
      const hits = raycaster.intersectObject(glassPaneMesh, false);
      if (hits.length > 0 && hits[0].uv) {
        isPointerDown = true;
        pointerUV.copy(hits[0].uv);
        prevPointerUV.copy(hits[0].uv);
        dropsSolver.interactAt(pointerUV.x * 2.0 - 1.0, pointerUV.y * 2.0 - 1.0, 0, -0.1, state.wipeFogTool);
        return true;
      }
      return false;
    }

    if (state.fluidMode === 'bubble' && state.bubbleCluster) {
      const hits = raycaster.intersectObjects(cluster.getActiveMeshes(), false);
      if (hits.length > 0) {
        draggedBubbleIdx = hits[0].object.userData.clusterIndex;
        camera.getWorldDirection(camDirTmp);
        clusterDragPlane.setFromNormalAndCoplanarPoint(camDirTmp.negate(), hits[0].point);
        clusterDragLocal.copy(hits[0].point);
        bubbleGroup.worldToLocal(clusterDragLocal);
        return true;
      }
      return false;
    }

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
    if (state.fluidMode === 'bubble' && state.bubbleCluster && draggedBubbleIdx >= 0) {
      if (isDoubleClick && movedDist < 8) {
        const popped = cluster.popBubble(draggedBubbleIdx);
        if (popped) triggerBurstAt(popped.pos, popped.radius);
      }
      draggedBubbleIdx = -1;
      isPointerDown = false;
      return;
    }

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
    const gDir = bus.uGravityDir.value;

    if (state.fluidMode === 'bubble') {
      if (pokeImpulse > 0.001) pokeImpulse *= Math.exp(-dt * 3.4);
      else pokeImpulse = 0.0;
      bubbleUniforms.uPokeImpulse.value = pokeImpulse;

      if (bubblePopTimer > 0.001) {
        bubblePopTimer = Math.max(0.0, bubblePopTimer - dt * 0.72);
        const drag = Math.exp(-dt * 2.1);
        for (let i = 0; i < burstCount; i++) {
          const i3 = i * 3;
          const flutter = Math.sin(elapsedTime * 5.2 + burstHue[i] * 18.0) * 0.35;
          burstVel[i3] = (burstVel[i3] + flutter * dt) * drag;
          burstVel[i3 + 1] = (burstVel[i3 + 1] - (0.65 - burstSize[i] * 1.4) * dt) * drag;
          burstVel[i3 + 2] = burstVel[i3 + 2] * drag;
          burstPos[i3] += burstVel[i3] * dt;
          burstPos[i3 + 1] += burstVel[i3 + 1] * dt;
          burstPos[i3 + 2] += burstVel[i3 + 2] * dt;
        }
        burstGeo.attributes.position.needsUpdate = true;
        burstUniforms.uLife.value = bubblePopTimer;
        burstUniforms.uTime.value = elapsedTime;
        if (bubblePopTimer <= 0.002) burstPoints.visible = false;
      }

      bubbleSolver.step({
        dt,
        time: elapsedTime,
        vorticity: state.vorticity,
        viscosity: state.viscosity,
        windStrength,
        pointerActive: !state.bubbleCluster && isPointerOverFluid,
        pointerUV,
        pointerDelta,
        jacobiIters: state.gpuHigh ? 18 : 10
      });

      const tex = bubbleSolver.getStateTextures();
      bubbleUniforms.uFilmTex.value = tex.film;
      bubbleUniforms.uVelocityTex.value = tex.velocity;

      if (state.bubbleCluster) {
        cluster.step(dt, elapsedTime, gDir, windStrength, draggedBubbleIdx, draggedBubbleIdx >= 0 ? clusterDragLocal : null);
      } else {
        bubbleScaleAnim += (1.0 - bubbleScaleAnim) * Math.min(1.0, dt * 6.5);
        bubbleMesh.scale.setScalar(bubbleScaleAnim);
        bubbleMesh.position.y = Math.sin(elapsedTime * 1.35) * 0.09;
      }
    } else if (state.fluidMode === 'drops') {
      dropsSolver.step({
        dt,
        rainRate: state.rainRate,
        gravityX: gDir.x,
        gravityY: gDir.y,
        fogCondense: true
      });
      dropPosRadAttr.needsUpdate = true;
      dropVelPhaseAttr.needsUpdate = true;
      if (dropsSolver.consumeFogDirty()) {
        fogTex.needsUpdate = true;
      }
    } else {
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
        const mx = Math.sin(elapsedTime * 0.65) * 0.38 + gDir.x * 0.65;
        const mz = Math.cos(elapsedTime * 0.52) * 0.34 + gDir.z * 0.65;
        const buoyY = 0.14 + Math.sin(elapsedTime * 2.4) * 0.045;
        floatMochi.root.position.set(mx, buoyY, mz);
        mochiUV.set(THREE.MathUtils.clamp(mx / BASIN_SIZE + 0.5, 0.1, 0.9), THREE.MathUtils.clamp(0.5 - mz / BASIN_SIZE, 0.1, 0.9));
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
    const grp = isBubble ? bubbleGroup : state.fluidMode === 'drops' ? dropsGroup : basinGroup;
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
    panelTitle: 'Fluid, Bubbles & Drops',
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
      draggedBubbleIdx = -1;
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
      cluster.dispose();
      waterSolver.dispose();
      causticsRT.dispose();
      fogTex.dispose();
      bubbleGeo.dispose();
      bubbleMat.dispose();
      burstGeo.dispose();
      burstMat.dispose();
      causticsGeo.dispose();
      causticsMat.dispose();
      floorGeo.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      glassPaneGeo.dispose();
      glassPaneMat.dispose();
      dropletsGeo.dispose();
      dropletMat.dispose();
    }
  };
}
