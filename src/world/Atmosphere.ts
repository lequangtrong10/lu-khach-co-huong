import * as THREE from 'three';
import type { CalendarWeatherState, TimeOfDayState, Vec3 } from '../types';

interface PaletteStop {
  hour: number;
  zenith: THREE.Color;
  mid: THREE.Color;
  horizon: THREE.Color;
  fog: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  moonIntensity: number;
  starAlpha: number;
  cloudTint: THREE.Color;
  nightFactor: number;
}

const PALETTE_STOPS: PaletteStop[] = [
  {
    hour: 0.0,
    zenith: new THREE.Color('#091326'),
    mid: new THREE.Color('#132544'),
    horizon: new THREE.Color('#213654'),
    fog: new THREE.Color('#182a45'),
    fogDensity: 0.0028,
    sunColor: new THREE.Color('#ffbe88'),
    sunIntensity: 0.0,
    hemiSky: new THREE.Color('#4a6696'),
    hemiGround: new THREE.Color('#2c3645'),
    hemiIntensity: 0.36,
    moonIntensity: 0.95,
    starAlpha: 0.95,
    cloudTint: new THREE.Color('#2d4060'),
    nightFactor: 1.0,
  },
  {
    hour: 5.0,
    zenith: new THREE.Color('#1e2d56'),
    mid: new THREE.Color('#4e476e'),
    horizon: new THREE.Color('#cf8a72'),
    fog: new THREE.Color('#8e6e72'),
    fogDensity: 0.0027,
    sunColor: new THREE.Color('#ffa870'),
    sunIntensity: 0.55,
    hemiSky: new THREE.Color('#897ea0'),
    hemiGround: new THREE.Color('#3b332f'),
    hemiIntensity: 0.42,
    moonIntensity: 0.35,
    starAlpha: 0.45,
    cloudTint: new THREE.Color('#d89a86'),
    nightFactor: 0.65,
  },
  {
    hour: 6.8,
    zenith: new THREE.Color('#4778ad'),
    mid: new THREE.Color('#89b1cc'),
    horizon: new THREE.Color('#f7cea1'),
    fog: new THREE.Color('#ebd2b8'),
    fogDensity: 0.0024,
    sunColor: new THREE.Color('#ffd39b'),
    sunIntensity: 2.15,
    hemiSky: new THREE.Color('#ffd9b8'),
    hemiGround: new THREE.Color('#6b5a42'),
    hemiIntensity: 0.65,
    moonIntensity: 0.0,
    starAlpha: 0.0,
    cloudTint: new THREE.Color('#ffead4'),
    nightFactor: 0.15,
  },
  {
    hour: 10.0,
    zenith: new THREE.Color('#4a8ec6'),
    mid: new THREE.Color('#8ec3e2'),
    horizon: new THREE.Color('#e6eedf'),
    fog: new THREE.Color('#dce8df'),
    fogDensity: 0.0020,
    sunColor: new THREE.Color('#fff1d4'),
    sunIntensity: 2.65,
    hemiSky: new THREE.Color('#cbe6ff'),
    hemiGround: new THREE.Color('#918264'),
    hemiIntensity: 0.86,
    moonIntensity: 0.0,
    starAlpha: 0.0,
    cloudTint: new THREE.Color('#fffdf7'),
    nightFactor: 0.0,
  },
  {
    hour: 14.5,
    zenith: new THREE.Color('#4c8ec2'),
    mid: new THREE.Color('#95c6de'),
    horizon: new THREE.Color('#f0ead5'),
    fog: new THREE.Color('#e2e4d5'),
    fogDensity: 0.0021,
    sunColor: new THREE.Color('#ffe9c2'),
    sunIntensity: 2.55,
    hemiSky: new THREE.Color('#cce4ff'),
    hemiGround: new THREE.Color('#988662'),
    hemiIntensity: 0.84,
    moonIntensity: 0.0,
    starAlpha: 0.0,
    cloudTint: new THREE.Color('#fff9ee'),
    nightFactor: 0.0,
  },
  {
    hour: 17.5,
    zenith: new THREE.Color('#465a8e'),
    mid: new THREE.Color('#ad7a74'),
    horizon: new THREE.Color('#f4a96e'),
    fog: new THREE.Color('#d9a47e'),
    fogDensity: 0.0024,
    sunColor: new THREE.Color('#ffb26b'),
    sunIntensity: 2.1,
    hemiSky: new THREE.Color('#f2b48a'),
    hemiGround: new THREE.Color('#7c5f48'),
    hemiIntensity: 0.68,
    moonIntensity: 0.0,
    starAlpha: 0.1,
    cloudTint: new THREE.Color('#ffd1a3'),
    nightFactor: 0.25,
  },
  {
    hour: 19.2,
    zenith: new THREE.Color('#182447'),
    mid: new THREE.Color('#3e3e66'),
    horizon: new THREE.Color('#c27163'),
    fog: new THREE.Color('#584b62'),
    fogDensity: 0.0027,
    sunColor: new THREE.Color('#ff8f5c'),
    sunIntensity: 0.35,
    hemiSky: new THREE.Color('#6671a0'),
    hemiGround: new THREE.Color('#2d272c'),
    hemiIntensity: 0.38,
    moonIntensity: 0.48,
    starAlpha: 0.65,
    cloudTint: new THREE.Color('#9e7482'),
    nightFactor: 0.78,
  },
  {
    hour: 21.0,
    zenith: new THREE.Color('#0a152a'),
    mid: new THREE.Color('#162848'),
    horizon: new THREE.Color('#233856'),
    fog: new THREE.Color('#182a45'),
    fogDensity: 0.0028,
    sunColor: new THREE.Color('#ffbe88'),
    sunIntensity: 0.0,
    hemiSky: new THREE.Color('#4a6696'),
    hemiGround: new THREE.Color('#2c3645'),
    hemiIntensity: 0.36,
    moonIntensity: 0.95,
    starAlpha: 0.95,
    cloudTint: new THREE.Color('#2d4060'),
    nightFactor: 1.0,
  },
  {
    hour: 24.0,
    zenith: new THREE.Color('#091326'),
    mid: new THREE.Color('#132544'),
    horizon: new THREE.Color('#213654'),
    fog: new THREE.Color('#182a45'),
    fogDensity: 0.0028,
    sunColor: new THREE.Color('#ffbe88'),
    sunIntensity: 0.0,
    hemiSky: new THREE.Color('#4a6696'),
    hemiGround: new THREE.Color('#2c3645'),
    hemiIntensity: 0.36,
    moonIntensity: 0.95,
    starAlpha: 0.95,
    cloudTint: new THREE.Color('#2d4060'),
    nightFactor: 1.0,
  },
];

interface CloudItem {
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  speed: number;
  baseScale: number;
}

interface ButterflyItem {
  mesh: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  centerX: number;
  centerY: number;
  centerZ: number;
  radius: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

const RAIN_STREAK_COUNT = 1200;
const RAIN_BOX_XZ = 46;
const RAIN_BOX_Y = 24;
const TET_PETAL_COUNT = 160;

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSoftDotTexture(inner: string, mid: string): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.42, mid);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class AtmosphereManager {
  private readonly scene: THREE.Scene;
  private readonly fog: THREE.FogExp2;
  private readonly skyMesh: THREE.Mesh;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly cloudGroup = new THREE.Group();
  private readonly cloudMaterial: THREE.MeshStandardMaterial;
  private readonly clouds: CloudItem[] = [];
  private readonly butterflyGroup = new THREE.Group();
  private readonly butterflies: ButterflyItem[] = [];
  private readonly butterflyMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly fireflies: THREE.Points;
  private readonly fireflyMaterial: THREE.ShaderMaterial;
  private readonly pollen: THREE.Points;
  private readonly pollenMaterial: THREE.PointsMaterial;

  // Expansion 3.0: 3D Rain streaks & Tết drifting flower petals
  private readonly rainLines: THREE.LineSegments;
  private readonly rainMaterial: THREE.LineBasicMaterial;
  private readonly rainOffsets: Float32Array;
  private readonly rainSpeeds: Float32Array;
  private rainFactor = 0;

  private readonly tetPetals: THREE.Points;
  private readonly tetPetalMaterial: THREE.PointsMaterial;
  private readonly tetPetalOffsets: Float32Array;
  private readonly tetPetalSeeds: Float32Array;
  private tetFactor = 0;

  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpMoonDir = new THREE.Vector3();
  private readonly tmpColorA = new THREE.Color();
  private readonly rainFogTint = new THREE.Color('#7d9098');
  private readonly harvestTint = new THREE.Color('#f4d898');
  private nightFactor = 0;

  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    // Gentler FogExp2 for sweeping 1200m × 1200m Thiên Lý Việt Nam vistas
    this.fog = new THREE.FogExp2('#dce8df', 0.0020);
    scene.fog = this.fog;

    this.hemiLight = new THREE.HemisphereLight('#cbe6ff', '#918264', 0.86);
    scene.add(this.hemiLight);

    // Single shadow-casting directional sun
    this.sunLight = new THREE.DirectionalLight('#fff1d4', 2.65);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    const sc = this.sunLight.shadow.camera;
    sc.near = 10;
    sc.far = 260;
    sc.left = -64;
    sc.right = 64;
    sc.top = 64;
    sc.bottom = -64;
    sc.updateProjectionMatrix();
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.moonLight = new THREE.DirectionalLight('#a8c4ff', 0.0);
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);

    // Sky dome radius 860 (matches camera.far >= 1200!)
    const skyGeo = new THREE.SphereGeometry(860, 32, 20);
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#4a8ec6') },
        uMid: { value: new THREE.Color('#8ec3e2') },
        uHorizon: { value: new THREE.Color('#e6eedf') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
        uMoonDir: { value: new THREE.Vector3(-0.4, -0.7, -0.5).normalize() },
        uSunColor: { value: new THREE.Color('#fff2d2') },
        uSunAlpha: { value: 1.0 },
        uStarAlpha: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;
        uniform vec3 uSunColor;
        uniform float uSunAlpha;
        uniform float uStarAlpha;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, -0.15, 1.0);
          float t1 = smoothstep(0.0, 0.36, h);
          float t2 = smoothstep(0.28, 0.92, h);
          vec3 sky = mix(uHorizon, uMid, t1);
          sky = mix(sky, uZenith, t2);

          if (dir.y < 0.0) {
            sky = mix(uHorizon, uMid * 0.78, clamp(-dir.y * 2.0, 0.0, 1.0));
          }

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunHalo = pow(sunDot, 16.0) * 0.28 + pow(sunDot, 180.0) * 0.7;
          float sunDisc = smoothstep(0.9985, 0.9994, sunDot);
          sky += uSunColor * (sunHalo + sunDisc * 1.4) * uSunAlpha * smoothstep(-0.08, 0.08, uSunDir.y);

          float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
          float moonHalo = pow(moonDot, 28.0) * 0.2;
          float moonDisc = smoothstep(0.9986, 0.9993, moonDot);
          float moonMask = smoothstep(-0.05, 0.12, dir.y) * uStarAlpha;
          sky += vec3(0.78, 0.87, 1.0) * (moonHalo + moonDisc * 1.05) * moonMask;

          if (uStarAlpha > 0.01 && dir.y > 0.04) {
            vec3 cell = floor(dir * 210.0);
            float rnd = hash31(cell);
            if (rnd > 0.9945) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + rnd * 120.0);
              float starBright = smoothstep(0.9945, 0.9998, rnd) * twinkle;
              float elevFade = smoothstep(0.04, 0.25, dir.y);
              sky += vec3(0.96, 0.97, 1.0) * starBright * uStarAlpha * elevFade * 1.15;
            }
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
    this.skyMesh.renderOrder = -10;
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);
    this.disposables.push(skyGeo, this.skyMaterial);

    this.cloudMaterial = new THREE.MeshStandardMaterial({
      color: '#fffdf7',
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      fog: true,
    });
    this.disposables.push(this.cloudMaterial);
    this.buildClouds();
    scene.add(this.cloudGroup);

    this.buildButterflies();
    scene.add(this.butterflyGroup);

    const ff = this.buildFireflies();
    this.fireflies = ff.points;
    this.fireflyMaterial = ff.material;
    scene.add(this.fireflies);

    const pl = this.buildPollen();
    this.pollen = pl.points;
    this.pollenMaterial = pl.material;
    scene.add(this.pollen);

    // 3D Rain streaks (LineSegments around player)
    const rain = this.buildRainStreaks();
    this.rainLines = rain.lines;
    this.rainMaterial = rain.material;
    this.rainOffsets = rain.offsets;
    this.rainSpeeds = rain.speeds;
    scene.add(this.rainLines);

    // Tết drifting apricot (hoa mai) & peach (hoa đào) petals
    const tet = this.buildTetPetals();
    this.tetPetals = tet.points;
    this.tetPetalMaterial = tet.material;
    this.tetPetalOffsets = tet.offsets;
    this.tetPetalSeeds = tet.seeds;
    scene.add(this.tetPetals);
  }

  private buildClouds(): void {
    const rng = seeded(771);
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    this.disposables.push(puffGeo);

    for (let i = 0; i < 36; i++) {
      const group = new THREE.Group();
      const puffs = 3 + Math.floor(rng() * 3);
      for (let p = 0; p < puffs; p++) {
        const mesh = new THREE.Mesh(puffGeo, this.cloudMaterial);
        const sx = 8 + rng() * 8;
        const sy = 3.0 + rng() * 2.2;
        const sz = 6 + rng() * 6;
        mesh.scale.set(sx, sy, sz);
        mesh.position.set(
          (p - (puffs - 1) * 0.5) * 8.5 + (rng() - 0.5) * 3.0,
          (rng() - 0.5) * 2.0,
          (rng() - 0.5) * 5.0,
        );
        group.add(mesh);
      }

      const x = (rng() - 0.5) * 1080;
      const y = 92 + rng() * 58;
      const z = (rng() - 0.5) * 1080;
      const baseScale = 0.9 + rng() * 0.85;
      group.position.set(x, y, z);
      group.scale.setScalar(baseScale);
      this.cloudGroup.add(group);
      this.clouds.push({
        group,
        x,
        y,
        z,
        speed: 1.6 + rng() * 2.4,
        baseScale,
      });
    }
  }

  private buildButterflies(): void {
    const rng = seeded(882);
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.quadraticCurveTo(0.055, 0.085, 0.115, 0.06);
    wingShape.quadraticCurveTo(0.13, 0.015, 0.065, -0.005);
    wingShape.quadraticCurveTo(0.095, -0.045, 0.055, -0.075);
    wingShape.quadraticCurveTo(0.015, -0.06, 0, 0);
    const wingGeo = new THREE.ShapeGeometry(wingShape, 5);
    wingGeo.rotateX(-Math.PI / 2);
    this.disposables.push(wingGeo);

    const bodyGeo = new THREE.CylinderGeometry(0.01, 0.008, 0.09, 4);
    bodyGeo.rotateX(Math.PI / 2);
    const bodyMat = new THREE.MeshBasicMaterial({ color: '#3b3026' });
    this.disposables.push(bodyGeo, bodyMat);

    const palette = ['#ffd464', '#f7f3e3', '#f5a673', '#9be2f5', '#f7bfd6'];
    const zones = [
      { x: 0, y: 5.5, z: -240, r: 22 }, // lang_an_yen
      { x: -140, y: 16.0, z: -185, r: 28 }, // doi_lua_vang
      { x: -180, y: 9.8, z: -305, r: 24 }, // rung_truc_suong
      { x: -200, y: 19.2, z: -15, r: 26 }, // vuon_dao
      { x: -95, y: 8.6, z: 70, r: 24 }, // nha_ruong_co
      { x: 48, y: 4.5, z: 85, r: 20 }, // song_huong_ben_thuyen
      { x: -95, y: 5.0, z: 285, r: 26 }, // lang_nha_la
      { x: 75, y: 4.4, z: 290, r: 22 }, // cho_noi_mien_tay
    ];

    for (let i = 0; i < 32; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      });
      this.butterflyMaterials.push(mat);
      this.disposables.push(mat);

      const zone = zones[i % zones.length];
      const group = new THREE.Group();
      const leftWing = new THREE.Mesh(wingGeo, mat);
      const rightWing = new THREE.Mesh(wingGeo, mat);
      rightWing.scale.x = -1;
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      group.add(body, leftWing, rightWing);
      group.scale.setScalar(0.75 + rng() * 0.45);
      this.butterflyGroup.add(group);

      this.butterflies.push({
        mesh: group,
        leftWing,
        rightWing,
        centerX: zone.x + (rng() - 0.5) * zone.r,
        centerY: zone.y + rng() * 2.2,
        centerZ: zone.z + (rng() - 0.5) * zone.r,
        radius: 3 + rng() * 6,
        speed: 0.55 + rng() * 0.65,
        phase: rng() * Math.PI * 2,
        flapSpeed: 12 + rng() * 7,
      });
    }
  }

  private buildFireflies(): { points: THREE.Points; material: THREE.ShaderMaterial } {
    const rng = seeded(993);
    const count = 280;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    const anchors = [
      { x: 0, y: 5.5, z: -240, spread: 30 }, // lang_an_yen
      { x: -55, y: 6.2, z: -265, spread: 24 }, // dinh_lang_co
      { x: 62, y: 3.5, z: -255, spread: 24 }, // cau_da_reu
      { x: 115, y: 3.2, z: -315, spread: 26 }, // ben_do_chieu
      { x: -180, y: 9.8, z: -305, spread: 36 }, // rung_truc_suong
      { x: -255, y: 12.2, z: -280, spread: 26 }, // mieu_co_suong_mu
      { x: 190, y: 26.5, z: -100, spread: 24 }, // chua_co_dinh_may
      { x: -200, y: 19.0, z: -15, spread: 28 }, // vuon_dao
      { x: -95, y: 8.2, z: 70, spread: 26 }, // nha_ruong_co
      { x: 48, y: 3.6, z: 85, spread: 26 }, // song_huong_ben_thuyen
      { x: 205, y: 5.2, z: 120, spread: 28 }, // thuong_cang_hoi_an
      { x: -25, y: 6.8, z: 155, spread: 24 }, // quan_tro_dem_mua
      { x: 75, y: 3.4, z: 290, spread: 28 }, // cho_noi_mien_tay
      { x: -95, y: 4.5, z: 285, spread: 28 }, // lang_nha_la
    ];

    for (let i = 0; i < count; i++) {
      const a = anchors[i % anchors.length];
      positions[i * 3] = a.x + (rng() - 0.5) * a.spread * 2;
      positions[i * 3 + 1] = a.y + (rng() - 0.35) * 4.2;
      positions[i * 3 + 2] = a.z + (rng() - 0.5) * a.spread * 2;
      seeds[i] = rng() * 100.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.45 + aSeed) * 1.4;
          p.y += sin(uTime * 0.72 + aSeed * 1.3) * 0.75;
          p.z += cos(uTime * 0.39 + aSeed * 0.7) * 1.4;
          vTwinkle = 0.45 + 0.55 * sin(uTime * 2.1 + aSeed * 3.1);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(160.0 / max(-mv.z, 4.0), 3.0, 14.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.0, d);
          glow = glow * glow;
          vec3 col = mix(vec3(0.75, 0.96, 0.42), vec3(1.0, 0.9, 0.52), glow);
          gl_FragColor = vec4(col, glow * vTwinkle * uOpacity);
        }
      `,
    });

    this.disposables.push(geo, material);
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    return { points, material };
  }

  private buildPollen(): { points: THREE.Points; material: THREE.PointsMaterial } {
    const rng = seeded(1041);
    const count = 80;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rng() - 0.5) * 44;
      positions[i * 3 + 1] = rng() * 12;
      positions[i * 3 + 2] = (rng() - 0.5) * 44;
    }

    const pollenTex = makeSoftDotTexture(
      'rgba(255, 250, 224, 1)',
      'rgba(255, 240, 188, 0.72)',
    );
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: '#fff6d8',
      map: pollenTex,
      size: 0.28,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(geo, pollenTex, material);
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    return { points, material };
  }

  private buildRainStreaks(): {
    lines: THREE.LineSegments;
    material: THREE.LineBasicMaterial;
    offsets: Float32Array;
    speeds: Float32Array;
  } {
    const rng = seeded(2210);
    const offsets = new Float32Array(RAIN_STREAK_COUNT * 3);
    const speeds = new Float32Array(RAIN_STREAK_COUNT);
    const positions = new Float32Array(RAIN_STREAK_COUNT * 6);

    for (let i = 0; i < RAIN_STREAK_COUNT; i++) {
      const ox = (rng() - 0.5) * RAIN_BOX_XZ;
      const oy = rng() * RAIN_BOX_Y;
      const oz = (rng() - 0.5) * RAIN_BOX_XZ;
      offsets[i * 3] = ox;
      offsets[i * 3 + 1] = oy;
      offsets[i * 3 + 2] = oz;
      speeds[i] = 17 + rng() * 11;
      positions[i * 6] = ox;
      positions[i * 6 + 1] = oy;
      positions[i * 6 + 2] = oz;
      positions[i * 6 + 3] = ox + 0.14;
      positions[i * 6 + 4] = oy - 1.15;
      positions[i * 6 + 5] = oz + 0.08;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({
      color: '#c9e0ee',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.disposables.push(geo, material);

    const lines = new THREE.LineSegments(geo, material);
    lines.name = 'weather_rain_streaks';
    lines.frustumCulled = false;
    lines.visible = false;
    return { lines, material, offsets, speeds };
  }

  private buildTetPetals(): {
    points: THREE.Points;
    material: THREE.PointsMaterial;
    offsets: Float32Array;
    seeds: Float32Array;
  } {
    const rng = seeded(3301);
    const offsets = new Float32Array(TET_PETAL_COUNT * 3);
    const positions = new Float32Array(TET_PETAL_COUNT * 3);
    const colors = new Float32Array(TET_PETAL_COUNT * 3);
    const seeds = new Float32Array(TET_PETAL_COUNT);

    const mai = new THREE.Color('#ffd84d'); // golden apricot blossom
    const dao = new THREE.Color('#ffacc7'); // pink peach blossom

    for (let i = 0; i < TET_PETAL_COUNT; i++) {
      const ox = (rng() - 0.5) * 42;
      const oy = rng() * 14;
      const oz = (rng() - 0.5) * 42;
      offsets[i * 3] = ox;
      offsets[i * 3 + 1] = oy;
      offsets[i * 3 + 2] = oz;
      positions[i * 3] = ox;
      positions[i * 3 + 1] = oy;
      positions[i * 3 + 2] = oz;
      seeds[i] = rng() * 100;

      const col = i % 2 === 0 ? mai : dao;
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const petalTex = makeSoftDotTexture(
      'rgba(255, 252, 244, 1)',
      'rgba(255, 224, 210, 0.85)',
    );
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      map: petalTex,
      vertexColors: true,
      size: 0.42,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.disposables.push(geo, petalTex, material);

    const points = new THREE.Points(geo, material);
    points.name = 'festival_tet_petals';
    points.frustumCulled = false;
    points.visible = false;
    return { points, material, offsets, seeds };
  }

  private samplePalette(hour: number): {
    a: PaletteStop;
    b: PaletteStop;
    t: number;
  } {
    const h = ((hour % 24) + 24) % 24;
    let a = PALETTE_STOPS[0];
    let b = PALETTE_STOPS[PALETTE_STOPS.length - 1];
    for (let i = 0; i < PALETTE_STOPS.length - 1; i++) {
      if (h >= PALETTE_STOPS[i].hour && h <= PALETTE_STOPS[i + 1].hour) {
        a = PALETTE_STOPS[i];
        b = PALETTE_STOPS[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, b.hour - a.hour);
    const rawT = Math.max(0, Math.min(1, (h - a.hour) / span));
    const t = rawT * rawT * (3 - 2 * rawT);
    return { a, b, t };
  }

  update(
    dt: number,
    elapsedSec: number,
    playerPos: Vec3,
    timeState: TimeOfDayState,
    calendarWeather?: CalendarWeatherState,
    isSheltered = false,
  ): void {
    const { a, b, t } = this.samplePalette(timeState.hour);
    const lerpNum = (x: number, y: number) => x + (y - x) * t;

    const weather = calendarWeather?.weather ?? 'sunny';
    const isRainy = weather === 'rain' || weather === 'flood';
    const targetRain = isRainy
      ? Math.max(0.45, calendarWeather?.rainIntensity ?? (weather === 'flood' ? 0.92 : 0.68))
      : 0;
    const shelterFade = isSheltered ? 0.14 : 1.0;
    this.rainFactor += (targetRain - this.rainFactor) * Math.min(1, dt * 3.0);

    const isHarvest = weather === 'harvest';
    const isTet = calendarWeather?.festival === 'tet';
    this.tetFactor += ((isTet ? 1 : 0) - this.tetFactor) * Math.min(1, dt * 2.5);

    // Sky gradient uniforms (overcast blend during rain/flood)
    this.skyMaterial.uniforms.uZenith.value
      .copy(a.zenith)
      .lerp(b.zenith, t)
      .lerp(this.rainFogTint, this.rainFactor * 0.42);
    this.skyMaterial.uniforms.uMid.value
      .copy(a.mid)
      .lerp(b.mid, t)
      .lerp(this.rainFogTint, this.rainFactor * 0.46);
    this.skyMaterial.uniforms.uHorizon.value
      .copy(a.horizon)
      .lerp(b.horizon, t)
      .lerp(this.rainFogTint, this.rainFactor * 0.48);
    if (isHarvest) {
      this.skyMaterial.uniforms.uHorizon.value.lerp(this.harvestTint, 0.22);
    }
    this.skyMaterial.uniforms.uStarAlpha.value =
      lerpNum(a.starAlpha, b.starAlpha) * (1 - this.rainFactor * 0.72);
    this.skyMaterial.uniforms.uTime.value = elapsedSec;

    this.skyMesh.position.set(playerPos.x, playerPos.y, playerPos.z);

    // Sun orbital arc
    const sunAngle = ((timeState.hour - 6) / 12) * Math.PI;
    const sunElev = Math.sin(sunAngle);
    const sunAz = Math.cos(sunAngle);
    this.tmpDir.set(sunAz * 0.85, Math.max(-0.35, sunElev * 0.92), 0.36).normalize();
    this.tmpMoonDir.set(-this.tmpDir.x * 0.8, Math.max(0.22, -sunElev * 0.82), -0.34).normalize();

    this.skyMaterial.uniforms.uSunDir.value.copy(this.tmpDir);
    this.skyMaterial.uniforms.uMoonDir.value.copy(this.tmpMoonDir);

    const sunColor = this.tmpColorA.copy(a.sunColor).lerp(b.sunColor, t);
    if (isHarvest) sunColor.lerp(this.harvestTint, 0.2);
    this.skyMaterial.uniforms.uSunColor.value.copy(sunColor);
    const sunIntensity =
      lerpNum(a.sunIntensity, b.sunIntensity) * (1 - this.rainFactor * 0.48);
    this.skyMaterial.uniforms.uSunAlpha.value = Math.min(1, sunIntensity * 0.55);

    const snap = 2.0;
    const targetX = Math.round(playerPos.x / snap) * snap;
    const targetY = playerPos.y;
    const targetZ = Math.round(playerPos.z / snap) * snap;

    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = sunIntensity;
    this.sunLight.target.position.set(targetX, targetY, targetZ);
    this.sunLight.position.set(
      targetX + this.tmpDir.x * 105,
      targetY + Math.max(14, this.tmpDir.y * 105),
      targetZ + this.tmpDir.z * 105,
    );

    this.moonLight.intensity = lerpNum(a.moonIntensity, b.moonIntensity) * (1 - this.rainFactor * 0.35);
    this.moonLight.target.position.set(targetX, targetY, targetZ);
    this.moonLight.position.set(
      targetX + this.tmpMoonDir.x * 90,
      targetY + this.tmpMoonDir.y * 90,
      targetZ + this.tmpMoonDir.z * 90,
    );

    this.hemiLight.color.copy(a.hemiSky).lerp(b.hemiSky, t).lerp(this.rainFogTint, this.rainFactor * 0.32);
    this.hemiLight.groundColor.copy(a.hemiGround).lerp(b.hemiGround, t);
    this.hemiLight.intensity = lerpNum(a.hemiIntensity, b.hemiIntensity);

    // Grand horizon fog with overcast rain thickness boost
    this.fog.color.copy(a.fog).lerp(b.fog, t).lerp(this.rainFogTint, this.rainFactor * 0.42);
    if (isHarvest) this.fog.color.lerp(this.harvestTint, 0.16);
    this.fog.density = lerpNum(a.fogDensity, b.fogDensity) + this.rainFactor * 0.0014;
    this.scene.background = this.fog.color;

    this.nightFactor = lerpNum(a.nightFactor, b.nightFactor);

    // Clouds drift wider across 1200m
    this.cloudMaterial.color.copy(a.cloudTint).lerp(b.cloudTint, t).lerp(this.rainFogTint, this.rainFactor * 0.48);
    this.cloudMaterial.opacity = 0.84 - this.nightFactor * 0.34 + this.rainFactor * 0.12;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x += c.speed * (1 + this.rainFactor * 0.6) * dt;
      if (c.x > 540) c.x = -540;
      c.group.position.x = c.x;
      c.group.position.y = c.y + Math.sin(elapsedSec * 0.14 + i) * 0.9;
    }

    // Butterflies fade during night or heavy rain
    const bAlpha = Math.max(0, (1 - this.nightFactor * 1.45) * (1 - this.rainFactor * 1.1));
    this.butterflyGroup.visible = bAlpha > 0.03;
    if (this.butterflyGroup.visible) {
      for (const m of this.butterflyMaterials) {
        m.opacity = bAlpha * 0.78;
      }
      for (let i = 0; i < this.butterflies.length; i++) {
        const bf = this.butterflies[i];
        const ang = elapsedSec * bf.speed + bf.phase;
        const nx = bf.centerX + Math.cos(ang) * bf.radius;
        const nz = bf.centerZ + Math.sin(ang * 1.3) * bf.radius * 0.72;
        const ny = bf.centerY + Math.sin(elapsedSec * 1.8 + bf.phase) * 0.8;
        bf.mesh.rotation.y = Math.atan2(nx - bf.mesh.position.x, nz - bf.mesh.position.z);
        bf.mesh.position.set(nx, ny, nz);
        const flap = Math.sin(elapsedSec * bf.flapSpeed + bf.phase) * 0.95;
        bf.leftWing.rotation.z = flap;
        bf.rightWing.rotation.z = -flap;
      }
    }

    // Fireflies emerge gently at dusk/night
    this.fireflyMaterial.uniforms.uTime.value = elapsedSec;
    const ffOpacity = Math.max(0, Math.min(1, (this.nightFactor - 0.18) / 0.55));
    this.fireflyMaterial.uniforms.uOpacity.value = ffOpacity;
    this.fireflies.visible = ffOpacity > 0.02;

    // Drifting sunlit pollen around player
    this.pollen.position.set(
      playerPos.x + Math.sin(elapsedSec * 0.12) * 2,
      playerPos.y + 0.5 + Math.sin(elapsedSec * 0.25) * 0.4,
      playerPos.z + Math.cos(elapsedSec * 0.1) * 2,
    );
    this.pollenMaterial.opacity = Math.max(0, (1 - this.nightFactor) * (1 - this.rainFactor) * 0.42);

    // 3D Rain streaks (softly fade inside sheltered interiors!)
    const rainVisualAlpha = this.rainFactor * shelterFade;
    this.rainLines.visible = rainVisualAlpha > 0.02;
    if (this.rainLines.visible) {
      this.rainMaterial.opacity = Math.min(0.62, rainVisualAlpha * 0.56);
      const posAttr = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const streakLen = 1.05 + this.rainFactor * 0.55;
      for (let i = 0; i < RAIN_STREAK_COUNT; i++) {
        let oy = this.rainOffsets[i * 3 + 1] - this.rainSpeeds[i] * dt;
        if (oy < -2.0) oy += RAIN_BOX_Y;
        this.rainOffsets[i * 3 + 1] = oy;

        const wx = playerPos.x + this.rainOffsets[i * 3];
        const wy = playerPos.y + oy;
        const wz = playerPos.z + this.rainOffsets[i * 3 + 2];

        arr[i * 6] = wx;
        arr[i * 6 + 1] = wy;
        arr[i * 6 + 2] = wz;
        arr[i * 6 + 3] = wx + 0.16;
        arr[i * 6 + 4] = wy - streakLen;
        arr[i * 6 + 5] = wz + 0.09;
      }
      posAttr.needsUpdate = true;
    }

    // Tết drifting apricot (hoa mai) & peach (hoa đào) petals around player
    this.tetPetals.visible = this.tetFactor > 0.02 && !isSheltered;
    if (this.tetPetals.visible) {
      this.tetPetalMaterial.opacity = this.tetFactor * 0.9;
      const posAttr = this.tetPetals.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < TET_PETAL_COUNT; i++) {
        const seed = this.tetPetalSeeds[i];
        const ox = this.tetPetalOffsets[i * 3];
        const oy = this.tetPetalOffsets[i * 3 + 1];
        const oz = this.tetPetalOffsets[i * 3 + 2];
        const fall = ((elapsedSec * 1.15 + seed) % 14);
        posAttr.setXYZ(
          i,
          playerPos.x + ox + Math.sin(elapsedSec * 0.85 + seed) * 2.4,
          playerPos.y + oy - fall + 10.0,
          playerPos.z + oz + Math.cos(elapsedSec * 0.72 + seed * 1.1) * 2.2,
        );
      }
      posAttr.needsUpdate = true;
    }
  }

  getNightFactor(): number {
    return this.nightFactor;
  }

  getRainFactor(): number {
    return this.rainFactor;
  }

  dispose(): void {
    this.scene.remove(this.skyMesh);
    this.scene.remove(this.cloudGroup);
    this.scene.remove(this.butterflyGroup);
    this.scene.remove(this.fireflies);
    this.scene.remove(this.pollen);
    this.scene.remove(this.rainLines);
    this.scene.remove(this.tetPetals);
    this.scene.remove(this.sunLight);
    this.scene.remove(this.sunLight.target);
    this.scene.remove(this.moonLight);
    this.scene.remove(this.moonLight.target);
    this.scene.remove(this.hemiLight);
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
