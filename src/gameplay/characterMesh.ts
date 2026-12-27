import * as THREE from 'three';
import type { CharacterRig, EnemyKind } from '../engine/types';

export interface CharacterColors {
  tunic: string;
  trim: string;
  pants: string;
  skin: string;
  hair: string;
  cape?: string;
  hat?: 'hood' | 'helm' | 'apron' | 'none';
}

export function createHumanoidRig(colors: CharacterColors, armed = false): CharacterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const tunicMat = new THREE.MeshStandardMaterial({ color: colors.tunic, roughness: 0.68 });
  const trimMat = new THREE.MeshStandardMaterial({ color: colors.trim, roughness: 0.4, metalness: 0.35 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: colors.pants, roughness: 0.82 });
  const skinMat = new THREE.MeshStandardMaterial({ color: colors.skin, roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: colors.hair, roughness: 0.8 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#3d2516', roughness: 0.82 });

  // Sculpted tapered torso + tunic skirt
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.64, 12), tunicMat);
  torso.scale.set(1.1, 1, 0.78);
  torso.position.y = 1.02;
  body.add(torso);

  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.31, 0.22, 12), tunicMat);
  skirt.scale.set(1.1, 1, 0.82);
  skirt.position.y = 0.68;
  body.add(skirt);

  // Brass-buckled Belt
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.11, 12), bootMat);
  belt.scale.set(1.12, 1, 0.82);
  belt.position.y = 0.78;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.06), trimMat);
  buckle.position.set(0, 0.78, 0.22);
  body.add(belt, buckle);

  // Rounded Stylized Head
  const head = new THREE.Group();
  head.position.set(0, 1.4, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.225, 14, 12), skinMat);
  skull.scale.set(1, 1.05, 0.96);
  skull.position.y = 0.22;
  head.add(skull);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
  hair.position.set(0, 0.25, -0.02);
  hair.rotation.x = -0.25;
  head.add(hair);

  const eyeMat = new THREE.MeshBasicMaterial({ color: '#1b1d24' });
  for (const ex of [-0.075, 0.075]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), eyeMat);
    eye.position.set(ex, 0.22, 0.2);
    head.add(eye);
  }

  if (colors.hat === 'helm') {
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.255, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new THREE.MeshStandardMaterial({ color: '#9ea8b3', metalness: 0.78, roughness: 0.32 })
    );
    helm.position.y = 0.26;
    const crest = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.14, 0.28),
      new THREE.MeshStandardMaterial({ color: '#c42424', roughness: 0.65 })
    );
    crest.position.set(0, 0.52, -0.02);
    head.add(helm, crest);
  } else if (colors.hat === 'hood') {
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.44, 10), tunicMat);
    hood.position.set(0, 0.46, -0.04);
    hood.rotation.x = -0.18;
    head.add(hood);
  }
  body.add(head);

  // Capsule Arms + Pauldrons
  const armL = new THREE.Group();
  armL.position.set(-0.35, 1.28, 0);
  const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), trimMat);
  const armLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.38, 6, 8), tunicMat);
  armLMesh.position.y = -0.24;
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), skinMat);
  handL.position.y = -0.5;
  armL.add(pauldronL, armLMesh, handL);
  body.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.35, 1.28, 0);
  const pauldronR = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), trimMat);
  const armRMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.38, 6, 8), tunicMat);
  armRMesh.position.y = -0.24;
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), skinMat);
  handR.position.y = -0.5;
  armR.add(pauldronR, armRMesh, handR);
  body.add(armR);

  // Capsule Legs + Rounded Boots
  const legL = new THREE.Group();
  legL.position.set(-0.14, 0.68, 0);
  const legLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.32, 6, 8), pantsMat);
  legLMesh.position.y = -0.24;
  const bootL = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.16, 6, 8), bootMat);
  bootL.position.set(0, -0.54, 0.02);
  legL.add(legLMesh, bootL);
  body.add(legL);

  const legR = new THREE.Group();
  legR.position.set(0.14, 0.68, 0);
  const legRMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.32, 6, 8), pantsMat);
  legRMesh.position.y = -0.24;
  const bootR = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.16, 6, 8), bootMat);
  bootR.position.set(0, -0.54, 0.02);
  legR.add(legRMesh, bootR);
  body.add(legR);

  let cape: THREE.Mesh | undefined;
  if (colors.cape) {
    cape = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.82, 0.045),
      new THREE.MeshStandardMaterial({ color: colors.cape, roughness: 0.82 })
    );
    cape.position.set(0, 0.92, -0.22);
    cape.rotation.x = 0.12;
    body.add(cape);
  }

  let swordPivot: THREE.Group | undefined;
  let shieldMesh: THREE.Mesh | undefined;
  let bowMesh: THREE.Group | undefined;

  if (armed) {
    swordPivot = new THREE.Group();
    swordPivot.position.set(0, -0.48, 0.08);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.08), trimMat);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), trimMat);
    pommel.position.y = -0.22;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 8), bootMat);
    grip.position.y = -0.1;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.96, 0.035),
      new THREE.MeshStandardMaterial({ color: '#e2eaf5', metalness: 0.85, roughness: 0.18 })
    );
    blade.position.y = 0.5;
    swordPivot.add(hilt, pommel, grip, blade);
    swordPivot.rotation.x = Math.PI * 0.42;
    armR.add(swordPivot);

    shieldMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.28, 0.08, 12),
      new THREE.MeshStandardMaterial({ color: '#a82622', roughness: 0.52, metalness: 0.35 })
    );
    shieldMesh.rotation.z = Math.PI / 2;
    shieldMesh.position.set(-0.11, -0.34, 0.14);
    armL.add(shieldMesh);

    bowMesh = new THREE.Group();
    bowMesh.position.set(0, -0.45, 0.15);
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.035, 6, 14, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#784824', roughness: 0.72 })
    );
    arc.rotation.z = -Math.PI / 2;
    bowMesh.add(arc);
    bowMesh.visible = false;
    armL.add(bowMesh);
  }

  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return { root, body, head, armL, armR, legL, legR, cape, swordPivot, shieldMesh, bowMesh };
}

export function createCompanionFox(): THREE.Group {
  const fox = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: '#e27428', roughness: 0.72 });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#faefd8', roughness: 0.8 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#2e1e18', roughness: 0.75 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#171518' });

  // Torso raised cleanly on four slender legs
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.34, 8, 12), furMat);
  body.rotation.x = Math.PI / 2;
  body.scale.set(0.92, 1.0, 0.96);
  body.position.set(0, 0.36, 0);

  // Fluffy cream chest ruff
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 10), creamMat);
  chest.scale.set(0.95, 1.15, 0.9);
  chest.position.set(0, 0.38, 0.19);

  // Sculpted head + cream cheeks + tapered snout + nose + shiny eyes + tufted ears
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.54, 0.28);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), furMat);
  cranium.scale.set(1.06, 0.92, 0.98);
  headGroup.add(cranium);

  const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), creamMat);
  cheek.scale.set(1.18, 0.58, 0.78);
  cheek.position.set(0, -0.04, 0.04);
  headGroup.add(cheek);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.2, 8), furMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.025, 0.17);
  headGroup.add(snout);

  const muzzleUnder = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.18, 8), creamMat);
  muzzleUnder.rotation.x = Math.PI / 2;
  muzzleUnder.position.set(0, -0.042, 0.16);
  headGroup.add(muzzleUnder);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), darkMat);
  nose.position.set(0, -0.022, 0.265);
  headGroup.add(nose);

  for (const ex of [-0.062, 0.062]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), eyeMat);
    eye.position.set(ex, 0.032, 0.125);
    headGroup.add(eye);

    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.16, 6), furMat);
    ear.position.set(ex * 1.45, 0.16, -0.02);
    ear.rotation.z = ex < 0 ? 0.18 : -0.18;
    const earInner = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.11, 5), creamMat);
    earInner.position.set(ex * 1.45, 0.15, 0.008);
    earInner.rotation.z = ear.rotation.z;
    const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.055, 5), darkMat);
    earTip.position.set(ex * 1.62, 0.22, -0.02);
    earTip.rotation.z = ear.rotation.z;
    headGroup.add(ear, earInner, earTip);
  }

  // Four jointed legs touching y = 0
  const makeLeg = (lx: number, lz: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, 0.28, lz);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.22, 8), furMat);
    upper.position.y = -0.11;
    const paw = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.08, 8), darkMat);
    paw.position.set(0, -0.24, 0.015);
    legPivot.add(upper, paw);
    fox.add(legPivot);
    return legPivot;
  };
  const legFL = makeLeg(-0.085, 0.16);
  const legFR = makeLeg(0.085, 0.16);
  const legBL = makeLeg(-0.085, -0.16);
  const legBR = makeLeg(0.085, -0.16);

  // Curved bushy tail with cream tip on a wag pivot
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.36, -0.24);
  const tailBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.22, 6, 10), furMat);
  tailBase.position.set(0, 0.07, -0.14);
  tailBase.rotation.x = 1.05;
  const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 8), creamMat);
  tailTip.position.set(0, 0.16, -0.3);
  tailTip.rotation.x = -0.52;
  tailPivot.add(tailBase, tailTip);

  fox.add(body, chest, headGroup, tailPivot);
  fox.userData.tailPivot = tailPivot;
  fox.userData.legs = [legFL, legFR, legBL, legBR];

  fox.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return fox;
}

export function createEnemyMesh(kind: EnemyKind): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'slime') {
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 16, 12),
      new THREE.MeshStandardMaterial({
        color: '#46d15c',
        emissive: '#144d1e',
        emissiveIntensity: 0.3,
        roughness: 0.18,
        transparent: true,
        opacity: 0.9,
      })
    );
    body.scale.set(1.15, 0.85, 1.15);
    body.position.y = 0.45;
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#101410' });
    for (const ex of [-0.18, 0.18]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeMat);
      eye.position.set(ex, 0.55, 0.5);
      g.add(eye);
    }
    g.add(body);
  } else if (kind === 'goblin' || kind === 'goblin_archer') {
    const rig = createHumanoidRig({
      tunic: '#5c4228',
      trim: '#8d6e3f',
      pants: '#3a2b1a',
      skin: '#588c42',
      hair: '#1f2618',
      hat: 'none',
    });
    rig.root.scale.setScalar(0.84);
    const club = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.05, 0.72, 8),
      new THREE.MeshStandardMaterial({ color: '#5b391e', roughness: 0.9 })
    );
    club.rotation.x = Math.PI / 2;
    club.position.set(0, -0.45, 0.26);
    rig.armR.add(club);
    g.add(rig.root);
  } else {
    const armorMat = new THREE.MeshStandardMaterial({ color: '#46505d', metalness: 0.82, roughness: 0.28 });
    const darkIronMat = new THREE.MeshStandardMaterial({ color: '#272d36', metalness: 0.78, roughness: 0.36 });
    const brassTrimMat = new THREE.MeshStandardMaterial({ color: '#cf9e3e', metalness: 0.84, roughness: 0.26 });
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#ffa542',
      emissive: '#ff5200',
      emissiveIntensity: 2.2,
      roughness: 0.22,
    });

    // Armored legs + greaves touching y = 0
    for (const lx of [-0.52, 0.52]) {
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.62), darkIronMat);
      boot.position.set(lx, 0.17, 0.06);
      const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.85, 8), armorMat);
      greave.position.set(lx, 0.72, 0);
      const kneeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.44), brassTrimMat);
      kneeTrim.position.set(lx, 0.96, 0.04);
      g.add(boot, greave, kneeTrim);
    }

    // Waisted forge torso + chestplate + furnace grate + glowing core
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.56, 0.55, 8), darkIronMat);
    waist.position.y = 1.32;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.18, 8), brassTrimMat);
    belt.position.y = 1.48;
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 0.72, 1.32, 8), armorMat);
    chest.scale.set(1.08, 1, 0.86);
    chest.position.y = 2.15;
    const chestRim = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.18, 1.15), brassTrimMat);
    chestRim.position.set(0, 2.72, 0.02);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat);
    core.position.set(0, 2.15, 0.62);

    for (const gx of [-0.26, 0.26]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.88, 0.14), darkIronMat);
      rib.position.set(gx, 2.15, 0.72);
      g.add(rib);
    }
    for (const bx of [-0.45, 0.45]) {
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.62, 5), darkIronMat);
      crest.position.set(bx, 2.86, -0.35);
      crest.rotation.x = -0.35;
      g.add(crest);
    }

    // Armored helm + glowing visor slit + forged horns
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.52, 0.72, 8), armorMat);
    head.position.set(0, 3.12, 0.05);
    const helmBand = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.14, 8), brassTrimMat);
    helmBand.position.set(0, 3.35, 0.05);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.12), coreMat);
    visor.position.set(0, 3.12, 0.45);
    for (const hx of [-0.46, 0.46]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.48, 5), brassTrimMat);
      horn.position.set(hx, 3.42, 0.05);
      horn.rotation.z = hx < 0 ? 0.55 : -0.55;
      g.add(horn);
    }

    // Articulated shoulder pivots (left & right + Great Forge Hammer)
    const makeArm = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 1.24, 2.55, 0);

      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.44, 10, 8), armorMat);
      pauldron.scale.set(1.1, 0.85, 1.05);
      const pauldronTrim = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 5), brassTrimMat);
      pauldronTrim.position.set(side * 0.18, 0.4, 0);
      pauldronTrim.rotation.z = -side * 0.4;

      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.78, 8), darkIronMat);
      upper.position.y = -0.42;
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.23, 0.78, 8), armorMat);
      forearm.position.set(0, -1.04, 0.08);
      const fist = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), brassTrimMat);
      fist.position.set(0, -1.48, 0.12);

      pivot.add(pauldron, pauldronTrim, upper, forearm, fist);
      return pivot;
    };

    const armL = makeArm(-1);
    const armR = makeArm(1);

    // Great Forge Hammer on armR
    const hammer = new THREE.Group();
    hammer.position.set(0, -1.48, 0.22);
    hammer.rotation.x = Math.PI * 0.42;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.25, 8), darkIronMat);
    shaft.position.y = 0.75;
    const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.68, 1.28), armorMat);
    hammerHead.position.y = 1.72;
    const hammerCollar = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.74, 0.34), brassTrimMat);
    hammerCollar.position.y = 1.72;
    for (const hz of [-0.65, 0.65]) {
      const face = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.5, 0.06), coreMat);
      face.position.set(0, 1.72, hz);
      hammer.add(face);
    }
    hammer.add(shaft, hammerHead, hammerCollar);
    armR.add(hammer);

    g.add(waist, belt, chest, chestRim, core, head, helmBand, visor, armL, armR);
    g.userData.armL = armL;
    g.userData.armR = armR;
    g.userData.core = core;
    g.userData.coreMat = coreMat;
  }
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  return g;
}
