export type LoopKind = 'wind' | 'surf' | 'fire' | 'rain';

export interface AudioRequest {
  id: number;
  kind: LoopKind;
  sampleRate: number;
  durationSec: number;
}

export interface AudioResponse {
  id: number;
  kind: LoopKind;
  samples: Float32Array;
}

function makeRng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function synthesizeLoop(kind: LoopKind, sampleRate: number, durationSec: number): Float32Array {
  const length = Math.floor(sampleRate * durationSec);
  const out = new Float32Array(length);
  const rng = makeRng(kind.charCodeAt(0) * 997 + kind.charCodeAt(1) * 313);

  let lp1 = 0;
  let lp2 = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const phase = i / length;
    const white = rng() * 2 - 1;

    if (kind === 'wind') {
      lp1 += 0.028 * (white - lp1);
      lp2 += 0.008 * (lp1 - lp2);
      const gust = 0.55 + 0.45 * Math.sin(phase * Math.PI * 2 * 2) * Math.cos(phase * Math.PI * 2);
      out[i] = lp2 * gust * 0.45;
    } else if (kind === 'surf') {
      lp1 += 0.045 * (white - lp1);
      const wave = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(phase * Math.PI * 2 * 1.0), 1.8);
      out[i] = lp1 * wave * 0.5;
    } else if (kind === 'fire') {
      lp1 += 0.06 * (white - lp1);
      const pop = rng() > 0.9975 ? (rng() * 0.9 - 0.45) : 0;
      const rumble = Math.sin(t * 95) * 0.02;
      out[i] = Math.max(-0.9, Math.min(0.9, lp1 * 0.25 + pop + rumble));
    } else {
      // rain
      lp1 += 0.24 * (white - lp1);
      const drop = rng() > 0.996 ? (rng() * 0.32 - 0.16) : 0;
      out[i] = lp1 * 0.3 + drop;
    }
  }

  // Crossfade loop seam for click-free playback
  const fadeSamples = Math.min(2048, Math.floor(length * 0.08));
  for (let i = 0; i < fadeSamples; i++) {
    const k = i / fadeSamples;
    const endIdx = length - fadeSamples + i;
    const blended = out[i] * k + out[endIdx] * (1 - k);
    out[i] = blended;
  }

  return out;
}

if (typeof self !== 'undefined' && typeof (self as DedicatedWorkerGlobalScope).postMessage === 'function') {
  self.onmessage = (ev: MessageEvent<AudioRequest>) => {
    const { id, kind, sampleRate, durationSec } = ev.data;
    const samples = synthesizeLoop(kind, sampleRate, durationSec);
    const resp: AudioResponse = { id, kind, samples };
    (self as DedicatedWorkerGlobalScope).postMessage(resp, [samples.buffer]);
  };
}
