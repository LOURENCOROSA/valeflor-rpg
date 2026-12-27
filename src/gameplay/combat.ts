import * as THREE from 'three';
import {
  instantiateAnimatedCharacter,
  type AnimatedCharacterController,
  type AssetLibrary,
} from '../engine/assets';
import type {
  ArcheryTargetData,
  BoxCollider,
  ChestData,
  CylinderCollider,
  DestructibleData,
  DummyTargetData,
  EnemyData,
  EnemyKind,
} from '../engine/types';
import { INTERIOR_ZONES, type InteriorId } from '../world/buildingInteriors';
import { MINE_FLOOR_Y } from '../world/mineInterior';
import { getTerrainHeight, ISLAND_RADIUS } from '../world/terrain';
import { createEnemyMesh } from './characterMesh';

interface ArrowProjectile {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
}

interface EnemyBoltProjectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
}

interface FloatingCoin {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  value: number;
  life: number;
}

interface DebrisParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface SlashTrailFx {
  pivot: THREE.Group;
  arc: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  sweepDir: number;
}

interface HitSparkFx {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface ShockwaveFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface SolarOrbFx {
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
}

export type TargetHitSource = 'arrow' | 'slash' | 'skill';

export interface CombatEvents {
  onDamageNumber: (worldPos: THREE.Vector3, text: string, color: string) => void;
  onComboUpdate: (combo: number) => void;
  onGainRewards: (gold: number, xp: number, ore: number) => void;
  onTargetHit: (bullseye: boolean, source: TargetHitSource) => void;
  onCrateSmashed: () => void;
  onEnemyKilled: (kind: EnemyKind, isBoss: boolean) => void;
  onPlayerHurt: (dmg: number) => void;
  onBlockHit?: () => void;
  onParrySuccess?: (enemy: EnemyData) => void;
  onChestOpened: (chest: ChestData) => void;
  onSound: (type: 'hit' | 'heavy' | 'smash' | 'coin' | 'bullseye' | 'chest' | 'parry' | 'explosion') => void;
  onImpactFeedback?: (hitstopSec: number, shakeIntensity: number) => void;
}

function makeSlashArcTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(128, 128);
  for (let py = 0; py < 128; py++) {
    for (let px = 0; px < 128; px++) {
      const dx = (px - 64) / 64;
      const dy = (64 - py) / 64; // +1 at top
      const r = Math.hypot(dx, dy);
      const angFade = Math.max(0, dy);
      const radialBand =
        r < 0.45 || r > 0.99
          ? 0
          : r < 0.86
            ? (r - 0.45) / (0.86 - 0.45)
            : 1 - (r - 0.86) / (0.99 - 0.86);
      const a = Math.pow(radialBand, 1.35) * Math.pow(angFade, 0.72);
      const idx = (py * 128 + px) * 4;
      img.data[idx] = 255;
      img.data[idx + 1] = 252;
      img.data[idx + 2] = 244;
      img.data[idx + 3] = Math.min(255, Math.round(a * 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CombatManager {
  readonly enemies: EnemyData[] = [];
  private arrows: ArrowProjectile[] = [];
  private enemyBolts: EnemyBoltProjectile[] = [];
  private coins: FloatingCoin[] = [];
  private debris: DebrisParticle[] = [];
  private slashTrails: SlashTrailFx[] = [];
  private sparks: HitSparkFx[] = [];
  private shockwaves: ShockwaveFx[] = [];
  private solarOrbs: SolarOrbFx[] = [];

  private activeInteriorId: InteriorId | null = null;
  private slashTex: THREE.CanvasTexture;
  private sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private shockwaveGeo = new THREE.RingGeometry(2.6, 3.6, 36);
  private telegraphGeo = new THREE.RingGeometry(0.58, 0.88, 24);
  private arrowShaftGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6);
  private arrowShaftMat = new THREE.MeshStandardMaterial({ color: '#784b26' });
  private arrowTipGeo = new THREE.ConeGeometry(0.06, 0.16, 5);
  private arrowTipMat = new THREE.MeshStandardMaterial({ color: '#d0dae5', metalness: 0.8 });
  private boltGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.58, 6);
  private boltMat = new THREE.MeshBasicMaterial({ color: '#ff5230' });
  private solarCoreGeo = new THREE.SphereGeometry(0.28, 12, 10);
  private solarCoreMat = new THREE.MeshBasicMaterial({ color: '#fff4a8' });
  private solarHaloGeo = new THREE.SphereGeometry(0.46, 12, 10);
  private solarHaloMat = new THREE.MeshBasicMaterial({
    color: '#ff7b1c',
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private solarLight = new THREE.PointLight('#ff9422', 0, 11, 1.4);
  private tmpVec = new THREE.Vector3();
  private bossTelegraphGroup: THREE.Group;
  private bossTelegraphFill: THREE.Mesh;

  public comboCount = 0;
  private comboTimer = 0;
  public activeBoss: EnemyData | null = null;

  private coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12);
  private coinMat = new THREE.MeshStandardMaterial({
    color: '#ffd24a',
    emissive: '#9c6c0c',
    emissiveIntensity: 0.45,
    metalness: 0.8,
    roughness: 0.25,
  });
  private debrisGeo = new THREE.BoxGeometry(0.22, 0.14, 0.14);
  private woodDebrisMat = new THREE.MeshStandardMaterial({ color: '#8a5934', roughness: 0.85 });

  constructor(
    private scene: THREE.Scene,
    private destructibles: DestructibleData[],
    private archeryTargets: ArcheryTargetData[],
    private dummyTargets: DummyTargetData[],
    private chests: ChestData[],
    private events: CombatEvents,
    private assets?: AssetLibrary,
    private boxColliders: BoxCollider[] = [],
    private cylColliders: CylinderCollider[] = []
  ) {
    this.coinGeo.rotateX(Math.PI / 2);
    this.shockwaveGeo.rotateX(-Math.PI / 2);
    this.telegraphGeo.rotateX(-Math.PI / 2);
    this.arrowShaftGeo.rotateX(Math.PI / 2);
    this.arrowTipGeo.rotateX(Math.PI / 2);
    this.boltGeo.rotateX(Math.PI / 2);
    this.solarLight.visible = false;
    this.scene.add(this.solarLight);
    this.slashTex = makeSlashArcTexture();

    this.bossTelegraphGroup = new THREE.Group();
    this.bossTelegraphGroup.visible = false;
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(3.32, 3.6, 40),
      new THREE.MeshBasicMaterial({
        color: '#ff3624',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    outerRing.rotation.x = -Math.PI / 2;
    this.bossTelegraphFill = new THREE.Mesh(
      new THREE.CircleGeometry(3.46, 36),
      new THREE.MeshBasicMaterial({
        color: '#ff3d1f',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    this.bossTelegraphFill.rotation.x = -Math.PI / 2;
    this.bossTelegraphFill.scale.setScalar(0.06);
    this.bossTelegraphGroup.add(outerRing, this.bossTelegraphFill);
    this.scene.add(this.bossTelegraphGroup);

    this.spawnInitialEnemies();
  }

  private getGroundY(x: number, z: number): number {
    return x > 150 ? MINE_FLOOR_Y : getTerrainHeight(x, z);
  }

  private spawnInitialEnemies(): void {
    const specs: Array<{
      id: string;
      name: string;
      kind: EnemyKind;
      x: number;
      z: number;
      hp: number;
      dmg: number;
      xp: number;
      gold: number;
      ore: number;
      isBoss?: boolean;
    }> = [
      // Meadow Slimes near Wheat Field & South Meadows
      { id: 'slime-1', name: 'Gosma da Campina', kind: 'slime', x: 18, z: 9, hp: 36, dmg: 8, xp: 18, gold: 8, ore: 0 },
      { id: 'slime-2', name: 'Gosma da Campina', kind: 'slime', x: 24, z: 8, hp: 36, dmg: 8, xp: 18, gold: 8, ore: 0 },
      { id: 'slime-3', name: 'Gosma da Campina', kind: 'slime', x: 15, z: -11, hp: 40, dmg: 9, xp: 20, gold: 10, ore: 0 },
      { id: 'slime-4', name: 'Gosma da Campina', kind: 'slime', x: -18, z: 26, hp: 40, dmg: 9, xp: 20, gold: 10, ore: 0 },
      { id: 'slime-5', name: 'Gosma da Campina', kind: 'slime', x: 26, z: 20, hp: 40, dmg: 9, xp: 20, gold: 10, ore: 0 },
      // Cliffside Cave Goblins
      { id: 'gob-1', name: 'Goblin Saqueador', kind: 'goblin', x: 22.5, z: -23.0, hp: 62, dmg: 13, xp: 35, gold: 18, ore: 1 },
      { id: 'gob-2', name: 'Goblin Saqueador', kind: 'goblin', x: 26.5, z: -24.5, hp: 62, dmg: 13, xp: 35, gold: 18, ore: 1 },
      { id: 'gob-arch-1', name: 'Goblin Besteiro', kind: 'goblin_archer', x: 25.0, z: -18.5, hp: 52, dmg: 12, xp: 38, gold: 22, ore: 1 },
      // Crystal Mine Interior Guardians
      { id: 'mine-gob-1', name: 'Saqueador da Mina', kind: 'goblin', x: 225, z: 11, hp: 74, dmg: 14, xp: 42, gold: 24, ore: 2 },
      { id: 'mine-gob-2', name: 'Saqueador da Mina', kind: 'goblin', x: 227, z: 17, hp: 74, dmg: 14, xp: 42, gold: 24, ore: 2 },
      { id: 'mine-arch-1', name: 'Besteiro da Mina', kind: 'goblin_archer', x: 215.5, z: 18.5, hp: 64, dmg: 14, xp: 45, gold: 26, ore: 2 },
      // Mine Entrance Boss
      {
        id: 'boss-guardian',
        name: 'Guardião de Ferro da Mina',
        kind: 'guardian',
        x: 31.0,
        z: 14.0,
        hp: 240,
        dmg: 22,
        xp: 140,
        gold: 85,
        ore: 4,
        isBoss: true,
      },
    ];

    for (const s of specs) {
      let mesh: THREE.Group;
      let anim: AnimatedCharacterController | undefined;
      if ((s.kind === 'goblin' || s.kind === 'goblin_archer') && this.assets) {
        const isArcher = s.kind === 'goblin_archer';
        const gltfMob = instantiateAnimatedCharacter(
          this.assets,
          isArcher ? 'Rogue_Hooded' : 'Rogue',
          isArcher ? 1.62 : 1.6,
          isArcher ? ['2H_Crossbow', 'Rogue_Cape'] : ['Knife', 'Rogue_Cape']
        );
        if (gltfMob) {
          mesh = gltfMob.root;
          anim = gltfMob;
        } else {
          mesh = createEnemyMesh(s.kind);
        }
      } else {
        mesh = createEnemyMesh(s.kind);
      }
      let telegraphRing: THREE.Mesh | undefined;
      if (!s.isBoss) {
        telegraphRing = new THREE.Mesh(
          this.telegraphGeo,
          new THREE.MeshBasicMaterial({
            color: '#ff3624',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        telegraphRing.position.y = 0.08;
        telegraphRing.visible = false;
        mesh.add(telegraphRing);
      }
      const y = this.getGroundY(s.x, s.z);
      mesh.position.set(s.x, y, s.z);
      this.scene.add(mesh);
      this.enemies.push({
        id: s.id,
        name: s.name,
        kind: s.kind,
        mesh,
        anim,
        homeX: s.x,
        homeZ: s.z,
        x: s.x,
        y,
        z: s.z,
        vx: 0,
        vz: 0,
        yaw: Math.PI,
        hp: s.hp,
        maxHp: s.hp,
        radius: s.isBoss ? 1.35 : s.kind === 'slime' ? 0.6 : 0.65,
        damage: s.dmg,
        xpReward: s.xp,
        goldReward: s.gold,
        oreReward: s.ore,
        attackCooldown: 0,
        windupTimer: 0,
        windupType: null,
        hitFlash: 0,
        stunTimer: 0,
        burnTimer: 0,
        burnTick: 0,
        respawnTimer: 0,
        deathAnimTimer: 0,
        chargeTimer: 0,
        phase2: false,
        dead: false,
        isBoss: Boolean(s.isBoss),
        patrolAngle: Math.random() * Math.PI * 2,
        alertRange: s.isBoss ? 12.5 : s.kind === 'goblin_archer' ? 14.5 : 10.5,
        telegraphRing,
      });
    }
  }

  private hitsWorldCollider(x: number, y: number, z: number, rad = 0.14): boolean {
    for (const b of this.boxColliders) {
      if (x >= b.minX - rad && x <= b.maxX + rad && z >= b.minZ - rad && z <= b.maxZ + rad) {
        if (b.maxY === undefined || y <= b.maxY) return true;
      }
    }
    for (const c of this.cylColliders) {
      if (Math.hypot(x - c.x, z - c.z) < c.radius + rad && y < this.getGroundY(c.x, c.z) + 4.8) {
        return true;
      }
    }
    return false;
  }

  private resolveEnemyCollisions(e: EnemyData): void {
    const r = e.radius;
    if (e.homeX > 150) {
      const zone = INTERIOR_ZONES.mine;
      const dx = e.x - zone.centerX;
      const dz = e.z - zone.centerZ;
      const ellip = (dx * dx) / (zone.halfW * zone.halfW) + (dz * dz) / (zone.halfD * zone.halfD);
      if (ellip > 1) {
        const s = 1 / Math.sqrt(ellip);
        e.x = zone.centerX + dx * s;
        e.z = zone.centerZ + dz * s;
      }
    } else {
      const distC = Math.hypot(e.x, e.z);
      const maxR = ISLAND_RADIUS - 2.6;
      if (distC > maxR) {
        const k = maxR / distC;
        e.x *= k;
        e.z *= k;
      }
    }
    for (const c of this.cylColliders) {
      const dx = e.x - c.x;
      const dz = e.z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = r + c.radius;
      if (d < minD && d > 0.0001) {
        const push = (minD - d) / d;
        e.x += dx * push;
        e.z += dz * push;
      }
    }
    for (const b of this.boxColliders) {
      const cx = THREE.MathUtils.clamp(e.x, b.minX, b.maxX);
      const cz = THREE.MathUtils.clamp(e.z, b.minZ, b.maxZ);
      const dx = e.x - cx;
      const dz = e.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r && d2 > 0.00001) {
        const d = Math.sqrt(d2);
        const push = (r - d) / d;
        e.x += dx * push;
        e.z += dz * push;
      }
    }
  }

  private spawnEnemyBolt(e: EnemyData, px: number, py: number, pz: number): void {
    const origin = new THREE.Vector3(e.x, e.y + 1.15, e.z);
    const target = new THREE.Vector3(px, py + 1.05, pz);
    const dir = target.sub(origin);
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();
    origin.addScaledVector(dir, 0.75);

    const mesh = new THREE.Mesh(this.boltGeo, this.boltMat);
    mesh.position.copy(origin);
    this.tmpVec.copy(origin).add(dir);
    mesh.lookAt(this.tmpVec);
    this.scene.add(mesh);

    this.enemyBolts.push({
      mesh,
      pos: origin,
      vel: dir.multiplyScalar(19),
      life: 2.2,
      damage: e.damage,
    });
    this.events.onSound('hit');
  }

  public spawnArrow(origin: THREE.Vector3, dir: THREE.Vector3, damage: number): void {
    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(this.arrowShaftGeo, this.arrowShaftMat);
    const tip = new THREE.Mesh(this.arrowTipGeo, this.arrowTipMat);
    tip.position.z = 0.45;
    arrow.add(shaft, tip);
    arrow.position.copy(origin);
    this.tmpVec.copy(origin).add(dir);
    arrow.lookAt(this.tmpVec);
    this.scene.add(arrow);

    this.arrows.push({
      mesh: arrow,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(32),
      life: 2.2,
      damage,
    });
  }

  private spawnHitSparks(pos: THREE.Vector3, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.8 + Math.random() * 4.5;
      this.sparks.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 3.8, Math.sin(ang) * spd),
        life: 0.28,
        maxLife: 0.28,
      });
    }
  }

  private spawnSlashTrail(
    px: number,
    py: number,
    pz: number,
    yaw: number,
    heavy: boolean,
    comboStep: number
  ): void {
    const pivot = new THREE.Group();
    pivot.position.set(px, py + 1.15, pz);
    pivot.rotation.order = 'YXZ';
    pivot.rotation.y = yaw;
    pivot.rotation.z = heavy ? 0.08 : comboStep === 2 ? -0.26 : 0.24;

    const geo = new THREE.RingGeometry(
      heavy ? 1.25 : 1.05,
      heavy ? 3.25 : 2.55,
      28,
      1,
      Math.PI * 0.05,
      Math.PI * 0.9
    );
    const mat = new THREE.MeshBasicMaterial({
      map: this.slashTex,
      color: heavy ? '#ffd25a' : '#d8eeff',
      transparent: true,
      opacity: heavy ? 0.92 : 0.84,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const arc = new THREE.Mesh(geo, mat);
    arc.rotation.x = Math.PI / 2;
    const sweepDir = comboStep === 2 ? -1 : 1;
    arc.rotation.z = -0.34 * sweepDir;
    pivot.add(arc);
    this.scene.add(pivot);

    const maxLife = heavy ? 0.28 : 0.21;
    this.slashTrails.push({ pivot, arc, mat, life: maxLife, maxLife, sweepDir });
  }

  private spawnShockwave(x: number, y: number, z: number, color: string, maxLife = 0.38): void {
    const swMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const swMesh = new THREE.Mesh(this.shockwaveGeo, swMat);
    swMesh.position.set(x, y, z);
    this.scene.add(swMesh);
    this.shockwaves.push({ mesh: swMesh, mat: swMat, life: maxLife, maxLife });
  }

  public performWhirlwind(px: number, py: number, pz: number, damage: number): void {
    this.spawnShockwave(px, py + 0.3, pz, '#5ce6ff', 0.42);
    this.spawnShockwave(px, py + 0.9, pz, '#ffe378', 0.32);
    this.spawnHitSparks(new THREE.Vector3(px, py + 1.0, pz), '#8bf2ff', 14);
    this.events.onImpactFeedback?.(0.055, 0.32);

    const range = 4.2;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - px;
      const dz = e.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist <= range + e.radius) {
        const len = Math.max(0.01, dist);
        if (!e.isBoss) {
          e.vx += (dx / len) * 9.5;
          e.vz += (dz / len) * 9.5;
        }
        this.damageEnemy(e, damage, true, dx, dz);
      }
    }
    for (const d of this.dummyTargets) {
      if (Math.hypot(d.x - px, d.z - pz) <= range + 0.6) {
        d.wobble = 0.95;
        d.hits += 1;
        this.spawnHitSparks(new THREE.Vector3(d.x, d.y + 0.3, d.z), '#8bf2ff', 6);
        this.events.onDamageNumber(new THREE.Vector3(d.x, d.y + 1.0, d.z), `${damage}`, '#7ce8ff');
        this.events.onTargetHit(false, 'skill');
        this.bumpCombo();
      }
    }
    for (const box of this.destructibles) {
      if (!box.broken && Math.hypot(box.x - px, box.z - pz) <= range + box.radius && Math.abs(box.y - (py + 0.8)) < 2.4) {
        this.smashDestructible(box);
      }
    }
  }

  public spawnSolarFlare(origin: THREE.Vector3, dir: THREE.Vector3, damage: number): void {
    const group = new THREE.Group();
    const core = new THREE.Mesh(this.solarCoreGeo, this.solarCoreMat);
    const halo = new THREE.Mesh(this.solarHaloGeo, this.solarHaloMat);
    group.add(core, halo);
    group.position.copy(origin);
    this.scene.add(group);

    this.solarLight.visible = true;
    this.solarLight.intensity = 4.5;
    this.solarLight.position.copy(origin);

    this.solarOrbs.push({
      group,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(26),
      life: 2.4,
      damage,
    });
  }

  private explodeSolarFlare(pos: THREE.Vector3, damage: number): void {
    this.spawnShockwave(pos.x, this.getGroundY(pos.x, pos.z) + 0.14, pos.z, '#ff781c', 0.45);
    this.spawnHitSparks(pos, '#ffa638', 16);
    this.events.onSound('explosion');
    this.events.onImpactFeedback?.(0.048, 0.36);

    const radius = 4.0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - pos.x;
      const dz = e.z - pos.z;
      if (Math.hypot(dx, dz) <= radius + e.radius) {
        e.burnTimer = 4.0;
        e.burnTick = 0.6;
        this.damageEnemy(e, damage, true, dx, dz);
      }
    }
    for (const t of this.archeryTargets) {
      if (pos.distanceTo(new THREE.Vector3(t.x, t.y, t.z)) <= radius + t.radius) {
        t.wobble = 0.9;
        t.hits += 1;
        this.events.onTargetHit(true, 'skill');
      }
    }
    for (const box of this.destructibles) {
      if (!box.broken && Math.hypot(box.x - pos.x, box.z - pos.z) <= radius + box.radius && Math.abs(box.y - pos.y) < 2.8) {
        this.smashDestructible(box);
      }
    }
  }

  public performSwordSlash(
    px: number,
    py: number,
    pz: number,
    yaw: number,
    damage: number,
    heavy: boolean,
    comboStep = 1,
    isRiposte = false
  ): void {
    this.spawnSlashTrail(px, py, pz, yaw, heavy || isRiposte, comboStep);
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const range = heavy || isRiposte ? 3.65 : 2.95;

    // 1. Check Enemies
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - px;
      const dz = e.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist <= range + e.radius) {
        const dot = dist < 0.5 ? 1 : (dx * fwdX + dz * fwdZ) / dist;
        if (heavy || isRiposte || dot > 0.15) {
          let dealt = heavy ? Math.round(damage * 1.45) : damage;
          if (isRiposte) {
            dealt *= 2;
            this.events.onDamageNumber(new THREE.Vector3(e.x, e.y + (e.isBoss ? 3.8 : 2.1), e.z), `CRÍTICO -${dealt}!`, '#ffe45e');
          }
          this.damageEnemy(e, dealt, heavy || isRiposte, dx, dz, isRiposte);
        }
      }
    }

    // 2. Check Training Dummies
    for (const d of this.dummyTargets) {
      const dx = d.x - px;
      const dz = d.z - pz;
      if (Math.hypot(dx, dz) <= range + 0.6) {
        d.wobble = 0.75;
        d.hits += 1;
        this.spawnHitSparks(new THREE.Vector3(d.x, d.y + 0.3, d.z), '#ffe288', 6);
        this.events.onSound('hit');
        this.events.onDamageNumber(new THREE.Vector3(d.x, d.y + 1.0, d.z), `${damage}`, '#ffe680');
        this.events.onTargetHit(false, 'slash');
        this.bumpCombo();
      }
    }

    // 3. Check Destructibles
    for (const box of this.destructibles) {
      if (box.broken) continue;
      const dist = Math.hypot(box.x - px, box.z - pz);
      if (dist <= range + box.radius && Math.abs(box.y - (py + 0.8)) < 2.2) {
        this.smashDestructible(box);
      }
    }
  }

  private bumpCombo(): void {
    this.comboCount += 1;
    this.comboTimer = 2.6;
    this.events.onComboUpdate(this.comboCount);
  }

  private handleEnemyDeath(e: EnemyData): void {
    e.dead = true;
    e.windupTimer = 0;
    e.chargeTimer = 0;
    if (e.telegraphRing) e.telegraphRing.visible = false;
    if (e.isBoss) {
      this.bossTelegraphGroup.visible = false;
      if (this.activeBoss === e) this.activeBoss = null;
    }
    if (e.anim) {
      e.deathAnimTimer = 1.05;
      e.anim.play('death', true);
      e.mesh.visible = true;
    } else {
      e.mesh.visible = false;
    }
    e.respawnTimer = e.isBoss ? 9999 : 24;
    this.spawnCoins(e.x, e.y + 0.6, e.z, e.isBoss ? 8 : 3, Math.ceil(e.goldReward / (e.isBoss ? 8 : 3)));
    this.events.onGainRewards(0, e.xpReward, e.oreReward);
    this.events.onEnemyKilled(e.kind, e.isBoss);
  }

  private damageEnemy(
    e: EnemyData,
    dmg: number,
    heavy: boolean,
    dirX: number,
    dirZ: number,
    suppressPopup = false
  ): void {
    e.hp = Math.max(0, e.hp - dmg);
    e.hitFlash = 0.2;
    const len = Math.max(0.01, Math.hypot(dirX, dirZ));
    if (!e.isBoss) {
      e.vx += (dirX / len) * (heavy ? 7.5 : 4.5);
      e.vz += (dirZ / len) * (heavy ? 7.5 : 4.5);
    }
    if (e.anim && e.hp > 0) {
      e.anim.play('hit', true);
    }
    this.bumpCombo();
    this.spawnHitSparks(
      new THREE.Vector3(e.x, e.y + (e.isBoss ? 1.8 : 0.9), e.z),
      heavy ? '#ffd052' : '#fff0b8',
      heavy ? 11 : 7
    );
    this.events.onSound(heavy ? 'heavy' : 'hit');
    this.events.onImpactFeedback?.(heavy || e.hp <= 0 ? 0.058 : 0.032, heavy || e.hp <= 0 ? 0.28 : 0.14);
    if (!suppressPopup) {
      this.events.onDamageNumber(
        new THREE.Vector3(e.x, e.y + (e.isBoss ? 3.2 : 1.6), e.z),
        `-${dmg}`,
        heavy ? '#ffb347' : '#ffffff'
      );
    }

    if (e.isBoss && !e.phase2 && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
      e.phase2 = true;
      e.name = 'Guardião de Ferro (Enfurecido)';
      const coreMat = e.mesh.userData.coreMat as THREE.MeshStandardMaterial | undefined;
      if (coreMat) {
        coreMat.color.set('#ff552b');
        coreMat.emissive.set('#ff1400');
        coreMat.emissiveIntensity = 3.2;
      }
      this.spawnShockwave(e.x, e.y + 0.15, e.z, '#ff3d1f', 0.55);
      this.spawnHitSparks(new THREE.Vector3(e.x, e.y + 2.0, e.z), '#ff5226', 18);
      this.events.onSound('explosion');
      this.events.onImpactFeedback?.(0.06, 0.42);
      this.events.onDamageNumber(new THREE.Vector3(e.x, e.y + 3.8, e.z), 'FÚRIA DA FORJA! FASE 2', '#ff5230');
    }

    if (e.hp <= 0) {
      this.handleEnemyDeath(e);
    }
  }

  private smashDestructible(box: DestructibleData): void {
    box.broken = true;
    box.mesh.visible = false;
    box.respawnTimer = 45;
    this.events.onSound('smash');
    this.events.onImpactFeedback?.(0.018, 0.1);
    this.events.onCrateSmashed();

    if (box.kind === 'ore') {
      this.spawnHitSparks(new THREE.Vector3(box.x, box.y + 0.35, box.z), '#66e0ff', 10);
      this.events.onGainRewards(0, 14, 1);
      this.events.onDamageNumber(new THREE.Vector3(box.x, box.y + 1.0, box.z), '+1 Minério de Ferro', '#7ce8ff');
      this.spawnCoins(box.x, box.y + 0.3, box.z, 3, 5);
      return;
    }

    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.debrisGeo, this.woodDebrisMat);
      m.position.set(box.x, box.y + 0.2, box.z);
      this.scene.add(m);
      this.debris.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 6, 3.5 + Math.random() * 3, (Math.random() - 0.5) * 6),
        life: 0.9,
      });
    }

    this.spawnCoins(box.x, box.y + 0.3, box.z, 2, 4);
  }

  private spawnCoins(x: number, y: number, z: number, count: number, valueEach: number): void {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.coinGeo, this.coinMat);
      m.position.set(x, y, z);
      this.scene.add(m);
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      this.coins.push({
        mesh: m,
        pos: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3(Math.cos(ang) * 2.8, 4.5 + Math.random() * 1.8, Math.sin(ang) * 2.8),
        value: valueEach,
        life: 18,
      });
    }
  }

  public tryInteractChest(px: number, pz: number, openedRelics: string[]): ChestData | null {
    for (const c of this.chests) {
      if (c.opened || openedRelics.includes(c.id) || openedRelics.includes(c.relicName)) {
        c.opened = true;
        c.lid.rotation.x = -1.25;
        c.glow.visible = false;
        continue;
      }
      if (Math.hypot(c.x - px, c.z - pz) < 2.6) {
        c.opened = true;
        c.lid.rotation.x = -1.25;
        c.glow.visible = false;
        this.events.onSound('chest');
        this.events.onChestOpened(c);
        return c;
      }
    }
    return null;
  }

  public syncOpenedChests(openedRelics: string[]): void {
    for (const c of this.chests) {
      if (openedRelics.includes(c.id) || openedRelics.includes(c.relicName)) {
        c.opened = true;
        c.lid.rotation.x = -1.25;
        c.glow.visible = false;
      }
    }
  }

  public syncBossDefeated(defeated: boolean): void {
    for (const e of this.enemies) {
      if (!e.isBoss) continue;
      e.dead = defeated;
      e.hp = defeated ? 0 : e.maxHp;
      e.windupTimer = 0;
      e.mesh.visible = !defeated && this.activeInteriorId === null;
    }
    if (defeated) {
      this.bossTelegraphGroup.visible = false;
      if (this.activeBoss?.isBoss) this.activeBoss = null;
    }
  }

  public setActiveInterior(id: InteriorId | null): void {
    this.activeInteriorId = id;
    for (let i = this.enemyBolts.length - 1; i >= 0; i--) {
      this.scene.remove(this.enemyBolts[i].mesh);
      this.enemyBolts.splice(i, 1);
    }
    if (id !== null) {
      this.bossTelegraphGroup.visible = false;
      if (this.activeBoss) this.activeBoss = null;
    }
    for (const e of this.enemies) {
      const inZone = e.homeX > 150 ? id === 'mine' : id === null;
      if (!inZone) {
        e.windupTimer = 0;
        e.chargeTimer = 0;
        if (e.telegraphRing) e.telegraphRing.visible = false;
      }
      e.mesh.visible = !e.dead && inZone;
    }
  }

  update(
    dt: number,
    elapsed: number,
    px: number,
    py: number,
    pz: number,
    playerBlocking: boolean,
    playerInvuln: boolean,
    playerParryActive = false,
    aegisActive = false,
    counterDamage = 24
  ): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        this.events.onComboUpdate(0);
      }
    }

    // Animate targets & chest gems
    for (const t of this.archeryTargets) {
      if (t.wobble > 0) {
        t.wobble = Math.max(0, t.wobble - dt * 2.4);
        t.group.rotation.x = Math.sin(elapsed * 26) * t.wobble * 0.28;
      } else {
        t.group.rotation.x = 0;
      }
    }
    for (const d of this.dummyTargets) {
      if (d.wobble > 0) {
        d.wobble = Math.max(0, d.wobble - dt * 2.2);
        d.group.rotation.z = Math.sin(elapsed * 24) * d.wobble * 0.35;
      } else {
        d.group.rotation.z = 0;
      }
    }
    for (const c of this.chests) {
      if (!c.opened) {
        c.glow.rotation.y = elapsed * 2.2;
        c.glow.position.y = 0.85 + Math.sin(elapsed * 3) * 0.1;
      }
    }

    // Respawn destructibles
    for (const b of this.destructibles) {
      if (b.broken) {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) {
          b.broken = false;
          b.mesh.visible = true;
        }
      }
    }

    // Update Arrows
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.life -= dt;
      a.vel.y -= 9.5 * dt;
      a.pos.addScaledVector(a.vel, dt);
      a.mesh.position.copy(a.pos);
      this.tmpVec.copy(a.pos).add(a.vel);
      a.mesh.lookAt(this.tmpVec);

      let remove = a.life <= 0 || a.pos.y <= this.getGroundY(a.pos.x, a.pos.z);

      // Archery targets hit
      if (!remove) {
        for (const t of this.archeryTargets) {
          this.tmpVec.set(t.x, t.y, t.z);
          const d = a.pos.distanceTo(this.tmpVec);
          if (d < t.radius + 0.25) {
            t.wobble = 0.9;
            t.hits += 1;
            const bullseye = d < 0.32;
            this.spawnHitSparks(a.pos, bullseye ? '#ffd954' : '#ffffff', bullseye ? 9 : 5);
            this.events.onSound(bullseye ? 'bullseye' : 'hit');
            this.events.onDamageNumber(
              new THREE.Vector3(t.x, t.y + 0.7, t.z),
              bullseye ? 'NA MOSCA! +10 Ouro' : 'ALVO! +5 Ouro',
              bullseye ? '#ffd954' : '#ffffff'
            );
            this.events.onGainRewards(bullseye ? 10 : 5, 10, 0);
            this.events.onTargetHit(bullseye, 'arrow');
            remove = true;
            break;
          }
        }
      }

      // Destructibles hit
      if (!remove) {
        for (const box of this.destructibles) {
          if (!box.broken && Math.hypot(a.pos.x - box.x, a.pos.z - box.z) < box.radius + 0.35 && Math.abs(a.pos.y - (box.y + 0.45)) < 1.1) {
            this.smashDestructible(box);
            remove = true;
            break;
          }
        }
      }

      // Enemy hit
      if (!remove) {
        for (const e of this.enemies) {
          if (e.dead || !e.mesh.visible) continue;
          const distXZ = Math.hypot(a.pos.x - e.x, a.pos.z - e.z);
          const heightMax = e.isBoss ? 3.5 : 1.9;
          if (distXZ < e.radius + 0.3 && a.pos.y >= e.y && a.pos.y <= e.y + heightMax) {
            this.damageEnemy(e, a.damage, false, a.vel.x, a.vel.z);
            remove = true;
            break;
          }
        }
      }

      // World obstacle hit
      if (!remove && this.hitsWorldCollider(a.pos.x, a.pos.y, a.pos.z, 0.12)) {
        this.spawnHitSparks(a.pos, '#d9cca8', 4);
        remove = true;
      }

      if (remove) {
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
      }
    }

    // Update Enemy Crossbow Bolts
    for (let i = this.enemyBolts.length - 1; i >= 0; i--) {
      const b = this.enemyBolts[i];
      b.life -= dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);

      let remove =
        b.life <= 0 ||
        b.pos.y <= this.getGroundY(b.pos.x, b.pos.z) ||
        this.hitsWorldCollider(b.pos.x, b.pos.y, b.pos.z, 0.12);

      if (!remove) {
        const distPlayerBolt = Math.hypot(b.pos.x - px, b.pos.z - pz);
        if (distPlayerBolt < 0.72 && Math.abs(b.pos.y - (py + 1.05)) < 1.1) {
          if (!playerInvuln) {
            if (playerParryActive) {
              this.spawnShockwave(px, py + 0.55, pz, '#ffe45e', 0.34);
              this.spawnHitSparks(new THREE.Vector3(px, py + 1.15, pz), '#ffe45e', 12);
              this.events.onSound('parry');
              this.events.onImpactFeedback?.(0.06, 0.25);
              this.events.onDamageNumber(new THREE.Vector3(px, py + 2.0, pz), 'VIROTE APARADO!', '#ffe45e');
              this.events.onParrySuccess?.(this.enemies[0]);
            } else {
              let dmgVal = playerBlocking ? Math.max(1, Math.round(b.damage * 0.25)) : b.damage;
              if (aegisActive) dmgVal = Math.max(1, Math.round(dmgVal * 0.35));
              if (playerBlocking) {
                this.spawnHitSparks(new THREE.Vector3(px, py + 1.1, pz), '#b6dcff', 6);
                this.events.onBlockHit?.();
              }
              this.events.onPlayerHurt(dmgVal);
              this.events.onImpactFeedback?.(0.025, 0.2);
              this.events.onDamageNumber(new THREE.Vector3(px, py + 1.8, pz), `-${dmgVal}`, '#ff5c38');
            }
          }
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(b.mesh);
        this.enemyBolts.splice(i, 1);
      }
    }

    // Update Floating Coins
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life -= dt;
      c.vel.y -= 15 * dt;
      c.pos.addScaledVector(c.vel, dt);
      const gy = this.getGroundY(c.pos.x, c.pos.z) + 0.24;
      if (c.pos.y < gy) {
        c.pos.y = gy;
        c.vel.y = Math.abs(c.vel.y) * 0.35;
        c.vel.x *= 0.7;
        c.vel.z *= 0.7;
      }
      // Magnetic pull toward player
      const dToPlayer = Math.hypot(px - c.pos.x, pz - c.pos.z);
      if (dToPlayer < 4.0) {
        c.pos.x = THREE.MathUtils.lerp(c.pos.x, px, 7 * dt);
        c.pos.z = THREE.MathUtils.lerp(c.pos.z, pz, 7 * dt);
      }
      c.mesh.position.copy(c.pos);
      c.mesh.rotation.z = elapsed * 4.2;

      if (dToPlayer < 1.2 || c.life <= 0) {
        if (dToPlayer < 1.2) {
          this.events.onSound('coin');
          this.events.onGainRewards(c.value, 0, 0);
        }
        this.scene.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }

    // Update Slash Trails
    for (let i = this.slashTrails.length - 1; i >= 0; i--) {
      const st = this.slashTrails[i];
      st.life -= dt;
      const p = 1 - Math.max(0, st.life) / st.maxLife;
      st.arc.rotation.z = (-0.34 + p * 0.72) * st.sweepDir;
      st.pivot.scale.setScalar(0.92 + p * 0.22);
      st.mat.opacity = (1 - p) * 0.9;
      if (st.life <= 0) {
        this.scene.remove(st.pivot);
        st.arc.geometry.dispose();
        st.mat.dispose();
        this.slashTrails.splice(i, 1);
      }
    }

    // Update Hit Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      sp.vel.y -= 11 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      const frac = Math.max(0, sp.life / sp.maxLife);
      sp.mesh.scale.setScalar(0.5 + frac * 0.8);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = frac;
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.MeshBasicMaterial).dispose();
        this.sparks.splice(i, 1);
      }
    }

    // Update Boss Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      const p = 1 - Math.max(0, sw.life) / sw.maxLife;
      sw.mesh.scale.setScalar(0.4 + p * 0.95);
      sw.mat.opacity = (1 - p) * 0.85;
      if (sw.life <= 0) {
        this.scene.remove(sw.mesh);
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
      }
    }

    // Update Solar Flare Orbs
    for (let i = this.solarOrbs.length - 1; i >= 0; i--) {
      const orb = this.solarOrbs[i];
      orb.life -= dt;
      orb.vel.y -= 4.2 * dt;
      orb.pos.addScaledVector(orb.vel, dt);
      orb.group.position.copy(orb.pos);
      orb.group.rotation.y += 8 * dt;
      if (Math.random() < 0.55) {
        this.spawnHitSparks(orb.pos, '#ffb442', 1);
      }

      let detonate = orb.life <= 0 || orb.pos.y <= this.getGroundY(orb.pos.x, orb.pos.z) + 0.15;
      if (!detonate) {
        for (const e of this.enemies) {
          if (e.dead) continue;
          const d = Math.hypot(orb.pos.x - e.x, orb.pos.z - e.z);
          if (d < e.radius + 0.6 && orb.pos.y >= e.y && orb.pos.y <= e.y + (e.isBoss ? 3.8 : 2.1)) {
            detonate = true;
            break;
          }
        }
      }
      if (!detonate) {
        for (const box of this.destructibles) {
          if (!box.broken && Math.hypot(orb.pos.x - box.x, orb.pos.z - box.z) < box.radius + 0.55 && Math.abs(orb.pos.y - box.y) < 1.8) {
            detonate = true;
            break;
          }
        }
      }
      if (!detonate && this.hitsWorldCollider(orb.pos.x, orb.pos.y, orb.pos.z, 0.25)) {
        detonate = true;
      }

      if (detonate) {
        this.explodeSolarFlare(orb.pos, orb.damage);
        this.scene.remove(orb.group);
        this.solarOrbs.splice(i, 1);
      }
    }
    if (this.solarOrbs.length > 0) {
      const lead = this.solarOrbs[this.solarOrbs.length - 1];
      this.solarLight.visible = true;
      this.solarLight.intensity = 4.5;
      this.solarLight.position.copy(lead.pos);
    } else if (this.solarLight.visible) {
      this.solarLight.visible = false;
      this.solarLight.intensity = 0;
    }

    // Update Wood Debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.vel.y -= 16 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += 8 * dt;
      d.mesh.rotation.y += 6 * dt;
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.debris.splice(i, 1);
      }
    }

    // Update Enemies AI
    let bossCandidate: EnemyData | null = null;
    this.bossTelegraphGroup.visible = false;

    for (const e of this.enemies) {
      const inCurrentZone = e.homeX > 150 ? this.activeInteriorId === 'mine' : this.activeInteriorId === null;

      if (e.dead) {
        if (e.deathAnimTimer && e.deathAnimTimer > 0) {
          e.deathAnimTimer = Math.max(0, e.deathAnimTimer - dt);
          e.anim?.update(dt);
          if (e.deathAnimTimer === 0) e.mesh.visible = false;
        } else {
          e.mesh.visible = false;
        }
        if (!e.isBoss) {
          e.respawnTimer -= dt;
          if (e.respawnTimer <= 0) {
            e.dead = false;
            e.hp = e.maxHp;
            e.x = e.homeX;
            e.z = e.homeZ;
            e.deathAnimTimer = 0;
            e.anim?.play('idle', true);
            e.mesh.visible = inCurrentZone;
          }
        }
        continue;
      }

      if (!inCurrentZone) {
        e.mesh.visible = false;
        e.windupTimer = 0;
        e.chargeTimer = 0;
        if (e.telegraphRing) e.telegraphRing.visible = false;
        continue;
      }
      e.mesh.visible = true;

      if (e.attackCooldown > 0) e.attackCooldown -= dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;

      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.burnTick -= dt;
        if (e.burnTick <= 0 && !e.dead) {
          e.burnTick = 0.8;
          const burnDmg = Math.max(4, Math.round(e.maxHp * 0.06));
          e.hp = Math.max(0, e.hp - burnDmg);
          this.spawnHitSparks(new THREE.Vector3(e.x, e.y + (e.isBoss ? 1.8 : 0.9), e.z), '#ff8a30', 3);
          this.events.onDamageNumber(
            new THREE.Vector3(e.x, e.y + (e.isBoss ? 3.2 : 1.7), e.z),
            `-${burnDmg} 🔥`,
            '#ff8a30'
          );
          if (e.hp <= 0) {
            this.handleEnemyDeath(e);
            continue;
          }
        }
      }

      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.windupTimer = 0;
        e.chargeTimer = 0;
        if (e.telegraphRing) e.telegraphRing.visible = false;
        e.vx *= Math.max(0, 1 - 8 * dt);
        e.vz *= Math.max(0, 1 - 8 * dt);
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        this.resolveEnemyCollisions(e);
        e.y = this.getGroundY(e.x, e.z);
        e.mesh.position.set(e.x, e.y, e.z);
        e.mesh.rotation.y = e.yaw;
        e.mesh.rotation.z = e.stunTimer > 0 ? Math.sin(elapsed * 22) * 0.12 : 0;
        if (e.anim) {
          e.anim.play('hit');
          e.anim.update(dt * 0.45);
        }
        continue;
      }
      e.mesh.rotation.z = 0;

      const dx = px - e.x;
      const dz = pz - e.z;
      const distPlayer = Math.hypot(dx, dz);
      const distHome = Math.hypot(e.x - e.homeX, e.z - e.homeZ);

      if (e.isBoss && distPlayer < 22) {
        bossCandidate = e;
      }

      if (e.chargeTimer && e.chargeTimer > 0) {
        e.chargeTimer = Math.max(0, e.chargeTimer - dt);
        e.x += (e.chargeDirX ?? 0) * 15.5 * dt;
        e.z += (e.chargeDirZ ?? 0) * 15.5 * dt;
        this.resolveEnemyCollisions(e);
        e.y = this.getGroundY(e.x, e.z);
        if (Math.random() < 0.7) {
          this.spawnHitSparks(new THREE.Vector3(e.x, e.y + 1.0, e.z), '#ff5226', 2);
        }
        const chargeDist = Math.hypot(px - e.x, pz - e.z);
        if (chargeDist < 2.35 && !playerInvuln && e.attackCooldown <= 0) {
          if (playerParryActive) {
            e.stunTimer = 2.0;
            e.chargeTimer = 0;
            this.spawnShockwave(px, py + 0.45, pz, '#ffe45e', 0.36);
            this.spawnHitSparks(new THREE.Vector3(px, py + 1.1, pz), '#ffe45e', 16);
            this.events.onSound('parry');
            this.events.onImpactFeedback?.(0.085, 0.38);
            this.events.onDamageNumber(new THREE.Vector3(px, py + 2.2, pz), 'INVESTIDA APARADA!', '#ffe45e');
            this.damageEnemy(e, counterDamage, true, e.x - px, e.z - pz);
            this.events.onParrySuccess?.(e);
          } else {
            let dmgVal = playerBlocking ? Math.max(3, Math.round(e.damage * 0.32)) : Math.round(e.damage * 1.25);
            if (aegisActive) dmgVal = Math.max(1, Math.round(dmgVal * 0.35));
            if (playerBlocking) this.events.onBlockHit?.();
            this.events.onPlayerHurt(dmgVal);
            this.events.onImpactFeedback?.(0.05, 0.38);
            this.events.onDamageNumber(new THREE.Vector3(px, py + 1.8, pz), `-${dmgVal}`, '#ff4d4d');
          }
          e.attackCooldown = 1.4;
          e.chargeTimer = 0;
        }
        if (e.chargeTimer === 0 && e.attackCooldown <= 0) {
          e.attackCooldown = 1.25;
        }
        e.mesh.position.set(e.x, e.y, e.z);
        e.mesh.rotation.y = e.yaw;
        continue;
      }

      if (e.windupTimer > 0) {
        e.windupTimer -= dt;
        const totalWindup =
          e.windupType === 'charge'
            ? 0.9
            : e.isBoss
              ? 0.85
              : e.kind === 'goblin_archer'
                ? 0.56
                : 0.46;
        const frac = THREE.MathUtils.clamp(1 - e.windupTimer / totalWindup, 0, 1);

        if (e.telegraphRing && !e.isBoss) {
          e.telegraphRing.visible = true;
          e.telegraphRing.scale.setScalar(0.65 + frac * 0.55);
        }

        if (e.isBoss) {
          this.bossTelegraphGroup.visible = true;
          this.bossTelegraphGroup.position.set(e.x, e.y + 0.08, e.z);
          this.bossTelegraphFill.scale.setScalar(0.06 + frac * 0.94);

          const armR = e.mesh.userData.armR as THREE.Group | undefined;
          const armL = e.mesh.userData.armL as THREE.Group | undefined;
          if (e.windupType === 'charge') {
            if (armR) armR.rotation.x = -0.9;
            if (armL) armL.rotation.x = -0.9;
          } else {
            if (armR) armR.rotation.x = -2.2 * Math.min(1, frac * 1.4);
            if (armL) armL.rotation.x = -0.8 * Math.min(1, frac * 1.4);
          }
        }

        if (e.windupTimer <= 0) {
          if (e.telegraphRing) e.telegraphRing.visible = false;
          if (e.isBoss && e.windupType === 'charge') {
            this.bossTelegraphGroup.visible = false;
            const len = Math.max(0.01, Math.hypot(dx, dz));
            e.chargeDirX = dx / len;
            e.chargeDirZ = dz / len;
            e.yaw = Math.atan2(dx, dz);
            e.chargeTimer = 0.46;
            this.spawnShockwave(e.x, e.y + 0.14, e.z, '#ff4d22', 0.35);
            this.events.onSound('heavy');
          } else if (e.windupType === 'shoot') {
            e.yaw = Math.atan2(dx, dz);
            this.spawnEnemyBolt(e, px, py, pz);
            e.attackCooldown = 1.9;
          } else {
            if (e.isBoss) {
              this.bossTelegraphGroup.visible = false;
              const armR = e.mesh.userData.armR as THREE.Group | undefined;
              const armL = e.mesh.userData.armL as THREE.Group | undefined;
              if (armR) armR.rotation.x = 0.65;
              if (armL) armL.rotation.x = 0.25;

              const swMat = new THREE.MeshBasicMaterial({
                color: e.phase2 ? '#ff3c1f' : '#ff6e24',
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.85,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              });
              const swMesh = new THREE.Mesh(this.shockwaveGeo, swMat);
              swMesh.position.set(e.x, e.y + 0.12, e.z);
              this.scene.add(swMesh);
              this.shockwaves.push({ mesh: swMesh, mat: swMat, life: 0.38, maxLife: 0.38 });
              this.spawnHitSparks(new THREE.Vector3(e.x, e.y + 0.3, e.z), '#ff8828', 12);
              this.events.onSound('heavy');
              if (distPlayer < 18) {
                this.events.onImpactFeedback?.(0.045, 0.44);
              }
            }

            const hitRange = e.isBoss ? 3.5 : 2.1;
            if (distPlayer < hitRange && !playerInvuln) {
              if (playerParryActive) {
                e.stunTimer = e.isBoss ? 1.8 : 2.6;
                this.spawnShockwave(px, py + 0.45, pz, '#ffe45e', 0.34);
                this.spawnHitSparks(new THREE.Vector3(px, py + 1.1, pz), '#ffe45e', 16);
                this.events.onSound('parry');
                this.events.onImpactFeedback?.(0.085, 0.38);
                this.events.onDamageNumber(new THREE.Vector3(px, py + 2.2, pz), 'PARRY PERFEITO!', '#ffe45e');
                this.damageEnemy(e, counterDamage, true, e.x - px, e.z - pz);
                this.events.onParrySuccess?.(e);
              } else {
                let dmgVal = playerBlocking ? Math.max(2, Math.round(e.damage * 0.25)) : e.damage;
                if (aegisActive) {
                  dmgVal = Math.max(1, Math.round(dmgVal * 0.35));
                  this.spawnHitSparks(new THREE.Vector3(px, py + 1.0, pz), '#ffd866', 6);
                }
                if (playerBlocking) {
                  this.events.onBlockHit?.();
                }
                this.events.onPlayerHurt(dmgVal);
                this.events.onImpactFeedback?.(0.04, 0.32);
                this.events.onDamageNumber(new THREE.Vector3(px, py + 1.8, pz), `-${dmgVal}`, '#ff4d4d');
              }
            }
            e.attackCooldown = e.isBoss ? (e.phase2 ? 1.15 : 1.55) : 1.3;
          }
        }
      } else if (distPlayer < e.alertRange && distHome < 20) {
        if (e.telegraphRing) e.telegraphRing.visible = false;
        e.yaw = Math.atan2(dx, dz);

        if (e.kind === 'goblin_archer') {
          if (distPlayer < 5.0) {
            e.vx = THREE.MathUtils.lerp(e.vx, -(dx / Math.max(0.1, distPlayer)) * 3.4, 6 * dt);
            e.vz = THREE.MathUtils.lerp(e.vz, -(dz / Math.max(0.1, distPlayer)) * 3.4, 6 * dt);
          } else if (distPlayer > 11.5) {
            e.vx = THREE.MathUtils.lerp(e.vx, (dx / distPlayer) * 3.6, 6 * dt);
            e.vz = THREE.MathUtils.lerp(e.vz, (dz / distPlayer) * 3.6, 6 * dt);
          }
          if (distPlayer <= 14.0 && e.attackCooldown <= 0) {
            e.windupTimer = 0.56;
            e.windupType = 'shoot';
            e.anim?.play('shoot', true);
          }
        } else {
          const atkReach = e.isBoss ? 2.6 : 1.7;
          if (e.isBoss && e.phase2 && distPlayer > 4.5 && distPlayer < 13.0 && e.attackCooldown <= 0) {
            e.windupTimer = 0.9;
            e.windupType = 'charge';
            this.events.onDamageNumber(new THREE.Vector3(e.x, e.y + 3.6, e.z), 'INVESTIDA!', '#ff7840');
          } else if (distPlayer <= atkReach) {
            if (e.attackCooldown <= 0) {
              e.windupTimer = e.isBoss ? 0.85 : 0.46;
              e.windupType = e.isBoss ? 'slam' : 'slash';
              if (e.anim) e.anim.play('attack1', true);
            }
          } else {
            const spd = e.isBoss ? (e.phase2 ? 3.8 : 3.1) : e.kind === 'goblin' ? 4.2 : 2.9;
            e.vx = THREE.MathUtils.lerp(e.vx, (dx / distPlayer) * spd, 7 * dt);
            e.vz = THREE.MathUtils.lerp(e.vz, (dz / distPlayer) * spd, 7 * dt);
          }
        }
      } else {
        if (e.telegraphRing) e.telegraphRing.visible = false;
        // Gentle idle patrol around home
        e.patrolAngle += dt * 0.55;
        const tx = e.homeX + Math.cos(e.patrolAngle) * 2.2;
        const tz = e.homeZ + Math.sin(e.patrolAngle) * 2.2;
        const pdx = tx - e.x;
        const pdz = tz - e.z;
        const pd = Math.max(0.01, Math.hypot(pdx, pdz));
        e.vx = THREE.MathUtils.lerp(e.vx, (pdx / pd) * 1.4, 4 * dt);
        e.vz = THREE.MathUtils.lerp(e.vz, (pdz / pd) * 1.4, 4 * dt);
        e.yaw = Math.atan2(e.vx, e.vz);
      }

      e.x += e.vx * dt;
      e.z += e.vz * dt;
      e.vx *= Math.max(0, 1 - 6 * dt);
      e.vz *= Math.max(0, 1 - 6 * dt);

      // Soft separation from other living enemies in same zone
      if (!e.isBoss) {
        for (const other of this.enemies) {
          if (other === e || other.dead || !other.mesh.visible) continue;
          const sdx = e.x - other.x;
          const sdz = e.z - other.z;
          const sd = Math.hypot(sdx, sdz);
          const minSep = e.radius + other.radius;
          if (sd < minSep && sd > 0.001) {
            const push = ((minSep - sd) / sd) * 0.45;
            e.x += sdx * push;
            e.z += sdz * push;
          }
        }
      }

      this.resolveEnemyCollisions(e);
      e.y = this.getGroundY(e.x, e.z);

      // Squash/stretch flash on hit + idle/walk arm animation on boss
      if (e.hitFlash > 0) {
        const pulse = Math.sin((e.hitFlash / 0.2) * Math.PI) * 0.16;
        e.mesh.scale.set(1 + pulse, 1 - pulse * 0.65, 1 + pulse);
      } else {
        e.mesh.scale.setScalar(1);
      }

      if (e.isBoss && e.windupTimer <= 0) {
        const spd = Math.hypot(e.vx, e.vz);
        const armL = e.mesh.userData.armL as THREE.Group | undefined;
        const armR = e.mesh.userData.armR as THREE.Group | undefined;
        const core = e.mesh.userData.core as THREE.Mesh | undefined;
        const swing = Math.sin(elapsed * 5.2) * Math.min(1, spd * 0.4) * 0.42;
        if (armL) armL.rotation.x = THREE.MathUtils.lerp(armL.rotation.x, swing, 8 * dt);
        if (armR) armR.rotation.x = THREE.MathUtils.lerp(armR.rotation.x, -swing - 0.15, 8 * dt);
        if (core) core.rotation.y = elapsed * (e.phase2 ? 4.4 : 2.2);
      }

      const bounce = e.kind === 'slime' ? Math.abs(Math.sin(elapsed * 4.5 + e.homeX)) * 0.25 : 0;
      e.mesh.position.set(e.x, e.y + bounce, e.z);
      e.mesh.rotation.y = e.yaw;
      if (e.anim) {
        const spd = Math.hypot(e.vx, e.vz);
        if (e.windupTimer > 0) e.anim.play(e.windupType === 'shoot' ? 'shoot' : 'attack1');
        else if (e.hitFlash > 0.05) e.anim.play('hit');
        else if (spd > 2.2) e.anim.play('run');
        else if (spd > 0.3) e.anim.play('walk');
        else e.anim.play('idle');
        e.anim.update(dt);
      }
    }

    this.activeBoss = bossCandidate;
  }
}
