import type * as THREE from 'three';
import type { AnimatedCharacterController } from './assets';

export type QualityLevel = 'low' | 'medium' | 'high';
export type TimeOfDay = 'day' | 'sunset' | 'dusk' | 'night';
export type WeatherMode = 'clear' | 'breezy' | 'rain';
export type SurfaceType = 'grass' | 'dirt' | 'cobble' | 'rock' | 'sand' | 'wood';

export interface Landmark {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
  icon: 'tavern' | 'fort' | 'forge' | 'cottage' | 'farm' | 'mine' | 'cave' | 'pier';
  discovered: boolean;
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY?: number;
}

export interface CylinderCollider {
  x: number;
  z: number;
  radius: number;
}

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  cape?: THREE.Mesh;
  swordPivot?: THREE.Group;
  shieldMesh?: THREE.Mesh;
  bowMesh?: THREE.Group;
}

export interface NPCData {
  id: string;
  name: string;
  title: string;
  x: number;
  z: number;
  yaw: number;
  landmarkId: string;
  rig: CharacterRig;
  anim?: AnimatedCharacterController;
  greeting: string;
  idleLines: string[];
  role: 'tavern' | 'captain' | 'blacksmith' | 'apothecary' | 'farmer' | 'miner';
}

export type EnemyKind = 'slime' | 'goblin' | 'goblin_archer' | 'guardian';

export interface EnemyData {
  id: string;
  name: string;
  kind: EnemyKind;
  mesh: THREE.Group;
  anim?: AnimatedCharacterController;
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  damage: number;
  xpReward: number;
  goldReward: number;
  oreReward: number;
  attackCooldown: number;
  windupTimer: number;
  windupType: 'slash' | 'slam' | 'charge' | 'shoot' | null;
  hitFlash: number;
  stunTimer: number;
  burnTimer: number;
  burnTick: number;
  respawnTimer: number;
  deathAnimTimer?: number;
  chargeTimer?: number;
  chargeDirX?: number;
  chargeDirZ?: number;
  phase2?: boolean;
  dead: boolean;
  isBoss: boolean;
  patrolAngle: number;
  alertRange: number;
  telegraphRing?: THREE.Mesh;
}

export interface DestructibleData {
  id: string;
  kind: 'crate' | 'barrel' | 'pot' | 'ore';
  mesh: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  radius: number;
  broken: boolean;
  respawnTimer: number;
}

export interface ChestData {
  id: string;
  name: string;
  relicName: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  group: THREE.Group;
  lid: THREE.Group;
  glow: THREE.Mesh;
  opened: boolean;
}

export interface ArcheryTargetData {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  group: THREE.Group;
  wobble: number;
  hits: number;
}

export interface DummyTargetData {
  id: string;
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  wobble: number;
  hits: number;
}

export interface QuestStep {
  id: string;
  title: string;
  description: string;
  targetName: string;
  targetX: number;
  targetZ: number;
  npcId?: string;
  requiredCount?: number;
}

export interface SaveData {
  v: number;
  gold: number;
  ore: number;
  potions: number;
  xp: number;
  level: number;
  hp: number;
  maxHp: number;
  swordLv: number;
  armorLv: number;
  bowLv: number;
  questStep: number;
  questProgress: number;
  relics: string[];
  discovered: string[];
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  quality: QualityLevel;
  muted: boolean;
  slimesDefeated: number;
  goblinsDefeated: number;
  bossDefeated: boolean;
  targetsHit: number;
  cratesSmashed: number;
  bestArcheryScore: number;
}
