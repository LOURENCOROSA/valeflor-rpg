import * as THREE from 'three';
import { instantiateProp, type AssetLibrary } from '../engine/assets';
import type {
  ArcheryTargetData,
  BoxCollider,
  ChestData,
  CylinderCollider,
  DestructibleData,
  DummyTargetData,
  Landmark,
} from '../engine/types';
import type { TextureBundle } from '../engine/textures';
import {
  buildBuildingInteriors,
  type InteriorFlameFx,
  type InteriorId,
  type InteriorStation,
} from './buildingInteriors';
import { buildMineInterior } from './mineInterior';
import { createOceanMesh, createTerrainMesh, getTerrainHeight } from './terrain';
import { buildVillageArchitecture, type DynamicLightRig } from './architecture';
import { buildIslandNature, type NatureRig } from './nature';

export interface WorldData {
  root: THREE.Group;
  oceanMat: THREE.ShaderMaterial;
  dynamics: DynamicLightRig;
  nature: NatureRig;
  mineCrystals: THREE.Mesh[];
  interiorStations: InteriorStation[];
  interiorFlames: InteriorFlameFx[];
  cauldronGlow: THREE.Mesh | null;
  portalMats: THREE.MeshBasicMaterial[];
  setActiveInterior: (id: InteriorId | null) => void;
  landmarks: Landmark[];
  boxColliders: BoxCollider[];
  cylinderColliders: CylinderCollider[];
  destructibles: DestructibleData[];
  chests: ChestData[];
  archeryTargets: ArcheryTargetData[];
  dummyTargets: DummyTargetData[];
}

export function buildIslandWorld(
  textures: TextureBundle,
  discoveredIds: string[],
  assets?: AssetLibrary
): WorldData {
  const root = new THREE.Group();
  const exteriorGroup = new THREE.Group();
  root.add(exteriorGroup);

  const boxColliders: BoxCollider[] = [];
  const cylinderColliders: CylinderCollider[] = [];

  exteriorGroup.add(createTerrainMesh(textures));
  const { mesh: oceanMesh, material: oceanMat } = createOceanMesh();
  exteriorGroup.add(oceanMesh);

  const { group: archGroup, dynamics } = buildVillageArchitecture(textures, boxColliders, assets);
  exteriorGroup.add(archGroup);

  const nature = buildIslandNature(cylinderColliders, textures, assets);
  exteriorGroup.add(nature.group);

  const mineInterior = buildMineInterior(textures, cylinderColliders);
  mineInterior.group.visible = false;
  root.add(mineInterior.group);

  const buildingInteriors = buildBuildingInteriors(textures, boxColliders, cylinderColliders, assets);
  exteriorGroup.add(buildingInteriors.surfaceMarkersGroup);
  const interiorGroups: Record<InteriorId, THREE.Group> = {
    mine: mineInterior.group,
    ...buildingInteriors.interiorGroups,
  };
  Object.values(buildingInteriors.interiorGroups).forEach((g) => root.add(g));

  const setActiveInterior = (id: InteriorId | null) => {
    exteriorGroup.visible = id === null;
    (Object.keys(interiorGroups) as InteriorId[]).forEach((key) => {
      interiorGroups[key].visible = key === id;
    });
  };

  // Landmarks matching the exact layout of the island
  const landmarkDefs: Array<Omit<Landmark, 'discovered'>> = [
    {
      id: 'tavern',
      name: 'Estalagem do Pinheiro Dourado',
      subtitle: 'Coração acolhedor de Valeflor e fogueira central',
      x: 4,
      z: -13,
      radius: 11,
      icon: 'tavern',
    },
    {
      id: 'fort',
      name: 'Quartel de Treino',
      subtitle: 'Muralhas de pedra, estandartes e alvos de arqueiro',
      x: -13,
      z: 12,
      radius: 10,
      icon: 'fort',
    },
    {
      id: 'forge',
      name: 'Ferraria de Borin',
      subtitle: 'Bigorna ardente para forjar lâminas e arcos',
      x: 2,
      z: 4,
      radius: 6.5,
      icon: 'forge',
    },
    {
      id: 'cottage',
      name: 'Casa da Boticária',
      subtitle: 'Ervas curativas e poções de rubi de Mira',
      x: -14,
      z: -8,
      radius: 6.5,
      icon: 'cottage',
    },
    {
      id: 'farm',
      name: 'Plantação de Trigo',
      subtitle: 'Campos dourados cercados a leste da vila',
      x: 23,
      z: -1,
      radius: 9,
      icon: 'farm',
    },
    {
      id: 'mine',
      name: 'Mina de Ferro',
      subtitle: 'Trilhos antigos guardados pelo colosso de pedra',
      x: 33,
      z: 14,
      radius: 8,
      icon: 'mine',
    },
    {
      id: 'cave',
      name: 'Caverna do Mirante',
      subtitle: 'Refúgio rochoso com fogueira acima da estalagem',
      x: 24,
      z: -25,
      radius: 7.5,
      icon: 'cave',
    },
    {
      id: 'pier',
      name: 'Cais da Enseada',
      subtitle: 'Ancoradouro sul com vista para o mar aberto',
      x: 2,
      z: 54,
      radius: 9,
      icon: 'pier',
    },
  ];
  const landmarks: Landmark[] = landmarkDefs.map((l) => ({
    ...l,
    discovered: discoveredIds.includes(l.id),
  }));

  // Destructible Crates & Barrels
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.wood.albedo,
    normalMap: textures.wood.normal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: '#a8784d',
    roughness: 0.85,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    map: textures.wood.albedo,
    normalMap: textures.wood.normal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: '#825430',
    roughness: 0.88,
  });
  const destructibleCoords: Array<{ x: number; z: number; kind: 'crate' | 'barrel' }> = [
    { x: -7.5, z: 9.0, kind: 'crate' },
    { x: -7.8, z: 15.2, kind: 'barrel' },
    { x: -17.5, z: 16.5, kind: 'crate' },
    { x: -1.5, z: -13.2, kind: 'barrel' },
    { x: 10.5, z: -12.5, kind: 'crate' },
    { x: 11.4, z: -12.8, kind: 'barrel' },
    { x: -11.0, z: -5.2, kind: 'crate' },
    { x: 5.5, z: 5.8, kind: 'barrel' },
    { x: 14.5, z: -3.5, kind: 'crate' },
    { x: 27.5, z: 11.2, kind: 'crate' },
    { x: 28.6, z: 11.6, kind: 'barrel' },
    { x: 22.0, z: -23.0, kind: 'crate' },
    { x: 3.8, z: 48.0, kind: 'barrel' },
    { x: -1.5, z: 24.5, kind: 'crate' },
  ];

  const destructibles: DestructibleData[] = destructibleCoords.map((d, idx) => {
    const y = getTerrainHeight(d.x, d.z);
    const gltfMesh = assets
      ? instantiateProp(assets, d.kind === 'crate' ? 'crate_A_big' : 'barrel', 1.05, 0.08)
      : null;
    const mesh =
      gltfMesh ??
      (d.kind === 'crate'
        ? new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), crateMat)
        : new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 1.05, 10), barrelMat));
    mesh.position.set(d.x, gltfMesh ? y : y + 0.48, d.z);
    if (!gltfMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    exteriorGroup.add(mesh);
    return {
      id: `dest-${idx}`,
      kind: d.kind,
      mesh,
      x: d.x,
      y: y + 0.48,
      z: d.z,
      radius: 0.6,
      broken: false,
      respawnTimer: 0,
    };
  });
  destructibles.push(...mineInterior.oreVeins);

  // 5 Treasure Chests holding the 5 Relics of Valeflor
  const chestWoodMat = new THREE.MeshStandardMaterial({
    map: textures.wood.albedo,
    normalMap: textures.wood.normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: '#734224',
    roughness: 0.78,
  });
  const chestBrassMat = new THREE.MeshStandardMaterial({ color: '#e2b64b', roughness: 0.35, metalness: 0.75 });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffd966', transparent: true, opacity: 0.65 });

  const chestDefs = [
    { id: 'relic-fort', name: 'Baú do Quartel', relicName: 'Selo do Capitão', x: -19.2, z: 16.5, yaw: 0.8 },
    { id: 'relic-cliff', name: 'Baú do Penhasco', relicName: 'Bússola Solar', x: -31.0, z: -2.0, yaw: 1.5 },
    { id: 'relic-cave', name: 'Baú da Caverna', relicName: 'Âmbar da Montanha', x: 24.0, z: -27.0, yaw: 0.0 },
    { id: 'relic-pier', name: 'Baú do Cais', relicName: 'Pérola da Enseada', x: 2.0, z: 62.5, yaw: 3.14 },
    { id: 'relic-mine', name: 'Baú da Mina', relicName: 'Coração de Ferro', x: 31.2, z: 18.2, yaw: -1.1 },
  ];

  const chests: ChestData[] = chestDefs.map((c) => {
    const y = c.id === 'relic-pier' ? -0.43 : getTerrainHeight(c.x, c.z);
    const cg = new THREE.Group();
    cg.position.set(c.x, y, c.z);
    cg.rotation.y = c.yaw;

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.56, 0.82), chestWoodMat);
    base.position.y = 0.28;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.14, 0.86), chestBrassMat);
    band.position.y = 0.52;

    const lid = new THREE.Group();
    lid.position.set(0, 0.56, -0.41);
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.32, 0.84), chestWoodMat);
    lidMesh.position.set(0, 0.16, 0.41);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.1), chestBrassMat);
    clasp.position.set(0, 0.06, 0.85);
    lid.add(lidMesh, clasp);

    const glow = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), glowMat);
    glow.position.set(0, 0.82, 0);

    cg.add(base, band, lid, glow);
    cg.traverse((o) => {
      if (o instanceof THREE.Mesh && o !== glow) o.castShadow = true;
    });
    exteriorGroup.add(cg);

    return {
      id: c.id,
      name: c.name,
      relicName: c.relicName,
      x: c.x,
      y,
      z: c.z,
      yaw: c.yaw,
      group: cg,
      lid,
      glow,
      opened: false,
    };
  });

  const archeryTargets: ArcheryTargetData[] = dynamics.archeryWorldTargets.map((t) => ({
    id: t.id,
    x: t.pos.x,
    y: t.pos.y,
    z: t.pos.z,
    radius: t.radius,
    group: t.group,
    wobble: 0,
    hits: 0,
  }));

  const dummyTargets: DummyTargetData[] = dynamics.dummyWorldTargets.map((d) => ({
    id: d.id,
    x: d.pos.x,
    y: d.pos.y,
    z: d.pos.z,
    group: d.group,
    wobble: 0,
    hits: 0,
  }));

  return {
    root,
    oceanMat,
    dynamics,
    nature,
    mineCrystals: mineInterior.crystals,
    interiorStations: buildingInteriors.stations,
    interiorFlames: buildingInteriors.animatedFlames,
    cauldronGlow: buildingInteriors.cauldronGlow,
    portalMats: buildingInteriors.portalMats,
    setActiveInterior,
    landmarks,
    boxColliders,
    cylinderColliders,
    destructibles,
    chests,
    archeryTargets,
    dummyTargets,
  };
}
