import * as THREE from 'three';

/**
 * Global Gyroscope & Keyboard Tilt Gravity Sensor (Zero-GC).
 * Outputs a smoothed normalized 3D gravity vector defaulting to (0, -1, 0).
 * - Mobile: uses DeviceOrientationEvent (with iOS 13+ requestPermission flow).
 * - Desktop: when Tilt Mode is active, Arrow keys tilt gravity smoothly up to ±55°.
 */
export function createGravitySensor() {
  const current = new THREE.Vector3(0, -1, 0);
  const target = new THREE.Vector3(0, -1, 0);

  let enabled = false;
  let hasHardwareSensor = false;
  let keyTiltX = 0.0;
  let keyTiltZ = 0.0;
  const pressedKeys = new Set();

  function onDeviceOrientation(e) {
    if (!enabled) return;
    if (e.gamma === null && e.beta === null) return;
    hasHardwareSensor = true;

    // Map portrait/landscape tilt angles into intuitive 3D gravity direction
    const gammaRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(e.gamma || 0, -65, 65));
    const betaOffset = THREE.MathUtils.clamp((e.beta || 45) - 45, -55, 55);
    const betaRad = THREE.MathUtils.degToRad(betaOffset);

    const gx = Math.sin(gammaRad) * 0.95;
    const gz = Math.sin(betaRad) * 0.72;
    const gy = -Math.sqrt(Math.max(0.18, 1.0 - Math.min(0.82, gx * gx + gz * gz)));
    target.set(gx, gy, gz).normalize();
  }

  function onKeyDown(e) {
    if (!enabled) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      pressedKeys.add(e.key);
    }
  }

  function onKeyUp(e) {
    pressedKeys.delete(e.key);
  }

  window.addEventListener('deviceorientation', onDeviceOrientation, true);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  async function setEnabled(next) {
    const want = Boolean(next);
    if (want && typeof window.DeviceOrientationEvent !== 'undefined') {
      const DOE = window.DeviceOrientationEvent;
      if (typeof DOE.requestPermission === 'function') {
        try {
          const perm = await DOE.requestPermission();
          if (perm !== 'granted') {
            // Fall back smoothly to keyboard tilt mode if sensor permission denied
            hasHardwareSensor = false;
          }
        } catch (_err) {
          hasHardwareSensor = false;
        }
      }
    }
    enabled = want;
    if (!enabled) {
      pressedKeys.clear();
      keyTiltX = 0.0;
      keyTiltZ = 0.0;
      target.set(0, -1, 0);
    }
    return enabled;
  }

  function update(dt) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    if (enabled && !hasHardwareSensor) {
      const targetKX =
        (pressedKeys.has('ArrowRight') ? 1 : 0) - (pressedKeys.has('ArrowLeft') ? 1 : 0);
      const targetKZ =
        (pressedKeys.has('ArrowDown') ? 1 : 0) - (pressedKeys.has('ArrowUp') ? 1 : 0);

      keyTiltX += (targetKX * 0.78 - keyTiltX) * Math.min(1.0, safeDt * 6.5);
      keyTiltZ += (targetKZ * 0.65 - keyTiltZ) * Math.min(1.0, safeDt * 6.5);

      const gy = -Math.sqrt(Math.max(0.22, 1.0 - Math.min(0.78, keyTiltX * keyTiltX + keyTiltZ * keyTiltZ)));
      target.set(keyTiltX, gy, keyTiltZ).normalize();
    }

    const alpha = Math.min(1.0, safeDt * 9.0);
    current.lerp(target, alpha).normalize();
    return current;
  }

  return {
    gravityDir: current,
    setEnabled,
    isEnabled: () => enabled,
    hasHardwareSensor: () => hasHardwareSensor,
    update,
    dispose() {
      window.removeEventListener('deviceorientation', onDeviceOrientation, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    }
  };
}
