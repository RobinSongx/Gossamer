import * as THREE from 'three';

const FULLSCREEN_QUAD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

let sharedQuadGeo = null;
let sharedOrthoCam = null;

function getSharedQuadGeometry() {
  if (!sharedQuadGeo) {
    sharedQuadGeo = new THREE.PlaneGeometry(2, 2);
  }
  return sharedQuadGeo;
}

function getSharedOrthoCamera() {
  if (!sharedOrthoCam) {
    sharedOrthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  return sharedOrthoCam;
}

/**
 * Probes whether the WebGLRenderer can render to HalfFloat/Float FBO textures.
 * Used by all GPGPU solvers to decide between 'webgl2-fbo' and 'cpu-lite' fallback.
 */
export function probeFloatRTTSupport(renderer) {
  if (!renderer || !renderer.capabilities) return { supported: false, type: THREE.UnsignedByteType };
  const isWebGL2 = renderer.capabilities.isWebGL2;
  const gl = renderer.getContext();

  const hasColorBufferFloat = isWebGL2
    ? Boolean(gl.getExtension('EXT_color_buffer_float'))
    : Boolean(gl.getExtension('OES_texture_half_float') && gl.getExtension('EXT_color_buffer_half_float'));

  const hasHalfFloatExt = isWebGL2
    ? Boolean(gl.getExtension('EXT_color_buffer_half_float')) || hasColorBufferFloat
    : hasColorBufferFloat;

  if (hasHalfFloatExt) {
    return { supported: true, type: THREE.HalfFloatType, isWebGL2 };
  }
  return { supported: false, type: THREE.UnsignedByteType, isWebGL2 };
}

/**
 * Creates a safe zero-initialized float DataTexture fallback.
 */
export function createFallbackFloatTexture(size = 4) {
  const data = new Float32Array(size * size * 4);
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a Ping-Pong pair of WebGLRenderTargets for multi-pass GPGPU simulation
 * (Cloth Verlet/XPBD, Fluid Navier-Stokes, Shallow Water PDE).
 * Exposes .read, .write, .swap(), .clear(), and .dispose().
 */
export function createPingPongTarget(width, height, options = {}) {
  const rtOptions = {
    type: options.type || THREE.HalfFloatType,
    format: options.format || THREE.RGBAFormat,
    minFilter: options.minFilter || THREE.LinearFilter,
    magFilter: options.magFilter || THREE.LinearFilter,
    wrapS: options.wrapS || THREE.ClampToEdgeWrapping,
    wrapT: options.wrapT || THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false
  };

  let read = new THREE.WebGLRenderTarget(width, height, rtOptions);
  let write = new THREE.WebGLRenderTarget(width, height, rtOptions);

  return {
    width,
    height,
    get read() {
      return read;
    },
    get write() {
      return write;
    },
    swap() {
      const tmp = read;
      read = write;
      write = tmp;
    },
    clear(renderer, r = 0, g = 0, b = 0, a = 0) {
      const prevTarget = renderer.getRenderTarget();
      const prevClear = new THREE.Color();
      renderer.getClearColor(prevClear);
      const prevAlpha = renderer.getClearAlpha();
      renderer.setClearColor(new THREE.Color(r, g, b), a);

      renderer.setRenderTarget(read);
      renderer.clear(true, false, false);
      renderer.setRenderTarget(write);
      renderer.clear(true, false, false);

      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClear, prevAlpha);
    },
    dispose() {
      read.dispose();
      write.dispose();
    }
  };
}

/**
 * Creates a single fullscreen GPGPU shader pass reusing a shared quad & ortho camera.
 * Designed as a clean WebGL2-FBO backend unit behind the Solver abstraction so future
 * WebGPU Compute Shader backends can drop in with identical step()/getStateTextures() APIs.
 */
export function createFullscreenPass(fragmentShader, uniforms = {}) {
  const material = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_QUAD_VERTEX,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false
  });

  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(getSharedQuadGeometry(), material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const camera = getSharedOrthoCamera();

  return {
    uniforms: material.uniforms,
    material,
    render(renderer, target) {
      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = prevAutoClear;
    },
    dispose() {
      material.dispose();
    }
  };
}

/**
 * Shared solver capability descriptor (WebGL2 Ping-Pong today, WebGPU Compute slot for future upgrade).
 */
export function createSolverDescriptor(backend, resolution) {
  return {
    backend, // 'webgl2-fbo' | 'cpu-lite' | 'webgpu-compute'
    resolution,
    supportsCompute: backend === 'webgpu-compute'
  };
}
