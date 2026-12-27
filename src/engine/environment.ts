import * as THREE from 'three';
import type { QualityLevel, TimeOfDay, WeatherMode } from './types';

interface SkyColors {
  zenith: THREE.Color;
  horizon: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fogColor: THREE.Color;
  fogDensity: number;
  starAlpha: number;
  warmth: number;
  nightMix: number;
}

const PRESETS: Record<TimeOfDay, SkyColors> = {
  day: {
    zenith: new THREE.Color('#1365cc'),
    horizon: new THREE.Color('#a4d8fa'),
    sunDir: new THREE.Vector3(-0.82, 0.42, 0.39).normalize(),
    sunColor: new THREE.Color('#fff2c9'),
    sunIntensity: 3.3,
    hemiSky: new THREE.Color('#a4d8ff'),
    hemiGround: new THREE.Color('#64883c'),
    hemiIntensity: 1.48,
    fogColor: new THREE.Color('#bce3fa'),
    fogDensity: 0.0022,
    starAlpha: 0,
    warmth: 0.16,
    nightMix: 0,
  },
  sunset: {
    zenith: new THREE.Color('#2c4478'),
    horizon: new THREE.Color('#f7a268'),
    sunDir: new THREE.Vector3(-0.84, 0.22, 0.5).normalize(),
    sunColor: new THREE.Color('#ffb16b'),
    sunIntensity: 2.55,
    hemiSky: new THREE.Color('#ec9d7f'),
    hemiGround: new THREE.Color('#47422e'),
    hemiIntensity: 1.02,
    fogColor: new THREE.Color('#eba076'),
    fogDensity: 0.0042,
    starAlpha: 0.14,
    warmth: 0.42,
    nightMix: 0.1,
  },
  dusk: {
    zenith: new THREE.Color('#14234a'),
    horizon: new THREE.Color('#a06c98'),
    sunDir: new THREE.Vector3(-0.78, 0.12, -0.61).normalize(),
    sunColor: new THREE.Color('#ff836f'),
    sunIntensity: 1.4,
    hemiSky: new THREE.Color('#6f76ad'),
    hemiGround: new THREE.Color('#2b3036'),
    hemiIntensity: 0.78,
    fogColor: new THREE.Color('#625680'),
    fogDensity: 0.005,
    starAlpha: 0.55,
    warmth: 0.18,
    nightMix: 0.4,
  },
  night: {
    zenith: new THREE.Color('#070d1f'),
    horizon: new THREE.Color('#182c4f'),
    sunDir: new THREE.Vector3(0.45, 0.68, -0.58).normalize(),
    sunColor: new THREE.Color('#94beff'),
    sunIntensity: 0.95,
    hemiSky: new THREE.Color('#2f4a80'),
    hemiGround: new THREE.Color('#182220'),
    hemiIntensity: 0.62,
    fogColor: new THREE.Color('#111f38'),
    fogDensity: 0.0058,
    starAlpha: 1.0,
    warmth: -0.08,
    nightMix: 0.76,
  },
};

export class EnvironmentController {
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly skyMesh: THREE.Mesh;
  readonly cloudsGroup: THREE.Group;
  readonly rainMesh: THREE.InstancedMesh;
  readonly fog: THREE.FogExp2;

  private skyMat: THREE.ShaderMaterial;
  private cloudMat: THREE.MeshStandardMaterial;
  private rainDrops: Array<{ x: number; y: number; z: number; speed: number }> = [];
  private dummy = new THREE.Object3D();

  private timeOfDay: TimeOfDay = 'day';
  private weather: WeatherMode = 'clear';
  private envRT: THREE.WebGLRenderTarget | null = null;
  private hdriEnvRT: THREE.WebGLRenderTarget | null = null;
  private hdriTex: THREE.DataTexture | null = null;
  private pmrem: THREE.PMREMGenerator;
  private indoorMode = false;

  public lanternIntensityFactor = 1.0;
  public gradeWarmth = 0.18;
  public gradeNight = 0;
  public gradeStorm = 0;
  public gradeSunGlow = 0.22;

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this.fog = new THREE.FogExp2('#b8e2fb', 0.0028);
    scene.fog = this.fog;

    this.hemiLight = new THREE.HemisphereLight('#9cd4ff', '#5a7e35', 1.38);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff3cf', 3.15);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 185;
    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0015;
    this.sunLight.shadow.normalBias = 0.065;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#1365cc') },
        uHorizon: { value: new THREE.Color('#a4d8fa') },
        uSunDir: { value: new THREE.Vector3(-0.76, 0.44, 0.48).normalize() },
        uSunColor: { value: new THREE.Color('#fff5d6') },
        uStarAlpha: { value: 0 },
        uStorm: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = position;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uStarAlpha;
        uniform float uStorm;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
          float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
          float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
          float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 0.9 + 0.1, 0.0, 1.0);
          vec3 sky = mix(uHorizon, uZenith, pow(h, 0.56));

          vec3 stormCol = mix(vec3(0.32, 0.38, 0.44), vec3(0.16, 0.2, 0.26), h);
          sky = mix(sky, stormCol, uStorm * 0.65);

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunWide = pow(sunDot, 3.5) * 0.32 * (1.0 - uStorm * 0.75);
          float sunGlow = pow(sunDot, 14.0) * 0.45 * (1.0 - uStorm * 0.7);
          float sunDisc = smoothstep(0.9975, 0.9993, sunDot) * (1.0 - uStorm * 0.85);
          sky += uSunColor * (sunWide + sunGlow + sunDisc * 1.8);

          // Multi-octave soft cumulus clouds matching sunlit blue sky
          if (dir.y > 0.02) {
            vec2 uv = dir.xz / (dir.y + 0.32) * 1.15 + vec2(uTime * 0.006, uTime * 0.0025);
            float n = noise2(uv * 2.2) * 0.55 + noise2(uv * 4.8 + 1.3) * 0.3 + noise2(uv * 9.5 + 3.1) * 0.15;
            float cloudMask = smoothstep(0.48, 0.82, n) * smoothstep(0.02, 0.22, dir.y);
            vec3 cloudBase = mix(vec3(0.84, 0.91, 0.98), vec3(1.0, 0.99, 0.96), smoothstep(0.5, 0.85, n));
            cloudBase += uSunColor * sunWide * 0.8;
            cloudBase = mix(cloudBase, vec3(0.48, 0.53, 0.6), uStorm * 0.7);
            sky = mix(sky, cloudBase, cloudMask * 0.72 * (1.0 - uStarAlpha * 0.75));
          }

          if (uStarAlpha > 0.01 && dir.y > 0.05) {
            float cell = hash(floor(dir * 260.0));
            if (cell > 0.993) {
              float twinkle = 0.6 + 0.4 * sin(uTime * 2.5 + cell * 200.0);
              sky += vec3(0.85, 0.92, 1.0) * uStarAlpha * twinkle * smoothstep(0.05, 0.3, dir.y) * (1.0 - uStorm);
            }
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(290, 36, 22), this.skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // Distant soft puffy clouds (smooth spheres rather than jagged icosahedra)
    this.cloudsGroup = new THREE.Group();
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.82,
    });
    const puffGeo = new THREE.SphereGeometry(1, 12, 10);
    for (let i = 0; i < 14; i++) {
      const cluster = new THREE.Group();
      const angle = (i / 14) * Math.PI * 2;
      const dist = 76 + (i % 3) * 28;
      cluster.position.set(Math.cos(angle) * dist, 48 + (i % 3) * 9, Math.sin(angle) * dist);
      for (let p = 0; p < 5; p++) {
        const puff = new THREE.Mesh(puffGeo, this.cloudMat);
        puff.position.set((p - 2) * 3.4, (p % 2) * 1.1, Math.sin(p * 1.8) * 2.1);
        puff.scale.set(4.8 + (p % 2) * 1.8, 2.0 + (p === 2 ? 1.0 : 0), 3.4);
        cluster.add(puff);
      }
      this.cloudsGroup.add(cluster);
    }
    scene.add(this.cloudsGroup);

    // Rain instanced streaks
    const rainGeo = new THREE.BoxGeometry(0.03, 0.85, 0.03);
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#b9dcff',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const rainCount = 420;
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    for (let i = 0; i < rainCount; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 56,
        y: Math.random() * 28,
        z: (Math.random() - 0.5) * 56,
        speed: 22 + Math.random() * 10,
      });
    }
    scene.add(this.rainMesh);

    this.applyAtmosphere();
  }

  setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    this.applyAtmosphere();
  }

  getTimeOfDay(): TimeOfDay {
    return this.timeOfDay;
  }

  setWeather(weather: WeatherMode): void {
    this.weather = weather;
    this.applyAtmosphere();
  }

  setHdri(hdrTex: THREE.DataTexture | null): void {
    this.hdriTex = hdrTex;
    this.hdriEnvRT?.dispose();
    this.hdriEnvRT = hdrTex ? this.pmrem.fromEquirectangular(hdrTex) : null;
    this.applyAtmosphere();
  }

  getWeather(): WeatherMode {
    return this.weather;
  }

  setQuality(q: QualityLevel): void {
    const size = q === 'high' ? 2048 : 1024;
    if (this.sunLight.shadow.mapSize.x !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  public setIndoorMode(indoor: boolean): void {
    this.indoorMode = indoor;
    if (indoor) {
      this.sunLight.visible = false;
      this.hemiLight.visible = false;
      this.skyMesh.visible = false;
      this.cloudsGroup.visible = false;
      this.rainMesh.visible = false;
      this.scene.fog = null;
      this.scene.background = new THREE.Color('#0c0a09');
      this.scene.environmentIntensity = 0.12;
      this.gradeSunGlow = 0;
      this.gradeStorm = 0;
      return;
    }
    this.sunLight.visible = true;
    this.hemiLight.visible = true;
    this.scene.fog = this.fog;
    this.applyAtmosphere();
  }

  private applyAtmosphere(): void {
    if (this.indoorMode) return;
    const p = PRESETS[this.timeOfDay];
    const isRain = this.weather === 'rain';
    const stormAmt = isRain ? 0.85 : this.weather === 'breezy' ? 0.12 : 0;

    this.skyMat.uniforms.uZenith.value.copy(p.zenith);
    this.skyMat.uniforms.uHorizon.value.copy(p.horizon);
    this.skyMat.uniforms.uSunDir.value.copy(p.sunDir);
    this.skyMat.uniforms.uSunColor.value.copy(p.sunColor);
    this.skyMat.uniforms.uStarAlpha.value = p.starAlpha;
    this.skyMat.uniforms.uStorm.value = stormAmt;

    this.sunLight.color.copy(p.sunColor);
    this.sunLight.intensity = p.sunIntensity * (isRain ? 0.52 : 1.0);
    this.hemiLight.color.copy(p.hemiSky);
    this.hemiLight.groundColor.copy(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity * (isRain ? 0.78 : 1.0);

    const stormFog = new THREE.Color('#6b7a88');
    this.fog.color.copy(p.fogColor).lerp(stormFog, isRain ? 0.65 : 0);
    this.fog.density = p.fogDensity * (isRain ? 1.8 : 1.0);

    this.cloudMat.color.set(isRain ? '#697482' : this.timeOfDay === 'sunset' ? '#ffd5b8' : '#ffffff');
    this.cloudMat.opacity = this.timeOfDay === 'night' ? 0.25 : 0.78;
    this.rainMesh.visible = isRain;

    this.lanternIntensityFactor =
      this.timeOfDay === 'night'
        ? 2.2
        : this.timeOfDay === 'dusk'
          ? 1.75
          : this.timeOfDay === 'sunset'
            ? 1.4
            : isRain
              ? 1.25
              : 1.05;

    this.gradeWarmth = p.warmth * (isRain ? 0.3 : 1);
    this.gradeNight = p.nightMix;
    this.gradeStorm = stormAmt;
    this.gradeSunGlow = isRain
      ? 0
      : this.timeOfDay === 'day'
        ? 0.22
        : this.timeOfDay === 'sunset'
          ? 0.34
          : 0;

    if (this.hdriEnvRT && this.hdriTex && this.timeOfDay === 'day' && !isRain) {
      this.scene.environment = this.hdriEnvRT.texture;
      this.scene.environmentIntensity = 0.85;
      this.scene.background = this.hdriTex;
      this.scene.backgroundBlurriness = 0.03;
      this.skyMesh.visible = false;
      this.cloudsGroup.visible = false;
    } else {
      this.scene.background = null;
      this.skyMesh.visible = true;
      this.cloudsGroup.visible = true;
      const tempScene = new THREE.Scene();
      const skyClone = new THREE.Mesh(this.skyMesh.geometry, this.skyMat);
      tempScene.add(skyClone);
      this.envRT?.dispose();
      this.envRT = this.pmrem.fromScene(tempScene, 0.04);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = this.timeOfDay === 'night' ? 0.42 : 0.68;
    }
  }

  update(dt: number, elapsed: number, focusX: number, focusZ: number): void {
    this.skyMat.uniforms.uTime.value = elapsed;
    this.skyMesh.position.set(focusX, 0, focusZ);

    const p = PRESETS[this.timeOfDay];
    this.sunLight.position.set(
      focusX + p.sunDir.x * 85,
      p.sunDir.y * 85,
      focusZ + p.sunDir.z * 85
    );
    this.sunLight.target.position.set(focusX, 0, focusZ);
    this.sunLight.target.updateMatrixWorld();

    const cloudSpeed = this.weather === 'breezy' ? 2.1 : this.weather === 'rain' ? 2.8 : 0.75;
    for (let i = 0; i < this.cloudsGroup.children.length; i++) {
      const c = this.cloudsGroup.children[i];
      c.position.x += cloudSpeed * dt;
      if (c.position.x > 160) c.position.x = -160;
    }

    if (this.rainMesh.visible) {
      for (let i = 0; i < this.rainDrops.length; i++) {
        const drop = this.rainDrops[i];
        drop.y -= drop.speed * dt;
        drop.x -= 3.2 * dt;
        if (drop.y < -1) {
          drop.y = 26 + Math.random() * 4;
          drop.x = (Math.random() - 0.5) * 56;
          drop.z = (Math.random() - 0.5) * 56;
        }
        this.dummy.position.set(focusX + drop.x, drop.y, focusZ + drop.z);
        this.dummy.rotation.set(0, 0, 0.14);
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.envRT?.dispose();
    this.pmrem.dispose();
  }
}
