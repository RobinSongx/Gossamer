// Gossamer Fluid Mode C — Frosted Condensation Window Glass + Instanced Optical Refraction Raindrops

export const GLASS_PANE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const GLASS_PANE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uFogTex;
  uniform vec3 uTintColor;
  uniform vec3 uDeepColor;
  uniform vec3 uEnvSkyColor;
  uniform vec3 uEnvGroundColor;
  uniform vec3 uKeyLightColor;
  uniform float uKeyLightIntensity;
  uniform float uTime;
  uniform float uBackdropOpacity;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float bokehOrb(vec2 p, vec2 c, float r) {
    float d = length(p - c) / r;
    return smoothstep(1.0, 0.25, d) * (0.72 + 0.28 * smoothstep(0.65, 0.95, d));
  }

  void main() {
    float fog = texture2D(uFogTex, vUv).r;

    // Dreamy out-of-focus twilight / rainy window bokeh backdrop visible through condensation
    vec3 skyBg = mix(uDeepColor * 0.55, mix(uEnvSkyColor, uTintColor, 0.45), smoothstep(0.0, 1.0, vUv.y));
    vec2 p = vUv * vec2(1.45, 1.0);
    float b1 = bokehOrb(p, vec2(0.32 + sin(uTime * 0.15) * 0.02, 0.68), 0.16);
    float b2 = bokehOrb(p, vec2(0.88, 0.72 + cos(uTime * 0.12) * 0.02), 0.21);
    float b3 = bokehOrb(p, vec2(1.16, 0.34), 0.14);
    float b4 = bokehOrb(p, vec2(0.56, 0.28), 0.18);

    vec3 bokehCol =
      vec3(1.0, 0.78, 0.55) * b1 * 0.48 +
      vec3(0.55, 0.85, 1.0) * b2 * 0.42 +
      vec3(1.0, 0.58, 0.76) * b3 * 0.38 +
      uKeyLightColor * b4 * 0.35;

    vec3 backdrop = skyBg + bokehCol * uKeyLightIntensity;

    // Frosted condensation mist overlay (crystal clear where drops slid or finger wiped!)
    vec3 mistColor = mix(backdrop * 0.85 + vec3(0.14, 0.18, 0.24), vec3(0.85, 0.92, 0.98), 0.22);
    vec3 finalCol = mix(backdrop, mistColor, fog * 0.72);

    // Thin brushed-glass frame bevel highlight
    float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float border = 1.0 - smoothstep(0.0, 0.018, edge);
    finalCol += vec3(0.7, 0.85, 1.0) * border * 0.28;

    float alpha = clamp(uBackdropOpacity + fog * 0.42 + border * 0.35, 0.14, 0.92);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

export const DROPLET_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aDropPosRad;   // x, y, radius, wobbleAmp
  attribute vec4 aDropVelPhase; // vx, vy, wobblePhase, isMain

  uniform vec2 uPaneHalfSize;

  varying vec2 vLocal;
  varying vec2 vDropUV;
  varying float vRadius;
  varying vec2 vVel;
  varying float vWobble;

  void main() {
    float r = aDropPosRad.z;
    if (r <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 0.0);
      return;
    }

    vec2 vel = aDropVelPhase.xy;
    float spd = length(vel);
    float wAmp = aDropPosRad.w;
    float wPhase = aDropVelPhase.z;
    float wobble = sin(wPhase) * wAmp * 0.16;

    // Slight aerodynamic teardrop stretch along slide direction
    vec2 quad = position.xy; // [-1..1]
    float stretchY = 1.0 + min(0.32, spd * 0.22) + wobble;
    float stretchX = (1.0 / sqrt(max(0.7, stretchY))) - wobble * 0.5;

    vec2 scaled = vec2(quad.x * stretchX, quad.y * stretchY);
    vec2 centerPane = aDropPosRad.xy * uPaneHalfSize;
    float worldR = r * uPaneHalfSize.y * 1.15;

    vec3 localPos = vec3(centerPane + scaled * worldR, 0.018);

    vLocal = quad;
    vDropUV = aDropPosRad.xy * 0.5 + 0.5;
    vRadius = r;
    vVel = vel;
    vWobble = wobble;

    vec4 wp = modelMatrix * vec4(localPos, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const DROPLET_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTintColor;
  uniform vec3 uDeepColor;
  uniform vec3 uEnvSkyColor;
  uniform vec3 uKeyLightDir;
  uniform vec3 uKeyLightColor;
  uniform float uKeyLightIntensity;
  uniform float uTime;

  varying vec2 vLocal;
  varying vec2 vDropUV;
  varying float vRadius;
  varying vec2 vVel;
  varying float vWobble;

  float bokehOrb(vec2 p, vec2 c, float r) {
    float d = length(p - c) / r;
    return smoothstep(1.0, 0.2, d);
  }

  void main() {
    // Subtle teardrop profile: slightly fuller at bottom, tapered at top
    vec2 p = vLocal;
    p.x *= 1.0 + 0.14 * p.y;
    float r2 = dot(p, p);

    // Soft drop shadow halo just beneath the water bead
    vec2 sp = p - vec2(0.08, -0.14);
    float sr2 = dot(sp, sp);
    if (r2 > 1.0) {
      if (sr2 < 1.05) {
        float shad = smoothstep(1.05, 0.45, sr2) * 0.34;
        gl_FragColor = vec4(0.02, 0.04, 0.08, shad);
        return;
      }
      discard;
    }

    float z = sqrt(max(0.001, 1.0 - r2));
    vec3 N = normalize(vec3(p.x, p.y, z * 0.85));
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 L = normalize(vec3(uKeyLightDir.x, max(0.25, uKeyLightDir.y), max(0.45, abs(uKeyLightDir.z))));

    float NdotV = clamp(N.z, 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 3.2);

    // Physical inverted hemispherical lens refraction of background scene & bokeh orbs
    vec2 refrUV = clamp(vDropUV - N.xy * 0.28, 0.0, 1.0);
    vec3 refrSky = mix(uDeepColor * 0.65, mix(uEnvSkyColor, uTintColor, 0.42), smoothstep(0.0, 1.0, 1.0 - refrUV.y));
    vec2 bp = refrUV * vec2(1.45, 1.0);
    vec3 refrBokeh =
      vec3(1.0, 0.82, 0.56) * bokehOrb(bp, vec2(0.32, 0.68), 0.22) * 0.85 +
      vec3(0.55, 0.88, 1.0) * bokehOrb(bp, vec2(0.88, 0.72), 0.25) * 0.78 +
      vec3(1.0, 0.60, 0.78) * bokehOrb(bp, vec2(1.16, 0.34), 0.20) * 0.72;
    vec3 refracted = (refrSky + refrBokeh) * (0.75 + 0.35 * uKeyLightIntensity);

    // Bright lower internal caustic crescent focused through the curved water lens
    vec2 causticDir = normalize(-L.xy + vec2(0.0, -0.5));
    float causticArc = pow(max(0.0, dot(normalize(p + vec2(1e-4)), causticDir)), 3.2) * smoothstep(0.35, 0.92, sqrt(r2));
    vec3 causticGlow = mix(uTintColor, uKeyLightColor, 0.65) * causticArc * 1.15 * uKeyLightIntensity;

    // Crisp specular pinpoint highlight on upper-front dome
    vec3 H = normalize(L + V);
    float spec = pow(max(0.0, dot(N, H)), 140.0) * 2.2 * uKeyLightIntensity;
    float specSoft = pow(max(0.0, dot(N, H)), 24.0) * 0.28 * uKeyLightIntensity;

    vec3 rimCol = mix(uTintColor, vec3(1.0), 0.55) * fresnel * 0.85;
    vec3 color = refracted + causticGlow + rimCol + uKeyLightColor * (spec + specSoft);

    float edgeAA = smoothstep(1.0, 0.86, r2);
    float alpha = clamp((0.76 + fresnel * 0.22 + spec * 0.3) * edgeAA, 0.0, 0.98);
    gl_FragColor = vec4(color, alpha);
  }
`;
