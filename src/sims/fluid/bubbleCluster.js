import * as THREE from 'three';

/**
 * Multi-Bubble Plateau Cluster Solver (Zero-GC CPU physics for up to 14 soap bubbles).
 * Handles gentle cluster cohesion, soft repulsion, Plateau contact-plane reporting to shaders,
 * volume-conserving drag-to-merge, and individual click-to-pop.
 */
export const MAX_CLUSTER_BUBBLES = 14;

export function createBubbleCluster(bubbleGeo, baseMat) {
  const group = new THREE.Group();
  group.name = 'FluidBubbleClusterGroup';
  group.visible = false;

  const bubbles = [];
  const tmpDiff = new THREE.Vector3();

  for (let i = 0; i < MAX_CLUSTER_BUBBLES; i++) {
    const mat = baseMat.clone();
    // Share live uniforms by reference except per-bubble contact planes & phase offset
    mat.uniforms = {
      ...baseMat.uniforms,
      uContactCount: { value: 0 },
      uContactPlanes: {
        value: [
          new THREE.Vector4(0, 1, 0, 10),
          new THREE.Vector4(0, 1, 0, 10),
          new THREE.Vector4(0, 1, 0, 10),
          new THREE.Vector4(0, 1, 0, 10)
        ]
      }
    };
    const mesh = new THREE.Mesh(bubbleGeo, mat);
    mesh.renderOrder = 4;
    mesh.visible = false;
    mesh.userData.clusterIndex = i;
    group.add(mesh);

    bubbles.push({
      index: i,
      mesh,
      mat,
      alive: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      radius: 0.45,
      targetRadius: 0.45,
      scaleAnim: 0.05
    });
  }

  function spawnBubble(pos, radius) {
    const slot = bubbles.find((b) => !b.alive);
    if (!slot) return null;
    slot.alive = true;
    slot.pos.copy(pos);
    slot.vel.set((Math.random() - 0.5) * 0.4, 0.25 + Math.random() * 0.25, (Math.random() - 0.5) * 0.4);
    slot.radius = radius;
    slot.targetRadius = radius;
    slot.scaleAnim = 0.08;
    slot.mesh.visible = true;
    return slot;
  }

  function resetCluster() {
    for (const b of bubbles) {
      b.alive = false;
      b.mesh.visible = false;
    }
    const seedOffsets = [
      [0.0, 0.08, 0.0, 0.62],
      [-0.68, 0.36, 0.14, 0.46],
      [0.64, 0.28, -0.12, 0.50],
      [0.12, -0.52, 0.36, 0.44],
      [-0.45, -0.35, -0.42, 0.42],
      [0.52, -0.34, 0.45, 0.38],
      [-0.14, 0.72, -0.22, 0.40],
      [0.18, 0.55, 0.58, 0.36]
    ];
    for (const [x, y, z, r] of seedOffsets) {
      const b = spawnBubble(new THREE.Vector3(x, y, z), r);
      if (b) {
        b.vel.set(0, 0, 0);
        b.scaleAnim = 1.0;
      }
    }
  }

  function popBubble(index) {
    const b = bubbles[index];
    if (!b || !b.alive) return null;
    b.alive = false;
    b.mesh.visible = false;
    return { pos: b.pos.clone(), radius: b.radius };
  }

  function step(dt, elapsedTime, gravityDir, windStrength, draggedIndex, dragTargetLocal) {
    const safeDt = Math.min(Math.max(dt, 0.002), 0.033);

    // 1. Soft central cohesion + slight buoyancy opposite gravity + gentle breeze
    for (let i = 0; i < MAX_CLUSTER_BUBBLES; i++) {
      const b = bubbles[i];
      if (!b.alive) continue;

      if (i === draggedIndex && dragTargetLocal) {
        tmpDiff.subVectors(dragTargetLocal, b.pos);
        b.vel.addScaledVector(tmpDiff, 24.0 * safeDt);
        b.vel.multiplyScalar(Math.exp(-safeDt * 8.0));
      } else {
        // Pull gently toward cluster center (0, 0.12, 0) + slight buoyant tilt drift
        b.vel.x += (-b.pos.x * 1.45 - gravityDir.x * 0.75 + Math.sin(elapsedTime * 1.1 + i) * 0.25 * windStrength) * safeDt;
        b.vel.y += ((0.12 - b.pos.y) * 1.45 - (gravityDir.y + 1.0) * 0.65 + Math.cos(elapsedTime * 1.3 + i * 1.7) * 0.18) * safeDt;
        b.vel.z += (-b.pos.z * 1.45 - gravityDir.z * 0.75 + Math.cos(elapsedTime * 0.9 + i * 2.1) * 0.22 * windStrength) * safeDt;
        b.vel.multiplyScalar(Math.exp(-safeDt * 2.4));
      }

      b.pos.addScaledVector(b.vel, safeDt);
      b.scaleAnim += (1.0 - b.scaleAnim) * Math.min(1.0, safeDt * 7.5);
      b.radius += (b.targetRadius - b.radius) * Math.min(1.0, safeDt * 6.0);
    }

    // 2. Pairwise Plateau contact interaction & high-speed drag merge
    for (let i = 0; i < MAX_CLUSTER_BUBBLES; i++) {
      const bi = bubbles[i];
      if (!bi.alive) continue;
      bi.mat.uniforms.uContactCount.value = 0;
    }

    for (let i = 0; i < MAX_CLUSTER_BUBBLES; i++) {
      const bi = bubbles[i];
      if (!bi.alive) continue;
      for (let j = i + 1; j < MAX_CLUSTER_BUBBLES; j++) {
        const bj = bubbles[j];
        if (!bj.alive) continue;

        tmpDiff.subVectors(bj.pos, bi.pos);
        const dist = tmpDiff.length();
        const rSum = bi.radius + bj.radius;

        if (dist < rSum * 0.56 && (i === draggedIndex || j === draggedIndex)) {
          // Forceful push merges two bubbles conserving volume!
          const v1 = bi.radius ** 3;
          const v2 = bj.radius ** 3;
          const keep = v1 >= v2 ? bi : bj;
          const kill = keep === bi ? bj : bi;
          keep.pos.multiplyScalar(v1 >= v2 ? v1 : v2).addScaledVector(kill.pos, v1 >= v2 ? v2 : v1).divideScalar(v1 + v2);
          keep.targetRadius = Math.min(1.08, Math.cbrt(v1 + v2));
          kill.alive = false;
          kill.mesh.visible = false;
          continue;
        }

        if (dist > 1e-4 && dist < rSum * 1.02) {
          const nx = tmpDiff.x / dist;
          const ny = tmpDiff.y / dist;
          const nz = tmpDiff.z / dist;

          // Keep a natural Plateau adhesion overlap (~8% of radius sum) instead of bouncing apart
          const idealDist = rSum * 0.88;
          const err = idealDist - dist;
          const push = err * 6.5 * safeDt;
          bi.vel.x -= nx * push;
          bi.vel.y -= ny * push;
          bi.vel.z -= nz * push;
          bj.vel.x += nx * push;
          bj.vel.y += ny * push;
          bj.vel.z += nz * push;

          // Compute exact Plateau separating chord plane distance (in each bubble's normalized unit-sphere space)
          const dI = (dist * dist + bi.radius * bi.radius - bj.radius * bj.radius) / (2.0 * dist);
          const dJ = dist - dI;

          const ci = bi.mat.uniforms.uContactCount.value;
          if (ci < 4) {
            bi.mat.uniforms.uContactPlanes.value[ci].set(nx, ny, nz, dI / Math.max(0.05, bi.radius));
            bi.mat.uniforms.uContactCount.value = ci + 1;
          }
          const cj = bj.mat.uniforms.uContactCount.value;
          if (cj < 4) {
            bj.mat.uniforms.uContactPlanes.value[cj].set(-nx, -ny, -nz, dJ / Math.max(0.05, bj.radius));
            bj.mat.uniforms.uContactCount.value = cj + 1;
          }
        }
      }
    }

    // 3. Sync Three.js transforms (sphere geometry radius is 1.18, normalize scale accordingly)
    for (let i = 0; i < MAX_CLUSTER_BUBBLES; i++) {
      const b = bubbles[i];
      if (!b.alive) continue;
      b.mesh.position.copy(b.pos);
      const s = (b.radius / 1.18) * b.scaleAnim;
      b.mesh.scale.setScalar(s);
    }
  }

  resetCluster();

  return {
    group,
    getActiveMeshes: () => bubbles.filter((b) => b.alive).map((b) => b.mesh),
    spawnBubble,
    popBubble,
    resetCluster,
    step,
    dispose() {
      for (const b of bubbles) {
        b.mat.dispose();
      }
    }
  };
}
