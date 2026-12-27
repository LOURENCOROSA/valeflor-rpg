import * as THREE from 'three';
import type { SurfaceType } from '../engine/types';
import type { TextureBundle } from '../engine/textures';

export const ISLAND_RADIUS = 64;
export const SEA_LEVEL = -1.6;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 === 0) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function hashNoise(x: number, z: number): number {
  return Math.sin(x * 0.13 + z * 0.09) * 0.5 + Math.cos(x * 0.07 - z * 0.14) * 0.5;
}

interface Pad {
  x: number;
  z: number;
  rx: number;
  rz: number;
  y: number;
  blend: number;
}

const VILLAGE_PADS: Pad[] = [
  { x: 3, z: -11, rx: 14, rz: 13, y: 1.4, blend: 7 },
  { x: -14, z: -8, rx: 7.5, rz: 6.5, y: 1.4, blend: 5 },
  { x: -13, z: 12, rx: 10.5, rz: 9.5, y: 1.2, blend: 5 },
  { x: 2, z: 4, rx: 7, rz: 6, y: 1.35, blend: 5 },
  { x: 23, z: -1, rx: 9.5, rz: 8.5, y: 1.35, blend: 5 },
  { x: 32, z: 14, rx: 8, rz: 7, y: 1.25, blend: 6 },
  { x: 4, z: 26, rx: 10, rz: 8, y: 1.35, blend: 7 },
];

export function getRoadFactor(x: number, z: number): number {
  const segs: Array<[number, number, number, number, number]> = [
    [16, 40, 2, 18, 3.1],
    [2, 18, 0, -6, 2.9],
    [-1, 14, -6, 13, 2.4],
    [0, -6, -12, -8, 2.2],
    [2, 14, 14, 14, 2.4],
    [14, 14, 32, 14, 2.5],
    [2, 26, 2, 46, 2.3],
  ];
  let best = 0;
  for (const [ax, az, bx, bz, w] of segs) {
    const d = distToSegment(x, z, ax, az, bx, bz);
    const f = 1 - smoothstep(w * 0.55, w * 1.35, d);
    if (f > best) best = f;
  }
  return best;
}

export function getTerrainHeight(x: number, z: number): number {
  const r = Math.hypot(x * 0.96, z * 0.92);
  const islandMask = 1 - smoothstep(ISLAND_RADIUS - 12, ISLAND_RADIUS + 8, r);
  let h = -3.8 + islandMask * 5.15;

  h += hashNoise(x * 0.8, z * 0.8) * 0.45 * islandMask;

  // Western flat-topped stone cliff plateau
  const westEdge = smoothstep(-23.5, -26.5, x);
  const westBounds = (1 - smoothstep(14, 22, z)) * smoothstep(-28, -21, z);
  const rampMask = Math.exp(-Math.pow((x + 25) / 4.2, 2) - Math.pow((z + 25) / 5.5, 2));
  h = THREE.MathUtils.lerp(h, 7.6 + hashNoise(x * 1.4, z * 1.4) * 0.3, westEdge * westBounds);
  if (rampMask > 0.1 && x < -20 && z < -19 && z > -32) {
    const tRamp = smoothstep(-20, -31, z);
    h = Math.max(h, 1.4 + tRamp * 6.2);
  }

  // Northern & Northeastern dramatic rocky mountain ridges
  const northRidge = smoothstep(-24, -44, z) * smoothstep(-38, -8, x) * (1 - smoothstep(34, 58, x));
  h += northRidge * (9.5 + Math.sin(x * 0.17) * 2.4 + Math.cos(z * 0.21) * 1.6);

  // Cliffside Cave terrace
  const caveDist = Math.hypot(x - 24, z + 26);
  const cavePad = 1 - smoothstep(4.2, 8.5, caveDist);
  if (cavePad > 0.01) {
    h = THREE.MathUtils.lerp(h, 5.2, cavePad);
  }

  // Southeastern rocky hillside around the Mine Entrance
  const mineHill = smoothstep(33.5, 44, x) * (1 - smoothstep(22, 34, Math.abs(z - 12)));
  h += mineHill * (8.2 + Math.sin(z * 0.25) * 1.6);

  for (const pad of VILLAGE_PADS) {
    const dx = Math.max(0, Math.abs(x - pad.x) - pad.rx);
    const dz = Math.max(0, Math.abs(z - pad.z) - pad.rz);
    const d = Math.hypot(dx, dz);
    const f = 1 - smoothstep(0, pad.blend, d);
    if (f > 0) {
      h = THREE.MathUtils.lerp(h, pad.y, f);
    }
  }

  // South sandy cove
  const coveFactor = Math.exp(-Math.pow((x - 2) / 15, 2)) * smoothstep(38, 56, z);
  if (coveFactor > 0.01) {
    h = THREE.MathUtils.lerp(h, -0.95, coveFactor * 0.72);
  }

  return h;
}

export function getSurfaceType(x: number, z: number): SurfaceType {
  const h = getTerrainHeight(x, z);
  if (h < -0.15) return 'sand';
  if (x > 22 && z > 10 && z < 18 && Math.abs(z - 14) < 3.4) return 'cobble';
  if (getRoadFactor(x, z) > 0.35) return 'dirt';
  if (h > 4.2 && (x < -23 || z < -28 || x > 35)) return 'rock';
  return 'grass';
}

export function createTerrainMesh(textures: TextureBundle): THREE.Group {
  const group = new THREE.Group();
  const size = 164;
  const segs = 192;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const splat0 = new Float32Array(pos.count * 4); // grass, dirt, cobble, rock
  const splat1 = new Float32Array(pos.count); // sand

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const rawRoad = getRoadFactor(x, z);
    const road = Math.max(0, rawRoad + hashNoise(x * 1.6, z * 1.6) * 0.12 - 0.06);
    const cobble =
      x > 21 && x < 36 && Math.abs(z - 14) < 3.4
        ? smoothstep(21, 26, x) * (1 - smoothstep(2.0, 3.4, Math.abs(z - 14)))
        : 0;

    const hx = getTerrainHeight(x + 0.7, z) - getTerrainHeight(x - 0.7, z);
    const hz = getTerrainHeight(x, z + 0.7) - getTerrainHeight(x, z - 0.7);
    const slope = Math.hypot(hx, hz) / 1.4;
    const rock = smoothstep(0.54, 1.05, slope);

    const sand = y < 0.25 ? 1 - smoothstep(-0.7, 0.25, y) : 0;

    let wGrass = 1.0;
    let wDirt = road * 1.15;
    let wCobble = cobble * 1.35;
    let wRock = rock * 1.65;
    let wSand = sand * 1.6;

    // Suppress grass where other weights dominate
    wGrass = Math.max(0.02, wGrass - wDirt * 0.85 - wCobble * 0.9 - wRock * 0.9 - wSand * 0.95);
    const sum = wGrass + wDirt + wCobble + wRock + wSand;

    splat0[i * 4] = wGrass / sum;
    splat0[i * 4 + 1] = wDirt / sum;
    splat0[i * 4 + 2] = wCobble / sum;
    splat0[i * 4 + 3] = wRock / sum;
    splat1[i] = wSand / sum;
  }

  geo.setAttribute('aSplat0', new THREE.BufferAttribute(splat0, 4));
  geo.setAttribute('aSplat1', new THREE.BufferAttribute(splat1, 1));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: textures.grass.albedo,
    normalMap: textures.grass.normal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.9,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassMap = { value: textures.grass.albedo };
    shader.uniforms.uDirtMap = { value: textures.dirt.albedo };
    shader.uniforms.uCobbleMap = { value: textures.cobble.albedo };
    shader.uniforms.uRockMap = { value: textures.rock.albedo };
    shader.uniforms.uSandMap = { value: textures.sand.albedo };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aSplat0;
        attribute float aSplat1;
        varying vec4 vSplat0;
        varying float vSplat1;
        varying vec3 vTerrainWorld;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSplat0 = aSplat0;
        vSplat1 = aSplat1;
        vTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uGrassMap;
        uniform sampler2D uDirtMap;
        uniform sampler2D uCobbleMap;
        uniform sampler2D uRockMap;
        uniform sampler2D uSandMap;
        varying vec4 vSplat0;
        varying float vSplat1;
        varying vec3 vTerrainWorld;`
      )
      .replace(
        '#include <map_fragment>',
        `vec2 uvG = vTerrainWorld.xz * 0.14;
        vec2 uvR = vTerrainWorld.xz * 0.085;
        vec3 cGrass = pow(texture2D(uGrassMap, uvG).rgb, vec3(2.2));
        vec3 cDirt = pow(texture2D(uDirtMap, uvG * 1.1).rgb, vec3(2.2));
        vec3 cCobble = pow(texture2D(uCobbleMap, uvG * 1.4).rgb, vec3(2.2));
        vec3 cRock = pow(texture2D(uRockMap, uvR).rgb, vec3(2.2));
        vec3 cSand = pow(texture2D(uSandMap, uvG).rgb, vec3(2.2));

        // Subtle macro variation across meadows and stylized PBR tuning
        float macro = sin(vTerrainWorld.x * 0.085) * cos(vTerrainWorld.z * 0.085) * 0.10 + 1.0;
        cGrass *= vec3(macro * 1.02, macro * 1.06, 0.94);
        cDirt *= vec3(1.06, 1.02, 0.95);
        cCobble *= vec3(1.18, 1.16, 1.12);
        cRock *= vec3(1.32, 1.36, 1.42);

        vec3 splatted = cGrass * vSplat0.x + cDirt * vSplat0.y + cCobble * vSplat0.z + cRock * vSplat0.w + cSand * vSplat1;
        diffuseColor.rgb *= splatted;`
      );
  };
  mat.customProgramCacheKey = () => 'valeflor-terrain-splat-v2';

  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  terrain.name = 'island-terrain';
  group.add(terrain);

  return group;
}

export function createOceanMesh(): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const geo = new THREE.PlaneGeometry(520, 520, 128, 128);
  geo.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(-0.76, 0.44, 0.48).normalize() },
      uShallow: { value: new THREE.Color('#2fb8bd') },
      uDeep: { value: new THREE.Color('#0c5482') },
      uSkyColor: { value: new THREE.Color('#8ec8f8') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vWave;

      void main() {
        vec3 p = position;
        float dist = length(p.xz);
        float w1 = sin(p.x * 0.14 + uTime * 1.35) * cos(p.z * 0.12 + uTime * 1.05);
        float w2 = sin((p.x + p.z) * 0.24 - uTime * 1.9) * 0.5;
        float wave = (w1 + w2) * 0.18 * smoothstep(32.0, 70.0, dist);
        p.y += wave;
        vWave = wave;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSkyColor;
      varying vec3 vWorldPos;
      varying float vWave;

      void main() {
        float dist = length(vWorldPos.xz * vec2(0.96, 0.92));
        float depthFactor = smoothstep(50.0, 82.0, dist);
        vec3 col = mix(uShallow, uDeep, depthFactor);

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 n = normalize(vec3(sin(vWorldPos.x * 0.4 + uTime * 2.0) * 0.08, 1.0, cos(vWorldPos.z * 0.4 + uTime * 1.7) * 0.08));
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);
        col = mix(col, uSkyColor, fresnel * 0.45);

        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 64.0);
        col += vec3(1.0, 0.94, 0.78) * spec * 0.75;

        float shore = 1.0 - smoothstep(0.0, 5.5, abs(dist - 58.0));
        float foamRipple = sin(dist * 1.4 - uTime * 2.8) * 0.5 + 0.5;
        col = mix(col, vec3(0.94, 0.98, 1.0), shore * foamRipple * 0.6);

        float alpha = mix(0.84, 0.96, depthFactor);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = SEA_LEVEL;
  mesh.name = 'island-ocean';
  return { mesh, material };
}
