import * as THREE from 'three';
import { createOrganicBlobGeometry } from '../fur/blobCreature.js';
import { createJellySolver } from './jellySolver.js';
import { JELLY_VERTEX_SHADER, JELLY_FRAGMENT_SHADER } from './jellyShaders.js';
import { JELLY_PRESETS } from './jellyPresets.js';

export function createJellySimulation({ lightingBus, initialGpuHigh }) {
  const state = {
    ...JELLY_PRESETS[0],
    showPlate: true,
    gpuHigh: Boolean(initialGpuHigh)
  };

  const root = new THREE.Group();
  root.name = 'SimJellyRoot';
  root.visible = false;

  const scaleGroup = new THREE.Group();
  root.add(scaleGroup);

  // Build sculpted Mochi-Puff geometry at ideal softbody resolution (56x42 = 2,451 verts)
  const jellyGeo = createOrganicBlobGeometry(56, 42);
  const posAttr = jellyGeo.attributes.position;
  const restPositions = new Float32Array(posAttr.array.length);
  restPositions.set(posAttr.array);
  jellyGeo.setAttribute('aRestPos', new THREE.BufferAttribute(restPositions, 3));
  posAttr.setUsage(THREE.DynamicDrawUsage);

  const solver = createJellySolver();
  const cageBinding = solver.bindVertices(restPositions);

  const bus = lightingBus.uniforms;
  const jellyUniforms = {
    uBodyColor: { value: new THREE.Color(state.bodyColor) },
    uCoreColor: { value: new THREE.Color(state.coreColor) },
    uCaramelColor: { value: new THREE.Color(state.caramelColor) },
    uCaramelAmount: { value: state.caramelAmount },
    uTranslucency: { value: state.translucency },
    uBubbles: { value: state.bubbles },
    uGlossiness: { value: state.glossiness },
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

  const jellyMat = new THREE.ShaderMaterial({
    vertexShader: JELLY_VERTEX_SHADER,
    fragmentShader: JELLY_FRAGMENT_SHADER,
    uniforms: jellyUniforms,
    transparent: true,
    depthWrite: true
  });

  const jellyMesh = new THREE.Mesh(jellyGeo, jellyMat);
  jellyMesh.name = 'JellyMochiMesh';
  jellyMesh.castShadow = true;
  jellyMesh.renderOrder = 3;
  scaleGroup.add(jellyMesh);

  // Single watertight LatheGeometry ceramic dessert saucer (foot at y = -1.045, flat well at y = -0.958)
  // Using one unified mesh + dedicated polygon-offset plate shadow completely eliminates Z-fighting.
  const plateGroup = new THREE.Group();
  plateGroup.name = 'JellyDessertPlate';
  const plateProfile = [
    new THREE.Vector2(0.001, -1.045),
    new THREE.Vector2(0.55, -1.045),
    new THREE.Vector2(1.06, -1.045),
    new THREE.Vector2(1.18, -1.034),
    new THREE.Vector2(1.49, -0.966),
    new THREE.Vector2(1.54, -0.936),
    new THREE.Vector2(1.51, -0.916),
    new THREE.Vector2(1.44, -0.918),
    new THREE.Vector2(1.31, -0.947),
    new THREE.Vector2(1.16, -0.958),
    new THREE.Vector2(0.55, -0.958),
    new THREE.Vector2(0.001, -0.958)
  ];
  const plateGeo = new THREE.LatheGeometry(plateProfile, 64);
  plateGeo.computeVertexNormals();
  const plateMat = new THREE.MeshPhysicalMaterial({
    color: '#f8fafc',
    roughness: 0.16,
    metalness: 0.04,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08
  });
  const plateMesh = new THREE.Mesh(plateGeo, plateMat);
  plateMesh.receiveShadow = true;
  plateMesh.castShadow = false;
  plateMesh.renderOrder = 0;
  plateGroup.add(plateMesh);

  // Soft radial contact shadow nestled cleanly inside the porcelain well (y = -0.950)
  const plateShadowCanvas = document.createElement('canvas');
  plateShadowCanvas.width = 128;
  plateShadowCanvas.height = 128;
  const psCtx = plateShadowCanvas.getContext('2d');
  const psGrad = psCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  psGrad.addColorStop(0.0, 'rgba(66, 32, 6, 0.44)');
  psGrad.addColorStop(0.45, 'rgba(92, 48, 12, 0.22)');
  psGrad.addColorStop(0.78, 'rgba(120, 68, 20, 0.06)');
  psGrad.addColorStop(1.0, 'rgba(120, 68, 20, 0.0)');
  psCtx.fillStyle = psGrad;
  psCtx.fillRect(0, 0, 128, 128);
  const plateShadowTex = new THREE.CanvasTexture(plateShadowCanvas);
  const plateShadowGeo = new THREE.CircleGeometry(1.08, 48);
  plateShadowGeo.rotateX(-Math.PI / 2);
  const plateShadowMat = new THREE.MeshBasicMaterial({
    map: plateShadowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4
  });
  const plateShadowMesh = new THREE.Mesh(plateShadowGeo, plateShadowMat);
  plateShadowMesh.position.y = -0.950;
  plateShadowMesh.renderOrder = 1;
  plateGroup.add(plateShadowMesh);
  scaleGroup.add(plateGroup);

  // Cute facial features bound to the live 3D jelly cage so eyes & smile jiggle + rotate WITH the pudding!
  const faceNodes = [];
  const eyeMat = new THREE.MeshPhysicalMaterial({
    color: '#1a1026',
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02
  });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const blushMat = new THREE.MeshBasicMaterial({
    color: '#ff5c93',
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3
  });
  const noseMat = new THREE.MeshBasicMaterial({ color: '#ff8fab' });
  const mouthMat = new THREE.MeshBasicMaterial({ color: '#3b122e' });

  for (const side of [-1, 1]) {
    const eyePivot = new THREE.Group();
    const eyeBallGeo = new THREE.SphereGeometry(0.155, 24, 18);
    eyeBallGeo.scale(0.95, 1.06, 0.62);
    const eyeBall = new THREE.Mesh(eyeBallGeo, eyeMat);
    eyePivot.add(eyeBall);

    const cl = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), catchlightMat);
    cl.position.set(-side * 0.038, 0.048, 0.095);
    eyePivot.add(cl);

    const eyeBaseQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.05, side * 0.22, 0));
    eyePivot.quaternion.copy(eyeBaseQuat);
    scaleGroup.add(eyePivot);
    faceNodes.push({ obj: eyePivot, baseQuat: eyeBaseQuat, rx: side * 0.31, ry: 0.15, rz: 0.968, isEye: true });

    const blushGeo = new THREE.SphereGeometry(0.11, 16, 12);
    blushGeo.scale(1.35, 0.72, 0.32);
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.renderOrder = 5;
    const blushBaseQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side * 0.34, -side * 0.08));
    blush.quaternion.copy(blushBaseQuat);
    scaleGroup.add(blush);
    faceNodes.push({ obj: blush, baseQuat: blushBaseQuat, rx: side * 0.49, ry: -0.01, rz: 0.995 });
  }

  const noseGeo = new THREE.SphereGeometry(0.044, 14, 12);
  noseGeo.scale(1.25, 0.86, 0.72);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  const noseBaseQuat = new THREE.Quaternion();
  scaleGroup.add(nose);
  faceNodes.push({ obj: nose, baseQuat: noseBaseQuat, rx: 0, ry: 0.07, rz: 1.064 });

  for (const side of [-1, 1]) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 10, 18, Math.PI * 0.92), mouthMat);
    const mouthBaseQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI + 0.15, side * 0.14, 0));
    arc.quaternion.copy(mouthBaseQuat);
    scaleGroup.add(arc);
    faceNodes.push({ obj: arc, baseQuat: mouthBaseQuat, rx: side * 0.041, ry: 0.03, rz: 1.058 });
  }

  // Zero-GC interaction & blink state
  const grabPlane = new THREE.Plane();
  const grabHitWorld = new THREE.Vector3();
  const grabLocalTmp = new THREE.Vector3();
  const camDirTmp = new THREE.Vector3();
  const comTmp = new THREE.Vector3();
  const cageQuatTmp = new THREE.Quaternion();
  let currentEnvId = 'studio';
  const shadowProxy = {
    x: 0,
    y: 0,
    z: 0,
    scaleX: 0.25,
    scaleY: 0.25,
    rotY: 0,
    rotZ: 0,
    shadowStrength: 0.85,
    showStudioShadow: true
  };

  let isHoveringJelly = false;
  let isGrabbingJelly = false;
  let blinkTimer = 0.0;
  let nextBlink = 2.6;
  let happySquint = 0.0;

  const uiSchema = [
    {
      title: 'Pudding & Jelly Presets',
      items: [{ type: 'presets', presets: JELLY_PRESETS }]
    },
    {
      title: 'Playful Actions',
      items: [
        {
          type: 'actions',
          actions: [
            { action: 'dropJelly', label: 'Drop & Bounce' },
            { action: 'jiggleJelly', label: 'Wobble Slap' }
          ]
        },
        {
          type: 'toggles',
          toggles: [{ key: 'showPlate', label: 'Dessert Plate' }]
        }
      ]
    },
    {
      title: 'Gelatin & Caramel Optics',
      items: [
        {
          type: 'colorPair',
          colors: [
            { key: 'bodyColor', label: 'Gelatin Rim', fallback: '#fef08a' },
            { key: 'coreColor', label: 'Deep Core', fallback: '#f59e0b' }
          ]
        },
        {
          type: 'slider',
          key: 'caramelAmount',
          label: 'Caramel Crown Glaze',
          min: 0.0,
          max: 1.0,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'translucency',
          label: 'Subsurface Glow',
          min: 0.1,
          max: 1.0,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'bubbles',
          label: 'Suspended Bubbles',
          min: 0.0,
          max: 1.0,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'glossiness',
          label: 'Wet Clearcoat',
          min: 0.2,
          max: 1.0,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        }
      ]
    },
    {
      title: 'Softbody PBD Elasticity',
      items: [
        {
          type: 'slider',
          key: 'stiffness',
          label: 'Jelly Firmness',
          min: 0.14,
          max: 0.85,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'damping',
          label: 'Jiggle Persistence',
          min: 0.92,
          max: 0.988,
          step: 0.002,
          format: (v) => Number(v).toFixed(3)
        },
        {
          type: 'slider',
          key: 'bounciness',
          label: 'Floor Bounce',
          min: 0.1,
          max: 0.9,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        }
      ]
    }
  ];

  function syncScaleGroupTransform() {
    const isDesk = currentEnvId === 'highrise';
    const isAR = currentEnvId === 'ar';
    const s = isDesk || isAR ? 0.25 : 1.0;
    const ox = isDesk ? -0.14 : 0.0;
    const oz = isDesk ? 0.42 : 0.0;
    // In Cozy Desk / AR, rest the ceramic plate's foot (local y = -1.045) cleanly ON TOP of y = -0.94
    const baseY = state.showPlate && (isDesk || isAR) ? -0.94 + 1.045 * s : -0.94 * (1.0 - s);
    scaleGroup.scale.setScalar(s);
    scaleGroup.position.set(ox, baseY, oz);
  }

  function applyEnvironment(envId) {
    currentEnvId = envId;
    syncScaleGroupTransform();
  }

  function getCameraFraming(envId, isMobile, aspect) {
    const isDesk = envId === 'highrise';
    const isAR = envId === 'ar';
    const s = isDesk || isAR ? 0.25 : 1.0;
    const ox = isDesk ? -0.14 : 0.0;
    const oz = isDesk ? 0.42 : 0.0;
    const mobileZoomOut = isMobile ? Math.max(1.4, Math.min(1.9, 0.82 / Math.max(0.42, aspect))) : 1.0;
    const targetY = -0.94 * (1.0 - s) + 0.05 * s;

    if (isAR) {
      return {
        target: [0.0, targetY, 0.0],
        position: [0.0, 0.35, 6.0 * mobileZoomOut],
        minDistance: 1.4,
        maxDistance: 14.0 * mobileZoomOut
      };
    }
    return {
      target: [ox, targetY, oz],
      position: [ox, targetY + 0.65 * s, oz + 5.8 * s * mobileZoomOut],
      minDistance: 2.3 * s,
      maxDistance: 14.0 * s * mobileZoomOut
    };
  }

  function onParamChange(key, value) {
    switch (key) {
      case 'bodyColor':
        jellyUniforms.uBodyColor.value.set(value);
        break;
      case 'coreColor':
        jellyUniforms.uCoreColor.value.set(value);
        break;
      case 'caramelColor':
        jellyUniforms.uCaramelColor.value.set(value);
        break;
      case 'caramelAmount':
        jellyUniforms.uCaramelAmount.value = value;
        break;
      case 'translucency':
        jellyUniforms.uTranslucency.value = value;
        break;
      case 'bubbles':
        jellyUniforms.uBubbles.value = value;
        break;
      case 'glossiness':
        jellyUniforms.uGlossiness.value = value;
        break;
      case 'showPlate':
        plateGroup.visible = Boolean(value);
        syncScaleGroupTransform();
        break;
      case 'dropJelly':
        solver.triggerDrop(1.65);
        happySquint = 1.0;
        break;
      case 'jiggleJelly':
        solver.triggerSlap(0.5, 0.35, 0.6);
        happySquint = 1.0;
        break;
      default:
        break;
    }
  }

  function onPointerMove({ raycaster, container }) {
    if (isGrabbingJelly) {
      if (raycaster.ray.intersectPlane(grabPlane, grabHitWorld)) {
        grabLocalTmp.copy(grabHitWorld);
        scaleGroup.worldToLocal(grabLocalTmp);
        solver.moveGrab(
          THREE.MathUtils.clamp(grabLocalTmp.x, -2.2, 2.2),
          THREE.MathUtils.clamp(grabLocalTmp.y, -0.85, 2.4),
          THREE.MathUtils.clamp(grabLocalTmp.z, -2.0, 2.0)
        );
        container.style.cursor = 'grabbing';
        return true;
      }
    }

    const hits = raycaster.intersectObject(jellyMesh, false);
    if (hits.length > 0) {
      isHoveringJelly = true;
      container.style.cursor = 'pointer';
      return true;
    }
    isHoveringJelly = false;
    container.style.cursor = 'grab';
    return false;
  }

  function onPointerDown({ raycaster, camera }) {
    const hits = raycaster.intersectObject(jellyMesh, false);
    if (hits.length > 0) {
      isGrabbingJelly = true;
      grabLocalTmp.copy(hits[0].point);
      scaleGroup.worldToLocal(grabLocalTmp);
      solver.startGrab(grabLocalTmp.x, grabLocalTmp.y, grabLocalTmp.z);
      camera.getWorldDirection(camDirTmp);
      grabPlane.setFromNormalAndCoplanarPoint(camDirTmp.negate(), hits[0].point);
      return true;
    }
    return false;
  }

  function onPointerUp({ movedDist }) {
    if (isGrabbingJelly) {
      solver.endGrab();
      isGrabbingJelly = false;
      if (movedDist < 7) {
        solver.triggerSlap(grabLocalTmp.x, grabLocalTmp.y, grabLocalTmp.z);
        happySquint = 1.0;
      }
    }
  }

  function update(dt) {
    const g = bus.uGravityDir.value;
    solver.step({
      dt,
      gravityX: g.x,
      gravityY: g.y,
      gravityZ: g.z,
      stiffness: state.stiffness,
      damping: state.damping,
      bounciness: state.bounciness,
      substeps: state.gpuHigh ? 4 : 2
    });

    // Deform high-res Mochi geometry via fast trilinear cage skinning
    solver.skinVertices(cageBinding, posAttr.array);
    posAttr.needsUpdate = true;
    jellyGeo.computeVertexNormals();

    // Blink & happy squint animation
    blinkTimer += dt;
    let blinkScaleY = 1.0;
    if (blinkTimer > nextBlink) {
      const p = (blinkTimer - nextBlink) / 0.16;
      if (p < 1.0) blinkScaleY = Math.max(0.08, Math.abs(Math.cos(p * Math.PI)));
      else {
        blinkTimer = 0;
        nextBlink = 2.4 + Math.random() * 2.5;
      }
    }
    if (happySquint > 0.01) {
      happySquint *= Math.exp(-dt * 4.0);
      if (happySquint > 0.25) blinkScaleY = Math.min(blinkScaleY, 0.18);
    }

    // Ride facial features on the exact live deformed jelly surface + rotate with cage orientation
    solver.getRotationQuaternion(cageQuatTmp);
    for (let i = 0; i < faceNodes.length; i++) {
      const f = faceNodes[i];
      solver.samplePoint(f.rx, f.ry, f.rz, f.obj.position);
      f.obj.quaternion.copy(cageQuatTmp).multiply(f.baseQuat);
      if (f.isEye) {
        f.obj.scale.y = blinkScaleY;
      }
    }

    // Track soft contact shadow cleanly on the porcelain plate well
    if (plateGroup.visible) {
      solver.getCenterOfMass(comTmp);
      const lift = Math.max(0.0, comTmp.y - 0.16);
      const shScale = THREE.MathUtils.clamp(1.0 - lift * 0.28, 0.45, 1.05);
      plateShadowMesh.position.x = THREE.MathUtils.clamp(comTmp.x * 0.55, -0.42, 0.42);
      plateShadowMesh.position.z = THREE.MathUtils.clamp(comTmp.z * 0.55, -0.42, 0.42);
      plateShadowMesh.scale.setScalar(shScale);
      plateShadowMat.opacity = THREE.MathUtils.clamp(1.0 - lift * 0.35, 0.28, 1.0);
    }
  }

  function getShadowProxy() {
    solver.getCenterOfMass(comTmp);
    const s = scaleGroup.scale.x;
    shadowProxy.x = scaleGroup.position.x + comTmp.x * s;
    shadowProxy.y = scaleGroup.position.y + comTmp.y * s;
    shadowProxy.z = scaleGroup.position.z + comTmp.z * s;
    shadowProxy.scaleX = s;
    shadowProxy.scaleY = s;
    shadowProxy.rotY = 0;
    shadowProxy.rotZ = 0;
    shadowProxy.shadowStrength = 0.85;
    // Hide the global Studio floor shadow plane when the porcelain plate is active (plate renders its own shadow)
    shadowProxy.showStudioShadow = !state.showPlate;
    return shadowProxy;
  }

  return {
    id: 'jelly',
    label: 'Jelly',
    panelTitle: 'Jelly Mochi & Purin',
    accentColor: '#fbbf24',
    root,
    state,
    uiSchema,
    mount() {
      root.visible = true;
      solver.triggerSlap(0.45, 0.35, 0.5);
    },
    unmount() {
      root.visible = false;
      isHoveringJelly = false;
      isGrabbingJelly = false;
      solver.endGrab();
    },
    applyEnvironment,
    getCameraFraming,
    getHintText: () =>
      'Drag ears or cheeks to stretch Q-bounce Jelly Mochi · Click to slap & wobble · Try Drop & Tilt Gravity',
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
      jellyGeo.dispose();
      jellyMat.dispose();
      plateGeo.dispose();
      plateMat.dispose();
      plateShadowGeo.dispose();
      plateShadowMat.dispose();
      plateShadowTex.dispose();
    }
  };
}
