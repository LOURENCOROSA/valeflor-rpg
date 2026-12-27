import * as THREE from 'three';
import type { CylinderCollider, DestructibleData } from '../engine/types';
import type { TextureBundle } from '../engine/textures';

export const MINE_CENTER_X = 220;
export const MINE_CENTER_Z = 14;
export const MINE_FLOOR_Y = -18;

export const SURFACE_MINE_PORTAL = { x: 32.8, z: 14 };
export const INTERIOR_SPAWN = { x: 209.5, y: MINE_FLOOR_Y, z: 14 };
export const INTERIOR_EXIT_PORTAL = { x: 207.2, z: 14 };

export interface MineInteriorBuild {
  group: THREE.Group;
  oreVeins: DestructibleData[];
  crystals: THREE.Mesh[];
}

export function buildMineInterior(
  textures: TextureBundle,
  cylColliders: CylinderCollider[]
): MineInteriorBuild {
  const group = new THREE.Group();
  const oreVeins: DestructibleData[] = [];
  const crystals: THREE.Mesh[] = [];

  const stoneFloorMat = new THREE.MeshStandardMaterial({
    map: textures.rock.albedo,
    normalMap: textures.rock.normal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    color: '#6e7580',
    roughness: 0.92,
  });

  const cavernWallMat = new THREE.MeshStandardMaterial({
    map: textures.rock.albedo,
    normalMap: textures.rock.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    color: '#414752',
    roughness: 0.95,
    side: THREE.BackSide,
  });

  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.rock.albedo,
    normalMap: textures.rock.normal,
    color: '#5b626e',
    roughness: 0.9,
  });

  const timberMat = new THREE.MeshStandardMaterial({
    map: textures.wood.albedo,
    normalMap: textures.wood.normal,
    color: '#6d472b',
    roughness: 0.85,
  });

  const railMat = new THREE.MeshStandardMaterial({
    color: '#4f5762',
    metalness: 0.76,
    roughness: 0.35,
  });

  // Floor slab
  const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 32), stoneFloorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.scale.set(1.06, 0.92, 1);
  floor.position.set(MINE_CENTER_X, MINE_FLOOR_Y, MINE_CENTER_Z);
  floor.receiveShadow = true;
  group.add(floor);

  // Displaced sculpted cavern dome (inside visible)
  const domeGeo = new THREE.SphereGeometry(17.5, 24, 16);
  const pos = domeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const bump = 1 + Math.sin(vx * 0.45 + vz * 0.35) * 0.08 + Math.cos(vy * 0.6) * 0.06;
    pos.setXYZ(i, vx * bump * 1.05, vy * 0.62, vz * bump * 0.9);
  }
  domeGeo.computeVertexNormals();
  const dome = new THREE.Mesh(domeGeo, cavernWallMat);
  dome.position.set(MINE_CENTER_X, MINE_FLOOR_Y + 0.2, MINE_CENTER_Z);
  group.add(dome);

  //Ambient cavern fill light
  const cavernAmbient = new THREE.PointLight('#6db6d9', 5.5, 36, 1.3);
  cavernAmbient.position.set(MINE_CENTER_X, MINE_FLOOR_Y + 7.5, MINE_CENTER_Z);
  group.add(cavernAmbient);

  // Minecart rails from exit portal into crystal hall
  for (const rz of [-0.65, 0.65]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.08, 0.1), railMat);
    rail.position.set(MINE_CENTER_X - 7.5, MINE_FLOOR_Y + 0.06, MINE_CENTER_Z + rz);
    group.add(rail);
  }
  for (let i = 0; i < 12; i++) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 1.7), timberMat);
    tie.position.set(MINE_CENTER_X - 13.0 + i * 1.0, MINE_FLOOR_Y + 0.03, MINE_CENTER_Z);
    group.add(tie);
  }

  // Timber support arches & warm lanterns near exit
  for (const tx of [207.8, 212.5, 217.0]) {
    for (const tz of [MINE_CENTER_Z - 2.3, MINE_CENTER_Z + 2.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.4, 0.32), timberMat);
      post.position.set(tx, MINE_FLOOR_Y + 2.2, tz);
      group.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 5.2), timberMat);
    beam.position.set(tx, MINE_FLOOR_Y + 4.35, MINE_CENTER_Z);
    group.add(beam);
  }

  // Exit Portal Archway back to Island
  const exitFrame = new THREE.Mesh(
    new THREE.TorusGeometry(1.9, 0.28, 8, 18, Math.PI),
    stoneFloorMat
  );
  exitFrame.rotation.y = Math.PI / 2;
  exitFrame.position.set(206.4, MINE_FLOOR_Y + 0.2, MINE_CENTER_Z);
  const exitGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.4),
    new THREE.MeshBasicMaterial({
      color: '#ffd98a',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    })
  );
  exitGlow.rotation.y = Math.PI / 2;
  exitGlow.position.set(206.3, MINE_FLOOR_Y + 1.8, MINE_CENTER_Z);
  const exitLight = new THREE.PointLight('#ffaa44', 4.5, 14, 1.4);
  exitLight.position.set(207.4, MINE_FLOOR_Y + 2.6, MINE_CENTER_Z);
  group.add(exitFrame, exitGlow, exitLight);

  // 4 Natural Cavern Pillars
  const pillars: Array<[number, number, number]> = [
    [216, 7.5, 1.3],
    [216, 20.5, 1.3],
    [226, 7.2, 1.4],
    [226, 20.8, 1.4],
  ];
  for (const [px, pz, rad] of pillars) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.85, rad * 1.15, 11, 7), rockMat);
    p.position.set(px, MINE_FLOOR_Y + 5.2, pz);
    group.add(p);
    cylColliders.push({ x: px, z: pz, radius: rad });
  }

  // 6 Glowing Crystal Clusters (cyan & amber)
  const cyanCrystalMat = new THREE.MeshStandardMaterial({
    color: '#52e4ff',
    emissive: '#1498c8',
    emissiveIntensity: 1.45,
    roughness: 0.18,
    metalness: 0.25,
  });
  const amberCrystalMat = new THREE.MeshStandardMaterial({
    color: '#ffba42',
    emissive: '#cc6000',
    emissiveIntensity: 1.35,
    roughness: 0.2,
    metalness: 0.25,
  });

  const crystalSpots: Array<[number, number, boolean]> = [
    [213.5, 4.8, true],
    [220.0, 4.2, false],
    [229.5, 8.2, true],
    [230.2, 19.5, false],
    [220.5, 23.6, true],
    [213.5, 23.2, false],
  ];
  crystalSpots.forEach(([cx, cz, isCyan], idx) => {
    const cluster = new THREE.Group();
    cluster.position.set(cx, MINE_FLOOR_Y, cz);
    const mat = isCyan ? cyanCrystalMat : amberCrystalMat;
    for (let k = 0; k < 3; k++) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.45 + k * 0.12, 0), mat);
      shard.scale.set(0.65, 2.2 - k * 0.35, 0.65);
      shard.position.set((k - 1) * 0.36, 0.65 + k * 0.18, (k % 2) * 0.25);
      shard.rotation.z = (k - 1) * 0.32;
      cluster.add(shard);
      crystals.push(shard);
    }
    if (idx % 2 === 0) {
      const cl = new THREE.PointLight(isCyan ? '#42d9ff' : '#ffaa33', 3.4, 13, 1.5);
      cl.position.set(0, 1.6, 0);
      cluster.add(cl);
    }
    group.add(cluster);
  });

  // 6 Mineable Iron Ore Veins (Destructible kind: 'ore')
  const oreCrystalMat = new THREE.MeshStandardMaterial({
    color: '#88f0ff',
    emissive: '#22a6cf',
    emissiveIntensity: 1.65,
    metalness: 0.55,
    roughness: 0.2,
  });
  const oreCoords: Array<[number, number]> = [
    [215.5, 11.2],
    [218.5, 19.0],
    [223.2, 8.8],
    [228.5, 13.8],
    [223.8, 19.8],
    [230.0, 15.8],
  ];
  oreCoords.forEach(([ox, oz], idx) => {
    const vein = new THREE.Group();
    vein.position.set(ox, MINE_FLOOR_Y, oz);

    const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.72, 0), rockMat);
    boulder.scale.set(1.15, 0.85, 1.0);
    boulder.position.y = 0.42;
    vein.add(boulder);

    for (let k = 0; k < 3; k++) {
      const spike = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), oreCrystalMat);
      spike.scale.set(0.75, 1.65, 0.75);
      const ang = (k / 3) * Math.PI * 2 + idx;
      spike.position.set(Math.cos(ang) * 0.32, 0.85, Math.sin(ang) * 0.32);
      spike.rotation.z = Math.cos(ang) * 0.38;
      spike.rotation.x = Math.sin(ang) * 0.38;
      vein.add(spike);
    }

    group.add(vein);
    oreVeins.push({
      id: `ore-vein-${idx}`,
      kind: 'ore',
      mesh: vein,
      x: ox,
      y: MINE_FLOOR_Y + 0.5,
      z: oz,
      radius: 0.85,
      broken: false,
      respawnTimer: 0,
    });
  });

  return { group, oreVeins, crystals };
}
