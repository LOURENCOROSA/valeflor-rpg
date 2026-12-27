import * as THREE from 'three';
import { instantiateProp, type AssetLibrary } from '../engine/assets';
import type { BoxCollider, CylinderCollider } from '../engine/types';
import type { TextureBundle } from '../engine/textures';
import { MINE_CENTER_X, MINE_CENTER_Z, MINE_FLOOR_Y } from './mineInterior';
import { getTerrainHeight } from './terrain';

export type InteriorId = 'mine' | 'tavern' | 'forge' | 'cottage' | 'barracks';

export interface InteriorBounds {
  id: InteriorId;
  name: string;
  centerX: number;
  centerZ: number;
  floorY: number;
  shape: 'rect' | 'ellipse';
  halfW: number;
  halfD: number;
  ceilingY: number;
  maxCamDist: number;
  entrySpawn: { x: number; y: number; z: number; yaw: number };
  exitPortal: { x: number; z: number };
  surfacePortal: { x: number; z: number };
  surfaceReturn: { x: number; z: number; yaw: number };
}

export interface InteriorStation {
  id: string;
  interiorId: InteriorId;
  x: number;
  z: number;
  radius: number;
  label: string;
  action: 'rest' | 'forge' | 'alchemy' | 'cauldron' | 'map' | 'tavern-npc' | 'captain-npc';
}

export interface InteriorFlameFx {
  sprite: THREE.Sprite;
  baseX: number;
  baseW: number;
  baseH: number;
  phase: number;
}

export interface BuildingInteriorsRig {
  surfaceMarkersGroup: THREE.Group;
  interiorGroups: Record<Exclude<InteriorId, 'mine'>, THREE.Group>;
  stations: InteriorStation[];
  animatedFlames: InteriorFlameFx[];
  cauldronGlow: THREE.Mesh | null;
  portalMats: THREE.MeshBasicMaterial[];
}

export const INTERIOR_ZONES: Record<InteriorId, InteriorBounds> = {
  mine: {
    id: 'mine',
    name: 'Mina de Ferro — Câmara dos Cristais',
    centerX: MINE_CENTER_X,
    centerZ: MINE_CENTER_Z,
    floorY: MINE_FLOOR_Y,
    shape: 'ellipse',
    halfW: 14.2,
    halfD: 12.2,
    ceilingY: 8.5,
    maxCamDist: 9.5,
    entrySpawn: { x: 209.5, y: MINE_FLOOR_Y, z: 14, yaw: Math.PI / 2 },
    exitPortal: { x: 207.2, z: 14 },
    surfacePortal: { x: 32.8, z: 14 },
    surfaceReturn: { x: 31.2, z: 14, yaw: -Math.PI / 2 },
  },
  tavern: {
    id: 'tavern',
    name: 'Estalagem do Pinheiro Dourado',
    centerX: 220,
    centerZ: -40,
    floorY: -18,
    shape: 'rect',
    halfW: 7.4,
    halfD: 5.6,
    ceilingY: 5.8,
    maxCamDist: 6.4,
    entrySpawn: { x: 220, y: -18, z: -35.8, yaw: Math.PI },
    exitPortal: { x: 220, z: -34.7 },
    surfacePortal: { x: 5.4, z: -13.4 },
    surfaceReturn: { x: 5.4, z: -12.6, yaw: 0 },
  },
  forge: {
    id: 'forge',
    name: 'Ferraria de Borin',
    centerX: 220,
    centerZ: -75,
    floorY: -18,
    shape: 'rect',
    halfW: 5.6,
    halfD: 4.6,
    ceilingY: 5.2,
    maxCamDist: 5.6,
    entrySpawn: { x: 220, y: -18, z: -71.6, yaw: Math.PI },
    exitPortal: { x: 220, z: -70.6 },
    surfacePortal: { x: 2.2, z: 7.7 },
    surfaceReturn: { x: 2.2, z: 8.5, yaw: 0 },
  },
  cottage: {
    id: 'cottage',
    name: 'Casa da Boticária Mira',
    centerX: 220,
    centerZ: -110,
    floorY: -18,
    shape: 'rect',
    halfW: 5.4,
    halfD: 4.6,
    ceilingY: 4.9,
    maxCamDist: 5.4,
    entrySpawn: { x: 220, y: -18, z: -106.7, yaw: Math.PI },
    exitPortal: { x: 220, z: -105.7 },
    surfacePortal: { x: -15.2, z: -4.7 },
    surfaceReturn: { x: -15.2, z: -3.9, yaw: 0 },
  },
  barracks: {
    id: 'barracks',
    name: 'Sala de Guerra do Quartel',
    centerX: 220,
    centerZ: -145,
    floorY: -18,
    shape: 'rect',
    halfW: 6.0,
    halfD: 5.2,
    ceilingY: 5.4,
    maxCamDist: 6.0,
    entrySpawn: { x: 220, y: -18, z: -141.1, yaw: Math.PI },
    exitPortal: { x: 220, z: -140.0 },
    surfacePortal: { x: -14.5, z: 7.4 },
    surfaceReturn: { x: -14.5, z: 8.2, yaw: 0 },
  },
};

export function buildBuildingInteriors(
  textures: TextureBundle,
  boxColliders: BoxCollider[],
  cylColliders: CylinderCollider[],
  assets?: AssetLibrary
): BuildingInteriorsRig {
  const surfaceMarkersGroup = new THREE.Group();
  const interiorGroups: Record<Exclude<InteriorId, 'mine'>, THREE.Group> = {
    tavern: new THREE.Group(),
    forge: new THREE.Group(),
    cottage: new THREE.Group(),
    barracks: new THREE.Group(),
  };
  Object.values(interiorGroups).forEach((g) => {
    g.visible = false;
  });
  const stations: InteriorStation[] = [];
  const animatedFlames: InteriorFlameFx[] = [];
  const portalMats: THREE.MeshBasicMaterial[] = [];
  let cauldronGlow: THREE.Mesh | null = null;

  const woodFloorMat = new THREE.MeshStandardMaterial({
    map: textures.wood.albedo,
    normalMap: textures.wood.normal,
    color: '#9b6b42',
    roughness: 0.78,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: textures.wood.albedo,
    normalMap: textures.wood.normal,
    color: '#5a3a22',
    roughness: 0.84,
  });
  const plasterWallMat = new THREE.MeshStandardMaterial({
    map: textures.plaster.albedo,
    normalMap: textures.plaster.normal,
    color: '#eadcc3',
    roughness: 0.88,
  });
  const stoneWallMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall.albedo,
    normalMap: textures.stoneWall.normal,
    color: '#8f969e',
    roughness: 0.9,
  });
  const cobbleFloorMat = new THREE.MeshStandardMaterial({
    map: textures.cobble.albedo,
    normalMap: textures.cobble.normal,
    color: '#8e9299',
    roughness: 0.86,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#3e454e',
    metalness: 0.78,
    roughness: 0.34,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#dfb34d',
    metalness: 0.76,
    roughness: 0.28,
  });
  const emberMat = new THREE.MeshStandardMaterial({
    color: '#3a1408',
    emissive: '#ff4f0d',
    emissiveIntensity: 2.0,
    roughness: 0.65,
  });
  const candleFlameMat = new THREE.MeshBasicMaterial({ color: '#ffd978' });

  const addBoxCol = (cx: number, cz: number, sx: number, sz: number) => {
    boxColliders.push({
      minX: cx - sx * 0.5,
      maxX: cx + sx * 0.5,
      minZ: cz - sz * 0.5,
      maxZ: cz + sz * 0.5,
    });
  };

  const buildShell = (room: THREE.Group, zone: InteriorBounds, floorMat: THREE.Material, wallMat: THREE.Material) => {
    const { centerX: cx, centerZ: cz, floorY: y, halfW: hw, halfD: hd, ceilingY: ch } = zone;
    const w = hw * 2;
    const d = hd * 2;

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, y, cz);
    floor.receiveShadow = true;
    room.add(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(w, d), darkWoodMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(cx, y + ch, cz);
    room.add(ceiling);

    // Roof rafters
    for (let rz = cz - hd + 1.8; rz <= cz + hd - 1.5; rz += 2.6) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(w, 0.26, 0.28), darkWoodMat);
      rafter.position.set(cx, y + ch - 0.16, rz);
      room.add(rafter);
    }

    const wallThick = 0.4;
    const walls: Array<[number, number, number, number]> = [
      [cx, cz - hd - wallThick * 0.5, w + wallThick * 2, wallThick], // North
      [cx, cz + hd + wallThick * 0.5, w + wallThick * 2, wallThick], // South
      [cx - hw - wallThick * 0.5, cz, wallThick, d], // West
      [cx + hw + wallThick * 0.5, cz, wallThick, d], // East
    ];
    for (const [wx, wz, sw, sd] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sw, ch, sd), wallMat);
      m.position.set(wx, y + ch * 0.5, wz);
      m.receiveShadow = true;
      room.add(m);
    }

    // Timber wainscot & corner beams
    for (const bx of [cx - hw + 0.16, cx + hw - 0.16]) {
      for (const bz of [cz - hd + 0.16, cz + hd - 0.16]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, ch, 0.32), darkWoodMat);
        post.position.set(bx, y + ch * 0.5, bz);
        room.add(post);
      }
    }

    // Glowing exit door on South wall
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.0, 0.22), darkWoodMat);
    doorFrame.position.set(zone.exitPortal.x, y + 1.5, cz + hd - 0.04);
    const doorGlowMat = new THREE.MeshBasicMaterial({
      color: '#ffe09c',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    portalMats.push(doorGlowMat);
    const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.65), doorGlowMat);
    doorGlow.position.set(zone.exitPortal.x, y + 1.4, cz + hd - 0.16);
    const matCarpet = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.3),
      new THREE.MeshBasicMaterial({ color: '#c88c32', transparent: true, opacity: 0.45 })
    );
    matCarpet.rotation.x = -Math.PI / 2;
    matCarpet.position.set(zone.exitPortal.x, y + 0.02, cz + hd - 0.8);
    room.add(doorFrame, doorGlow, matCarpet);
  };

  const addSurfaceThreshold = (zone: InteriorBounds) => {
    if (zone.id === 'mine') return;
    const { x, z } = zone.surfacePortal;
    const y = getTerrainHeight(x, z) + 0.04;
    const pMat = new THREE.MeshBasicMaterial({
      color: '#ffd670',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    portalMats.push(pMat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.68, 0.96, 24), pMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y, z);
    surfaceMarkersGroup.add(ring);
  };

  const addFlameCluster = (room: THREE.Group, x: number, y: number, z: number, scale = 1.0) => {
    const colors = ['#ff7818', '#ffb230', '#fff090'];
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.flameSprite,
          color: colors[i],
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const bx = x + (i - 1) * 0.14 * scale;
      sp.position.set(bx, y + (0.45 + i * 0.08) * scale, z);
      const bw = 0.72 * scale;
      const bh = 1.05 * scale;
      sp.scale.set(bw, bh, 1);
      room.add(sp);
      animatedFlames.push({ sprite: sp, baseX: bx, baseW: bw, baseH: bh, phase: i * 1.9 + z * 0.2 });
    }
  };

  const addCandle = (room: THREE.Group, x: number, y: number, z: number) => {
    const wax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 0.26, 8),
      new THREE.MeshStandardMaterial({ color: '#f4ecd4', roughness: 0.7 })
    );
    wax.position.set(x, y + 0.13, z);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), candleFlameMat);
    tip.position.set(x, y + 0.3, z);
    room.add(wax, tip);
  };

  // =========================================================================
  // 1. ESTALAGEM DO PINHEIRO DOURADO (Tavern Hall)
  // =========================================================================
  {
    const z = INTERIOR_ZONES.tavern;
    const room = interiorGroups.tavern;
    buildShell(room, z, woodFloorMat, plasterWallMat);
    addSurfaceThreshold(z);

    // Ambient warm tavern light + hearth glow
    const tavAmb = new THREE.PointLight('#ffd29c', 4.6, 22, 1.3);
    tavAmb.position.set(z.centerX, z.floorY + 4.4, z.centerZ);
    room.add(tavAmb);

    // Ornate central rug
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.04, 3.8),
      new THREE.MeshStandardMaterial({ color: '#8f2521', roughness: 0.92 })
    );
    rug.position.set(z.centerX - 0.8, z.floorY + 0.02, z.centerZ + 0.6);
    const rugBorder = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 0.03, 4.2),
      brassMat
    );
    rugBorder.position.set(z.centerX - 0.8, z.floorY + 0.015, z.centerZ + 0.6);
    room.add(rugBorder, rug);

    // Stone Hearth & Fireplace on North Wall
    const hearthX = z.centerX - 2.6;
    const hearthZ = z.centerZ - z.halfD + 0.65;
    const hearthBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 1.3), stoneWallMat);
    hearthBase.position.set(hearthX, z.floorY + 1.1, hearthZ);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.6, 1.0), stoneWallMat);
    chimney.position.set(hearthX, z.floorY + 4.0, hearthZ);
    const fireBed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 0.75), emberMat);
    fireBed.position.set(hearthX, z.floorY + 0.25, hearthZ + 0.35);
    const fireLight = new THREE.PointLight('#ff8f32', 6.0, 14, 1.4);
    fireLight.position.set(hearthX, z.floorY + 1.1, hearthZ + 1.0);
    room.add(hearthBase, chimney, fireBed, fireLight);
    addFlameCluster(room, hearthX, z.floorY + 0.28, hearthZ + 0.45, 0.9);
    addBoxCol(hearthX, hearthZ, 3.3, 1.4);

    // Bar Counter & Kegs on East Side
    const barX = z.centerX + 4.6;
    const barZ = z.centerZ - 1.5;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.15, 5.4), darkWoodMat);
    counter.position.set(barX, z.floorY + 0.58, barZ);
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.14, 5.6), woodFloorMat);
    counterTop.position.set(barX, z.floorY + 1.18, barZ);
    room.add(counter, counterTop);
    addBoxCol(barX, barZ, 1.4, 5.6);

    for (let m = 0; m < 3; m++) {
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.24, 8), woodFloorMat);
      mug.position.set(barX - 0.15, z.floorY + 1.36, barZ - 1.4 + m * 1.1);
      room.add(mug);
    }

    const kegSpots: Array<[number, number]> = [
      [z.centerX + 6.4, z.centerZ - 4.0],
      [z.centerX + 6.4, z.centerZ - 2.6],
      [z.centerX - 6.3, z.centerZ - 4.4],
    ];
    for (const [kx, kz] of kegSpots) {
      const keg = assets
        ? instantiateProp(assets, 'barrel', 1.15, 0.02)
        : new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 1.1, 10), darkWoodMat);
      if (keg) {
        keg.position.set(kx, z.floorY + (assets ? 0 : 0.55), kz);
        room.add(keg);
      }
      cylColliders.push({ x: kx, z: kz, radius: 0.6 });
    }

    // 2 Dining Tables + Stools + Candles
    for (const [tx, tz] of [
      [z.centerX - 2.4, z.centerZ + 0.8],
      [z.centerX + 1.0, z.centerZ - 0.4],
    ]) {
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.12, 12), woodFloorMat);
      tbl.position.set(tx, z.floorY + 0.84, tz);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.84, 8), darkWoodMat);
      leg.position.set(tx, z.floorY + 0.42, tz);
      room.add(tbl, leg);
      addCandle(room, tx + 0.12, z.floorY + 0.9, tz);
      cylColliders.push({ x: tx, z: tz, radius: 1.05 });

      for (const sx of [-1.25, 1.25]) {
        const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.52, 8), darkWoodMat);
        stool.position.set(tx + sx, z.floorY + 0.26, tz);
        room.add(stool);
      }
    }

    // Cozy Bed in NW corner (Rest station!)
    const bedX = z.centerX - 5.6;
    const bedZ = z.centerZ - 3.6;
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.48, 2.9), darkWoodMat);
    bedFrame.position.set(bedX, z.floorY + 0.24, bedZ);
    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.26, 2.65),
      new THREE.MeshStandardMaterial({ color: '#f0e7d1', roughness: 0.9 })
    );
    mattress.position.set(bedX, z.floorY + 0.56, bedZ);
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(1.74, 0.28, 1.7),
      new THREE.MeshStandardMaterial({ color: '#a82b24', roughness: 0.88 })
    );
    blanket.position.set(bedX, z.floorY + 0.58, bedZ + 0.45);
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.2, 0.55),
      new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.85 })
    );
    pillow.position.set(bedX, z.floorY + 0.74, bedZ - 0.9);
    room.add(bedFrame, mattress, blanket, pillow);
    addBoxCol(bedX, bedZ, 2.0, 3.0);

    stations.push({
      id: 'st-tavern-bed',
      interiorId: 'tavern',
      x: bedX + 1.4,
      z: bedZ,
      radius: 2.6,
      label: 'Descansar na Cama (Recuperar Vida & Vigor)',
      action: 'rest',
    });
    stations.push({
      id: 'st-tavern-bar',
      interiorId: 'tavern',
      x: barX - 1.2,
      z: barZ,
      radius: 2.6,
      label: 'Balcão da Estalagem',
      action: 'tavern-npc',
    });
  }

  // =========================================================================
  // 2. FERRARIA DE BORIN (Blacksmith Workshop)
  // =========================================================================
  {
    const z = INTERIOR_ZONES.forge;
    const room = interiorGroups.forge;
    buildShell(room, z, cobbleFloorMat, stoneWallMat);
    addSurfaceThreshold(z);

    const forgeAmb = new THREE.PointLight('#ffd7ad', 3.8, 18, 1.3);
    forgeAmb.position.set(z.centerX, z.floorY + 4.1, z.centerZ);
    room.add(forgeAmb);

    // Stone Smelting Furnace on North Wall
    const furnX = z.centerX - 0.8;
    const furnZ = z.centerZ - z.halfD + 0.75;
    const furnace = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.6, 1.5), stoneWallMat);
    furnace.position.set(furnX, z.floorY + 1.3, furnZ);
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, 2.6, 4), stoneWallMat);
    hood.rotation.y = Math.PI / 4;
    hood.position.set(furnX, z.floorY + 3.9, furnZ);
    const coals = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, 0.8), emberMat);
    coals.position.set(furnX, z.floorY + 0.75, furnZ + 0.45);
    const furnLight = new THREE.PointLight('#ff7c24', 6.5, 13, 1.4);
    furnLight.position.set(furnX, z.floorY + 1.5, furnZ + 1.1);
    room.add(furnace, hood, coals, furnLight);
    addFlameCluster(room, furnX, z.floorY + 0.78, furnZ + 0.55, 0.85);
    addBoxCol(furnX, furnZ, 3.5, 1.6);

    // Sculpted Steel Anvil on Timber Stump (Centerpiece station!)
    const anvX = z.centerX + 0.4;
    const anvZ = z.centerZ - 0.4;
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.65, 10), darkWoodMat);
    stump.position.set(anvX, z.floorY + 0.32, anvZ);
    const anvilBase = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 0.52), ironMat);
    anvilBase.position.set(anvX, z.floorY + 0.74, anvZ);
    const anvilTop = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.44), ironMat);
    anvilTop.position.set(anvX, z.floorY + 0.96, anvZ);
    const anvilHorn = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.52, 6), ironMat);
    anvilHorn.rotation.z = Math.PI / 2;
    anvilHorn.position.set(anvX + 0.72, z.floorY + 0.96, anvZ);
    const ingot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.14), emberMat);
    ingot.position.set(anvX, z.floorY + 1.14, anvZ);
    room.add(stump, anvilBase, anvilTop, anvilHorn, ingot);
    cylColliders.push({ x: anvX, z: anvZ, radius: 0.9 });

    // Quenching Water Tub
    const tubX = z.centerX + 2.8;
    const tubZ = z.centerZ - 2.2;
    const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.58, 0.78, 12), darkWoodMat);
    tub.position.set(tubX, z.floorY + 0.39, tubZ);
    const waterDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.56, 12),
      new THREE.MeshStandardMaterial({ color: '#3996b8', roughness: 0.15, metalness: 0.2 })
    );
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.set(tubX, z.floorY + 0.76, tubZ);
    room.add(tub, waterDisc);
    cylColliders.push({ x: tubX, z: tubZ, radius: 0.7 });

    // Weapon Rack on West Wall + Crates
    const rackX = z.centerX - z.halfW + 0.45;
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 3.2), darkWoodMat);
    rack.position.set(rackX, z.floorY + 1.1, z.centerZ);
    room.add(rack);
    for (let s = 0; s < 3; s++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 0.16), ironMat);
      blade.position.set(rackX + 0.16, z.floorY + 1.35, z.centerZ - 0.9 + s * 0.9);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.36), brassMat);
      guard.position.set(rackX + 0.16, z.floorY + 0.75, z.centerZ - 0.9 + s * 0.9);
      room.add(blade, guard);
    }

    const cratePos: Array<[number, number]> = [
      [z.centerX + 4.3, z.centerZ + 2.5],
      [z.centerX - 4.2, z.centerZ + 2.8],
    ];
    for (const [kx, kz] of cratePos) {
      const crate = assets
        ? instantiateProp(assets, 'crate_A_big', 1.1, 0.02)
        : new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 1.0), darkWoodMat);
      if (crate) {
        crate.position.set(kx, z.floorY + (assets ? 0 : 0.5), kz);
        room.add(crate);
      }
      addBoxCol(kx, kz, 1.1, 1.1);
    }

    stations.push({
      id: 'st-forge-anvil',
      interiorId: 'forge',
      x: anvX,
      z: anvZ,
      radius: 2.7,
      label: 'Forjar Armas e Armaduras na Bigorna',
      action: 'forge',
    });
  }

  // =========================================================================
  // 3. CASA DA BOTICÁRIA MIRA (Alchemy Cottage)
  // =========================================================================
  {
    const z = INTERIOR_ZONES.cottage;
    const room = interiorGroups.cottage;
    buildShell(room, z, woodFloorMat, plasterWallMat);
    addSurfaceThreshold(z);

    const cotAmb = new THREE.PointLight('#e9f0c5', 3.6, 18, 1.3);
    cotAmb.position.set(z.centerX, z.floorY + 4.0, z.centerZ);
    room.add(cotAmb);

    const herbRug = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 20),
      new THREE.MeshStandardMaterial({ color: '#3b6e4c', roughness: 0.92 })
    );
    herbRug.rotation.x = -Math.PI / 2;
    herbRug.position.set(z.centerX, z.floorY + 0.02, z.centerZ - 0.2);
    room.add(herbRug);

    // Glowing Bubbling Cauldron (Centerpiece!)
    const caulX = z.centerX - 0.8;
    const caulZ = z.centerZ - 0.8;
    const cauldronBody = new THREE.Mesh(new THREE.SphereGeometry(0.76, 14, 10), ironMat);
    cauldronBody.scale.set(1, 0.82, 1);
    cauldronBody.position.set(caulX, z.floorY + 0.56, caulZ);
    const cauldronRim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.09, 8, 18), ironMat);
    cauldronRim.rotation.x = Math.PI / 2;
    cauldronRim.position.set(caulX, z.floorY + 0.96, caulZ);
    cauldronGlow = new THREE.Mesh(
      new THREE.CircleGeometry(0.58, 16),
      new THREE.MeshStandardMaterial({
        color: '#8aff9e',
        emissive: '#35e86a',
        emissiveIntensity: 1.9,
        roughness: 0.25,
      })
    );
    cauldronGlow.rotation.x = -Math.PI / 2;
    cauldronGlow.position.set(caulX, z.floorY + 0.94, caulZ);
    const caulLight = new THREE.PointLight('#59ff88', 4.6, 10, 1.5);
    caulLight.position.set(caulX, z.floorY + 1.6, caulZ);
    room.add(cauldronBody, cauldronRim, cauldronGlow, caulLight);
    cylColliders.push({ x: caulX, z: caulZ, radius: 0.9 });

    // Alchemy Workbench & Bookshelf lined with Glowing Bottles
    const benchX = z.centerX + 3.2;
    const benchZ = z.centerZ - 2.6;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 1.15), darkWoodMat);
    bench.position.set(benchX, z.floorY + 0.48, benchZ);
    room.add(bench);
    addBoxCol(benchX, benchZ, 2.7, 1.25);
    addCandle(room, benchX - 0.8, z.floorY + 0.95, benchZ);

    const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.0, 0.6), darkWoodMat);
    shelf.position.set(z.centerX - 1.2, z.floorY + 1.5, z.centerZ - z.halfD + 0.35);
    room.add(shelf);
    addBoxCol(z.centerX - 1.2, z.centerZ - z.halfD + 0.35, 3.9, 0.7);

    const potionColors = ['#ff4242', '#3de87a', '#4aa8ff', '#ffbf38', '#d46bff'];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 7; col++) {
        const pCol = potionColors[(row * 7 + col) % potionColors.length];
        const bottle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.12, 0.32, 7),
          new THREE.MeshStandardMaterial({
            color: pCol,
            emissive: pCol,
            emissiveIntensity: 0.65,
            roughness: 0.2,
          })
        );
        bottle.position.set(
          z.centerX - 2.7 + col * 0.48,
          z.floorY + 1.05 + row * 0.95,
          z.centerZ - z.halfD + 0.55
        );
        room.add(bottle);
      }
    }

    stations.push({
      id: 'st-cottage-cauldron',
      interiorId: 'cottage',
      x: caulX,
      z: caulZ,
      radius: 2.5,
      label: 'Provar Elixir do Caldeirão (+35 Vida)',
      action: 'cauldron',
    });
    stations.push({
      id: 'st-cottage-alchemy',
      interiorId: 'cottage',
      x: benchX - 0.6,
      z: benchZ + 1.1,
      radius: 2.6,
      label: 'Bancada da Boticária (Poções de Rubi)',
      action: 'alchemy',
    });
  }

  // =========================================================================
  // 4. SALA DE GUERRA DO QUARTEL (Barracks War Room)
  // =========================================================================
  {
    const z = INTERIOR_ZONES.barracks;
    const room = interiorGroups.barracks;
    buildShell(room, z, stoneWallMat, stoneWallMat);
    addSurfaceThreshold(z);

    const barAmb = new THREE.PointLight('#ffe0b0', 4.0, 20, 1.3);
    barAmb.position.set(z.centerX, z.floorY + 4.3, z.centerZ);
    room.add(barAmb);

    // Wall Torches & Red Banners
    for (const tx of [z.centerX - 4.2, z.centerX + 4.2]) {
      const tz = z.centerZ - z.halfD + 0.35;
      addFlameCluster(room, tx, z.floorY + 2.3, tz + 0.15, 0.48);
      const tl = new THREE.PointLight('#ff9c3b', 3.4, 10, 1.5);
      tl.position.set(tx, z.floorY + 2.6, tz + 0.6);
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(1.1, 2.5),
        new THREE.MeshStandardMaterial({ color: '#b52420', side: THREE.DoubleSide, roughness: 0.78 })
      );
      banner.position.set(tx + (tx < z.centerX ? 1.5 : -1.5), z.floorY + 2.6, tz - 0.1);
      room.add(tl, banner);
    }

    // Grand Central War Table + 3D Miniature Island Relief!
    const tblX = z.centerX;
    const tblZ = z.centerZ - 0.6;
    const tblBase = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.92, 2.5), darkWoodMat);
    tblBase.position.set(tblX, z.floorY + 0.46, tblZ);
    const tblTop = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.12, 2.75), woodFloorMat);
    tblTop.position.set(tblX, z.floorY + 0.96, tblZ);
    const seaMap = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 2.3),
      new THREE.MeshStandardMaterial({ color: '#2b6b8f', roughness: 0.45 })
    );
    seaMap.rotation.x = -Math.PI / 2;
    seaMap.position.set(tblX, z.floorY + 1.03, tblZ);
    const islandRelief = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.15, 0.12, 14),
      new THREE.MeshStandardMaterial({ color: '#5fa342', roughness: 0.85 })
    );
    islandRelief.position.set(tblX, z.floorY + 1.09, tblZ);
    const miniPeak = new THREE.Mesh(
      new THREE.ConeGeometry(0.35, 0.48, 6),
      stoneWallMat
    );
    miniPeak.position.set(tblX + 0.15, z.floorY + 1.32, tblZ - 0.35);
    const miniPin = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ffd54a' })
    );
    miniPin.position.set(tblX - 0.3, z.floorY + 1.24, tblZ + 0.25);
    room.add(tblBase, tblTop, seaMap, islandRelief, miniPeak, miniPin);
    addBoxCol(tblX, tblZ, 4.1, 2.75);

    // Supply Crates & Captain Desk
    const deskX = z.centerX + 4.4;
    const deskZ = z.centerZ - 2.6;
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.95, 2.2), darkWoodMat);
    desk.position.set(deskX, z.floorY + 0.48, deskZ);
    room.add(desk);
    addCandle(room, deskX, z.floorY + 0.96, deskZ);
    addBoxCol(deskX, deskZ, 1.7, 2.3);

    stations.push({
      id: 'st-barracks-map',
      interiorId: 'barracks',
      x: tblX,
      z: tblZ,
      radius: 3.1,
      label: 'Inspecionar Mesa Tática (Mapa & Viagem Rápida)',
      action: 'map',
    });
    stations.push({
      id: 'st-barracks-captain',
      interiorId: 'barracks',
      x: deskX - 1.2,
      z: deskZ,
      radius: 2.6,
      label: 'Ordens do Quartel (Desafio de Arco)',
      action: 'captain-npc',
    });
  }

  return { surfaceMarkersGroup, interiorGroups, stations, animatedFlames, cauldronGlow, portalMats };
}
