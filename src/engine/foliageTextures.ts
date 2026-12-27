import * as THREE from 'three';

export interface FoliageTextureBundle {
  pineBough: THREE.CanvasTexture;
  grassClump: THREE.CanvasTexture;
  bushLeaf: THREE.CanvasTexture;
  flowerWhite: THREE.CanvasTexture;
  flowerRed: THREE.CanvasTexture;
  flowerYellow: THREE.CanvasTexture;
  wheatClump: THREE.CanvasTexture;
}

function makeSeededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/**
 * Dilates RGB colors into transparent pixels (alpha === 0) so linear mipmap
 * filtering never bleeds black or white halos along alphaTest foliage edges.
 */
function bleedTransparentRGB(ctx: CanvasRenderingContext2D, size: number, fillR: number, fillG: number, fillB: number): void {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let pass = 0; pass < 3; pass++) {
    const copy = new Uint8ClampedArray(d);
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const idx = (y * size + x) * 4;
        if (copy[idx + 3] > 8) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nIdx = ((y + oy) * size + (x + ox)) * 4;
            if (copy[nIdx + 3] > 24) {
              sr += copy[nIdx];
              sg += copy[nIdx + 1];
              sb += copy[nIdx + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          d[idx] = sr / cnt;
          d[idx + 1] = sg / cnt;
          d[idx + 2] = sb / cnt;
        } else if (pass === 2) {
          d[idx] = fillR;
          d[idx + 1] = fillG;
          d[idx + 2] = fillB;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function finalizeTexture(canvas: HTMLCanvasElement, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function makePineBoughTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(1011);

  const drawSubBranch = (
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    needleLen: number,
    density: number
  ) => {
    ctx.strokeStyle = '#4c3420';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    const dx = ex - sx;
    const dy = ey - sy;
    const baseAngle = Math.atan2(dy, dx);
    for (let i = 0; i <= density; i++) {
      const t = i / density;
      const px = sx + dx * t;
      const py = sy + dy * t;
      const taper = 1 - t * 0.35;
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const ang = baseAngle + side * (0.42 + rng() * 0.55);
          const len = needleLen * taper * (0.78 + rng() * 0.62);
          const nx = px + Math.cos(ang) * len;
          const ny = py + Math.sin(ang) * len;
          const shade = rng();
          ctx.strokeStyle =
            shade > 0.72 ? '#5a9432' : shade > 0.32 ? '#2c6625' : '#18421a';
          ctx.lineWidth = 2.6 + rng() * 1.8;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
      }
    }
  };

  // Main central stem from bottom-center (128, 248) upward to tip (128, 12)
  drawSubBranch(128, 248, 128, 12, 32, 52);
  // Dense lateral spruce shoots forming full layered conifer silhouette
  const shoots: Array<[number, number, number, number, number]> = [
    [128, 226, 22, 182, 26],
    [128, 226, 234, 182, 26],
    [128, 196, 16, 140, 24],
    [128, 196, 240, 140, 24],
    [128, 162, 24, 102, 22],
    [128, 162, 232, 102, 22],
    [128, 128, 38, 68, 20],
    [128, 128, 218, 68, 20],
    [128, 92, 62, 38, 17],
    [128, 92, 194, 38, 17],
    [128, 56, 92, 18, 14],
    [128, 56, 164, 18, 14],
  ];
  for (const [sx, sy, ex, ey, nLen] of shoots) {
    drawSubBranch(sx, sy, ex, ey, nLen, 26);
  }

  bleedTransparentRGB(ctx, size, 34, 72, 26);
  return finalizeTexture(c, maxAniso);
}

function makeGrassClumpTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(2022);

  // 22 curved tapered grass blades fanning organically
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const baseX = 38 + t * 180 + (rng() - 0.5) * 12;
    const lean = (t - 0.5) * 95 + (rng() - 0.5) * 32;
    const h = 115 + Math.sin(t * Math.PI) * 95 + rng() * 28;
    const tipX = Math.max(10, Math.min(246, baseX + lean));
    const tipY = Math.max(12, 250 - h);
    const ctrlX = baseX + lean * 0.42;
    const ctrlY = 250 - h * 0.58;
    const halfW = 5.5 + rng() * 3.5;

    const grad = ctx.createLinearGradient(baseX, 252, tipX, tipY);
    grad.addColorStop(0, '#234a16');
    grad.addColorStop(0.45, rng() > 0.4 ? '#427b24' : '#376c1e');
    grad.addColorStop(1, rng() > 0.35 ? '#7eb338' : '#689d2c');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - halfW, 254);
    ctx.quadraticCurveTo(ctrlX - halfW * 0.5, ctrlY, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX + halfW * 0.5, ctrlY, baseX + halfW, 254);
    ctx.closePath();
    ctx.fill();
  }

  bleedTransparentRGB(ctx, size, 66, 120, 36);
  return finalizeTexture(c, maxAniso);
}

function makeBushLeafTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(3033);

  // Layered fern fronds + broadleaf shrub foliage
  for (let i = 0; i < 42; i++) {
    const ang = -Math.PI * 0.92 + (i / 41) * Math.PI * 0.84 + (rng() - 0.5) * 0.25;
    const dist = 30 + rng() * 88;
    const cx = 128 + Math.cos(ang) * dist;
    const cy = 212 + Math.sin(ang) * dist * 1.15;
    const rx = 18 + rng() * 16;
    const ry = 10 + rng() * 8;
    const palette = ['#23541c', '#316d24', '#43862d', '#589b35', '#74b03e'];
    ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang + (rng() - 0.5) * 0.6);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Delicate stems near bottom
  ctx.strokeStyle = '#3d5824';
  ctx.lineWidth = 4;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(128 + i * 10, 250);
    ctx.lineTo(128 + i * 26, 165);
    ctx.stroke();
  }

  bleedTransparentRGB(ctx, size, 49, 102, 36);
  return finalizeTexture(c, maxAniso);
}

function makeFlowerClusterTexture(
  petalColor: string,
  centerColor: string,
  seed: number,
  maxAniso: number
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(seed);

  // Stems & foliage base
  const heads: Array<{ x: number; y: number; r: number }> = [];
  for (let i = 0; i < 13; i++) {
    const bx = 56 + rng() * 144;
    const tx = 28 + rng() * 200;
    const ty = 44 + rng() * 124;
    ctx.strokeStyle = rng() > 0.5 ? '#356d21' : '#4a852b';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(bx, 252);
    ctx.quadraticCurveTo((bx + tx) * 0.5, (252 + ty) * 0.55, tx, ty);
    ctx.stroke();

    // Small leaf on stem
    ctx.fillStyle = '#3f7c27';
    ctx.beginPath();
    ctx.ellipse(
      (bx + tx) * 0.5,
      (252 + ty) * 0.62,
      11,
      4.5,
      (rng() - 0.5) * 1.4,
      0,
      Math.PI * 2
    );
    ctx.fill();

    heads.push({ x: tx, y: ty, r: 11 + rng() * 6 });
  }

  // Multi-petal blossoms
  for (const h of heads) {
    const petals = 6;
    ctx.fillStyle = petalColor;
    for (let p = 0; p < petals; p++) {
      const a = (p / petals) * Math.PI * 2 + rng() * 0.3;
      const px = h.x + Math.cos(a) * h.r * 0.62;
      const py = h.y + Math.sin(a) * h.r * 0.62;
      ctx.beginPath();
      ctx.arc(px, py, h.r * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = centerColor;
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  bleedTransparentRGB(ctx, size, 63, 124, 39);
  return finalizeTexture(c, maxAniso);
}

function makeWheatClumpTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(4044);

  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const bx = 42 + t * 172 + (rng() - 0.5) * 10;
    const tx = bx + (t - 0.5) * 52 + (rng() - 0.5) * 18;
    const ty = 26 + rng() * 48;

    const grad = ctx.createLinearGradient(bx, 252, tx, ty);
    grad.addColorStop(0, '#8d6420');
    grad.addColorStop(0.65, '#cfa036');
    grad.addColorStop(1, '#f3ce5a');

    ctx.strokeStyle = grad;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(bx, 254);
    ctx.quadraticCurveTo((bx + tx) * 0.5, 145, tx, ty);
    ctx.stroke();

    // Plump wheat ear cluster at top
    for (let k = 0; k < 7; k++) {
      const ey = ty + k * 6.5;
      const ex = tx + (k % 2 === 0 ? -4.2 : 4.2);
      ctx.fillStyle = k < 3 ? '#f7da6e' : '#dfb13e';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 5.2, 3.0, k % 2 === 0 ? -0.5 : 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  bleedTransparentRGB(ctx, size, 198, 152, 52);
  return finalizeTexture(c, maxAniso);
}

export function buildFoliageTextures(maxAniso: number): FoliageTextureBundle {
  return {
    pineBough: makePineBoughTexture(maxAniso),
    grassClump: makeGrassClumpTexture(maxAniso),
    bushLeaf: makeBushLeafTexture(maxAniso),
    flowerWhite: makeFlowerClusterTexture('#fbf8ee', '#eab52b', 501, maxAniso),
    flowerRed: makeFlowerClusterTexture('#e24032', '#26140c', 502, maxAniso),
    flowerYellow: makeFlowerClusterTexture('#f7cf3a', '#8c5314', 503, maxAniso),
    wheatClump: makeWheatClumpTexture(maxAniso),
  };
}
