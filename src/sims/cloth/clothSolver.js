import * as THREE from 'three';
import {
  createPingPongTarget,
  createFullscreenPass,
  probeFloatRTTSupport,
  createSolverDescriptor
} from '../../core/gpgpuSolver.js';
import { MOCHI_SDF_GLSL } from '../../core/mathUtils.js';

const WETNESS_STEP_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uWetnessTex;
  uniform sampler2D uTearMaskTex;
  uniform float uTexel;
  uniform float uDelta;
  uniform float uSprayActive;
  uniform vec2 uSprayUV;
  uniform float uSprayRadius;

  varying vec2 vUv;

  void main() {
    float w = texture2D(uWetnessTex, vUv).r;
    vec4 mSelf = texture2D(uTearMaskTex, vUv);
    vec4 mL = texture2D(uTearMaskTex, vec2(max(0.0, vUv.x - uTexel), vUv.y));
    vec4 mU = texture2D(uTearMaskTex, vec2(vUv.x, max(0.0, vUv.y - uTexel)));

    // Capillary diffusion across intact weave threads (blocked across torn seams)
    float wR = mSelf.r > 0.5 ? texture2D(uWetnessTex, vec2(min(1.0, vUv.x + uTexel), vUv.y)).r : w;
    float wL = mL.r > 0.5 ? texture2D(uWetnessTex, vec2(max(0.0, vUv.x - uTexel), vUv.y)).r : w;
    float wD = mSelf.g > 0.5 ? texture2D(uWetnessTex, vec2(vUv.x, min(1.0, vUv.y + uTexel))).r : w;
    float wU = mU.g > 0.5 ? texture2D(uWetnessTex, vec2(vUv.x, max(0.0, vUv.y - uTexel))).r : w;

    // Slight gravity-biased downward wicking along vertical warp threads
    float neighborAvg = (wL + wR + wD * 0.85 + wU * 1.18) / 4.03;
    float dt = clamp(uDelta, 0.002, 0.033);
    w += (neighborAvg - w) * min(0.35, dt * 7.5);

    // Gentle evaporation so soaked spots slowly dry out over time
    w = max(0.0, w - dt * 0.006);

    if (uSprayActive > 0.5) {
      float d = distance(vUv, uSprayUV);
      if (d < uSprayRadius) {
        float brush = pow(1.0 - d / uSprayRadius, 1.45);
        w = min(1.0, w + brush * dt * 7.2);
      }
    }

    gl_FragColor = vec4(clamp(w, 0.0, 1.0), 0.0, 0.0, 1.0);
  }
`;

const INTEGRATE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uPosTex;
  uniform sampler2D uVelTex;
  uniform sampler2D uRestPosTex;
  uniform sampler2D uWetnessTex;
  uniform float uTexel;
  uniform float uDelta;
  uniform float uTime;
  uniform float uGravity;
  uniform vec3 uGravityDir;
  uniform float uWindStrength;
  uniform float uDamping;
  uniform float uPinsReleased;
  uniform float uFormMode; // 0 = veil, 1 = mochi cape
  uniform mat4 uAttachMatrix;

  uniform float uPointerActive;
  uniform float uPointerDown;
  uniform float uToolMode; // 0 = grab, 1 = wind, 2 = tear, 3 = wet
  uniform vec2 uGrabUV;
  uniform vec3 uGrabWorldPos;
  uniform vec3 uPointerPos;
  uniform vec3 uPointerVel;

  varying vec2 vUv;

  vec3 curlWind(vec3 p, float t) {
    float wx = sin(p.y * 2.1 + t * 2.2) * cos(p.z * 1.9 + t * 1.7) + 0.45 * sin(p.x * 4.1 - t * 3.1);
    float wy = 0.28 * cos(p.x * 2.6 + t * 1.9) * sin(p.z * 2.2 + t * 1.4);
    float wz = 1.15 + 0.75 * cos(p.x * 1.8 - t * 2.0) * sin(p.y * 2.3 + t * 1.8) + 0.4 * sin(p.y * 5.2 - t * 3.8);
    return vec3(wx, wy, wz);
  }

  void main() {
    vec4 posData = texture2D(uPosTex, vUv);
    vec4 velData = texture2D(uVelTex, vUv);
    vec4 restData = texture2D(uRestPosTex, vUv);

    vec3 pos = posData.xyz;
    float baseInvMass = restData.w;
    float invMass = (uFormMode < 0.5 && uPinsReleased > 0.5) ? 1.0 : baseInvMass;

    if (invMass < 0.5) {
      vec3 pinnedPos = uFormMode > 0.5
        ? (uAttachMatrix * vec4(restData.xyz, 1.0)).xyz
        : restData.xyz;
      gl_FragColor = vec4(pinnedPos, 0.0);
      return;
    }

    vec3 vel = velData.xyz;
    float wetness = texture2D(uWetnessTex, vUv).r;
    float dt = clamp(uDelta, 0.002, 0.022);

    vec3 pL = texture2D(uPosTex, vec2(max(uTexel * 0.5, vUv.x - uTexel), vUv.y)).xyz;
    vec3 pR = texture2D(uPosTex, vec2(min(1.0 - uTexel * 0.5, vUv.x + uTexel), vUv.y)).xyz;
    vec3 pU = texture2D(uPosTex, vec2(vUv.x, max(uTexel * 0.5, vUv.y - uTexel))).xyz;
    vec3 pD = texture2D(uPosTex, vec2(vUv.x, min(1.0 - uTexel * 0.5, vUv.y + uTexel))).xyz;
    vec3 surfN = normalize(cross(pR - pL, pD - pU) + vec3(0.0, 0.0, 1e-5));

    // Wet fabric becomes up to 2.35x heavier and responds to live 3D Tilt Gravity
    vec3 gDir = normalize(uGravityDir + vec3(0.0, -1e-5, 0.0));
    vec3 force = gDir * (uGravity * (1.0 + 1.35 * wetness));

    // Aerodynamic wind lift (heavier soaked cloth flutters less aggressively)
    float windWeight = mix(1.0, 0.42, wetness);
    vec3 windVec = curlWind(pos * 0.9, uTime) * (uWindStrength * 2.35 * windWeight);
    vec3 relWind = windVec - vel * (0.35 + 0.35 * wetness);
    float aeroDot = dot(relWind, surfN);
    force += surfN * (aeroDot * 1.45) + relWind * 0.42;

    // Interactive tools: Grab (0), Wind Gust (1), Tear Parting (2), Wet Spray (3)
    if (uPointerActive > 0.5) {
      if (uToolMode < 0.5 && uPointerDown > 0.5) {
        float dUV = distance(vUv, uGrabUV);
        if (dUV < 0.16) {
          float w = pow(1.0 - dUV / 0.16, 1.7);
          vec3 pull = (uGrabWorldPos - pos) * 85.0;
          force += pull * w;
          vel *= mix(1.0, 0.72, w);
        }
      } else if (uToolMode >= 0.5 && uToolMode < 1.5) {
        float dW = distance(pos, uPointerPos);
        if (dW < 0.85) {
          float w = pow(1.0 - dW / 0.85, 1.8);
          force += (uPointerVel * 9.5 + surfN * 2.2) * w;
        }
      } else if (uToolMode >= 1.5 && uToolMode < 2.5 && uPointerDown > 0.5) {
        float dW = distance(pos, uPointerPos);
        if (dW < 0.36) {
          float w = pow(1.0 - dW / 0.36, 1.6);
          vec3 away = normalize(pos - uPointerPos + vec3(1e-4, 0.0, 0.0));
          force += away * (w * 14.0);
        }
      } else if (uToolMode >= 2.5 && uPointerDown > 0.5) {
        // Gentle mist impulse while spraying water
        float dW = distance(pos, uPointerPos);
        if (dW < 0.48) {
          float w = pow(1.0 - dW / 0.48, 1.6);
          force += vec3(0.0, -0.6, -2.8) * w;
        }
      }
    }

    float damp = uDamping + wetness * 0.85;
    vel = (vel + force * dt) * exp(-damp * dt);
    float spd = length(vel);
    if (spd > 9.5) vel = (vel / spd) * 9.5;

    vec3 predPos = pos + vel * dt;
    gl_FragColor = vec4(predPos, invMass);
  }
`;

const CONSTRAINT_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uPosTex;
  uniform sampler2D uTearMaskTex;
  uniform float uTexel;
  uniform float uRestStepX;
  uniform float uRestStepY;
  uniform float uStiffness;
  uniform float uBendStiffness;

  varying vec2 vUv;

  vec3 solveEdge(vec3 p, float wi, vec2 nUv, float restLen, float alive, float stiff, inout float weightSum) {
    if (alive < 0.5) return vec3(0.0);
    if (nUv.x < 0.0 || nUv.x > 1.0 || nUv.y < 0.0 || nUv.y > 1.0) return vec3(0.0);
    vec4 nb = texture2D(uPosTex, nUv);
    float wj = nb.w;
    float wDenom = wi + wj;
    if (wDenom < 1e-5) return vec3(0.0);
    vec3 delta = nb.xyz - p;
    float dist = length(delta);
    if (dist < 1e-6) return vec3(0.0);
    float diff = (dist - restLen) / dist;
    float share = (wi / wDenom) * stiff;
    weightSum += 1.0;
    return delta * (diff * share);
  }

  void main() {
    vec4 self = texture2D(uPosTex, vUv);
    vec3 p = self.xyz;
    float wi = self.w;
    if (wi < 0.5) {
      gl_FragColor = self;
      return;
    }

    vec4 maskSelf = texture2D(uTearMaskTex, vUv);
    vec4 maskL = texture2D(uTearMaskTex, vec2(vUv.x - uTexel, vUv.y));
    vec4 maskU = texture2D(uTearMaskTex, vec2(vUv.x, vUv.y - uTexel));
    vec4 maskUL = texture2D(uTearMaskTex, vec2(vUv.x - uTexel, vUv.y - uTexel));
    vec4 maskUR = texture2D(uTearMaskTex, vec2(vUv.x + uTexel, vUv.y - uTexel));

    float restDiag = length(vec2(uRestStepX, uRestStepY));
    vec3 corr = vec3(0.0);
    float wSum = 0.0;

    corr += solveEdge(p, wi, vec2(vUv.x + uTexel, vUv.y), uRestStepX, maskSelf.r, uStiffness, wSum);
    corr += solveEdge(p, wi, vec2(vUv.x - uTexel, vUv.y), uRestStepX, maskL.r, uStiffness, wSum);
    corr += solveEdge(p, wi, vec2(vUv.x, vUv.y + uTexel), uRestStepY, maskSelf.g, uStiffness, wSum);
    corr += solveEdge(p, wi, vec2(vUv.x, vUv.y - uTexel), uRestStepY, maskU.g, uStiffness, wSum);

    float shearStiff = uStiffness * 0.82;
    corr += solveEdge(p, wi, vec2(vUv.x + uTexel, vUv.y + uTexel), restDiag, maskSelf.b, shearStiff, wSum);
    corr += solveEdge(p, wi, vec2(vUv.x - uTexel, vUv.y - uTexel), restDiag, maskUL.b, shearStiff, wSum);
    corr += solveEdge(p, wi, vec2(vUv.x - uTexel, vUv.y + uTexel), restDiag, maskSelf.a, shearStiff, wSum);
    corr += solveEdge(p, wi, vec2(vUv.x + uTexel, vUv.y - uTexel), restDiag, maskUR.a, shearStiff, wSum);

    float bendStiff = uBendStiffness * 0.65;
    if (bendStiff > 0.01) {
      float aliveR2 = maskSelf.r * texture2D(uTearMaskTex, vec2(vUv.x + uTexel, vUv.y)).r;
      float aliveL2 = maskL.r * texture2D(uTearMaskTex, vec2(vUv.x - 2.0 * uTexel, vUv.y)).r;
      float aliveD2 = maskSelf.g * texture2D(uTearMaskTex, vec2(vUv.x, vUv.y + uTexel)).g;
      float aliveU2 = maskU.g * texture2D(uTearMaskTex, vec2(vUv.x, vUv.y - 2.0 * uTexel)).g;

      corr += solveEdge(p, wi, vec2(vUv.x + 2.0 * uTexel, vUv.y), uRestStepX * 2.0, aliveR2, bendStiff, wSum);
      corr += solveEdge(p, wi, vec2(vUv.x - 2.0 * uTexel, vUv.y), uRestStepX * 2.0, aliveL2, bendStiff, wSum);
      corr += solveEdge(p, wi, vec2(vUv.x, vUv.y + 2.0 * uTexel), uRestStepY * 2.0, aliveD2, bendStiff, wSum);
      corr += solveEdge(p, wi, vec2(vUv.x, vUv.y - 2.0 * uTexel), uRestStepY * 2.0, aliveU2, bendStiff, wSum);
    }

    if (wSum > 0.5) {
      p += corr * (1.32 / max(2.2, wSum * 0.52));
    }

    gl_FragColor = vec4(p, wi);
  }
`;

const COLLIDE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uPosTex;
  uniform sampler2D uWetnessTex;
  uniform float uFloorY;
  uniform float uFormMode;
  uniform mat4 uInvAttachMatrix;
  uniform mat4 uAttachMatrix;
  uniform float uOrbActive;
  uniform vec3 uOrbPos;
  uniform float uOrbRadius;

  varying vec2 vUv;

  ${MOCHI_SDF_GLSL}

  void main() {
    vec4 self = texture2D(uPosTex, vUv);
    vec3 p = self.xyz;
    float wi = self.w;
    float wetness = texture2D(uWetnessTex, vUv).r;

    if (wi > 0.5) {
      // Mochi-Puff analytical ellipsoid SDF collider + wet surface-tension cling
      if (uFormMode > 0.5) {
        vec3 localP = (uInvAttachMatrix * vec4(p, 1.0)).xyz;
        float pad = 0.14;
        float sdf = evaluateMochiLocalSDF(localP, pad);
        if (sdf < 0.0) {
          vec3 nLocal = evaluateMochiLocalNormal(localP, pad);
          localP -= nLocal * (sdf - 0.004);
          p = (uAttachMatrix * vec4(localP, 1.0)).xyz;
        } else if (sdf < 0.055 && wetness > 0.12) {
          vec3 nLocal = evaluateMochiLocalNormal(localP, pad);
          localP -= nLocal * (sdf * wetness * 0.30);
          p = (uAttachMatrix * vec4(localP, 1.0)).xyz;
        }
      }

      // Interactive 3D Push Orb glass sphere collider + wet cling
      if (uOrbActive > 0.5) {
        vec3 dOrb = p - uOrbPos;
        float distOrb = length(dOrb);
        float minDist = uOrbRadius + 0.025;
        if (distOrb < minDist) {
          vec3 nOrb = distOrb > 1e-5 ? dOrb / distOrb : vec3(0.0, 0.0, 1.0);
          p = uOrbPos + nOrb * minDist;
        } else if (distOrb < minDist + 0.055 && wetness > 0.15) {
          vec3 nOrb = dOrb / distOrb;
          p -= nOrb * ((distOrb - minDist) * wetness * 0.28);
        }
      }

      if (p.y < uFloorY) {
        p.y = uFloorY;
      }
    }

    gl_FragColor = vec4(p, wi);
  }
`;

const VELOCITY_UPDATE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uPosNewTex;
  uniform sampler2D uPosOldTex;
  uniform float uDelta;
  uniform float uVelDamp;

  varying vec2 vUv;

  void main() {
    vec4 pNew = texture2D(uPosNewTex, vUv);
    vec4 pOld = texture2D(uPosOldTex, vUv);
    float dt = clamp(uDelta, 0.002, 0.022);

    vec3 vel = (pNew.xyz - pOld.xyz) / dt;
    vel *= exp(-uVelDamp * dt);
    float spd = length(vel);
    if (spd > 9.5) vel = (vel / spd) * 9.5;

    if (pNew.w < 0.5) {
      vel = vec3(0.0);
    }

    float stretch = clamp(spd * 0.12, 0.0, 1.0);
    gl_FragColor = vec4(vel, stretch);
  }
`;

const COPY_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uSrcTex;
  varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(uSrcTex, vUv);
  }
`;

export function createClothSolver(renderer, gridSize = 96) {
  const probe = probeFloatRTTSupport(renderer);
  const gl = renderer.getContext();
  const hasFullFloat = Boolean(
    renderer.capabilities.isWebGL2 && gl.getExtension('EXT_color_buffer_float')
  );
  const texType = hasFullFloat ? THREE.FloatType : probe.type;

  const rtOpts = {
    type: texType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  };

  const posTarget = createPingPongTarget(gridSize, gridSize, rtOpts);
  const posStartTarget = new THREE.WebGLRenderTarget(gridSize, gridSize, {
    ...rtOpts,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false
  });
  const velTarget = createPingPongTarget(gridSize, gridSize, rtOpts);
  const wetnessTarget = createPingPongTarget(gridSize, gridSize, {
    type: probe.type,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });

  const restData = new Float32Array(gridSize * gridSize * 4);
  const restTex = new THREE.DataTexture(restData, gridSize, gridSize, THREE.RGBAFormat, THREE.FloatType);
  restTex.minFilter = THREE.NearestFilter;
  restTex.magFilter = THREE.NearestFilter;
  restTex.wrapS = THREE.ClampToEdgeWrapping;
  restTex.wrapT = THREE.ClampToEdgeWrapping;

  const tearData = new Uint8Array(gridSize * gridSize * 4);
  const tearMaskTex = new THREE.DataTexture(tearData, gridSize, gridSize, THREE.RGBAFormat, THREE.UnsignedByteType);
  tearMaskTex.minFilter = THREE.NearestFilter;
  tearMaskTex.magFilter = THREE.NearestFilter;
  tearMaskTex.wrapS = THREE.ClampToEdgeWrapping;
  tearMaskTex.wrapT = THREE.ClampToEdgeWrapping;

  let currentFormMode = 'veil';
  let restStepX = 2.65 / (gridSize - 1);
  let restStepY = 2.1 / (gridSize - 1);

  const copyPass = createFullscreenPass(COPY_FRAGMENT_SHADER, {
    uSrcTex: { value: restTex }
  });

  const wetnessPass = createFullscreenPass(WETNESS_STEP_FRAGMENT_SHADER, {
    uWetnessTex: { value: null },
    uTearMaskTex: { value: tearMaskTex },
    uTexel: { value: 1.0 / gridSize },
    uDelta: { value: 0.016 },
    uSprayActive: { value: 0.0 },
    uSprayUV: { value: new THREE.Vector2(0.5, 0.5) },
    uSprayRadius: { value: 0.14 }
  });

  const integratePass = createFullscreenPass(INTEGRATE_FRAGMENT_SHADER, {
    uPosTex: { value: null },
    uVelTex: { value: null },
    uRestPosTex: { value: restTex },
    uWetnessTex: { value: null },
    uTexel: { value: 1.0 / gridSize },
    uDelta: { value: 0.016 },
    uTime: { value: 0.0 },
    uGravity: { value: 2.4 },
    uGravityDir: { value: new THREE.Vector3(0, -1, 0) },
    uWindStrength: { value: 0.9 },
    uDamping: { value: 1.45 },
    uPinsReleased: { value: 0.0 },
    uFormMode: { value: 0.0 },
    uAttachMatrix: { value: new THREE.Matrix4() },
    uPointerActive: { value: 0.0 },
    uPointerDown: { value: 0.0 },
    uToolMode: { value: 0.0 },
    uGrabUV: { value: new THREE.Vector2(0.5, 0.5) },
    uGrabWorldPos: { value: new THREE.Vector3() },
    uPointerPos: { value: new THREE.Vector3() },
    uPointerVel: { value: new THREE.Vector3() }
  });

  const constraintPass = createFullscreenPass(CONSTRAINT_FRAGMENT_SHADER, {
    uPosTex: { value: null },
    uTearMaskTex: { value: tearMaskTex },
    uTexel: { value: 1.0 / gridSize },
    uRestStepX: { value: restStepX },
    uRestStepY: { value: restStepY },
    uStiffness: { value: 0.9 },
    uBendStiffness: { value: 0.25 }
  });

  const collidePass = createFullscreenPass(COLLIDE_FRAGMENT_SHADER, {
    uPosTex: { value: null },
    uWetnessTex: { value: null },
    uFloorY: { value: -0.92 },
    uFormMode: { value: 0.0 },
    uAttachMatrix: { value: new THREE.Matrix4() },
    uInvAttachMatrix: { value: new THREE.Matrix4() },
    uOrbActive: { value: 0.0 },
    uOrbPos: { value: new THREE.Vector3(0, 0.05, -0.35) },
    uOrbRadius: { value: 0.52 }
  });

  const velUpdatePass = createFullscreenPass(VELOCITY_UPDATE_FRAGMENT_SHADER, {
    uPosNewTex: { value: null },
    uPosOldTex: { value: null },
    uDelta: { value: 0.016 },
    uVelDamp: { value: 0.85 }
  });

  function resetTearMask() {
    for (let j = 0; j < gridSize; j++) {
      for (let i = 0; i < gridSize; i++) {
        const idx = (j * gridSize + i) * 4;
        tearData[idx] = i < gridSize - 1 ? 255 : 0;
        tearData[idx + 1] = j < gridSize - 1 ? 255 : 0;
        tearData[idx + 2] = i < gridSize - 1 && j < gridSize - 1 ? 255 : 0;
        tearData[idx + 3] = i > 0 && j < gridSize - 1 ? 255 : 0;
      }
    }
    tearMaskTex.needsUpdate = true;
  }

  function setWetnessAll(level) {
    const v = Math.max(0.0, Math.min(1.0, level));
    wetnessTarget.clear(renderer, v, 0, 0, 1);
  }

  function resetCloth(formMode = currentFormMode, attachMatrix = null, clearWet = true) {
    currentFormMode = formMode;
    resetTearMask();
    if (clearWet) {
      setWetnessAll(0.0);
    }

    const width = formMode === 'cape' ? 2.15 : 2.65;
    const height = formMode === 'cape' ? 1.95 : 2.10;
    restStepX = width / (gridSize - 1);
    restStepY = height / (gridSize - 1);
    constraintPass.uniforms.uRestStepX.value = restStepX;
    constraintPass.uniforms.uRestStepY.value = restStepY;

    const tmpVec = new THREE.Vector3();
    for (let j = 0; j < gridSize; j++) {
      const v = j / (gridSize - 1);
      for (let i = 0; i < gridSize; i++) {
        const u = i / (gridSize - 1);
        const idx = (j * gridSize + i) * 4;

        let x, y, z, invMass = 1.0;
        if (formMode === 'cape') {
          const collarAngle = (u - 0.5) * Math.PI * 1.12;
          const radius = 0.88 + v * 0.42;
          x = Math.sin(collarAngle) * radius * (0.9 + 0.35 * v);
          y = 0.56 - v * height * 0.82;
          z = -Math.cos(collarAngle) * (0.68 + v * 0.65) - 0.16;
          if (j === 0 && u >= 0.12 && u <= 0.88) {
            invMass = 0.0;
          }
        } else {
          x = (u - 0.5) * width;
          y = 1.20 - v * height;
          z = Math.sin(u * Math.PI * 3.0) * 0.06;
          if (j === 0) {
            const ringSpacing = (gridSize - 1) / 4;
            const nearestRing = Math.round(i / ringSpacing) * ringSpacing;
            if (Math.abs(i - nearestRing) <= 1) {
              invMass = 0.0;
            }
          }
        }

        restData[idx] = x;
        restData[idx + 1] = y;
        restData[idx + 2] = z;
        restData[idx + 3] = invMass;
      }
    }
    restTex.needsUpdate = true;

    if (formMode === 'cape' && attachMatrix) {
      const initWorld = new Float32Array(gridSize * gridSize * 4);
      for (let k = 0; k < gridSize * gridSize; k++) {
        tmpVec.set(restData[k * 4], restData[k * 4 + 1], restData[k * 4 + 2]).applyMatrix4(attachMatrix);
        initWorld[k * 4] = tmpVec.x;
        initWorld[k * 4 + 1] = tmpVec.y;
        initWorld[k * 4 + 2] = tmpVec.z;
        initWorld[k * 4 + 3] = restData[k * 4 + 3];
      }
      const initTex = new THREE.DataTexture(initWorld, gridSize, gridSize, THREE.RGBAFormat, THREE.FloatType);
      initTex.minFilter = THREE.NearestFilter;
      initTex.magFilter = THREE.NearestFilter;
      initTex.needsUpdate = true;
      copyPass.uniforms.uSrcTex.value = initTex;
      copyPass.render(renderer, posTarget.read);
      copyPass.render(renderer, posTarget.write);
      copyPass.render(renderer, posStartTarget);
      initTex.dispose();
    } else {
      copyPass.uniforms.uSrcTex.value = restTex;
      copyPass.render(renderer, posTarget.read);
      copyPass.render(renderer, posTarget.write);
      copyPass.render(renderer, posStartTarget);
    }

    velTarget.clear(renderer, 0, 0, 0, 0);
  }

  function tearSegment(u0, v0, u1, v1, radiusCells = 1.6) {
    const x0 = u0 * (gridSize - 1);
    const y0 = v0 * (gridSize - 1);
    const x1 = u1 * (gridSize - 1);
    const y1 = v1 * (gridSize - 1);
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.6));
    let dirty = false;

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      const minI = Math.max(1, Math.floor(cx - radiusCells));
      const maxI = Math.min(gridSize - 2, Math.ceil(cx + radiusCells));
      const minJ = Math.max(1, Math.floor(cy - radiusCells));
      const maxJ = Math.min(gridSize - 2, Math.ceil(cy + radiusCells));

      for (let j = minJ; j <= maxJ; j++) {
        for (let i = minI; i <= maxI; i++) {
          if (Math.hypot(i - cx, j - cy) <= radiusCells) {
            const idx = (j * gridSize + i) * 4;
            if (tearData[idx] || tearData[idx + 1] || tearData[idx + 2] || tearData[idx + 3]) {
              tearData[idx] = 0;
              tearData[idx + 1] = 0;
              tearData[idx + 2] = 0;
              tearData[idx + 3] = 0;
              dirty = true;
            }
          }
        }
      }
    }
    if (dirty) {
      tearMaskTex.needsUpdate = true;
    }
    return dirty;
  }

  const invAttachTmp = new THREE.Matrix4();

  function step({
    dt,
    time,
    gravity,
    gravityDir,
    windStrength,
    stiffness,
    bendStiffness,
    pinsReleased,
    formMode,
    attachMatrix,
    floorY,
    substeps,
    pointerActive,
    pointerDown,
    toolMode,
    grabUV,
    grabWorldPos,
    pointerPos,
    pointerVel,
    sprayUV,
    orbActive,
    orbPos,
    orbRadius
  }) {
    const safeDt = Math.min(Math.max(dt, 0.002), 0.022);
    const isCape = formMode === 'cape' ? 1.0 : 0.0;

    // 0. Step Wetness capillary diffusion & spray painting
    const wu = wetnessPass.uniforms;
    wu.uWetnessTex.value = wetnessTarget.read.texture;
    wu.uDelta.value = safeDt;
    wu.uSprayActive.value = pointerActive && pointerDown && toolMode >= 2.5 ? 1.0 : 0.0;
    if (sprayUV) wu.uSprayUV.value.copy(sprayUV);
    wetnessPass.render(renderer, wetnessTarget.write);
    wetnessTarget.swap();

    // Preserve x_n before constraint projection
    copyPass.uniforms.uSrcTex.value = posTarget.read.texture;
    copyPass.render(renderer, posStartTarget);

    // 1. External force & semi-implicit prediction pass
    const iu = integratePass.uniforms;
    iu.uPosTex.value = posTarget.read.texture;
    iu.uVelTex.value = velTarget.read.texture;
    iu.uWetnessTex.value = wetnessTarget.read.texture;
    iu.uDelta.value = safeDt;
    iu.uTime.value = time;
    iu.uGravity.value = gravity;
    if (gravityDir) iu.uGravityDir.value.copy(gravityDir);
    iu.uWindStrength.value = windStrength;
    iu.uPinsReleased.value = pinsReleased ? 1.0 : 0.0;
    iu.uFormMode.value = isCape;
    if (attachMatrix) iu.uAttachMatrix.value.copy(attachMatrix);
    iu.uPointerActive.value = pointerActive ? 1.0 : 0.0;
    iu.uPointerDown.value = pointerDown ? 1.0 : 0.0;
    iu.uToolMode.value = toolMode;
    if (grabUV) iu.uGrabUV.value.copy(grabUV);
    if (grabWorldPos) iu.uGrabWorldPos.value.copy(grabWorldPos);
    if (pointerPos) iu.uPointerPos.value.copy(pointerPos);
    if (pointerVel) iu.uPointerVel.value.copy(pointerVel);

    integratePass.render(renderer, posTarget.write);
    posTarget.swap();

    // 2. Multi-iteration XPBD structural + shear + bending projection
    const cu = constraintPass.uniforms;
    cu.uStiffness.value = stiffness;
    cu.uBendStiffness.value = bendStiffness;
    const iters = substeps || 8;
    for (let k = 0; k < iters; k++) {
      cu.uPosTex.value = posTarget.read.texture;
      constraintPass.render(renderer, posTarget.write);
      posTarget.swap();
    }

    // 3. Collision pass (Mochi SDF + Push Orb + floor plane + wet cling)
    const colU = collidePass.uniforms;
    colU.uPosTex.value = posTarget.read.texture;
    colU.uWetnessTex.value = wetnessTarget.read.texture;
    colU.uFloorY.value = floorY ?? -0.92;
    colU.uFormMode.value = isCape;
    if (attachMatrix) {
      colU.uAttachMatrix.value.copy(attachMatrix);
      invAttachTmp.copy(attachMatrix).invert();
      colU.uInvAttachMatrix.value.copy(invAttachTmp);
    }
    colU.uOrbActive.value = orbActive ? 1.0 : 0.0;
    if (orbPos) colU.uOrbPos.value.copy(orbPos);
    colU.uOrbRadius.value = orbRadius ?? 0.52;

    collidePass.render(renderer, posTarget.write);
    posTarget.swap();

    // 4. XPBD velocity update
    const vu = velUpdatePass.uniforms;
    vu.uPosNewTex.value = posTarget.read.texture;
    vu.uPosOldTex.value = posStartTarget.texture;
    vu.uDelta.value = safeDt;
    velUpdatePass.render(renderer, velTarget.write);
    velTarget.swap();
  }

  resetCloth('veil');

  return {
    descriptor: createSolverDescriptor('webgl2-fbo', gridSize),
    gridSize,
    resetCloth,
    setWetnessAll,
    tearSegment,
    step,
    getStateTextures() {
      return {
        position: posTarget.read.texture,
        velocity: velTarget.read.texture,
        tearMask: tearMaskTex,
        wetness: wetnessTarget.read.texture
      };
    },
    dispose() {
      posTarget.dispose();
      posStartTarget.dispose();
      velTarget.dispose();
      wetnessTarget.dispose();
      restTex.dispose();
      tearMaskTex.dispose();
      copyPass.dispose();
      wetnessPass.dispose();
      integratePass.dispose();
      constraintPass.dispose();
      collidePass.dispose();
      velUpdatePass.dispose();
    }
  };
}
