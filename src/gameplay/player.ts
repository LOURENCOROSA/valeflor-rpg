import * as THREE from 'three';
import {
  instantiateAnimatedCharacter,
  type AnimatedCharacterController,
  type AssetLibrary,
} from '../engine/assets';
import type { BoxCollider, CharacterRig, CylinderCollider, SurfaceType } from '../engine/types';
import { INTERIOR_ZONES, type InteriorId } from '../world/buildingInteriors';
import { getSurfaceType, getTerrainHeight, ISLAND_RADIUS } from '../world/terrain';
import { createCompanionFox, createHumanoidRig } from './characterMesh';

export interface PlayerInputState {
  forward: number;
  right: number;
  sprint: boolean;
  jumpPressed: boolean;
  dodgePressed: boolean;
  attackPressed: boolean;
  attackHeld: boolean;
  blockHeld: boolean;
  bowPressed: boolean;
  spyglassHeld: boolean;
}

export type CameraMode = 'diorama' | 'thirdperson';

export class PlayerController {
  readonly rig: CharacterRig;
  readonly fox: THREE.Group;
  private anim: AnimatedCharacterController | null = null;

  public x = 5.5;
  public y = 1.4;
  public z = 23.5;
  public vx = 0;
  public vy = 0;
  public vz = 0;
  public facingYaw = Math.PI - 0.18;
  public cameraMode: CameraMode = 'diorama';
  public camYaw = 0.25;
  public camPitch = 0.34;
  public camDist = 36.5;
  private targetCamPitch = 0.34;
  private targetCamDist = 36.5;
  private outdoorCameraMode: CameraMode = 'diorama';
  private camModeBlend = 1;
  private currentLookAt = new THREE.Vector3();
  private _camTarget = new THREE.Vector3();
  private _lookTarget = new THREE.Vector3();
  private camInitialized = false;

  public stamina = 100;
  public maxStamina = 100;
  public grounded = true;
  public jumpsUsed = 0;

  public dodgeTimer = 0;
  public dodgeCooldown = 0;
  public attackTimer = 0;
  public attackStep = 0;
  public comboResetTimer = 0;
  public attackHitTriggered = false;
  public blocking = false;
  public bowAiming = false;
  public bowCooldown = 0;
  public invulnTimer = 0;
  public spyglassBlend = 0;
  public moveSpeedRatio = 0;
  public surface: SurfaceType = 'grass';

  private swordLv = 0;
  private bowLv = 0;
  private currentShieldName = 'Round_Shield';
  private currentSwordName = '1H_Sword';
  private handBowGroup: THREE.Group | null = null;
  private handBowStave: THREE.Mesh | null = null;
  private handBowTips: THREE.Mesh[] = [];
  private bowAnimTimer = 0;
  private spellcastTimer = 0;
  private blockHitTimer = 0;
  private cheerTimer = 0;
  private hitAnimTimer = 0;
  public lockedTarget: { x: number; y: number; z: number } | null = null;

  private keys = new Set<string>();
  private pointerDownL = false;
  private pointerDownR = false;
  private draggingLook = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private walkCycle = 0;
  private foxPos = new THREE.Vector3(3.4, 1.4, 28.4);

  public onAttackSwing?: (step: number, heavy: boolean) => void;
  public onBowShoot?: (origin: THREE.Vector3, dir: THREE.Vector3) => void;
  public onFootstep?: (surface: SurfaceType) => void;
  public onSkillCast?: (slot: 1 | 2 | 3, origin: THREE.Vector3, dir: THREE.Vector3) => void;
  public modalOpen = false;
  public activeInterior: InteriorId | null = null;
  public get inMine(): boolean {
    return this.activeInterior === 'mine';
  }
  private shakeIntensity = 0;

  public skillCooldowns: [number, number, number] = [0, 0, 0];
  public readonly skillMaxCooldowns: [number, number, number] = [5, 7, 14];
  public aegisTimer = 0;
  public riposteTimer = 0;
  public parryWindow = 0;
  private parryCooldown = 0;
  private spinTimer = 0;
  private aegisVisual: THREE.Group;

  constructor(
    scene: THREE.Scene,
    private canvas: HTMLCanvasElement,
    private boxColliders: BoxCollider[],
    private cylColliders: CylinderCollider[],
    assets?: AssetLibrary
  ) {
    this.rig = createHumanoidRig(
      {
        tunic: '#2b5876',
        trim: '#d9b252',
        pants: '#3a3027',
        skin: '#f0c49e',
        hair: '#4c2f1d',
        cape: '#8f2424',
      },
      true
    );
    const gltfHero = assets
      ? instantiateAnimatedCharacter(assets, 'Knight', 1.95, [
          '1H_Sword',
          'Round_Shield',
          'Knight_Helmet',
          'Knight_Cape',
        ])
      : null;
    if (gltfHero) {
      this.rig.body.visible = false;
      this.rig.root.add(gltfHero.root);
      this.anim = gltfHero;

      const bowGroup = new THREE.Group();
      const staveMat = new THREE.MeshStandardMaterial({ color: '#784824', roughness: 0.68, metalness: 0.15 });
      const tipMat = new THREE.MeshStandardMaterial({ color: '#a8b2bd', roughness: 0.35, metalness: 0.6 });
      const stave = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.032, 6, 16, Math.PI), staveMat);
      stave.rotation.z = -Math.PI / 2;
      const tipTop = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 6), tipMat);
      tipTop.position.set(0, 0.46, 0);
      const tipBot = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 6), tipMat);
      tipBot.rotation.x = Math.PI;
      tipBot.position.set(0, -0.46, 0);
      const stringMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.9, 4),
        new THREE.MeshBasicMaterial({ color: '#efe3c2' })
      );
      stringMesh.position.set(0, 0, -0.02);
      bowGroup.add(stave, tipTop, tipBot, stringMesh);
      bowGroup.position.set(0, 0.05, 0.06);
      bowGroup.rotation.set(0, Math.PI / 2, 0);
      bowGroup.visible = false;
      if (gltfHero.attachToNode('handslot.l', bowGroup)) {
        this.handBowGroup = bowGroup;
        this.handBowStave = stave;
        this.handBowTips = [tipTop, tipBot];
      }
    }
    this.y = getTerrainHeight(this.x, this.z);
    this.rig.root.position.set(this.x, this.y, this.z);
    this.rig.root.rotation.y = this.facingYaw;

    this.aegisVisual = new THREE.Group();
    const shieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(1.22, 18, 14),
      new THREE.MeshBasicMaterial({
        color: '#ffd866',
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shieldDome.position.y = 1.05;
    const shieldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.24, 0.045, 6, 32),
      new THREE.MeshBasicMaterial({
        color: '#ffe88c',
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shieldRing.rotation.x = Math.PI / 2;
    shieldRing.position.y = 1.0;
    this.aegisVisual.add(shieldDome, shieldRing);
    this.aegisVisual.visible = false;
    this.rig.root.add(this.aegisVisual);

    scene.add(this.rig.root);

    this.fox = createCompanionFox();
    this.foxPos.set(this.x - 1.5, getTerrainHeight(this.x - 1.5, this.z + 1.2), this.z + 1.2);
    this.fox.position.copy(this.foxPos);
    scene.add(this.fox);

    this.bindEvents();
  }

  public applyEquipment(swordLv: number, armorLv: number, bowLv: number): void {
    this.swordLv = swordLv;
    this.bowLv = bowLv;
    const shieldNames = ['Round_Shield', 'Rectangle_Shield', 'Badge_Shield', 'Spike_Shield'];
    this.currentShieldName = shieldNames[Math.max(0, Math.min(3, armorLv))];
    this.currentSwordName = swordLv >= 2 ? '2H_Sword' : '1H_Sword';

    this.syncEquippedGear(this.bowAnimTimer > 0);

    if (this.anim) {
      this.anim.setPartVisualTier(this.currentSwordName, swordLv);
      this.anim.setPartVisualTier(this.currentShieldName, armorLv);
      this.anim.setPartVisualTier('Knight_Helmet', armorLv >= 3 ? 3 : armorLv >= 2 ? 1 : 0);
    }

    if (this.handBowStave) {
      const staveMat = this.handBowStave.material as THREE.MeshStandardMaterial;
      const bowColors = ['#784824', '#8e5a2b', '#4d6678', '#c89b32'];
      staveMat.color.set(bowColors[Math.max(0, Math.min(3, bowLv))]);
      staveMat.metalness = bowLv >= 2 ? 0.55 : 0.15;
      staveMat.roughness = bowLv >= 2 ? 0.32 : 0.65;
      const tipMat = this.handBowTips[0]?.material as THREE.MeshStandardMaterial | undefined;
      if (tipMat) {
        tipMat.color.set(bowLv >= 3 ? '#ffd866' : bowLv === 2 ? '#dce7f2' : '#9ca5b0');
        tipMat.emissive.set(bowLv >= 3 ? '#b57410' : '#000000');
        tipMat.emissiveIntensity = bowLv >= 3 ? 0.45 : 0;
      }
      if (this.handBowGroup) {
        const s = 1 + bowLv * 0.08;
        this.handBowStave.scale.setScalar(s);
      }
    }

    if (this.rig.shieldMesh) {
      const mat = this.rig.shieldMesh.material as THREE.MeshStandardMaterial;
      const colors = ['#a82622', '#2d5c88', '#3e4c68', '#c89b2e'];
      mat.color.set(colors[Math.max(0, Math.min(3, armorLv))]);
      mat.metalness = 0.35 + armorLv * 0.16;
    }
  }

  private syncEquippedGear(bowDrawn: boolean): void {
    if (this.handBowGroup) {
      this.handBowGroup.visible = bowDrawn;
    }
    if (this.anim) {
      this.anim.setVisibleGear(
        bowDrawn
          ? ['Knight_Helmet', 'Knight_Cape']
          : [this.currentSwordName, this.currentShieldName, 'Knight_Helmet', 'Knight_Cape']
      );
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (this.modalOpen) return;
      if (e.code === 'Space') {
        this.tryJump();
      } else if (e.code === 'KeyQ') {
        this.tryDodge();
      } else if (e.code === 'KeyG') {
        this.tryShootBow();
      } else if (e.code === 'Digit1') {
        this.tryCastSkill(1);
      } else if (e.code === 'Digit2') {
        this.tryCastSkill(2);
      } else if (e.code === 'Digit3') {
        this.tryCastSkill(3);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.modalOpen) return;
      if (e.button === 0) {
        this.pointerDownL = true;
        this.tryMeleeAttack();
        if (document.pointerLockElement !== this.canvas && !this.draggingLook) {
          this.draggingLook = true;
          this.lastMouseX = e.clientX;
          this.lastMouseY = e.clientY;
        }
      } else if (e.button === 2) {
        if (!this.pointerDownR && this.parryCooldown <= 0) {
          this.parryWindow = 0.3;
          this.parryCooldown = 0.55;
        }
        this.pointerDownR = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.pointerDownL = false;
        this.draggingLook = false;
      }
      if (e.button === 2) {
        this.pointerDownR = false;
      }
    });

    this.canvas.addEventListener('dblclick', () => {
      if (!this.modalOpen && document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock?.();
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this.modalOpen) return;
      if (document.pointerLockElement === this.canvas) {
        this.camYaw -= e.movementX * 0.0026;
        this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch + e.movementY * 0.0022, 0.08, 1.05);
        this.camPitch = this.targetCamPitch;
      } else if (this.draggingLook) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.camYaw -= dx * 0.004;
        this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch + dy * 0.003, 0.08, 1.05);
        this.camPitch = this.targetCamPitch;
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.modalOpen) return;
        const minD = this.cameraMode === 'diorama' ? 14 : 4.2;
        const maxD = this.cameraMode === 'diorama' ? 48 : 13.5;
        this.targetCamDist = THREE.MathUtils.clamp(this.targetCamDist + e.deltaY * 0.012, minD, maxD);
      },
      { passive: true }
    );

    window.addEventListener('blur', () => {
      this.clearInputs();
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  public toggleCameraMode(): CameraMode {
    if (this.cameraMode === 'diorama') {
      this.cameraMode = 'thirdperson';
      this.targetCamPitch = 0.24;
      this.targetCamDist = 7.8;
    } else {
      this.cameraMode = 'diorama';
      this.targetCamPitch = 0.34;
      this.targetCamDist = 36.5;
    }
    return this.cameraMode;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    if (mode === 'thirdperson') {
      this.targetCamPitch = 0.24;
      this.targetCamDist = 7.8;
    } else {
      this.targetCamPitch = 0.34;
      this.targetCamDist = 36.5;
    }
  }

  public teleportTo(x: number, y: number, z: number, facingYaw: number, interior: InteriorId | null): void {
    const prevInterior = this.activeInterior;
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.facingYaw = facingYaw;
    this.activeInterior = interior;
    if (prevInterior === null && interior !== null) {
      this.outdoorCameraMode = this.cameraMode;
    }
    if (interior !== null) {
      const zone = INTERIOR_ZONES[interior];
      this.cameraMode = 'thirdperson';
      this.targetCamPitch = 0.24;
      this.targetCamDist = Math.min(6.4, zone.maxCamDist);
    } else if (prevInterior !== null) {
      this.setCameraMode(this.outdoorCameraMode);
    }
    this.camModeBlend = this.cameraMode === 'diorama' && interior === null ? 1 : 0;
    this.camPitch = this.targetCamPitch;
    this.camDist = this.targetCamDist;
    this.camInitialized = false;
    this.rig.root.position.set(x, y, z);
    this.rig.root.rotation.y = facingYaw;
    this.foxPos.set(x - Math.sin(facingYaw) * 1.4, y, z - Math.cos(facingYaw) * 1.4);
    this.fox.position.copy(this.foxPos);
  }

  public clearInputs(): void {
    this.keys.clear();
    this.pointerDownL = false;
    this.pointerDownR = false;
    this.draggingLook = false;
  }

  private tryJump(): void {
    if (this.jumpsUsed >= 2) return;
    this.vy = this.jumpsUsed === 0 ? 8.8 : 7.6;
    this.grounded = false;
    this.jumpsUsed += 1;
    this.anim?.play('jump', true);
  }

  private tryDodge(): void {
    if (this.dodgeTimer > 0 || this.dodgeCooldown > 0 || this.stamina < 22) return;
    this.stamina -= 22;
    this.dodgeTimer = 0.28;
    this.dodgeCooldown = 0.55;
    this.invulnTimer = 0.36;
    this.anim?.play('dodge', true);
  }

  public addCameraShake(amount: number): void {
    this.shakeIntensity = Math.min(0.65, Math.max(this.shakeIntensity, amount));
  }

  public triggerParrySuccess(): void {
    this.parryWindow = 0;
    this.riposteTimer = 2.5;
    this.stamina = Math.min(this.maxStamina, this.stamina + 22);
    this.invulnTimer = 0.45;
    this.blockHitTimer = 0.28;
    this.anim?.play('blockhit', true);
  }

  public triggerBlockHit(): void {
    this.blockHitTimer = 0.22;
    this.anim?.play('blockhit', true);
  }

  public triggerHurtAnim(): void {
    this.hitAnimTimer = 0.28;
    this.anim?.play('hit', true);
  }

  public triggerCheer(): void {
    this.cheerTimer = 1.1;
    this.anim?.play('cheer', true);
  }

  private getAimDirection(originYOffset = 1.35): THREE.Vector3 {
    if (this.lockedTarget) {
      const target = new THREE.Vector3(
        this.lockedTarget.x - this.x,
        this.lockedTarget.y + 1.0 - (this.y + originYOffset),
        this.lockedTarget.z - this.z
      );
      if (target.lengthSq() > 0.04) {
        return target.normalize();
      }
    }
    return new THREE.Vector3(
      -Math.sin(this.camYaw),
      -Math.sin(this.camPitch - 0.14) * 0.45,
      -Math.cos(this.camYaw)
    ).normalize();
  }

  public tryCastSkill(slot: 1 | 2 | 3): boolean {
    if (this.modalOpen) return false;
    const idx = slot - 1;
    const costs = [20, 22, 18];
    if (this.skillCooldowns[idx] > 0 || this.stamina < costs[idx]) return false;

    this.stamina -= costs[idx];
    this.skillCooldowns[idx] = this.skillMaxCooldowns[idx];

    if (slot === 1) {
      this.spinTimer = 0.42;
      this.attackTimer = 0.38;
      this.anim?.play('spin', true);
    } else if (slot === 2) {
      this.spellcastTimer = 0.4;
      this.anim?.play('spellcast', true);
    } else if (slot === 3) {
      this.aegisTimer = 6.0;
    }

    const dir = this.getAimDirection(1.35);
    if (slot === 2) {
      this.facingYaw = Math.atan2(dir.x, dir.z);
    }
    const origin = new THREE.Vector3(this.x, this.y + 1.35, this.z).addScaledVector(dir, 0.75);
    this.onSkillCast?.(slot, origin, dir);
    return true;
  }

  public tryMeleeAttack(): void {
    if (this.attackTimer > 0.06) return;
    this.attackStep = this.comboResetTimer > 0 ? (this.attackStep % 3) + 1 : 1;
    this.attackTimer = 0.34;
    this.comboResetTimer = 0.85;
    this.attackHitTriggered = false;
    if (this.lockedTarget) {
      const dx = this.lockedTarget.x - this.x;
      const dz = this.lockedTarget.z - this.z;
      if (Math.hypot(dx, dz) > 0.25) {
        this.facingYaw = Math.atan2(dx, dz);
      }
    }
    const prefix = this.swordLv >= 2 ? 'attack2h' : 'attack';
    const animKey = `${prefix}${this.attackStep}` as 'attack1' | 'attack2' | 'attack3' | 'attack2h1' | 'attack2h2' | 'attack2h3';
    this.anim?.play(animKey, true);
    this.onAttackSwing?.(this.attackStep, this.attackStep === 3);
  }

  public tryShootBow(): void {
    if (this.bowCooldown > 0) return;
    this.bowCooldown = 0.42;
    this.bowAnimTimer = 0.38;
    this.syncEquippedGear(true);
    this.anim?.play('shoot', true);
    const forward = this.getAimDirection(1.35);
    this.facingYaw = Math.atan2(forward.x, forward.z);
    const origin = new THREE.Vector3(this.x, this.y + 1.35, this.z).addScaledVector(forward, 0.7);
    this.onBowShoot?.(origin, forward);
  }

  private resolveCollisions(): void {
    const r = 0.45;
    if (this.activeInterior !== null) {
      const zone = INTERIOR_ZONES[this.activeInterior];
      if (zone.shape === 'ellipse') {
        const dx = this.x - zone.centerX;
        const dz = this.z - zone.centerZ;
        const ellip = (dx * dx) / (zone.halfW * zone.halfW) + (dz * dz) / (zone.halfD * zone.halfD);
        if (ellip > 1) {
          const s = 1 / Math.sqrt(ellip);
          this.x = zone.centerX + dx * s;
          this.z = zone.centerZ + dz * s;
        }
      } else {
        this.x = THREE.MathUtils.clamp(this.x, zone.centerX - zone.halfW + r, zone.centerX + zone.halfW - r);
        this.z = THREE.MathUtils.clamp(this.z, zone.centerZ - zone.halfD + r, zone.centerZ + zone.halfD - r);
      }
    } else {
      // Keep inside island shoreline
      const distFromCenter = Math.hypot(this.x, this.z);
      const maxR = ISLAND_RADIUS - 2;
      if (distFromCenter > maxR && !(Math.abs(this.x - 2) < 2.2 && this.z > 50 && this.z < 64.5)) {
        const k = maxR / distFromCenter;
        this.x *= k;
        this.z *= k;
      }

      // Pier railing bounds when walking on pier
      if (this.z > 52 && Math.abs(this.x - 2) < 2.0) {
        this.x = THREE.MathUtils.clamp(this.x, 0.7, 3.3);
        this.z = Math.min(this.z, 63.8);
      }
    }

    for (const c of this.cylColliders) {
      const dx = this.x - c.x;
      const dz = this.z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = r + c.radius;
      if (d < minD && d > 0.0001) {
        const push = (minD - d) / d;
        this.x += dx * push;
        this.z += dz * push;
      }
    }

    for (const b of this.boxColliders) {
      const cx = THREE.MathUtils.clamp(this.x, b.minX, b.maxX);
      const cz = THREE.MathUtils.clamp(this.z, b.minZ, b.maxZ);
      const dx = this.x - cx;
      const dz = this.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        const d = Math.sqrt(d2);
        if (d > 0.0001) {
          const push = (r - d) / d;
          this.x += dx * push;
          this.z += dz * push;
        } else {
          // Inside box: push out nearest edge
          const dl = Math.abs(this.x - b.minX);
          const dr = Math.abs(b.maxX - this.x);
          const dt = Math.abs(this.z - b.minZ);
          const db = Math.abs(b.maxZ - this.z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) this.x = b.minX - r;
          else if (m === dr) this.x = b.maxX + r;
          else if (m === dt) this.z = b.minZ - r;
          else this.z = b.maxZ + r;
        }
      }
    }
  }

  update(dt: number, elapsed: number, camera: THREE.PerspectiveCamera, cinematic: boolean): void {
    // Keyboard camera yaw fallback (ArrowLeft / ArrowRight)
    if (!this.modalOpen) {
      if (this.keys.has('ArrowLeft')) this.camYaw += 1.9 * dt;
      if (this.keys.has('ArrowRight')) this.camYaw -= 1.9 * dt;
      if (this.keys.has('ArrowUp')) {
        this.targetCamPitch = Math.max(0.08, this.targetCamPitch - 1.1 * dt);
        this.camPitch = this.targetCamPitch;
      }
      if (this.keys.has('ArrowDown')) {
        this.targetCamPitch = Math.min(1.05, this.targetCamPitch + 1.1 * dt);
        this.camPitch = this.targetCamPitch;
      }
    }

    const fwdInput =
      this.modalOpen ? 0 : (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const rightInput =
      this.modalOpen ? 0 : (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);

    const sprinting = !this.modalOpen && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.stamina > 5;
    this.blocking = !this.modalOpen && this.pointerDownR;
    const spyHeld = !this.modalOpen && this.keys.has('KeyZ');
    this.spyglassBlend = THREE.MathUtils.lerp(this.spyglassBlend, spyHeld ? 1 : 0, 10 * dt);

    // Timers
    if (this.dodgeTimer > 0) this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);
    if (this.comboResetTimer > 0) this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    if (this.bowCooldown > 0) this.bowCooldown = Math.max(0, this.bowCooldown - dt);
    if (this.bowAnimTimer > 0) {
      this.bowAnimTimer = Math.max(0, this.bowAnimTimer - dt);
      if (this.bowAnimTimer === 0) this.syncEquippedGear(false);
    }
    if (this.spellcastTimer > 0) this.spellcastTimer = Math.max(0, this.spellcastTimer - dt);
    if (this.blockHitTimer > 0) this.blockHitTimer = Math.max(0, this.blockHitTimer - dt);
    if (this.cheerTimer > 0) this.cheerTimer = Math.max(0, this.cheerTimer - dt);
    if (this.hitAnimTimer > 0) this.hitAnimTimer = Math.max(0, this.hitAnimTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.parryWindow > 0) this.parryWindow = Math.max(0, this.parryWindow - dt);
    if (this.parryCooldown > 0) this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    if (this.riposteTimer > 0) this.riposteTimer = Math.max(0, this.riposteTimer - dt);
    if (this.spinTimer > 0) this.spinTimer = Math.max(0, this.spinTimer - dt);
    if (this.aegisTimer > 0) {
      this.aegisTimer = Math.max(0, this.aegisTimer - dt);
      this.stamina = Math.min(this.maxStamina, this.stamina + 18 * dt);
    }
    for (let i = 0; i < 3; i++) {
      if (this.skillCooldowns[i] > 0) {
        this.skillCooldowns[i] = Math.max(0, this.skillCooldowns[i] - dt);
      }
    }

    if (this.lockedTarget && !this.draggingLook && document.pointerLockElement !== this.canvas) {
      const ldx = this.x - this.lockedTarget.x;
      const ldz = this.z - this.lockedTarget.z;
      if (Math.hypot(ldx, ldz) > 0.8) {
        const targetCamYaw = Math.atan2(ldx, ldz);
        let diff = targetCamYaw - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * Math.min(1, 7.5 * dt);
      }
    }

    const camFwdX = -Math.sin(this.camYaw);
    const camFwdZ = -Math.cos(this.camYaw);
    const camRightX = Math.cos(this.camYaw);
    const camRightZ = -Math.sin(this.camYaw);

    let moveX = camFwdX * fwdInput + camRightX * rightInput;
    let moveZ = camFwdZ * fwdInput + camRightZ * rightInput;
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 0.001) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    if (this.dodgeTimer > 0) {
      const dx = moveLen > 0.1 ? moveX : Math.sin(this.facingYaw);
      const dz = moveLen > 0.1 ? moveZ : Math.cos(this.facingYaw);
      this.vx = dx * 15.5;
      this.vz = dz * 15.5;
    } else if (moveLen > 0.01) {
      const speed = this.blocking ? 3.5 : sprinting ? 9.2 : 6.1;
      if (sprinting) this.stamina = Math.max(0, this.stamina - 18 * dt);
      this.vx = THREE.MathUtils.lerp(this.vx, moveX * speed, 14 * dt);
      this.vz = THREE.MathUtils.lerp(this.vz, moveZ * speed, 14 * dt);
      const targetYaw = Math.atan2(moveX, moveZ);
      let diff = targetYaw - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingYaw += diff * Math.min(1, 13 * dt);
    } else {
      this.vx = THREE.MathUtils.lerp(this.vx, 0, 14 * dt);
      this.vz = THREE.MathUtils.lerp(this.vz, 0, 14 * dt);
    }

    if (!sprinting && this.dodgeTimer <= 0) {
      this.stamina = Math.min(this.maxStamina, this.stamina + 24 * dt);
    }

    const prevX = this.x;
    const prevZ = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.resolveCollisions();

    // Prevent climbing extreme cliff walls directly (Western retaining wall)
    const nextGround = this.getWalkableHeight(this.x, this.z);
    if (nextGround - this.y > 1.35 && this.grounded) {
      this.x = prevX;
      this.z = prevZ;
    }

    const groundY = this.getWalkableHeight(this.x, this.z);
    this.vy -= 23 * dt;
    this.y += this.vy * dt;
    if (this.y <= groundY) {
      this.y = groundY;
      this.vy = 0;
      this.grounded = true;
      this.jumpsUsed = 0;
    } else {
      this.grounded = false;
    }

    if (this.activeInterior === 'tavern' || this.activeInterior === 'cottage') {
      this.surface = 'wood';
    } else if (this.activeInterior === 'forge' || this.activeInterior === 'barracks') {
      this.surface = 'cobble';
    } else if (this.activeInterior === 'mine') {
      this.surface = 'rock';
    } else {
      this.surface = getSurfaceType(this.x, this.z);
    }
    const speedMag = Math.hypot(this.vx, this.vz);
    this.moveSpeedRatio = Math.min(1, speedMag / 9.0);

    if (this.grounded && speedMag > 1.2) {
      this.walkCycle += speedMag * dt * 1.6;
      this.onFootstep?.(this.surface);
    }

    // Animate humanoid rig (GLTF skeletal mixer or procedural fallback)
    this.rig.root.position.set(this.x, this.y, this.z);
    const spinOffset = this.spinTimer > 0 ? (1 - this.spinTimer / 0.38) * Math.PI * 2 : 0;
    this.rig.root.rotation.y = this.facingYaw + spinOffset;

    this.aegisVisual.visible = this.aegisTimer > 0;
    if (this.aegisTimer > 0) {
      this.aegisVisual.rotation.y = elapsed * 2.4;
      const pulse = 1 + Math.sin(elapsed * 5) * 0.04;
      this.aegisVisual.scale.setScalar(pulse);
    }

    if (this.anim) {
      if (this.spinTimer > 0) this.anim.play('spin');
      else if (this.spellcastTimer > 0) this.anim.play('spellcast');
      else if (this.bowAnimTimer > 0) this.anim.play('shoot');
      else if (this.blockHitTimer > 0) this.anim.play('blockhit');
      else if (this.attackTimer > 0) {
        const prefix = this.swordLv >= 2 ? 'attack2h' : 'attack';
        const step = Math.max(1, Math.min(3, this.attackStep || 1));
        this.anim.play(`${prefix}${step}` as 'attack1' | 'attack2' | 'attack3' | 'attack2h1' | 'attack2h2' | 'attack2h3');
      } else if (this.hitAnimTimer > 0) this.anim.play('hit');
      else if (this.dodgeTimer > 0) this.anim.play('dodge');
      else if (!this.grounded) this.anim.play('jump');
      else if (this.blocking) this.anim.play('block');
      else if (this.cheerTimer > 0 && speedMag < 0.8) this.anim.play('cheer');
      else if (speedMag > 6.8) this.anim.play('run');
      else if (speedMag > 0.7) this.anim.play('walk');
      else this.anim.play(this.swordLv >= 2 ? 'idle2h' : 'idle');
      this.anim.update(dt);
    } else {
      const swingAmt = this.grounded ? Math.sin(this.walkCycle) * 0.65 * this.moveSpeedRatio : 0.25;
      this.rig.legL.rotation.x = swingAmt;
      this.rig.legR.rotation.x = -swingAmt;
      this.rig.armL.rotation.x = this.blocking ? -1.1 : -swingAmt * 0.7;

      if (this.attackTimer > 0) {
        const p = 1 - this.attackTimer / 0.34;
        const slash = Math.sin(p * Math.PI);
        this.rig.armR.rotation.x = -1.6 + slash * 2.2;
        this.rig.armR.rotation.z = this.attackStep === 2 ? -0.75 * slash : 0.45 * slash;
        this.rig.body.rotation.y = (this.attackStep % 2 === 0 ? -1 : 1) * slash * 0.45;
      } else {
        this.rig.armR.rotation.x = swingAmt * 0.7;
        this.rig.armR.rotation.z = 0;
        this.rig.body.rotation.y = 0;
      }

      this.rig.body.rotation.x = this.dodgeTimer > 0 ? Math.PI * 2 * (1 - this.dodgeTimer / 0.28) : 0;
      if (this.rig.cape) {
        this.rig.cape.rotation.x = 0.14 + this.moveSpeedRatio * 0.48 + Math.sin(elapsed * 4.5) * 0.06;
      }
    }

    // Animate companion fox trailing player
    const desiredFoxX = this.x - Math.sin(this.facingYaw) * 1.65 - Math.cos(this.facingYaw) * 1.1;
    const desiredFoxZ = this.z - Math.cos(this.facingYaw) * 1.65 + Math.sin(this.facingYaw) * 1.1;
    this.foxPos.x = THREE.MathUtils.lerp(this.foxPos.x, desiredFoxX, 4.5 * dt);
    this.foxPos.z = THREE.MathUtils.lerp(this.foxPos.z, desiredFoxZ, 4.5 * dt);
    this.foxPos.y = this.getWalkableHeight(this.foxPos.x, this.foxPos.z);
    const fdx = desiredFoxX - this.foxPos.x;
    const fdz = desiredFoxZ - this.foxPos.z;
    const foxDist = Math.hypot(fdx, fdz);
    if (foxDist > 0.05) {
      this.fox.rotation.y = Math.atan2(fdx, fdz);
    }
    const speedFactor = Math.min(1, foxDist * 1.4);
    const hop = Math.abs(Math.sin(elapsed * 9)) * speedFactor * 0.09;
    this.fox.position.set(this.foxPos.x, this.foxPos.y + hop, this.foxPos.z);
    const tailPivot = this.fox.userData.tailPivot as THREE.Group | undefined;
    if (tailPivot) {
      tailPivot.rotation.y = Math.sin(elapsed * (3.5 + speedFactor * 5.5)) * (0.22 + speedFactor * 0.14);
    }
    const foxLegs = this.fox.userData.legs as THREE.Group[] | undefined;
    if (foxLegs && foxLegs.length === 4) {
      const stride = Math.sin(elapsed * 11) * 0.52 * speedFactor;
      foxLegs[0].rotation.x = stride;
      foxLegs[1].rotation.x = -stride;
      foxLegs[2].rotation.x = -stride;
      foxLegs[3].rotation.x = stride;
    }

    // Camera positioning
    if (cinematic) {
      const orbitA = elapsed * 0.22;
      const cx = this.x + Math.sin(orbitA) * 15;
      const cz = this.z + Math.cos(orbitA) * 15;
      camera.position.set(cx, this.y + 6.5, cz);
      camera.lookAt(this.x, this.y + 1.6, this.z);
      camera.fov = THREE.MathUtils.lerp(camera.fov, 50, 6 * dt);
      camera.updateProjectionMatrix();
      return;
    }

    const desiredBlend = this.cameraMode === 'diorama' && this.activeInterior === null ? 1 : 0;
    const camLerp = Math.min(1, 6.5 * dt);
    this.camModeBlend = THREE.MathUtils.lerp(this.camModeBlend, desiredBlend, camLerp);
    this.camPitch = THREE.MathUtils.lerp(this.camPitch, this.targetCamPitch, Math.min(1, 7.5 * dt));
    this.camDist = THREE.MathUtils.lerp(this.camDist, this.targetCamDist, Math.min(1, 7.5 * dt));

    const baseFov = THREE.MathUtils.lerp(56, 40, this.camModeBlend);
    const targetFov = THREE.MathUtils.lerp(baseFov, 22, this.spyglassBlend);
    const nextFov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, 8 * dt));
    if (Math.abs(camera.fov - nextFov) > 0.04) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    if (this.spyglassBlend > 0.3) {
      camera.position.set(this.x, this.y + 1.65, this.z);
      camera.lookAt(
        this.x - Math.sin(this.camYaw) * 20,
        this.y + 1.65 - Math.sin(this.camPitch - 0.25) * 14,
        this.z - Math.cos(this.camYaw) * 20
      );
      return;
    }

    const lookOffsetFwd = THREE.MathUtils.lerp(0, 15.5, this.camModeBlend);
    const lookX = this.x - Math.sin(this.camYaw) * lookOffsetFwd;
    const lookZ = this.z - Math.cos(this.camYaw) * lookOffsetFwd;
    const lookY = this.y + THREE.MathUtils.lerp(1.5, 4.2, this.camModeBlend);

    const zone = this.activeInterior !== null ? INTERIOR_ZONES[this.activeInterior] : null;
    const effDist = zone ? Math.min(this.camDist, zone.maxCamDist) : this.camDist;
    const horiz = Math.cos(this.camPitch) * effDist;
    const vert = Math.sin(this.camPitch) * effDist + THREE.MathUtils.lerp(1.9, 3.2, this.camModeBlend);
    let camX = lookX + Math.sin(this.camYaw) * horiz;
    let camZ = lookZ + Math.cos(this.camYaw) * horiz;
    let camY: number;
    if (zone) {
      camY = THREE.MathUtils.clamp(this.y + vert, zone.floorY + 1.2, zone.floorY + zone.ceilingY - 0.65);
      if (zone.shape === 'rect') {
        camX = THREE.MathUtils.clamp(camX, zone.centerX - zone.halfW + 0.4, zone.centerX + zone.halfW - 0.4);
        camZ = THREE.MathUtils.clamp(camZ, zone.centerZ - zone.halfD + 0.4, zone.centerZ + zone.halfD - 0.4);
      }
    } else {
      camY = Math.max(this.y + vert, getTerrainHeight(camX, camZ) + 0.85);
    }

    if (!this.camInitialized) {
      camera.position.set(camX, camY, camZ);
      this.currentLookAt.set(lookX, lookY, lookZ);
      this.camInitialized = true;
    } else {
      this._camTarget.set(camX, camY, camZ);
      this._lookTarget.set(lookX, lookY, lookZ);
      camera.position.lerp(this._camTarget, Math.min(1, 9.5 * dt));
      this.currentLookAt.lerp(this._lookTarget, Math.min(1, 10 * dt));
    }
    camera.lookAt(this.currentLookAt);

    if (this.shakeIntensity > 0.005) {
      const s = this.shakeIntensity;
      camera.position.x += Math.sin(elapsed * 58) * s * 0.45;
      camera.position.y += Math.cos(elapsed * 71) * s * 0.35;
      camera.position.z += Math.sin(elapsed * 47) * s * 0.35;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    } else {
      this.shakeIntensity = 0;
    }
  }

  private getWalkableHeight(x: number, z: number): number {
    if (this.activeInterior !== null) return INTERIOR_ZONES[this.activeInterior].floorY;
    if (z > 51.5 && Math.abs(x - 2) < 2.2) {
      return Math.max(getTerrainHeight(x, z), -0.43);
    }
    return getTerrainHeight(x, z);
  }
}
