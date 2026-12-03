import * as THREE from 'three';
import {
  createPingPongTarget,
  createFullscreenPass,
  probeFloatRTTSupport,
  createSolverDescriptor
} from '../../core/gpgpuSolver.js';

const CURL_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uVelocityTex;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    float L = texture2D(uVelocityTex, vUv - vec2(uTexelSize.x, 0.0)).y;
    float R = texture2D(uVelocityTex, vUv + vec2(uTexelSize.x, 0.0)).y;
    float B = texture2D(uVelocityTex, vUv - vec2(0.0, uTexelSize.y)).x;
    float T = texture2D(uVelocityTex, vUv + vec2(0.0, uTexelSize.y)).x;
    float curl = 0.5 * ((R - L) - (T - B));
    gl_FragColor = vec4(curl, 0.0, 0.0, 1.0);
  }
`;

const VORTICITY_FORCE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uVelocityTex;
  uniform sampler2D uCurlTex;
  uniform vec2 uTexelSize;
  uniform float uDelta;
  uniform float uTime;
  uniform float uVorticity;
  uniform float uWindStrength;
  uniform float uPointerActive;
  uniform vec2 uPointerUV;
  uniform vec2 uPointerDelta;
  varying vec2 vUv;

  void main() {
    vec2 vel = texture2D(uVelocityTex, vUv).xy;

    float L = abs(texture2D(uCurlTex, vUv - vec2(uTexelSize.x, 0.0)).x);
    float R = abs(texture2D(uCurlTex, vUv + vec2(uTexelSize.x, 0.0)).x);
    float B = abs(texture2D(uCurlTex, vUv - vec2(0.0, uTexelSize.y)).x);
    float T = abs(texture2D(uCurlTex, vUv + vec2(0.0, uTexelSize.y)).x);
    float C = texture2D(uCurlTex, vUv).x;

    vec2 grad = vec2(R - L, T - B);
    grad /= (length(grad) + 1e-4);
    vec2 vortForce = vec2(grad.y, -grad.x) * C * uVorticity;

    // Organic buoyant swirl + wind shear on spherical film
    float lat = (vUv.y - 0.5) * 3.14159265;
    float lon = vUv.x * 6.2831853;
    vec2 ambientSwirl = vec2(
      sin(lat * 3.0 + uTime * 0.7) * 0.32 + cos(lon * 2.0 - uTime * 0.45) * 0.24,
      cos(lon * 3.0 + uTime * 0.6) * 0.28 + sin(lat * 4.0 + uTime * 0.5) * 0.16
    ) * (0.45 + 0.65 * uWindStrength);

    vel += (vortForce + ambientSwirl) * uDelta;

    // Interactive pointer vortex splat (handles horizontal longitude wrap)
    if (uPointerActive > 0.5) {
      vec2 d = vUv - uPointerUV;
      d.x -= floor(d.x + 0.5);
      float dist2 = dot(d, d);
      float splat = exp(-dist2 / 0.0045);
      vel += uPointerDelta * (splat * 28.0);
    }

    // Smooth pole damping to eliminate equirectangular pole singularities
    float poleMask = smoothstep(0.0, 0.07, vUv.y) * smoothstep(1.0, 0.93, vUv.y);
    vel *= poleMask;

    float spd = length(vel);
    if (spd > 4.5) vel = (vel / spd) * 4.5;

    gl_FragColor = vec4(vel, 0.0, 1.0);
  }
`;

const DIVERGENCE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uVelocityTex;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    float L = texture2D(uVelocityTex, vUv - vec2(uTexelSize.x, 0.0)).x;
    float R = texture2D(uVelocityTex, vUv + vec2(uTexelSize.x, 0.0)).x;
    float B = texture2D(uVelocityTex, vUv - vec2(0.0, uTexelSize.y)).y;
    float T = texture2D(uVelocityTex, vUv + vec2(0.0, uTexelSize.y)).y;
    float div = 0.5 * ((R - L) + (T - B));
    gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
  }
`;

const PRESSURE_JACOBI_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uPressureTex;
  uniform sampler2D uDivergenceTex;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    float L = texture2D(uPressureTex, vUv - vec2(uTexelSize.x, 0.0)).x;
    float R = texture2D(uPressureTex, vUv + vec2(uTexelSize.x, 0.0)).x;
    float B = texture2D(uPressureTex, vUv - vec2(0.0, uTexelSize.y)).x;
    float T = texture2D(uPressureTex, vUv + vec2(0.0, uTexelSize.y)).x;
    float div = texture2D(uDivergenceTex, vUv).x;
    float p = (L + R + B + T - div) * 0.25;
    gl_FragColor = vec4(p, 0.0, 0.0, 1.0);
  }
`;

const GRADIENT_SUBTRACT_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uPressureTex;
  uniform sampler2D uVelocityTex;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    float L = texture2D(uPressureTex, vUv - vec2(uTexelSize.x, 0.0)).x;
    float R = texture2D(uPressureTex, vUv + vec2(uTexelSize.x, 0.0)).x;
    float B = texture2D(uPressureTex, vUv - vec2(0.0, uTexelSize.y)).x;
    float T = texture2D(uPressureTex, vUv + vec2(0.0, uTexelSize.y)).x;
    vec2 vel = texture2D(uVelocityTex, vUv).xy;
    vel -= 0.5 * vec2(R - L, T - B);
    gl_FragColor = vec4(vel, 0.0, 1.0);
  }
`;

const ADVECT_VELOCITY_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uVelocityTex;
  uniform float uDelta;
  uniform float uDissipation;
  varying vec2 vUv;

  void main() {
    vec2 vel = texture2D(uVelocityTex, vUv).xy;
    vec2 backUv = vUv - vel * uDelta * 0.16;
    backUv.x = fract(backUv.x);
    backUv.y = clamp(backUv.y, 0.005, 0.995);
    vec2 advected = texture2D(uVelocityTex, backUv).xy * uDissipation;
    gl_FragColor = vec4(advected, 0.0, 1.0);
  }
`;

const ADVECT_FILM_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uFilmTex;
  uniform sampler2D uVelocityTex;
  uniform float uDelta;
  uniform float uTime;
  uniform float uPointerActive;
  uniform vec2 uPointerUV;
  uniform vec2 uPointerDelta;
  varying vec2 vUv;

  void main() {
    vec2 vel = texture2D(uVelocityTex, vUv).xy;
    // Slight gravity drainage: soap film gently drifts downward, thinning crown & enriching lower bands
    vec2 drift = vel * 0.16 + vec2(0.0, 0.025);
    vec2 backUv = vUv - drift * uDelta;
    backUv.x = fract(backUv.x);
    backUv.y = clamp(backUv.y, 0.005, 0.995);

    vec4 film = texture2D(uFilmTex, backUv);

    // Subtle convective thickness replenishment so vibrant rainbow ribbons stay alive forever
    float targetGrad = clamp(0.18 + (1.0 - vUv.y) * 0.52 + 0.12 * sin(vUv.x * 12.566 + uTime * 0.35), 0.12, 0.92);
    film.r = mix(film.r, targetGrad, uDelta * 0.14);

    if (uPointerActive > 0.5) {
      vec2 d = vUv - uPointerUV;
      d.x -= floor(d.x + 0.5);
      float splat = exp(-dot(d, d) / 0.005);
      float speed = length(uPointerDelta);
      float deltaThick = sin(uTime * 3.1 + d.x * 18.0) * 0.25 + clamp(speed * 0.22, 0.0, 0.35);
      film.r = clamp(film.r + splat * deltaThick * 0.65, 0.08, 1.0);
      film.g = clamp(film.g + splat * 0.5, 0.0, 1.0);
    }

    film.g *= exp(-uDelta * 0.45);
    gl_FragColor = film;
  }
`;

const SEED_FILM_FRAGMENT_SHADER = /* glsl */ `
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    float a = vUv.x * 6.2831853;
    float b = vUv.y * 3.14159265;
    float swirl = 0.5 + 0.24 * sin(a * 3.0 + sin(b * 4.0) * 1.4 + uSeed)
                      + 0.18 * cos(b * 5.0 - a * 2.0 + uSeed * 0.7)
                      + 0.10 * sin(a * 7.0 + b * 6.0);
    float drainage = mix(0.22, 0.85, 1.0 - vUv.y);
    float thickness = clamp(mix(drainage, swirl, 0.65), 0.1, 0.95);
    gl_FragColor = vec4(thickness, 0.0, 0.0, 1.0);
  }
`;

export function createBubbleFluidSolver(renderer) {
  const probe = probeFloatRTTSupport(renderer);
  const simRes = 256;
  const pressRes = 128;

  const simOpts = {
    type: probe.type,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  };

  const velTarget = createPingPongTarget(simRes, simRes, simOpts);
  const filmTarget = createPingPongTarget(simRes, simRes, simOpts);
  const curlTarget = new THREE.WebGLRenderTarget(simRes, simRes, {
    ...simOpts,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false
  });
  const divTarget = new THREE.WebGLRenderTarget(pressRes, pressRes, {
    ...simOpts,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false
  });
  const pressureTarget = createPingPongTarget(pressRes, pressRes, simOpts);

  const simTexel = new THREE.Vector2(1.0 / simRes, 1.0 / simRes);
  const pressTexel = new THREE.Vector2(1.0 / pressRes, 1.0 / pressRes);

  const seedPass = createFullscreenPass(SEED_FILM_FRAGMENT_SHADER, { uSeed: { value: 1.7 } });
  const curlPass = createFullscreenPass(CURL_FRAGMENT_SHADER, {
    uVelocityTex: { value: null },
    uTexelSize: { value: simTexel }
  });
  const vortPass = createFullscreenPass(VORTICITY_FORCE_FRAGMENT_SHADER, {
    uVelocityTex: { value: null },
    uCurlTex: { value: curlTarget.texture },
    uTexelSize: { value: simTexel },
    uDelta: { value: 0.016 },
    uTime: { value: 0.0 },
    uVorticity: { value: 24.0 },
    uWindStrength: { value: 0.9 },
    uPointerActive: { value: 0.0 },
    uPointerUV: { value: new THREE.Vector2(0.5, 0.5) },
    uPointerDelta: { value: new THREE.Vector2(0, 0) }
  });
  const divPass = createFullscreenPass(DIVERGENCE_FRAGMENT_SHADER, {
    uVelocityTex: { value: null },
    uTexelSize: { value: pressTexel }
  });
  const pressurePass = createFullscreenPass(PRESSURE_JACOBI_FRAGMENT_SHADER, {
    uPressureTex: { value: null },
    uDivergenceTex: { value: divTarget.texture },
    uTexelSize: { value: pressTexel }
  });
  const gradSubPass = createFullscreenPass(GRADIENT_SUBTRACT_FRAGMENT_SHADER, {
    uPressureTex: { value: null },
    uVelocityTex: { value: null },
    uTexelSize: { value: pressTexel }
  });
  const advectVelPass = createFullscreenPass(ADVECT_VELOCITY_FRAGMENT_SHADER, {
    uVelocityTex: { value: null },
    uDelta: { value: 0.016 },
    uDissipation: { value: 0.991 }
  });
  const advectFilmPass = createFullscreenPass(ADVECT_FILM_FRAGMENT_SHADER, {
    uFilmTex: { value: null },
    uVelocityTex: { value: null },
    uDelta: { value: 0.016 },
    uTime: { value: 0.0 },
    uPointerActive: { value: 0.0 },
    uPointerUV: { value: new THREE.Vector2(0.5, 0.5) },
    uPointerDelta: { value: new THREE.Vector2(0, 0) }
  });

  function reset(seed = Math.random() * 10.0) {
    velTarget.clear(renderer, 0, 0, 0, 1);
    pressureTarget.clear(renderer, 0, 0, 0, 1);
    seedPass.uniforms.uSeed.value = seed;
    seedPass.render(renderer, filmTarget.read);
    seedPass.render(renderer, filmTarget.write);
  }

  function step({
    dt,
    time,
    vorticity,
    viscosity,
    windStrength,
    pointerActive,
    pointerUV,
    pointerDelta,
    jacobiIters = 18
  }) {
    const safeDt = Math.min(Math.max(dt, 0.002), 0.028);

    // 1. Curl
    curlPass.uniforms.uVelocityTex.value = velTarget.read.texture;
    curlPass.render(renderer, curlTarget);

    // 2. Vorticity Confinement + Wind + Pointer Swirl
    const vu = vortPass.uniforms;
    vu.uVelocityTex.value = velTarget.read.texture;
    vu.uDelta.value = safeDt;
    vu.uTime.value = time;
    vu.uVorticity.value = vorticity;
    vu.uWindStrength.value = windStrength;
    vu.uPointerActive.value = pointerActive ? 1.0 : 0.0;
    if (pointerUV) vu.uPointerUV.value.copy(pointerUV);
    if (pointerDelta) vu.uPointerDelta.value.copy(pointerDelta);
    vortPass.render(renderer, velTarget.write);
    velTarget.swap();

    // 3. Divergence (half-res 128x128)
    divPass.uniforms.uVelocityTex.value = velTarget.read.texture;
    divPass.render(renderer, divTarget);

    // 4. Jacobi Pressure Projection
    for (let i = 0; i < jacobiIters; i++) {
      pressurePass.uniforms.uPressureTex.value = pressureTarget.read.texture;
      pressurePass.render(renderer, pressureTarget.write);
      pressureTarget.swap();
    }

    // 5. Gradient Subtract
    gradSubPass.uniforms.uPressureTex.value = pressureTarget.read.texture;
    gradSubPass.uniforms.uVelocityTex.value = velTarget.read.texture;
    gradSubPass.render(renderer, velTarget.write);
    velTarget.swap();

    // 6. Velocity Advection
    advectVelPass.uniforms.uVelocityTex.value = velTarget.read.texture;
    advectVelPass.uniforms.uDelta.value = safeDt;
    advectVelPass.uniforms.uDissipation.value = viscosity;
    advectVelPass.render(renderer, velTarget.write);
    velTarget.swap();

    // 7. Film Thickness Advection + Drainage
    const fu = advectFilmPass.uniforms;
    fu.uFilmTex.value = filmTarget.read.texture;
    fu.uVelocityTex.value = velTarget.read.texture;
    fu.uDelta.value = safeDt;
    fu.uTime.value = time;
    fu.uPointerActive.value = pointerActive ? 1.0 : 0.0;
    if (pointerUV) fu.uPointerUV.value.copy(pointerUV);
    if (pointerDelta) fu.uPointerDelta.value.copy(pointerDelta);
    advectFilmPass.render(renderer, filmTarget.write);
    filmTarget.swap();
  }

  reset(2.1);

  return {
    descriptor: createSolverDescriptor('webgl2-fbo', simRes),
    reset,
    step,
    getStateTextures() {
      return {
        film: filmTarget.read.texture,
        velocity: velTarget.read.texture
      };
    },
    dispose() {
      velTarget.dispose();
      filmTarget.dispose();
      curlTarget.dispose();
      divTarget.dispose();
      pressureTarget.dispose();
      seedPass.dispose();
      curlPass.dispose();
      vortPass.dispose();
      divPass.dispose();
      pressurePass.dispose();
      gradSubPass.dispose();
      advectVelPass.dispose();
      advectFilmPass.dispose();
    }
  };
}
