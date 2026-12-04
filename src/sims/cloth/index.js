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
    toolMode: 'grab', // 'grab' | 'wind' | 'wet' | 'tear'
    pinsReleased: false,
    pushOrb: false,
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
  const initTextures = solver.getStateTextures();
  const clothUniforms = {
    uPosTex: { value: initTextures.position },
    uTearMaskTex: { value: initTextures.tearMask },
    uWetnessTex: { value: initTextures.wetness },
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

  // Brushed-metal curtain rod & 5 rings for Veil mode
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

  // Interactive 3D Push Orb (crystal glass sphere you can drag to push & tent up sheer cloth)
  const ORB_RADIUS = 0.52;
  const orbGeo = new THREE.SphereGeometry(ORB_RADIUS, 40, 32);
  const orbMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    roughness: 0.08,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.62
  });
  const orbMesh = new THREE.Mesh(orbGeo, orbMat);
  orbMesh.name = 'ClothPushOrb';
  orbMesh.position.set(0.0, 0.06, -0.32);
  orbMesh.visible = state.pushOrb;
  scaleGroup.add(orbMesh);

  // Reusable stylized Mochi creature for Draped Cape mode
  const mochi = createBlobCreature();
  mochi.skinMaterial.color.set('#3b2754');
  mochi.root.visible = false;
  scaleGroup.add(mochi.root);

  // Invisible interactive proxy plane for silky-smooth, zero-readback UV raycasting
  const proxyGeo = new THREE.PlaneGeometry(2.65, 2.15, 1, 1);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  const proxyPlane = new THREE.Mesh(proxyGeo, proxyMat);
  proxyPlane.position.set(0, 0.12, 0.0);
  scaleGroup.add(proxyPlane);

  const grabDragPlane = new THREE.Plane();
  const dragHitWorld = new THREE.Vector3();
  const camDirTmp = new THREE.Vector3();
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
  let isDraggingOrb = false;

  function syncFormVisuals(clearWet = true) {
    const isCape = state.formMode === 'cape';
    rodGroup.visible = !isCape && !state.pinsReleased;
    mochi.root.visible = isCape;
    orbMesh.visible = !isCape && state.pushOrb;
    proxyPlane.position.set(0, isCape ? -0.15 : 0.12, isCape ? -0.55 : 0.0);
    mochi.root.updateMatrix();
    mochiAttachMatrix.copy(mochi.root.matrix);
    solver.resetCloth(state.formMode, mochiAttachMatrix, clearWet);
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
            { value: 'grab', label: 'Grab' },
            { value: 'wind', label: 'Wind' },
            { value: 'wet', label: 'Wet Spray' },
            { value: 'tear', label: 'Tear' }
          ]
        },
        {
          type: 'toggles',
          toggles: [{ key: 'pushOrb', label: 'Push Glass Orb' }]
        },
        {
          type: 'actions',
          actions: [
            { action: 'soakCloth', label: 'Soak Silk' },
            { action: 'dryCloth', label: 'Dry Cloth' }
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
      title: 'Weave & Wet Micro-Fiber',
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
          label: 'Dry Weight',
          min: 0.4,
          max: 6.5,
          step: 0.1,
          format: (v) => `${Number(v).toFixed(1)} g`
        }
      ]
    }
  ];

  function applyEnvironment(envId) {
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
    if (state.toolMode === 'wet') {
      return 'Wet Spray: Drag across fabric to soak silk (heavier, darker, sheerer & clings to curves)';
    }
    if (state.toolMode === 'tear') {
      return 'Tear Mode: Drag across cloth to slice open live seams · Click Reset Cloth to restore';
    }
    if (state.toolMode === 'wind') {
      return 'Wind Swirl: Sweep cursor across fabric to stir billowing gusts · Drag outside to orbit';
    }
    if (state.pushOrb && state.formMode === 'veil') {
      return 'Push Orb Active: Drag the glass sphere to tent & billow cloth · Drag fabric to grab';
    }
    if (state.formMode === 'cape') {
      return 'Mochi Cape: Spray water for wet cling · Click Mochi to boop · Orbit to inspect drape';
    }
    return 'Grab Mode: Drag cloth to pull sheer veil · Try Wet Spray, Push Orb, or Tear';
  }

  function onParamChange(key, value) {
    switch (key) {
      case 'formMode':
        state.pinsReleased = false;
        syncFormVisuals(true);
        break;
      case 'pushOrb':
        orbMesh.visible = Boolean(value) && state.formMode === 'veil';
        break;
      case 'soakCloth':
        solver.setWetnessAll(0.92);
        clothMat.depthWrite = false;
        break;
      case 'dryCloth':
        solver.setWetnessAll(0.0);
        clothMat.depthWrite = state.sheer < 0.25;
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
        syncFormVisuals(true);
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

  function onPointerMove({ raycaster, container }) {
    if (isDraggingOrb) {
      if (raycaster.ray.intersectPlane(grabDragPlane, dragHitWorld)) {
        scaleGroup.worldToLocal(dragHitWorld);
        orbMesh.position.set(
          THREE.MathUtils.clamp(dragHitWorld.x, -1.5, 1.5),
          THREE.MathUtils.clamp(dragHitWorld.y, -0.45, 1.1),
          THREE.MathUtils.clamp(dragHitWorld.z, -0.9, 0.9)
        );
        container.style.cursor = 'grabbing';
        return true;
      }
    }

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

    if (orbMesh.visible) {
      const orbHits = raycaster.intersectObject(orbMesh, false);
      if (orbHits.length > 0) {
        container.style.cursor = 'grab';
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
      container.style.cursor = state.toolMode === 'tear' || state.toolMode === 'wet' ? 'crosshair' : 'pointer';
      return true;
    }

    isHoveringCloth = false;
    pointerLocalVel.multiplyScalar(0.5);
    container.style.cursor = 'grab';
    return false;
  }

  function onPointerDown({ raycaster, camera }) {
    if (orbMesh.visible) {
      const orbHits = raycaster.intersectObject(orbMesh, false);
      if (orbHits.length > 0) {
        isDraggingOrb = true;
        camera.getWorldDirection(camDirTmp);
        grabDragPlane.setFromNormalAndCoplanarPoint(camDirTmp.negate(), orbHits[0].point);
        return true;
      }
    }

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

    camera.getWorldDirection(camDirTmp);
    grabDragPlane.setFromNormalAndCoplanarPoint(camDirTmp.negate(), hit.point);

    if (state.toolMode === 'tear') {
      solver.tearSegment(hit.u, hit.v, hit.u, hit.v, 1.8);
    } else if (state.toolMode === 'wet') {
      clothMat.depthWrite = false;
    }
    return true;
  }

  function onPointerUp() {
    isDraggingCloth = false;
    isDraggingOrb = false;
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

    // Gentle orbital float when Push Orb is enabled and not being dragged
    if (orbMesh.visible && !isDraggingOrb) {
      orbMesh.position.z = Math.sin(elapsedTime * 1.1) * 0.42;
      orbMesh.position.x = Math.cos(elapsedTime * 0.72) * 0.48;
    }

    const toolCode =
      state.toolMode === 'grab' ? 0.0 :
      state.toolMode === 'wind' ? 1.0 :
      state.toolMode === 'tear' ? 2.0 : 3.0;

    solver.step({
      dt,
      time: elapsedTime,
      gravity: state.gravity,
      gravityDir: bus.uGravityDir.value,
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
      pointerVel: pointerLocalVel,
      sprayUV: curTearUV,
      orbActive: orbMesh.visible,
      orbPos: orbMesh.position,
      orbRadius: ORB_RADIUS
    });

    const tex = solver.getStateTextures();
    clothUniforms.uPosTex.value = tex.position;
    clothUniforms.uTearMaskTex.value = tex.tearMask;
    clothUniforms.uWetnessTex.value = tex.wetness;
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
    panelTitle: 'Cloth & Wet Micro-Fiber',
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
      isDraggingOrb = false;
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
      orbGeo.dispose();
      orbMat.dispose();
      proxyGeo.dispose();
      proxyMat.dispose();
    }
  };
}
