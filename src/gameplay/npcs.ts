import * as THREE from 'three';
import { instantiateAnimatedCharacter, type AssetLibrary } from '../engine/assets';
import type { NPCData } from '../engine/types';
import { getTerrainHeight } from '../world/terrain';
import { createHumanoidRig } from './characterMesh';

export function buildIslandNPCs(scene: THREE.Scene, assets?: AssetLibrary): NPCData[] {
  const defs: Array<Omit<NPCData, 'rig' | 'anim'>> = [
    {
      id: 'helena',
      name: 'Estalajadeira Helena',
      title: 'Anfitriã do Pinheiro Dourado',
      x: 1.4,
      z: -10.5,
      yaw: 0.15,
      landmarkId: 'tavern',
      role: 'tavern',
      greeting: 'Bem-vindo a Valeflor, viajante! Nossa fogueira sempre está acesa para quem protege a ilha.',
      idleLines: [
        'O Capitão Aldric procura recrutas no Quartel.',
        'Os viajantes dizem que há 5 Relíquias escondidas pela ilha!',
      ],
    },
    {
      id: 'aldric',
      name: 'Capitão Aldric',
      title: 'Comandante do Quartel',
      x: -11.5,
      z: 10.5,
      yaw: 1.3,
      landmarkId: 'fort',
      role: 'captain',
      greeting: 'Mantenha a guarda firme! Use [LMB] para golpear com a espada e [G] para disparar flechas nos alvos.',
      idleLines: [
        'Acerte os alvos de arco para afiar a pontaria!',
        'Com [Q] você esquiva de qualquer golpe pesado.',
      ],
    },
    {
      id: 'borin',
      name: 'Ferreiro Borin',
      title: 'Mestre da Forja',
      x: -2.1,
      z: 5.4,
      yaw: 0.45,
      landmarkId: 'forge',
      role: 'blacksmith',
      greeting: 'Traga ouro e minério de ferro! Posso temperar sua espada, sua armadura e seu arco.',
      idleLines: [
        'O ferro da mina a leste é o mais duro do arquipélago!',
        'Boas lâminas salvam vidas na Caverna do Mirante.',
      ],
    },
    {
      id: 'mira',
      name: 'Boticária Mira',
      title: 'Ervanária da Vila',
      x: -12.2,
      z: -4.5,
      yaw: 0.45,
      landmarkId: 'cottage',
      role: 'apothecary',
      greeting: 'Colhi flores da campina ao amanhecer. Precisa de Poções de Rubi para sua jornada?',
      idleLines: [
        'Pressione [F] a qualquer hora para beber uma poção.',
        'Há um baú antigo no topo do Penhasco Ocidental!',
      ],
    },
    {
      id: 'mateus',
      name: 'Fazendeiro Mateus',
      title: 'Guardião do Trigal',
      x: 15.2,
      z: -0.5,
      yaw: -1.4,
      landmarkId: 'farm',
      role: 'farmer',
      greeting: 'O trigo cresceu forte este ano, mas gosmas verdes vivem rondando as cercas!',
      idleLines: [
        'Quebre caixotes e barris para achar ouro extra.',
        'As galinhas adoram o movimento da vila.',
      ],
    },
    {
      id: 'dario',
      name: 'Mineiro Dário',
      title: 'Escavador Veterano',
      x: 26.5,
      z: 12.2,
      yaw: -1.2,
      landmarkId: 'mine',
      role: 'miner',
      greeting: 'Cuidado adiante! Um Guardião de Ferro despertou nos trilhos da mina e bloqueia os veios de minério.',
      idleLines: [
        'Use [Q] para desviar do impacto no chão do Guardião!',
        'Derrotar o colosso rende minério precioso para o Borin.',
      ],
    },
  ];

  const colorMap: Record<NPCData['role'], Parameters<typeof createHumanoidRig>[0]> = {
    tavern: { tunic: '#9e382e', trim: '#e0b85c', pants: '#3e291e', skin: '#f0c4a0', hair: '#57331e' },
    captain: { tunic: '#2d4a7a', trim: '#d8b44c', pants: '#2c3038', skin: '#ecc09c', hair: '#4a3a30', cape: '#9e2323', hat: 'helm' },
    blacksmith: { tunic: '#4a3525', trim: '#9ca3af', pants: '#29221d', skin: '#e4b28d', hair: '#2e1f16' },
    apothecary: { tunic: '#346e54', trim: '#e6ca7a', pants: '#2b3d34', skin: '#f2c7a5', hair: '#733424', hat: 'hood' },
    farmer: { tunic: '#8d6c3e', trim: '#c7a454', pants: '#453827', skin: '#ebb992', hair: '#69492a' },
    miner: { tunic: '#5e564f', trim: '#d6a449', pants: '#302c28', skin: '#e3b28e', hair: '#38322c', hat: 'helm' },
  };

  const modelMap: Record<NPCData['role'], string> = {
    tavern: 'Rogue_Hooded',
    captain: 'Knight',
    blacksmith: 'Barbarian',
    apothecary: 'Mage',
    farmer: 'Rogue',
    miner: 'Barbarian',
  };

  const gearMap: Record<NPCData['role'], string[]> = {
    tavern: ['Rogue_Cape'],
    captain: ['1H_Sword', 'Badge_Shield', 'Knight_Helmet', 'Knight_Cape'],
    blacksmith: ['1H_Axe'],
    apothecary: ['Spellbook_open', 'Mage_Hat', 'Mage_Cape'],
    farmer: [],
    miner: ['2H_Axe', 'Barbarian_Hat'],
  };

  return defs.map((d) => {
    const rig = createHumanoidRig(colorMap[d.role], d.role === 'captain');
    const anim = assets ? instantiateAnimatedCharacter(assets, modelMap[d.role], 1.9, gearMap[d.role]) : null;
    if (anim) {
      rig.body.visible = false;
      rig.root.add(anim.root);
    }
    const y = getTerrainHeight(d.x, d.z);
    rig.root.position.set(d.x, y, d.z);
    rig.root.rotation.y = d.yaw;
    scene.add(rig.root);
    return { ...d, rig, anim: anim ?? undefined };
  });
}

export function animateNPCs(npcs: NPCData[], dt: number, elapsed: number, playerX: number, playerZ: number): void {
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.anim) {
      npc.anim.update(dt);
    } else {
      const breathe = Math.sin(elapsed * 2.1 + i * 1.4);
      npc.rig.body.position.y = breathe * 0.025;
      npc.rig.armL.rotation.x = breathe * 0.05;
      npc.rig.armR.rotation.x = -breathe * 0.05;
    }

    const dx = playerX - npc.x;
    const dz = playerZ - npc.z;
    const dist = Math.hypot(dx, dz);
    const targetYaw = dist < 7 ? Math.atan2(dx, dz) : npc.yaw;
    let diff = targetYaw - npc.rig.root.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    npc.rig.root.rotation.y += diff * 0.08;
  }
}
