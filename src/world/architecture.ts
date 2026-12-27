import * as THREE from 'three';
import { instantiateProp, type AssetLibrary } from '../engine/assets';
import type { BoxCollider } from '../engine/types';
import type { TextureBundle } from '../engine/textures';
import { getTerrainHeight, SEA_LEVEL } from './terrain';

export interface DynamicLightRig {
  lanternBulbs: THREE.MeshStandardMaterial[];
  lanternHalos: THREE.Sprite[];
  lanternLights: Array<{ light: THREE.PointLight; baseIntensity: number }>;
  campfires: Array<{
    group: THREE.Group;
    flames: THREE.Sprite[];
    embers: Array<{ sprite: THREE.Sprite; phase: number; radius: number; speed: number }>;
    halo: THREE.Sprite;
    light: THREE.PointLight;
    basePos: THREE.Vector3;
    scale: number;
  }>;
  smokePuffs: Array<{ sprite: THREE.Sprite; origin: THREE.Vector3; phase: number }>;
  banners: Array<{ mesh: THREE.Mesh; baseRotZ: number; phase: number }>;
  archeryWorldTargets: Array<{ id: string; group: THREE.Group; pos: THREE.Vector3; radius: number }>;
  dummyWorldTargets: Array<{ id: string; group: THREE.Group; pos: THREE.Vector3 }>;
}

function makeBannerTexture(symbol: 'trident' | 'sword', bgColor: string, fgColor: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 64, 128);
  ctx.strokeStyle = '#3a1b10';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 60, 124);

  ctx.fillStyle = fgColor;
  ctx.fillRect(29, 24, 6, 78);
  ctx.fillRect(16, 46, 32, 6);
  if (symbol === 'trident') {
    ctx.fillRect(16, 24, 5, 24);
    ctx.fillRect(43, 24, 5, 24);
  } else {
    ctx.beginPath();
    ctx.moveTo(32, 12);
    ctx.lineTo(42, 27);
    ctx.lineTo(22, 27);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTargetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rings = ['#f4ecd8', '#c63628', '#f4ecd8', '#c63628', '#d9a426'];
  const radii = [62, 48, 34, 21, 10];
  ctx.fillStyle = '#5a3a22';
  ctx.fillRect(0, 0, 128, 128);
  radii.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(64, 64, r, 0, Math.PI * 2);
    ctx.fillStyle = rings[idx];
    ctx.fill();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStripedCanopyTexture(c1: string, c2: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? c1 : c2;
    ctx.fillRect(i * 16, 0, 16, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildVillageArchitecture(
  textures: TextureBundle,
  colliders: BoxCollider[],
  assets?: AssetLibrary
): { group: THREE.Group; dynamics: DynamicLightRig } {
  const group = new THREE.Group();
  const lanternBulbs: THREE.MeshStandardMaterial[] = [];
  const lanternHalos: THREE.Sprite[] = [];
  const lanternLights: Array<{ light: THREE.PointLight; baseIntensity: number }> = [];
  const campfires: DynamicLightRig['campfires'] = [];
  const smokePuffs: DynamicLightRig['smokePuffs'] = [];
  const banners: DynamicLightRig['banners'] = [];
  const archeryWorldTargets: DynamicLightRig['archeryWorldTargets'] = [];
  const dummyWorldTargets: DynamicLightRig['dummyWorldTargets'] = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall.albedo,
    normalMap: textures.stoneWall.normal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    color: '#d4d6da',
    roughness: 0.85,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: textures.rock.albedo,
    normalMap: textures.rock.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    color: '#8f949a',
    roughness: 0.9,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    map: textures.plaster.albedo,
    normalMap: textures.plaster.normal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: '#f5ebd8',
    roughness: 0.84,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.wood.albedo,
    normalMap: textures.wood.normal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: '#b47e52',
    roughness: 0.82,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: textures.wood.albedo,
    normalMap: textures.wood.normal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    color: '#6e492e',
    roughness: 0.85,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofTile.albedo,
    normalMap: textures.roofTile.normal,
    normalScale: new THREE.Vector2(1.25, 1.25),
    color: '#d25630',
    roughness: 0.74,
  });
  const cottageRoofMat = new THREE.MeshStandardMaterial({
    map: textures.roofTile.albedo,
    normalMap: textures.roofTile.normal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    color: '#6e4538',
    roughness: 0.8,
  });
  const glowWindowMat = new THREE.MeshStandardMaterial({
    color: '#ffe094',
    emissive: '#ffaa38',
    emissiveIntensity: 1.55,
    roughness: 0.35,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#464d56',
    roughness: 0.42,
    metalness: 0.76,
  });
  const mossCapMat = new THREE.MeshStandardMaterial({
    map: textures.grass.albedo,
    color: '#639a38',
    roughness: 0.92,
  });

  const redBannerMat = new THREE.MeshStandardMaterial({
    map: makeBannerTexture('trident', '#c42222', '#170907'),
    side: THREE.DoubleSide,
    roughness: 0.72,
  });
  const whiteBannerMat = new THREE.MeshStandardMaterial({
    map: makeBannerTexture('sword', '#efe7d6', '#1d1c19'),
    side: THREE.DoubleSide,
    roughness: 0.72,
  });
  const targetMat = new THREE.MeshStandardMaterial({ map: makeTargetTexture(), roughness: 0.72 });

  const addBoxCollider = (cx: number, cz: number, sx: number, sz: number, maxY?: number) => {
    colliders.push({
      minX: cx - sx * 0.5,
      maxX: cx + sx * 0.5,
      minZ: cz - sz * 0.5,
      maxZ: cz + sz * 0.5,
      maxY,
    });
  };

  // Soft procedural contact-shadow apron to ground structures into grass & dirt
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sctx = shadowCanvas.getContext('2d')!;
  const sgrad = sctx.createRadialGradient(32, 32, 6, 32, 32, 31);
  sgrad.addColorStop(0, 'rgba(10, 14, 10, 0.56)');
  sgrad.addColorStop(0.65, 'rgba(10, 14, 10, 0.28)');
  sgrad.addColorStop(1, 'rgba(10, 14, 10, 0.0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 64, 64);
  const contactShadowTex = new THREE.CanvasTexture(shadowCanvas);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const addContactShadow = (cx: number, cz: number, sx: number, sz: number, rotY = 0) => {
    const cy = getTerrainHeight(cx, cz) + 0.03;
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), contactShadowMat);
    decal.rotation.x = -Math.PI / 2;
    decal.rotation.z = -rotY;
    decal.position.set(cx, cy, cz);
    group.add(decal);
  };

  const addLantern = (x: number, y: number, z: number, withPointLight = false, range = 11, intensity = 2.2) => {
    const lGroup = new THREE.Group();
    lGroup.position.set(x, y, z);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.14), ironMat);
    lGroup.add(post);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#ffebb3',
      emissive: '#ffa133',
      emissiveIntensity: 2.3,
      roughness: 0.25,
    });
    lanternBulbs.push(bulbMat);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), bulbMat);
    bulb.position.y = 0.22;
    lGroup.add(bulb);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.18, 4), ironMat);
    cap.rotation.y = Math.PI / 4;
    cap.position.y = 0.42;
    lGroup.add(cap);

    const haloMat = new THREE.SpriteMaterial({
      map: textures.glowSprite,
      color: '#ffb95e',
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(0, 0.24, 0);
    halo.scale.set(1.9, 1.9, 1.9);
    lGroup.add(halo);
    lanternHalos.push(halo);

    if (withPointLight) {
      const pl = new THREE.PointLight('#ffa03b', intensity, range, 1.5);
      pl.position.set(0, 0.25, 0);
      lGroup.add(pl);
      lanternLights.push({ light: pl, baseIntensity: intensity });
    }
    group.add(lGroup);
  };

  const addCampfire = (x: number, z: number, scale = 1.0) => {
    const y = getTerrainHeight(x, z);
    const cf = new THREE.Group();
    cf.position.set(x, y, z);

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (i % 2) * 0.08;
      const rad = (0.86 + (i % 3) * 0.06) * scale;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry((0.23 + (i % 2) * 0.05) * scale, 0), darkStoneMat);
      stone.position.set(Math.cos(a) * rad, 0.11 * scale, Math.sin(a) * rad);
      stone.rotation.set(i * 0.7, a, i * 0.4);
      stone.scale.set(1.15, 0.78, 1.0);
      stone.castShadow = true;
      stone.receiveShadow = true;
      cf.add(stone);
    }

    const emberBed = new THREE.Mesh(
      new THREE.CircleGeometry(0.62 * scale, 12),
      new THREE.MeshStandardMaterial({
        color: '#3a1408',
        emissive: '#ff4808',
        emissiveIntensity: 1.9,
        roughness: 0.7,
      })
    );
    emberBed.rotation.x = -Math.PI / 2;
    emberBed.position.y = 0.05 * scale;
    cf.add(emberBed);

    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.095 * scale, 0.125 * scale, 1.32 * scale, 8), darkWoodMat);
      log.position.set(Math.cos(ang) * 0.14 * scale, 0.22 * scale, Math.sin(ang) * 0.14 * scale);
      log.rotation.order = 'YXZ';
      log.rotation.y = ang;
      log.rotation.z = Math.PI / 2 - 0.24;
      log.castShadow = true;
      cf.add(log);
    }

    const flames: THREE.Sprite[] = [];
    const flameColors = ['#ff7818', '#ffb230', '#fff090', '#ff8c20', '#ffd058'];
    for (let i = 0; i < 5; i++) {
      const fSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.flameSprite,
          color: flameColors[i],
          transparent: true,
          opacity: i === 2 ? 0.94 : 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const offsetX = ((i - 2) * 0.12) * scale;
      const offsetZ = ((i % 2 === 0 ? 1 : -1) * 0.08) * scale;
      fSprite.position.set(offsetX, (0.72 + (i % 3) * 0.12) * scale, offsetZ);
      fSprite.scale.set((0.88 + (i % 2) * 0.22) * scale, (1.28 + (i % 3) * 0.24) * scale, 1);
      cf.add(fSprite);
      flames.push(fSprite);
    }

    const embers: Array<{ sprite: THREE.Sprite; phase: number; radius: number; speed: number }> = [];
    for (let i = 0; i < 8; i++) {
      const eSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.emberSprite,
          color: '#ffcf66',
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      eSprite.scale.setScalar(0.16 * scale);
      cf.add(eSprite);
      embers.push({
        sprite: eSprite,
        phase: i * 0.137,
        radius: (0.15 + (i % 4) * 0.09) * scale,
        speed: 0.42 + (i % 3) * 0.12,
      });
    }

    for (let p = 0; p < 3; p++) {
      const smoke = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.smokePuff,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        })
      );
      group.add(smoke);
      smokePuffs.push({ sprite: smoke, origin: new THREE.Vector3(x, y + 1.5 * scale, z), phase: p * 1.15 + x * 0.1 });
    }

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glowSprite,
        color: '#ff9638',
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.position.set(0, 0.85 * scale, 0);
    halo.scale.set(3.2 * scale, 3.2 * scale, 3.2 * scale);
    cf.add(halo);

    const light = new THREE.PointLight('#ff8426', 4.8 * scale, 18, 1.45);
    light.position.set(0, 1.2 * scale, 0);
    cf.add(light);

    group.add(cf);
    campfires.push({ group: cf, flames, embers, halo, light, basePos: new THREE.Vector3(x, y, z), scale });
  };

  // =========================================================================
  // 1. WESTERN RETAINING STONE CLIFF WALL (buttressed ashlar wall + moss lip)
  // =========================================================================
  const cliffWall = new THREE.Mesh(new THREE.BoxGeometry(5.2, 8.2, 36.5), stoneMat);
  cliffWall.position.set(-25.2, 3.6, -1);
  cliffWall.castShadow = true;
  cliffWall.receiveShadow = true;
  group.add(cliffWall);

  // Sloped stone buttresses along the retaining wall
  for (let bz = -16; bz <= 14; bz += 6) {
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7.6, 1.6), stoneMat);
    buttress.position.set(-22.5, 3.3, bz);
    buttress.rotation.z = 0.08;
    buttress.castShadow = true;
    buttress.receiveShadow = true;
    group.add(buttress);
  }
  const cliffMossLip = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.45, 36.8), mossCapMat);
  cliffMossLip.position.set(-25.2, 7.72, -1);
  cliffMossLip.receiveShadow = true;
  group.add(cliffMossLip);

  // =========================================================================
  // 2. QUARTEL / STONE TRAINING FORT (SW, x: -21..-5, z: 5..19)
  // =========================================================================
  const fortY = getTerrainHeight(-13, 12);
  const fortGroup = new THREE.Group();
  fortGroup.position.set(0, fortY, 0);
  group.add(fortGroup);

  const addFortWall = (cx: number, cz: number, len: number, thick: number, height: number, rotY = 0) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, height, thick), stoneMat);
    wall.position.set(cx, height * 0.5 - 0.2, cz);
    wall.rotation.y = rotY;
    wall.castShadow = true;
    wall.receiveShadow = true;
    fortGroup.add(wall);

    // Stone base plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(len + 0.22, 0.55, thick + 0.28), darkStoneMat);
    plinth.position.set(cx, 0.12, cz);
    plinth.rotation.y = rotY;
    plinth.receiveShadow = true;
    fortGroup.add(plinth);

    // Merlons with capstones
    const merlons = Math.max(2, Math.floor(len / 1.75));
    for (let i = 0; i < merlons; i++) {
      const t = (i + 0.5) / merlons - 0.5;
      const lx = Math.cos(rotY) * t * len;
      const lz = -Math.sin(rotY) * t * len;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.58, thick + 0.12), stoneMat);
      m.position.set(cx + lx, height + 0.05, cz + lz);
      m.rotation.y = rotY;
      m.castShadow = true;
      fortGroup.add(m);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.12, thick + 0.24), darkStoneMat);
      cap.position.set(cx + lx, height + 0.36, cz + lz);
      cap.rotation.y = rotY;
      fortGroup.add(cap);
    }

    if (Math.abs(rotY) < 0.1) {
      addBoxCollider(cx, cz, len, thick);
    } else {
      addBoxCollider(cx, cz, thick, len);
    }
  };

  addFortWall(-21, 12, 14, 1.3, 2.7, Math.PI / 2);
  addFortWall(-13, 5, 16, 1.3, 2.7, 0);
  addFortWall(-13, 19, 16, 1.3, 2.7, 0);
  addFortWall(-5, 7.6, 5.2, 1.3, 2.7, Math.PI / 2);
  addFortWall(-5, 16.4, 5.2, 1.3, 2.7, Math.PI / 2);

  // Corner stone buttress towers
  for (const [cx, cz] of [
    [-21, 5],
    [-21, 19],
    [-5, 5],
    [-5, 19],
  ] as Array<[number, number]>) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(1.85, 3.25, 1.85), stoneMat);
    corner.position.set(cx, 1.45, cz);
    corner.castShadow = true;
    corner.receiveShadow = true;
    fortGroup.add(corner);
  }

  // Watchtower / Fort Accents (KayKit sculpted tower + arrow buckets + red flags)
  const gltfTower = assets ? instantiateProp(assets, 'building_tower_A_red', 6.4, 0.2) : null;
  if (gltfTower) {
    gltfTower.position.set(-14.5, 0, 5.2);
    fortGroup.add(gltfTower);
  } else {
    for (const [px, pz] of [
      [-16.5, 4.4],
      [-12.5, 4.4],
      [-16.5, 6.2],
      [-12.5, 6.2],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.3, 0.24), darkWoodMat);
      post.position.set(px, 3.6, pz);
      post.castShadow = true;
      fortGroup.add(post);
    }
    const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(3.3, 1.45, 4), darkWoodMat);
    towerRoof.rotation.y = Math.PI / 4;
    towerRoof.scale.set(1.25, 1, 0.85);
    towerRoof.position.set(-14.5, 5.25, 5.3);
    towerRoof.castShadow = true;
    fortGroup.add(towerRoof);
  }
  if (assets) {
    const arrowBucket = instantiateProp(assets, 'bucket_arrows', 0.9, 0.05);
    if (arrowBucket) {
      arrowBucket.position.set(-17.2, 0.05, 9.8);
      fortGroup.add(arrowBucket);
    }
    for (const [fx, fz] of [
      [-6.5, 9.2],
      [-6.5, 14.8],
    ]) {
      const flag = instantiateProp(assets, 'flag_red', 2.4, 0.05);
      if (flag) {
        flag.position.set(fx, 0, fz);
        fortGroup.add(flag);
      }
    }
  }

  // Wooden Gatehouse Arch at East opening (-5, 12)
  for (const gz of [10.3, 13.7]) {
    const gatePillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.7, 0.45), darkWoodMat);
    gatePillar.position.set(-5, 1.85, gz);
    gatePillar.castShadow = true;
    fortGroup.add(gatePillar);
  }
  const gateRoof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 1.1, 4), darkWoodMat);
  gateRoof.rotation.y = Math.PI / 4;
  gateRoof.scale.set(0.65, 1, 1.45);
  gateRoof.position.set(-5, 4.1, 12);
  gateRoof.castShadow = true;
  fortGroup.add(gateRoof);

  // Animated Red & White Banners along Fort Walls
  const bannerCoords: Array<[number, number, number, boolean]> = [
    [-5.75, 10.9, Math.PI / 2, false],
    [-5.75, 13.1, Math.PI / 2, true],
    [-4.28, 7.6, Math.PI / 2, true],
    [-4.28, 16.4, Math.PI / 2, true],
    [-9.5, 19.72, 0, true],
    [-16.5, 19.72, 0, true],
    [-10, 5.72, 0, true],
    [-17, 5.72, 0, true],
  ];
  bannerCoords.forEach(([bx, bz, rot, isRed], idx) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 1.72, 1, 4), isRed ? redBannerMat : whiteBannerMat);
    b.position.set(bx, 1.65, bz);
    b.rotation.y = rot;
    b.castShadow = true;
    fortGroup.add(b);
    banners.push({ mesh: b, baseRotZ: 0, phase: idx * 0.9 });
  });

  addLantern(-5, fortY + 3.0, 10.3, true, 13, 2.4);
  addLantern(-5, fortY + 3.0, 13.7, true, 12, 2.0);
  addLantern(-21, fortY + 3.3, 19, true, 12, 2.0);
  addLantern(-5, fortY + 3.3, 19, false);

  // Training Dummies & Archery Targets
  const addDummy = (id: string, x: number, z: number, rotY: number) => {
    const dy = getTerrainHeight(x, z);
    const dg = new THREE.Group();
    dg.position.set(x, dy, z);
    dg.rotation.y = rotY;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.6, 8), darkWoodMat);
    post.position.y = 0.8;
    const strawMat = new THREE.MeshStandardMaterial({ color: '#c8a76d', roughness: 0.9 });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.85, 10), strawMat);
    torso.position.y = 1.25;
    const arms = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.16), darkWoodMat);
    arms.position.y = 1.45;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), strawMat);
    head.position.y = 1.85;
    dg.add(post, torso, arms, head);
    dg.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    group.add(dg);
    dummyWorldTargets.push({ id, group: dg, pos: new THREE.Vector3(x, dy + 1.2, z) });
  };
  addDummy('dummy-1', -15.5, 11.5, 0.6);
  addDummy('dummy-2', -15.5, 15.0, 0.3);
  addDummy('dummy-3', -11.5, 15.8, -0.4);

  const addArcheryTarget = (id: string, x: number, z: number, rotY: number) => {
    const ty = getTerrainHeight(x, z);
    const tg = new THREE.Group();
    tg.position.set(x, ty, z);
    tg.rotation.y = rotY;

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), darkWoodMat);
    legL.position.set(-0.35, 0.72, -0.15);
    legL.rotation.z = -0.14;
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), darkWoodMat);
    legR.position.set(0.35, 0.72, -0.15);
    legR.rotation.z = 0.14;
    const legBack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.55, 0.12), darkWoodMat);
    legBack.position.set(0, 0.72, -0.45);
    legBack.rotation.x = 0.35;

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.18, 24), targetMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.set(0, 1.28, 0);
    disc.castShadow = true;
    tg.add(legL, legR, legBack, disc);
    group.add(tg);
    archeryWorldTargets.push({ id, group: tg, pos: new THREE.Vector3(x, ty + 1.28, z), radius: 0.75 });
  };
  addArcheryTarget('target-1', -18.5, 8.2, 0.7);
  addArcheryTarget('target-2', -18.5, 12.2, 0.7);
  addArcheryTarget('target-3', -6.8, 3.2, 0.25);

  // =========================================================================
  // 3. CASA DA BOTICÁRIA (Center-West cottage, x: -14, z: -8)
  // =========================================================================
  const cotY = getTerrainHeight(-14, -8);
  const gltfCottage = assets ? instantiateProp(assets, 'building_home_A_red', 5.8, 0.3) : null;
  if (gltfCottage) {
    gltfCottage.position.set(-14, cotY, -8);
    gltfCottage.rotation.y = 0.22;
    group.add(gltfCottage);
  } else {
    const cottage = new THREE.Group();
    cottage.position.set(-14, cotY, -8);
    cottage.rotation.y = 0.22;

    const cotBase = new THREE.Mesh(new THREE.BoxGeometry(6.35, 0.45, 4.95), stoneMat);
    cotBase.position.y = 0.22;
    cottage.add(cotBase);

    const cotBody = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.1, 4.8), plasterMat);
    cotBody.position.y = 1.75;
    cotBody.castShadow = true;
    cotBody.receiveShadow = true;
    cottage.add(cotBody);

    for (const bx of [-3.06, 0, 3.06]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.15, 4.94), darkWoodMat);
      beam.position.set(bx, 1.75, 0);
      cottage.add(beam);
    }
    const cotRoof = new THREE.Mesh(new THREE.ConeGeometry(5.0, 2.35, 4), cottageRoofMat);
    cotRoof.rotation.y = Math.PI / 4;
    cotRoof.scale.set(1.26, 1, 1.0);
    cotRoof.position.y = 4.45;
    cotRoof.castShadow = true;
    cottage.add(cotRoof);

    const cotDoor = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.9, 0.18), darkWoodMat);
    cotDoor.position.set(0, 1.0, 2.42);
    cottage.add(cotDoor);

    for (const wx of [-1.7, 1.7]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.14, 1.04, 0.2), darkWoodMat);
      frame.position.set(wx, 1.8, 2.4);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.22), glowWindowMat);
      win.position.set(wx, 1.8, 2.41);
      cottage.add(frame, win);
    }
    group.add(cottage);
  }
  addContactShadow(-14, -8, 8.2, 6.8, 0.22);
  addBoxCollider(-14, -8, 6.4, 5.2);
  addLantern(-12.5, cotY + 2.1, -5.2, true, 10, 1.8);

  // =========================================================================
  // 4. ESTALAGEM DO PINHEIRO DOURADO (Main Tavern, x: 6, z: -18)
  // =========================================================================
  const tavY = getTerrainHeight(6, -18);
  const gltfTavern = assets ? instantiateProp(assets, 'building_tavern_red', 9.6, 0.45) : null;
  if (gltfTavern) {
    gltfTavern.position.set(6, tavY, -18);
    gltfTavern.rotation.y = -0.14;
    group.add(gltfTavern);
    for (const cx of [-2.4, 2.2]) {
      const worldChim = new THREE.Vector3(6 + cx, tavY + 8.8, -18 - 0.5);
      for (let p = 0; p < 6; p++) {
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: textures.smokePuff,
            transparent: true,
            opacity: 0.45,
            depthWrite: false,
          })
        );
        group.add(sprite);
        smokePuffs.push({ sprite, origin: worldChim, phase: p * 1.1 + cx });
      }
    }
  } else {
    const tavern = new THREE.Group();
    tavern.position.set(6, tavY, -18);
    tavern.rotation.y = -0.14;
    const tavBase = new THREE.Mesh(new THREE.BoxGeometry(12.2, 2.45, 7.6), stoneMat);
    tavBase.position.y = 1.22;
    tavBase.castShadow = true;
    const tavUpper = new THREE.Mesh(new THREE.BoxGeometry(12.6, 2.8, 8.0), plasterMat);
    tavUpper.position.y = 3.72;
    tavUpper.castShadow = true;
    const roofSlopeL = new THREE.Mesh(new THREE.BoxGeometry(13.9, 0.32, 5.65), roofMat);
    roofSlopeL.position.set(0, 6.25, -2.05);
    roofSlopeL.rotation.x = 0.56;
    const roofSlopeR = new THREE.Mesh(new THREE.BoxGeometry(13.9, 0.32, 5.65), roofMat);
    roofSlopeR.position.set(0, 6.25, 2.05);
    roofSlopeR.rotation.x = -0.56;
    tavern.add(tavBase, tavUpper, roofSlopeL, roofSlopeR);
    group.add(tavern);
  }
  addContactShadow(6, -18, 14.5, 10.5, -0.14);
  addContactShadow(2, 4, 7.2, 6.2, 0);
  addContactShadow(-13, 12, 19.5, 17.5, 0);
  addBoxCollider(6, -18, 11.8, 7.8);
  addLantern(2.0, tavY + 2.1, -12.6, true, 14, 2.5);
  addLantern(8.5, tavY + 2.1, -13.0, true, 12, 2.2);

  addCampfire(0, -8, 1.15);
  for (const [bx, bz, ry] of [
    [-2.5, -8, Math.PI / 2],
    [2.5, -8, Math.PI / 2],
    [0, -5.4, 0],
  ] as Array<[number, number, number]>) {
    const by = getTerrainHeight(bx, bz);
    const bench = new THREE.Group();
    bench.position.set(bx, by, bz);
    bench.rotation.y = ry;

    const topLog = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 2.2, 10), woodMat);
    topLog.rotation.z = Math.PI / 2;
    topLog.scale.set(0.85, 1, 1.15);
    topLog.position.y = 0.42;
    topLog.castShadow = true;
    topLog.receiveShadow = true;
    bench.add(topLog);

    for (const lx of [-0.78, 0.78]) {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.42, 8), darkWoodMat);
      stump.position.set(lx, 0.21, 0);
      stump.castShadow = true;
      stump.receiveShadow = true;
      bench.add(stump);
    }
    group.add(bench);
  }

  // Sculpted Market Stall
  const gltfMarket = assets ? instantiateProp(assets, 'building_market_red', 4.4, 0.25) : null;
  if (gltfMarket) {
    gltfMarket.position.set(-4.8, getTerrainHeight(-4.8, -11.6), -11.6);
    gltfMarket.rotation.y = 0.35;
    group.add(gltfMarket);
    addBoxCollider(-4.8, -11.6, 3.8, 2.8);
  } else {
    const stallDefs: Array<[number, number, string, string]> = [
      [-6.5, -11.5, '#c23428', '#f5e8cc'],
      [-2.2, -11.8, '#2e7d47', '#f5e8cc'],
    ];
    for (const [sx, sz, c1, c2] of stallDefs) {
      const sy = getTerrainHeight(sx, sz);
      const stall = new THREE.Group();
      stall.position.set(sx, sy, sz);
      const table = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1.2), woodMat);
      table.position.y = 0.45;
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(2.75, 0.16, 1.65),
        new THREE.MeshStandardMaterial({ map: makeStripedCanopyTexture(c1, c2), roughness: 0.85 })
      );
      canopy.position.y = 2.35;
      canopy.rotation.x = 0.15;
      stall.add(table, canopy);
      group.add(stall);
      addBoxCollider(sx, sz, 2.4, 1.3);
    }
  }

  // =========================================================================
  // 5. FERRARIA DE BORIN (Blacksmith Workshop, x: 2, z: 4)
  // =========================================================================
  const forgeY = getTerrainHeight(2, 4);
  const gltfForge = assets ? instantiateProp(assets, 'building_blacksmith_red', 5.2, 0.28) : null;
  if (gltfForge) {
    gltfForge.position.set(2, forgeY, 4);
    gltfForge.rotation.y = -0.35;
    group.add(gltfForge);
    addBoxCollider(2, 4, 6.6, 6.4);
  } else {
    const forge = new THREE.Group();
    forge.position.set(2, forgeY, 4);
    const fwBack = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.65, 0.45), plasterMat);
    fwBack.position.set(0, 0.82, 2.2);
    forge.add(fwBack);
    group.add(forge);
    addBoxCollider(2, 6.2, 5.2, 0.8);
  }
  addLantern(4.2, forgeY + 1.85, 5.4, true, 11, 2.1);

  // =========================================================================
  // 6. WOODEN PALISADE & FENCES
  // =========================================================================
  const addFenceLine = (ax: number, az: number, bx: number, bz: number, tall = false, collide = true) => {
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.floor(len / 2.1));
    const angle = Math.atan2(bx - ax, bz - az);
    const h = tall ? 2.15 : 1.08;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = THREE.MathUtils.lerp(ax, bx, t);
      const pz = THREE.MathUtils.lerp(az, bz, t);
      const py = getTerrainHeight(px, pz);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.18), darkWoodMat);
      post.position.set(px, py + h * 0.5, pz);
      post.castShadow = true;
      group.add(post);

      if (tall && i < steps) {
        const subSteps = 3;
        for (let k = 1; k <= subSteps; k++) {
          const st = (i + k / (subSteps + 1)) / steps;
          const sx = THREE.MathUtils.lerp(ax, bx, st);
          const sz = THREE.MathUtils.lerp(az, bz, st);
          const sy = getTerrainHeight(sx, sz);
          const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, h - 0.15, 5), woodMat);
          stake.position.set(sx, sy + (h - 0.15) * 0.5, sz);
          stake.castShadow = true;
          group.add(stake);
        }
      }
    }

    const railH = tall ? [0.65, 1.35, 1.85] : [0.42, 0.86];
    const midX = (ax + bx) * 0.5;
    const midZ = (az + bz) * 0.5;
    const midY = getTerrainHeight(midX, midZ);
    for (const ry of railH) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, len), woodMat);
      rail.position.set(midX, midY + ry, midZ);
      rail.rotation.y = angle;
      rail.castShadow = true;
      group.add(rail);
    }

    if (collide) {
      const segs = Math.max(1, Math.ceil(len / 3));
      for (let i = 0; i < segs; i++) {
        const t = (i + 0.5) / segs;
        const cx = THREE.MathUtils.lerp(ax, bx, t);
        const cz = THREE.MathUtils.lerp(az, bz, t);
        addBoxCollider(cx, cz, 0.8, 0.8);
      }
    }
  };

  addFenceLine(16, -7, 30, -7);
  addFenceLine(30, -7, 30, 5);
  addFenceLine(30, 5, 16, 5);
  addFenceLine(16, 5, 16, 1.5);
  addFenceLine(16, -2.5, 16, -7);

  addFenceLine(-11, 5, -11, -2, true);
  addFenceLine(-2, -1, 14, -1);

  // =========================================================================
  // 7. ENTRADA DA MINA DE FERRO (SE hillside, x: 35.5, z: 14)
  // =========================================================================
  const mineY = getTerrainHeight(33.5, 14);
  const gltfMine = assets ? instantiateProp(assets, 'building_mine_red', 6.4, 0.3) : null;
  if (gltfMine) {
    gltfMine.position.set(35.5, mineY, 14);
    gltfMine.rotation.y = -Math.PI / 2;
    group.add(gltfMine);
  }
  const mine = new THREE.Group();
  mine.position.set(35.5, mineY, 14);
  mine.rotation.y = -Math.PI / 2;

  if (!gltfMine) {
    const archL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.7, 2.6), stoneMat);
    archL.position.set(-2.35, 1.85, 0);
    const archR = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.7, 2.6), stoneMat);
    archR.position.set(2.35, 1.85, 0);
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.35, 2.8), stoneMat);
    archTop.position.set(0, 3.9, 0);
    const darkVoid = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 3.15, 1.2),
      new THREE.MeshBasicMaterial({ color: '#08090c' })
    );
    darkVoid.position.set(0, 1.55, -0.7);
    mine.add(archL, archR, archTop, darkVoid);
  }

  for (const rx of [-0.65, 0.65]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 7.8), ironMat);
    rail.position.set(rx, 0.06, 2.4);
    mine.add(rail);
  }
  for (let i = 0; i < 8; i++) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.16), darkWoodMat);
    tie.position.set(0, 0.03, -0.5 + i * 0.9);
    mine.add(tie);
  }
  group.add(mine);
  addBoxCollider(36, 14, 3.5, 5.6);
  addLantern(33.5, mineY + 2.35, 11.8, true, 12, 2.5);
  addLantern(33.5, mineY + 2.35, 16.2, true, 12, 2.5);

  // =========================================================================
  // 8. CAVERNA DO MIRANTE (NE Hillside Campfire Cave, x: 24, z: -26)
  // =========================================================================
  const caveY = getTerrainHeight(24, -26);
  const caveGroup = new THREE.Group();
  caveGroup.position.set(24, caveY, -28.5);
  const caveL = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3, 1), darkStoneMat);
  caveL.position.set(-2.1, 1.4, 0);
  const caveR = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3, 1), darkStoneMat);
  caveR.position.set(2.1, 1.4, 0);
  const caveTop = new THREE.Mesh(new THREE.DodecahedronGeometry(2.7, 1), darkStoneMat);
  caveTop.scale.set(1.6, 0.85, 1.15);
  caveTop.position.set(0, 3.05, -0.3);
  const caveBack = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.5, 1.0), new THREE.MeshBasicMaterial({ color: '#0b0c10' }));
  caveBack.position.set(0, 1.25, -1.2);
  caveGroup.add(caveL, caveR, caveTop, caveBack);
  group.add(caveGroup);
  addCampfire(24, -24.5, 0.95);

  // =========================================================================
  // 9. CAIS DE PESCA E BARCO (South Coast Pier)
  // =========================================================================
  const pier = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 13), woodMat);
  deck.position.set(2, SEA_LEVEL + 1.05, 58);
  deck.castShadow = true;
  deck.receiveShadow = true;
  pier.add(deck);
  for (let z = 53; z <= 64; z += 2.7) {
    for (const px of [0.65, 3.35]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.4, 8), darkWoodMat);
      piling.position.set(px, SEA_LEVEL + 0.3, z);
      pier.add(piling);
    }
  }
  const boat = new THREE.Group();
  boat.position.set(5.6, SEA_LEVEL + 0.15, 62);
  boat.rotation.y = 0.25;
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.65, 3.8), woodMat);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.45), darkWoodMat);
  seat.position.y = 0.3;
  boat.add(hull, seat);
  pier.add(boat);
  group.add(pier);
  addLantern(0.7, SEA_LEVEL + 2.0, 64.2, true, 12, 2.2);

  for (const [cx, cz, ry] of [
    [-2.5, 14.5, 0.4],
    [13.5, 8.2, -0.5],
  ] as Array<[number, number, number]>) {
    const cy = getTerrainHeight(cx, cz);
    const cartG = new THREE.Group();
    cartG.position.set(cx, cy, cz);
    cartG.rotation.y = ry;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 2.1), woodMat);
    bed.position.y = 0.58;
    cartG.add(bed);
    for (const wx of [-0.78, 0.78]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.14, 14), darkWoodMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.45, 0);
      cartG.add(wheel);
    }
    cartG.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    group.add(cartG);
    addBoxCollider(cx, cz, 1.8, 2.1);
  }

  return {
    group,
    dynamics: {
      lanternBulbs,
      lanternHalos,
      lanternLights,
      campfires,
      smokePuffs,
      banners,
      archeryWorldTargets,
      dummyWorldTargets,
    },
  };
}
