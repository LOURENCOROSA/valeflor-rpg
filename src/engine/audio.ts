import { synthesizeLoop, type AudioResponse, type LoopKind } from '../workers/audioWorker';
import type { InteriorId } from '../world/buildingInteriors';
import type { WeatherMode } from './types';

export type MusicMode = 'village' | 'mine' | 'boss';

interface LoopTrack {
  gain: GainNode;
  filter: BiquadFilterNode;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private loops = new Map<LoopKind, LoopTrack>();
  private loopBuffers = new Map<LoopKind, Float32Array>();
  private started = false;
  private muted = false;
  private lastStepTime = 0;
  private musicAccum = 0;
  private musicStep = 0;
  private currentMusicMode: MusicMode = 'village';

  async initBuffers(): Promise<void> {
    const kinds: LoopKind[] = ['wind', 'surf', 'fire', 'rain'];
    const sampleRate = 22050;
    const durationSec = 4;

    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../workers/audioWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      worker = null;
    }

    if (worker) {
      try {
        await new Promise<void>((resolve, reject) => {
          let count = 0;
          const timer = window.setTimeout(() => reject(new Error('audioWorker timeout')), 6000);
          worker!.onmessage = (ev: MessageEvent<AudioResponse>) => {
            this.loopBuffers.set(ev.data.kind, ev.data.samples);
            count++;
            if (count >= kinds.length) {
              window.clearTimeout(timer);
              resolve();
            }
          };
          worker!.onerror = () => {
            window.clearTimeout(timer);
            reject(new Error('audioWorker error'));
          };
          kinds.forEach((kind, id) => {
            worker!.postMessage({ id, kind, sampleRate, durationSec });
          });
        });
      } catch {
        this.loopBuffers.clear();
      } finally {
        worker.terminate();
      }
    }

    for (const kind of kinds) {
      if (!this.loopBuffers.has(kind)) {
        this.loopBuffers.set(kind, synthesizeLoop(kind, sampleRate, durationSec));
      }
    }
  }

  unlock(): void {
    if (this.started) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.65;
    this.masterGain.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.55;
    this.musicGain.connect(this.masterGain);
    this.started = true;

    const configs: Array<{ kind: LoopKind; freq: number; baseGain: number }> = [
      { kind: 'wind', freq: 520, baseGain: 0.08 },
      { kind: 'surf', freq: 640, baseGain: 0.03 },
      { kind: 'fire', freq: 1400, baseGain: 0.0 },
      { kind: 'rain', freq: 1900, baseGain: 0.0 },
    ];

    for (const cfg of configs) {
      const raw = this.loopBuffers.get(cfg.kind);
      if (!raw || !this.ctx || !this.masterGain) continue;
      const buf = this.ctx.createBuffer(1, raw.length, 22050);
      buf.getChannelData(0).set(raw);

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cfg.freq;

      const gain = this.ctx.createGain();
      gain.gain.value = cfg.baseGain;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start();
      this.loops.set(cfg.kind, { gain, filter });
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.65, this.ctx.currentTime, 0.05);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  updateEnvironment(playerX: number, playerZ: number, weather: WeatherMode, interior: InteriorId | null = null): void {
    if (!this.ctx || !this.started) return;
    const now = this.ctx.currentTime;

    if (interior !== null) {
      const fireAmt = interior === 'tavern' || interior === 'forge' ? 0.22 : 0.04;
      this.loops.get('wind')?.gain.gain.setTargetAtTime(0.01, now, 0.25);
      this.loops.get('surf')?.gain.gain.setTargetAtTime(0, now, 0.25);
      this.loops.get('fire')?.gain.gain.setTargetAtTime(fireAmt, now, 0.2);
      this.loops.get('rain')?.gain.gain.setTargetAtTime(0, now, 0.25);
      return;
    }

    const distToCoast = Math.max(0, 62 - Math.hypot(playerX, playerZ));
    const surfAmt = Math.max(0.02, Math.min(0.24, 0.24 * Math.exp(-distToCoast * 0.07)));

    const distCamp1 = Math.hypot(playerX - 0, playerZ + 8);
    const distCamp2 = Math.hypot(playerX - 24, playerZ + 26);
    const fireDist = Math.min(distCamp1, distCamp2);
    const fireAmt = Math.max(0, 0.26 * Math.exp(-fireDist * 0.14));

    const windAmt = weather === 'rain' ? 0.18 : weather === 'breezy' ? 0.14 : 0.07;
    const rainAmt = weather === 'rain' ? 0.26 : 0;

    this.loops.get('wind')?.gain.gain.setTargetAtTime(windAmt, now, 0.25);
    this.loops.get('surf')?.gain.gain.setTargetAtTime(surfAmt, now, 0.25);
    this.loops.get('fire')?.gain.gain.setTargetAtTime(fireAmt, now, 0.2);
    this.loops.get('rain')?.gain.gain.setTargetAtTime(rainAmt, now, 0.3);
  }

  private playPluck(freq: number, duration: number, volume: number, brightness = 1500): void {
    if (!this.ctx || !this.musicGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(brightness, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.4), t + duration * 0.85);

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.24;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(filter);
    osc2.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc.start(t);
    osc2.start(t);
    osc.stop(t + duration + 0.03);
    osc2.stop(t + duration + 0.03);
  }

  private playDrum(volume: number): void {
    if (!this.ctx || !this.musicGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  public updateMusic(dt: number, mode: MusicMode): void {
    if (!this.started || this.muted || !this.ctx || this.ctx.state !== 'running') return;
    if (mode !== this.currentMusicMode) {
      this.currentMusicMode = mode;
      this.musicAccum = 0;
      this.musicStep = 0;
    }

    const stepSec = mode === 'boss' ? 0.225 : mode === 'mine' ? 0.39 : 0.31;
    this.musicAccum += dt;
    if (this.musicAccum < stepSec) return;
    this.musicAccum -= stepSec;

    const s = this.musicStep % 16;
    this.musicStep += 1;

    if (mode === 'village') {
      // Gentle D Dorian lute & harp pattern (0 = rest)
      const melody = [293.66, 0, 349.23, 392.0, 440.0, 0, 523.25, 440.0, 392.0, 349.23, 329.63, 0, 293.66, 329.63, 261.63, 0];
      const bass = [146.83, 0, 0, 0, 130.81, 0, 0, 0, 146.83, 0, 0, 0, 130.81, 0, 146.83, 0];
      const n = melody[s];
      const b = bass[s];
      if (b > 0) this.playPluck(b, 0.95, 0.045, 900);
      if (n > 0) this.playPluck(n, 0.72, 0.048, 1750);
    } else if (mode === 'mine') {
      // Sparse crystalline A Minor cavern chimes
      const mineNotes = [220.0, 0, 329.63, 0, 261.63, 0, 392.0, 493.88, 0, 329.63, 0, 0, 220.0, 0, 659.25, 0];
      const n = mineNotes[s];
      if (n > 0) this.playPluck(n, 1.35, 0.042, 2400);
      if (s % 8 === 0) this.playPluck(110.0, 1.8, 0.036, 700);
    } else {
      // Epic D Minor boss combat ostinato & medieval war drum
      const bossOst = [146.83, 174.61, 196.0, 220.0, 233.08, 220.0, 196.0, 174.61, 146.83, 174.61, 220.0, 233.08, 261.63, 220.0, 196.0, 174.61];
      this.playPluck(bossOst[s], 0.32, 0.062, 1650);
      if (s % 4 === 0) this.playDrum(0.14);
      else if (s % 4 === 2) this.playDrum(0.08);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private playNoiseBurst(duration: number, filterFreq: number, volume: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const len = Math.max(128, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;

    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
  }

  playStep(surface: string): void {
    if (!this.ctx || !this.started || this.muted) return;
    const now = performance.now();
    if (now - this.lastStepTime < 260) return;
    this.lastStepTime = now;
    if (surface === 'wood') {
      this.playNoiseBurst(0.055, 360, 0.08);
      this.playTone(150, 92, 0.05, 'triangle', 0.06);
      return;
    }
    const freq = surface === 'cobble' || surface === 'rock' ? 920 : surface === 'sand' ? 420 : 620;
    this.playNoiseBurst(0.06, freq, 0.08);
  }

  playSword(comboStep: number): void {
    const base = 240 + comboStep * 45;
    this.playNoiseBurst(0.14, 1450 + comboStep * 250, 0.22);
    this.playTone(base, base * 0.45, 0.14, 'triangle', 0.14);
  }

  playHit(heavy = false): void {
    this.playNoiseBurst(heavy ? 0.18 : 0.1, heavy ? 520 : 880, heavy ? 0.34 : 0.24);
    this.playTone(heavy ? 120 : 185, 52, heavy ? 0.2 : 0.12, 'sawtooth', heavy ? 0.22 : 0.15);
  }

  playSmash(): void {
    this.playNoiseBurst(0.24, 680, 0.32);
    this.playTone(170, 58, 0.18, 'square', 0.15);
  }

  playBow(): void {
    this.playTone(460, 150, 0.16, 'triangle', 0.18);
    this.playNoiseBurst(0.08, 1900, 0.12);
  }

  playBullseye(): void {
    this.playTone(660, 880, 0.14, 'sine', 0.16, 0);
    this.playTone(880, 1320, 0.18, 'sine', 0.16, 0.08);
  }

  playCoin(): void {
    this.playTone(987, 1318, 0.11, 'sine', 0.16, 0);
    this.playTone(1318, 1760, 0.16, 'sine', 0.14, 0.06);
  }

  playChest(): void {
    const notes = [440, 554, 659, 880];
    notes.forEach((n, idx) => this.playTone(n, n * 1.02, 0.25, 'triangle', 0.17, idx * 0.09));
  }

  playQuest(): void {
    const notes = [392, 493, 587, 784];
    notes.forEach((n, idx) => this.playTone(n, n, 0.28, 'sine', 0.15, idx * 0.08));
  }

  playHeal(): void {
    this.playTone(520, 780, 0.2, 'sine', 0.14, 0);
    this.playTone(780, 1040, 0.24, 'sine', 0.12, 0.1);
  }

  playUi(): void {
    this.playTone(620, 480, 0.07, 'triangle', 0.1);
  }

  playParry(): void {
    this.playNoiseBurst(0.09, 2600, 0.28);
    this.playTone(1180, 1480, 0.16, 'triangle', 0.22, 0);
    this.playTone(1760, 2240, 0.22, 'sine', 0.2, 0.03);
  }

  playSkill(slot: 1 | 2 | 3): void {
    if (slot === 1) {
      this.playNoiseBurst(0.26, 1200, 0.26);
      this.playTone(220, 520, 0.22, 'triangle', 0.18, 0);
      this.playTone(330, 180, 0.24, 'triangle', 0.14, 0.1);
    } else if (slot === 2) {
      this.playNoiseBurst(0.2, 1650, 0.24);
      this.playTone(340, 760, 0.24, 'sawtooth', 0.14, 0);
    } else {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => this.playTone(n, n * 1.01, 0.34, 'sine', 0.14, idx * 0.06));
    }
  }

  playExplosion(): void {
    this.playNoiseBurst(0.32, 420, 0.38);
    this.playTone(135, 36, 0.32, 'sawtooth', 0.24, 0);
    this.playTone(95, 32, 0.34, 'sine', 0.24, 0.02);
  }
}
