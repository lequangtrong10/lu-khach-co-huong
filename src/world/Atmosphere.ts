import * as THREE from 'three';
import type { TimeOfDayState, Vec3 } from '../types';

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
    fogDensity: 0.0038,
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
    fogDensity: 0.0039,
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
    fogDensity: 0.0034,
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
    zenith: new THREE.Color('#4d8ec4'),
    mid: new THREE.Color('#8ec3e2'),
    horizon: new THREE.Color('#e6eedf'),
    fog: new THREE.Color('#dce8df'),
    fogDensity: 0.0028,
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
    zenith: new THREE.Color('#4f8ec2'),
    mid: new THREE.Color('#95c6de'),
    horizon: new THREE.Color('#f0ead5'),
    fog: new THREE.Color('#e2e4d5'),
    fogDensity: 0.0029,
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
    fogDensity: 0.0034,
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
    fogDensity: 0.0038,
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
    fogDensity: 0.0038,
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
    fogDensity: 0.0038,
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

  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpMoonDir = new THREE.Vector3();
  private readonly tmpColorA = new THREE.Color();
  private nightFactor = 0;

  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;

    // Three.js r188 rendering setup
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    // Matching exponential fog (tuned for grand 800m × 800m valley sightlines)
    this.fog = new THREE.FogExp2('#dce8df', 0.0028);
    scene.fog = this.fog;

    // Hemisphere fill (kept gentle for Three.js r188 PBR reflection behavior)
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
    sc.far = 230;
    sc.left = -56;
    sc.right = 56;
    sc.top = 56;
    sc.bottom = -56;
    sc.updateProjectionMatrix();
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Soft cool moonlight (no shadows for FPS)
    this.moonLight = new THREE.DirectionalLight('#a8c4ff', 0.0);
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);

    // Sky dome shader with smooth time-of-day gradient, sun/moon discs, and twinkling stars
    const skyGeo = new THREE.SphereGeometry(580, 32, 20);
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#4d8ec4') },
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

          // Subtle lower horizon haze blending smoothly with fog
          if (dir.y < 0.0) {
            sky = mix(uHorizon, uMid * 0.78, clamp(-dir.y * 2.0, 0.0, 1.0));
          }

          // Sun halo & soft disc
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunHalo = pow(sunDot, 16.0) * 0.28 + pow(sunDot, 180.0) * 0.7;
          float sunDisc = smoothstep(0.9985, 0.9994, sunDot);
          sky += uSunColor * (sunHalo + sunDisc * 1.4) * uSunAlpha * smoothstep(-0.08, 0.08, uSunDir.y);

          // Moon disc & cool soft glow
          float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
          float moonHalo = pow(moonDot, 28.0) * 0.2;
          float moonDisc = smoothstep(0.9986, 0.9993, moonDot);
          float moonMask = smoothstep(-0.05, 0.12, dir.y) * uStarAlpha;
          sky += vec3(0.78, 0.87, 1.0) * (moonHalo + moonDisc * 1.05) * moonMask;

          // Twinkling crisp stars at dusk/night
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

    // Stylized soft floating clouds high over the valley
    this.cloudMaterial = new THREE.MeshStandardMaterial({
      color: '#fffdf7',
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      fog: true,
    });
    this.disposables.push(this.cloudMaterial);
    this.buildClouds();
    scene.add(this.cloudGroup);

    // Daytime fluttering butterflies around village, riverbanks, and rice paddies
    this.buildButterflies();
    scene.add(this.butterflyGroup);

    // Dusk/night glowing fireflies
    const ff = this.buildFireflies();
    this.fireflies = ff.points;
    this.fireflyMaterial = ff.material;
    scene.add(this.fireflies);

    // Subtle sunlit pollen motes during the day
    const pl = this.buildPollen();
    this.pollen = pl.points;
    this.pollenMaterial = pl.material;
    scene.add(this.pollen);
  }

  private buildClouds(): void {
    const rng = seeded(771);
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    this.disposables.push(puffGeo);

    for (let i = 0; i < 28; i++) {
      const group = new THREE.Group();
      const puffs = 3 + Math.floor(rng() * 3);
      for (let p = 0; p < puffs; p++) {
        const mesh = new THREE.Mesh(puffGeo, this.cloudMaterial);
        const sx = 6 + rng() * 6;
        const sy = 2.6 + rng() * 1.9;
        const sz = 5 + rng() * 4.5;
        mesh.scale.set(sx, sy, sz);
        mesh.position.set((p - (puffs - 1) * 0.5) * 6.5 + (rng() - 0.5) * 2.5, (rng() - 0.5) * 1.6, (rng() - 0.5) * 4);
        group.add(mesh);
      }

      const x = (rng() - 0.5) * 720;
      const y = 84 + rng() * 48;
      const z = (rng() - 0.5) * 720;
      const baseScale = 0.85 + rng() * 0.75;
      group.position.set(x, y, z);
      group.scale.setScalar(baseScale);
      this.cloudGroup.add(group);
      this.clouds.push({
        group,
        x,
        y,
        z,
        speed: 1.6 + rng() * 2.2,
        baseScale,
      });
    }
  }

  private buildButterflies(): void {
    const rng = seeded(882);
    // Delicate sculpted butterfly wing (upper + lower lobe, ~0.11m span — never a flat rectangle!)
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
      { x: 0, y: 5.5, z: 0, r: 22 },
      { x: -125, y: 16.5, z: 72, r: 28 },
      { x: 52, y: 4.5, z: -62, r: 16 },
      { x: -145, y: 9.2, z: -115, r: 22 },
      { x: -185, y: 19.2, z: 195, r: 24 },
      { x: 165, y: 5.4, z: -20, r: 18 },
    ];

    for (let i = 0; i < 24; i++) {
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
    const count = 190;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    const anchors = [
      { x: 0, y: 5.5, z: 0, spread: 28 },
      { x: 52, y: 3.5, z: -62, spread: 24 },
      { x: 100, y: 2.2, z: -112, spread: 26 },
      { x: -145, y: 9.2, z: -115, spread: 34 },
      { x: -125, y: 16.0, z: 72, spread: 32 },
      { x: 148, y: 26.5, z: 138, spread: 24 },
      { x: -25, y: 39.2, z: 225, spread: 22 },
      { x: 165, y: 5.4, z: -20, spread: 24 },
      { x: -222, y: 6.8, z: -18, spread: 24 },
      { x: -185, y: 19.0, z: 195, spread: 28 },
    ];

    for (let i = 0; i < count; i++) {
      const a = anchors[i % anchors.length];
      positions[i * 3] = a.x + (rng() - 0.5) * a.spread * 2;
      positions[i * 3 + 1] = a.y + (rng() - 0.35) * 4.0;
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

    // Soft circular radial canvas sprite (eliminates square hard-edged Points!)
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, 'rgba(255, 250, 224, 1)');
      grad.addColorStop(0.35, 'rgba(255, 240, 188, 0.72)');
      grad.addColorStop(1, 'rgba(255, 232, 160, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const pollenTex = new THREE.CanvasTexture(canvas);
    pollenTex.colorSpace = THREE.SRGBColorSpace;
    pollenTex.needsUpdate = true;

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

  update(dt: number, elapsedSec: number, playerPos: Vec3, timeState: TimeOfDayState): void {
    const { a, b, t } = this.samplePalette(timeState.hour);
    const lerpNum = (x: number, y: number) => x + (y - x) * t;

    // Sky gradient uniforms
    this.skyMaterial.uniforms.uZenith.value.copy(a.zenith).lerp(b.zenith, t);
    this.skyMaterial.uniforms.uMid.value.copy(a.mid).lerp(b.mid, t);
    this.skyMaterial.uniforms.uHorizon.value.copy(a.horizon).lerp(b.horizon, t);
    this.skyMaterial.uniforms.uStarAlpha.value = lerpNum(a.starAlpha, b.starAlpha);
    this.skyMaterial.uniforms.uTime.value = elapsedSec;

    // Keep sky dome centered on player so horizon never clips
    this.skyMesh.position.set(playerPos.x, playerPos.y, playerPos.z);

    // Sun orbital arc (rises east at 6:00, zenith near 12:00, sets west at 18:00)
    const sunAngle = ((timeState.hour - 6) / 12) * Math.PI;
    const sunElev = Math.sin(sunAngle);
    const sunAz = Math.cos(sunAngle);
    this.tmpDir.set(sunAz * 0.85, Math.max(-0.35, sunElev * 0.92), 0.36).normalize();
    this.tmpMoonDir.set(-this.tmpDir.x * 0.8, Math.max(0.22, -sunElev * 0.82), -0.34).normalize();

    this.skyMaterial.uniforms.uSunDir.value.copy(this.tmpDir);
    this.skyMaterial.uniforms.uMoonDir.value.copy(this.tmpMoonDir);

    const sunColor = this.tmpColorA.copy(a.sunColor).lerp(b.sunColor, t);
    this.skyMaterial.uniforms.uSunColor.value.copy(sunColor);
    const sunIntensity = lerpNum(a.sunIntensity, b.sunIntensity);
    this.skyMaterial.uniforms.uSunAlpha.value = Math.min(1, sunIntensity * 0.55);

    // Snap directional shadow target to texel grid around player to avoid shimmer
    const snap = 2.0;
    const targetX = Math.round(playerPos.x / snap) * snap;
    const targetY = playerPos.y;
    const targetZ = Math.round(playerPos.z / snap) * snap;

    this.sunLight.color.copy(sunColor);
    this.sunLight.intensity = sunIntensity;
    this.sunLight.target.position.set(targetX, targetY, targetZ);
    this.sunLight.position.set(
      targetX + this.tmpDir.x * 95,
      targetY + Math.max(12, this.tmpDir.y * 95),
      targetZ + this.tmpDir.z * 95,
    );

    // Gentle moonlight
    this.moonLight.intensity = lerpNum(a.moonIntensity, b.moonIntensity);
    this.moonLight.target.position.set(targetX, targetY, targetZ);
    this.moonLight.position.set(
      targetX + this.tmpMoonDir.x * 80,
      targetY + this.tmpMoonDir.y * 80,
      targetZ + this.tmpMoonDir.z * 80,
    );

    // Gentle hemisphere fill
    this.hemiLight.color.copy(a.hemiSky).lerp(b.hemiSky, t);
    this.hemiLight.groundColor.copy(a.hemiGround).lerp(b.hemiGround, t);
    this.hemiLight.intensity = lerpNum(a.hemiIntensity, b.hemiIntensity);

    // Fog tint matching horizon haze
    this.fog.color.copy(a.fog).lerp(b.fog, t);
    this.fog.density = lerpNum(a.fogDensity, b.fogDensity);
    this.scene.background = this.fog.color;

    this.nightFactor = lerpNum(a.nightFactor, b.nightFactor);

    // Clouds drift and tint softly
    this.cloudMaterial.color.copy(a.cloudTint).lerp(b.cloudTint, t);
    this.cloudMaterial.opacity = 0.86 - this.nightFactor * 0.36;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x += c.speed * dt;
      if (c.x > 360) c.x = -360;
      c.group.position.x = c.x;
      c.group.position.y = c.y + Math.sin(elapsedSec * 0.14 + i) * 0.9;
    }

    // Butterflies fade away toward night
    const bAlpha = Math.max(0, 1 - this.nightFactor * 1.45);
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

    // Fireflies emerge gently at dusk & shine brightly at night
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
    this.pollenMaterial.opacity = Math.max(0, (1 - this.nightFactor) * 0.42);
  }

  getNightFactor(): number {
    return this.nightFactor;
  }

  dispose(): void {
    this.scene.remove(this.skyMesh);
    this.scene.remove(this.cloudGroup);
    this.scene.remove(this.butterflyGroup);
    this.scene.remove(this.fireflies);
    this.scene.remove(this.pollen);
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
