import * as THREE from 'three';
import { instantiateProp, type AssetLibrary } from '../engine/assets';
import type { CylinderCollider } from '../engine/types';
import type { TextureBundle } from '../engine/textures';
import { getRoadFactor, getTerrainHeight, ISLAND_RADIUS } from './terrain';

export interface NatureRig {
  group: THREE.Group;
  updateWind: (elapsed: number, sunFactor?: number) => void;
  chickens: Array<{ group: THREE.Group; homeX: number; homeZ: number; phase: number }>;
  butterflies: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }>;
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function attachWindSway(
  mat: THREE.MeshStandardMaterial,
  sharedTime: { value: number },
  amp: number,
  freq: number,
  key: string,
  sunTipScatter?: { value: number }
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = sharedTime;
    shader.uniforms.uWindAmp = { value: amp };
    shader.uniforms.uWindFreq = { value: freq };
    shader.uniforms.uSunScatter = sunTipScatter ?? { value: 0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform float uWindAmp;
        uniform float uWindFreq;
        varying float vTipGlow;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float windPhase = 0.0;
        #ifdef USE_INSTANCING
          windPhase = instanceMatrix[3][0] * 0.45 + instanceMatrix[3][2] * 0.35;
        #endif
        float hFactor = max(0.0, transformed.y);
        vTipGlow = smoothstep(0.18, 0.46, hFactor);
        float sway = (sin(uWindTime * uWindFreq + windPhase) + 0.35 * sin(uWindTime * 3.8 + windPhase * 1.9))
                     * uWindAmp * hFactor * hFactor;
        transformed.x += sway;
        transformed.z += sway * 0.45;`
      );

    if (sunTipScatter) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uSunScatter;
          varying float vTipGlow;`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(0.08, 0.11, 0.015) * vTipGlow * uSunScatter;`
        );
    }
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * Triplanar Rock-with-Mossy-Grass-Top PBR material for sculpted mountains & boulders.
 */
function createTriplanarRockMossMaterial(textures: TextureBundle): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.88,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTriRockMap = { value: textures.rock.albedo };
    shader.uniforms.uTriGrassMap = { value: textures.grass.albedo };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTriWorldPos;
        varying vec3 vTriWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 triWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          triWp = instanceMatrix * triWp;
        #endif
        triWp = modelMatrix * triWp;
        vTriWorldPos = triWp.xyz;

        vec3 triWn = objectNormal;
        #ifdef USE_INSTANCING
          triWn = mat3(instanceMatrix) * triWn;
        #endif
        vTriWorldNormal = normalize(mat3(modelMatrix) * triWn);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uTriRockMap;
        uniform sampler2D uTriGrassMap;
        varying vec3 vTriWorldPos;
        varying vec3 vTriWorldNormal;`
      )
      .replace(
        '#include <map_fragment>',
        `vec3 wn = normalize(vTriWorldNormal);
        vec3 blend = abs(wn);
        blend = pow(blend, vec3(4.0));
        blend /= max(0.0001, blend.x + blend.y + blend.z);

        vec3 rX = pow(texture2D(uTriRockMap, vTriWorldPos.zy * 0.16).rgb, vec3(2.0));
        vec3 rY = pow(texture2D(uTriRockMap, vTriWorldPos.xz * 0.16).rgb, vec3(2.0));
        vec3 rZ = pow(texture2D(uTriRockMap, vTriWorldPos.xy * 0.16).rgb, vec3(2.0));
        vec3 rockCol = (rX * blend.x + rY * blend.y + rZ * blend.z) * vec3(1.38, 1.42, 1.50);

        vec3 grassTop = pow(texture2D(uTriGrassMap, vTriWorldPos.xz * 0.14).rgb, vec3(2.0)) * vec3(1.04, 1.12, 0.94);
        float grassMask = smoothstep(0.52, 0.78, wn.y);
        float aoRock = smoothstep(-0.35, 0.75, wn.y) * 0.22 + 0.80;
        diffuseColor.rgb = mix(rockCol * aoRock, grassTop, grassMask);`
      );
  };
  mat.customProgramCacheKey = () => 'valeflor-triplanar-rock-moss-v3';
  return mat;
}

/**
 * Builds a single-tree merged feathery pine foliage geometry made of 46 angled,
 * curved drooping bough cards arranged in 7 spiral whorls with vertex AO.
 */
function createFeatheryPineGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const whorls = [
    { y: 1.5, count: 8, len: 2.45, width: 1.85, droop: -0.46 },
    { y: 2.2, count: 8, len: 2.2, width: 1.65, droop: -0.38 },
    { y: 2.95, count: 8, len: 1.9, width: 1.44, droop: -0.28 },
    { y: 3.65, count: 7, len: 1.58, width: 1.22, droop: -0.18 },
    { y: 4.35, count: 6, len: 1.26, width: 0.98, droop: -0.08 },
    { y: 5.05, count: 5, len: 0.96, width: 0.76, droop: 0.06 },
    { y: 5.65, count: 4, len: 0.72, width: 0.58, droop: 0.28 },
  ];

  const addBoughCard = (
    baseY: number,
    yaw: number,
    len: number,
    width: number,
    droop: number,
    roll: number,
    aoBase: number
  ) => {
    const hw = width * 0.5;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);

    const localPts: Array<[number, number, number, number, number, number]> = [
      [-hw, 0, 0.06, 0, 0, aoBase * 0.64],
      [hw, 0, 0.06, 1, 0, aoBase * 0.64],
      [-hw * 0.92, droop * 0.35 + 0.14, len * 0.52, 0, 0.5, aoBase * 0.92],
      [hw * 0.92, droop * 0.35 + 0.14, len * 0.52, 1, 0.5, aoBase * 0.92],
      [-hw * 0.72, droop, len, 0, 1, Math.min(1.12, aoBase * 1.16)],
      [hw * 0.72, droop, len, 1, 1, Math.min(1.12, aoBase * 1.16)],
    ];

    for (const [lx, ly, lz, u, v, sh] of localPts) {
      const rx = lx * cr - ly * sr;
      const ry = lx * sr + ly * cr;
      const wx = rx * cy + lz * sy;
      const wz = -rx * sy + lz * cy;
      positions.push(wx, baseY + ry, wz);
      normals.push(wx * 0.25, 0.93, wz * 0.25);
      uvs.push(u, v);
      colors.push(sh * 0.95, sh * 1.03, sh * 0.9);
    }

    indices.push(vOffset, vOffset + 1, vOffset + 2);
    indices.push(vOffset + 1, vOffset + 3, vOffset + 2);
    indices.push(vOffset + 2, vOffset + 3, vOffset + 4);
    indices.push(vOffset + 3, vOffset + 5, vOffset + 4);
    vOffset += 6;
  };

  whorls.forEach((w, wIdx) => {
    const ao = 0.72 + (wIdx / whorls.length) * 0.34;
    for (let i = 0; i < w.count; i++) {
      const yaw = (i / w.count) * Math.PI * 2 + wIdx * 0.47;
      const roll = (i % 2 === 0 ? 1 : -1) * 0.24;
      addBoughCard(w.y + (i % 2) * 0.08, yaw, w.len, w.width, w.droop, roll, ao);
    }
  });

  for (const yaw of [0.2, Math.PI * 0.5 + 0.2]) {
    addBoughCard(5.75, yaw, 0.35, 0.62, 0.95, 0, 1.06);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

function createCrossedClumpGeometry(
  cardCount: number,
  width: number,
  height: number,
  tiltOut = 0.12
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const hw = width * 0.5;
  for (let i = 0; i < cardCount; i++) {
    const ang = (i / cardCount) * Math.PI + 0.15;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const lean = tiltOut * (i % 2 === 0 ? 1 : -1);

    const pts: Array<[number, number, number, number, number, number]> = [
      [-hw, 0, 0, 0, 0, 0.58],
      [hw, 0, 0, 1, 0, 0.58],
      [-hw, height, lean, 0, 1, 1.0],
      [hw, height, lean, 1, 1, 1.0],
    ];

    for (const [lx, ly, lz, u, v, ao] of pts) {
      const rx = lx * ca - lz * sa;
      const rz = lx * sa + lz * ca;
      positions.push(rx, ly, rz);
      normals.push(0, 1, 0);
      uvs.push(u, v);
      colors.push(ao, ao, ao);
    }

    indices.push(vOffset, vOffset + 1, vOffset + 2);
    indices.push(vOffset + 1, vOffset + 3, vOffset + 2);
    vOffset += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

function createCragGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ridge =
      Math.sin(vx * 2.8 + seed) * Math.cos(vz * 2.5 - seed) * 0.24 +
      Math.sin(vy * 4.4 + vx * 2.2) * 0.12 +
      Math.cos(vx * 6.0 - vz * 5.2) * 0.06;
    const flatBottom = vy < -0.25 ? 0.62 : 1.0;
    const peakFlatten = vy > 0.62 ? 0.88 : 1.0;
    pos.setXYZ(i, vx * (1 + ridge), vy * (0.88 + ridge * 0.45) * flatBottom * peakFlatten, vz * (1 + ridge));
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildIslandNature(
  colliders: CylinderCollider[],
  textures: TextureBundle,
  assets?: AssetLibrary
): NatureRig {
  const group = new THREE.Group();
  const rng = makeRng(424242);
  const dummy = new THREE.Object3D();
  const sharedWindTime = { value: 0 };
  const sharedSunScatter = { value: 1.0 };

  // =========================================================================
  // 1. FEATHERY MULTI-BOUGH SPRUCE / PINE TREES
  // =========================================================================
  const treeSpots: Array<{ x: number; z: number; scale: number }> = [
    // Prominent foreground spruce & fort flanking trees
    { x: -1.8, z: 22.4, scale: 1.1 },
    { x: -3.8, z: 31.5, scale: 1.22 },
    { x: -23.2, z: 22.2, scale: 1.3 },
    { x: 18.5, z: 32.0, scale: 1.12 },
    { x: 29.0, z: 26.0, scale: 1.24 },
    // Village & plateau trees
    { x: -4.2, z: 20.8, scale: 0.94 },
    { x: -18.2, z: -1.2, scale: 1.08 },
    { x: -21.2, z: -6.2, scale: 1.14 },
    { x: -8.2, z: -4.2, scale: 0.92 },
    { x: -31.0, z: 10.0, scale: 1.32 },
    { x: -34.0, z: -3.0, scale: 1.18 },
    { x: -29.0, z: -15.0, scale: 1.26 },
    { x: -38.0, z: 4.0, scale: 1.1 },
    { x: -4.0, z: -26.0, scale: 1.26 },
    { x: 16.0, z: -22.0, scale: 1.18 },
    { x: 13.5, z: 1.5, scale: 1.08 },
    { x: 31.0, z: -7.0, scale: 1.22 },
    { x: 36.0, z: 1.0, scale: 1.16 },
    { x: 29.0, z: -16.0, scale: 1.14 },
    // Mountain ridge & cliff ledge pines (matching photo horizon!)
    { x: -12.0, z: -31.0, scale: 1.05 },
    { x: 1.0, z: -32.0, scale: 1.15 },
    { x: 12.0, z: -33.0, scale: 1.2 },
    { x: 24.0, z: -34.0, scale: 1.1 },
    { x: 38.0, z: -20.0, scale: 1.15 },
    // Extra alpine horizon & eastern/western framing pines
    { x: -24.0, z: -33.0, scale: 1.18 },
    { x: -6.0, z: -38.0, scale: 1.24 },
    { x: 7.5, z: -39.5, scale: 1.28 },
    { x: 18.0, z: -38.0, scale: 1.16 },
    { x: 31.5, z: -29.0, scale: 1.22 },
    { x: 42.0, z: -10.0, scale: 1.18 },
    { x: 42.5, z: 6.0, scale: 1.14 },
    { x: 41.5, z: 22.0, scale: 1.2 },
    { x: -28.0, z: 26.0, scale: 1.15 },
    { x: 25.0, z: 16.0, scale: 1.06 },
  ];

  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + rng() * 0.12;
    const dist = 34 + rng() * 21;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    if (Math.hypot(x - 2, z - 50) < 12) continue;
    if (Math.hypot(x - 33, z - 14) < 7) continue;
    if (getRoadFactor(x, z) > 0.18) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.2) continue;
    treeSpots.push({ x, z, scale: 0.9 + rng() * 0.56 });
  }

  const count = treeSpots.length;
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark.albedo,
    normalMap: textures.bark.normal,
    color: '#6b472d',
    roughness: 0.92,
  });
  const pineBoughMat = new THREE.MeshStandardMaterial({
    map: textures.foliage.pineBough,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.02,
  });
  attachWindSway(pineBoughMat, sharedWindTime, 0.008, 1.4, 'pine-wind-v2');

  const pineDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: textures.foliage.pineBough,
    alphaTest: 0.4,
  });

  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.36, 4.2, 8), trunkMat, count);
  const pineInst = new THREE.InstancedMesh(createFeatheryPineGeometry(), pineBoughMat, count);
  pineInst.customDepthMaterial = pineDepthMat;
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  pineInst.castShadow = true;
  pineInst.receiveShadow = true;

  const pineTint = new THREE.Color();

  treeSpots.forEach((t, i) => {
    const y = getTerrainHeight(t.x, t.z);
    const s = t.scale;
    const rot = rng() * Math.PI * 2;
    colliders.push({ x: t.x, z: t.z, radius: 0.55 * s });

    dummy.position.set(t.x, y + 2.0 * s, t.z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(t.x, y, t.z);
    dummy.rotation.set((rng() - 0.5) * 0.05, rot, (rng() - 0.5) * 0.05);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    pineInst.setMatrixAt(i, dummy.matrix);

    const tone = 0.82 + rng() * 0.3;
    pineTint.setRGB(tone * 0.9, tone * 1.05, tone * 0.86);
    pineInst.setColorAt(i, pineTint);
  });
  if (pineInst.instanceColor) pineInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, pineInst);

  // =========================================================================
  // 2. REAL-LIT SUBSURFACE MEADOW GRASS FIELD (~9,000 crossed clumps)
  // =========================================================================
  const isBlockedGrassSpot = (x: number, z: number): boolean => {
    const jitter = (rng() - 0.5) * 0.18;
    if (getRoadFactor(x, z) + jitter > 0.26) return true;
    if (Math.hypot(x - 5.5, z - 23.5) < 1.8) return true;
    if (x > -21.2 && x < -4.8 && z > 4.8 && z < 19.2) return true;
    if (x > 0 && x < 16 && z > -21.8 && z < -14.2) return true;
    if (x > -17.2 && x < -10.8 && z > -10.6 && z < -5.6) return true;
    if (x > -0.3 && x < 4.3 && z > 1.8 && z < 6.2) return true;
    if (x > 16 && x < 30 && z > -7 && z < 5) return true;
    if (Math.hypot(x, z + 8) < 2.2) return true;
    return false;
  };

  const grassGeo = createCrossedClumpGeometry(3, 0.74, 0.44, 0.08);
  const grassMat = new THREE.MeshStandardMaterial({
    map: textures.foliage.grassClump,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.0,
  });
  attachWindSway(grassMat, sharedWindTime, 0.28, 2.3, 'grass-wind-v2', sharedSunScatter);

  const maxGrass = 11000;
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, maxGrass);
  grassInst.receiveShadow = true;
  let gCount = 0;
  let gAttempts = 0;
  const gTint = new THREE.Color();

  while (gCount < maxGrass && gAttempts < 52000) {
    gAttempts++;
    const inForeground = gAttempts < 22000;
    const x = inForeground ? (rng() - 0.5) * 56 : (rng() - 0.5) * (ISLAND_RADIUS * 1.75);
    const z = inForeground ? -2 + rng() * 40 : (rng() - 0.5) * (ISLAND_RADIUS * 1.75);
    if (Math.hypot(x, z) > ISLAND_RADIUS - 6) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.3 || y > 4.6) continue;
    if (isBlockedGrassSpot(x, z)) continue;

    dummy.position.set(x, y - 0.03, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const sc = 0.8 + rng() * 0.72;
    dummy.scale.set(sc, sc * (0.72 + rng() * 0.52), sc);
    dummy.updateMatrix();
    grassInst.setMatrixAt(gCount, dummy.matrix);

    const shade = 0.84 + rng() * 0.28;
    gTint.setRGB(shade * 0.98, shade * 1.04, shade * 0.88);
    grassInst.setColorAt(gCount, gTint);
    gCount++;
  }
  grassInst.count = gCount;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  group.add(grassInst);

  // =========================================================================
  // 3. SCULPTED TRIPLANAR ALPINE MOUNTAINS & PBR BOULDERS
  // =========================================================================
  const triplanarRockMat = createTriplanarRockMossMaterial(textures);
  const mountainSpots: Array<[number, number, number, number, number]> = [
    // Northern & Northeastern alpine ridge silhouette
    [-26, -34, 6.4, 1.25, 0],
    [-16, -35, 7.2, 1.32, 1],
    [-5, -39, 8.2, 1.48, 0],
    [7, -40, 9.2, 1.56, 1],
    [19, -37, 8.0, 1.4, 0],
    [31, -33, 7.6, 1.34, 1],
    [40, -25, 6.8, 1.26, 0],
    // Secondary foothills framing tavern & cave without blocking cave opening (24, -26)
    [-19, -27, 4.4, 1.0, 1],
    [-7, -29, 4.8, 1.08, 0],
    [13, -30, 5.2, 1.12, 1],
    [33, -23, 4.6, 1.05, 0],
    // Eastern Mine hillside cliffs & southern crags
    [43, -12, 6.6, 1.28, 1],
    [44, 0, 6.2, 1.22, 0],
    [43, 14, 7.2, 1.35, 1],
    [42, 26, 6.0, 1.2, 0],
    [34, 30, 4.5, 0.96, 1],
    // Western cliff buttress & foothill framing fort
    [-36, 22, 4.6, 1.05, 0],
    [-37, -20, 5.4, 1.15, 1],
  ];

  const cragGeoA = createCragGeometry(17);
  const cragGeoB = createCragGeometry(73);
  const mountainSpotsA = mountainSpots.filter((m) => m[4] === 0);
  const mountainSpotsB = mountainSpots.filter((m) => m[4] === 1);

  const addCragBatch = (geo: THREE.BufferGeometry, list: typeof mountainSpots) => {
    const inst = new THREE.InstancedMesh(geo, triplanarRockMat, list.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    list.forEach(([rx, rz, rs, hScale], i) => {
      const ry = getTerrainHeight(rx, rz);
      dummy.position.set(rx, ry + rs * 0.25, rz);
      dummy.rotation.set((rng() - 0.5) * 0.18, rng() * Math.PI * 2, (rng() - 0.5) * 0.18);
      dummy.scale.set(rs * 1.28, rs * hScale, rs * 1.04);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      colliders.push({ x: rx, z: rz, radius: rs * 0.85 });
    });
    group.add(inst);
  };
  addCragBatch(cragGeoA, mountainSpotsA);
  addCragBatch(cragGeoB, mountainSpotsB);

  const boulderSpots: Array<{ key: string; x: number; z: number; h: number; r: number }> = [
    { key: 'rock_single_A', x: 2.5, z: 19.5, h: 1.8, r: 1.2 },
    { key: 'rock_single_B', x: 8.2, z: 18.2, h: 2.0, r: 1.3 },
    { key: 'rock_single_C', x: -4.5, z: 22.5, h: 1.5, r: 1.0 },
    { key: 'rock_single_A', x: 13.5, z: 22, h: 1.7, r: 1.1 },
    { key: 'rock_single_B', x: 24, z: 18, h: 1.9, r: 1.3 },
  ];

  if (assets) {
    for (const b of boulderSpots) {
      const bProp = instantiateProp(assets, b.key, b.h, 0.25);
      if (bProp) {
        bProp.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.material = triplanarRockMat;
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        bProp.position.set(b.x, getTerrainHeight(b.x, b.z), b.z);
        bProp.rotation.y = rng() * Math.PI * 2;
        group.add(bProp);
        colliders.push({ x: b.x, z: b.z, radius: b.r });
      }
    }
  } else {
    const boulderInst = new THREE.InstancedMesh(cragGeoA, triplanarRockMat, boulderSpots.length);
    boulderInst.castShadow = true;
    boulderInst.receiveShadow = true;
    boulderSpots.forEach((b, i) => {
      const ry = getTerrainHeight(b.x, b.z);
      dummy.position.set(b.x, ry + b.r * 0.26, b.z);
      dummy.rotation.set((rng() - 0.5) * 0.22, rng() * Math.PI * 2, (rng() - 0.5) * 0.22);
      dummy.scale.set(b.r * 1.2, b.h * 0.55, b.r);
      dummy.updateMatrix();
      boulderInst.setMatrixAt(i, dummy.matrix);
      colliders.push({ x: b.x, z: b.z, radius: b.r * 0.85 });
    });
    group.add(boulderInst);
  }

  // =========================================================================
  // 4. LUSH BUSHES & FERNS (hugging boulders, fort walls, fences & roads)
  // =========================================================================
  const bushGeo = createCrossedClumpGeometry(4, 1.1, 0.84, 0.16);
  const bushMat = new THREE.MeshStandardMaterial({
    map: textures.foliage.bushLeaf,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.85,
  });
  attachWindSway(bushMat, sharedWindTime, 0.08, 1.9, 'bush-wind-v2');

  const maxBushes = 480;
  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, maxBushes);
  bushInst.castShadow = true;
  bushInst.receiveShadow = true;
  let bCount = 0;

  const shrubAnchors: Array<[number, number, number]> = [
    [2.5, 19.5, 2.0],
    [8.2, 18.2, 2.2],
    [-4.5, 22.5, 1.8],
    [-1.8, 22.4, 1.6],
    [-21, 19.5, 1.8],
    [-5.0, 19.5, 1.6],
    [-14, -10.8, 1.8],
    [16, -7.2, 1.5],
    [30, 5.2, 1.6],
    [29, 11.5, 1.8],
    [29, 16.5, 1.8],
    [-12, 20.2, 2.0],
    [-17, 20.2, 2.0],
  ];
  for (const [ax, az, rad] of shrubAnchors) {
    for (let k = 0; k < 8 && bCount < maxBushes; k++) {
      const ang = rng() * Math.PI * 2;
      const d = rad * (0.65 + rng() * 0.65);
      const bx = ax + Math.cos(ang) * d;
      const bz = az + Math.sin(ang) * d;
      if (getRoadFactor(bx, bz) > 0.25) continue;
      const by = getTerrainHeight(bx, bz);
      dummy.position.set(bx, by - 0.04, bz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const sc = 0.72 + rng() * 0.58;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      bushInst.setMatrixAt(bCount, dummy.matrix);
      gTint.setRGB(0.88 + rng() * 0.22, 0.94 + rng() * 0.16, 0.85);
      bushInst.setColorAt(bCount, gTint);
      bCount++;
    }
  }

  let bAttempts = 0;
  while (bCount < maxBushes && bAttempts < 2600) {
    bAttempts++;
    const bx = (rng() - 0.5) * (ISLAND_RADIUS * 1.6);
    const bz = (rng() - 0.5) * (ISLAND_RADIUS * 1.6);
    const by = getTerrainHeight(bx, bz);
    if (by < 0.35 || by > 5.2 || isBlockedGrassSpot(bx, bz)) continue;
    dummy.position.set(bx, by - 0.04, bz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.75 + rng() * 0.65);
    dummy.updateMatrix();
    bushInst.setMatrixAt(bCount, dummy.matrix);
    gTint.setRGB(0.85 + rng() * 0.25, 0.94 + rng() * 0.16, 0.84);
    bushInst.setColorAt(bCount, gTint);
    bCount++;
  }
  bushInst.count = bCount;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  group.add(bushInst);

  // =========================================================================
  // 5. DELICATE WILDFLOWER BOUQUETS (White, Crimson, Golden — 3 InstancedMeshes)
  // =========================================================================
  const flowerGeo = createCrossedClumpGeometry(2, 0.58, 0.42, 0.06);
  const flowerTexList = [
    textures.foliage.flowerWhite,
    textures.foliage.flowerRed,
    textures.foliage.flowerYellow,
  ];
  const perColorCount = 210;

  flowerTexList.forEach((fTex, fIdx) => {
    const fMat = new THREE.MeshStandardMaterial({
      map: fTex,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.78,
    });
    attachWindSway(fMat, sharedWindTime, 0.22, 2.4, `flower-wind-v2-${fIdx}`);

    const fInst = new THREE.InstancedMesh(flowerGeo, fMat, perColorCount);
    fInst.receiveShadow = true;
    let placed = 0;
    let tries = 0;
    while (placed < perColorCount && tries < 2500) {
      tries++;
      const inFg = tries < 1100;
      const fx = inFg ? (rng() - 0.5) * 44 : (rng() - 0.5) * (ISLAND_RADIUS * 1.5);
      const fz = inFg ? 10 + rng() * 26 : (rng() - 0.5) * (ISLAND_RADIUS * 1.5);
      const fy = getTerrainHeight(fx, fz);
      if (fy < 0.3 || fy > 3.6 || isBlockedGrassSpot(fx, fz)) continue;
      dummy.position.set(fx, fy - 0.02, fz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.75 + rng() * 0.55);
      dummy.updateMatrix();
      fInst.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    fInst.count = placed;
    group.add(fInst);
  });

  // =========================================================================
  // 6. REAL-LIT GOLDEN WHEAT FIELD (~720 crossed wheat clumps)
  // =========================================================================
  const wheatGeo = createCrossedClumpGeometry(2, 0.75, 0.98, 0.08);
  const wheatMat = new THREE.MeshStandardMaterial({
    map: textures.foliage.wheatClump,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.82,
  });
  attachWindSway(wheatMat, sharedWindTime, 0.16, 2.5, 'wheat-wind-v2');

  const wheatCols = 28;
  const wheatRows = 25;
  const wheatInst = new THREE.InstancedMesh(wheatGeo, wheatMat, wheatCols * wheatRows);
  wheatInst.castShadow = true;
  wheatInst.receiveShadow = true;
  let wIdx = 0;
  for (let gx = 0; gx < wheatCols; gx++) {
    for (let gz = 0; gz < wheatRows; gz++) {
      const wx = 16.7 + (gx / (wheatCols - 1)) * 12.6 + (rng() - 0.5) * 0.25;
      const wz = -6.3 + (gz / (wheatRows - 1)) * 10.6 + (rng() - 0.5) * 0.25;
      const wy = getTerrainHeight(wx, wz);
      dummy.position.set(wx, wy - 0.03, wz);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.set(0.85 + rng() * 0.3, 0.85 + rng() * 0.35, 0.85 + rng() * 0.3);
      dummy.updateMatrix();
      wheatInst.setMatrixAt(wIdx++, dummy.matrix);
    }
  }
  group.add(wheatInst);

  // =========================================================================
  // 7. VILLAGE CHICKENS & BUTTERFLIES
  // =========================================================================
  const chickens: NatureRig['chickens'] = [];
  const chickenPositions: Array<[number, number]> = [
    [-3, -4],
    [13, -3],
    [12, 4],
    [-9, 13],
  ];
  const whiteFeather = new THREE.MeshStandardMaterial({ color: '#f7f3ea', roughness: 0.8 });
  const combMat = new THREE.MeshStandardMaterial({ color: '#d4332a', roughness: 0.7 });
  const beakMat = new THREE.MeshStandardMaterial({ color: '#f0a629', roughness: 0.6 });

  chickenPositions.forEach(([cx, cz], idx) => {
    const cg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), whiteFeather);
    body.scale.set(0.85, 0.85, 1.15);
    body.position.y = 0.28;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), whiteFeather);
    head.position.set(0, 0.46, 0.18);
    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.1), combMat);
    comb.position.set(0, 0.58, 0.18);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 4), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.45, 0.31);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 5), whiteFeather);
    tail.rotation.x = -0.75;
    tail.position.set(0, 0.38, -0.25);
    for (const lx of [-0.07, 0.07]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), beakMat);
      leg.position.set(lx, 0.08, 0.02);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.09), beakMat);
      foot.position.set(lx, 0.01, 0.04);
      cg.add(leg, foot);
    }
    cg.add(body, head, comb, beak, tail);
    cg.position.set(cx, getTerrainHeight(cx, cz), cz);
    cg.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    group.add(cg);
    chickens.push({ group: cg, homeX: cx, homeZ: cz, phase: idx * 1.7 });
  });

  const butterflies: NatureRig['butterflies'] = [];
  const bMat = new THREE.MeshBasicMaterial({ color: '#ffe57a', side: THREE.DoubleSide });
  for (let i = 0; i < 16; i++) {
    const bx = (rng() - 0.5) * 44;
    const bz = (rng() - 0.5) * 44;
    const by = getTerrainHeight(bx, bz) + 1.2 + rng() * 1.2;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), bMat);
    mesh.position.set(bx, by, bz);
    group.add(mesh);
    butterflies.push({ mesh, baseX: bx, baseY: by, baseZ: bz, phase: rng() * 10 });
  }

  return {
    group,
    updateWind: (elapsed: number, sunFactor = 1.0) => {
      sharedWindTime.value = elapsed;
      sharedSunScatter.value = sunFactor;
    },
    chickens,
    butterflies,
  };
}
