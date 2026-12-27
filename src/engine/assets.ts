import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export type AnimState =
  | 'idle'
  | 'idle2h'
  | 'walk'
  | 'run'
  | 'attack'
  | 'attack1'
  | 'attack2'
  | 'attack3'
  | 'attack2h1'
  | 'attack2h2'
  | 'attack2h3'
  | 'spin'
  | 'spellcast'
  | 'shoot'
  | 'block'
  | 'blockhit'
  | 'dodge'
  | 'jump'
  | 'hit'
  | 'death'
  | 'cheer';

export const CHARACTER_GEAR_SLOTS: Record<string, string[]> = {
  Knight: [
    '1H_Sword',
    '1H_Sword_Offhand',
    '2H_Sword',
    'Badge_Shield',
    'Rectangle_Shield',
    'Round_Shield',
    'Spike_Shield',
    'Knight_Helmet',
    'Knight_Cape',
  ],
  Barbarian: [
    '1H_Axe',
    '1H_Axe_Offhand',
    '2H_Axe',
    'Barbarian_Round_Shield',
    'Mug',
    'Barbarian_Hat',
    'Barbarian_Cape',
  ],
  Mage: ['1H_Wand', '2H_Staff', 'Spellbook', 'Spellbook_open', 'Mage_Hat', 'Mage_Cape'],
  Rogue: ['Knife', 'Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Throwable', 'Rogue_Cape'],
  Rogue_Hooded: ['Knife', 'Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Throwable', 'Rogue_Cape'],
};

export interface AnimatedCharacterController {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  play: (state: AnimState, restart?: boolean) => void;
  update: (dt: number) => void;
  setVisibleGear: (visibleNames: string[]) => void;
  setPartVisualTier: (partName: string, tier: number) => void;
  attachToNode: (nodeName: string, child: THREE.Object3D) => boolean;
}

export interface RealPbrMaps {
  grass?: { albedo: THREE.Texture; normal: THREE.Texture };
  dirt?: { albedo: THREE.Texture; normal: THREE.Texture };
  cobble?: { albedo: THREE.Texture; normal: THREE.Texture };
  rock?: { albedo: THREE.Texture; normal: THREE.Texture };
}

export interface AssetLibrary {
  models: Map<string, GLTF>;
  hdri: THREE.DataTexture | null;
  pbr: RealPbrMaps;
}

const CHARACTER_MODELS = [
  'Knight',
  'Barbarian',
  'Mage',
  'Rogue',
  'Rogue_Hooded',
];

const MEDIEVAL_MODELS = [
  'building_tavern_red',
  'building_home_A_red',
  'building_blacksmith_red',
  'building_market_red',
  'building_mine_red',
  'building_tower_A_red',
  'rock_single_A',
  'rock_single_B',
  'rock_single_C',
  'barrel',
  'crate_A_big',
  'flag_red',
  'bucket_arrows',
];

function loadImageTexture(
  loader: THREE.TextureLoader,
  url: string,
  repeat: number,
  maxAniso: number,
  isColor: boolean
): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeat, repeat);
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = Math.min(8, maxAniso);
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => reject(err)
    );
  });
}

export async function loadAssetLibrary(
  maxAniso: number,
  onProgress?: (fraction: number, label: string) => void
): Promise<AssetLibrary> {
  const gltfLoader = new GLTFLoader();
  const rgbeLoader = new RGBELoader();
  const texLoader = new THREE.TextureLoader();

  const models = new Map<string, GLTF>();
  const pbr: RealPbrMaps = {};
  let hdri: THREE.DataTexture | null = null;

  const totalTasks = CHARACTER_MODELS.length + MEDIEVAL_MODELS.length + 3;
  let completed = 0;
  const tick = (label: string) => {
    completed++;
    onProgress?.(completed / totalTasks, label);
  };

  const charPromises = CHARACTER_MODELS.map(async (name) => {
    try {
      const gltf = await gltfLoader.loadAsync(`${import.meta.env.BASE_URL}models/characters/${name}.glb`);
      models.set(name, gltf);
    } catch {
      // Ignore missing optional model
    } finally {
      tick(`Carregando herói ${name}...`);
    }
  });

  const medPromises = MEDIEVAL_MODELS.map(async (name) => {
    try {
      const gltf = await gltfLoader.loadAsync(`${import.meta.env.BASE_URL}models/medieval/${name}.gltf`);
      models.set(name, gltf);
    } catch {
      // Ignore missing optional model
    } finally {
      tick(`Carregando modelo ${name.replace('building_', '')}...`);
    }
  });

  const hdriPromise = rgbeLoader
    .loadAsync(`${import.meta.env.BASE_URL}textures/pbr/kloofendal_48d_partly_cloudy_puresky_1k.hdr`)
    .then((tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      hdri = tex;
    })
    .catch(() => {
      hdri = null;
    })
    .finally(() => tick('Carregando céu HDRI...'));

  const pbrSpecs: Array<{ key: keyof RealPbrMaps; rep: number }> = [
    { key: 'cobble', rep: 18 },
    { key: 'rock', rep: 8 },
  ];
  const pbrPromises = pbrSpecs.map(async (spec) => {
    try {
      const [albedo, normal] = await Promise.all([
        loadImageTexture(texLoader, `${import.meta.env.BASE_URL}textures/pbr/${spec.key}_diff.jpg`, spec.rep, maxAniso, true),
        loadImageTexture(texLoader, `${import.meta.env.BASE_URL}textures/pbr/${spec.key}_nor.jpg`, spec.rep, maxAniso, false),
      ]);
      pbr[spec.key] = { albedo, normal };
    } catch {
      // Fallback to procedural worker textures
    } finally {
      tick(`Carregando textura PBR ${spec.key}...`);
    }
  });

  await Promise.all([...charPromises, ...medPromises, hdriPromise, ...pbrPromises]);

  return { models, hdri, pbr };
}

export function instantiateProp(
  lib: AssetLibrary,
  key: string,
  targetHeight: number,
  sinkY = 0
): THREE.Group | null {
  const gltf = lib.models.get(key);
  if (!gltf) return null;

  const clone = gltf.scene.clone(true);
  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = size.y > 0.001 ? targetHeight / size.y : 1;
  clone.scale.setScalar(scale);
  clone.position.set(-center.x * scale, -box.min.y * scale - sinkY, -center.z * scale);

  const wrapper = new THREE.Group();
  wrapper.add(clone);
  return wrapper;
}

function findClip(clips: THREE.AnimationClip[], patterns: string[]): THREE.AnimationClip | null {
  for (const pat of patterns) {
    const exact = clips.find((c) => c.name.toLowerCase() === pat);
    if (exact) return exact;
  }
  for (const pat of patterns) {
    const partial = clips.find((c) => c.name.toLowerCase().includes(pat));
    if (partial) return partial;
  }
  return clips[0] ?? null;
}

function isChainVisible(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    if (cur === stopAt) break;
    cur = cur.parent;
  }
  return true;
}

function computeVisibleBox3(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const meshBox = new THREE.Box3();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry && isChainVisible(obj, root)) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox) {
        meshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(meshBox);
      }
    }
  });
  return box.isEmpty() ? new THREE.Box3().setFromObject(root) : box;
}

export function instantiateAnimatedCharacter(
  lib: AssetLibrary,
  key: string,
  targetHeight = 1.9,
  initialVisibleGear?: string[]
): AnimatedCharacterController | null {
  const gltf = lib.models.get(key);
  if (!gltf) return null;

  const model = cloneSkinned(gltf.scene);
  model.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  const gearSlots = new Set(CHARACTER_GEAR_SLOTS[key] ?? []);
  const setVisibleGear = (visibleNames: string[]) => {
    const visibleSet = new Set(visibleNames);
    model.traverse((obj) => {
      if (gearSlots.has(obj.name)) {
        obj.visible = visibleSet.has(obj.name);
      }
    });
  };

  const applyTierToMaterial = (mat: THREE.MeshStandardMaterial, tier: number) => {
    if (tier === 1) {
      mat.metalness = Math.max(mat.metalness, 0.72);
      mat.roughness = Math.min(mat.roughness, 0.3);
      mat.emissive.set('#1d2736');
      mat.emissiveIntensity = 0.22;
    } else if (tier === 2) {
      mat.metalness = Math.max(mat.metalness, 0.8);
      mat.roughness = Math.min(mat.roughness, 0.26);
      mat.emissive.set('#2c3c52');
      mat.emissiveIntensity = 0.3;
    } else if (tier >= 3) {
      mat.metalness = Math.max(mat.metalness, 0.88);
      mat.roughness = Math.min(mat.roughness, 0.22);
      mat.emissive.set('#7a4f10');
      mat.emissiveIntensity = 0.55;
    }
    mat.needsUpdate = true;
  };

  const setPartVisualTier = (partName: string, tier: number) => {
    const target = model.getObjectByName(partName);
    if (!target) return;
    target.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!obj.userData.origMaterial) {
        obj.userData.origMaterial = obj.material;
      }
      const prevCloned = obj.userData.clonedMaterial as THREE.Material | THREE.Material[] | undefined;
      if (prevCloned) {
        if (Array.isArray(prevCloned)) prevCloned.forEach((m) => m.dispose());
        else prevCloned.dispose();
        obj.userData.clonedMaterial = undefined;
      }
      const orig = obj.userData.origMaterial as THREE.Material | THREE.Material[];
      if (tier <= 0) {
        obj.material = orig;
        return;
      }
      if (Array.isArray(orig)) {
        const cloned = orig.map((m) => {
          const c = m.clone();
          if (c instanceof THREE.MeshStandardMaterial) applyTierToMaterial(c, tier);
          return c;
        });
        obj.userData.clonedMaterial = cloned;
        obj.material = cloned;
      } else {
        const c = orig.clone();
        if (c instanceof THREE.MeshStandardMaterial) applyTierToMaterial(c, tier);
        obj.userData.clonedMaterial = c;
        obj.material = c;
      }
    });
  };

  if (initialVisibleGear) {
    setVisibleGear(initialVisibleGear);
  }

  const box = computeVisibleBox3(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = size.y > 0.001 ? targetHeight / size.y : 1;
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

  const root = new THREE.Group();
  root.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const clips = gltf.animations;

  const clipMap: Record<AnimState, THREE.AnimationClip | null> = {
    idle: findClip(clips, ['idle', 'idle_a']),
    idle2h: findClip(clips, ['2h_melee_idle', 'idle']),
    walk: findClip(clips, ['walking_a', 'walking_b', 'walk']),
    run: findClip(clips, ['running_a', 'running_b', 'run']),
    attack: findClip(clips, ['1h_melee_attack_slice_diagonal', '1h_melee_attack_chop', 'slice', 'attack']),
    attack1: findClip(clips, ['1h_melee_attack_slice_diagonal', '1h_melee_attack_chop']),
    attack2: findClip(clips, ['1h_melee_attack_slice_horizontal', '1h_melee_attack_stab']),
    attack3: findClip(clips, ['1h_melee_attack_chop', '1h_melee_attack_stab']),
    attack2h1: findClip(clips, ['2h_melee_attack_slice', '2h_melee_attack_chop']),
    attack2h2: findClip(clips, ['2h_melee_attack_stab', '2h_melee_attack_slice']),
    attack2h3: findClip(clips, ['2h_melee_attack_chop', '2h_melee_attack_slice']),
    spin: findClip(clips, ['2h_melee_attack_spin', '2h_melee_attack_spinning']),
    spellcast: findClip(clips, ['spellcast_shoot', 'spellcast_raise']),
    shoot: findClip(clips, ['2h_ranged_shoot', '1h_ranged_shoot']),
    block: findClip(clips, ['blocking', 'block']),
    blockhit: findClip(clips, ['block_hit', 'blocking']),
    dodge: findClip(clips, ['dodge_forward', 'dodge_right', 'dodge']),
    jump: findClip(clips, ['jump_full_short', 'jump_start', 'jump']),
    hit: findClip(clips, ['hit_a', 'hit_b']),
    death: findClip(clips, ['death_a', 'death_b']),
    cheer: findClip(clips, ['cheer']),
  };

  const oneShotStates = new Set<AnimState>([
    'attack',
    'attack1',
    'attack2',
    'attack3',
    'attack2h1',
    'attack2h2',
    'attack2h3',
    'spin',
    'spellcast',
    'shoot',
    'blockhit',
    'dodge',
    'jump',
    'hit',
    'death',
    'cheer',
  ]);

  const actions = new Map<AnimState, THREE.AnimationAction>();
  (Object.keys(clipMap) as AnimState[]).forEach((state) => {
    const clip = clipMap[state];
    if (clip) {
      const action = mixer.clipAction(clip);
      if (oneShotStates.has(state)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      actions.set(state, action);
    }
  });

  let currentState: AnimState = 'idle';
  const idleAction = actions.get('idle');
  idleAction?.play();

  const play = (state: AnimState, restart = false) => {
    if (state === currentState && !restart) return;
    const next = actions.get(state) ?? actions.get('idle');
    const prev = actions.get(currentState);
    if (!next) return;
    if (restart || oneShotStates.has(state)) {
      next.reset();
    }
    next.enabled = true;
    if (prev && prev !== next) {
      next.crossFadeFrom(prev, 0.12, true);
    }
    next.play();
    currentState = state;
  };

  const attachToNode = (nodeName: string, child: THREE.Object3D): boolean => {
    const slot = model.getObjectByName(nodeName);
    if (!slot) return false;
    child.scale.setScalar(1 / Math.max(0.01, model.scale.x));
    slot.add(child);
    return true;
  };

  return {
    root,
    mixer,
    play,
    update: (dt: number) => mixer.update(dt),
    setVisibleGear,
    setPartVisualTier,
    attachToNode,
  };
}
