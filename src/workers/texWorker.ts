export type TextureKind =
  | 'grass'
  | 'dirt'
  | 'cobble'
  | 'stoneWall'
  | 'plaster'
  | 'roofTile'
  | 'wood'
  | 'rock'
  | 'sand'
  | 'bark'
  | 'wheat';

export interface TexRequest {
  id: number;
  kind: TextureKind;
  size: number;
  seed: number;
}

export interface TexResponse {
  id: number;
  kind: TextureKind;
  size: number;
  albedo: Uint8ClampedArray;
  normal: Uint8ClampedArray;
}

function makeRng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function hash2d(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

function tileNoise(x: number, y: number, period: number, seed: number): number {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const fx = px - x0;
  const fy = py - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(x0, y0, seed);
  const b = hash2d(x1, y0, seed);
  const c = hash2d(x0, y1, seed);
  const d = hash2d(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmTile(u: number, v: number, baseFreq: number, seed: number): number {
  let sum = 0;
  let amp = 0.55;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < 4; i++) {
    sum += amp * tileNoise(u * freq, v * freq, freq, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function generateTextureMaps(
  kind: TextureKind,
  size: number,
  seed: number
): { albedo: Uint8ClampedArray; normal: Uint8ClampedArray } {
  const albedo = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  const normal = new Uint8ClampedArray(size * size * 4);
  const rng = makeRng(seed);

  let normalStrength = 2.6;
  if (kind === 'stoneWall' || kind === 'cobble' || kind === 'rock') normalStrength = 4.6;
  else if (kind === 'roofTile' || kind === 'bark') normalStrength = 4.0;
  else if (kind === 'plaster' || kind === 'sand') normalStrength = 1.4;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pIdx = y * size + x;
      const idx = pIdx * 4;
      const n1 = fbmTile(u, v, 8, seed);
      const n2 = fbmTile(u, v, 24, seed + 513);
      const n3 = fbmTile(u, v, 64, seed + 1021);
      const grain = (rng() - 0.5) * 10;

      let r = 128;
      let g = 128;
      let b = 128;
      let h = n1 * 0.6 + n2 * 0.4;

      if (kind === 'grass') {
        const clover = n2 > 0.68 ? 1.0 : 0.0;
        const patch = n3 * 14;
        r = 76 + n1 * 32 + patch * 0.9 + grain * 0.35 - clover * 8;
        g = 138 + n1 * 36 + n2 * 18 + patch + grain * 0.45;
        b = 36 + n1 * 18 + grain * 0.25;
        h = n1 * 0.5 + n2 * 0.3 + n3 * 0.2;
      } else if (kind === 'dirt') {
        const pebble = n3 > 0.74 ? 0.25 : 0;
        const rut = Math.sin(u * Math.PI * 6 + n1 * 2.5) * 0.12;
        r = 194 + n1 * 26 + n2 * 12 + pebble * 18 + grain * 0.5;
        g = 152 + n1 * 22 + n2 * 10 + pebble * 14 + grain * 0.4;
        b = 94 + n1 * 14 + pebble * 10 + grain * 0.35;
        h = n1 * 0.5 + n2 * 0.3 + pebble + rut;
      } else if (kind === 'sand') {
        const ripple = Math.sin((u * 10 + v * 4 + n1 * 1.6) * Math.PI * 2) * 0.5 + 0.5;
        r = 216 + ripple * 16 + n1 * 14 + grain * 0.4;
        g = 194 + ripple * 14 + n1 * 12 + grain * 0.4;
        b = 140 + ripple * 10 + n1 * 10 + grain * 0.3;
        h = ripple * 0.45 + n1 * 0.35 + n3 * 0.2;
      } else if (kind === 'cobble') {
        const cols = 6;
        const rows = 8;
        const row = Math.floor(v * rows);
        const offset = (row % 2) * 0.5;
        const cx = ((u * cols + offset) % 1 + 1) % 1;
        const cy = (v * rows) % 1;
        const edge = Math.min(cx, 1 - cx, cy, 1 - cy);
        const bevel = smooth(0.05, 0.19, edge);
        const stoneId = hash2d((Math.floor(u * cols + offset)) % cols, row, seed + 17);
        const base = (104 + stoneId * 42 + n2 * 26) * (0.58 + 0.42 * bevel) + grain * 0.5;
        r = base + 8;
        g = base + 5;
        b = base + 4;
        h = bevel * (0.65 + stoneId * 0.2 + n2 * 0.15);
      } else if (kind === 'stoneWall') {
        const rows = 7;
        const cols = 4;
        const row = Math.floor(v * rows);
        const offset = (row % 2) * 0.5;
        const cx = ((u * cols + offset) % 1 + 1) % 1;
        const cy = (v * rows) % 1;
        const edgeX = Math.min(cx, 1 - cx);
        const edgeY = Math.min(cy, 1 - cy);
        const bevel = smooth(0.03, 0.13, Math.min(edgeX, edgeY));
        const blockHash = hash2d((Math.floor(u * cols + offset)) % cols, row, seed + 91);
        const moss = n1 > 0.68 && bevel < 0.7 ? (n1 - 0.68) * 1.8 : 0;
        const val = (122 + blockHash * 42 + n2 * 24) * (0.62 + 0.38 * bevel) + grain * 0.5;
        r = val + 5 - moss * 36;
        g = val + 6 + moss * 22;
        b = val + 10 - moss * 30;
        h = bevel * (0.62 + blockHash * 0.18 + n2 * 0.2);
      } else if (kind === 'plaster') {
        r = 236 + n1 * 14 + n2 * 8 + grain * 0.3;
        g = 226 + n1 * 14 + n2 * 8 + grain * 0.3;
        b = 204 + n1 * 12 + n2 * 6 + grain * 0.3;
        h = 0.5 + n1 * 0.25 + n2 * 0.15;
      } else if (kind === 'roofTile') {
        const rows = 10;
        const cols = 8;
        const row = Math.floor(v * rows);
        const cx = ((u * cols + (row % 2) * 0.5) % 1 + 1) % 1;
        const cy = (v * rows) % 1;
        const arch = Math.sin(cx * Math.PI);
        const overlap = smooth(0.02, 0.22, cy);
        const shade = (0.72 + arch * 0.26) * (0.68 + overlap * 0.32);
        const tileVar = hash2d(Math.floor(u * cols), row, seed + 33) * 28;
        r = (176 + tileVar + n1 * 20) * shade + grain * 0.4;
        g = (72 + tileVar * 0.45 + n1 * 12) * shade + grain * 0.3;
        b = (42 + n1 * 10) * shade + grain * 0.3;
        h = arch * 0.55 + overlap * 0.35 + n2 * 0.1;
      } else if (kind === 'wood') {
        const plank = Math.floor(v * 5);
        const pv = (v * 5) % 1;
        const seam = smooth(0.02, 0.08, Math.min(pv, 1 - pv));
        const ring = Math.sin((u * 12 + n1 * 4.2 + plank * 1.7) * Math.PI * 2) * 0.5 + 0.5;
        const plankTone = hash2d(plank, 3, seed + 5) * 24;
        const mod = 0.65 + 0.35 * seam;
        r = (118 + ring * 26 + plankTone + n2 * 14) * mod + grain * 0.4;
        g = (78 + ring * 18 + plankTone * 0.7 + n2 * 10) * mod + grain * 0.3;
        b = (44 + ring * 10 + plankTone * 0.4 + n2 * 6) * mod + grain * 0.25;
        h = seam * (0.55 + ring * 0.25 + n2 * 0.2);
      } else if (kind === 'rock') {
        const strata = Math.sin((v * 8 + n1 * 3.8) * Math.PI * 2) * 0.5 + 0.5;
        const crack = Math.abs(n2 - 0.5) < 0.055 ? 0.55 : 1.0;
        const val = (106 + n1 * 44 + strata * 26 + n3 * 18) * crack + grain * 0.6;
        r = val + 3;
        g = val + 5;
        b = val + 10;
        h = (n1 * 0.48 + strata * 0.28 + n2 * 0.24) * crack;
      } else if (kind === 'bark') {
        const furrow = Math.sin((u * 18 + n1 * 4) * Math.PI * 2) * 0.5 + 0.5;
        r = 74 + furrow * 28 + n2 * 14 + grain * 0.4;
        g = 52 + furrow * 20 + n2 * 10 + grain * 0.3;
        b = 34 + furrow * 14 + n2 * 8 + grain * 0.25;
        h = furrow * 0.65 + n2 * 0.35;
      } else if (kind === 'wheat') {
        const stalk = Math.sin(u * Math.PI * 36 + n1 * 4) * 0.5 + 0.5;
        r = 204 + stalk * 34 + grain * 0.4;
        g = 166 + stalk * 28 + grain * 0.3;
        b = 64 + stalk * 14 + grain * 0.25;
        h = stalk * 0.7 + n2 * 0.3;
      }

      albedo[idx] = clampByte(r);
      albedo[idx + 1] = clampByte(g);
      albedo[idx + 2] = clampByte(b);
      albedo[idx + 3] = 255;
      height[pIdx] = h;
    }
  }

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = height[ym * size + xm];
      const t = height[ym * size + x];
      const tr = height[ym * size + xp];
      const l = height[y * size + xm];
      const r = height[y * size + xp];
      const bl = height[yp * size + xm];
      const b = height[yp * size + x];
      const br = height[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      normal[idx] = clampByte((-dx * invLen * 0.5 + 0.5) * 255);
      normal[idx + 1] = clampByte((-dy * invLen * 0.5 + 0.5) * 255);
      normal[idx + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
      normal[idx + 3] = 255;
    }
  }

  return { albedo, normal };
}

if (typeof self !== 'undefined' && typeof (self as DedicatedWorkerGlobalScope).postMessage === 'function') {
  self.onmessage = (ev: MessageEvent<TexRequest>) => {
    const { id, kind, size, seed } = ev.data;
    const { albedo, normal } = generateTextureMaps(kind, size, seed);
    const resp: TexResponse = { id, kind, size, albedo, normal };
    (self as DedicatedWorkerGlobalScope).postMessage(resp, [albedo.buffer, normal.buffer]);
  };
}
