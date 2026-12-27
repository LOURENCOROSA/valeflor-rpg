import * as THREE from 'three';
import { generateTextureMaps, type TextureKind, type TexResponse } from '../workers/texWorker';
import type { RealPbrMaps } from './assets';
import { buildFoliageTextures, type FoliageTextureBundle } from './foliageTextures';

export interface TexturePair {
  albedo: THREE.Texture;
  normal: THREE.Texture;
}

export type TextureBundle = Record<TextureKind, TexturePair> & {
  glowSprite: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  flameSprite: THREE.CanvasTexture;
  emberSprite: THREE.CanvasTexture;
  foliage: FoliageTextureBundle;
};

const TEXTURE_SPECS: Array<{ kind: TextureKind; size: number; seed: number; repeat: number }> = [
  { kind: 'grass', size: 512, seed: 101, repeat: 24 },
  { kind: 'dirt', size: 512, seed: 202, repeat: 22 },
  { kind: 'cobble', size: 512, seed: 303, repeat: 18 },
  { kind: 'stoneWall', size: 512, seed: 404, repeat: 2.5 },
  { kind: 'plaster', size: 256, seed: 505, repeat: 2 },
  { kind: 'roofTile', size: 512, seed: 606, repeat: 3.5 },
  { kind: 'wood', size: 512, seed: 707, repeat: 2 },
  { kind: 'rock', size: 512, seed: 757, repeat: 8 },
  { kind: 'sand', size: 256, seed: 909, repeat: 16 },
  { kind: 'bark', size: 256, seed: 959, repeat: 2 },
  { kind: 'wheat', size: 256, seed: 808, repeat: 4 },
];

function makeDataTexture(
  data: Uint8ClampedArray,
  size: number,
  repeat: number,
  maxAniso: number,
  isColor: boolean
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function makeGlowSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 240, 190, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 185, 85, 0.58)');
  grad.addColorStop(0.65, 'rgba(255, 140, 40, 0.16)');
  grad.addColorStop(1, 'rgba(255, 120, 20, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSmokePuff(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(250, 250, 252, 0.85)');
  grad.addColorStop(0.45, 'rgba(235, 238, 242, 0.42)');
  grad.addColorStop(1, 'rgba(225, 230, 238, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFlameSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  // Soft outer red-orange glow
  const outer = ctx.createRadialGradient(64, 80, 6, 64, 72, 54);
  outer.addColorStop(0, 'rgba(255, 195, 75, 0.92)');
  outer.addColorStop(0.48, 'rgba(245, 110, 20, 0.48)');
  outer.addColorStop(1, 'rgba(235, 70, 12, 0.0)');
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, 128, 128);

  // Teardrop flame tongue
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(64, 14);
  ctx.bezierCurveTo(86, 44, 98, 76, 86, 98);
  ctx.bezierCurveTo(78, 112, 50, 112, 42, 98);
  ctx.bezierCurveTo(30, 76, 42, 44, 64, 14);
  ctx.closePath();
  const bodyGrad = ctx.createRadialGradient(64, 86, 6, 64, 68, 48);
  bodyGrad.addColorStop(0, 'rgba(255, 252, 215, 1.0)');
  bodyGrad.addColorStop(0.38, 'rgba(255, 188, 56, 0.92)');
  bodyGrad.addColorStop(0.75, 'rgba(255, 115, 24, 0.55)');
  bodyGrad.addColorStop(1, 'rgba(235, 70, 12, 0.0)');
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeEmberSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 245, 190, 1.0)');
  grad.addColorStop(0.35, 'rgba(255, 150, 35, 0.72)');
  grad.addColorStop(0.7, 'rgba(255, 100, 15, 0.22)');
  grad.addColorStop(1, 'rgba(255, 80, 10, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function buildProceduralTextures(
  maxAniso: number,
  onProgress?: (fraction: number) => void
): Promise<TextureBundle> {
  const results = new Map<TextureKind, TexturePair>();

  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('../workers/texWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }

  if (worker) {
    try {
      await new Promise<void>((resolve, reject) => {
        let done = 0;
        const timer = window.setTimeout(() => reject(new Error('texWorker timeout')), 14000);
        worker!.onmessage = (ev: MessageEvent<TexResponse>) => {
          const { kind, size, albedo, normal } = ev.data;
          const spec = TEXTURE_SPECS.find((s) => s.kind === kind);
          const rep = spec?.repeat ?? 2;
          results.set(kind, {
            albedo: makeDataTexture(albedo, size, rep, maxAniso, true),
            normal: makeDataTexture(normal, size, rep, maxAniso, false),
          });
          done++;
          onProgress?.(done / TEXTURE_SPECS.length);
          if (done >= TEXTURE_SPECS.length) {
            window.clearTimeout(timer);
            resolve();
          }
        };
        worker!.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('texWorker error'));
        };
        TEXTURE_SPECS.forEach((spec, idx) => {
          worker!.postMessage({ id: idx, kind: spec.kind, size: spec.size, seed: spec.seed });
        });
      });
    } catch {
      results.clear();
    } finally {
      worker.terminate();
    }
  }

  if (results.size < TEXTURE_SPECS.length) {
    for (let i = 0; i < TEXTURE_SPECS.length; i++) {
      const spec = TEXTURE_SPECS[i];
      if (!results.has(spec.kind)) {
        const { albedo, normal } = generateTextureMaps(spec.kind, spec.size, spec.seed);
        results.set(spec.kind, {
          albedo: makeDataTexture(albedo, spec.size, spec.repeat, maxAniso, true),
          normal: makeDataTexture(normal, spec.size, spec.repeat, maxAniso, false),
        });
      }
      onProgress?.((i + 1) / TEXTURE_SPECS.length);
    }
  }

  const bundle = Object.fromEntries(results.entries()) as unknown as TextureBundle;
  bundle.glowSprite = makeGlowSprite();
  bundle.smokePuff = makeSmokePuff();
  bundle.flameSprite = makeFlameSprite();
  bundle.emberSprite = makeEmberSprite();
  bundle.foliage = buildFoliageTextures(maxAniso);
  return bundle;
}

export function applyRealPbrMaps(bundle: TextureBundle, pbr: RealPbrMaps): void {
  if (pbr.cobble) bundle.cobble = pbr.cobble;
  if (pbr.rock) bundle.rock = pbr.rock;
}
