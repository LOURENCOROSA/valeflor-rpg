import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  Effect,
  EffectComposer,
  EffectPass,
  NormalPass,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  SSAOEffect,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import type { QualityLevel } from './types';

const GRADE_FRAGMENT = /* glsl */ `
uniform float uWarmth;
uniform float uNight;
uniform float uStorm;
uniform float uVignette;
uniform float uSpyglass;
uniform float uSunGlow;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 col = inputColor.rgb;

  // Lift deep shadows slightly for painterly sunlit readability
  col = max(col, vec3(0.012, 0.016, 0.018));

  // Warm sunlit golden tint vs cool moonlight
  vec3 warmShift = vec3(1.05, 1.01, 0.94);
  vec3 coolShift = vec3(0.84, 0.92, 1.12);
  col *= mix(vec3(1.0), warmShift, max(0.0, uWarmth));
  col *= mix(vec3(1.0), coolShift, uNight * 0.55);

  // Soft golden atmospheric sunlight veil from offscreen upper-left horizon
  if (uSunGlow > 0.005) {
    vec2 sunOrigin = vec2(-0.14, 0.94);
    vec2 d = uv - sunOrigin;
    float distSun = length(d * vec2(0.75, 1.15));
    float spill = exp(-distSun * 2.1) * 0.85 * uSunGlow;
    col += vec3(1.0, 0.90, 0.66) * spill;
  }

  // Crisp vibrant saturation on clear sunny days, muted in storm
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float sat = mix(1.13, 0.84, uStorm);
  col = mix(vec3(luma), col, sat);

  // Soft vignette
  vec2 centered = uv - 0.5;
  float dist = length(centered);
  float vig = smoothstep(0.92, 0.30, dist);
  col *= mix(1.0 - uVignette, 1.0, vig);

  if (uSpyglass > 0.01) {
    float rim = smoothstep(0.47, 0.38, dist);
    float ring = smoothstep(0.41, 0.395, dist) - smoothstep(0.395, 0.38, dist);
    col = col * mix(1.0, rim, uSpyglass) + vec3(0.65, 0.48, 0.2) * ring * uSpyglass * 0.4;
  }

  outputColor = vec4(col, inputColor.a);
}
`;

class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', GRADE_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['uWarmth', new THREE.Uniform(0.16)],
        ['uNight', new THREE.Uniform(0.0)],
        ['uStorm', new THREE.Uniform(0.0)],
        ['uVignette', new THREE.Uniform(0.15)],
        ['uSpyglass', new THREE.Uniform(0.0)],
        ['uSunGlow', new THREE.Uniform(0.22)],
      ]),
    });
  }

  setParams(warmth: number, night: number, storm: number, spyglass: number, sunGlow: number): void {
    this.uniforms.get('uWarmth')!.value = warmth;
    this.uniforms.get('uNight')!.value = night;
    this.uniforms.get('uStorm')!.value = storm;
    this.uniforms.get('uSpyglass')!.value = spyglass;
    this.uniforms.get('uSunGlow')!.value = sunGlow;
  }
}

export class GameRenderer {
  readonly webgl: THREE.WebGLRenderer;
  readonly composer: EffectComposer;
  readonly gradeEffect: GradeEffect;
  private normalPass: NormalPass;
  private ssaoPass: EffectPass;
  private bloomEffect: BloomEffect;
  private smaaPass: EffectPass | null = null;
  private fxPass: EffectPass;
  private quality: QualityLevel = 'high';

  constructor(
    canvas: HTMLCanvasElement,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera
  ) {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);

    this.webgl = new THREE.WebGLRenderer({
      canvas,
      powerPreference: 'high-performance',
      antialias: false,
      stencil: false,
    });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.webgl.setSize(w, h, false);
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.toneMapping = THREE.NoToneMapping;

    this.composer = new EffectComposer(this.webgl, {
      frameBufferType: THREE.HalfFloatType,
    });
    this.composer.setSize(w, h, false);
    this.composer.addPass(new RenderPass(scene, camera));

    this.normalPass = new NormalPass(scene, camera);
    this.composer.addPass(this.normalPass);

    const ssaoEffect = new SSAOEffect(camera, this.normalPass.texture, {
      blendFunction: BlendFunction.MULTIPLY,
      samples: 16,
      rings: 7,
      radius: 0.12,
      intensity: 1.55,
      bias: 0.032,
      fade: 0.02,
      luminanceInfluence: 0.52,
      color: new THREE.Color('#19281d'),
      worldDistanceThreshold: 110,
      worldDistanceFalloff: 24,
      worldProximityThreshold: 1.5,
      worldProximityFalloff: 0.8,
      resolutionScale: 0.75,
    });
    this.ssaoPass = new EffectPass(camera, ssaoEffect);
    this.composer.addPass(this.ssaoPass);

    this.bloomEffect = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.92,
      luminanceSmoothing: 0.22,
      intensity: 0.42,
    });
    this.gradeEffect = new GradeEffect();
    const toneMapping = new ToneMappingEffect({
      mode: ToneMappingMode.ACES_FILMIC,
    });

    this.fxPass = new EffectPass(camera, this.bloomEffect, this.gradeEffect, toneMapping);
    this.composer.addPass(this.fxPass);

    const smaa = new SMAAEffect({ preset: SMAAPreset.MEDIUM });
    this.smaaPass = new EffectPass(camera, smaa);
    this.composer.addPass(this.smaaPass);

    window.addEventListener('resize', this.onResize);
  }

  private onResize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.quality === 'low' ? 1 : Math.min(window.devicePixelRatio, this.quality === 'medium' ? 1.5 : 2);
    this.webgl.setPixelRatio(pr);
    this.composer.setSize(w, h, false);
  };

  setQuality(q: QualityLevel): void {
    this.quality = q;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const pr = q === 'low' ? 1 : Math.min(window.devicePixelRatio, q === 'medium' ? 1.5 : 2);
    this.webgl.setPixelRatio(pr);
    this.composer.setSize(w, h, false);

    this.normalPass.enabled = q !== 'low';
    this.ssaoPass.enabled = q !== 'low';
    this.bloomEffect.intensity = q === 'low' ? 0.18 : q === 'medium' ? 0.32 : 0.42;
    if (this.smaaPass) {
      this.smaaPass.enabled = q !== 'low';
    }
  }

  async compileShaders(): Promise<void> {
    try {
      await this.webgl.compileAsync(this.scene, this.camera);
    } catch {
      this.webgl.compile(this.scene, this.camera);
    }
  }

  render(warmth: number, night: number, storm: number, spyglass: number, sunGlow = 0.22): void {
    this.gradeEffect.setParams(warmth, night, storm, spyglass, sunGlow);
    this.composer.render();
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.composer.dispose();
    this.webgl.dispose();
  }
}
