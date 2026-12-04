// Zero-GC CPU TypedArray Surface-Tension Rain Drops Solver (inspired by oimo.io/works/drops)
// Supports contact-angle hysteresis pinning, volume-conserving merging, micro-trail shedding,
// fog-wipe trail tracking, and live 3D Tilt Gravity projection.

export const MAX_MAIN_DROPS = 220;
export const MAX_TRAIL_DROPS = 560;
export const MAX_TOTAL_DROPS = MAX_MAIN_DROPS + MAX_TRAIL_DROPS;
export const FOG_RES = 128;

export function computeMergedRadius(r1, r2, maxRadius = 0.145) {
  return Math.min(maxRadius, Math.cbrt(r1 * r1 * r1 + r2 * r2 * r2));
}

export function createDropsSolver(seed = 4219) {
  let prng = seed >>> 0;
  const rand = () => {
    prng = (prng * 1664525 + 1013904223) >>> 0;
    return prng / 4294967296;
  };

  // Flat Structure-of-Arrays (Zero-GC per frame)
  const x = new Float32Array(MAX_TOTAL_DROPS);
  const y = new Float32Array(MAX_TOTAL_DROPS);
  const vx = new Float32Array(MAX_TOTAL_DROPS);
  const vy = new Float32Array(MAX_TOTAL_DROPS);
  const rad = new Float32Array(MAX_TOTAL_DROPS);
  const wobbleAmp = new Float32Array(MAX_TOTAL_DROPS);
  const wobblePhase = new Float32Array(MAX_TOTAL_DROPS);
  const trailDist = new Float32Array(MAX_MAIN_DROPS);
  const alive = new Uint8Array(MAX_TOTAL_DROPS);

  // Packed GPU instance attribute buffers (4 floats per drop)
  const instancePosRad = new Float32Array(MAX_TOTAL_DROPS * 4);
  const instanceVelPhase = new Float32Array(MAX_TOTAL_DROPS * 4);

  // 128x128 condensation fog mask (255 = frosted mist, 0 = crystal clear wiped glass)
  const fogData = new Uint8Array(FOG_RES * FOG_RES * 4);
  let fogDirty = true;

  let trailCursor = 0;
  let rainAccum = 0.0;

  function fillFog(level = 195) {
    for (let i = 0; i < FOG_RES * FOG_RES; i++) {
      fogData[i * 4] = level;
      fogData[i * 4 + 1] = level;
      fogData[i * 4 + 2] = level;
      fogData[i * 4 + 3] = 255;
    }
    fogDirty = true;
  }

  function clearFogAt(nx, ny, radiusNorm, clearAmount = 220) {
    const u = nx * 0.5 + 0.5;
    const v = ny * 0.5 + 0.5;
    const rPx = Math.max(1.2, radiusNorm * 0.5 * FOG_RES * 1.35);
    const cx = u * FOG_RES;
    const cy = v * FOG_RES;
    const minX = Math.max(0, Math.floor(cx - rPx));
    const maxX = Math.min(FOG_RES - 1, Math.ceil(cx + rPx));
    const minY = Math.max(0, Math.floor(cy - rPx));
    const maxY = Math.min(FOG_RES - 1, Math.ceil(cy + rPx));

    for (let py = minY; py <= maxY; py++) {
      const dy = py + 0.5 - cy;
      for (let px = minX; px <= maxX; px++) {
        const dx = px + 0.5 - cx;
        const d = Math.hypot(dx, dy);
        if (d > rPx) continue;
        const falloff = 1.0 - d / rPx;
        const idx = (py * FOG_RES + px) * 4;
        const cur = fogData[idx];
        const next = Math.max(0, Math.round(cur - clearAmount * falloff));
        if (next !== cur) {
          fogData[idx] = next;
          fogData[idx + 1] = next;
          fogData[idx + 2] = next;
          fogDirty = true;
        }
      }
    }
  }

  function spawnMainDrop(nx, ny, radius) {
    for (let i = 0; i < MAX_MAIN_DROPS; i++) {
      if (!alive[i]) {
        alive[i] = 1;
        x[i] = nx;
        y[i] = ny;
        vx[i] = 0;
        vy[i] = 0;
        rad[i] = radius;
        wobbleAmp[i] = 0.28;
        wobblePhase[i] = rand() * Math.PI * 2.0;
        trailDist[i] = 0;
        clearFogAt(nx, ny, radius, 160);
        return i;
      }
    }
    return -1;
  }

  function spawnTrailBead(nx, ny, radius) {
    const idx = MAX_MAIN_DROPS + trailCursor;
    trailCursor = (trailCursor + 1) % MAX_TRAIL_DROPS;
    alive[idx] = 1;
    x[idx] = nx;
    y[idx] = ny;
    vx[idx] = 0;
    vy[idx] = 0;
    rad[idx] = radius;
    wobbleAmp[idx] = 0.15;
    wobblePhase[idx] = rand() * Math.PI * 2.0;
    return idx;
  }

  function reset() {
    alive.fill(0);
    fillFog(185);
    // Seed an inviting glass pane full of pinned mist drops & several heavy sliding beads
    for (let i = 0; i < 110; i++) {
      const rx = (rand() - 0.5) * 1.88;
      const ry = (rand() - 0.5) * 1.84;
      const r = i < 16 ? 0.048 + rand() * 0.036 : 0.015 + rand() * 0.03;
      spawnMainDrop(rx, ry, r);
    }
    packInstanceBuffers();
  }

  function interactAt(nx, ny, dvx, dvy, wipeOnly = false) {
    clearFogAt(nx, ny, wipeOnly ? 0.14 : 0.095, wipeOnly ? 255 : 200);
    if (wipeOnly) {
      // Push drops out of wiped finger path
      for (let i = 0; i < MAX_TOTAL_DROPS; i++) {
        if (!alive[i]) continue;
        const dx = x[i] - nx;
        const dy = y[i] - ny;
        const d = Math.hypot(dx, dy);
        if (d < 0.15) {
          if (i >= MAX_MAIN_DROPS) {
            alive[i] = 0;
          } else {
            const inv = 1.0 / Math.max(0.01, d);
            vx[i] += (dx * inv * 0.55 + dvx * 0.35);
            vy[i] += (dy * inv * 0.55 + dvy * 0.35);
            wobbleAmp[i] = Math.min(1.0, wobbleAmp[i] + 0.5);
          }
        }
      }
      return;
    }

    // Nudge existing nearby drops or add a fresh droplet along finger stroke
    let hitExisting = false;
    for (let i = 0; i < MAX_MAIN_DROPS; i++) {
      if (!alive[i]) continue;
      const d = Math.hypot(x[i] - nx, y[i] - ny);
      if (d < Math.max(0.11, rad[i] * 2.1)) {
        vx[i] += dvx * 0.65;
        vy[i] += dvy * 0.65;
        rad[i] = computeMergedRadius(rad[i], 0.022);
        wobbleAmp[i] = Math.min(1.0, wobbleAmp[i] + 0.45);
        hitExisting = true;
      }
    }
    if (!hitExisting) {
      spawnMainDrop(nx, ny, 0.042 + rand() * 0.024);
    }
  }

  function packInstanceBuffers() {
    for (let i = 0; i < MAX_TOTAL_DROPS; i++) {
      const i4 = i * 4;
      if (!alive[i]) {
        instancePosRad[i4] = 0;
        instancePosRad[i4 + 1] = -99;
        instancePosRad[i4 + 2] = 0;
        instancePosRad[i4 + 3] = 0;
        instanceVelPhase[i4] = 0;
        instanceVelPhase[i4 + 1] = 0;
        instanceVelPhase[i4 + 2] = 0;
        instanceVelPhase[i4 + 3] = 0;
      } else {
        instancePosRad[i4] = x[i];
        instancePosRad[i4 + 1] = y[i];
        instancePosRad[i4 + 2] = rad[i];
        instancePosRad[i4 + 3] = wobbleAmp[i];

        instanceVelPhase[i4] = vx[i];
        instanceVelPhase[i4 + 1] = vy[i];
        instanceVelPhase[i4 + 2] = wobblePhase[i];
        instanceVelPhase[i4 + 3] = i < MAX_MAIN_DROPS ? 1.0 : 0.0;
      }
    }
  }

  function step({ dt, rainRate = 1.0, gravityX = 0.0, gravityY = -1.0, fogCondense = true }) {
    const safeDt = Math.min(Math.max(dt, 0.002), 0.033);

    // 1. Drizzle spawning (grows pinned beads until they break hysteresis and slide)
    if (rainRate > 0.01) {
      rainAccum += safeDt * rainRate * 24.0;
      while (rainAccum >= 1.0) {
        rainAccum -= 1.0;
        const rx = (rand() - 0.5) * 1.9;
        const ry = (rand() - 0.5) * 1.88;
        spawnMainDrop(rx, ry, 0.017 + rand() * 0.026);
      }
    }

    // Gentle uniform condensation fog recovery
    if (fogCondense && rand() < 0.25) {
      for (let i = 0; i < FOG_RES * FOG_RES; i++) {
        const idx = i * 4;
        if (fogData[idx] < 192) {
          const nv = fogData[idx] + 1;
          fogData[idx] = nv;
          fogData[idx + 1] = nv;
          fogData[idx + 2] = nv;
        }
      }
      fogDirty = true;
    }

    const pinRadius = 0.044;
    const gMag = Math.hypot(gravityX, gravityY) || 1.0;
    const gx = gravityX / gMag;
    const gy = gravityY / gMag;

    // 2. Integrate surface-tension motion & hysteresis pinning for main drops
    for (let i = 0; i < MAX_MAIN_DROPS; i++) {
      if (!alive[i]) continue;

      wobblePhase[i] += safeDt * 18.0;
      wobbleAmp[i] *= Math.exp(-safeDt * 4.5);

      const r = rad[i];
      const speed = Math.hypot(vx[i], vy[i]);

      if (r > pinRadius || speed > 0.04) {
        const excess = Math.max(0.0, (r - pinRadius * 0.78) / pinRadius);
        const accel = 1.65 * Math.min(2.6, excess);

        // Micro surface-roughness meander perpendicular to gravity
        const meander = Math.sin(y[i] * 17.0 + x[i] * 11.0 + i * 1.7) * 0.35;
        vx[i] += (gx * accel - gy * meander * accel * 0.45) * safeDt;
        vy[i] += (gy * accel + gx * meander * accel * 0.45) * safeDt;

        // Viscous shear drag on glass
        const drag = Math.exp(-safeDt * (2.6 + 0.09 / Math.max(0.015, r)));
        vx[i] *= drag;
        vy[i] *= drag;

        const dx = vx[i] * safeDt;
        const dy = vy[i] * safeDt;
        x[i] += dx;
        y[i] += dy;

        const moved = Math.hypot(dx, dy);
        if (moved > 0.0005) {
          clearFogAt(x[i], y[i], r, 235);
          trailDist[i] += moved;
          // Shed micro-trail bead & conserve volume
          if (trailDist[i] > r * 1.55 && r > 0.032) {
            trailDist[i] = 0;
            const rTrail = Math.max(0.008, r * (0.20 + rand() * 0.08));
            const volRemain = Math.max(0.00001, r * r * r - rTrail * rTrail * rTrail);
            rad[i] = Math.cbrt(volRemain);
            spawnTrailBead(
              x[i] - (dx / moved) * r * 0.85 + (rand() - 0.5) * 0.008,
              y[i] - (dy / moved) * r * 0.85 + (rand() - 0.5) * 0.008,
              rTrail
            );
          }
        }
      } else {
        vx[i] *= 0.8;
        vy[i] *= 0.8;
      }

      // Despawn drops sliding off glass boundary
      if (y[i] < -1.08 || y[i] > 1.08 || x[i] < -1.08 || x[i] > 1.08) {
        alive[i] = 0;
      }
    }

    // 3. Pairwise Volume-Conserving Merging (Main vs Main & Main swallowing Trail beads)
    for (let i = 0; i < MAX_MAIN_DROPS; i++) {
      if (!alive[i]) continue;
      for (let j = i + 1; j < MAX_TOTAL_DROPS; j++) {
        if (!alive[j]) continue;
        const dx = x[j] - x[i];
        const dy = y[j] - y[i];
        const minDist = (rad[i] + rad[j]) * 0.88;
        if (dx * dx + dy * dy < minDist * minDist) {
          const v1 = rad[i] * rad[i] * rad[i];
          const v2 = rad[j] * rad[j] * rad[j];
          const vSum = v1 + v2;
          const keepIdx = j < MAX_MAIN_DROPS && v2 > v1 ? j : i;
          const killIdx = keepIdx === i ? j : i;

          x[keepIdx] = (x[i] * v1 + x[j] * v2) / vSum;
          y[keepIdx] = (y[i] * v1 + y[j] * v2) / vSum;
          vx[keepIdx] = (vx[i] * v1 + vx[j] * v2) / vSum;
          vy[keepIdx] = (vy[i] * v1 + vy[j] * v2) / vSum;
          rad[keepIdx] = computeMergedRadius(rad[i], rad[j]);
          wobbleAmp[keepIdx] = Math.min(1.0, wobbleAmp[keepIdx] + 0.65);
          alive[killIdx] = 0;
          clearFogAt(x[keepIdx], y[keepIdx], rad[keepIdx], 240);
          if (killIdx === i) break;
        }
      }
    }

    packInstanceBuffers();
  }

  reset();

  return {
    instancePosRad,
    instanceVelPhase,
    fogData,
    consumeFogDirty() {
      const was = fogDirty;
      fogDirty = false;
      return was;
    },
    getStats() {
      let count = 0;
      let totalVol = 0;
      for (let i = 0; i < MAX_TOTAL_DROPS; i++) {
        if (alive[i]) {
          count++;
          totalVol += rad[i] * rad[i] * rad[i];
        }
      }
      return { count, totalVol };
    },
    interactAt,
    reset,
    step
  };
}
