import type { QualityLevel, QuestStep, SaveData, TimeOfDay, WeatherMode } from '../engine/types';

export const SAVE_KEY = 'valeflor.progress';

export const QUEST_STEPS: QuestStep[] = [
  {
    id: 'talk-helena',
    title: 'Boas-vindas em Valeflor',
    description: 'Fale com a Estalajadeira Helena junto à fogueira diante da Estalagem do Pinheiro Dourado.',
    targetName: 'Estalajadeira Helena',
    targetX: 0.5,
    targetZ: -9.5,
    npcId: 'helena',
  },
  {
    id: 'train-aldric',
    title: 'Provação do Quartel',
    description: 'Acerte 3 alvos de arco ou bonecos de treino no Quartel de Pedra e fale com o Capitão Aldric.',
    targetName: 'Quartel de Treino',
    targetX: -12.5,
    targetZ: 12.0,
    npcId: 'aldric',
    requiredCount: 3,
  },
  {
    id: 'clear-slimes',
    title: 'Ameaça no Trigal',
    description: 'Derrote 4 Gosmas da Campina ao redor da Plantação de Trigo e visite o Ferreiro Borin.',
    targetName: 'Plantação de Trigo',
    targetX: 22.0,
    targetZ: 2.0,
    npcId: 'borin',
    requiredCount: 4,
  },
  {
    id: 'cave-goblins',
    title: 'Sombra no Mirante',
    description: 'Suba até a Caverna do Mirante acima da estalagem e derrote 2 Goblins Saqueadores.',
    targetName: 'Caverna do Mirante',
    targetX: 24.0,
    targetZ: -24.5,
    requiredCount: 2,
  },
  {
    id: 'defeat-guardian',
    title: 'O Guardião da Mina',
    description: 'Enfrente o Guardião de Ferro diante da Entrada da Mina de Ferro a sudeste da vila.',
    targetName: 'Mina de Ferro',
    targetX: 30.5,
    targetZ: 14.0,
    requiredCount: 1,
  },
  {
    id: 'legend-complete',
    title: 'Campeão de Valeflor',
    description: 'A paz voltou à ilha! Explore os penhascos, forje armas lendárias e encontre as 5 Relíquias.',
    targetName: 'Cais da Enseada',
    targetX: 2.0,
    targetZ: 56.0,
  },
];

export function createDefaultSave(): SaveData {
  return {
    v: 1,
    gold: 25,
    ore: 1,
    potions: 3,
    xp: 0,
    level: 1,
    hp: 100,
    maxHp: 100,
    swordLv: 0,
    armorLv: 0,
    bowLv: 0,
    questStep: 0,
    questProgress: 0,
    relics: [],
    discovered: ['tavern'],
    timeOfDay: 'day',
    weather: 'clear',
    quality: 'high',
    muted: false,
    slimesDefeated: 0,
    goblinsDefeated: 0,
    bossDefeated: false,
    targetsHit: 0,
    cratesSmashed: 0,
    bestArcheryScore: 0,
  };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (!parsed || parsed.v !== 1) return createDefaultSave();
    const base = createDefaultSave();
    return {
      ...base,
      ...parsed,
      relics: Array.isArray(parsed.relics) ? parsed.relics : [],
      discovered: Array.isArray(parsed.discovered) ? parsed.discovered : ['tavern'],
      timeOfDay: (['day', 'sunset', 'dusk', 'night'].includes(String(parsed.timeOfDay))
        ? parsed.timeOfDay
        : 'day') as TimeOfDay,
      weather: (['clear', 'breezy', 'rain'].includes(String(parsed.weather))
        ? parsed.weather
        : 'clear') as WeatherMode,
      quality: (['low', 'medium', 'high'].includes(String(parsed.quality))
        ? parsed.quality
        : 'high') as QualityLevel,
      bestArcheryScore: typeof parsed.bestArcheryScore === 'number' ? parsed.bestArcheryScore : 0,
    };
  } catch {
    return createDefaultSave();
  }
}

export class GameProgress {
  public data: SaveData;
  private dirty = false;
  private lastWrite = 0;

  constructor() {
    this.data = loadSave();
  }

  markDirty(): void {
    this.dirty = true;
  }

  flush(force = false): void {
    if (!this.dirty && !force) return;
    const now = performance.now();
    if (!force && now - this.lastWrite < 1200) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
      this.dirty = false;
      this.lastWrite = now;
    } catch {
      // Ignore quota errors
    }
  }

  reset(): void {
    this.data = createDefaultSave();
    this.flush(true);
  }

  getCurrentQuest(): QuestStep {
    const idx = Math.min(this.data.questStep, QUEST_STEPS.length - 1);
    return QUEST_STEPS[idx];
  }

  getSwordDamage(): number {
    return 18 + this.data.swordLv * 8 + (this.data.level - 1) * 3;
  }

  getBowDamage(): number {
    return 16 + this.data.bowLv * 7 + (this.data.level - 1) * 2;
  }

  getMaxHp(): number {
    return 100 + this.data.armorLv * 25 + (this.data.level - 1) * 10;
  }

  getXpForNextLevel(): number {
    return 60 + (this.data.level - 1) * 45;
  }

  addXp(amount: number): boolean {
    this.data.xp += amount;
    let leveled = false;
    while (this.data.xp >= this.getXpForNextLevel()) {
      this.data.xp -= this.getXpForNextLevel();
      this.data.level += 1;
      this.data.maxHp = this.getMaxHp();
      this.data.hp = this.data.maxHp;
      leveled = true;
    }
    this.markDirty();
    return leveled;
  }

  advanceQuestIfMatch(stepId: string, progressDelta = 1): boolean {
    const cur = this.getCurrentQuest();
    if (cur.id !== stepId) return false;
    const req = cur.requiredCount ?? 1;
    this.data.questProgress = Math.min(req, this.data.questProgress + progressDelta);
    this.markDirty();
    if (this.data.questProgress >= req && this.data.questStep < QUEST_STEPS.length - 1) {
      this.data.questStep += 1;
      this.data.questProgress = 0;
      this.markDirty();
      return true;
    }
    return false;
  }
}
