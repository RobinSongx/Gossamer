// Gossamer Fluid Mode B — GPU Refracted Area-Ratio Caustics + Basin Floor + Shallow Water Surface

export const CAUSTICS_VERTEX_SHADER = /* glsl */ `
  uniform sampler2D uHeightTex;
  uniform vec2 uTexelSize;
  uniform vec3 uKeyLightDir;

  varying vec3 vOldPos;
  varying vec3 vNewPos;

  void main() {
    float hL = texture2D(uHeightTex, vec2(max(0.0, uv.x - uTexelSize.x), uv.y)).r;
    float hR = texture2D(uHeightTex, vec2(min(1.0, uv.x + uTexelSize.x), uv.y)).r;
    float hB = texture2D(uHeightTex, vec2(uv.x, max(0.0, uv.y - uTexelSize.y))).r;
    float hT = texture2D(uHeightTex, vec2(uv.x, min(1.0, uv.y + uTexelSize.y))).r;

    vec3 N = normalize(vec3((hL - hR) * 2.2, 1.0, (hT - hB) * 2.2));
    vec3 L = normalize(vec3(uKeyLightDir.x, max(0.45, abs(uKeyLightDir.y)), uKeyLightDir.z));

    // Project both unperturbed and Snell-refracted light rays onto the pool floor plane
    // (Note: PlaneGeometry rotated -PI/2 maps +uv.y to -world.z)
    vec3 refracted = refract(-L, N, 0.75);
    vec3 flatRefr = refract(-L, vec3(0.0, 1.0, 0.0), 0.75);

    float depth = 0.24;
    vec2 oldXZ = (uv - 0.5) * 2.0 + vec2(flatRefr.x, -flatRefr.z) * (depth / max(0.25, -flatRefr.y));
    vec2 newXZ = (uv - 0.5) * 2.0 + vec2(refracted.x, -refracted.z) * (depth / max(0.25, -refracted.y));

    vOldPos = vec3(oldXZ.x, 0.0, oldXZ.y);
    vNewPos = vec3(newXZ.x, 0.0, newXZ.y);

    gl_Position = vec4(newXZ, 0.0, 1.0);
  }
`;

export const CAUSTICS_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vOldPos;
  varying vec3 vNewPos;

  void main() {
    float oldArea = length(cross(dFdx(vOldPos), dFdy(vOldPos)));
    float newArea = length(cross(dFdx(vNewPos), dFdy(vNewPos)));
    float intensity = clamp(oldArea / max(1e-6, newArea), 0.0, 4.5) * 0.24;
    gl_FragColor = vec4(vec3(intensity), 1.0);
  }
`;

export const BASIN_FLOOR_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const BASIN_FLOOR_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uCausticsTex;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform float uCausticIntensity;
  uniform vec3 uKeyLightColor;
  uniform float uKeyLightIntensity;
  uniform float uMochiActive;
  uniform vec2 uMochiUV;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 19.19);
    return fract(p.x * p.y);
  }

  void main() {
    // Procedural luminous ceramic mosaic pool tiles with subtle pebble speckle
    vec2 tileGrid = vUv * 22.0;
    vec2 tileId = floor(tileGrid);
    vec2 tileF = fract(tileGrid);
    float grout = smoothstep(0.0, 0.055, tileF.x) * smoothstep(1.0, 0.945, tileF.x)
                * smoothstep(0.0, 0.055, tileF.y) * smoothstep(1.0, 0.945, tileF.y);
    float tileVar = 0.91 + 0.14 * hash21(tileId);
    vec3 ceramicBase = mix(vec3(0.66, 0.72, 0.76), vec3(0.84, 0.90, 0.94), tileVar);
    ceramicBase = mix(vec3(0.42, 0.49, 0.55), ceramicBase, grout);

    // Chromatic-dispersed GPU caustics sampling
    float cR = texture2D(uCausticsTex, vUv + vec2(0.0028, 0.0012)).r;
    float cG = texture2D(uCausticsTex, vUv).r;
    float cB = texture2D(uCausticsTex, vUv - vec2(0.0028, 0.0012)).r;
    vec3 caustics = vec3(cR, cG, cB) * uCausticIntensity * uKeyLightColor * uKeyLightIntensity;

    // Underwater Beer-Lambert ambient tint & basin edge AO
    float edgeDist = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0;
    float basinAO = 1.0 - smoothstep(0.76, 1.0, edgeDist) * 0.42;

    float mochiShadow = 1.0;
    if (uMochiActive > 0.5) {
      float dm = length(vUv - uMochiUV);
      mochiShadow = 1.0 - 0.45 * exp(-dm * dm * 125.0);
    }

    vec3 waterTint = mix(uDeepColor, uShallowColor, 0.52);
    vec3 color = (ceramicBase * waterTint * (0.55 + 0.45 * uKeyLightIntensity) + caustics * 0.85) * basinAO * mochiShadow;
    gl_FragColor = vec4(color, 1.0);
  }
`;

export const WATER_SURFACE_VERTEX_SHADER = /* glsl */ `
  uniform sampler2D uHeightTex;
  uniform vec2 uTexelSize;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vHeight;
  varying float vFoam;

  void main() {
    vUv = uv;
    vec4 hData = texture2D(uHeightTex, uv);
    float h = hData.r;
    vHeight = h;
    vFoam = hData.b;

    float hL = texture2D(uHeightTex, vec2(max(0.0, uv.x - uTexelSize.x), uv.y)).r;
    float hR = texture2D(uHeightTex, vec2(min(1.0, uv.x + uTexelSize.x), uv.y)).r;
    float hB = texture2D(uHeightTex, vec2(uv.x, max(0.0, uv.y - uTexelSize.y))).r;
    float hT = texture2D(uHeightTex, vec2(uv.x, min(1.0, uv.y + uTexelSize.y))).r;

    vec3 displaced = position + vec3(0.0, h * 0.36, 0.0);
    vec3 localN = normalize(vec3((hL - hR) * 2.8, 1.0, (hT - hB) * 2.8));

    vec4 wp = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * localN);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const WATER_SURFACE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uCausticsTex;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform float uCausticIntensity;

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
  varying float vHeight;
  varying float vFoam;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uKeyLightDir);
    vec3 Lrim = normalize(uRimLightDir);

    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 4.2);

    // Refracted caustic shimmer seen through the surface
    vec2 refrUv = clamp(vUv + N.xz * 0.045, 0.005, 0.995);
    float cR = texture2D(uCausticsTex, refrUv + vec2(0.0022, 0.0)).r;
    float cG = texture2D(uCausticsTex, refrUv).r;
    float cB = texture2D(uCausticsTex, refrUv - vec2(0.0022, 0.0)).r;
    vec3 refrCaustic = vec3(cR, cG, cB) * uCausticIntensity * uKeyLightColor * 0.42;

    // Beer-Lambert depth absorption along refracted path
    float pathLen = (0.48 + vHeight * 0.25) / max(0.32, NdotV);
    vec3 absorb = exp(-vec3(0.45, 0.16, 0.08) * pathLen * 1.4);
    vec3 bodyColor = mix(uDeepColor, uShallowColor, clamp(absorb.r * 0.8 + 0.15, 0.0, 1.0)) + refrCaustic;

    // Environment reflection along R
    vec3 R = reflect(-V, N);
    vec3 skyCol = mix(vec3(0.76, 0.89, 1.0), uEnvSkyColor, max(0.35, uEnvTintStrength));
    vec3 gndCol = mix(uDeepColor * 0.4, uEnvGroundColor, max(0.35, uEnvTintStrength));
    vec3 envRefl = mix(gndCol, skyCol, smoothstep(-0.25, 0.72, R.y));

    // Specular glints from key & rim lights
    vec3 H1 = normalize(L + V);
    vec3 H2 = normalize(Lrim + V);
    float specKey = pow(max(0.0, dot(N, H1)), 260.0) * uKeyLightIntensity * 2.1;
    float specRim = pow(max(0.0, dot(N, H2)), 80.0) * uRimIntensity * 0.65;

    // Wave crest foam highlights
    vec3 foamCol = mix(vec3(0.92, 0.98, 1.0), uKeyLightColor, 0.3);
    vec3 surfaceColor = mix(bodyColor, envRefl, clamp(fresnel * 0.85, 0.08, 0.88))
      + uKeyLightColor * specKey + uRimLightColor * specRim;
    surfaceColor = mix(surfaceColor, foamCol, clamp(vFoam * 0.58, 0.0, 0.65));

    float alpha = clamp(0.42 + fresnel * 0.52 + vFoam * 0.25 + clamp(specKey, 0.0, 0.4), 0.42, 0.94);
    gl_FragColor = vec4(surfaceColor, alpha);
  }
`;
