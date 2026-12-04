// Zero-GC 3D Embedded Volumetric Cage Softbody Solver (XPBD Lattice + Oriented Shape Matching)
// Pure JS (no Three.js dependency) so physics stability can be unit-tested directly in Node.
// Drives Mochi-Puff's sculpted mesh and facial features via fast trilinear cage skinning.

export const CAGE_N = 5;
export const NODE_COUNT = CAGE_N * CAGE_N * CAGE_N; // 125 volumetric cage nodes

const MIN_X = -1.46;
const MAX_X = 1.46;
const MIN_Y = -0.96;
const MAX_Y = 1.48;
const MIN_Z = -1.24;
const MAX_Z = 1.24;

function nodeIdx(ix, iy, iz) {
  return (iz * CAGE_N + iy) * CAGE_N + ix;
}

/**
 * Extracts closest proper rotation matrix R from a 3x3 deformation matrix A
 * via fast iterative quaternion polar decomposition (Müller et al., 2016).
 */
function extractRotationMatrix(A, q, outR) {
  let qx = q[0];
  let qy = q[1];
  let qz = q[2];
  let qw = q[3];

  for (let iter = 0; iter < 5; iter++) {
    // Convert current unit quaternion to 3x3 rotation matrix R (column-major columns r0, r1, r2)
    const xx = qx * qx;
    const yy = qy * qy;
    const zz = qz * qz;
    const xy = qx * qy;
    const xz = qx * qz;
    const yz = qy * qz;
    const wx = qw * qx;
    const wy = qw * qy;
    const wz = qw * qz;

    const r00 = 1 - 2 * (yy + zz);
    const r10 = 2 * (xy + wz);
    const r20 = 2 * (xz - wy);

    const r01 = 2 * (xy - wz);
    const r11 = 1 - 2 * (xx + zz);
    const r21 = 2 * (yz + wx);

    const r02 = 2 * (xz + wy);
    const r12 = 2 * (yz - wx);
    const r22 = 1 - 2 * (xx + yy);

    // Cross product sum: r_c x a_c
    const cx =
      (r10 * A[2] - r20 * A[1]) +
      (r11 * A[5] - r21 * A[4]) +
      (r12 * A[8] - r22 * A[7]);
    const cy =
      (r20 * A[0] - r00 * A[2]) +
      (r21 * A[3] - r01 * A[5]) +
      (r22 * A[6] - r02 * A[8]);
    const cz =
      (r00 * A[1] - r10 * A[0]) +
      (r01 * A[4] - r11 * A[3]) +
      (r02 * A[7] - r12 * A[6]);

    const dotRA =
      r00 * A[0] + r10 * A[1] + r20 * A[2] +
      r01 * A[3] + r11 * A[4] + r21 * A[5] +
      r02 * A[6] + r12 * A[7] + r22 * A[8];

    const denom = Math.abs(dotRA) + 1e-6;
    const ox = cx / denom;
    const oy = cy / denom;
    const oz = cz / denom;
    const oLen = Math.hypot(ox, oy, oz);
    if (oLen < 1e-6) break;

    const halfAngle = 0.5 * Math.min(oLen, 1.2);
    const s = Math.sin(halfAngle) / oLen;
    const dqx = ox * s;
    const dqy = oy * s;
    const dqz = oz * s;
    const dqw = Math.cos(halfAngle);

    // q = dq * q
    const nqx = dqw * qx + dqx * qw + dqy * qz - dqz * qy;
    const nqy = dqw * qy - dqx * qz + dqy * qw + dqz * qx;
    const nqz = dqw * qz + dqx * qy - dqy * qx + dqz * qw;
    const nqw = dqw * qw - dqx * qx - dqy * qy - dqz * qz;
    const qLen = Math.hypot(nqx, nqy, nqz, nqw) || 1.0;
    qx = nqx / qLen;
    qy = nqy / qLen;
    qz = nqz / qLen;
    qw = nqw / qLen;
  }

  q[0] = qx;
  q[1] = qy;
  q[2] = qz;
  q[3] = qw;

  const xx = qx * qx;
  const yy = qy * qy;
  const zz = qz * qz;
  const xy = qx * qy;
  const xz = qx * qz;
  const yz = qy * qz;
  const wx = qw * qx;
  const wy = qw * qy;
  const wz = qw * qz;

  // Column-major 3x3
  outR[0] = 1 - 2 * (yy + zz);
  outR[1] = 2 * (xy + wz);
  outR[2] = 2 * (xz - wy);
  outR[3] = 2 * (xy - wz);
  outR[4] = 1 - 2 * (xx + zz);
  outR[5] = 2 * (yz + wx);
  outR[6] = 2 * (xz + wy);
  outR[7] = 2 * (yz - wx);
  outR[8] = 1 - 2 * (xx + yy);
}

export function createJellySolver() {
  const restPos = new Float32Array(NODE_COUNT * 3);
  const restRel = new Float32Array(NODE_COUNT * 3); // q_i = x_i^0 - c_0
  const pos = new Float32Array(NODE_COUNT * 3);
  const prevPos = new Float32Array(NODE_COUNT * 3);
  const vel = new Float32Array(NODE_COUNT * 3);

  // Build uniform 5x5x5 cage coordinates and rest center of mass
  let c0x = 0;
  let c0y = 0;
  let c0z = 0;
  for (let iz = 0; iz < CAGE_N; iz++) {
    const tz = iz / (CAGE_N - 1);
    const z = MIN_Z + (MAX_Z - MIN_Z) * tz;
    for (let iy = 0; iy < CAGE_N; iy++) {
      const ty = iy / (CAGE_N - 1);
      const y = MIN_Y + (MAX_Y - MIN_Y) * ty;
      for (let ix = 0; ix < CAGE_N; ix++) {
        const tx = ix / (CAGE_N - 1);
        const x = MIN_X + (MAX_X - MIN_X) * tx;
        const idx = nodeIdx(ix, iy, iz) * 3;
        restPos[idx] = x;
        restPos[idx + 1] = y;
        restPos[idx + 2] = z;
        c0x += x;
        c0y += y;
        c0z += z;
      }
    }
  }
  c0x /= NODE_COUNT;
  c0y /= NODE_COUNT;
  c0z /= NODE_COUNT;

  for (let i = 0; i < NODE_COUNT; i++) {
    restRel[i * 3] = restPos[i * 3] - c0x;
    restRel[i * 3 + 1] = restPos[i * 3 + 1] - c0y;
    restRel[i * 3 + 2] = restPos[i * 3 + 2] - c0z;
  }

  // Build structural + shear lattice distance constraints for traveling jelly waves
  const edgeA = [];
  const edgeB = [];
  const edgeRest = [];
  const offsets = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 1, 0],
    [1, -1, 0],
    [1, 0, 1],
    [1, 0, -1],
    [0, 1, 1],
    [0, 1, -1]
  ];
  for (let iz = 0; iz < CAGE_N; iz++) {
    for (let iy = 0; iy < CAGE_N; iy++) {
      for (let ix = 0; ix < CAGE_N; ix++) {
        const a = nodeIdx(ix, iy, iz);
        for (const [dx, dy, dz] of offsets) {
          const jx = ix + dx;
          const jy = iy + dy;
          const jz = iz + dz;
          if (jx < 0 || jx >= CAGE_N || jy < 0 || jy >= CAGE_N || jz < 0 || jz >= CAGE_N) continue;
          const b = nodeIdx(jx, jy, jz);
          const rx = restPos[b * 3] - restPos[a * 3];
          const ry = restPos[b * 3 + 1] - restPos[a * 3 + 1];
          const rz = restPos[b * 3 + 2] - restPos[a * 3 + 2];
          edgeA.push(a);
          edgeB.push(b);
          edgeRest.push(Math.hypot(rx, ry, rz));
        }
      }
    }
  }
  const edgeCount = edgeA.length;
  const edgeAInt = new Uint16Array(edgeA);
  const edgeBInt = new Uint16Array(edgeB);
  const edgeRestF = new Float32Array(edgeRest);

  const covA = new Float32Array(9);
  const rotR = new Float32Array(9);
  const rotQ = new Float32Array([0, 0, 0, 1]);

  let isGrabbing = false;
  const grabWeights = new Float32Array(NODE_COUNT);
  const grabTarget = new Float32Array(3);
  const floorY = -0.932;

  function reset(liftY = 0.0) {
    for (let i = 0; i < NODE_COUNT; i++) {
      const i3 = i * 3;
      pos[i3] = restPos[i3];
      pos[i3 + 1] = restPos[i3 + 1] + liftY;
      pos[i3 + 2] = restPos[i3 + 2];
      prevPos[i3] = pos[i3];
      prevPos[i3 + 1] = pos[i3 + 1];
      prevPos[i3 + 2] = pos[i3 + 2];
      vel[i3] = 0;
      vel[i3 + 1] = 0;
      vel[i3 + 2] = 0;
    }
    rotQ[0] = 0;
    rotQ[1] = 0;
    rotQ[2] = 0;
    rotQ[3] = 1;
    isGrabbing = false;
  }

  function applyImpulseAt(px, py, pz, ix, iy, iz, radius = 0.95) {
    for (let i = 0; i < NODE_COUNT; i++) {
      const i3 = i * 3;
      const d = Math.hypot(pos[i3] - px, pos[i3 + 1] - py, pos[i3 + 2] - pz);
      if (d < radius) {
        const w = (1.0 - d / radius) ** 1.5;
        vel[i3] += ix * w;
        vel[i3 + 1] += iy * w;
        vel[i3 + 2] += iz * w;
      }
    }
  }

  function triggerDrop(height = 1.65) {
    reset(height);
    // Slight playful spin & squash anticipation
    for (let i = 0; i < NODE_COUNT; i++) {
      const i3 = i * 3;
      vel[i3] = (restRel[i3 + 1]) * 0.45;
      vel[i3 + 1] = -0.6;
      vel[i3 + 2] = (restRel[i3]) * 0.25;
    }
  }

  function triggerSlap(px, py, pz) {
    // Classic Japanese pudding slap: inward dent + lateral jiggle impulse!
    const dirX = px >= 0 ? -1.0 : 1.0;
    applyImpulseAt(px, py, pz, dirX * 5.2, -2.4, -3.4, 1.35);
    // Counter-jiggle at crown so ears wobble wildly
    for (let i = 0; i < NODE_COUNT; i++) {
      const i3 = i * 3;
      if (restPos[i3 + 1] > 0.35) {
        vel[i3] += dirX * 2.6;
        vel[i3 + 1] += 2.2;
      }
    }
  }

  function startGrab(px, py, pz) {
    isGrabbing = true;
    grabTarget[0] = px;
    grabTarget[1] = py;
    grabTarget[2] = pz;
    let maxW = 0;
    for (let i = 0; i < NODE_COUNT; i++) {
      const i3 = i * 3;
      const d = Math.hypot(pos[i3] - px, pos[i3 + 1] - py, pos[i3 + 2] - pz);
      const w = d < 0.92 ? (1.0 - d / 0.92) ** 1.6 : 0.0;
      grabWeights[i] = w;
      if (w > maxW) maxW = w;
    }
    if (maxW < 0.05) {
      // Grab closest node if user clicked slightly off-cage
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < NODE_COUNT; i++) {
        const i3 = i * 3;
        const d = Math.hypot(pos[i3] - px, pos[i3 + 1] - py, pos[i3 + 2] - pz);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      grabWeights[best] = 1.0;
    }
  }

  function moveGrab(px, py, pz) {
    grabTarget[0] = px;
    grabTarget[1] = py;
    grabTarget[2] = pz;
  }

  function endGrab() {
    isGrabbing = false;
  }

  function step({
    dt,
    gravityX = 0.0,
    gravityY = -1.0,
    gravityZ = 0.0,
    stiffness = 0.42,
    damping = 0.97,
    bounciness = 0.65,
    substeps = 3
  }) {
    const safeDt = Math.min(Math.max(dt, 0.002), 0.032);
    const subDt = safeDt / substeps;
    const gScale = 9.2;
    const dampStep = Math.pow(damping, 60.0 * subDt);
    const shapeAlpha = 0.14 + stiffness * 0.42;
    const edgeAlpha = 0.18 + stiffness * 0.36;

    for (let s = 0; s < substeps; s++) {
      // 1. External gravity + grab stretch + gentle breathing pulse
      for (let i = 0; i < NODE_COUNT; i++) {
        const i3 = i * 3;
        prevPos[i3] = pos[i3];
        prevPos[i3 + 1] = pos[i3 + 1];
        prevPos[i3 + 2] = pos[i3 + 2];

        vel[i3] += gravityX * gScale * subDt;
        vel[i3 + 1] += gravityY * gScale * subDt;
        vel[i3 + 2] += gravityZ * gScale * subDt;

        if (isGrabbing && grabWeights[i] > 0.001) {
          const w = grabWeights[i];
          const pullK = 52.0 * w;
          vel[i3] += (grabTarget[0] - pos[i3]) * pullK * subDt;
          vel[i3 + 1] += (grabTarget[1] - pos[i3 + 1]) * pullK * subDt;
          vel[i3 + 2] += (grabTarget[2] - pos[i3 + 2]) * pullK * subDt;
          vel[i3] *= 1.0 - 0.14 * w;
          vel[i3 + 1] *= 1.0 - 0.14 * w;
          vel[i3 + 2] *= 1.0 - 0.14 * w;
        }

        // Gentle spring return toward stage center X/Z so tilted jelly stays centered on dessert plate
        vel[i3] -= pos[i3] * 1.15 * subDt;
        vel[i3 + 2] -= pos[i3 + 2] * 1.15 * subDt;

        vel[i3] *= dampStep;
        vel[i3 + 1] *= dampStep;
        vel[i3 + 2] *= dampStep;

        // Clamp speed for absolute numerical stability
        const spd = Math.hypot(vel[i3], vel[i3 + 1], vel[i3 + 2]);
        if (spd > 14.0) {
          const sc = 14.0 / spd;
          vel[i3] *= sc;
          vel[i3 + 1] *= sc;
          vel[i3 + 2] *= sc;
        }

        pos[i3] += vel[i3] * subDt;
        pos[i3 + 1] += vel[i3 + 1] * subDt;
        pos[i3 + 2] += vel[i3 + 2] * subDt;
      }

      // 2. Local lattice structural & shear constraints (propagates juicy gelatin waves)
      for (let e = 0; e < edgeCount; e++) {
        const a3 = edgeAInt[e] * 3;
        const b3 = edgeBInt[e] * 3;
        const dx = pos[b3] - pos[a3];
        const dy = pos[b3 + 1] - pos[a3 + 1];
        const dz = pos[b3 + 2] - pos[a3 + 2];
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1e-6) continue;
        const diff = ((dist - edgeRestF[e]) / dist) * 0.5 * edgeAlpha;
        const cx = dx * diff;
        const cy = dy * diff;
        const cz = dz * diff;
        pos[a3] += cx;
        pos[a3 + 1] += cy;
        pos[a3 + 2] += cz;
        pos[b3] -= cx;
        pos[b3 + 1] -= cy;
        pos[b3 + 2] -= cz;
      }

      // 3. Global Oriented Shape Matching (guarantees zero inversion & bouncy volume restoration)
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let i = 0; i < NODE_COUNT; i++) {
        cx += pos[i * 3];
        cy += pos[i * 3 + 1];
        cz += pos[i * 3 + 2];
      }
      cx /= NODE_COUNT;
      cy /= NODE_COUNT;
      cz /= NODE_COUNT;

      covA.fill(0);
      for (let i = 0; i < NODE_COUNT; i++) {
        const i3 = i * 3;
        const px = pos[i3] - cx;
        const py = pos[i3 + 1] - cy;
        const pz = pos[i3 + 2] - cz;
        const qx = restRel[i3];
        const qy = restRel[i3 + 1];
        const qz = restRel[i3 + 2];
        covA[0] += px * qx;
        covA[1] += py * qx;
        covA[2] += pz * qx;
        covA[3] += px * qy;
        covA[4] += py * qy;
        covA[5] += pz * qy;
        covA[6] += px * qz;
        covA[7] += py * qz;
        covA[8] += pz * qz;
      }

      extractRotationMatrix(covA, rotQ, rotR);

      for (let i = 0; i < NODE_COUNT; i++) {
        const i3 = i * 3;
        const qx = restRel[i3];
        const qy = restRel[i3 + 1];
        const qz = restRel[i3 + 2];

        const gx = cx + rotR[0] * qx + rotR[3] * qy + rotR[6] * qz;
        const gy = cy + rotR[1] * qx + rotR[4] * qy + rotR[7] * qz;
        const gz = cz + rotR[2] * qx + rotR[5] * qy + rotR[8] * qz;

        pos[i3] += (gx - pos[i3]) * shapeAlpha;
        pos[i3 + 1] += (gy - pos[i3 + 1]) * shapeAlpha;
        pos[i3 + 2] += (gz - pos[i3 + 2]) * shapeAlpha;
      }

      // 4. Floor bounce, plate adhesion & XPBD velocity update
      for (let i = 0; i < NODE_COUNT; i++) {
        const i3 = i * 3;
        let hitFloor = false;
        if (pos[i3 + 1] < floorY) {
          pos[i3 + 1] = floorY;
          hitFloor = true;
        }
        // Soft arena walls so jelly never flies off screen
        if (pos[i3] < -2.6) pos[i3] = -2.6;
        if (pos[i3] > 2.6) pos[i3] = 2.6;
        if (pos[i3 + 2] < -2.4) pos[i3 + 2] = -2.4;
        if (pos[i3 + 2] > 2.4) pos[i3 + 2] = 2.4;

        let nvx = (pos[i3] - prevPos[i3]) / subDt;
        let nvy = (pos[i3 + 1] - prevPos[i3 + 1]) / subDt;
        let nvz = (pos[i3 + 2] - prevPos[i3 + 2]) / subDt;

        if (hitFloor) {
          if (vel[i3 + 1] < -0.65) {
            nvy = Math.abs(vel[i3 + 1]) * bounciness;
          }
          // Sticky pudding-on-plate friction so top sways wildly while base clings playfully
          nvx *= 0.72;
          nvz *= 0.72;
        }

        vel[i3] = nvx;
        vel[i3 + 1] = nvy;
        vel[i3 + 2] = nvz;
      }
    }
  }

  /**
   * Precomputes trilinear cage binding indices and weights for an array of rest positions.
   */
  function bindVertices(restXYZ) {
    const count = restXYZ.length / 3;
    const cellIndices = new Uint16Array(count * 8);
    const weights = new Float32Array(count * 8);

    const spanX = MAX_X - MIN_X;
    const spanY = MAX_Y - MIN_Y;
    const spanZ = MAX_Z - MIN_Z;
    const maxCell = CAGE_N - 2;

    for (let i = 0; i < count; i++) {
      const gx = Math.max(0, Math.min(CAGE_N - 1.0001, ((restXYZ[i * 3] - MIN_X) / spanX) * (CAGE_N - 1)));
      const gy = Math.max(0, Math.min(CAGE_N - 1.0001, ((restXYZ[i * 3 + 1] - MIN_Y) / spanY) * (CAGE_N - 1)));
      const gz = Math.max(0, Math.min(CAGE_N - 1.0001, ((restXYZ[i * 3 + 2] - MIN_Z) / spanZ) * (CAGE_N - 1)));

      const ix = Math.min(maxCell, Math.floor(gx));
      const iy = Math.min(maxCell, Math.floor(gy));
      const iz = Math.min(maxCell, Math.floor(gz));

      const fx = gx - ix;
      const fy = gy - iy;
      const fz = gz - iz;
      const mx = 1 - fx;
      const my = 1 - fy;
      const mz = 1 - fz;

      const b = i * 8;
      cellIndices[b] = nodeIdx(ix, iy, iz) * 3;
      cellIndices[b + 1] = nodeIdx(ix + 1, iy, iz) * 3;
      cellIndices[b + 2] = nodeIdx(ix, iy + 1, iz) * 3;
      cellIndices[b + 3] = nodeIdx(ix + 1, iy + 1, iz) * 3;
      cellIndices[b + 4] = nodeIdx(ix, iy, iz + 1) * 3;
      cellIndices[b + 5] = nodeIdx(ix + 1, iy, iz + 1) * 3;
      cellIndices[b + 6] = nodeIdx(ix, iy + 1, iz + 1) * 3;
      cellIndices[b + 7] = nodeIdx(ix + 1, iy + 1, iz + 1) * 3;

      weights[b] = mx * my * mz;
      weights[b + 1] = fx * my * mz;
      weights[b + 2] = mx * fy * mz;
      weights[b + 3] = fx * fy * mz;
      weights[b + 4] = mx * my * fz;
      weights[b + 5] = fx * my * fz;
      weights[b + 6] = mx * fy * fz;
      weights[b + 7] = fx * fy * fz;
    }

    return { count, cellIndices, weights };
  }

  function skinVertices(binding, outXYZ) {
    const { count, cellIndices, weights } = binding;
    for (let i = 0; i < count; i++) {
      const b = i * 8;
      let ox = 0;
      let oy = 0;
      let oz = 0;
      for (let k = 0; k < 8; k++) {
        const p3 = cellIndices[b + k];
        const w = weights[b + k];
        ox += pos[p3] * w;
        oy += pos[p3 + 1] * w;
        oz += pos[p3 + 2] * w;
      }
      const i3 = i * 3;
      outXYZ[i3] = ox;
      outXYZ[i3 + 1] = oy;
      outXYZ[i3 + 2] = oz;
    }
  }

  function samplePoint(rx, ry, rz, outVec) {
    const gx = Math.max(0, Math.min(CAGE_N - 1.0001, ((rx - MIN_X) / (MAX_X - MIN_X)) * (CAGE_N - 1)));
    const gy = Math.max(0, Math.min(CAGE_N - 1.0001, ((ry - MIN_Y) / (MAX_Y - MIN_Y)) * (CAGE_N - 1)));
    const gz = Math.max(0, Math.min(CAGE_N - 1.0001, ((rz - MIN_Z) / (MAX_Z - MIN_Z)) * (CAGE_N - 1)));

    const ix = Math.min(CAGE_N - 2, Math.floor(gx));
    const iy = Math.min(CAGE_N - 2, Math.floor(gy));
    const iz = Math.min(CAGE_N - 2, Math.floor(gz));
    const fx = gx - ix;
    const fy = gy - iy;
    const fz = gz - iz;

    let ox = 0;
    let oy = 0;
    let oz = 0;
    for (let dz = 0; dz < 2; dz++) {
      const wz = dz ? fz : 1 - fz;
      for (let dy = 0; dy < 2; dy++) {
        const wy = dy ? fy : 1 - fy;
        for (let dx = 0; dx < 2; dx++) {
          const w = (dx ? fx : 1 - fx) * wy * wz;
          const p3 = nodeIdx(ix + dx, iy + dy, iz + dz) * 3;
          ox += pos[p3] * w;
          oy += pos[p3 + 1] * w;
          oz += pos[p3 + 2] * w;
        }
      }
    }
    outVec.x = ox;
    outVec.y = oy;
    outVec.z = oz;
  }

  function getCenterOfMass(outVec) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < NODE_COUNT; i++) {
      cx += pos[i * 3];
      cy += pos[i * 3 + 1];
      cz += pos[i * 3 + 2];
    }
    outVec.x = cx / NODE_COUNT;
    outVec.y = cy / NODE_COUNT;
    outVec.z = cz / NODE_COUNT;
  }

  function getRotationQuaternion(outQuat) {
    outQuat.x = rotQ[0];
    outQuat.y = rotQ[1];
    outQuat.z = rotQ[2];
    outQuat.w = rotQ[3];
  }

  reset(0.0);

  return {
    pos,
    vel,
    reset,
    step,
    triggerDrop,
    triggerSlap,
    applyImpulseAt,
    startGrab,
    moveGrab,
    endGrab,
    bindVertices,
    skinVertices,
    samplePoint,
    getCenterOfMass,
    getRotationQuaternion
  };
}
