import type { Landmark, NPCData, QualityLevel, SaveData, TimeOfDay, WeatherMode } from '../engine/types';
import { QUEST_STEPS } from '../gameplay/quests';

export type ModalType = 'none' | 'npc' | 'map' | 'journal' | 'pause';

export interface ModalActions {
  onClose: () => void;
  onUpgradeSword: () => void;
  onUpgradeArmor: () => void;
  onUpgradeBow: () => void;
  onBuyPotion: () => void;
  onHealRest: () => void;
  onStartArchery: () => void;
  onFastTravel: (landmark: Landmark) => void;
  onQualityChange: (q: QualityLevel) => void;
  onTimeChange: (t: TimeOfDay) => void;
  onWeatherChange: (w: WeatherMode) => void;
  onToggleMute: () => void;
  onNewGame: () => void;
}

export class ModalManager {
  private backdrop: HTMLDivElement;
  public current: ModalType = 'none';

  constructor(private modalRoot: HTMLElement, private actions: ModalActions) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop';
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });
    this.modalRoot.appendChild(this.backdrop);
  }

  isOpen(): boolean {
    return this.current !== 'none';
  }

  close(): void {
    this.current = 'none';
    this.backdrop.classList.remove('open');
    this.backdrop.innerHTML = '';
    this.actions.onClose();
  }

  openNpc(npc: NPCData, save: SaveData): void {
    this.current = 'npc';
    const swordCost = 30 + save.swordLv * 35;
    const swordOre = 1 + save.swordLv;
    const armorCost = 28 + save.armorLv * 32;
    const armorOre = 1 + save.armorLv;
    const bowCost = 25 + save.bowLv * 30;
    const bowOre = 1 + save.bowLv;

    let extraHtml = '';
    if (npc.role === 'blacksmith') {
      const swordTiers = ['Espada Curta', 'Espada Temperada', 'Montante de Aço', 'Lâmina Lendária'];
      const shieldTiers = ['Escudo Redondo', 'Escudo Retangular', 'Escudo Real', 'Escudo de Espinhos'];
      const curSwordName = swordTiers[Math.min(3, save.swordLv)];
      const nextSwordName = save.swordLv < 3 ? ` → ${swordTiers[save.swordLv + 1]}` : '';
      const curShieldName = shieldTiers[Math.min(3, save.armorLv)];
      const nextShieldName = save.armorLv < 3 ? ` → ${shieldTiers[save.armorLv + 1]}` : '';
      extraHtml = `
        <p><b>Ouro:</b> ${save.gold} &nbsp;|&nbsp; <b>Minério de Ferro:</b> ${save.ore}</p>
        <div class="forge-grid">
          <div class="forge-card">
            <strong>Espada Temperada (Nv ${save.swordLv}/3)</strong>
            <p>+8 Dano corpo a corpo</p>
            <small style="display:block; margin-bottom:6px; color:var(--ink-soft);">Visual: ${curSwordName}${nextSwordName}</small>
            <button class="action-btn" id="up-sword" ${save.swordLv >= 3 || save.gold < swordCost || save.ore < swordOre ? 'disabled' : ''}>
              ${save.swordLv >= 3 ? 'Nível Máximo' : `Forjar (${swordCost} Ouro, ${swordOre} Min.)`}
            </button>
          </div>
          <div class="forge-card">
            <strong>Couraça de Aço (Nv ${save.armorLv}/3)</strong>
            <p>+25 Vida Máxima</p>
            <small style="display:block; margin-bottom:6px; color:var(--ink-soft);">Visual: ${curShieldName}${nextShieldName}</small>
            <button class="action-btn" id="up-armor" ${save.armorLv >= 3 || save.gold < armorCost || save.ore < armorOre ? 'disabled' : ''}>
              ${save.armorLv >= 3 ? 'Nível Máximo' : `Forjar (${armorCost} Ouro, ${armorOre} Min.)`}
            </button>
          </div>
          <div class="forge-card">
            <strong>Arco Longo (Nv ${save.bowLv}/3)</strong>
            <p>+7 Dano de flecha</p>
            <small style="display:block; margin-bottom:6px; color:var(--ink-soft);">Visual: Arco de Caça Nv.${save.bowLv}</small>
            <button class="action-btn" id="up-bow" ${save.bowLv >= 3 || save.gold < bowCost || save.ore < bowOre ? 'disabled' : ''}>
              ${save.bowLv >= 3 ? 'Nível Máximo' : `Forjar (${bowCost} Ouro, ${bowOre} Min.)`}
            </button>
          </div>
        </div>
      `;
    } else if (npc.role === 'apothecary') {
      extraHtml = `
        <p><b>Suas Poções:</b> ${save.potions} &nbsp;|&nbsp; <b>Ouro:</b> ${save.gold}</p>
        <button class="action-btn" id="buy-potion" ${save.gold < 15 ? 'disabled' : ''}>Comprar Poção de Rubi (15 Ouro)</button>
      `;
    } else if (npc.role === 'tavern') {
      extraHtml = `
        <button class="action-btn" id="tavern-rest">Descansar na Estalagem (Recuperar Vida)</button>
      `;
    } else if (npc.role === 'captain') {
      extraHtml = `
        <p><b>Recorde no Desafio de Arco:</b> ${save.bestArcheryScore} pts &nbsp;|&nbsp; <small style="color:var(--ink-soft)">Use [G] nos alvos do Quartel (+25 na mosca, +10 borda)</small></p>
        <button class="action-btn" id="start-archery">Iniciar Desafio de Arco (30s)</button>
      `;
    }

    this.backdrop.innerHTML = `
      <div class="parchment-modal">
        <div class="modal-header">
          <div>
            <h2>${npc.name}</h2>
            <small style="color: var(--ink-soft)">${npc.title}</small>
          </div>
          <button class="close-btn" id="modal-close">Fechar [Esc]</button>
        </div>
        <p style="font-size: 16px; line-height: 1.55;">"${npc.greeting}"</p>
        ${extraHtml}
      </div>
    `;
    this.backdrop.classList.add('open');

    this.backdrop.querySelector('#modal-close')?.addEventListener('click', () => this.close());
    this.backdrop.querySelector('#up-sword')?.addEventListener('click', () => {
      this.actions.onUpgradeSword();
      this.openNpc(npc, save);
    });
    this.backdrop.querySelector('#up-armor')?.addEventListener('click', () => {
      this.actions.onUpgradeArmor();
      this.openNpc(npc, save);
    });
    this.backdrop.querySelector('#up-bow')?.addEventListener('click', () => {
      this.actions.onUpgradeBow();
      this.openNpc(npc, save);
    });
    this.backdrop.querySelector('#buy-potion')?.addEventListener('click', () => {
      this.actions.onBuyPotion();
      this.openNpc(npc, save);
    });
    this.backdrop.querySelector('#tavern-rest')?.addEventListener('click', () => {
      this.actions.onHealRest();
      this.close();
    });
    this.backdrop.querySelector('#start-archery')?.addEventListener('click', () => {
      this.close();
      this.actions.onStartArchery();
    });
  }

  openMap(
    bgCanvas: HTMLCanvasElement,
    landmarks: Landmark[],
    px: number,
    pz: number,
    qx: number,
    qz: number
  ): void {
    this.current = 'map';
    this.backdrop.innerHTML = `
      <div class="parchment-modal">
        <div class="modal-header">
          <h2>Carta Verdadeira da Ilha de Valeflor</h2>
          <button class="close-btn" id="modal-close">Fechar [M]</button>
        </div>
        <canvas id="large-map-canvas" class="map-canvas-large" width="520" height="520"></canvas>
        <p id="map-travel-hint" style="text-align:center; margin: 10px 0 0; font-size: 13px; color: var(--ink-soft);">
          ◆ Missão Atual &nbsp;•&nbsp; ● Marcos Descobertos (${landmarks.filter((l) => l.discovered).length}/${landmarks.length}) &nbsp;•&nbsp; Clique para Viagem Rápida
        </p>
        <div class="fast-travel-grid">
          ${landmarks
            .map(
              (lm) => `
              <button class="ft-btn" data-ft-id="${lm.id}" ${lm.discovered ? '' : 'disabled'}>
                ${lm.discovered ? '✦' : '🔒'} ${lm.name}
              </button>`
            )
            .join('')}
        </div>
      </div>
    `;
    this.backdrop.classList.add('open');
    this.backdrop.querySelector('#modal-close')?.addEventListener('click', () => this.close());

    this.backdrop.querySelectorAll<HTMLButtonElement>('.ft-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ftId;
        const lm = landmarks.find((l) => l.id === id && l.discovered);
        if (lm) {
          this.close();
          this.actions.onFastTravel(lm);
        }
      });
    });

    const canvas = this.backdrop.querySelector('#large-map-canvas') as HTMLCanvasElement;
    const hintEl = this.backdrop.querySelector('#map-travel-hint') as HTMLElement;
    const ctx = canvas.getContext('2d')!;
    const size = canvas.width;
    const range = 74;

    const toPx = (wx: number, wz: number) => [
      ((wx / range) * 0.5 + 0.5) * size,
      ((wz / range) * 0.5 + 0.5) * size,
    ];

    const findHoverLandmark = (ev: MouseEvent): Landmark | null => {
      const rect = canvas.getBoundingClientRect();
      const cx = ((ev.clientX - rect.left) / rect.width) * size;
      const cy = ((ev.clientY - rect.top) / rect.height) * size;
      let hit: Landmark | null = null;
      let best = 22;
      for (const lm of landmarks) {
        if (!lm.discovered) continue;
        const [lx, ly] = toPx(lm.x, lm.z);
        const d = Math.hypot(cx - lx, cy - ly);
        if (d < best) {
          best = d;
          hit = lm;
        }
      }
      return hit;
    };

    const renderMap = (hoveredId: string | null) => {
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(bgCanvas, 0, 0, size, size);

      ctx.font = 'bold 12px Georgia, serif';
      ctx.textAlign = 'center';
      for (const lm of landmarks) {
        const [lx, ly] = toPx(lm.x, lm.z);
        const isHover = hoveredId === lm.id;
        if (lm.discovered) {
          ctx.strokeStyle = isHover ? '#ffd54a' : 'rgba(215, 178, 94, 0.72)';
          ctx.lineWidth = isHover ? 2.6 : 1.5;
          ctx.beginPath();
          ctx.arc(lx, ly, isHover ? 9 : 7, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = lm.discovered ? (isHover ? '#b33d14' : '#265380') : '#73654e';
        ctx.beginPath();
        ctx.arc(lx, ly, isHover ? 6 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#24160a';
        ctx.fillText(lm.name, lx, ly - 10);
      }

      const [qmx, qmy] = toPx(qx, qz);
      ctx.fillStyle = '#ffd54a';
      ctx.strokeStyle = '#3b240b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(qmx, qmy - 9);
      ctx.lineTo(qmx + 9, qmy);
      ctx.lineTo(qmx, qmy + 9);
      ctx.lineTo(qmx - 9, qmy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const [pmx, pmy] = toPx(px, pz);
      ctx.fillStyle = '#c22020';
      ctx.strokeStyle = '#fff';
      ctx.beginPath();
      ctx.arc(pmx, pmy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };

    renderMap(null);

    canvas.addEventListener('mousemove', (ev) => {
      const hit = findHoverLandmark(ev);
      canvas.style.cursor = hit ? 'pointer' : 'default';
      hintEl.textContent = hit
        ? `✦ Clique para viajar até ${hit.name}`
        : `◆ Missão Atual • ● Marcos Descobertos (${landmarks.filter((l) => l.discovered).length}/${landmarks.length}) • Clique para Viagem Rápida`;
      renderMap(hit?.id ?? null);
    });

    canvas.addEventListener('click', (ev) => {
      const hit = findHoverLandmark(ev);
      if (hit) {
        this.close();
        this.actions.onFastTravel(hit);
      }
    });
  }

  openJournal(save: SaveData, landmarks: Landmark[]): void {
    this.current = 'journal';
    const curQ = QUEST_STEPS[Math.min(save.questStep, QUEST_STEPS.length - 1)];
    const req = curQ.requiredCount ?? 1;

    this.backdrop.innerHTML = `
      <div class="parchment-modal">
        <div class="modal-header">
          <h2>Diário do Aventureiro</h2>
          <button class="close-btn" id="modal-close">Fechar [J]</button>
        </div>

        <div class="forge-grid" style="margin-top:0">
          <div class="forge-card">
            <strong>Missão Atual</strong>
            <p style="margin:6px 0 4px"><b>${curQ.title}</b> (${save.questProgress}/${req})</p>
            <small>${curQ.description}</small>
          </div>
          <div class="forge-card">
            <strong>Equipamento & Mochila</strong>
            <p style="margin:6px 0; font-size:13px">
              Nível ${save.level} (${save.xp} XP)<br/>
              Espada Nv.${save.swordLv} &nbsp;|&nbsp; Armadura Nv.${save.armorLv} &nbsp;|&nbsp; Arco Nv.${save.bowLv}<br/>
              Ouro: ${save.gold} &nbsp;|&nbsp; Minério: ${save.ore} &nbsp;|&nbsp; Poções: ${save.potions}
            </p>
          </div>
        </div>

        <h3 style="margin:16px 0 8px">Relíquias de Valeflor (${save.relics.length}/5)</h3>
        <p style="margin:0 0 12px; font-size:14px">
          ${save.relics.length ? save.relics.join(' • ') : 'Nenhuma relíquia encontrada ainda. Procure os 5 baús brilhantes pela ilha!'}
        </p>

        <h3 style="margin:12px 0 8px">Locais da Ilha</h3>
        <div class="controls-grid">
          ${landmarks
            .map(
              (l) => `
              <div class="ctrl-row">
                <span>${l.discovered ? '✔' : '○'} <b>${l.name}</b></span>
                <small>${l.discovered ? 'Descoberto' : 'Inexplorado'}</small>
              </div>`
            )
            .join('')}
        </div>
      </div>
    `;
    this.backdrop.classList.add('open');
    this.backdrop.querySelector('#modal-close')?.addEventListener('click', () => this.close());
  }

  openPause(save: SaveData): void {
    this.current = 'pause';
    this.backdrop.innerHTML = `
      <div class="wood-modal">
        <div class="modal-header">
          <h2>Acampamento — Pausa & Controles</h2>
          <button class="close-btn" id="modal-close">Retomar [Esc]</button>
        </div>

        <div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
          <label>Qualidade:
            <select id="sel-quality" class="close-btn">
              <option value="low" ${save.quality === 'low' ? 'selected' : ''}>Baixo</option>
              <option value="medium" ${save.quality === 'medium' ? 'selected' : ''}>Médio</option>
              <option value="high" ${save.quality === 'high' ? 'selected' : ''}>Alto</option>
            </select>
          </label>
          <label>Horário:
            <select id="sel-time" class="close-btn">
              <option value="day" ${save.timeOfDay === 'day' ? 'selected' : ''}>Dia Ensolarado</option>
              <option value="sunset" ${save.timeOfDay === 'sunset' ? 'selected' : ''}>Pôr do Sol</option>
              <option value="dusk" ${save.timeOfDay === 'dusk' ? 'selected' : ''}>Crepúsculo</option>
              <option value="night" ${save.timeOfDay === 'night' ? 'selected' : ''}>Noite Estrelada</option>
            </select>
          </label>
          <label>Clima:
            <select id="sel-weather" class="close-btn">
              <option value="clear" ${save.weather === 'clear' ? 'selected' : ''}>Céu Limpo</option>
              <option value="breezy" ${save.weather === 'breezy' ? 'selected' : ''}>Brisa Forte</option>
              <option value="rain" ${save.weather === 'rain' ? 'selected' : ''}>Tempestade</option>
            </select>
          </label>
          <button class="close-btn" id="btn-mute">${save.muted ? 'Som: Mudo [N]' : 'Som: Ativo [N]'}</button>
        </div>

        <div class="controls-grid">
          <div class="ctrl-row"><span>Mover</span><span class="keycap">W A S D</span></div>
          <div class="ctrl-row"><span>Correr</span><span class="keycap">Shift</span></div>
          <div class="ctrl-row"><span>Pular / Pulo Duplo</span><span class="keycap">Espaço</span></div>
          <div class="ctrl-row"><span>Esquiva</span><span class="keycap">Q</span></div>
          <div class="ctrl-row"><span>Ataque de Espada</span><span class="keycap">Botão Esq.</span></div>
          <div class="ctrl-row"><span>Defender / Parry Perfeito</span><span class="keycap">Botão Dir. (no impacto)</span></div>
          <div class="ctrl-row"><span>Habilidades Especiais</span><span class="keycap">1 2 3</span></div>
          <div class="ctrl-row"><span>Disparar Arco</span><span class="keycap">G</span></div>
          <div class="ctrl-row"><span>Travar Alvo (Lock-On)</span><span class="keycap">Tab</span></div>
          <div class="ctrl-row"><span>Interagir / Baús</span><span class="keycap">E</span></div>
          <div class="ctrl-row"><span>Beber Poção</span><span class="keycap">F</span></div>
          <div class="ctrl-row"><span>Luneta</span><span class="keycap">Z</span></div>
          <div class="ctrl-row"><span>Câmera (Diorama / 3ª Pessoa)</span><span class="keycap">V</span></div>
          <div class="ctrl-row"><span>Mapa / Diário</span><span class="keycap">M / J</span></div>
          <div class="ctrl-row"><span>Câmera / Tempo / Clima</span><span class="keycap">C / T / Y</span></div>
        </div>

        <div style="margin-top:18px; display:flex; justify-content:space-between; align-items:center;">
          <small style="color:#bda67a">Progresso salvo automaticamente no navegador.</small>
          <button class="close-btn" id="btn-new-game" style="border-color:#c94a3b; color:#ffb5ac">Nova Aventura</button>
        </div>
      </div>
    `;
    this.backdrop.classList.add('open');

    this.backdrop.querySelector('#modal-close')?.addEventListener('click', () => this.close());
    (this.backdrop.querySelector('#sel-quality') as HTMLSelectElement)?.addEventListener('change', (e) => {
      this.actions.onQualityChange((e.target as HTMLSelectElement).value as QualityLevel);
    });
    (this.backdrop.querySelector('#sel-time') as HTMLSelectElement)?.addEventListener('change', (e) => {
      this.actions.onTimeChange((e.target as HTMLSelectElement).value as TimeOfDay);
    });
    (this.backdrop.querySelector('#sel-weather') as HTMLSelectElement)?.addEventListener('change', (e) => {
      this.actions.onWeatherChange((e.target as HTMLSelectElement).value as WeatherMode);
    });
    this.backdrop.querySelector('#btn-mute')?.addEventListener('click', () => {
      this.actions.onToggleMute();
      this.openPause(save);
    });
    const newGameBtn = this.backdrop.querySelector('#btn-new-game') as HTMLButtonElement | null;
    newGameBtn?.addEventListener('click', () => {
      if (newGameBtn.dataset.armed !== '1') {
        newGameBtn.dataset.armed = '1';
        newGameBtn.textContent = 'Confirmar: Apagar Save?';
        newGameBtn.style.background = 'rgba(180, 38, 28, 0.38)';
        return;
      }
      this.actions.onNewGame();
      this.close();
    });
  }
}
