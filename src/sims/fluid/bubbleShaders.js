// Gossamer Fluid Mode A — Spherical Soap Bubble with Elastic Wobble & Physical Thin-Film Interference

export const BUBBLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  uniform float uPokeImpulse;
  uniform vec3 uPokeDir;
  uniform int uContactCount;
  uniform vec4 uContactPlanes[4]; // xyz = unit normal toward neighbor, w = chord distance in unit sphere

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec3 dir = normalize(position);
    float baseR = length(position);

    // Gentle low-order spherical harmonic wobble driven by breeze & poke impulse
    float wAmp = 0.032 * (0.45 + 0.65 * uWindStrength);
    float sh1 = sin(dir.x * 3.1 + uTime * 2.4) * cos(dir.y * 2.7 - uTime * 1.9);
    float sh2 = cos(dir.z * 3.4 - uTime * 2.1) * sin(dir.x * 2.2 + dir.y * 2.5 + uTime * 1.6);
    float wobble = (sh1 * 0.65 + sh2 * 0.45) * wAmp;

    // Elastic ripple ring radiating from poke point
    float pokeDot = dot(dir, normalize(uPokeDir + vec3(0.0, 0.0, 1e-5)));
    float pokeWave = sin((1.0 - pokeDot) * 10.0 - uTime * 16.0) * exp(-(1.0 - pokeDot) * 2.6) * uPokeImpulse * 0.12;

    float r = 1.0 + wobble + pokeWave;
    vec3 unitPos = dir * r;
    vec3 nLocal = normalize(dir - vec3(
      cos(dir.x * 3.1 + uTime * 2.4) * 3.1 * wAmp * 0.35,
      -sin(dir.y * 2.7 - uTime * 1.9) * 2.7 * wAmp * 0.35,
      -sin(dir.z * 3.4 - uTime * 2.1) * 3.4 * wAmp * 0.25
    ));

    // Smooth Plateau contact-plane flattening where adjacent bubbles press together
    for (int i = 0; i < 4; i++) {
      if (i >= uContactCount) break;
      vec3 pn = uContactPlanes[i].xyz;
      float pd = uContactPlanes[i].w;
      float over = dot(unitPos, pn) - pd;
      if (over > 0.0) {
        unitPos -= pn * over;
        nLocal = normalize(mix(nLocal, pn, clamp(over * 6.5, 0.0, 0.85)));
      }
    }

    vec3 displaced = unitPos * baseR;
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * nLocal);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const BUBBLE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uFilmTex;
  uniform sampler2D uVelocityTex;
  uniform vec3 uTintColor;
  uniform vec3 uDeepColor;
  uniform float uFilmThickness;
  uniform float uIridescence;

  uniform vec3 uKeyLightDir;
  uniform vec3 uKeyLightColor;
  uniform float uKeyLightIntensity;
  uniform vec3 uRimLightDir;
  uniform vec3 uRimLightColor;
  uniform float uRimIntensity;
  uniform vec3 uEnvSkyColor;
  uniform vec3 uEnvGroundColor;
  uniform float uEnvTintStrength;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  // Physical soap-film thin-film interference reflectance (n_film = 1.333, half-wave phase shift)
  vec3 thinFilmInterference(float thicknessNm, float NdotV) {
    float nFilm = 1.333;
    float sin2T = (1.0 - NdotV * NdotV) / (nFilm * nFilm);
    float cosT = sqrt(max(0.01, 1.0 - sin2T));
    float opd = 2.0 * nFilm * thicknessNm * cosT;

    // RGB representative wavelengths (nm)
    vec3 wavelengths = vec3(650.0, 515.0, 455.0);
    vec3 phase = (6.2831853 * opd) / wavelengths;
    // Constructive/destructive reflectance with pi phase reversal at air-soap interface
    vec3 spectral = 0.5 - 0.5 * cos(phase);

    // Natural decoherence toward pearly white at very large film thicknesses
    float coherence = exp(-max(0.0, thicknessNm - 380.0) * 0.00085);
    return mix(vec3(0.55), spectral, clamp(coherence, 0.25, 1.0));
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uKeyLightDir);
    vec3 Lrim = normalize(uRimLightDir);

    vec4 filmData = texture2D(uFilmTex, vUv);
    vec2 vel = texture2D(uVelocityTex, vUv).xy;

    // Map Navier-Stokes advected scalar [0..1] to physical soap film thickness [150..1150 nm]
    float baseNm = mix(220.0, 620.0, uFilmThickness);
    float spanNm = mix(360.0, 740.0, uFilmThickness);
    float thicknessNm = baseNm + filmData.r * spanNm + length(vel) * 35.0;

    float NdotV = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 3.6);

    vec3 irid = thinFilmInterference(thicknessNm, NdotV);
    // Boost chromatic richness cleanly while preserving luminous pastel sheen
    vec3 iridVibrant = mix(uTintColor, irid * mix(vec3(1.0), uTintColor, 0.22) * 1.45, clamp(uIridescence, 0.0, 1.4));

    // Environment sky/ground reflection along reflected view vector R
    vec3 R = reflect(-V, N);
    vec3 skyCol = mix(vec3(0.75, 0.88, 1.0), uEnvSkyColor, max(0.35, uEnvTintStrength));
    vec3 gndCol = mix(uDeepColor * 0.45, uEnvGroundColor, max(0.35, uEnvTintStrength));
    vec3 envRefl = mix(gndCol, skyCol, smoothstep(-0.35, 0.65, R.y));

    // Crisp dual specular window highlights (key + rim)
    vec3 H1 = normalize(L + V);
    vec3 H2 = normalize(Lrim + V);
    float specKey = pow(max(0.0, dot(N, H1)), 220.0) * uKeyLightIntensity * 1.65;
    float specBroad = pow(max(0.0, dot(N, H1)), 24.0) * uKeyLightIntensity * 0.18;
    float specRim = pow(max(0.0, dot(N, H2)), 90.0) * uRimIntensity * 0.95;

    // Subtle swirl luminance boost from active pointer trails
    float trailGlow = filmData.g * 0.25;

    vec3 color =
      iridVibrant * (0.34 + 0.86 * fresnel) * (0.65 + 0.45 * uKeyLightIntensity) +
      envRefl * fresnel * 0.68 +
      uKeyLightColor * (specKey + specBroad) +
      uRimLightColor * specRim +
      iridVibrant * trailGlow;

    // Physically plausible soap-bubble transparency: crystal clear center, luminous iridescent rim
    float specAlpha = clamp((specKey + specRim) * 0.75, 0.0, 0.85);
    float alpha = clamp(0.11 + fresnel * 0.78 + length(irid) * 0.06 + specAlpha, 0.12, 0.95);

    gl_FragColor = vec4(color, alpha);
  }
`;

export const BURST_BUBBLE_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aHue;
  uniform float uPixelRatio;
  uniform float uLife;
  varying float vHue;
  varying float vLife;

  void main() {
    vHue = aHue;
    vLife = uLife;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    // Respect object uniform scale (e.g. 0.25x in Cozy Desk / AR vs 1.0x in Studio)
    float objScale = length(vec3(modelMatrix[0].xyz));
    float popGrow = smoothstep(1.0, 0.86, uLife) * 0.22 + 0.78;
    float fadeShrink = 0.58 + 0.42 * smoothstep(0.0, 0.35, uLife);
    float ptSize = aSize * objScale * popGrow * fadeShrink * uPixelRatio * (460.0 / max(0.35, -mvPos.z));
    gl_PointSize = clamp(ptSize, 2.5 * uPixelRatio, 46.0 * uPixelRatio);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const BURST_BUBBLE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uKeyLightColor;
  varying float vHue;
  varying float vLife;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;

    float r = sqrt(r2);
    float edgeAA = smoothstep(1.0, 0.84, r);

    // Reconstruct spherical hemisphere normal (+Y up) for genuine miniature soap-bubble shading
    vec3 N = vec3(p.x, -p.y, sqrt(max(0.0, 1.0 - r2)));
    float fresnel = pow(1.0 - N.z, 2.1);

    float phase = vHue * 6.28318 + r * 3.2 + uTime * 2.6;
    vec3 rainbow = 0.52 + 0.48 * cos(phase + vec3(0.0, 2.094, 4.188));
    vec3 filmCol = mix(vec3(0.86, 0.96, 1.0), rainbow, 0.82);

    vec3 L = normalize(vec3(-0.48, 0.56, 0.67));
    vec3 L2 = normalize(vec3(0.45, -0.52, 0.72));
    float specMain = pow(max(0.0, dot(N, L)), 38.0) * 1.45;
    float specRim = pow(max(0.0, dot(N, L2)), 14.0) * 0.45;

    vec3 color =
      filmCol * (0.28 + 1.05 * fresnel) +
      uKeyLightColor * specMain +
      rainbow * specRim;

    float bubbleAlpha = clamp(0.08 + fresnel * 0.88 + specMain * 0.82 + specRim * 0.25, 0.0, 0.96);
    float fade = smoothstep(0.0, 0.28, vLife);
    float alpha = bubbleAlpha * edgeAA * fade * uOpacity;
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(color, alpha);
  }
`;
