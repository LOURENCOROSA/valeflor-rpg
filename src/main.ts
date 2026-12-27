import * as THREE from 'three';
import './ui/styles.css';
import { loadAssetLibrary } from './engine/assets';
import { AudioEngine } from './engine/audio';
import { EnvironmentController } from './engine/environment';
import { GameRenderer } from './engine/renderer';
import { applyRealPbrMaps, buildProceduralTextures } from './engine/textures';
import type { EnemyData, NPCData, QualityLevel, TimeOfDay, WeatherMode } from './engine/types';
import { CombatManager } from './gameplay/combat';
import { animateNPCs, buildIslandNPCs } from './gameplay/npcs';
import { PlayerController } from './gameplay/player';
import { GameProgress } from './gameplay/quests';
import { GameHUD } from './ui/hud';
import { ModalManager } from './ui/modals';
import { INTERIOR_ZONES, type InteriorId } from './world/buildingInteriors';
import { getTerrainHeight } from './world/terrain';
import { buildIslandWorld } from './world/worldBuilder';

const loadingEl = document.getElementById('loading')!;
const loadBarEl = document.getElementById('load-bar')!;
const loadStatusEl = document.getElementById('load-status')!;

function setProgress(pct: number, text: string): void {
  loadBarEl.style.width = `${pct}%`;
  loadStatusEl.textContent = text;
}

async function bootstrap(): Promise<void> {
  const progress = new GameProgress();
  const audio = new AudioEngine();

  setProgress(15, 'Sintetizando ventos e ondas da enseada...');
  await audio.initBuffers();
  audio.setMuted(progress.data.muted);

  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.3, 420);

  const renderer = new GameRenderer(canvas, scene, camera);
  renderer.setQuality(progress.data.quality);

  const env = new EnvironmentController(scene, renderer.webgl);
  env.setQuality(progress.data.quality);
  env.setTimeOfDay(progress.data.timeOfDay);
  env.setWeather(progress.data.weather);

  const maxAniso = renderer.webgl.capabilities.getMaxAnisotropy();
  setProgress(24, 'Preparando texturas base da ilha...');
  const textures = await buildProceduralTextures(maxAniso, (f) => {
    setProgress(24 + Math.round(f * 18), 'Preparando texturas base da ilha...');
  });

  setProgress(44, 'Carregando modelos 3D esculpidos e texturas PBR...');
  const assets = await loadAssetLibrary(maxAniso, (f, label) => {
    setProgress(44 + Math.round(f * 32), label);
  });
  applyRealPbrMaps(textures, assets.pbr);
  env.setHdri(assets.hdri);

  setProgress(78, 'Erguendo o quartel, a estalagem e a mina...');
  const world = buildIslandWorld(textures, progress.data.discovered, assets);
  scene.add(world.root);

  const npcs = buildIslandNPCs(scene, assets);
  const player = new PlayerController(scene, canvas, world.boxColliders, world.cylinderColliders, assets);
  player.applyEquipment(progress.data.swordLv, progress.data.armorLv, progress.data.bowLv);

  const hud = new GameHUD(
    document.getElementById('hud-root')!,
    document.getElementById('npc-layer')!,
    document.getElementById('fx-layer')!
  );

  let hudHidden = false;
  let cinematic = false;
  let hitstopTimer = 0;
  let archeryActive = false;
  let archeryTimer = 0;
  let archeryScore = 0;
  let lockedEnemy: EnemyData | null = null;

  const combat = new CombatManager(
    scene,
    world.destructibles,
    world.archeryTargets,
    world.dummyTargets,
    world.chests,
    {
      onDamageNumber: (pos, text, color) => hud.spawnDamageNumber(pos, text, color),
      onComboUpdate: (combo) => hud.updateCombo(combo),
      onGainRewards: (gold, xp, ore) => {
        if (gold > 0) progress.data.gold += gold;
        if (ore > 0) progress.data.ore += ore;
        if (xp > 0 && progress.addXp(xp)) {
          audio.playQuest();
          player.triggerCheer();
          hud.showToast(`Subiu para o Nível ${progress.data.level}!`);
        }
        progress.markDirty();
      },
      onTargetHit: (bullseye, source) => {
        progress.data.targetsHit += 1;
        if (archeryActive && source === 'arrow') {
          archeryScore += bullseye ? 25 : 10;
        }
        const cur = progress.getCurrentQuest();
        if (cur.id === 'train-aldric') {
          const req = cur.requiredCount ?? 3;
          progress.data.questProgress = Math.min(req, progress.data.questProgress + 1);
          if (progress.data.questProgress >= req) {
            hud.showToast('Alvos atingidos! Fale com o Capitão Aldric no Quartel.');
          }
        }
        progress.markDirty();
      },
      onCrateSmashed: () => {
        progress.data.cratesSmashed += 1;
        progress.markDirty();
      },
      onEnemyKilled: (kind, isBoss) => {
        if (kind === 'slime') {
          progress.data.slimesDefeated += 1;
          const cur = progress.getCurrentQuest();
          if (cur.id === 'clear-slimes') {
            const req = cur.requiredCount ?? 4;
            progress.data.questProgress = Math.min(req, progress.data.questProgress + 1);
            if (progress.data.questProgress >= req) {
              hud.showToast('Trigal seguro! Visite o Ferreiro Borin.');
            }
          }
        } else if (kind === 'goblin' || kind === 'goblin_archer') {
          progress.data.goblinsDefeated += 1;
          if (progress.advanceQuestIfMatch('cave-goblins', 1)) {
            audio.playQuest();
            hud.showToast('Nova Missão: O Guardião da Mina!');
            checkAutoCompleteBossQuest();
          }
        } else if (isBoss) {
          progress.data.bossDefeated = true;
          if (progress.advanceQuestIfMatch('defeat-guardian', 1)) {
            audio.playQuest();
            hud.showToast('Vitória! Você se tornou o Campeão de Valeflor!');
          }
        }
        progress.markDirty();
      },
      onPlayerHurt: (dmg) => {
        audio.playHit(false);
        hud.triggerDamageVignette();
        player.triggerHurtAnim();
        progress.data.hp = Math.max(0, progress.data.hp - dmg);
        if (progress.data.hp <= 0) {
          progress.data.hp = progress.getMaxHp();
          archeryActive = false;
          lockedEnemy = null;
          player.lockedTarget = null;
          applyInteriorState(null);
          player.teleportTo(5.5, getTerrainHeight(5.5, 23.5), 23.5, Math.PI - 0.18, null);
          hud.showToast('Você foi resgatado para a vila de Valeflor!');
        }
        progress.markDirty();
      },
      onBlockHit: () => {
        audio.playSword(1);
        player.triggerBlockHit();
      },
      onParrySuccess: () => {
        player.triggerParrySuccess();
        hud.showToast('Parry Perfeito! Contra-ataque 2× pronto!');
      },
      onChestOpened: (chest) => {
        if (!progress.data.relics.includes(chest.relicName)) {
          progress.data.relics.push(chest.relicName);
        }
        progress.data.gold += 35;
        progress.data.ore += 1;
        progress.markDirty();
        hud.showToast(`Relíquia encontrada: ${chest.relicName}! (+35 Ouro)`);
      },
      onSound: (type) => {
        if (type === 'hit') audio.playHit(false);
        else if (type === 'heavy') audio.playHit(true);
        else if (type === 'smash') audio.playSmash();
        else if (type === 'coin') audio.playCoin();
        else if (type === 'bullseye') audio.playBullseye();
        else if (type === 'chest') audio.playChest();
        else if (type === 'parry') audio.playParry();
        else if (type === 'explosion') audio.playExplosion();
      },
      onImpactFeedback: (hitstopSec, shakeIntensity) => {
        hitstopTimer = Math.max(hitstopTimer, hitstopSec);
        player.addCameraShake(shakeIntensity);
      },
    },
    assets,
    world.boxColliders,
    world.cylinderColliders
  );
  combat.syncOpenedChests(progress.data.relics);
  combat.syncBossDefeated(progress.data.bossDefeated);

  const applyInteriorState = (nextId: InteriorId | null) => {
    lockedEnemy = null;
    player.lockedTarget = null;
    world.setActiveInterior(nextId);
    combat.setActiveInterior(nextId);
    env.setIndoorMode(nextId !== null);
    for (const n of npcs) {
      n.rig.root.visible = nextId === null;
    }
  };

  const checkAutoCompleteBossQuest = () => {
    if (progress.data.bossDefeated && progress.advanceQuestIfMatch('defeat-guardian', 1)) {
      audio.playQuest();
      hud.showToast('Vitória! Você já havia derrotado o Guardião!');
      progress.markDirty();
    }
  };

  applyInteriorState(null);
  checkAutoCompleteBossQuest();

  const modals = new ModalManager(document.getElementById('modal-root')!, {
    onClose: () => {
      player.modalOpen = false;
    },
    onUpgradeSword: () => {
      const cost = 30 + progress.data.swordLv * 35;
      const ore = 1 + progress.data.swordLv;
      if (progress.data.swordLv < 3 && progress.data.gold >= cost && progress.data.ore >= ore) {
        progress.data.gold -= cost;
        progress.data.ore -= ore;
        progress.data.swordLv += 1;
        player.applyEquipment(progress.data.swordLv, progress.data.armorLv, progress.data.bowLv);
        const swordNames = ['', 'Espada Temperada', 'Montante de Aço', 'Lâmina Lendária'];
        hud.showToast(`Forjado: ${swordNames[progress.data.swordLv]}!`);
        audio.playQuest();
        progress.markDirty();
      }
    },
    onUpgradeArmor: () => {
      const cost = 28 + progress.data.armorLv * 32;
      const ore = 1 + progress.data.armorLv;
      if (progress.data.armorLv < 3 && progress.data.gold >= cost && progress.data.ore >= ore) {
        progress.data.gold -= cost;
        progress.data.ore -= ore;
        progress.data.armorLv += 1;
        progress.data.maxHp = progress.getMaxHp();
        progress.data.hp = progress.data.maxHp;
        player.applyEquipment(progress.data.swordLv, progress.data.armorLv, progress.data.bowLv);
        const shieldNames = ['', 'Escudo Retangular equipado!', 'Escudo Real equipado!', 'Escudo de Espinhos Lendário equipado!'];
        hud.showToast(shieldNames[progress.data.armorLv]);
        audio.playQuest();
        progress.markDirty();
      }
    },
    onUpgradeBow: () => {
      const cost = 25 + progress.data.bowLv * 30;
      const ore = 1 + progress.data.bowLv;
      if (progress.data.bowLv < 3 && progress.data.gold >= cost && progress.data.ore >= ore) {
        progress.data.gold -= cost;
        progress.data.ore -= ore;
        progress.data.bowLv += 1;
        player.applyEquipment(progress.data.swordLv, progress.data.armorLv, progress.data.bowLv);
        hud.showToast(`Arco Longo Nv.${progress.data.bowLv} forjado!`);
        audio.playQuest();
        progress.markDirty();
      }
    },
    onBuyPotion: () => {
      if (progress.data.gold >= 15) {
        progress.data.gold -= 15;
        progress.data.potions += 1;
        audio.playCoin();
        progress.markDirty();
      }
    },
    onHealRest: () => {
      progress.data.hp = progress.getMaxHp();
      audio.playHeal();
      hud.showToast('Vida completamente restaurada na estalagem!');
      progress.markDirty();
    },
    onStartArchery: () => {
      const sy = getTerrainHeight(-12.8, 10.6);
      applyInteriorState(null);
      player.teleportTo(-12.8, sy, 10.6, -Math.PI / 2, null);
      player.camYaw = Math.PI / 2;
      player.setCameraMode('thirdperson');
      archeryActive = true;
      archeryTimer = 30;
      archeryScore = 0;
      audio.playQuest();
      hud.showToast('Desafio de Arco iniciado! Use [G] para acertar os alvos!');
    },
    onFastTravel: (lm) => {
      const safeSpots: Record<string, [number, number]> = {
        tavern: [0, -6.5],
        fort: [-9.5, 12],
        forge: [2.2, 8.6],
        cottage: [-11, -4.5],
        farm: [14.2, -0.5],
        mine: [30, 14],
        cave: [23, -23.5],
        pier: [2, 50.5],
      };
      const [tx, tz] = safeSpots[lm.id] ?? [lm.x, lm.z];
      archeryActive = false;
      applyInteriorState(null);
      player.teleportTo(tx, getTerrainHeight(tx, tz), tz, Math.PI, null);
      audio.playQuest();
      hud.showToast(`Viagem rápida: ${lm.name}`);
    },
    onQualityChange: (q: QualityLevel) => {
      progress.data.quality = q;
      renderer.setQuality(q);
      env.setQuality(q);
      progress.markDirty();
    },
    onTimeChange: (t: TimeOfDay) => {
      progress.data.timeOfDay = t;
      env.setTimeOfDay(t);
      progress.markDirty();
    },
    onWeatherChange: (w: WeatherMode) => {
      progress.data.weather = w;
      env.setWeather(w);
      progress.markDirty();
    },
    onToggleMute: () => {
      progress.data.muted = !progress.data.muted;
      audio.setMuted(progress.data.muted);
      progress.markDirty();
    },
    onNewGame: () => {
      progress.reset();
      window.location.reload();
    },
  });

  const openModalSafely = (fn: () => void) => {
    player.modalOpen = true;
    player.clearInputs();
    if (document.pointerLockElement) document.exitPointerLock?.();
    audio.playUi();
    fn();
  };

  const openNpcInteraction = (npc: NPCData) => {
    const cur = progress.getCurrentQuest();
    if (cur.id === 'talk-helena' && npc.id === 'helena') {
      if (progress.advanceQuestIfMatch('talk-helena', 1)) {
        audio.playQuest();
        hud.showToast('Nova Missão: Provação do Quartel!');
      }
    } else if (cur.id === 'train-aldric' && npc.id === 'aldric' && progress.data.questProgress >= (cur.requiredCount ?? 3)) {
      if (progress.advanceQuestIfMatch('train-aldric', 0)) {
        audio.playQuest();
        hud.showToast('Nova Missão: Ameaça no Trigal!');
      }
    } else if (cur.id === 'clear-slimes' && npc.id === 'borin' && progress.data.questProgress >= (cur.requiredCount ?? 4)) {
      if (progress.advanceQuestIfMatch('clear-slimes', 0)) {
        audio.playQuest();
        hud.showToast('Nova Missão: Sombra no Mirante!');
      }
    }
    checkAutoCompleteBossQuest();
    openModalSafely(() => modals.openNpc(npc, progress.data));
  };

  hud.onOpenMap = () => {
    const q = progress.getCurrentQuest();
    const mapPos = player.activeInterior !== null ? INTERIOR_ZONES[player.activeInterior].surfacePortal : player;
    openModalSafely(() => modals.openMap(hud.getMinimapBgCanvas(), world.landmarks, mapPos.x, mapPos.z, q.targetX, q.targetZ));
  };
  hud.onOpenJournal = () => {
    openModalSafely(() => modals.openJournal(progress.data, world.landmarks));
  };
  hud.onOpenPause = () => {
    openModalSafely(() => modals.openPause(progress.data));
  };
  hud.onCastSkill = (slot) => {
    audio.unlock();
    player.tryCastSkill(slot);
  };

  player.onAttackSwing = (step, heavy) => {
    audio.unlock();
    audio.playSword(step);
    const isRiposte = player.riposteTimer > 0;
    if (isRiposte) player.riposteTimer = 0;
    combat.performSwordSlash(
      player.x,
      player.y,
      player.z,
      player.facingYaw,
      progress.getSwordDamage(),
      heavy,
      step,
      isRiposte
    );
  };
  player.onSkillCast = (slot, origin, dir) => {
    audio.unlock();
    audio.playSkill(slot);
    if (slot === 1) {
      combat.performWhirlwind(player.x, player.y, player.z, Math.round(progress.getSwordDamage() * 1.65));
    } else if (slot === 2) {
      combat.spawnSolarFlare(origin, dir, Math.round((progress.getSwordDamage() + progress.getBowDamage()) * 0.95));
    } else {
      hud.showToast('Égide de Valeflor ativa! (-65% dano e regeneração)');
    }
  };
  player.onBowShoot = (origin, dir) => {
    audio.unlock();
    audio.playBow();
    combat.spawnArrow(origin, dir, progress.getBowDamage());
  };
  player.onFootstep = (surf) => {
    audio.playStep(surf);
  };

  const getNearestInteract = () => {
    if (player.activeInterior === null) {
      for (const zone of Object.values(INTERIOR_ZONES)) {
        if (Math.hypot(player.x - zone.surfacePortal.x, player.z - zone.surfacePortal.z) < 3.0) {
          return { type: 'enter-interior' as const, zone, label: `Entrar: ${zone.name}` };
        }
      }
    } else {
      const curZone = INTERIOR_ZONES[player.activeInterior];
      if (Math.hypot(player.x - curZone.exitPortal.x, player.z - curZone.exitPortal.z) < 3.0) {
        return { type: 'exit-interior' as const, zone: curZone, label: 'Sair para a Ilha de Valeflor' };
      }
      for (const st of world.interiorStations) {
        if (st.interiorId !== curZone.id) continue;
        if (Math.hypot(player.x - st.x, player.z - st.z) < st.radius) {
          return { type: 'station' as const, station: st, label: st.label };
        }
      }
    }
    for (const c of world.chests) {
      if (!c.opened && Math.hypot(c.x - player.x, c.z - player.z) < 2.6) {
        return { type: 'chest' as const, chest: c, label: `Abrir ${c.name}` };
      }
    }
    let bestNpc = null;
    let bestDist = 3.2;
    for (const n of npcs) {
      const d = Math.hypot(n.x - player.x, n.z - player.z);
      if (d < bestDist) {
        bestDist = d;
        bestNpc = n;
      }
    }
    if (bestNpc) {
      return { type: 'npc' as const, npc: bestNpc, label: `Conversar com ${bestNpc.name}` };
    }
    return null;
  };

  const timeModes: TimeOfDay[] = ['day', 'sunset', 'dusk', 'night'];
  const weatherModes: WeatherMode[] = ['clear', 'breezy', 'rain'];

  window.addEventListener('keydown', (e) => {
    audio.unlock();
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (modals.isOpen()) {
        modals.close();
      } else {
        hud.onOpenPause?.();
      }
      return;
    }

    if (e.code === 'KeyM') {
      if (modals.current === 'map') modals.close();
      else if (!modals.isOpen()) hud.onOpenMap?.();
      return;
    }

    if (e.code === 'KeyJ') {
      if (modals.current === 'journal') modals.close();
      else if (!modals.isOpen()) hud.onOpenJournal?.();
      return;
    }

    if (e.code === 'Tab') {
      e.preventDefault();
      if (modals.isOpen()) return;
      if (lockedEnemy && !lockedEnemy.dead && lockedEnemy.mesh.visible) {
        lockedEnemy = null;
        player.lockedTarget = null;
        hud.showToast('Lock-On desativado');
      } else {
        let best: EnemyData | null = null;
        let bestDist = 24;
        for (const en of combat.enemies) {
          if (en.dead || !en.mesh.visible) continue;
          const d = Math.hypot(en.x - player.x, en.z - player.z);
          if (d < bestDist) {
            bestDist = d;
            best = en;
          }
        }
        lockedEnemy = best;
        player.lockedTarget = best;
        hud.showToast(best ? `Alvo travado: ${best.name}` : 'Nenhum inimigo próximo para travar alvo');
      }
      return;
    }

    if (modals.isOpen()) return;

    if (e.code === 'KeyE') {
      const target = getNearestInteract();
      if (!target) return;
      if (target.type === 'enter-interior') {
        const z = target.zone;
        applyInteriorState(z.id);
        player.camYaw = z.entrySpawn.yaw + Math.PI;
        player.teleportTo(z.entrySpawn.x, z.entrySpawn.y, z.entrySpawn.z, z.entrySpawn.yaw, z.id);
        audio.playUi();
        hud.showToast(
          z.id === 'mine'
            ? 'Você entrou na Câmara dos Cristais — quebre os veios de minério!'
            : `Entrou em: ${z.name}`
        );
      } else if (target.type === 'exit-interior') {
        const ret = target.zone.surfaceReturn;
        applyInteriorState(null);
        player.camYaw = ret.yaw + Math.PI;
        player.teleportTo(ret.x, getTerrainHeight(ret.x, ret.z), ret.z, ret.yaw, null);
        audio.playUi();
        hud.showToast('De volta à Ilha de Valeflor!');
      } else if (target.type === 'station') {
        const act = target.station.action;
        if (act === 'rest') {
          progress.data.hp = progress.getMaxHp();
          player.stamina = player.maxStamina;
          audio.playHeal();
          hud.spawnDamageNumber(new THREE.Vector3(player.x, player.y + 1.8, player.z), 'Vida & Vigor 100%', '#6df282');
          hud.showToast('Você descansou na cama da Estalagem! Vida e Vigor restaurados.');
          progress.markDirty();
        } else if (act === 'cauldron') {
          progress.data.hp = Math.min(progress.getMaxHp(), progress.data.hp + 35);
          audio.playHeal();
          hud.spawnDamageNumber(new THREE.Vector3(player.x, player.y + 1.8, player.z), '+35 Vida (Elixir)', '#6df282');
          progress.markDirty();
        } else if (act === 'map') {
          hud.onOpenMap?.();
        } else if (act === 'forge') {
          const borin = npcs.find((n) => n.id === 'borin');
          if (borin) openNpcInteraction(borin);
        } else if (act === 'alchemy') {
          const mira = npcs.find((n) => n.id === 'mira');
          if (mira) openNpcInteraction(mira);
        } else if (act === 'tavern-npc') {
          const helena = npcs.find((n) => n.id === 'helena');
          if (helena) openNpcInteraction(helena);
        } else if (act === 'captain-npc') {
          const aldric = npcs.find((n) => n.id === 'aldric');
          if (aldric) openNpcInteraction(aldric);
        }
      } else if (target.type === 'chest') {
        combat.tryInteractChest(player.x, player.z, progress.data.relics);
      } else {
        openNpcInteraction(target.npc);
      }
    } else if (e.code === 'KeyF') {
      if (progress.data.potions > 0 && progress.data.hp < progress.getMaxHp()) {
        progress.data.potions -= 1;
        progress.data.hp = Math.min(progress.getMaxHp(), progress.data.hp + 45);
        audio.playHeal();
        hud.spawnDamageNumber(new THREE.Vector3(player.x, player.y + 1.8, player.z), '+45 Vida', '#6df282');
        progress.markDirty();
      }
    } else if (e.code === 'KeyT') {
      const idx = (timeModes.indexOf(env.getTimeOfDay()) + 1) % timeModes.length;
      const next = timeModes[idx];
      env.setTimeOfDay(next);
      progress.data.timeOfDay = next;
      progress.markDirty();
      hud.showToast(`Horário: ${next === 'day' ? 'Dia' : next === 'sunset' ? 'Pôr do Sol' : next === 'dusk' ? 'Crepúsculo' : 'Noite'}`);
    } else if (e.code === 'KeyY') {
      const idx = (weatherModes.indexOf(env.getWeather()) + 1) % weatherModes.length;
      const next = weatherModes[idx];
      env.setWeather(next);
      progress.data.weather = next;
      progress.markDirty();
      hud.showToast(`Clima: ${next === 'clear' ? 'Céu Limpo' : next === 'breezy' ? 'Brisa Forte' : 'Tempestade'}`);
    } else if (e.code === 'KeyV') {
      const mode = player.toggleCameraMode();
      hud.showToast(mode === 'diorama' ? 'Câmera: Diorama 3/4' : 'Câmera: 3ª Pessoa');
    } else if (e.code === 'KeyC') {
      cinematic = !cinematic;
      hud.setCinematic(cinematic);
    } else if (e.code === 'KeyH') {
      hudHidden = !hudHidden;
      hud.setHidden(hudHidden);
    } else if (e.code === 'KeyN') {
      progress.data.muted = !progress.data.muted;
      audio.setMuted(progress.data.muted);
      progress.markDirty();
      hud.showToast(progress.data.muted ? 'Som silenciado' : 'Som ativado');
    }
  });

  canvas.addEventListener('pointerdown', () => audio.unlock());

  window.addEventListener('pagehide', () => progress.flush(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') progress.flush(true);
  });

  setProgress(92, 'Compilando shaders e iluminando a ilha...');
  await renderer.compileShaders();
  setProgress(100, 'Pronto para explorar Valeflor!');

  loadingEl.classList.add('done');
  window.setTimeout(() => loadingEl.remove(), 900);

  let lastTime = performance.now();
  let elapsed = 0;

  const frame = (now: number) => {
    const rawDt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const paused = modals.isOpen();
    const simRawDt = paused ? 0 : rawDt;
    let dt = simRawDt;
    if (!paused && hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - rawDt);
      dt = rawDt * 0.12;
    }
    elapsed += dt;

    if (lockedEnemy && (lockedEnemy.dead || !lockedEnemy.mesh.visible || Math.hypot(lockedEnemy.x - player.x, lockedEnemy.z - player.z) > 29)) {
      lockedEnemy = null;
    }
    player.lockedTarget = lockedEnemy;

    if (!paused) {
      player.update(dt, elapsed, camera, cinematic);
      env.update(dt, elapsed, player.x, player.z);
    }
    audio.updateEnvironment(player.x, player.z, env.getWeather(), player.activeInterior);
    audio.updateMusic(rawDt, combat.activeBoss ? 'boss' : player.inMine ? 'mine' : 'village');

    if (player.inMine) {
      world.mineCrystals.forEach((cr, idx) => {
        const pulse = 1 + Math.sin(elapsed * 2.6 + idx * 0.9) * 0.05;
        cr.scale.y = (2.2 - (idx % 3) * 0.35) * pulse;
      });
    }
    world.interiorFlames.forEach((fl) => {
      const wv = Math.sin(elapsed * 11 + fl.phase);
      const pl = Math.cos(elapsed * 15 + fl.phase);
      fl.sprite.scale.set(fl.baseW * (0.94 + wv * 0.1), fl.baseH * (0.9 + pl * 0.16), 1);
      fl.sprite.position.x = fl.baseX + wv * 0.03;
    });
    if (world.cauldronGlow) {
      world.cauldronGlow.scale.setScalar(1 + Math.sin(elapsed * 4.2) * 0.05);
    }
    const doorPulse = 0.36 + Math.sin(elapsed * 3.0) * 0.12;
    world.portalMats.forEach((pm) => {
      pm.opacity = doorPulse;
    });

    if (archeryActive) {
      archeryTimer -= simRawDt;
      if (archeryTimer <= 0) {
        archeryActive = false;
        const rewardGold = Math.max(10, Math.round(archeryScore * 0.8));
        const rewardXp = Math.max(15, Math.round(archeryScore * 0.9));
        progress.data.gold += rewardGold;
        const leveled = progress.addXp(rewardXp);
        const isRecord = archeryScore > progress.data.bestArcheryScore;
        if (isRecord) progress.data.bestArcheryScore = archeryScore;
        progress.markDirty();
        audio.playQuest();
        hud.showToast(
          `Fim do Desafio! ${archeryScore} pts${isRecord ? ' (NOVO RECORDE!)' : ''} • +${rewardGold} Ouro` +
            (leveled ? ` • Nível ${progress.data.level}!` : '')
        );
      }
      hud.updateChallengeBanner(archeryActive, archeryTimer, archeryScore, progress.data.bestArcheryScore);
    } else {
      hud.updateChallengeBanner(false, 0, 0, progress.data.bestArcheryScore);
    }

    // Animate ocean, wind-swaying vegetation, smoke, lanterns, campfires, banners, chickens, butterflies
    world.oceanMat.uniforms.uTime.value = elapsed;
    const sunFactor = env.getTimeOfDay() === 'night' ? 0.05 : env.getTimeOfDay() === 'dusk' ? 0.45 : 1.0;
    world.nature.updateWind(elapsed, sunFactor);

    for (const bulb of world.dynamics.lanternBulbs) {
      bulb.emissiveIntensity = 1.75 * env.lanternIntensityFactor;
    }
    for (const halo of world.dynamics.lanternHalos) {
      (halo.material as THREE.SpriteMaterial).opacity = Math.min(0.95, 0.55 * env.lanternIntensityFactor);
    }
    for (const ll of world.dynamics.lanternLights) {
      ll.light.intensity = ll.baseIntensity * env.lanternIntensityFactor;
    }
    for (const cf of world.dynamics.campfires) {
      const flicker = 0.85 + Math.sin(elapsed * 14 + cf.basePos.x) * 0.12 + Math.cos(elapsed * 23 + cf.basePos.z) * 0.06;
      cf.light.intensity = 4.8 * cf.scale * flicker;
      cf.halo.scale.setScalar((3.0 + flicker * 0.45) * cf.scale);
      cf.flames.forEach((f, idx) => {
        const wave = Math.sin(elapsed * 11 + idx * 1.7 + cf.basePos.x);
        const pulse = Math.cos(elapsed * 15.5 + idx * 2.3);
        const baseW = (0.88 + (idx % 2) * 0.22) * cf.scale;
        const baseH = (1.28 + (idx % 3) * 0.24) * cf.scale;
        f.scale.set(baseW * (0.94 + wave * 0.1), baseH * (0.9 + pulse * 0.18), 1);
        f.position.x = (idx - 2) * 0.12 * cf.scale + wave * 0.045 * cf.scale;
        (f.material as THREE.SpriteMaterial).opacity = (idx === 2 ? 0.9 : 0.78) + pulse * 0.12;
      });
      cf.embers.forEach((em, idx) => {
        const t = (elapsed * em.speed + em.phase) % 1;
        const swirl = elapsed * 2.4 + idx * 1.3;
        em.sprite.position.set(
          Math.cos(swirl) * em.radius * (0.6 + t * 0.8),
          (0.32 + t * 1.65) * cf.scale,
          Math.sin(swirl) * em.radius * (0.6 + t * 0.8)
        );
        em.sprite.scale.setScalar((0.18 * (1 - t * 0.55)) * cf.scale);
        (em.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.95;
      });
    }
    for (const b of world.dynamics.banners) {
      b.mesh.rotation.x = Math.sin(elapsed * 2.6 + b.phase) * 0.07;
    }
    for (const puff of world.dynamics.smokePuffs) {
      const t = ((elapsed * 0.42 + puff.phase) % 3) / 3;
      puff.sprite.position.set(
        puff.origin.x + Math.sin(elapsed + puff.phase) * 0.4 + t * 1.1,
        puff.origin.y + t * 4.6,
        puff.origin.z + Math.cos(elapsed * 0.8 + puff.phase) * 0.3
      );
      puff.sprite.scale.setScalar(1.1 + t * 2.2);
      (puff.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.48;
    }
    for (const ch of world.nature.chickens) {
      const a = elapsed * 0.7 + ch.phase;
      const nx = ch.homeX + Math.sin(a) * 1.5;
      const nz = ch.homeZ + Math.cos(a * 0.8) * 1.4;
      ch.group.rotation.y = Math.atan2(nx - ch.group.position.x, nz - ch.group.position.z);
      const groundY = getTerrainHeight(nx, nz);
      ch.group.position.set(nx, groundY + Math.abs(Math.sin(elapsed * 9 + ch.phase)) * 0.04, nz);
    }
    for (const bf of world.nature.butterflies) {
      bf.mesh.position.set(
        bf.baseX + Math.sin(elapsed * 1.8 + bf.phase) * 1.2,
        bf.baseY + Math.sin(elapsed * 3.4 + bf.phase) * 0.35,
        bf.baseZ + Math.cos(elapsed * 1.5 + bf.phase) * 1.2
      );
      bf.mesh.rotation.y = elapsed * 4;
      bf.mesh.rotation.x = Math.sin(elapsed * 18) * 0.5;
    }

    if (!paused) {
      // Landmark Discovery
      if (player.activeInterior === null) {
        for (const lm of world.landmarks) {
          if (!lm.discovered && Math.hypot(lm.x - player.x, lm.z - player.z) < lm.radius) {
            lm.discovered = true;
            if (!progress.data.discovered.includes(lm.id)) {
              progress.data.discovered.push(lm.id);
              progress.markDirty();
            }
            audio.playQuest();
            hud.showToast(`Descoberto: ${lm.name}`);
          }
        }
      }

      if (player.aegisTimer > 0 && progress.data.hp < progress.getMaxHp()) {
        progress.data.hp = Math.min(progress.getMaxHp(), progress.data.hp + 5 * simRawDt);
      }

      animateNPCs(npcs, dt, elapsed, player.x, player.z);
      combat.update(
        dt,
        elapsed,
        player.x,
        player.y,
        player.z,
        player.blocking,
        player.invulnTimer > 0,
        player.parryWindow > 0,
        player.aegisTimer > 0,
        Math.round(progress.getSwordDamage() * 1.25)
      );
    }

    const curQ = progress.getCurrentQuest();
    const interact = getNearestInteract();
    const hudMapPos = player.activeInterior !== null ? INTERIOR_ZONES[player.activeInterior].surfacePortal : player;
    hud.updateSkills(
      player.skillCooldowns,
      player.skillMaxCooldowns,
      player.aegisTimer > 0,
      player.riposteTimer > 0
    );
    hud.update(
      simRawDt,
      camera,
      progress.data,
      curQ.title,
      curQ.targetX,
      curQ.targetZ,
      player.x,
      player.z,
      player.camYaw,
      player.stamina,
      player.maxStamina,
      world.landmarks,
      npcs,
      world.chests,
      combat.enemies,
      combat.activeBoss,
      interact ? interact.label : null,
      player.activeInterior !== null ? INTERIOR_ZONES[player.activeInterior].name : null,
      hudMapPos.x,
      hudMapPos.z,
      player.cameraMode === 'thirdperson' && !paused && !cinematic && !hudHidden,
      lockedEnemy
    );

    progress.flush(false);
    renderer.render(
      env.gradeWarmth,
      env.gradeNight,
      env.gradeStorm,
      player.spyglassBlend,
      env.gradeSunGlow
    );
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

void bootstrap();
