export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export function clampNumber(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function sanitizeHexColor(val, fallback) {
  if (typeof val === 'string' && HEX_COLOR_REGEX.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0.0, Math.min(1.0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3.0 - 2.0 * t);
}

export function createPRNG(seed = 133742) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Shared GLSL analytical Signed Distance Field for Mochi-Puff's sculpted silhouette
 * (pear belly, crown head, tilted ears, stubby arms) in creature local space.
 * Reused by Cloth Mochi-Cape collision and Cozy Desk shadows.
 */
export const MOCHI_SDF_GLSL = /* glsl */ `
  float mochiSmin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  float mochiEllipsoidSDF(vec3 p, vec3 r) {
    float k0 = length(p / r);
    float k1 = length(p / (r * r));
    return k0 * (k0 - 1.0) / max(1e-5, k1);
  }

  float evaluateMochiLocalSDF(vec3 p, float pad) {
    float dBelly = mochiEllipsoidSDF(
      p - vec3(0.0, -0.18, 0.04),
      vec3(1.16 + pad, 0.78 + pad * 0.85, 1.02 + pad)
    );
    float dHead = mochiEllipsoidSDF(
      p - vec3(0.0, 0.24, 0.0),
      vec3(0.98 + pad, 0.80 + pad, 0.92 + pad)
    );
    float dBody = mochiSmin(dBelly, dHead, 0.20);

    vec3 pEL = p - vec3(-0.48, 0.88, 0.05);
    pEL.xy = mat2(0.90, -0.43, 0.43, 0.90) * pEL.xy;
    float dEarL = mochiEllipsoidSDF(pEL, vec3(0.28 + pad * 0.5, 0.46 + pad * 0.55, 0.25 + pad * 0.5));

    vec3 pER = p - vec3(0.48, 0.88, 0.05);
    pER.xy = mat2(0.90, 0.43, -0.43, 0.90) * pER.xy;
    float dEarR = mochiEllipsoidSDF(pER, vec3(0.28 + pad * 0.5, 0.46 + pad * 0.55, 0.25 + pad * 0.5));

    float dArmL = mochiEllipsoidSDF(
      p - vec3(-1.08, -0.08, 0.22),
      vec3(0.30 + pad * 0.45, 0.24 + pad * 0.45, 0.26 + pad * 0.45)
    );
    float dArmR = mochiEllipsoidSDF(
      p - vec3(1.08, -0.08, 0.22),
      vec3(0.30 + pad * 0.45, 0.24 + pad * 0.45, 0.26 + pad * 0.45)
    );

    float d = mochiSmin(dBody, min(dEarL, dEarR), 0.14);
    d = mochiSmin(d, min(dArmL, dArmR), 0.12);
    return d;
  }

  vec3 evaluateMochiLocalNormal(vec3 p, float pad) {
    float e = 0.008;
    vec3 n = vec3(
      evaluateMochiLocalSDF(p + vec3(e, 0.0, 0.0), pad) - evaluateMochiLocalSDF(p - vec3(e, 0.0, 0.0), pad),
      evaluateMochiLocalSDF(p + vec3(0.0, e, 0.0), pad) - evaluateMochiLocalSDF(p - vec3(0.0, e, 0.0), pad),
      evaluateMochiLocalSDF(p + vec3(0.0, 0.0, e), pad) - evaluateMochiLocalSDF(p - vec3(0.0, 0.0, e), pad)
    );
    return normalize(n + vec3(0.0, 1e-5, 0.0));
  }
`;
