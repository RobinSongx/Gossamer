import * as THREE from 'three';

/**
 * Shared Lighting & Environment Uniform Bus consumed by all Gossamer simulation modules
 * (Fur, Cloth, Fluid, Grass) and updated centrally by EnvironmentManager & Lighting controls.
 */
export function createLightingBus(initial = {}) {
  const uniforms = {
    uKeyLightDir: { value: new THREE.Vector3(0.6, 0.8, 0.7).normalize() },
    uKeyLightColor: { value: new THREE.Color(initial.keyColor || '#fff7ed') },
    uKeyLightIntensity: { value: initial.lightIntensity ?? 1.35 },
    uRimLightDir: { value: new THREE.Vector3(-0.6, 0.4, -0.85).normalize() },
    uRimLightColor: { value: new THREE.Color(initial.rimColor || '#c4b5fd') },
    uRimIntensity: { value: initial.rimIntensity ?? 1.35 },
    uAmbientIntensity: { value: initial.ambientIntensity ?? 0.62 },
    uEnvSkyColor: { value: new THREE.Color(initial.envSkyColor || '#f5d0fe') },
    uEnvGroundColor: { value: new THREE.Color(initial.envGroundColor || '#1e1b4b') },
    uEnvTintStrength: { value: initial.envTintStrength ?? 0.0 },
    uTime: { value: 0.0 },
    uWindStrength: { value: initial.windStrength ?? 0.95 },
    uFurLength: { value: initial.furLength ?? 0.31 },
    uGravityDir: { value: new THREE.Vector3(0, -1, 0) }
  };

  function syncFromLightingState({ keyLight, rimLight }, lightingState) {
    const angle = lightingState.lightAngle ?? -74;
    const rad = (angle * Math.PI) / 180.0;
    const lx = Math.sin(rad) * 2.8;
    const ly = 2.1;
    const lz = Math.cos(rad) * 2.8;

    if (keyLight) {
      keyLight.position.set(lx, ly, lz);
      keyLight.intensity = (lightingState.lightIntensity ?? 1.35) * 1.35;
      if (lightingState.keyColor) {
        keyLight.color.set(lightingState.keyColor);
      }
    }
    if (rimLight) {
      rimLight.intensity = (lightingState.rimIntensity ?? 1.35) * 1.15;
    }

    if (lightingState.keyColor) {
      uniforms.uKeyLightColor.value.set(lightingState.keyColor);
    }
    uniforms.uKeyLightDir.value.set(lx, ly, lz).normalize();
    uniforms.uKeyLightIntensity.value = lightingState.lightIntensity ?? 1.35;
    uniforms.uRimIntensity.value = lightingState.rimIntensity ?? 1.35;
    if (lightingState.windStrength !== undefined) {
      uniforms.uWindStrength.value = lightingState.windStrength;
    }
  }

  return {
    uniforms,
    syncFromLightingState
  };
}
