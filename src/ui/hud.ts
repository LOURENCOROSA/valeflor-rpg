import * as THREE from 'three';
import type { ChestData, EnemyData, Landmark, NPCData, SaveData } from '../engine/types';
import { getRoadFactor, getTerrainHeight, ISLAND_RADIUS } from '../world/terrain';

interface DamagePop {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  life: number;
}

export class GameHUD {
  private questTitleEl: HTMLElement;
  private questDistEl: HTMLElement;
  private compassCanvas: HTMLCanvasElement;
  private compassCtx: CanvasRenderingContext2D;
  private compassPoiEl: HTMLElement;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private minimapBgCanvas: HTMLCanvasElement;
  private goldEl: HTMLElement;
  private legendPctEl: HTMLElement;
  private legendCountEl: HTMLElement;
  private legendPips: HTMLElement[] = [];
  private hpGems: HTMLElement[] = [];
  private hpNumEl: HTMLElement;
  private lvlEl: HTMLElement;
  private staminaFillEl: HTMLElement;
  private potionCountEl: HTMLElement;
  private interactEl: HTMLElement;
  private interactTextEl: HTMLElement;
  private bossWrapEl: HTMLElement;
  private bossNameEl: HTMLElement;
  private bossFillEl: HTMLElement;
  private comboEl: HTMLElement;
  private toastEl: HTMLElement;
  private challengeEl: HTMLElement;
  private riposteEl: HTMLElement;
  private reticleEl: HTMLElement;
  private lockonEl: HTMLElement;
  private lockonLabelEl: HTMLElement;
  private vignetteEl: HTMLElement;
  private vignetteTimer = 0;
  private skillSlots: Array<{ el: HTMLButtonElement; cdEl: HTMLElement }> = [];
  private cineBarsEl: HTMLElement;
  private npcLayer: HTMLElement;
  private fxLayer: HTMLElement;

  private toastTimer = 0;
  private npcElements = new Map<string, { bubble: HTMLDivElement; mark: HTMLDivElement }>();
  private enemyBars = new Map<string, { wrap: HTMLDivElement; fill: HTMLDivElement }>();
  private damagePops: DamagePop[] = [];
  private projVec = new THREE.Vector3();

  public getMinimapBgCanvas(): HTMLCanvasElement {
    return this.minimapBgCanvas;
  }

  public onOpenMap?: () => void;
  public onOpenJournal?: () => void;
  public onOpenPause?: () => void;
  public onCastSkill?: (slot: 1 | 2 | 3) => void;

  constructor(private hudRoot: HTMLElement, npcLayer: HTMLElement, fxLayer: HTMLElement) {
    this.npcLayer = npcLayer;
    this.fxLayer = fxLayer;

    hudRoot.innerHTML = `
      <div class="quest-pill brass-panel">
        <span class="quest-diamond">◆</span>
        <span id="hud-quest-title">Carregando missão...</span>
        <span id="hud-quest-dist" class="quest-dist"></span>
      </div>

      <div class="compass-wrap">
        <canvas id="hud-compass" class="compass-canvas" width="368" height="44"></canvas>
        <div id="hud-compass-poi" class="compass-poi">Vila de Valeflor</div>
      </div>

      <div class="top-right-hud">
        <div class="minimap-frame" id="hud-minimap-btn" title="Abrir Mapa da Ilha (M)">
          <canvas id="hud-minimap" class="minimap-canvas" width="124" height="124"></canvas>
          <span class="minimap-n">N</span>
          <span class="keycap minimap-key">M</span>
        </div>
        <div class="stat-chip brass-panel">
          <span class="coin-dot"></span>
          <span id="hud-gold">25</span>
        </div>
        <div class="legend-box brass-panel">
          <div class="legend-top">
            <span>LENDA DE VALEFLOR</span>
            <span id="hud-legend-pct">0%</span>
          </div>
          <div class="legend-pips" id="hud-legend-pips">
            <div class="legend-pip"></div>
            <div class="legend-pip"></div>
            <div class="legend-pip"></div>
            <div class="legend-pip"></div>
            <div class="legend-pip"></div>
          </div>
          <div class="legend-sub">
            <span id="hud-legend-count">0 / 5 relíquias</span>
            <span>Baús da ilha</span>
          </div>
        </div>
      </div>

      <div class="boss-bar-wrap brass-panel" id="hud-boss-wrap">
        <div class="boss-name" id="hud-boss-name">Guardião de Ferro</div>
        <div class="boss-track"><div class="boss-fill" id="hud-boss-fill"></div></div>
      </div>

      <div class="combo-callout" id="hud-combo">COMBO x2</div>
      <div class="challenge-banner brass-panel" id="hud-challenge-banner"></div>
      <div class="toast-banner brass-panel" id="hud-toast"></div>
      <div class="aim-reticle" id="hud-reticle"></div>

      <div class="interact-prompt brass-panel" id="hud-interact">
        <span class="keycap">E</span>
        <span id="hud-interact-text">Conversar</span>
      </div>

      <div class="bottom-left-hud">
        <div class="hp-bar-wrap brass-panel">
          <div class="level-crest" id="hud-lvl">1</div>
          <div class="ruby-gems" id="hud-hp-gems">
            ${Array.from({ length: 10 }, () => '<div class="ruby-gem on"></div>').join('')}
          </div>
          <div class="hp-num" id="hud-hp-num">100</div>
        </div>
        <div class="stamina-row brass-panel">
          <span>Vigor</span>
          <div class="stamina-track"><div class="stamina-fill" id="hud-stamina"></div></div>
          <span>| Poção <span class="keycap">F</span> <b id="hud-potions">3</b></span>
        </div>
      </div>

      <div class="bottom-right-hud">
        <button class="hud-btn" id="btn-journal"><span class="keycap">J</span> Diário</button>
        <button class="hud-btn" id="btn-pause"><span class="keycap">P</span> Menu</button>
      </div>

      <div class="riposte-pill brass-panel" id="hud-riposte">⚡ CONTRA-ATAQUE 2× PRONTO!</div>
      <div class="skill-hotbar">
        <button class="skill-slot brass-panel" data-skill="1" title="Turbilhão de Aço [1] (20 Vigor)">
          <span class="skill-key">1</span>
          <span class="skill-icon">⚔</span>
          <span class="skill-label">Turbilhão</span>
          <span class="skill-cd-mask"></span>
        </button>
        <button class="skill-slot brass-panel" data-skill="2" title="Lança Solar [2] (22 Vigor)">
          <span class="skill-key">2</span>
          <span class="skill-icon">🔥</span>
          <span class="skill-label">Lança</span>
          <span class="skill-cd-mask"></span>
        </button>
        <button class="skill-slot brass-panel" data-skill="3" title="Égide de Valeflor [3] (18 Vigor)">
          <span class="skill-key">3</span>
          <span class="skill-icon">🛡</span>
          <span class="skill-label">Égide</span>
          <span class="skill-cd-mask"></span>
        </button>
      </div>
    `;

    this.cineBarsEl = document.createElement('div');
    this.cineBarsEl.className = 'cine-bars';
    this.cineBarsEl.innerHTML = '<div class="cine-top"></div><div class="cine-bot"></div>';
    document.body.appendChild(this.cineBarsEl);

    this.vignetteEl = document.createElement('div');
    this.vignetteEl.className = 'damage-vignette';
    document.body.appendChild(this.vignetteEl);

    this.lockonEl = document.createElement('div');
    this.lockonEl.className = 'lockon-marker';
    this.lockonEl.innerHTML = '<div class="lockon-diamond"></div><div class="lockon-label"></div>';
    this.fxLayer.appendChild(this.lockonEl);
    this.lockonLabelEl = this.lockonEl.querySelector('.lockon-label')!;

    this.questTitleEl = hudRoot.querySelector('#hud-quest-title')!;
    this.questDistEl = hudRoot.querySelector('#hud-quest-dist')!;
    this.compassCanvas = hudRoot.querySelector('#hud-compass')!;
    this.compassCtx = this.compassCanvas.getContext('2d')!;
    this.compassPoiEl = hudRoot.querySelector('#hud-compass-poi')!;
    this.minimapCanvas = hudRoot.querySelector('#hud-minimap')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.goldEl = hudRoot.querySelector('#hud-gold')!;
    this.legendPctEl = hudRoot.querySelector('#hud-legend-pct')!;
    this.legendCountEl = hudRoot.querySelector('#hud-legend-count')!;
    this.legendPips = Array.from(hudRoot.querySelectorAll('#hud-legend-pips .legend-pip'));
    this.hpGems = Array.from(hudRoot.querySelectorAll('#hud-hp-gems .ruby-gem'));
    this.hpNumEl = hudRoot.querySelector('#hud-hp-num')!;
    this.lvlEl = hudRoot.querySelector('#hud-lvl')!;
    this.staminaFillEl = hudRoot.querySelector('#hud-stamina')!;
    this.potionCountEl = hudRoot.querySelector('#hud-potions')!;
    this.interactEl = hudRoot.querySelector('#hud-interact')!;
    this.interactTextEl = hudRoot.querySelector('#hud-interact-text')!;
    this.bossWrapEl = hudRoot.querySelector('#hud-boss-wrap')!;
    this.bossNameEl = hudRoot.querySelector('#hud-boss-name')!;
    this.bossFillEl = hudRoot.querySelector('#hud-boss-fill')!;
    this.comboEl = hudRoot.querySelector('#hud-combo')!;
    this.challengeEl = hudRoot.querySelector('#hud-challenge-banner')!;
    this.riposteEl = hudRoot.querySelector('#hud-riposte')!;
    this.toastEl = hudRoot.querySelector('#hud-toast')!;
    this.reticleEl = hudRoot.querySelector('#hud-reticle')!;

    hudRoot.querySelectorAll<HTMLButtonElement>('.skill-slot').forEach((btn) => {
      const cdEl = btn.querySelector('.skill-cd-mask') as HTMLElement;
      this.skillSlots.push({ el: btn, cdEl });
      btn.addEventListener('click', () => {
        const slot = Number(btn.dataset.skill) as 1 | 2 | 3;
        this.onCastSkill?.(slot);
      });
    });

    hudRoot.querySelector('#hud-minimap-btn')?.addEventListener('click', () => this.onOpenMap?.());
    hudRoot.querySelector('#btn-journal')?.addEventListener('click', () => this.onOpenJournal?.());
    hudRoot.querySelector('#btn-pause')?.addEventListener('click', () => this.onOpenPause?.());

    this.minimapBgCanvas = this.bakeIslandParchmentMap(240);
  }

  public bakeIslandParchmentMap(size: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const range = 74;

    for (let py = 0; py < size; py++) {
      const wz = ((py / size) * 2 - 1) * range;
      for (let px = 0; px < size; px++) {
        const wx = ((px / size) * 2 - 1) * range;
        const h = getTerrainHeight(wx, wz);
        const road = getRoadFactor(wx, wz);
        const idx = (py * size + px) * 4;

        let r = 198;
        let g = 212;
        let b = 199;
        if (h < -1.55) {
          // Parchment sea tint
          r = 186;
          g = 205;
          b = 198;
        } else if (h < 0.1) {
          r = 228;
          g = 209;
          b = 158;
        } else if (road > 0.35) {
          r = 185;
          g = 148;
          b = 102;
        } else if (h > 4.6) {
          r = 166;
          g = 155;
          b = 136;
        } else {
          r = 184;
          g = 201;
          b = 140;
        }
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const toPx = (wx: number, wz: number) => [
      ((wx / range) * 0.5 + 0.5) * size,
      ((wz / range) * 0.5 + 0.5) * size,
    ];

    // Draw wheat field rectangle
    const [wfX, wfY] = toPx(16, -7);
    const wfW = (14 / (range * 2)) * size;
    const wfH = (12 / (range * 2)) * size;
    ctx.fillStyle = '#e3b848';
    ctx.fillRect(wfX, wfY, wfW, wfH);
    ctx.strokeStyle = '#6c4924';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(wfX, wfY, wfW, wfH);

    // Draw Fort outline
    const [ftX, ftY] = toPx(-21, 5);
    ctx.fillStyle = '#a5a5a0';
    ctx.fillRect(ftX, ftY, (16 / (range * 2)) * size, (14 / (range * 2)) * size);
    ctx.strokeStyle = '#4e483c';
    ctx.strokeRect(ftX, ftY, (16 / (range * 2)) * size, (14 / (range * 2)) * size);

    // Tavern roof
    const [tvX, tvY] = toPx(0, -22);
    ctx.fillStyle = '#c44d2d';
    ctx.fillRect(tvX, tvY, (12 / (range * 2)) * size, (8 / (range * 2)) * size);

    // Cottage & Forge
    const [ctX, ctY] = toPx(-17, -10.5);
    ctx.fillStyle = '#6b4534';
    ctx.fillRect(ctX, ctY, (6 / (range * 2)) * size, (5 / (range * 2)) * size);
    const [fgX, fgY] = toPx(-0.5, 1.5);
    ctx.fillStyle = '#7d6c5a';
    ctx.fillRect(fgX, fgY, (5 / (range * 2)) * size, (4.5 / (range * 2)) * size);

    // Pier
    const [prX, prY] = toPx(0.5, 52);
    ctx.fillStyle = '#734a27';
    ctx.fillRect(prX, prY, (3 / (range * 2)) * size, (12 / (range * 2)) * size);

    // Subtle island radius ink border
    void ISLAND_RADIUS;
    return c;
  }

  public setHidden(hidden: boolean): void {
    this.hudRoot.classList.toggle('hidden-hud', hidden);
  }

  public setCinematic(active: boolean): void {
    this.cineBarsEl.classList.toggle('active', active);
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    this.toastTimer = 3.2;
  }

  public triggerDamageVignette(): void {
    this.vignetteTimer = 0.42;
    this.vignetteEl.style.opacity = '1';
  }

  public updateChallengeBanner(active: boolean, timeLeft: number, score: number, best: number): void {
    if (!active) {
      this.challengeEl.classList.remove('show');
      return;
    }
    this.challengeEl.classList.add('show');
    this.challengeEl.textContent = `DESAFIO DE ARCO  |  ${Math.max(0, Math.ceil(timeLeft))}s  •  Pontos: ${score}  (Recorde: ${best})`;
  }

  public updateSkills(
    cooldowns: [number, number, number],
    _maxCooldowns: [number, number, number],
    aegisActive: boolean,
    riposteActive: boolean
  ): void {
    this.riposteEl.classList.toggle('show', riposteActive);
    this.skillSlots.forEach((slot, idx) => {
      const cd = cooldowns[idx] ?? 0;
      const onCd = cd > 0.05;
      slot.el.classList.toggle('on-cd', onCd);
      slot.cdEl.textContent = onCd ? `${Math.ceil(cd)}` : '';
      if (idx === 2) {
        slot.el.classList.toggle('active-aura', aegisActive);
      }
    });
  }

  public updateCombo(combo: number): void {
    if (combo >= 2) {
      this.comboEl.textContent = `COMBO x${combo}!`;
      this.comboEl.classList.add('show');
    } else {
      this.comboEl.classList.remove('show');
    }
  }

  public spawnDamageNumber(worldPos: THREE.Vector3, text: string, color: string): void {
    const el = document.createElement('div');
    el.className = 'dmg-pop';
    el.textContent = text;
    el.style.color = color;
    this.fxLayer.appendChild(el);
    this.damagePops.push({ el, worldPos: worldPos.clone(), life: 0.9 });
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    save: SaveData,
    questTitle: string,
    questTargetX: number,
    questTargetZ: number,
    playerX: number,
    playerZ: number,
    camYaw: number,
    stamina: number,
    maxStamina: number,
    landmarks: Landmark[],
    npcs: NPCData[],
    chests: ChestData[],
    enemies: EnemyData[],
    activeBoss: EnemyData | null,
    interactLabel: string | null,
    interiorName: string | null = null,
    mapX = playerX,
    mapZ = playerZ,
    showReticle = false,
    lockedEnemy: EnemyData | null = null
  ): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.remove('show');
    }
    if (this.vignetteTimer > 0) {
      this.vignetteTimer = Math.max(0, this.vignetteTimer - dt);
      this.vignetteEl.style.opacity = String(Math.min(1, (this.vignetteTimer / 0.42) * 0.95));
    } else if (this.vignetteEl.style.opacity !== '0') {
      this.vignetteEl.style.opacity = '0';
    }

    this.reticleEl.classList.toggle('show', showReticle);
    this.reticleEl.classList.toggle('locked', Boolean(lockedEnemy && !lockedEnemy.dead));

    // Quest Pill
    const qDist = Math.round(Math.hypot(questTargetX - mapX, questTargetZ - mapZ));
    this.questTitleEl.textContent = questTitle;
    this.questDistEl.textContent = `${qDist} m`;

    // Gold, Relics, HP, Stamina
    this.goldEl.textContent = String(save.gold);
    const relicCount = save.relics.length;
    const pct = Math.round((relicCount / 5) * 100);
    this.legendPctEl.textContent = `${pct}%`;
    this.legendCountEl.textContent = `${relicCount} / 5 relíquias`;
    this.legendPips.forEach((p, idx) => p.classList.toggle('on', idx < relicCount));

    const hpFrac = save.hp / Math.max(1, save.maxHp);
    const activeGems = Math.ceil(hpFrac * 10);
    this.hpGems.forEach((g, idx) => g.classList.toggle('on', idx < activeGems));
    this.hpNumEl.textContent = String(Math.max(0, Math.round(save.hp)));
    this.lvlEl.textContent = String(save.level);
    this.staminaFillEl.style.width = `${Math.round((stamina / maxStamina) * 100)}%`;
    this.potionCountEl.textContent = String(save.potions);

    // Interact Prompt
    if (interactLabel) {
      this.interactTextEl.textContent = interactLabel;
      this.interactEl.classList.add('show');
    } else {
      this.interactEl.classList.remove('show');
    }

    // Boss bar
    if (activeBoss && !activeBoss.dead) {
      this.bossWrapEl.classList.add('show');
      this.bossNameEl.textContent = activeBoss.name;
      this.bossFillEl.style.width = `${Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 100)}%`;
    } else {
      this.bossWrapEl.classList.remove('show');
    }

    // Compass Ribbon
    this.drawCompass(mapX, mapZ, camYaw, questTargetX, questTargetZ, landmarks, interiorName);

    // Circular Minimap
    this.drawMinimap(mapX, mapZ, camYaw, questTargetX, questTargetZ, npcs, chests, enemies);

    // Project NPC bubbles + quest marks
    this.updateNpcProjections(camera, npcs, playerX, playerZ, save.questStep, save.questProgress);

    // Project Enemy overhead HP bars
    this.updateEnemyBars(camera, enemies, playerX, playerZ);

    // Project Lock-On Diamond
    if (lockedEnemy && !lockedEnemy.dead && lockedEnemy.mesh.visible) {
      const targetY = lockedEnemy.y + (lockedEnemy.isBoss ? 2.1 : lockedEnemy.kind === 'slime' ? 0.65 : 1.15);
      this.projVec.set(lockedEnemy.x, targetY, lockedEnemy.z).project(camera);
      if (this.projVec.z < 1 && Math.abs(this.projVec.x) < 1.05 && Math.abs(this.projVec.y) < 1.05) {
        this.lockonEl.style.display = 'block';
        this.lockonEl.style.left = `${(this.projVec.x * 0.5 + 0.5) * window.innerWidth}px`;
        this.lockonEl.style.top = `${(-this.projVec.y * 0.5 + 0.5) * window.innerHeight}px`;
        this.lockonLabelEl.textContent = `${lockedEnemy.name} [Tab]`;
      } else {
        this.lockonEl.style.display = 'none';
      }
    } else {
      this.lockonEl.style.display = 'none';
    }

    // Project Floating Damage Popups
    const v = this.projVec;
    for (let i = this.damagePops.length - 1; i >= 0; i--) {
      const p = this.damagePops[i];
      p.life -= dt;
      p.worldPos.y += dt * 1.1;
      v.copy(p.worldPos).project(camera);
      if (v.z > 1 || p.life <= 0) {
        p.el.remove();
        this.damagePops.splice(i, 1);
        continue;
      }
      p.el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
      p.el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
      p.el.style.opacity = String(Math.min(1, p.life * 2));
    }
  }

  private drawCompass(
    px: number,
    pz: number,
    camYaw: number,
    qx: number,
    qz: number,
    landmarks: Landmark[],
    interiorName: string | null
  ): void {
    const ctx = this.compassCtx;
    const w = this.compassCanvas.width;
    const h = this.compassCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Heading: camYaw = 0 looks North (-Z). Bearing 0 = North, +PI/2 = East (+X)
    const heading = -camYaw;
    const fovAngle = Math.PI * 0.85;

    const wrapDiff = (a: number) => {
      let d = a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    };

    const cardinals: Array<[string, number]> = [
      ['N', 0],
      ['NE', Math.PI * 0.25],
      ['L', Math.PI * 0.5],
      ['SE', Math.PI * 0.75],
      ['S', Math.PI],
      ['SO', -Math.PI * 0.75],
      ['O', -Math.PI * 0.5],
      ['NO', -Math.PI * 0.25],
    ];

    ctx.strokeStyle = 'rgba(215, 178, 94, 0.35)';
    ctx.beginPath();
    ctx.moveTo(12, 24);
    ctx.lineTo(w - 12, 24);
    ctx.stroke();

    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'center';
    for (const [label, ang] of cardinals) {
      const diff = wrapDiff(ang - heading);
      if (Math.abs(diff) > fovAngle * 0.55) continue;
      const sx = w * 0.5 + (diff / (fovAngle * 0.5)) * (w * 0.44);
      ctx.fillStyle = label === 'N' ? '#ffd954' : '#e6d3a7';
      ctx.fillText(label, sx, 20);
    }

    // Nearest landmark
    let nearest: Landmark | null = null;
    let nearestDist = Infinity;
    for (const lm of landmarks) {
      const d = Math.hypot(lm.x - px, lm.z - pz);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = lm;
      }
      const ang = Math.atan2(lm.x - px, -(lm.z - pz));
      const diff = wrapDiff(ang - heading);
      if (Math.abs(diff) < fovAngle * 0.5) {
        const sx = w * 0.5 + (diff / (fovAngle * 0.5)) * (w * 0.44);
        ctx.fillStyle = lm.discovered ? '#8fd4ff' : '#9c8a65';
        ctx.beginPath();
        ctx.arc(sx, 32, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Quest diamond marker
    const qAng = Math.atan2(qx - px, -(qz - pz));
    const qDiff = THREE.MathUtils.clamp(wrapDiff(qAng - heading), -fovAngle * 0.48, fovAngle * 0.48);
    const qxScreen = w * 0.5 + (qDiff / (fovAngle * 0.5)) * (w * 0.44);
    ctx.fillStyle = '#ffd54a';
    ctx.beginPath();
    ctx.moveTo(qxScreen, 26);
    ctx.lineTo(qxScreen + 6, 33);
    ctx.lineTo(qxScreen, 40);
    ctx.lineTo(qxScreen - 6, 33);
    ctx.closePath();
    ctx.fill();

    // Center pointer notch
    ctx.fillStyle = '#f8e5b2';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 4);
    ctx.lineTo(w * 0.5 - 4, 0);
    ctx.lineTo(w * 0.5 + 4, 0);
    ctx.closePath();
    ctx.fill();

    this.compassPoiEl.textContent = interiorName
      ? `${interiorName} · Interior`
      : nearest
        ? `${nearest.name} · ${Math.round(nearestDist)} m`
        : 'Ilha de Valeflor';
  }

  private drawMinimap(
    px: number,
    pz: number,
    camYaw: number,
    qx: number,
    qz: number,
    npcs: NPCData[],
    chests: ChestData[],
    enemies: EnemyData[]
  ): void {
    const ctx = this.minimapCtx;
    const size = this.minimapCanvas.width;
    const half = size * 0.5;
    const bgSize = this.minimapBgCanvas.width;
    const range = 74;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half, 0, Math.PI * 2);
    ctx.clip();

    // Draw zoomed parchment island centered on player
    const zoom = 1.65;
    const pNormX = (px / range) * 0.5 + 0.5;
    const pNormZ = (pz / range) * 0.5 + 0.5;
    const drawW = bgSize * zoom;
    const drawH = bgSize * zoom;
    ctx.drawImage(
      this.minimapBgCanvas,
      half - pNormX * drawW,
      half - pNormZ * drawH,
      drawW,
      drawH
    );

    const worldToMini = (wx: number, wz: number) => [
      half + ((wx - px) / (range * 2)) * drawW,
      half + ((wz - pz) / (range * 2)) * drawH,
    ];

    // Chests
    for (const c of chests) {
      if (c.opened) continue;
      const [cx, cy] = worldToMini(c.x, c.z);
      ctx.fillStyle = '#e59f1a';
      ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);
    }

    // NPCs
    for (const n of npcs) {
      const [nx, ny] = worldToMini(n.x, n.z);
      ctx.fillStyle = '#2d6ea8';
      ctx.beginPath();
      ctx.arc(nx, ny, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemies
    for (const e of enemies) {
      if (e.dead) continue;
      const [ex, ey] = worldToMini(e.x, e.z);
      ctx.fillStyle = e.isBoss ? '#a81414' : '#d64036';
      ctx.beginPath();
      ctx.arc(ex, ey, e.isBoss ? 4.2 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Quest diamond
    const [qmx, qmy] = worldToMini(qx, qz);
    ctx.fillStyle = '#ffd633';
    ctx.strokeStyle = '#3b240b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(qmx, qmy - 5);
    ctx.lineTo(qmx + 5, qmy);
    ctx.lineTo(qmx, qmy + 5);
    ctx.lineTo(qmx - 5, qmy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Player arrow at center
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-camYaw);
    ctx.fillStyle = '#b91e1e';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5, 5.5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private updateNpcProjections(
    camera: THREE.PerspectiveCamera,
    npcs: NPCData[],
    px: number,
    pz: number,
    questStep: number,
    questProgress: number
  ): void {
    const v = this.projVec;
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      let entry = this.npcElements.get(npc.id);
      if (!entry) {
        const bubble = document.createElement('div');
        bubble.className = 'npc-bubble';
        const mark = document.createElement('div');
        mark.className = 'npc-quest-mark';
        mark.textContent = '!';
        this.npcLayer.appendChild(bubble);
        this.npcLayer.appendChild(mark);
        entry = { bubble, mark };
        this.npcElements.set(npc.id, entry);
      }

      if (!npc.rig.root.visible) {
        entry.bubble.style.display = 'none';
        entry.mark.style.display = 'none';
        continue;
      }

      const dist = Math.hypot(npc.x - px, npc.z - pz);
      const y = getTerrainHeight(npc.x, npc.z) + 2.35;
      v.set(npc.x, y, npc.z).project(camera);
      const onScreen = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;

      if (!onScreen || dist > 26) {
        entry.bubble.style.display = 'none';
        entry.mark.style.display = 'none';
        continue;
      }

      const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;

      const isQuestNpc =
        (questStep === 0 && npc.id === 'helena') ||
        (questStep === 1 && npc.id === 'aldric') ||
        (questStep === 2 && npc.id === 'borin' && questProgress >= 4);

      if (dist < 6.8) {
        let bx = THREE.MathUtils.clamp(sx, 118, window.innerWidth - 118);
        let by = THREE.MathUtils.clamp(sy - 12, 96, window.innerHeight - 110);
        // Keep away from top-right minimap / gold / LENDA DE VALEFLOR panels
        if (bx > window.innerWidth - 335 && by < 305) {
          bx = Math.min(bx, window.innerWidth - 335);
        }
        // Keep away from top-left quest banner
        if (bx < 405 && by < 105) {
          by = Math.max(by, 108);
        }
        entry.bubble.style.display = 'block';
        entry.bubble.style.left = `${bx}px`;
        entry.bubble.style.top = `${by}px`;
        entry.bubble.textContent = `${npc.name}: "${npc.idleLines[0]}"`;
        entry.mark.style.display = 'none';
      } else {
        entry.bubble.style.display = 'none';
        if (isQuestNpc) {
          let mx = THREE.MathUtils.clamp(sx, 24, window.innerWidth - 24);
          const my = THREE.MathUtils.clamp(sy - 6, 64, window.innerHeight - 80);
          if (mx > window.innerWidth - 160 && my < 170) {
            mx = Math.min(mx, window.innerWidth - 160);
          }
          entry.mark.style.display = 'block';
          entry.mark.style.left = `${mx}px`;
          entry.mark.style.top = `${my}px`;
        } else {
          entry.mark.style.display = 'none';
        }
      }
    }
  }

  private updateEnemyBars(
    camera: THREE.PerspectiveCamera,
    enemies: EnemyData[],
    px: number,
    pz: number
  ): void {
    const v = this.projVec;
    for (const e of enemies) {
      if (e.isBoss) continue;
      let bar = this.enemyBars.get(e.id);
      if (!bar) {
        const wrap = document.createElement('div');
        wrap.className = 'enemy-hp-wrap';
        const name = document.createElement('div');
        name.className = 'enemy-hp-name';
        name.textContent = e.name;
        const track = document.createElement('div');
        track.className = 'enemy-hp-track';
        const fill = document.createElement('div');
        fill.className = 'enemy-hp-fill';
        track.appendChild(fill);
        wrap.append(name, track);
        this.fxLayer.appendChild(wrap);
        bar = { wrap, fill };
        this.enemyBars.set(e.id, bar);
      }

      if (e.dead || !e.mesh.visible) {
        bar.wrap.style.display = 'none';
        continue;
      }

      const dist = Math.hypot(e.x - px, e.z - pz);
      const showRange = e.hp < e.maxHp ? 28 : 18;
      if (dist > showRange) {
        bar.wrap.style.display = 'none';
        continue;
      }

      const headY = e.y + (e.kind === 'slime' ? 1.35 : 2.15);
      v.set(e.x, headY, e.z).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) {
        bar.wrap.style.display = 'none';
        continue;
      }

      bar.wrap.style.display = 'block';
      bar.wrap.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
      bar.wrap.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
      bar.fill.style.width = `${Math.max(0, (e.hp / e.maxHp) * 100)}%`;
    }
  }
}
