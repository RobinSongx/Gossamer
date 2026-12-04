// Gossamer Jelly / Purin Translucent Gelatin Optical Shaders
// Features: Beer-Lambert Internal Thickness Absorption + Backlit Subsurface Scattering
//           + 2-Layer Parallax Suspended Micro-Bubbles + Wet Clearcoat + Drip Caramel Sauce Crown

export const JELLY_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aRestPos;

  varying vec3 vRestPos;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vRestPos = aRestPos;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const JELLY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBodyColor;
  uniform vec3 uCoreColor;
  uniform vec3 uCaramelColor;
  uniform float uCaramelAmount;
  uniform float uTranslucency;
  uniform float uBubbles;
  uniform float uGlossiness;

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

  varying vec3 vRestPos;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  // Procedural tiny suspended air micro-bubbles inside the translucent gelatin volume
  float suspendedBubbles(vec3 p) {
    vec3 cell = floor(p);
    vec3 f = fract(p);
    float rnd = hash31(cell);
    if (rnd < 0.62) return 0.0;
    vec3 center = vec3(
      hash31(cell + 1.3),
      hash31(cell + 5.7),
      hash31(cell + 9.1)
    ) * 0.56 + 0.22;
    float r = mix(0.06, 0.16, fract(rnd * 17.3));
    float d = length(f - center);
    float rim = smoothstep(r, r * 0.65, d) * (0.45 + 0.55 * smoothstep(r * 0.2, r * 0.85, d));
    return rim;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uKeyLightDir);
    vec3 Lrim = normalize(uRimLightDir);

    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.035 + 0.965 * pow(1.0 - NdotV, 3.8);

    // 1. Optical Thickness & Beer-Lambert Internal Gelatin Absorption
    // Thin regions (ears, arms, grazing silhouette) glow lighter; thick belly core deepens
    float radialCore = clamp(1.0 - length(vRestPos.xz) * 0.45, 0.2, 1.0);
    float optDepth = (0.35 + 0.85 * NdotV) * radialCore;
    vec3 absorbTint = mix(uBodyColor, uCoreColor, clamp(optDepth * 0.85, 0.0, 1.0));

    // 2. Wrap Diffuse + Juicy Backlit Subsurface Scattering (SSS)
    float NdotL = dot(N, L);
    float wrapDiff = clamp((NdotL + 0.55) / 1.55, 0.0, 1.0);
    float backKey = pow(clamp(dot(V, -L + N * 0.48), 0.0, 1.0), 2.8);
    float backRim = pow(clamp(dot(V, -Lrim + N * 0.50), 0.0, 1.0), 2.2);
    float thinEdge = 1.0 - NdotV * 0.65;
    vec3 sssGlow = (
      backKey * uKeyLightColor * uKeyLightIntensity * 0.95 +
      backRim * uRimLightColor * uRimIntensity * 0.85
    ) * mix(uBodyColor, uCoreColor, 0.45) * thinEdge * (0.35 + 0.85 * uTranslucency);

    // 3. 2-Layer Parallax Suspended Micro-Bubbles inside Gelatin Volume
    vec3 refrDir = refract(-V, N, 1.0 / 1.38);
    float bub1 = suspendedBubbles((vRestPos + refrDir * 0.16) * 5.2);
    float bub2 = suspendedBubbles((vRestPos + refrDir * 0.34) * 8.4 + vec3(4.1, 1.7, 2.3));
    float bubbleSparkle = clamp(bub1 * 0.75 + bub2 * 0.55, 0.0, 1.0) * uBubbles * (0.35 + 0.65 * uTranslucency);
    vec3 bubbleCol = mix(vec3(1.0), uKeyLightColor, 0.35) * bubbleSparkle * 0.85;

    // 4. Glossy Drip Caramel Sauce Crown (Purin glaze flowing over head & ears)
    float dripAngle = atan(vRestPos.z, vRestPos.x);
    float dripWave =
      sin(dripAngle * 5.0 + 0.6) * 0.13 +
      cos(dripAngle * 9.0 - 0.8) * 0.07 +
      sin(dripAngle * 13.0) * 0.035;
    float sauceLine = mix(1.05, 0.34, uCaramelAmount) + dripWave;
    float caramelMask = smoothstep(sauceLine - 0.06, sauceLine + 0.05, vRestPos.y) * smoothstep(0.02, 0.15, uCaramelAmount);

    // Caramel glaze is rich glossy translucent amber near its drip lip, deeper espresso on top
    float caramelDepth = smoothstep(sauceLine, sauceLine + 0.45, vRestPos.y);
    vec3 caramelCol = mix(uCaramelColor * 1.65, uCaramelColor * 0.72, caramelDepth);

    // 5. Environment Sky/Ground Reflection + Wet Clearcoat Specular
    vec3 R = reflect(-V, N);
    vec3 skyCol = mix(vec3(0.86, 0.92, 1.0), uEnvSkyColor, max(0.35, uEnvTintStrength));
    vec3 gndCol = mix(uCoreColor * 0.45, uEnvGroundColor, max(0.35, uEnvTintStrength));
    vec3 envRefl = mix(gndCol, skyCol, smoothstep(-0.3, 0.7, R.y));

    vec3 H1 = normalize(L + V);
    vec3 H2 = normalize(Lrim + V);
    float shininess = mix(42.0, 260.0, uGlossiness);
    float specKey = pow(max(0.0, dot(N, H1)), shininess) * (1.2 + 1.4 * uGlossiness) * uKeyLightIntensity;
    float specSoft = pow(max(0.0, dot(N, H1)), 22.0) * 0.22 * uKeyLightIntensity;
    float specRim = pow(max(0.0, dot(N, H2)), 85.0) * 0.75 * uRimIntensity;

    // Combine Gelatin Core + Caramel Glaze + Clearcoat
    vec3 baseLit = absorbTint * (wrapDiff * uKeyLightColor * uKeyLightIntensity * 0.78 + mix(gndCol, skyCol, N.y * 0.5 + 0.5) * uAmbientIntensity * 0.72);
    vec3 jellyColor = baseLit + sssGlow + bubbleCol;
    vec3 shadedSurface = mix(jellyColor, caramelCol * (0.45 + 0.75 * wrapDiff * uKeyLightIntensity), caramelMask);

    vec3 finalColor =
      shadedSurface +
      envRefl * fresnel * (0.42 + 0.48 * uGlossiness) +
      uKeyLightColor * (specKey + specSoft) * (1.0 + caramelMask * 0.35) +
      uRimLightColor * specRim;

    // Juicy translucent gelatin opacity: clearer in thin slime, richer in purin/caramel
    float baseAlpha = mix(0.95, 0.58, uTranslucency);
    float alpha = clamp(baseAlpha + fresnel * 0.36 + caramelMask * 0.26 + clamp(specKey * 0.35, 0.0, 0.35), 0.52, 0.98);

    gl_FragColor = vec4(finalColor, alpha);
  }
`;
