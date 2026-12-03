import * as THREE from 'three';
import { createClothSolver } from './clothSolver.js';
import { createTearSafeClothGeometry } from './clothMesh.js';
import { CLOTH_VERTEX_SHADER, CLOTH_FRAGMENT_SHADER } from './clothShaders.js';
import { CLOTH_PRESETS } from './clothPresets.js';
import { createBlobCreature } from '../fur/blobCreature.js';

export function createClothSimulation({ renderer, lightingBus, initialGpuHigh }) {
  const state = {
    ...CLOTH_PRESETS[0],
    formMode: 'veil', // 'veil' | 'cape'
    toolMode: 'grab', // 'grab' | 'wind' | 'tear'
    pinsReleased: false,
    gpuHigh: Boolean(initialGpuHigh)
  };

  const root = new THREE.Group();
  root.name = 'SimClothRoot';
  root.visible = false;

  const scaleGroup = new THREE.Group();
  root.add(scaleGroup);

  const GRID_HIGH = 96;
  const solver = createClothSolver(renderer, GRID_HIGH);

  const bus = lightingBus.uniforms;
  const clothUniforms = {
    uPosTex: { value: solver.getStateTextures().position },
    uTearMaskTex: { value: solver.getStateTextures().tearMask },
    uTexel: { value: 1.0 / GRID_HIGH },
    uWarpColor: { value: new THREE.Color(state.warpColor) },
    uWeftColor: { value: new THREE.Color(state.weftColor) },
    uSheer: { value: state.sheer },
    uSheen: { value: state.sheen },
    uIridescence: { value: state.iridescence },
    uRoughness: { value: state.roughness },
    uWeaveScale: { value: state.weaveScale },
    uKeyLightDir: bus.uKeyLightDir,
    uKeyLightColor: bus.uKeyLightColor,
    uKeyLightIntensity: bus.uKeyLightIntensity,
    uRimLightDir: bus.uRimLightDir,
    uRimLightColor: bus.uRimLightColor,
    uRimIntensity: bus.uRimIntensity,
    uAmbientIntensity: bus.uAmbientIntensity,
    uEnvSkyColor: bus.uEnvSkyColor,
    uEnvGroundColor: bus.uEnvGroundColor,
    uEnvTintStrength: bus.uEnvTintStrength
  };

  const clothGeo = createTearSafeClothGeometry(GRID_HIGH);
  const clothMat = new THREE.ShaderMaterial({
    vertexShader: CLOTH_VERTEX_SHADER,
    fragmentShader: CLOTH_FRAGMENT_SHADER,
    uniforms: clothUniforms,
    transparent: true,
    depthWrite: state.sheer < 0.25,
    side: THREE.DoubleSide
  });

  const clothMesh = new THREE.Mesh(clothGeo, clothMat);
  clothMesh.name = 'GossamerClothMesh';
  clothMesh.frustumCulled = false;
  clothMesh.renderOrder = 3;
  scaleGroup.add(clothMesh);

  // Elegant brushed-metal curtain rod & 5 rings for Veil mode
  const rodGroup = new THREE.Group();
  const rodMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.78,
    roughness: 0.24
  });
  const rodBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.95, 16), rodMat);
  rodBar.rotation.z = Math.PI / 2;
  rodBar.position.set(0, 1.22, 0);
  rodGroup.add(rodBar);

  for (let r = 0; r < 5; r++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.009, 10, 20), rodMat);
    ring.position.set(-1.325 + r * (2.65 / 4), 1.2, 0);
    ring.rotation.y = Math.PI / 2;
    rodGroup.add(ring);
  }
  scaleGroup.add(rodGroup);

  // Reusable stylized Mochi creature for Draped Cape mode
  const mochi = createBlobCreature();
  mochi.skinMaterial.color.set('#3b2754');
  mochi.root.visible = false;
  scaleGroup.add(mochi.root);

  // Invisible interactive proxy plane for silky-smooth, zero-readback UV raycasting
  const proxyGeo = new THREE.PlaneGeometry(2.65, 2.35, 1, 1);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  const proxyPlane = new THREE.Mesh(proxyGeo, proxyMat);
  proxyPlane.position.set(0, 0.0, 0.0);
  scaleGroup.add(proxyPlane);

  const grabDragPlane = new THREE.Plane();
  const dragHitWorld = new THREE.Vector3();
  const pointerLocalPos = new THREE.Vector3();
  const prevPointerLocalPos = new THREE.Vector3();
  const pointerLocalVel = new THREE.Vector3();
  const grabUV = new THREE.Vector2(0.5, 0.5);
  const prevTearUV = new THREE.Vector2(0.5, 0.5);
  const curTearUV = new THREE.Vector2(0.5, 0.5);
  const mochiAttachMatrix = new THREE.Matrix4();
  const shadowProxy = {
    x: 0,
    y: 0,
    z: 0,
    scaleX: 0.25,
    scaleY: 0.25,
    rotY: 0,
    rotZ: 0,
    shadowStrength: 0.35,
    showStudioShadow: true
  };

  let isHoveringCloth = false;
  let isDraggingCloth = false;
  let currentEnvId = 'studio';

  function syncFormVisuals() {
    const isCape = state.formMode === 'cape';
    rodGroup.visible = !isCape && !state.pinsReleased;
    mochi.root.visible = isCape;
    proxyPlane.position.set(0, isCape ? -0.15 : 0.0, isCape ? -0.55 : 0.0);
    mochi.root.updateMatrix();
    mochiAttachMatrix.copy(mochi.root.matrix);
    solver.resetCloth(state.formMode, mochiAttachMatrix);
  }

  const uiSchema = [
    {
      title: 'Fabric Presets',
      items: [{ type: 'presets', presets: CLOTH_PRESETS }]
    },
    {
      title: 'Form & Interaction',
      items: [
        {
          type: 'segmented',
          key: 'formMode',
          options: [
            { value: 'veil', label: 'Veil Curtain' },
            { value: 'cape', label: 'Mochi Cape' }
          ]
        },
        {
          type: 'segmented',
          key: 'toolMode',
          compact: true,
          options: [
            { value: 'grab', label: 'Grab / Pull' },
            { value: 'wind', label: 'Wind Swirl' },
            { value: 'tear', label: 'Tear / Cut' }
          ]
        },
        {
          type: 'actions',
          actions: [
            { action: 'togglePins', label: 'Release / Pin Top' },
            { action: 'resetCloth', label: 'Reset Cloth' }
          ]
        }
      ]
    },
    {
      title: 'Weave & Micro-Fiber Shading',
      items: [
        {
          type: 'colorPair',
          colors: [
            { key: 'warpColor', label: 'Warp Thread', fallback: '#e0f2fe' },
            { key: 'weftColor', label: 'Weft Thread', fallback: '#f5d0fe' }
          ]
        },
        {
          type: 'slider',
          key: 'sheer',
          label: 'Sheer Translucency',
          min: 0.0,
          max: 0.92,
          step: 0.01,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'sheen',
          label: 'Charlie Velvet Sheen',
          min: 0.0,
          max: 1.2,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'iridescence',
          label: 'Organza Iridescence',
          min: 0.0,
          max: 1.0,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'roughness',
          label: 'Silk Roughness',
          min: 0.08,
          max: 0.95,
          step: 0.01,
          format: (v) => Number(v).toFixed(2)
        },
        {
          type: 'slider',
          key: 'weaveScale',
          label: 'Weave Density',
          min: 24,
          max: 140,
          step: 2,
          format: (v) => `${Math.round(v)} TPI`
        }
      ]
    },
    {
      title: 'XPBD Dynamics',
      items: [
        {
          type: 'slider',
          key: 'stiffness',
          label: 'Stretch Stiffness',
          min: 0.35,
          max: 1.0,
          step: 0.01,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'bendStiffness',
          label: 'Bending Stiffness',
          min: 0.0,
          max: 0.95,
          step: 0.01,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'gravity',
          label: 'Fabric Weight',
          min: 0.4,
          max: 6.5,
          step: 0.1,
          format: (v) => `${Number(v).toFixed(1)} g`
        }
      ]
    }
  ];

  function applyEnvironment(envId) {
    currentEnvId = envId;
    const isDesk = envId === 'highrise';
    const isAR = envId === 'ar';
    const s = isDesk || isAR ? 0.25 : 1.0;
    const ox = isDesk ? -0.14 : 0.0;
    const oz = isDesk ? 0.38 : 0.0;
    scaleGroup.scale.setScalar(s);
    scaleGroup.position.set(ox, -0.94 * (1.0 - s), oz);
  }

  function getCameraFraming(envId, isMobile, aspect) {
    const isDesk = envId === 'highrise';
    const isAR = envId === 'ar';
    const s = isDesk || isAR ? 0.25 : 1.0;
    const ox = isDesk ? -0.14 : 0.0;
    const oz = isDesk ? 0.38 : 0.0;
    const mobileZoomOut = isMobile ? Math.max(1.38, Math.min(1.9, 0.82 / Math.max(0.42, aspect))) : 1.0;
    const targetY = -0.94 * (1.0 - s) + 0.08 * s;

    if (isAR) {
      return {
        target: [0.0, targetY, 0.0],
        position: [0.0, 0.35, 6.2 * mobileZoomOut],
        minDistance: 1.4,
        maxDistance: 14.0 * mobileZoomOut
      };
    }
    const camZ = state.formMode === 'cape' ? 6.6 : 5.6;
    return {
      target: [ox, targetY, oz],
      position: [ox + (state.formMode === 'cape' ? 1.8 * s : 0.0), targetY + 0.35 * s, oz + camZ * s * mobileZoomOut],
      minDistance: 2.2 * s,
      maxDistance: 15.0 * s * mobileZoomOut
    };
  }

  function getHintText() {
    if (state.toolMode === 'tear') {
      return 'Tear Mode: Drag across cloth to slice open live seams · Click Reset Cloth to restore';
    }
    if (state.toolMode === 'wind') {
      return 'Wind Swirl: Sweep cursor across fabric to stir billowing gusts · Drag outside to orbit';
    }
    if (state.formMode === 'cape') {
      return 'Mochi Cape: Drag cloth to tug cape · Click Mochi to boop · Orbit to inspect back drape';
    }
    return 'Grab Mode: Drag cloth to pull & stretch sheer veil · Switch to Tear to cut · Drag outside to orbit';
  }

  function onParamChange(key, value) {
    switch (key) {
      case 'formMode':
        state.pinsReleased = false;
        syncFormVisuals();
        break;
      case 'warpColor':
        clothUniforms.uWarpColor.value.set(value);
        break;
      case 'weftColor':
        clothUniforms.uWeftColor.value.set(value);
        break;
      case 'sheer':
        clothUniforms.uSheer.value = value;
        clothMat.depthWrite = value < 0.25;
        break;
      case 'sheen':
        clothUniforms.uSheen.value = value;
        break;
      case 'iridescence':
        clothUniforms.uIridescence.value = value;
        break;
      case 'roughness':
        clothUniforms.uRoughness.value = value;
        break;
      case 'weaveScale':
        clothUniforms.uWeaveScale.value = value;
        break;
      case 'togglePins':
        state.pinsReleased = !state.pinsReleased;
        rodGroup.visible = state.formMode === 'veil' && !state.pinsReleased;
        break;
      case 'resetCloth':
        state.pinsReleased = false;
        syncFormVisuals();
        break;
      default:
        break;
    }
  }

  function hitClothProxy(raycaster) {
    const hits = raycaster.intersectObject(proxyPlane, false);
    if (hits.length > 0 && hits[0].uv) {
      return {
        point: hits[0].point,
        u: hits[0].uv.x,
        v: 1.0 - hits[0].uv.y
      };
    }
    return null;
  }

  function onPointerMove({ raycaster, camera, container }) {
    if (isDraggingCloth && state.toolMode === 'grab') {
      if (raycaster.ray.intersectPlane(grabDragPlane, dragHitWorld)) {
        prevPointerLocalPos.copy(pointerLocalPos);
        pointerLocalPos.copy(dragHitWorld);
        scaleGroup.worldToLocal(pointerLocalPos);
        pointerLocalVel.subVectors(pointerLocalPos, prevPointerLocalPos).multiplyScalar(30.0);
        container.style.cursor = 'grabbing';
        return true;
      }
    }

    const hit = hitClothProxy(raycaster);
    if (hit) {
      prevPointerLocalPos.copy(pointerLocalPos);
      pointerLocalPos.copy(hit.point);
      scaleGroup.worldToLocal(pointerLocalPos);
      if (isHoveringCloth) {
        pointerLocalVel.subVectors(pointerLocalPos, prevPointerLocalPos).multiplyScalar(28.0);
      }
      isHoveringCloth = true;

      if (isDraggingCloth && state.toolMode === 'tear') {
        prevTearUV.copy(curTearUV);
        curTearUV.set(hit.u, hit.v);
        solver.tearSegment(prevTearUV.x, prevTearUV.y, curTearUV.x, curTearUV.y, 1.8);
      } else {
        curTearUV.set(hit.u, hit.v);
      }
      container.style.cursor = state.toolMode === 'tear' ? 'crosshair' : 'pointer';
      return true;
    }

    isHoveringCloth = false;
    pointerLocalVel.multiplyScalar(0.5);
    container.style.cursor = 'grab';
    return false;
  }

  function onPointerDown({ raycaster, camera }) {
    // Allow clicking Mochi in Cape mode to boop
    if (state.formMode === 'cape') {
      const mochiHits = raycaster.intersectObject(mochi.bodyMesh, false);
      if (mochiHits.length > 0) {
        mochi.triggerBoop();
        return true;
      }
    }

    const hit = hitClothProxy(raycaster);
    if (!hit) return false;

    isDraggingCloth = true;
    grabUV.set(hit.u, hit.v);
    curTearUV.set(hit.u, hit.v);
    prevTearUV.set(hit.u, hit.v);

    pointerLocalPos.copy(hit.point);
    scaleGroup.worldToLocal(pointerLocalPos);

    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    grabDragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hit.point);

    if (state.toolMode === 'tear') {
      solver.tearSegment(hit.u, hit.v, hit.u, hit.v, 1.8);
    }
    return true;
  }

  function onPointerUp() {
    isDraggingCloth = false;
  }

  function update(dt, elapsedTime, { pointerNDC, camera, envId, windStrength }) {
    pointerLocalVel.multiplyScalar(Math.exp(-dt * 10.0));

    if (state.formMode === 'cape') {
      mochi.update(dt, pointerNDC, camera.position, envId === 'ar');
      mochi.root.updateMatrix();
      mochiAttachMatrix.copy(mochi.root.matrix);
    } else {
      mochiAttachMatrix.identity();
    }

    const toolCode = state.toolMode === 'grab' ? 0.0 : state.toolMode === 'wind' ? 1.0 : 2.0;

    solver.step({
      dt,
      time: elapsedTime,
      gravity: state.gravity,
      windStrength,
      stiffness: state.stiffness,
      bendStiffness: state.bendStiffness,
      pinsReleased: state.pinsReleased,
      formMode: state.formMode,
      attachMatrix: mochiAttachMatrix,
      floorY: -0.92,
      substeps: state.gpuHigh ? 8 : 4,
      pointerActive: isHoveringCloth || isDraggingCloth,
      pointerDown: isDraggingCloth,
      toolMode: toolCode,
      grabUV,
      grabWorldPos: pointerLocalPos,
      pointerPos: pointerLocalPos,
      pointerVel: pointerLocalVel
    });

    const tex = solver.getStateTextures();
    clothUniforms.uPosTex.value = tex.position;
    clothUniforms.uTearMaskTex.value = tex.tearMask;
  }

  function getShadowProxy() {
    const isCape = state.formMode === 'cape';
    shadowProxy.x = scaleGroup.position.x + (isCape ? mochi.root.position.x * scaleGroup.scale.x : 0);
    shadowProxy.y = scaleGroup.position.y + (isCape ? mochi.root.position.y * scaleGroup.scale.y : 0);
    shadowProxy.z = scaleGroup.position.z + (isCape ? mochi.root.position.z * scaleGroup.scale.z : 0);
    shadowProxy.scaleX = isCape ? mochi.root.scale.x * scaleGroup.scale.x : 0.25;
    shadowProxy.scaleY = isCape ? mochi.root.scale.y * scaleGroup.scale.y : 0.25;
    shadowProxy.rotY = isCape ? mochi.root.rotation.y : 0;
    shadowProxy.rotZ = isCape ? mochi.root.rotation.z : 0;
    shadowProxy.shadowStrength = isCape ? 0.9 : 0.35;
    shadowProxy.showStudioShadow = true;
    return shadowProxy;
  }

  return {
    id: 'cloth',
    label: 'Cloth',
    panelTitle: 'Cloth & Micro-Fiber',
    accentColor: '#93c5fd',
    root,
    state,
    uiSchema,
    solverDescriptor: solver.descriptor,
    mount() {
      root.visible = true;
      clothUniforms.uSheer.value = state.sheer;
    },
    unmount() {
      root.visible = false;
      isHoveringCloth = false;
      isDraggingCloth = false;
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
      solver.dispose();
      clothGeo.dispose();
      clothMat.dispose();
      proxyGeo.dispose();
      proxyMat.dispose();
    }
  };
}
