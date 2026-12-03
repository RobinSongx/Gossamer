import * as THREE from 'three';

/**
 * Builds a tear-safe cloth BufferGeometry where every grid quad (i, j) owns 4 independent
 * corner vertices tagged with aCellUV and aCorner. When any perimeter edge in uTearMask
 * is severed, the vertex shader cleanly collapses the affected quad without creating
 * stretched rubber triangles across tears.
 */
export function createTearSafeClothGeometry(gridSize) {
  const cells = gridSize - 1;
  const quadCount = cells * cells;
  const vertCount = quadCount * 4;
  const triCount = quadCount * 2;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const cellUVs = new Float32Array(vertCount * 2);
  const indices = new Uint32Array(triCount * 3);

  const invN = 1.0 / gridSize;
  const halfTexel = 0.5 * invN;

  let vIdx = 0;
  let iIdx = 0;

  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const baseV = vIdx;
      const cellU = i * invN + halfTexel;
      const cellV = j * invN + halfTexel;

      const corners = [
        [i, j],
        [i + 1, j],
        [i, j + 1],
        [i + 1, j + 1]
      ];

      for (let c = 0; c < 4; c++) {
        const ci = corners[c][0];
        const cj = corners[c][1];
        const nu = ci * invN + halfTexel;
        const nv = cj * invN + halfTexel;

        positions[vIdx * 3] = (ci / cells - 0.5) * 2.6;
        positions[vIdx * 3 + 1] = (0.5 - cj / cells) * 2.4;
        positions[vIdx * 3 + 2] = 0.0;

        uvs[vIdx * 2] = nu;
        uvs[vIdx * 2 + 1] = nv;

        cellUVs[vIdx * 2] = cellU;
        cellUVs[vIdx * 2 + 1] = cellV;
        vIdx++;
      }

      indices[iIdx++] = baseV;
      indices[iIdx++] = baseV + 2;
      indices[iIdx++] = baseV + 1;

      indices[iIdx++] = baseV + 1;
      indices[iIdx++] = baseV + 2;
      indices[iIdx++] = baseV + 3;
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setAttribute('aCellUV', new THREE.BufferAttribute(cellUVs, 2));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  return geom;
}
