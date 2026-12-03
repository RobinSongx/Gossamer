import * as THREE from 'three';
import {
  DIRT_VERTEX_SHADER,
  DIRT_FRAGMENT_SHADER,
  GRASS_VERTEX_SHADER,
  GRASS_FRAGMENT_SHADER
} from './grassShaders.js';
import { GRASS_PRESETS } from './grassPresets.js';
import { createPRNG } from '../../core/mathUtils.js';

const PATCH_SIZE = 11.5;
const MAX_BLADE_COUNT = 100000;
const LITE_BLADE_COUNT = 45000;
const MAP_RES = 256;

function evaluateTerrainHeight(x, z) {
  const r2 = (x * x + z * z) / (PATCH_SIZE * PATCH_SIZE * 0.25);
  const mound = Math.max(0.0, 1.0 - r2 * 0.35) * 0.22;
  const hills =
    Math.sin(x * 0.45 + 0.4) * Math.cos(z * 0.42 - 0.3) * 0.18 +
    Math.sin(x * 0.95 - z * 0.8) * 0.06;
  const clods =
    Math.sin(x * 2.4 + Math.cos(z * 2.1)) * 0.025 +
    Math.cos(z * 3.8 - Math.sin(x * 3.3)) * 0.014 +
    Math.sin(x * 7.5 + z * 6.8) * 0.006;
  return mound + hills + clods;
}

function createSeamlessSoilTextures(glRenderer, size = 512) {
  const heightMap = new Float32Array(size * size);
  const albedoData = new Uint8Array(size * size * 4);
  const normalData = new Uint8Array(size * size * 4);

  function tileHash(ix, iy, period) {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    let n = (wx * 374761393 + wy * 668265263 + period * 1442695041) | 0;
    n = ((n ^ (n >> 13)) * 1274126177) | 0;
    return ((n ^ (n >> 16)) >>> 0) / 4294967296;
  }

  function tileNoise(u, v, period) {
    const x = u * period;
    const y = v * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3.0 - 2.0 * fx);
    const sy = fy * fy * (3.0 - 2.0 * fy);

    const n00 = tileHash(ix, iy, period);
    const n10 = tileHash(ix + 1, iy, period);
    const n01 = tileHash(ix, iy + 1, period);
    const n11 = tileHash(ix + 1, iy + 1, period);

    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const crumb =
        tileNoise(u, v, 8) * 0.26 +
        tileNoise(u, v, 16) * 0.24 +
        tileNoise(u, v, 32) * 0.22 +
        tileNoise(u, v, 64) * 0.16 +
        tileNoise(u, v, 128) * 0.08 +
        tileHash(x, y, size) * 0.04;

      heightMap[y * size + x] = crumb;
      const h = Math.max(0.0, Math.min(1.0, (crumb - 0.18) / 0.64));
      const organicPatch = tileNoise(u + 0.31, v + 0.17, 12);
      const fineGrain = tileHash(x, y, size);

      const rBase = 44 + h * 54 + (organicPatch - 0.5) * 18 + (fineGrain - 0.5) * 14;
      const gBase = 30 + h * 37 + (organicPatch - 0.5) * 12 + (fineGrain - 0.5) * 10;
      const bBase = 20 + h * 24 + (organicPatch - 0.5) * 8 + (fineGrain - 0.5) * 8;
      const ao = Math.max(0.45, Math.min(1.0, 0.52 + h * 0.55));

      const idx = (y * size + x) * 4;
      albedoData[idx] = Math.max(0, Math.min(255, Math.round(rBase)));
      albedoData[idx + 1] = Math.max(0, Math.min(255, Math.round(gBase)));
      albedoData[idx + 2] = Math.max(0, Math.min(255, Math.round(bBase)));
      albedoData[idx + 3] = Math.round(ao * 255);
    }
  }

  const bumpScale = 5.5;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      let nx = (heightMap[y * size + xm] - heightMap[y * size + xp]) * bumpScale;
      let ny = (heightMap[ym * size + x] - heightMap[yp * size + x]) * bumpScale;
      let nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1.0;
      nx /= len;
      ny /= len;
      nz /= len;
      const roughness = Math.max(0.55, Math.min(0.95, 0.9 - heightMap[y * size + x] * 0.25));
      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round(roughness * 255);
      normalData[idx + 3] = 255;
    }
  }

  const maxAniso = glRenderer.capabilities.getMaxAnisotropy();
  const makeTex = (buf) => {
    const tex = new THREE.DataTexture(buf, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    return tex;
  };
  return { albedoTex: makeTex(albedoData), normalTex: makeTex(normalData) };
}

function createGrassBladeTemplate(segments = 14) {
  const positions = [];
  const indices = [];
  for (let s = 0; s <= segments; s++) {
    const h = s / segments;
    positions.push(-1.0, h, 0.0);
    positions.push(1.0, h, 0.0);
  }
  for (let s = 0; s < segments; s++) {
    const r0 = s * 2;
    const r1 = r0 + 2;
    indices.push(r0, r0 + 1, r1);
    indices.push(r0 + 1, r1 + 1, r1);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  return geom;
}

export function createGrassSimulation({ renderer, lightingBus, initialGpuHigh }) {
  const state = {
    ...GRASS_PRESETS[0],
    brushMode: 'grow',
    brushRadius: 1.2,
    brushStrength: 0.55,
    brushSoftness: 0.65,
    gpuHigh: Boolean(initialGpuHigh)
  };

  const root = new THREE.Group();
  root.name = 'SimGrassRoot';
  root.visible = false;

  const dioramaGroup = new THREE.Group();
  root.add(dioramaGroup);

  const growthData = new Uint8Array(MAP_RES * MAP_RES * 4);
  function resetGrowthMap(fillValue = 0) {
    for (let i = 0; i < MAP_RES * MAP_RES; i++) {
      const idx = i * 4;
      growthData[idx] = fillValue;
      growthData[idx + 1] = 128;
      growthData[idx + 2] = 128;
      growthData[idx + 3] = (i * 73) & 255;
    }
  }

  function stampBrushAtUV(u, v, radiusMeters, strength, softness, mode, strokeDirX, strokeDirZ) {
    const radiusUV = radiusMeters / PATCH_SIZE;
    const minX = Math.max(0, Math.floor((u - radiusUV) * MAP_RES));
    const maxX = Math.min(MAP_RES - 1, Math.ceil((u + radiusUV) * MAP_RES));
    const minY = Math.max(0, Math.floor((v - radiusUV) * MAP_RES));
    const maxY = Math.min(MAP_RES - 1, Math.ceil((v + radiusUV) * MAP_RES));
    const innerR = radiusUV * (1.0 - softness * 0.82);

    for (let py = minY; py <= maxY; py++) {
      const dv = (py + 0.5) / MAP_RES - v;
      for (let px = minX; px <= maxX; px++) {
        const du = (px + 0.5) / MAP_RES - u;
        const dist = Math.sqrt(du * du + dv * dv);
        if (dist > radiusUV) continue;
        let falloff = 1.0;
        if (dist > innerR && radiusUV > innerR) {
          const t = (dist - innerR) / (radiusUV - innerR);
          falloff = 1.0 - t * t * (3.0 - 2.0 * t);
        }
        const idx = (py * MAP_RES + px) * 4;
        const delta = falloff * strength;

        if (mode === 'grow') {
          growthData[idx] = Math.round(Math.min(1.0, growthData[idx] / 255.0 + delta * 0.42) * 255);
        } else if (mode === 'erase') {
          growthData[idx] = Math.round(Math.max(0.0, growthData[idx] / 255.0 - delta * 0.55) * 255);
        }

        if (mode === 'grow' || mode === 'comb') {
          const combBlend = Math.min(1.0, delta * (mode === 'comb' ? 0.65 : 0.25));
          const curCX = (growthData[idx + 1] / 255.0) * 2.0 - 1.0;
          const curCZ = (growthData[idx + 2] / 255.0) * 2.0 - 1.0;
          const nextCX = Math.max(-1.0, Math.min(1.0, curCX * (1.0 - combBlend) + strokeDirX * combBlend));
          const nextCZ = Math.max(-1.0, Math.min(1.0, curCZ * (1.0 - combBlend) + strokeDirZ * combBlend));
          growthData[idx + 1] = Math.round((nextCX * 0.5 + 0.5) * 255);
          growthData[idx + 2] = Math.round((nextCZ * 0.5 + 0.5) * 255);
        }
      }
    }
  }

  resetGrowthMap(0);
  stampBrushAtUV(0.5, 0.5, 1.85, 1.0, 0.75, 'grow', 0.2, 0.1);
  stampBrushAtUV(0.38, 0.45, 1.15, 0.9, 0.7, 'grow', -0.15, 0.2);

  const growthTexture = new THREE.DataTexture(growthData, MAP_RES, MAP_RES, THREE.RGBAFormat, THREE.UnsignedByteType);
  growthTexture.wrapS = THREE.ClampToEdgeWrapping;
  growthTexture.wrapT = THREE.ClampToEdgeWrapping;
  growthTexture.minFilter = THREE.LinearFilter;
  growthTexture.magFilter = THREE.LinearFilter;
  growthTexture.needsUpdate = true;

  const { albedoTex: soilAlbedoTex, normalTex: soilNormalTex } = createSeamlessSoilTextures(renderer, 512);

  const dirtGeo = new THREE.PlaneGeometry(PATCH_SIZE, PATCH_SIZE, 128, 128);
  dirtGeo.rotateX(-Math.PI / 2);
  const dPos = dirtGeo.attributes.position;
  for (let i = 0; i < dPos.count; i++) {
    dPos.setY(i, evaluateTerrainHeight(dPos.getX(i), dPos.getZ(i)));
  }
  dirtGeo.computeVertexNormals();

  const bus = lightingBus.uniforms;
  const sharedUniforms = {
    uGrowthMap: { value: growthTexture },
    uSoilAlbedoTex: { value: soilAlbedoTex },
    uSoilNormalTex: { value: soilNormalTex },
    uBladeHeight: { value: state.bladeHeight },
    uBladeDensity: { value: state.bladeDensity },
    uBladeBend: { value: state.bladeBend },
    uBaseColor: { value: new THREE.Color(state.baseColor) },
    uTipColor: { value: new THREE.Color(state.tipColor) },
    uRoughness: { value: state.roughness },
    uSpecular: { value: state.specular },
    uSunDir: bus.uKeyLightDir,
    uSunColor: bus.uKeyLightColor,
    uSunIntensity: bus.uKeyLightIntensity,
    uRimIntensity: bus.uRimIntensity,
    uTime: bus.uTime,
    uWindStrength: bus.uWindStrength,
    uBrushUV: { value: new THREE.Vector2(0.5, 0.5) },
    uBrushRadiusUV: { value: state.brushRadius / PATCH_SIZE },
    uBrushSoftness: { value: state.brushSoftness },
    uBrushActive: { value: 0.0 },
    uBrushColor: { value: new THREE.Color('#4ade80') }
  };

  const dirtMaterial = new THREE.ShaderMaterial({
    vertexShader: DIRT_VERTEX_SHADER,
    fragmentShader: DIRT_FRAGMENT_SHADER,
    uniforms: sharedUniforms
  });
  const dirtMesh = new THREE.Mesh(dirtGeo, dirtMaterial);
  dirtMesh.name = 'SculptedDirtPatch';
  dioramaGroup.add(dirtMesh);

  const subsoilMesh = new THREE.Mesh(
    new THREE.BoxGeometry(PATCH_SIZE + 0.06, 0.28, PATCH_SIZE + 0.06),
    new THREE.MeshStandardMaterial({ color: '#3d281a', roughness: 0.92 })
  );
  subsoilMesh.position.y = -0.14;
  dioramaGroup.add(subsoilMesh);

  const basePedestal = new THREE.Mesh(
    new THREE.BoxGeometry(PATCH_SIZE + 0.22, 0.36, PATCH_SIZE + 0.22),
    new THREE.MeshStandardMaterial({ color: '#1b140e', roughness: 0.95 })
  );
  basePedestal.position.y = -0.44;
  dioramaGroup.add(basePedestal);

  const templateGeo = createGrassBladeTemplate(14);
  const grassGeometry = new THREE.InstancedBufferGeometry();
  grassGeometry.index = templateGeo.index;
  grassGeometry.attributes.position = templateGeo.attributes.position;

  const rootPosArray = new Float32Array(MAX_BLADE_COUNT * 3);
  const rootUVArray = new Float32Array(MAX_BLADE_COUNT * 2);
  const bladeSeedArray = new Float32Array(MAX_BLADE_COUNT);
  const yawAngleArray = new Float32Array(MAX_BLADE_COUNT);

  const nextRand = createPRNG(987654321);
  const usableSpan = PATCH_SIZE - 0.44;
  for (let i = 0; i < MAX_BLADE_COUNT; i++) {
    const rx = (nextRand() - 0.5) * usableSpan;
    const rz = (nextRand() - 0.5) * usableSpan;
    const ry = evaluateTerrainHeight(rx, rz);
    rootPosArray[i * 3] = rx;
    rootPosArray[i * 3 + 1] = ry;
    rootPosArray[i * 3 + 2] = rz;
    rootUVArray[i * 2] = rx / PATCH_SIZE + 0.5;
    rootUVArray[i * 2 + 1] = 0.5 - rz / PATCH_SIZE;
    bladeSeedArray[i] = i / MAX_BLADE_COUNT;
    yawAngleArray[i] = nextRand() * Math.PI * 2.0;
  }

  grassGeometry.setAttribute('aRootPos', new THREE.InstancedBufferAttribute(rootPosArray, 3));
  grassGeometry.setAttribute('aRootUV', new THREE.InstancedBufferAttribute(rootUVArray, 2));
  grassGeometry.setAttribute('aBladeSeed', new THREE.InstancedBufferAttribute(bladeSeedArray, 1));
  grassGeometry.setAttribute('aYawAngle', new THREE.InstancedBufferAttribute(yawAngleArray, 1));

  function updateBladeCount() {
    const cap = state.gpuHigh ? MAX_BLADE_COUNT : LITE_BLADE_COUNT;
    grassGeometry.instanceCount = Math.floor(cap * state.bladeDensity);
  }
  updateBladeCount();

  const grassMaterial = new THREE.ShaderMaterial({
    vertexShader: GRASS_VERTEX_SHADER,
    fragmentShader: GRASS_FRAGMENT_SHADER,
    uniforms: sharedUniforms,
    side: THREE.DoubleSide
  });
  const grassMesh = new THREE.Mesh(grassGeometry, grassMaterial);
  grassMesh.name = 'GPUInstancedGrass100k';
  grassMesh.frustumCulled = false;
  dioramaGroup.add(grassMesh);

  const currentBrushUV = new THREE.Vector2(0.5, 0.5);
  const prevBrushUV = new THREE.Vector2(0.5, 0.5);
  let isHoveringDirt = false;
  let isPaintingStroke = false;

  function applyInterpolatedStroke(fromUV, toUV) {
    const dxWorld = (toUV.x - fromUV.x) * PATCH_SIZE;
    const dzWorld = -(toUV.y - fromUV.y) * PATCH_SIZE;
    const worldDist = Math.hypot(dxWorld, dzWorld);
    const strokeDirX = worldDist > 0.002 ? dxWorld / worldDist : 0.15;
    const strokeDirZ = worldDist > 0.002 ? dzWorld / worldDist : 0.05;

    const stepSizeUV = Math.max(0.004, (state.brushRadius / PATCH_SIZE) * 0.22);
    const uvDist = fromUV.distanceTo(toUV);
    const steps = Math.max(1, Math.ceil(uvDist / stepSizeUV));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      stampBrushAtUV(
        fromUV.x + (toUV.x - fromUV.x) * t,
        fromUV.y + (toUV.y - fromUV.y) * t,
        state.brushRadius,
        state.brushStrength * (1.0 / Math.sqrt(steps)),
        state.brushSoftness,
        state.brushMode,
        strokeDirX,
        strokeDirZ
      );
    }
    growthTexture.needsUpdate = true;
  }

  const uiSchema = [
    {
      title: 'Meadow Presets',
      items: [{ type: 'presets', presets: GRASS_PRESETS }]
    },
    {
      title: 'Paint Brush',
      items: [
        {
          type: 'segmented',
          key: 'brushMode',
          compact: true,
          options: [
            { value: 'grow', label: 'Grow' },
            { value: 'erase', label: 'Mow / Cut' },
            { value: 'comb', label: 'Comb' }
          ]
        },
        {
          type: 'slider',
          key: 'brushRadius',
          label: 'Brush Radius',
          min: 0.25,
          max: 3.2,
          step: 0.05,
          format: (v) => `${Number(v).toFixed(2)} m`
        },
        {
          type: 'slider',
          key: 'brushStrength',
          label: 'Growth Flow Rate',
          min: 0.08,
          max: 1.0,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'slider',
          key: 'brushSoftness',
          label: 'Edge Softness',
          min: 0.1,
          max: 1.0,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'actions',
          actions: [
            { action: 'clearDirt', label: 'Clear Dirt' },
            { action: 'fillMeadow', label: 'Fill Meadow' }
          ]
        }
      ]
    },
    {
      title: 'Grass Blades & Shading',
      items: [
        {
          type: 'slider',
          key: 'bladeHeight',
          label: 'Blade Height',
          min: 0.15,
          max: 1.2,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)} cm`
        },
        {
          type: 'slider',
          key: 'bladeDensity',
          label: 'Blade Density',
          min: 0.15,
          max: 1.0,
          step: 0.01,
          format: (v, s) =>
            `${Math.round(v * 100)}% (${Math.round(v * (s.gpuHigh ? 100 : 45))}k)`
        },
        {
          type: 'slider',
          key: 'bladeBend',
          label: 'Blade Arch / Droop',
          min: 0.0,
          max: 1.0,
          step: 0.02,
          format: (v) => `${Math.round(v * 100)}%`
        },
        {
          type: 'colorPair',
          colors: [
            { key: 'baseColor', label: 'Root Color', fallback: '#14532d' },
            { key: 'tipColor', label: 'Tip Color', fallback: '#86efac' }
          ]
        },
        {
          type: 'slider',
          key: 'roughness',
          label: 'Roughness',
          min: 0.06,
          max: 0.95,
          step: 0.01,
          format: (v) => Number(v).toFixed(2)
        },
        {
          type: 'slider',
          key: 'specular',
          label: 'Specular Sheen',
          min: 0.0,
          max: 2.0,
          step: 0.02,
          format: (v) => Number(v).toFixed(2)
        }
      ]
    }
  ];

  function applyEnvironment(envId) {
    const isDesk = envId === 'highrise';
    const isAR = envId === 'ar';
    if (isDesk) {
      dioramaGroup.scale.setScalar(0.11);
      dioramaGroup.position.set(-0.14, -0.87, 0.32);
    } else if (isAR) {
      dioramaGroup.scale.setScalar(0.16);
      dioramaGroup.position.set(0.0, -0.85, 0.0);
    } else {
      dioramaGroup.scale.setScalar(1.0);
      dioramaGroup.position.set(0.0, -0.35, 0.0);
    }
  }

  function getCameraFraming(envId, isMobile, aspect) {
    const mobileZoomOut = isMobile ? Math.max(1.3, Math.min(1.85, 0.8 / Math.max(0.42, aspect))) : 1.0;
    if (envId === 'highrise') {
      return {
        target: [-0.14, -0.84, 0.32],
        position: [-0.14, -0.1, 2.0 * mobileZoomOut],
        minDistance: 0.8,
        maxDistance: 5.5 * mobileZoomOut
      };
    }
    if (envId === 'ar') {
      return {
        target: [0.0, -0.8, 0.0],
        position: [0.0, 1.4, 4.6 * mobileZoomOut],
        minDistance: 1.4,
        maxDistance: 12.0 * mobileZoomOut
      };
    }
    return {
      target: [0.0, -0.2, 0.0],
      position: [0.0, 6.4 * mobileZoomOut, 9.6 * mobileZoomOut],
      minDistance: 2.8,
      maxDistance: 24.0 * mobileZoomOut
    };
  }

  function onParamChange(key, value) {
    switch (key) {
      case 'brushMode':
        sharedUniforms.uBrushColor.value.set(
          value === 'grow' ? '#4ade80' : value === 'erase' ? '#fb7185' : '#38bdf8'
        );
        break;
      case 'brushRadius':
        sharedUniforms.uBrushRadiusUV.value = value / PATCH_SIZE;
        break;
      case 'brushSoftness':
        sharedUniforms.uBrushSoftness.value = value;
        break;
      case 'bladeHeight':
        sharedUniforms.uBladeHeight.value = value;
        break;
      case 'bladeDensity':
        sharedUniforms.uBladeDensity.value = value;
        updateBladeCount();
        break;
      case 'bladeBend':
        sharedUniforms.uBladeBend.value = value;
        break;
      case 'baseColor':
        sharedUniforms.uBaseColor.value.set(value);
        break;
      case 'tipColor':
        sharedUniforms.uTipColor.value.set(value);
        break;
      case 'roughness':
        sharedUniforms.uRoughness.value = value;
        break;
      case 'specular':
        sharedUniforms.uSpecular.value = value;
        break;
      case 'clearDirt':
        resetGrowthMap(0);
        growthTexture.needsUpdate = true;
        break;
      case 'fillMeadow':
        resetGrowthMap(235);
        growthTexture.needsUpdate = true;
        break;
      default:
        break;
    }
  }

  function onPointerMove({ raycaster, container }) {
    const hits = raycaster.intersectObject(dirtMesh, false);
    if (hits.length > 0 && hits[0].uv) {
      prevBrushUV.copy(currentBrushUV);
      currentBrushUV.copy(hits[0].uv);
      sharedUniforms.uBrushUV.value.copy(currentBrushUV);
      sharedUniforms.uBrushActive.value = 1.0;
      isHoveringDirt = true;
      container.style.cursor = 'crosshair';
      if (isPaintingStroke) {
        applyInterpolatedStroke(prevBrushUV, currentBrushUV);
      }
      return true;
    }
    isHoveringDirt = false;
    sharedUniforms.uBrushActive.value = 0.0;
    container.style.cursor = 'grab';
    return false;
  }

  function onPointerDown({ event }) {
    if (event.button === 0 && !event.shiftKey && !event.altKey && !event.metaKey && isHoveringDirt) {
      isPaintingStroke = true;
      prevBrushUV.copy(currentBrushUV);
      applyInterpolatedStroke(currentBrushUV, currentBrushUV);
      return true;
    }
    return false;
  }

  function onPointerUp() {
    isPaintingStroke = false;
  }

  function update(dt) {
    if (isPaintingStroke && isHoveringDirt) {
      stampBrushAtUV(
        currentBrushUV.x,
        currentBrushUV.y,
        state.brushRadius,
        state.brushStrength * dt * 2.4,
        state.brushSoftness,
        state.brushMode,
        0.15,
        0.08
      );
      growthTexture.needsUpdate = true;
    }
  }

  return {
    id: 'grass',
    label: 'Grass',
    panelTitle: 'GPU Grass Painter',
    accentColor: '#4ade80',
    root,
    state,
    uiSchema,
    mount() {
      root.visible = true;
    },
    unmount() {
      root.visible = false;
      isPaintingStroke = false;
      isHoveringDirt = false;
      sharedUniforms.uBrushActive.value = 0.0;
    },
    applyEnvironment,
    getCameraFraming,
    getHintText: () =>
      'Left-drag on dirt to paint, mow, or comb grass · Hold Shift + drag (or drag outside) to orbit',
    onParamChange,
    setHighPhysicsMode(enabled) {
      state.gpuHigh = Boolean(enabled);
      updateBladeCount();
      return state.gpuHigh;
    },
    setRecordMode(isRecord) {
      const cap = state.gpuHigh ? MAX_BLADE_COUNT : LITE_BLADE_COUNT;
      grassGeometry.instanceCount = Math.floor(cap * (isRecord ? 0.55 : state.bladeDensity));
    },
    onPointerMove,
    onPointerDown,
    onPointerUp,
    update,
    getShadowProxy: () => ({
      x: dioramaGroup.position.x,
      y: dioramaGroup.position.y,
      z: dioramaGroup.position.z,
      scaleX: 0.25,
      scaleY: 0.25,
      rotY: 0,
      rotZ: 0,
      shadowStrength: 0.0,
      showStudioShadow: false
    }),
    dispose() {
      growthTexture.dispose();
      soilAlbedoTex.dispose();
      soilNormalTex.dispose();
      dirtGeo.dispose();
      dirtMaterial.dispose();
      grassGeometry.dispose();
      grassMaterial.dispose();
    }
  };
}
