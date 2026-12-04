import * as THREE from 'three';
import { createBlobCreature } from './blobCreature.js';
import { createGPUFurPhysics } from './gpuPhysics.js';
import { createGPUFurSystem } from './furSystem.js';
import { getLang, formatARPlacedHint } from '../../core/i18n.js';

export const FUR_PRESETS = [
  {
    name: 'Sakura Mochi',
    baseColor: '#5e2bff',
    tipColor: '#ff9ec7',
    furLength: 0.31,
    furDensity: 0.75,
    roughness: 0.77,
    specular: 0.24,
    clumping: 0.35,
    curliness: 0.23
  },
  {
    name: 'Golden Fluff',
    baseColor: '#7c3f14',
    tipColor: '#fde68a',
    furLength: 0.38,
    furDensity: 0.92,
    roughness: 0.77,
    specular: 0.24,
    clumping: 0.64,
    curliness: 0.58
  },
  {
    name: 'Midnight Velvet',
    baseColor: '#131638',
    tipColor: '#67e8f9',
    furLength: 0.29,
    furDensity: 0.95,
    roughness: 0.77,
    specular: 0.24,
    clumping: 0.44,
    curliness: 0.15
  },
  {
    name: 'Matcha Puff',
    baseColor: '#1e4631',
    tipColor: '#bbf7d0',
    furLength: 0.36,
    furDensity: 0.86,
    roughness: 0.77,
    specular: 0.24,
    clumping: 0.62,
    curliness: 0.72
  }
];

export function createFurSimulation({ renderer, lightingBus, initialGpuHigh }) {
  const state = {
    ...FUR_PRESETS[0],
    gpuFurEnabled: Boolean(initialGpuHigh)
  };

  const creature = createBlobCreature();
  const gpuPhysics = createGPUFurPhysics(renderer);
  if (state.gpuFurEnabled && !gpuPhysics.isGPGPUActive) {
    state.gpuFurEnabled = false;
  }

  const furSystem = createGPUFurSystem(creature.bodyGeometry, state, lightingBus);
  creature.root.add(furSystem.shellMesh);
  creature.root.add(furSystem.strandMesh);
  creature.skinMaterial.color.set(state.baseColor).multiplyScalar(0.55);

  const root = new THREE.Group();
  root.name = 'SimFurRoot';
  root.add(creature.root);

  const pointerLocalPos = new THREE.Vector3(0, 0, 2);
  const prevPointerLocalPos = new THREE.Vector3(0, 0, 2);
  const pointerVelocity = new THREE.Vector3(0, 0, 0);
  const webglInertiaDisp = new THREE.Vector3(0, 0, 0);
  const webglInertiaVel = new THREE.Vector3(0, 0, 0);
  const webglForceTmp = new THREE.Vector3(0, 0, 0);
  const shadowProxy = {
    x: 0,
    y: 0,
    z: 0,
    scaleX: 1,
    scaleY: 1,
    rotY: 0,
    rotZ: 0,
    shadowStrength: 1.0,
    showStudioShadow: true
  };

  let isPointerOverCreature = false;
  let boopShockwave = 0.0;
  let currentEnvId = 'studio';

  const uiSchema = [
    {
      title: 'Quick Presets',
      items: [{ type: 'presets', presets: FUR_PRESETS }]
    },
    {
      title: 'Coat Geometry',
      items: [
        {
          type: 'slider',
          key: 'furLength',
          label: 'Fur Length',
          min: 0.06,
          max: 0.62,
          step: 0.01,
          format: (v) => `${(v * 2.0).toFixed(2)}" (${Math.round(v * 50.8)} mm)`
        },
        {
          type: 'slider',
          key: 'furDensity',
          label: 'Fur Density',
          min: 0.12,
          max: 1.0,
          step: 0.01,
          format: (v, s) =>
            s.gpuFurEnabled
              ? `${Math.round(v * 100)}% (${Math.round(v * 60)}k)`
              : `${Math.round(v * 100)}% (${getLang() === 'zh' ? '轻量' : 'Lite'})`
        },
        {
          type: 'slider',
          key: 'curliness',
          label: 'Curl / Waviness',
          min: 0.0,
          max: 1.0,
          step: 0.01,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'clumping',
          label: 'Tuft Clumping',
          min: 0.0,
          max: 1.0,
          step: 0.01,
          format: (v) => `${Math.round(v * 100)}%`
        }
      ]
    },
    {
      title: 'Marschner Hair Shading',
      items: [
        {
          type: 'colorPair',
          colors: [
            { key: 'baseColor', label: 'Root Color', fallback: '#5e2bff' },
            { key: 'tipColor', label: 'Tip Color', fallback: '#ff9ec7' }
          ]
        },
        {
          type: 'slider',
          key: 'roughness',
          label: 'Roughness',
          min: 0.06,
          max: 0.95,
          step: 0.01,
          format: (v) => Number(v).toFixed(2)
        },
        {
          type: 'slider',
          key: 'specular',
          label: 'Specular',
          min: 0.0,
          max: 2.0,
          step: 0.02,
          format: (v) => Number(v).toFixed(2)
        }
      ]
    }
  ];

  function getHintText(envId) {
    if (envId === 'ar') {
      return 'AR Active: Tap screen to place Mochi on detected surface · Pet or boop him · Drag to orbit';
    }
    return 'Drag across Mochi-Puff to pet & comb fur · Click creature to boop · Orbit with mouse';
  }

  function applyEnvironment(envId) {
    const prevEnv = currentEnvId;
    currentEnvId = envId;
    if ((prevEnv === 'ar' && envId !== 'ar') || (envId !== 'ar' && creature.isPlaced())) {
      creature.resetPlacement(false);
    }
    const isDesk = envId === 'highrise';
    const isAR = envId === 'ar';
    const s = isDesk || isAR ? 0.25 : 1.0;
    const deskX = isDesk ? -0.14 : 0.0;
    const deskZ = isDesk ? 0.42 : 0.0;
    creature.setEnvironmentScale(s, deskX, deskZ);
  }

  function getCameraFraming(envId, isMobile, aspect) {
    const isDesk = envId === 'highrise';
    const isAR = envId === 'ar';
    const s = isDesk || isAR ? 0.25 : 1.0;
    const deskX = isDesk ? -0.14 : 0.0;
    const deskZ = isDesk ? 0.42 : 0.0;
    const mobileZoomOut = isMobile
      ? Math.max(1.45, Math.min(1.95, 0.82 / Math.max(0.42, aspect)))
      : 1.0;

    if (isAR) {
      const targetY = -0.94 * (1.0 - s) + 0.05 * s;
      return {
        target: [0.0, targetY, 0.0],
        position: [0.0, 0.35, 6.2 * mobileZoomOut],
        minDistance: 1.4,
        maxDistance: 14.0 * mobileZoomOut
      };
    }
    const targetY = -0.94 * (1.0 - s) + 0.05 * s;
    return {
      target: [deskX, targetY, deskZ],
      position: [deskX, targetY + 0.4 * s, deskZ + 6.4 * s * mobileZoomOut],
      minDistance: 2.6 * s,
      maxDistance: 15.0 * s * mobileZoomOut
    };
  }

  function onParamChange(key, value) {
    const u = furSystem.sharedUniforms;
    switch (key) {
      case 'furLength':
        u.uFurLength.value = value;
        break;
      case 'furDensity':
        furSystem.updateDensity(value);
        break;
      case 'clumping':
        u.uClumping.value = value;
        break;
      case 'curliness':
        u.uCurliness.value = value;
        break;
      case 'baseColor':
        u.uBaseColor.value.set(value);
        creature.skinMaterial.color.set(value).multiplyScalar(0.55);
        break;
      case 'tipColor':
        u.uTipColor.value.set(value);
        break;
      case 'roughness':
        u.uRoughness.value = value;
        break;
      case 'specular':
        u.uSpecular.value = value;
        break;
      default:
        break;
    }
  }

  function setHighPhysicsMode(enabled) {
    const active = Boolean(enabled) && gpuPhysics.isGPGPUActive;
    state.gpuFurEnabled = active;
    furSystem.setGPUFurEnabled(active);
    return active;
  }

  function setRecordMode(isRecord) {
    furSystem.updateDensity(isRecord ? 0.48 : state.furDensity || 0.75);
  }

  function onPointerMove({ raycaster, container }) {
    const hits = raycaster.intersectObject(creature.bodyMesh, false);
    if (hits.length > 0) {
      prevPointerLocalPos.copy(pointerLocalPos);
      pointerLocalPos.copy(hits[0].point);
      creature.root.worldToLocal(pointerLocalPos);
      if (isPointerOverCreature) {
        pointerVelocity.subVectors(pointerLocalPos, prevPointerLocalPos).multiplyScalar(32.0);
      }
      isPointerOverCreature = true;
      container.style.cursor = 'pointer';
      return true;
    }
    isPointerOverCreature = false;
    pointerVelocity.multiplyScalar(0.5);
    container.style.cursor = 'grab';
    return false;
  }

  function onPointerDown() {
    return isPointerOverCreature;
  }

  function onPointerUp({ movedDist, envId, envManager, pointerNDC, camera, tapToPlaceEnabled, setHint }) {
    if (movedDist < 6) {
      if (isPointerOverCreature) {
        creature.triggerBoop();
        boopShockwave = 1.0;
      } else if (envId === 'ar' && tapToPlaceEnabled) {
        const planeHit = envManager.estimatePlaneAt(pointerNDC.x, pointerNDC.y);
        if (planeHit && planeHit.point) {
          pointerNDC.set(0, 0);
          creature.placeAt(planeHit.point, planeHit.normal, true, camera.position);
          envManager.triggerPlacementPulse(planeHit.point);
          setHint(formatARPlacedHint(planeHit.surfaceType, planeHit.depth, planeHit.confidence));
        }
      }
    }
  }

  function onARReset() {
    creature.resetPlacement();
  }

  function update(dt, elapsedTime, { pointerNDC, camera, envId, windStrength }) {
    if (boopShockwave > 0.001) {
      boopShockwave *= Math.exp(-dt * 2.8);
    } else {
      boopShockwave = 0.0;
    }
    pointerVelocity.multiplyScalar(Math.exp(-dt * 12.0));

    creature.update(dt, pointerNDC, camera.position, envId === 'ar');

    let physicsTexture = gpuPhysics.fallbackTexture;
    if (state.gpuFurEnabled) {
      physicsTexture = gpuPhysics.step({
        time: elapsedTime,
        dt,
        windStrength,
        creatureVelocity: creature.animState.velocity,
        creatureAngularVel: creature.animState.angularVelocity,
        pointerLocalPos,
        pointerVelocity,
        pointerActive: isPointerOverCreature,
        boopShockwave
      });
    } else {
      webglForceTmp.set(0, -0.32, 0);
      webglForceTmp.addScaledVector(creature.animState.velocity, -1.65);
      if (isPointerOverCreature) {
        webglForceTmp.addScaledVector(pointerVelocity, 0.85);
      }
      webglForceTmp.addScaledVector(webglInertiaDisp, -24.0);
      webglInertiaVel.addScaledVector(webglForceTmp, dt);
      webglInertiaVel.multiplyScalar(Math.exp(-5.5 * dt));
      webglInertiaDisp.addScaledVector(webglInertiaVel, dt);
      if (webglInertiaDisp.lengthSq() > 0.64) {
        webglInertiaDisp.normalize().multiplyScalar(0.8);
      }
    }

    const u = furSystem.sharedUniforms;
    u.uPhysicsTex.value = physicsTexture;
    u.uPointerLocalPos.value.copy(pointerLocalPos);
    u.uPointerActive.value = isPointerOverCreature ? 1.0 : 0.0;
    u.uWebGLInertia.value.copy(webglInertiaDisp);
    u.uBoopShockwave.value = boopShockwave;
  }

  function getShadowProxy() {
    shadowProxy.x = creature.root.position.x;
    shadowProxy.y = creature.root.position.y;
    shadowProxy.z = creature.root.position.z;
    shadowProxy.scaleX = creature.root.scale.x;
    shadowProxy.scaleY = creature.root.scale.y;
    shadowProxy.rotY = creature.root.rotation.y;
    shadowProxy.rotZ = creature.root.rotation.z;
    shadowProxy.shadowStrength = 1.0;
    shadowProxy.showStudioShadow = true;
    return shadowProxy;
  }

  return {
    id: 'fur',
    label: 'Fur',
    panelTitle: 'Fur & Marschner Shading',
    accentColor: '#ff8fb1',
    root,
    state,
    uiSchema,
    solverDescriptor: gpuPhysics.descriptor,
    mount() {
      root.visible = true;
      furSystem.sharedUniforms.uFurLength.value = state.furLength;
    },
    unmount() {
      root.visible = false;
      isPointerOverCreature = false;
    },
    applyEnvironment,
    getCameraFraming,
    getHintText,
    onParamChange,
    setHighPhysicsMode,
    setRecordMode,
    onPointerMove,
    onPointerDown,
    onPointerUp,
    onARReset,
    update,
    getShadowProxy,
    dispose() {
      gpuPhysics.dispose();
    }
  };
}
