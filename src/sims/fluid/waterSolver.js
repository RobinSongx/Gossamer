import * as THREE from 'three';
import {
  createPingPongTarget,
  createFullscreenPass,
  probeFloatRTTSupport,
  createSolverDescriptor
} from '../../core/gpgpuSolver.js';

const WATER_STEP_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uHeightTex;
  uniform vec2 uTexelSize;
  uniform float uDamping;
  uniform float uReflectingWalls;
  uniform float uPointerActive;
  uniform vec2 uPointerUV;
  uniform float uPointerStrength;
  uniform float uDropActive;
  uniform vec2 uDropUV;
  uniform float uDropStrength;
  uniform float uMochiActive;
  uniform vec2 uMochiUV;
  uniform float uMochiImpulse;

  varying vec2 vUv;

  void main() {
    vec4 self = texture2D(uHeightTex, vUv);
    float h = self.r;
    float v = self.g;
    float foam = self.b;

    float hL = texture2D(uHeightTex, vec2(max(0.0, vUv.x - uTexelSize.x), vUv.y)).r;
    float hR = texture2D(uHeightTex, vec2(min(1.0, vUv.x + uTexelSize.x), vUv.y)).r;
    float hB = texture2D(uHeightTex, vec2(vUv.x, max(0.0, vUv.y - uTexelSize.y))).r;
    float hT = texture2D(uHeightTex, vec2(vUv.x, min(1.0, vUv.y + uTexelSize.y))).r;

    float avg = (hL + hR + hB + hT) * 0.25;
    // CFL-stable damped 2D wave PDE
    v += (avg - h) * 1.48;
    v *= uDamping;
    h += v;

    // Optional absorbing sponge border when reflecting walls are off
    if (uReflectingWalls < 0.5) {
      float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
      float sponge = smoothstep(0.0, 0.065, edge);
      h *= mix(0.84, 1.0, sponge);
      v *= mix(0.84, 1.0, sponge);
    }

    // Pointer ripple / wake injection
    if (uPointerActive > 0.5) {
      float d = distance(vUv, uPointerUV);
      if (d < 0.055) {
        float w = cos((d / 0.055) * 1.5707963);
        float imp = w * w * uPointerStrength;
        h -= imp;
        foam = min(1.0, foam + abs(imp) * 3.8);
      }
    }

    // Raindrop drip impulse
    if (uDropActive > 0.5) {
      float d = distance(vUv, uDropUV);
      if (d < 0.036) {
        float w = cos((d / 0.036) * 1.5707963);
        h -= w * w * uDropStrength;
        foam = min(1.0, foam + w * w * 0.45);
      }
    }

    // Floating Mochi buoyancy ring wake
    if (uMochiActive > 0.5 && abs(uMochiImpulse) > 0.0005) {
      float d = distance(vUv, uMochiUV);
      float ring = exp(-pow((d - 0.075) / 0.028, 2.0));
      h += ring * uMochiImpulse;
      foam = min(1.0, foam + ring * abs(uMochiImpulse) * 3.2);
    }

    float slope = abs(hR - hL) + abs(hT - hB);
    foam = clamp(foam * 0.965 + max(0.0, slope - 0.055) * 1.6, 0.0, 1.0);

    h = clamp(h, -0.58, 0.58);
    v = clamp(v, -0.95, 0.95);

    gl_FragColor = vec4(h, v, foam, 1.0);
  }
`;

export function createWaterHeightSolver(renderer) {
  const probe = probeFloatRTTSupport(renderer);
  const res = 256;

  const target = createPingPongTarget(res, res, {
    type: probe.type,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });

  const stepPass = createFullscreenPass(WATER_STEP_FRAGMENT_SHADER, {
    uHeightTex: { value: null },
    uTexelSize: { value: new THREE.Vector2(1.0 / res, 1.0 / res) },
    uDamping: { value: 0.986 },
    uReflectingWalls: { value: 1.0 },
    uPointerActive: { value: 0.0 },
    uPointerUV: { value: new THREE.Vector2(0.5, 0.5) },
    uPointerStrength: { value: 0.08 },
    uDropActive: { value: 0.0 },
    uDropUV: { value: new THREE.Vector2(0.5, 0.5) },
    uDropStrength: { value: 0.14 },
    uMochiActive: { value: 0.0 },
    uMochiUV: { value: new THREE.Vector2(0.5, 0.5) },
    uMochiImpulse: { value: 0.0 }
  });

  function reset() {
    target.clear(renderer, 0, 0, 0, 1);
  }

  function step({
    damping,
    reflectingWalls,
    pointerActive,
    pointerUV,
    pointerStrength,
    dropActive,
    dropUV,
    dropStrength,
    mochiActive,
    mochiUV,
    mochiImpulse,
    substeps = 2
  }) {
    const u = stepPass.uniforms;
    u.uDamping.value = damping;
    u.uReflectingWalls.value = reflectingWalls ? 1.0 : 0.0;
    u.uPointerUV.value.copy(pointerUV);
    u.uPointerStrength.value = pointerStrength;
    u.uDropUV.value.copy(dropUV);
    u.uDropStrength.value = dropStrength;
    u.uMochiActive.value = mochiActive ? 1.0 : 0.0;
    u.uMochiUV.value.copy(mochiUV);

    for (let s = 0; s < substeps; s++) {
      // Inject transient impulses only on first substep so double-step doesn't double-splash
      u.uPointerActive.value = s === 0 && pointerActive ? 1.0 : 0.0;
      u.uDropActive.value = s === 0 && dropActive ? 1.0 : 0.0;
      u.uMochiImpulse.value = s === 0 ? mochiImpulse : 0.0;
      u.uHeightTex.value = target.read.texture;
      stepPass.render(renderer, target.write);
      target.swap();
    }
  }

  reset();

  return {
    descriptor: createSolverDescriptor('webgl2-fbo', res),
    resolution: res,
    reset,
    step,
    getStateTextures() {
      return { height: target.read.texture };
    },
    dispose() {
      target.dispose();
      stepPass.dispose();
    }
  };
}
