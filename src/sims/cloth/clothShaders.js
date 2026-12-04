// Gossamer Cloth Physical Micro-Fiber Shaders
// Features: Tear-Safe Quad Collapse + Tear-Aware Smooth Normal + Sheer Organza Fresnel Porosity
//           + Dual-Axis Anisotropic Silk Specular + Charlie Sheen Velvet + Thin-Film Iridescence

export const CLOTH_VERTEX_SHADER = /* glsl */ `
  attribute vec2 aCellUV;

  uniform sampler2D uPosTex;
  uniform sampler2D uTearMaskTex;
  uniform float uTexel;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vTangentU;
  varying vec3 vTangentV;

  void main() {
    // Check whether all 4 perimeter edges of this quad cell remain intact
    vec4 mSelf = texture2D(uTearMaskTex, aCellUV);
    vec4 mRight = texture2D(uTearMaskTex, vec2(aCellUV.x + uTexel, aCellUV.y));
    vec4 mDown = texture2D(uTearMaskTex, vec2(aCellUV.x, aCellUV.y + uTexel));

    float quadAlive = mSelf.r * mSelf.g * mRight.g * mDown.r;
    if (quadAlive < 0.5) {
      gl_Position = vec4(2.0, 2.0, 2.0, 0.0);
      return;
    }

    vUv = uv;
    vec3 localPos = texture2D(uPosTex, uv).xyz;

    // Tear-aware finite-difference tangents & smooth normal
    vec4 mNode = texture2D(uTearMaskTex, uv);
    vec4 mNodeL = texture2D(uTearMaskTex, vec2(max(0.0, uv.x - uTexel), uv.y));
    vec4 mNodeU = texture2D(uTearMaskTex, vec2(uv.x, max(0.0, uv.y - uTexel)));

    vec3 pR = (mNode.r > 0.5 && uv.x + uTexel < 1.0)
      ? texture2D(uPosTex, vec2(uv.x + uTexel, uv.y)).xyz
      : localPos;
    vec3 pL = (mNodeL.r > 0.5 && uv.x - uTexel > 0.0)
      ? texture2D(uPosTex, vec2(uv.x - uTexel, uv.y)).xyz
      : localPos;
    vec3 pD = (mNode.g > 0.5 && uv.y + uTexel < 1.0)
      ? texture2D(uPosTex, vec2(uv.x, uv.y + uTexel)).xyz
      : localPos;
    vec3 pU = (mNodeU.g > 0.5 && uv.y - uTexel > 0.0)
      ? texture2D(uPosTex, vec2(uv.x, uv.y - uTexel)).xyz
      : localPos;

    vec3 dU = pR - pL;
    vec3 dV = pD - pU;
    vec3 tU = normalize(length(dU) > 1e-5 ? dU : vec3(1.0, 0.0, 0.0));
    vec3 tV = normalize(length(dV) > 1e-5 ? dV : vec3(0.0, -1.0, 0.0));
    vec3 nLocal = normalize(cross(tU, tV) + vec3(0.0, 0.0, 1e-5));

    vec4 worldPosition = modelMatrix * vec4(localPos, 1.0);
    vWorldPos = worldPosition.xyz;
    mat3 normMat = mat3(modelMatrix);
    vWorldNormal = normalize(normMat * nLocal);
    vTangentU = normalize(normMat * tU);
    vTangentV = normalize(normMat * tV);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const CLOTH_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uWetnessTex;
  uniform vec3 uWarpColor;
  uniform vec3 uWeftColor;
  uniform float uSheer;
  uniform float uSheen;
  uniform float uIridescence;
  uniform float uRoughness;
  uniform float uWeaveScale;

  uniform vec3 uKeyLightDir;
  uniform vec3 uKeyLightColor;
  uniform float uKeyLightIntensity;
  uniform vec3 uRimLightDir;
  uniform vec3 uRimLightColor;
  uniform float uRimIntensity;
  uniform float uAmbientIntensity;
  uniform vec3 uEnvSkyColor;
  uniform vec3 uEnvGroundColor;
  uniform float uEnvTintStrength;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vTangentU;
  varying vec3 vTangentV;

  // Anisotropic fiber specular lobe (Kajiya-Kay / Silk filament)
  float fiberSpecular(vec3 T, vec3 V, vec3 L, float rough) {
    vec3 H = normalize(L + V + vec3(1e-6));
    float dotTH = clamp(dot(T, H), -1.0, 1.0);
    float sinTH = sqrt(max(1e-5, 1.0 - dotTH * dotTH));
    float expP = mix(190.0, 14.0, clamp(rough * rough, 0.0, 1.0));
    float normF = (expP + 2.0) / 8.0;
    return pow(sinTH, expP) * normF * 0.085;
  }

  // Charlie Sheen distribution (Estevez & Kulla 2017) for velvet grazing rim glow
  float charlieSheen(float rough, float NdotH) {
    float invR = 1.0 / max(0.08, rough * rough);
    float sin2H = max(0.0001, 1.0 - NdotH * NdotH);
    return (2.0 + invR) * pow(sin2H, invR * 0.5) / 6.2831853;
  }

  // Soft spectral thin-film iridescence for sheer organza / gossamer silk
  vec3 organzaIridescence(float NdotV, float foldHint) {
    float opd = (1.15 - NdotV) * 2.4 + foldHint * 0.45;
    vec3 phase = vec3(0.0, 2.094, 4.188);
    return 0.5 + 0.5 * cos(6.28318 * (opd * 0.65) + phase);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 Tu = normalize(vTangentU);
    vec3 Tv = normalize(vTangentV);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uKeyLightDir);
    vec3 Lrim = normalize(uRimLightDir);

    // 1. Procedural Warp & Weft Plain-Weave Microstructure
    vec2 wCoord = vUv * uWeaveScale * 6.2831853;
    float warpWave = sin(wCoord.x);
    float weftWave = sin(wCoord.y);
    float warpThread = smoothstep(-0.35, 0.65, cos(wCoord.x));
    float weftThread = smoothstep(-0.35, 0.65, cos(wCoord.y));
    float weaveOver = sin(wCoord.x * 0.5) * sin(wCoord.y * 0.5);
    float warpDominant = smoothstep(-0.25, 0.25, weaveOver);

    // Perturb shading normal along orthogonal woven yarns
    vec3 microN = normalize(N + (Tu * warpWave + Tv * weftWave) * 0.14);
    float NdotV = clamp(abs(dot(microN, V)), 0.0, 1.0);
    float NdotL = dot(microN, L);
    float wrapDiff = clamp((abs(NdotL) * 0.72 + max(0.0, NdotL) * 0.28 + 0.26) / 1.26, 0.0, 1.0);

    // Dual-color Shot Silk blend (warp vs weft yarn pigments shifted by view angle)
    float viewWarpMix = clamp(warpDominant * 0.65 + (1.0 - NdotV) * 0.35, 0.0, 1.0);
    vec3 albedo = mix(uWarpColor, uWeftColor, viewWarpMix);

    // Physical Wet-Fabric Optics (water film TIR darkening, lower roughness, higher sheer)
    float wetness = clamp(texture2D(uWetnessTex, vUv).r, 0.0, 1.0);
    vec3 wetAlbedo = pow(max(albedo, vec3(0.001)), vec3(1.0 + 0.85 * wetness)) * (1.0 - 0.30 * wetness);
    float wetRim = smoothstep(0.04, 0.22, wetness) * (1.0 - smoothstep(0.22, 0.52, wetness));
    albedo = mix(albedo, wetAlbedo, wetness) * (1.0 - wetRim * 0.14);

    float effRoughness = mix(uRoughness, 0.08, wetness * 0.85);
    float effSheen = uSheen * (1.0 - 0.72 * wetness);
    float effSheer = mix(uSheer, min(0.94, uSheer + 0.42), wetness * 0.82);

    // Subtle hem border trim near cloth perimeter
    float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float hemBand = 1.0 - smoothstep(0.012, 0.028, edgeDist);
    albedo = mix(albedo, mix(uWarpColor, vec3(1.0), 0.35), hemBand * 0.35);

    // 2. Dual-Axis Anisotropic Silk Specular (Warp + Weft filaments + wet gloss boost)
    float specU = fiberSpecular(Tu, V, L, effRoughness);
    float specV = fiberSpecular(Tv, V, L, min(0.95, effRoughness * 1.18));
    vec3 silkSpec = (specU * mix(vec3(1.0), uWarpColor, 0.35) + specV * mix(vec3(1.0), uWeftColor, 0.45))
      * uKeyLightColor * uKeyLightIntensity * (0.72 + 0.55 * wetness);

    // 3. Charlie Sheen Velvet Grazing Lobe
    vec3 H = normalize(L + V + vec3(1e-6));
    float NdotH = clamp(abs(dot(microN, H)), 0.0, 1.0);
    float fresnel = pow(1.0 - NdotV, 3.2);
    float sheenD = charlieSheen(mix(0.32, 0.78, effRoughness), NdotH);
    vec3 sheenTint = mix(uWeftColor, vec3(1.0), 0.48);
    vec3 velvetSheen = sheenTint * (sheenD * 0.22 * uKeyLightIntensity + fresnel * 0.62 * uRimIntensity) * effSheen;

    // 4. Organza Thin-Film Iridescence
    vec3 irid = organzaIridescence(NdotV, dot(Tu, V));
    vec3 iridGlow = irid * (0.18 + 0.82 * pow(1.0 - NdotV, 1.6)) * uIridescence * (0.55 + 0.25 * wetness);

    // 5. Backlight Subsurface Transmission through woven threads
    float backKey = pow(clamp(dot(V, -L + microN * 0.35), 0.0, 1.0), 2.8);
    float backRim = pow(clamp(dot(V, -Lrim + microN * 0.4), 0.0, 1.0), 2.2);
    vec3 transLight = (backKey * uKeyLightColor * uKeyLightIntensity * 0.55 + backRim * uRimLightColor * uRimIntensity * 0.75)
      * mix(albedo, vec3(1.0), 0.25) * (0.28 + 0.72 * effSheer);

    // 6. Hemisphere Environment Fill
    vec3 baseSky = mix(uWarpColor, vec3(0.9, 0.94, 1.0), 0.6);
    vec3 baseGnd = uWeftColor * 0.38;
    vec3 skyCol = mix(baseSky, uEnvSkyColor, uEnvTintStrength);
    vec3 gndCol = mix(baseGnd, uEnvGroundColor, uEnvTintStrength);
    vec3 hemi = mix(gndCol, skyCol, microN.y * 0.5 + 0.5) * uAmbientIntensity;

    // Optical yarn micro-porosity: frontal sheer transparency that turns opaque & luminous at grazing folds
    float yarnCoverage = clamp(max(warpThread, weftThread) * 0.65 + 0.22 + hemBand * 0.5, 0.0, 1.0);
    float sheerOpacity = clamp(1.0 - effSheer * (1.0 - yarnCoverage * 0.45) * pow(NdotV, 1.28), 0.14, 1.0);

    // Wet water-film specular reflection glint
    float wetGlint = pow(NdotH, 160.0) * wetness * uKeyLightIntensity * 0.65;

    vec3 directDiff = albedo * mix(vec3(1.0), uKeyLightColor, 0.55) * uKeyLightIntensity * wrapDiff;
    vec3 finalColor = directDiff + silkSpec + velvetSheen + iridGlow + transLight + albedo * hemi + uKeyLightColor * wetGlint;

    // Grazing rim brightening for realistic organza silhouettes
    finalColor += mix(uWarpColor, uRimLightColor, 0.5) * fresnel * effSheer * 0.42;

    gl_FragColor = vec4(finalColor, sheerOpacity);
  }
`;
