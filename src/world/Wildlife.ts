import * as THREE from 'three';
import type { GameEventBus } from '../state/EventBus';
import type { InteractableKind, Vec3 } from '../types';
import {
  WATER_LEVEL,
  getEffectiveWaterLevel,
  getRiverCenterX,
  getRiverDistance,
  getRiverWidth,
  getRoadDistance,
  getTerrainHeight,
} from './TerrainHeight';

export interface WildlifeDynamicCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
  tag: string;
}

export interface WildlifeInteractableAnchor {
  id: string;
  kind: InteractableKind;
  labelVi: string;
  subLabelVi?: string;
  position: Vec3;
  maxDist: number;
  available: boolean;
}

interface BirdItem {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  centerX: number;
  centerZ: number;
  altitude: number;
  orbitR: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

type BuffaloState = 'graze' | 'walk' | 'look_at_player';

interface BuffaloItem {
  id: string;
  group: THREE.Group;
  headGroup: THREE.Group;
  tailPivot: THREE.Group;
  legPivots: THREE.Group[]; // [FL, FR, BL, BR]
  shadowMeshes: THREE.Mesh[];
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  phase: number;
  state: BuffaloState;
  stateTimer: number;
  perceptionTimer: number;
  walkCycle: number;
  petTimer: number;
  headPitch: number;
  headYaw: number;
  castingShadow: boolean;
}

type ChickenState = 'peck' | 'wander' | 'flee' | 'flock_grain';

interface ChickenItem {
  group: THREE.Group;
  headGroup: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  radius: number;
  yaw: number;
  phase: number;
  state: ChickenState;
  stateTimer: number;
  startleCooldown: number;
  grainTarget: Vec3 | null;
  grainTimer: number;
}

interface DuckItem {
  group: THREE.Group;
  wakeMesh: THREE.Mesh;
  wakeMat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  zBase: number;
  xOffsetRatio: number;
  driftSpeed: number;
  phase: number;
  fleeVx: number;
  fleeVz: number;
  startleCooldown: number;
}

type StorkState = 'stand_peck' | 'takeoff' | 'soar_circle' | 'glide_land';

interface GroundedStorkItem {
  group: THREE.Group;
  neckPivot: THREE.Group;
  leftWingPivot: THREE.Group;
  rightWingPivot: THREE.Group;
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  yaw: number;
  phase: number;
  state: StorkState;
  stateTimer: number;
  orbitAngle: number;
  orbitRadius: number;
  targetAlt: number;
  startleCooldown: number;
}

interface GrainPatch {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
}

interface FishRippleItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  timer: number;
  period: number;
  phase: number;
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

function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + angleDiff(a, b) * Math.min(1, Math.max(0, t));
}

function makeGlowTex(innerHex: string, midHex: string): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.35, midHex);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeContactShadowTex(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(18, 22, 16, 0.55)');
    grad.addColorStop(0.55, 'rgba(18, 22, 16, 0.24)');
    grad.addColorStop(1, 'rgba(18, 22, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const CHICKEN_HUBS: ReadonlyArray<{ id: string; x: number; z: number; labelVi: string }> = [
  { id: 'rice_village_w', x: -4, z: -234, labelVi: 'Đàn gà sân làng An Yên' },
  { id: 'rice_village_e', x: 8, z: -242, labelVi: 'Đàn gà góc quán trà' },
  { id: 'rice_dinh_lang', x: -52, z: -258, labelVi: 'Đàn gà sân đình cổ' },
  { id: 'rice_cho_phien', x: 146, z: -184, labelVi: 'Đàn gà ven chợ phiên' },
  { id: 'rice_nha_la', x: -92, z: 282, labelVi: 'Đàn gà xóm nhà lá' },
  { id: 'rice_tram_dich', x: -176, z: 328, labelVi: 'Đàn gà trạm dịch Nam Bộ' },
];

/**
 * Living Vietnamese Wildlife & Atmospheric Creatures for Thiên Lý Việt Nam (Expansion 3.5):
 * - 24 soaring white storks / swallows with flapping wings
 * - 14 grounded white storks (chim cò đậu ruộng) that startle, unfold wings & soar when approached
 * - 8 rounded articulated water buffaloes (trâu đồng) with graze/walk/look_at_player FSM,
 *   dynamic colliders, shadow culling within 65m, and pet_buffalo interactions
 * - 18 village chickens with peck/wander/startle-flee/flock_grain FSM & scatter_rice interaction
 * - 16 swimming river ducks with wake ripples that gently paddle away when approached
 * - 10 leaping fish ripple rings across rivers & coastal bay
 * - 22 shrine firefly trail motes guiding softly into Miếu Cổ Sương Mù
 * - 1 glowing Night Spirit Boat (Thuyền Hò Đêm Trăng) drifting on the southern river
 */
export class WildlifeManager {
  private readonly scene: THREE.Scene;
  private eventBus?: GameEventBus;
  private readonly root = new THREE.Group();
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly rng = seeded(9351);

  private readonly birds: BirdItem[] = [];
  private readonly buffaloes: BuffaloItem[] = [];
  private readonly chickens: ChickenItem[] = [];
  private readonly ducks: DuckItem[] = [];
  private readonly groundedStorks: GroundedStorkItem[] = [];
  private readonly fishRipples: FishRippleItem[] = [];
  private readonly grainPatches: GrainPatch[] = [];

  private readonly grainGeo: THREE.CylinderGeometry;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly contactShadowGeo: THREE.PlaneGeometry;

  private readonly shrineTrailPoints: THREE.Points;
  private readonly shrineTrailMat: THREE.ShaderMaterial;

  private readonly spiritBoat: THREE.Group;
  private readonly spiritLanternMats: THREE.MeshStandardMaterial[] = [];
  private readonly spiritHalos: THREE.Sprite[] = [];
  private spiritBoatT = 0;

  private currentWaterLevel = WATER_LEVEL;

  constructor(scene: THREE.Scene, eventBus?: GameEventBus) {
    this.scene = scene;
    this.eventBus = eventBus;
    this.root.name = 'wildlife_root';

    const shadowTex = makeContactShadowTex();
    this.disposables.push(shadowTex);
    this.contactShadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    this.contactShadowGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    this.contactShadowGeo.rotateX(-Math.PI / 2);

    this.grainGeo = this.trackGeo(new THREE.CylinderGeometry(0.035, 0.045, 0.025, 5));

    this.buildBirds();
    this.buildBuffaloes();
    this.buildChickens();
    this.buildDucks();
    this.buildGroundedStorks();
    this.buildFishRipples();

    const trail = this.buildShrineFireflyTrail();
    this.shrineTrailPoints = trail.points;
    this.shrineTrailMat = trail.material;
    this.root.add(this.shrineTrailPoints);

    this.spiritBoat = this.buildSpiritBoat();
    this.root.add(this.spiritBoat);

    scene.add(this.root);
  }

  setEventBus(bus: GameEventBus): void {
    this.eventBus = bus;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposables.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposables.push(m);
    return m;
  }

  private buildBirds(): void {
    const rng = seeded(8011);
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.quadraticCurveTo(0.45, 0.28, 1.15, 0.08);
    wingShape.quadraticCurveTo(0.65, -0.22, 0, -0.14);
    wingShape.closePath();

    const wingGeo = this.trackGeo(new THREE.ShapeGeometry(wingShape, 5));
    wingGeo.rotateX(-Math.PI / 2);
    const bodyGeo = this.trackGeo(new THREE.ConeGeometry(0.14, 0.72, 5));
    bodyGeo.rotateX(Math.PI / 2);

    const storkMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#f7f5ee', side: THREE.DoubleSide }),
    );
    const swallowMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#2b394a', side: THREE.DoubleSide }),
    );

    const flocks = [
      { cx: -120, cz: -180, alt: 34, r: 44, isStork: true, count: 8 }, // Đồi Lúa Vàng storks
      { cx: 65, cz: 70, alt: 28, r: 38, isStork: true, count: 8 }, // Sông Hương / Hội An storks
      { cx: 35, cz: 410, alt: 24, r: 52, isStork: false, count: 8 }, // Vịnh Biển Ngọc swallows
    ];

    for (const flock of flocks) {
      const mat = flock.isStork ? storkMat : swallowMat;
      const scaleBase = flock.isStork ? 1.05 : 0.72;
      for (let i = 0; i < flock.count; i++) {
        const group = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, mat);
        const leftWing = new THREE.Mesh(wingGeo, mat);
        const rightWing = new THREE.Mesh(wingGeo, mat);
        rightWing.scale.x = -1;
        group.add(body, leftWing, rightWing);
        group.scale.setScalar(scaleBase * (0.85 + rng() * 0.35));
        this.root.add(group);

        this.birds.push({
          group,
          leftWing,
          rightWing,
          centerX: flock.cx + (rng() - 0.5) * 20,
          centerZ: flock.cz + (rng() - 0.5) * 20,
          altitude: flock.alt + rng() * 14,
          orbitR: flock.r + (rng() - 0.5) * 14,
          speed: (flock.isStork ? 0.16 : 0.32) + rng() * 0.08,
          phase: (i / flock.count) * Math.PI * 2 + rng() * 0.4,
          flapSpeed: (flock.isStork ? 4.2 : 8.5) + rng() * 1.6,
        });
      }
    }
  }

  private buildBuffaloes(): void {
    // Rounded sculpted Vietnamese water buffalo (trâu đồng)
    const torsoGeo = this.trackGeo(new THREE.CapsuleGeometry(0.54, 1.12, 6, 12));
    torsoGeo.rotateX(Math.PI / 2);
    const shoulderGeo = this.trackGeo(new THREE.SphereGeometry(0.56, 10, 8));
    shoulderGeo.scale(0.98, 1.04, 1.08);
    const rumpGeo = this.trackGeo(new THREE.SphereGeometry(0.52, 10, 8));
    rumpGeo.scale(0.96, 0.96, 1.05);
    const neckGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 0.62, 9));
    neckGeo.rotateX(Math.PI * 0.32);
    const skullGeo = this.trackGeo(new THREE.SphereGeometry(0.31, 9, 8));
    skullGeo.scale(0.95, 0.88, 1.28);
    const snoutGeo = this.trackGeo(new THREE.SphereGeometry(0.21, 8, 7));
    snoutGeo.scale(1.12, 0.78, 0.95);
    const earGeo = this.trackGeo(new THREE.ConeGeometry(0.08, 0.24, 5));
    const hornGeo = this.trackGeo(new THREE.TorusGeometry(0.46, 0.058, 6, 14, Math.PI * 0.92));
    const upperLegGeo = this.trackGeo(new THREE.CylinderGeometry(0.145, 0.115, 0.48, 8));
    const lowerLegGeo = this.trackGeo(new THREE.CylinderGeometry(0.105, 0.09, 0.42, 7));
    const hoofGeo = this.trackGeo(new THREE.CylinderGeometry(0.095, 0.11, 0.1, 7));
    const tailGeo = this.trackGeo(new THREE.CylinderGeometry(0.032, 0.048, 0.78, 6));
    const tuftGeo = this.trackGeo(new THREE.SphereGeometry(0.085, 6, 5));
    tuftGeo.scale(0.85, 1.5, 0.85);
    const eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.038, 6, 5));

    const hideMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#454348', roughness: 0.88 }),
    );
    const bellyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#585358', roughness: 0.92 }),
    );
    const hoofMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#262426', roughness: 0.78 }),
    );
    const hornMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#cbc1aa', roughness: 0.68 }),
    );
    const eyeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#141314', roughness: 0.25 }),
    );

    const spots: Array<[number, number, number]> = [
      [-115, -165, 0.6],
      [-111, -160, 2.1],
      [-160, -198, -0.8],
      [-32, -210, 1.4],
      [-26, -206, 0.2],
      [-126, 292, 2.5],
      [-118, 299, -1.2],
      [-158, 310, 0.9],
    ];

    spots.forEach(([x, z, yaw], i) => {
      const group = new THREE.Group();
      group.name = `buffalo_${i}`;

      const shadowMeshes: THREE.Mesh[] = [];

      // Soft contact shadow disc
      const shadowDisc = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
      shadowDisc.scale.set(2.1, 3.0, 1);
      shadowDisc.position.y = 0.04;
      group.add(shadowDisc);

      // Rounded torso, broad shoulders & rump
      const torso = new THREE.Mesh(torsoGeo, hideMat);
      torso.position.set(0, 1.12, 0);
      torso.receiveShadow = true;
      group.add(torso);
      shadowMeshes.push(torso);

      const shoulder = new THREE.Mesh(shoulderGeo, hideMat);
      shoulder.position.set(0, 1.19, 0.56);
      shoulder.receiveShadow = true;
      group.add(shoulder);
      shadowMeshes.push(shoulder);

      const rump = new THREE.Mesh(rumpGeo, bellyMat);
      rump.position.set(0, 1.1, -0.58);
      rump.receiveShadow = true;
      group.add(rump);
      shadowMeshes.push(rump);

      // 4 articulated leg pivots
      const legOffsets: Array<[number, number]> = [
        [-0.36, 0.62], // FL
        [0.36, 0.62], // FR
        [-0.35, -0.62], // BL
        [0.35, -0.62], // BR
      ];
      const legPivots: THREE.Group[] = [];
      for (const [lx, lz] of legOffsets) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, 0.86, lz);
        const upper = new THREE.Mesh(upperLegGeo, hideMat);
        upper.position.y = -0.22;
        const lower = new THREE.Mesh(lowerLegGeo, hideMat);
        lower.position.y = -0.58;
        const hoof = new THREE.Mesh(hoofGeo, hoofMat);
        hoof.position.y = -0.81;
        pivot.add(upper, lower, hoof);
        group.add(pivot);
        legPivots.push(pivot);
      }

      // Articulated neck + head + curved swept horns + ears + eyes
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 1.28, 0.92);

      const neck = new THREE.Mesh(neckGeo, hideMat);
      neck.position.set(0, 0.06, 0.16);
      headGroup.add(neck);
      shadowMeshes.push(neck);

      const skull = new THREE.Mesh(skullGeo, hideMat);
      skull.position.set(0, 0.12, 0.48);
      headGroup.add(skull);
      shadowMeshes.push(skull);

      const snout = new THREE.Mesh(snoutGeo, bellyMat);
      snout.position.set(0, 0.02, 0.82);
      headGroup.add(snout);

      const horns = new THREE.Mesh(hornGeo, hornMat);
      horns.rotation.set(Math.PI * 0.34, 0, Math.PI * 0.04);
      horns.position.set(0, 0.42, 0.32);
      headGroup.add(horns);

      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(earGeo, hideMat);
        ear.position.set(sx * 0.31, 0.19, 0.36);
        ear.rotation.z = sx * -1.25;
        ear.rotation.x = 0.25;
        headGroup.add(ear);

        const eye = new THREE.Mesh(eyeGeo, eyeMat);
        eye.position.set(sx * 0.23, 0.17, 0.64);
        headGroup.add(eye);
      }
      group.add(headGroup);

      // Tail pivot with tuft
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 1.24, -1.04);
      const tail = new THREE.Mesh(tailGeo, hideMat);
      tail.position.set(0, -0.38, -0.08);
      tail.rotation.x = 0.2;
      const tuft = new THREE.Mesh(tuftGeo, hoofMat);
      tuft.position.set(0, -0.78, -0.17);
      tailPivot.add(tail, tuft);
      group.add(tailPivot);

      const y = getTerrainHeight(x, z);
      group.position.set(x, y, z);
      group.rotation.y = yaw;
      this.root.add(group);

      this.buffaloes.push({
        id: `buffalo_${i}`,
        group,
        headGroup,
        tailPivot,
        legPivots,
        shadowMeshes,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        targetX: x,
        targetZ: z,
        yaw,
        phase: i * 1.17,
        state: i % 2 === 0 ? 'graze' : 'walk',
        stateTimer: 2.0 + (i % 3) * 1.6,
        perceptionTimer: (i % 4) * 0.06,
        walkCycle: i * 1.3,
        petTimer: 0,
        headPitch: 0.45,
        headYaw: 0,
        castingShadow: false,
      });
    });
  }

  private buildChickens(): void {
    const rng = seeded(8045);
    const bodyGeo = this.trackGeo(new THREE.SphereGeometry(0.22, 8, 7));
    bodyGeo.scale(0.88, 0.82, 1.2);
    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 7, 6));
    const beakGeo = this.trackGeo(new THREE.ConeGeometry(0.045, 0.1, 4));
    beakGeo.rotateX(Math.PI / 2);
    const combGeo = this.trackGeo(new THREE.BoxGeometry(0.04, 0.09, 0.12));
    const wingGeo = this.trackGeo(new THREE.SphereGeometry(0.14, 6, 5));
    wingGeo.scale(0.32, 0.72, 1.15);

    const whiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f2ecdc', roughness: 0.9 }));
    const brownMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b8683a', roughness: 0.9 }));
    const goldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#d89b44', roughness: 0.88 }));
    const redMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c4322b', roughness: 0.7 }));
    const beakMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e6a82e', roughness: 0.6 }));

    const mats = [whiteMat, brownMat, goldMat];

    for (let i = 0; i < 18; i++) {
      const hub = CHICKEN_HUBS[i % CHICKEN_HUBS.length];
      const group = new THREE.Group();
      const featherMat = mats[i % mats.length];
      const body = new THREE.Mesh(bodyGeo, featherMat);
      body.position.y = 0.24;
      group.add(body);

      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.34, 0.14);
      const head = new THREE.Mesh(headGeo, featherMat);
      head.position.set(0, 0.08, 0.03);
      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.position.set(0, 0.07, 0.15);
      const comb = new THREE.Mesh(combGeo, redMat);
      comb.position.set(0, 0.18, 0.03);
      headGroup.add(head, beak, comb);
      group.add(headGroup);

      const leftWing = new THREE.Mesh(wingGeo, featherMat);
      leftWing.position.set(-0.18, 0.26, 0);
      const rightWing = new THREE.Mesh(wingGeo, featherMat);
      rightWing.position.set(0.18, 0.26, 0);
      group.add(leftWing, rightWing);

      const x = hub.x + (rng() - 0.5) * 6;
      const z = hub.z + (rng() - 0.5) * 6;
      const y = getTerrainHeight(x, z);
      const yaw = rng() * Math.PI * 2;
      group.position.set(x, y, z);
      group.rotation.y = yaw;
      this.root.add(group);

      this.chickens.push({
        group,
        headGroup,
        leftWing,
        rightWing,
        x,
        z,
        homeX: hub.x,
        homeZ: hub.z,
        targetX: x,
        targetZ: z,
        radius: 3.4 + rng() * 2.2,
        yaw,
        phase: rng() * Math.PI * 2,
        state: i % 2 === 0 ? 'peck' : 'wander',
        stateTimer: 1.0 + rng() * 2.5,
        startleCooldown: 0,
        grainTarget: null,
        grainTimer: 0,
      });
    }
  }

  private buildDucks(): void {
    const rng = seeded(8089);
    const bodyGeo = this.trackGeo(new THREE.SphereGeometry(0.24, 7, 6));
    bodyGeo.scale(0.85, 0.68, 1.35);
    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.12, 6, 5));
    const billGeo = this.trackGeo(new THREE.BoxGeometry(0.09, 0.04, 0.14));
    const wakeGeo = this.trackGeo(new THREE.RingGeometry(0.24, 0.42, 16));
    wakeGeo.rotateX(-Math.PI / 2);

    const whiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f6f3ea', roughness: 0.85 }));
    const jadeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3b6b5c', roughness: 0.8 }));
    const billMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e69d2c', roughness: 0.6 }));

    const clusters = [-312, -238, 92, 276]; // near ben_do_chieu, south of bridge 1, song_huong, cho_noi
    for (let i = 0; i < 16; i++) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, whiteMat);
      body.position.y = 0.08;
      const head = new THREE.Mesh(headGeo, i % 3 === 0 ? jadeMat : whiteMat);
      head.position.set(0, 0.28, 0.2);
      const bill = new THREE.Mesh(billGeo, billMat);
      bill.position.set(0, 0.26, 0.34);

      const wakeMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#e8f7f7',
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
      wakeMesh.position.y = 0.02;
      group.add(body, head, bill, wakeMesh);
      this.root.add(group);

      const zBase = clusters[i % clusters.length] + (rng() - 0.5) * 18;
      const xOffsetRatio = (rng() - 0.5) * 0.58;
      const x = getRiverCenterX(zBase) + xOffsetRatio * getRiverWidth(zBase) * 0.5;
      group.position.set(x, WATER_LEVEL, zBase);

      this.ducks.push({
        group,
        wakeMesh,
        wakeMat,
        x,
        z: zBase,
        zBase,
        xOffsetRatio,
        driftSpeed: 0.45 + rng() * 0.4,
        phase: rng() * Math.PI * 2,
        fleeVx: 0,
        fleeVz: 0,
        startleCooldown: 0,
      });
    }
  }

  /** 14 Grounded White Storks (Chim cò đậu ruộng) in rice paddies, wetlands & riverbanks! */
  private buildGroundedStorks(): void {
    const rng = seeded(8421);
    const whiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f8f6f0', roughness: 0.85 }));
    const tipMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#2b2d34', roughness: 0.78 }));
    const legMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#a86b3a', roughness: 0.75 }));
    const beakMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e59a28', roughness: 0.6 }));

    const bodyGeo = this.trackGeo(new THREE.SphereGeometry(0.22, 8, 6));
    bodyGeo.scale(0.85, 0.78, 1.48);
    const legGeo = this.trackGeo(new THREE.CylinderGeometry(0.018, 0.015, 0.62, 5));
    const neckGeo = this.trackGeo(new THREE.CylinderGeometry(0.045, 0.068, 0.56, 6));
    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.088, 6, 5));
    const beakGeo = this.trackGeo(new THREE.ConeGeometry(0.032, 0.28, 5));
    beakGeo.rotateX(Math.PI / 2);

    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.quadraticCurveTo(0.45, 0.26, 1.05, 0.05);
    wingShape.quadraticCurveTo(0.6, -0.22, 0, -0.14);
    wingShape.closePath();
    const wingGeo = this.trackGeo(new THREE.ShapeGeometry(wingShape, 5));
    wingGeo.rotateX(-Math.PI / 2);
    const wingTipGeo = this.trackGeo(new THREE.BoxGeometry(0.26, 0.03, 0.16));

    // 14 scenic wetland/paddy spots: Đồi Lúa Vàng, riverbanks, Chợ Nổi & delta meadows
    const spots: Array<[number, number]> = [
      // Đồi Lúa Vàng paddies (6)
      [-126, -172],
      [-132, -168],
      [-150, -192],
      [-156, -174],
      [-122, -196],
      [-138, -204],
      // Riverbanks north & central (4)
      [54, -226],
      [76, -218],
      [68, 62],
      [92, 56],
      // Chợ Nổi & southern wetlands (4)
      [58, 268],
      [56, 314],
      [-86, 266],
      [-112, 304],
    ];

    spots.forEach(([x, z], i) => {
      const group = new THREE.Group();
      group.name = `grounded_stork_${i}`;

      const body = new THREE.Mesh(bodyGeo, whiteMat);
      body.position.set(0, 0.66, 0);
      group.add(body);

      for (const sx of [-0.075, 0.075]) {
        const leg = new THREE.Mesh(legGeo, legMat);
        leg.position.set(sx, 0.31, 0);
        group.add(leg);
      }

      const neckPivot = new THREE.Group();
      neckPivot.position.set(0, 0.74, 0.24);
      const neck = new THREE.Mesh(neckGeo, whiteMat);
      neck.position.set(0, 0.26, 0.06);
      neck.rotation.x = 0.22;
      const head = new THREE.Mesh(headGeo, whiteMat);
      head.position.set(0, 0.54, 0.12);
      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.position.set(0, 0.53, 0.29);
      neckPivot.add(neck, head, beak);
      group.add(neckPivot);

      const leftWingPivot = new THREE.Group();
      leftWingPivot.position.set(-0.12, 0.72, 0);
      const lWing = new THREE.Mesh(wingGeo, whiteMat);
      lWing.scale.x = -1;
      const lTip = new THREE.Mesh(wingTipGeo, tipMat);
      lTip.position.set(-0.92, 0.01, 0.02);
      leftWingPivot.add(lWing, lTip);
      leftWingPivot.scale.setScalar(0.18); // folded while standing
      group.add(leftWingPivot);

      const rightWingPivot = new THREE.Group();
      rightWingPivot.position.set(0.12, 0.72, 0);
      const rWing = new THREE.Mesh(wingGeo, whiteMat);
      const rTip = new THREE.Mesh(wingTipGeo, tipMat);
      rTip.position.set(0.92, 0.01, 0.02);
      rightWingPivot.add(rWing, rTip);
      rightWingPivot.scale.setScalar(0.18);
      group.add(rightWingPivot);

      const y = Math.max(WATER_LEVEL + 0.04, getTerrainHeight(x, z));
      const yaw = rng() * Math.PI * 2;
      group.position.set(x, y, z);
      group.rotation.y = yaw;
      this.root.add(group);

      this.groundedStorks.push({
        group,
        neckPivot,
        leftWingPivot,
        rightWingPivot,
        x,
        y,
        z,
        homeX: x,
        homeY: y,
        homeZ: z,
        yaw,
        phase: rng() * Math.PI * 2,
        state: 'stand_peck',
        stateTimer: 1.5 + rng() * 2.5,
        orbitAngle: rng() * Math.PI * 2,
        orbitRadius: 16 + rng() * 14,
        targetAlt: 15 + rng() * 10,
        startleCooldown: 0,
      });
    });
  }

  private buildFishRipples(): void {
    const rng = seeded(8111);
    const geo = this.trackGeo(new THREE.RingGeometry(0.18, 0.34, 18));
    geo.rotateX(-Math.PI / 2);

    const zSpots = [-340, -285, -210, -110, -15, 65, 130, 220, 310, 445];
    for (let i = 0; i < zSpots.length; i++) {
      const z = zSpots[i];
      const cx = z > 395 ? 40 + (rng() - 0.5) * 90 : getRiverCenterX(z) + (rng() - 0.5) * 6;
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#e4f8fa',
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, WATER_LEVEL + 0.05, z);
      this.root.add(mesh);

      this.fishRipples.push({
        mesh,
        mat,
        x: cx,
        z,
        timer: rng() * 4.5,
        period: 3.4 + rng() * 2.8,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  private buildShrineFireflyTrail(): { points: THREE.Points; material: THREE.ShaderMaterial } {
    const count = 22;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    const startX = -224;
    const startZ = -292;
    const endX = -255;
    const endZ = -284;

    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const px = startX + (endX - startX) * t + Math.sin(t * Math.PI * 3) * 1.4;
      const pz = startZ + (endZ - startZ) * t + Math.cos(t * Math.PI * 2) * 1.1;
      const py = getTerrainHeight(px, pz) + 0.85 + (i % 3) * 0.42;
      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;
      seeds[i] = i * 1.7;
    }

    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const material = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.45 },
        },
        vertexShader: /* glsl */ `
          attribute float aSeed;
          uniform float uTime;
          varying float vGlow;
          void main() {
            vec3 p = position;
            p.x += sin(uTime * 0.9 + aSeed) * 0.35;
            p.y += sin(uTime * 1.4 + aSeed * 1.2) * 0.3;
            p.z += cos(uTime * 0.8 + aSeed) * 0.35;
            vGlow = 0.55 + 0.45 * sin(uTime * 2.8 + aSeed);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(180.0 / max(-mv.z, 3.0), 4.0, 18.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          varying float vGlow;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float g = smoothstep(0.5, 0.0, d);
            g = g * g;
            vec3 col = mix(vec3(0.28, 0.95, 0.78), vec3(1.0, 0.88, 0.45), g);
            gl_FragColor = vec4(col, g * vGlow * uOpacity);
          }
        `,
      }),
    );

    const points = new THREE.Points(geo, material);
    points.name = 'mieu_co_firefly_trail';
    points.frustumCulled = false;
    return { points, material };
  }

  private buildSpiritBoat(): THREE.Group {
    const boat = new THREE.Group();
    boat.name = 'thuyen_ho_dem_trang';

    const hullMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#34242a',
        roughness: 0.72,
      }),
    );
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e5b84f',
        emissive: '#a8741e',
        emissiveIntensity: 0.55,
        roughness: 0.35,
        metalness: 0.7,
      }),
    );

    const hullGeo = this.trackGeo(new THREE.CylinderGeometry(0.95, 0.62, 6.4, 8, 1, false, 0, Math.PI));
    hullGeo.rotateZ(Math.PI / 2);
    hullGeo.rotateX(Math.PI);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.scale.set(1.0, 0.58, 1.0);
    hull.position.y = 0.28;
    boat.add(hull);

    const canopyGeo = this.trackGeo(new THREE.BoxGeometry(3.2, 0.14, 1.65));
    const canopy = new THREE.Mesh(canopyGeo, goldMat);
    canopy.position.set(0, 1.62, 0);
    boat.add(canopy);
    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-0.68, 0.68]) {
        const post = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 1.35, 6)),
          goldMat,
        );
        post.position.set(sx, 0.94, sz);
        boat.add(post);
      }
    }

    const glowTex = makeGlowTex('rgba(255,244,210,1)', 'rgba(205,130,255,0.62)');
    this.disposables.push(glowTex);

    const lanternSpots: Array<[number, number, number, string]> = [
      [2.8, 1.15, 0, '#ffbd52'],
      [-2.8, 1.05, 0, '#c084fc'],
      [1.3, 1.3, 0.72, '#d8b4fe'],
      [-1.3, 1.3, -0.72, '#ffcf6b'],
    ];
    for (const [lx, ly, lz, hex] of lanternSpots) {
      const lMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 1.8,
          roughness: 0.4,
        }),
      );
      this.spiritLanternMats.push(lMat);
      const bulb = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.24, 9, 7)), lMat);
      bulb.scale.set(0.88, 1.2, 0.88);
      bulb.position.set(lx, ly, lz);
      boat.add(bulb);

      const halo = new THREE.Sprite(
        this.trackMat(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: hex,
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      halo.position.set(lx, ly, lz);
      halo.scale.setScalar(3.4);
      boat.add(halo);
      this.spiritHalos.push(halo);
    }

    boat.visible = false;
    return boat;
  }

  // ---------------------------------------------------------------------------
  // Public Interaction & Dynamic Collision API (Expansion 3.5)
  // ---------------------------------------------------------------------------

  getDynamicColliders(): WildlifeDynamicCollider[] {
    return this.buffaloes.map((bf) => ({
      id: `wildlife_${bf.id}`,
      x: bf.x,
      z: bf.z,
      radius: 1.35,
      tag: 'buffalo',
    }));
  }

  getInteractableAnchors(): WildlifeInteractableAnchor[] {
    const out: WildlifeInteractableAnchor[] = [];
    for (const bf of this.buffaloes) {
      out.push({
        id: bf.id,
        kind: 'pet_buffalo',
        labelVi: 'Vuốt ve trâu đồng',
        subLabelVi: 'Chạm nhẹ vào chú trâu hiền lành giữa đồng',
        position: { x: bf.x, y: bf.y + 1.15, z: bf.z },
        maxDist: 4.2,
        available: true,
      });
    }
    for (const hub of CHICKEN_HUBS) {
      out.push({
        id: hub.id,
        kind: 'scatter_rice',
        labelVi: 'Rải thóc cho gà',
        subLabelVi: hub.labelVi,
        position: { x: hub.x, y: getTerrainHeight(hub.x, hub.z) + 0.5, z: hub.z },
        maxDist: 4.4,
        available: true,
      });
    }
    return out;
  }

  triggerPetBuffalo(id: string): boolean {
    const bf = this.buffaloes.find((b) => b.id === id || `wildlife_${b.id}` === id);
    if (!bf) return false;
    bf.petTimer = 2.4;
    bf.state = 'look_at_player';
    bf.stateTimer = 3.2;
    this.eventBus?.emit('audio:cue', {
      cue: 'buffalo_moo',
      position: { x: bf.x, y: bf.y + 1.2, z: bf.z },
    });
    return true;
  }

  triggerScatterRice(pos: Vec3): number {
    // Visual scattered rice grain patch
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: '#f7d872',
      transparent: true,
      opacity: 0.95,
    });
    const baseY = getTerrainHeight(pos.x, pos.z);
    for (let i = 0; i < 14; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = this.rng() * 1.1;
      const gx = pos.x + Math.cos(a) * r;
      const gz = pos.z + Math.sin(a) * r;
      const grain = new THREE.Mesh(this.grainGeo, mat);
      grain.position.set(gx, getTerrainHeight(gx, gz) + 0.03, gz);
      grain.rotation.set(0, this.rng() * Math.PI, 0);
      group.add(grain);
    }
    this.root.add(group);
    this.grainPatches.push({ group, mat, age: 0, life: 10.0 });
    while (this.grainPatches.length > 6) {
      const old = this.grainPatches.shift()!;
      this.root.remove(old.group);
      old.mat.dispose();
    }

    let attracted = 0;
    for (const ch of this.chickens) {
      const dist = Math.hypot(ch.x - pos.x, ch.z - pos.z);
      if (dist <= 18.0) {
        ch.state = 'flock_grain';
        ch.grainTarget = { x: pos.x, y: baseY, z: pos.z };
        ch.grainTimer = 6.5 + this.rng() * 2.5;
        attracted++;
      }
    }

    if (attracted > 0) {
      this.eventBus?.emit('audio:cue', {
        cue: 'chicken_cluck',
        position: { x: pos.x, y: baseY + 0.4, z: pos.z },
      });
    }
    return attracted;
  }

  private pickBuffaloPasturePoint(bf: BuffaloItem): { x: number; z: number } {
    for (let attempt = 0; attempt < 8; attempt++) {
      const a = this.rng() * Math.PI * 2;
      const r = 2.0 + this.rng() * 5.8;
      const tx = bf.homeX + Math.cos(a) * r;
      const tz = bf.homeZ + Math.sin(a) * r;
      if (getTerrainHeight(tx, tz) < WATER_LEVEL + 0.55) continue;
      if (getRiverDistance(tx, tz) < getRiverWidth(tz) * 0.5 + 3.0) continue;
      if (getRoadDistance(tx, tz) < 3.6) continue;
      return { x: tx, z: tz };
    }
    return { x: bf.homeX, z: bf.homeZ };
  }

  // ---------------------------------------------------------------------------
  // Per-Frame Simulation Update (FSM + Player Reactivity!)
  // ---------------------------------------------------------------------------

  update(
    dt: number,
    elapsedSec: number,
    playerPos: Vec3,
    nightFactor: number,
    floodActive: boolean,
    isMountedFast = false,
  ): void {
    const safeDt = Math.min(0.1, Math.max(0, dt));
    const targetWater = getEffectiveWaterLevel(floodActive);
    this.currentWaterLevel += (targetWater - this.currentWaterLevel) * Math.min(1, safeDt * 1.8);

    // 1. Soaring white storks & swallows
    for (const b of this.birds) {
      const ang = elapsedSec * b.speed + b.phase;
      const nx = b.centerX + Math.cos(ang) * b.orbitR;
      const nz = b.centerZ + Math.sin(ang * 0.92) * (b.orbitR * 0.78);
      const ny = b.altitude + Math.sin(elapsedSec * 0.55 + b.phase) * 2.4;
      b.group.rotation.y = Math.atan2(nx - b.group.position.x, nz - b.group.position.z);
      b.group.position.set(nx, ny, nz);

      const flap = Math.sin(elapsedSec * b.flapSpeed + b.phase) * 0.55;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    // 2. Water Buffaloes FSM (graze <-> walk -> look_at_player + castShadow within 65m)
    for (const bf of this.buffaloes) {
      const dxP = playerPos.x - bf.x;
      const dzP = playerPos.z - bf.z;
      const distP = Math.hypot(dxP, dzP);

      // Dynamic shadow culling within 65m
      const wantShadow = distP < 65;
      if (wantShadow !== bf.castingShadow) {
        bf.castingShadow = wantShadow;
        for (const m of bf.shadowMeshes) m.castShadow = wantShadow;
      }

      bf.perceptionTimer -= safeDt;
      if (bf.perceptionTimer <= 0) {
        bf.perceptionTimer = 0.25;
        if (bf.state !== 'look_at_player' && distP < 8.5) {
          bf.state = 'look_at_player';
          bf.stateTimer = 3.0;
        } else if (bf.state === 'look_at_player' && distP > 10.2 && bf.petTimer <= 0) {
          bf.state = 'graze';
          bf.stateTimer = 2.8 + this.rng() * 3.0;
        }
      }

      if (bf.petTimer > 0) {
        bf.petTimer = Math.max(0, bf.petTimer - safeDt);
      }

      let targetPitch = 0.35;
      let targetYaw = 0;
      let walking = false;

      if (bf.state === 'look_at_player') {
        targetPitch = bf.petTimer > 0 ? Math.sin(elapsedSec * 7.2) * 0.22 - 0.08 : 0.04;
        const desiredWorldYaw = Math.atan2(dxP, dzP);
        targetYaw = Math.max(-0.85, Math.min(0.85, angleDiff(bf.yaw, desiredWorldYaw)));
        if (distP > 10.2 && bf.petTimer <= 0) {
          bf.state = 'graze';
          bf.stateTimer = 3.0;
        }
      } else if (bf.state === 'walk') {
        walking = true;
        targetPitch = 0.16 + Math.sin(elapsedSec * 1.1 + bf.phase) * 0.08;
        const toX = bf.targetX - bf.x;
        const toZ = bf.targetZ - bf.z;
        const dTarget = Math.hypot(toX, toZ);
        if (dTarget < 0.45 || bf.stateTimer <= 0) {
          bf.state = 'graze';
          bf.stateTimer = 4.0 + this.rng() * 5.0;
        } else {
          const desiredYaw = Math.atan2(toX, toZ);
          bf.yaw = lerpAngle(bf.yaw, desiredYaw, safeDt * 1.6);
          const speed = 0.85;
          const step = Math.min(dTarget, speed * safeDt);
          const nx = bf.x + Math.sin(bf.yaw) * step;
          const nz = bf.z + Math.cos(bf.yaw) * step;
          if (getTerrainHeight(nx, nz) > WATER_LEVEL + 0.45) {
            bf.x = nx;
            bf.z = nz;
            bf.y = getTerrainHeight(bf.x, bf.z);
          } else {
            bf.state = 'graze';
            bf.stateTimer = 3.5;
          }
        }
        bf.stateTimer -= safeDt;
      } else {
        // graze
        const chew = Math.sin(elapsedSec * 1.2 + bf.phase) * 0.5 + 0.5;
        targetPitch = 0.58 + chew * 0.28;
        targetYaw = Math.sin(elapsedSec * 0.45 + bf.phase) * 0.14;
        bf.stateTimer -= safeDt;
        if (bf.stateTimer <= 0) {
          const next = this.pickBuffaloPasturePoint(bf);
          bf.targetX = next.x;
          bf.targetZ = next.z;
          bf.state = 'walk';
          bf.stateTimer = 6.0 + this.rng() * 5.0;
        }
      }

      bf.headPitch += (targetPitch - bf.headPitch) * Math.min(1, safeDt * 3.5);
      bf.headYaw += (targetYaw - bf.headYaw) * Math.min(1, safeDt * 3.5);
      bf.headGroup.rotation.x = bf.headPitch;
      bf.headGroup.rotation.y = bf.headYaw;
      bf.headGroup.rotation.z = bf.petTimer > 0 ? Math.sin(elapsedSec * 5.0) * 0.08 : 0;

      // Tail swish (faster when petted!)
      const tailFreq = bf.petTimer > 0 ? 5.2 : 1.9;
      bf.tailPivot.rotation.z = Math.sin(elapsedSec * tailFreq + bf.phase) * (bf.petTimer > 0 ? 0.42 : 0.24);

      // Diagonal leg swing while walking
      if (walking) {
        bf.walkCycle += safeDt * 3.8;
        const amp = 0.36;
        const s = Math.sin(bf.walkCycle) * amp;
        bf.legPivots[0].rotation.x = s;
        bf.legPivots[3].rotation.x = s;
        bf.legPivots[1].rotation.x = -s;
        bf.legPivots[2].rotation.x = -s;
      } else {
        for (const lp of bf.legPivots) {
          lp.rotation.x *= Math.max(0, 1 - safeDt * 5.0);
        }
      }

      bf.group.position.set(bf.x, bf.y, bf.z);
      bf.group.rotation.y = bf.yaw;
    }

    // 3. Chickens FSM (peck <-> wander <-> startle-flee <-> flock_grain)
    const chickenStartleDist = isMountedFast ? 8.5 : 4.2;
    for (const ch of this.chickens) {
      ch.startleCooldown = Math.max(0, ch.startleCooldown - safeDt);
      const dxP = ch.x - playerPos.x;
      const dzP = ch.z - playerPos.z;
      const distP = Math.hypot(dxP, dzP);

      if (distP < chickenStartleDist && ch.state !== 'flee' && ch.startleCooldown <= 0) {
        ch.state = 'flee';
        ch.stateTimer = 1.8 + this.rng() * 1.1;
        ch.startleCooldown = 4.2;
        this.eventBus?.emit('wildlife:startled', {
          kind: 'chicken',
          pos: { x: ch.x, y: getTerrainHeight(ch.x, ch.z) + 0.3, z: ch.z },
        });
      }

      let wingFlap = 0;
      let hop = 0;
      let peckAngle = 0;

      if (ch.state === 'flee') {
        ch.stateTimer -= safeDt;
        const inv = distP > 0.01 ? 1 / distP : 1;
        const fDirX = distP > 0.01 ? dxP * inv : Math.cos(ch.phase);
        const fDirZ = distP > 0.01 ? dzP * inv : Math.sin(ch.phase);
        const desiredYaw = Math.atan2(fDirX, fDirZ);
        ch.yaw = lerpAngle(ch.yaw, desiredYaw, safeDt * 10);
        const speed = 3.8;
        const nx = ch.x + Math.sin(ch.yaw) * speed * safeDt;
        const nz = ch.z + Math.cos(ch.yaw) * speed * safeDt;
        if (Math.hypot(nx - ch.homeX, nz - ch.homeZ) < 15 && getTerrainHeight(nx, nz) > WATER_LEVEL + 0.3) {
          ch.x = nx;
          ch.z = nz;
        }
        wingFlap = Math.abs(Math.sin(elapsedSec * 24 + ch.phase)) * 1.15;
        hop = Math.abs(Math.sin(elapsedSec * 14 + ch.phase)) * 0.22;
        if (ch.stateTimer <= 0 && distP > chickenStartleDist + 1.5) {
          ch.state = 'wander';
          ch.stateTimer = 2.0;
        }
      } else if (ch.state === 'flock_grain' && ch.grainTarget) {
        ch.grainTimer -= safeDt;
        const gx = ch.grainTarget.x - ch.x;
        const gz = ch.grainTarget.z - ch.z;
        const dg = Math.hypot(gx, gz);
        if (dg > 0.95) {
          ch.yaw = lerpAngle(ch.yaw, Math.atan2(gx, gz), safeDt * 7.5);
          ch.x += Math.sin(ch.yaw) * 2.4 * safeDt;
          ch.z += Math.cos(ch.yaw) * 2.4 * safeDt;
          hop = Math.abs(Math.sin(elapsedSec * 10 + ch.phase)) * 0.1;
          wingFlap = Math.abs(Math.sin(elapsedSec * 12 + ch.phase)) * 0.35;
        } else {
          peckAngle = Math.max(0, Math.sin(elapsedSec * 7.5 + ch.phase)) * 0.72;
        }
        if (ch.grainTimer <= 0) {
          ch.grainTarget = null;
          ch.state = 'peck';
          ch.stateTimer = 2.0;
        }
      } else if (ch.state === 'wander') {
        ch.stateTimer -= safeDt;
        const tx = ch.targetX - ch.x;
        const tz = ch.targetZ - ch.z;
        const dtg = Math.hypot(tx, tz);
        if (dtg < 0.35 || ch.stateTimer <= 0) {
          ch.state = 'peck';
          ch.stateTimer = 1.6 + this.rng() * 2.4;
        } else {
          ch.yaw = lerpAngle(ch.yaw, Math.atan2(tx, tz), safeDt * 4.5);
          const step = Math.min(dtg, 0.95 * safeDt);
          ch.x += Math.sin(ch.yaw) * step;
          ch.z += Math.cos(ch.yaw) * step;
          hop = Math.max(0, Math.sin(elapsedSec * 6.5 + ch.phase)) * 0.06;
        }
      } else {
        // peck
        peckAngle = Math.max(0, Math.sin(elapsedSec * 4.2 + ch.phase * 1.7)) * 0.65;
        ch.stateTimer -= safeDt;
        if (ch.stateTimer <= 0) {
          const a = this.rng() * Math.PI * 2;
          const r = this.rng() * ch.radius;
          ch.targetX = ch.homeX + Math.cos(a) * r;
          ch.targetZ = ch.homeZ + Math.sin(a) * r;
          ch.state = 'wander';
          ch.stateTimer = 2.5 + this.rng() * 2.5;
        }
      }

      const cy = getTerrainHeight(ch.x, ch.z);
      ch.group.position.set(ch.x, cy + hop, ch.z);
      ch.group.rotation.y = ch.yaw;
      ch.headGroup.rotation.x = peckAngle;
      ch.leftWing.rotation.z = wingFlap;
      ch.rightWing.rotation.z = -wingFlap;
    }

    // Update scattered grain patches
    for (let i = this.grainPatches.length - 1; i >= 0; i--) {
      const gp = this.grainPatches[i];
      gp.age += safeDt;
      if (gp.age >= gp.life) {
        this.root.remove(gp.group);
        gp.mat.dispose();
        this.grainPatches.splice(i, 1);
      } else if (gp.age > gp.life - 2.5) {
        gp.mat.opacity = Math.max(0, (gp.life - gp.age) / 2.5);
      }
    }

    // 4. Swimming river ducks with gentle wake rings + paddle away when approached < 5.5m
    for (const dk of this.ducks) {
      dk.startleCooldown = Math.max(0, dk.startleCooldown - safeDt);
      const dxP = dk.x - playerPos.x;
      const dzP = dk.z - playerPos.z;
      const distP = Math.hypot(dxP, dzP);

      if (distP < 5.5) {
        const inv = distP > 0.01 ? 1 / distP : 1;
        dk.fleeVx = (dxP * inv) * 2.3;
        dk.fleeVz = (dzP * inv) * 2.3;
        if (dk.startleCooldown <= 0) {
          dk.startleCooldown = 5.0;
          this.eventBus?.emit('wildlife:startled', {
            kind: 'duck',
            pos: { x: dk.x, y: this.currentWaterLevel + 0.1, z: dk.z },
          });
        }
      } else {
        dk.fleeVx *= Math.max(0, 1 - safeDt * 1.8);
        dk.fleeVz *= Math.max(0, 1 - safeDt * 1.8);
      }

      const naturalZ = dk.zBase + Math.sin(elapsedSec * dk.driftSpeed + dk.phase) * 9.5;
      const riverCenter = getRiverCenterX(dk.z);
      const hw = getRiverWidth(dk.z) * 0.5;
      const naturalX = riverCenter + dk.xOffsetRatio * hw;

      const prevX = dk.x;
      const prevZ = dk.z;
      dk.x += (naturalX - dk.x) * Math.min(1, safeDt * 0.5) + dk.fleeVx * safeDt;
      dk.z += (naturalZ - dk.z) * Math.min(1, safeDt * 0.5) + dk.fleeVz * safeDt;

      // Clamp softly inside river channel
      const rc = getRiverCenterX(dk.z);
      const maxOffset = Math.max(2.0, getRiverWidth(dk.z) * 0.42);
      dk.x = Math.max(rc - maxOffset, Math.min(rc + maxOffset, dk.x));

      const mvX = dk.x - prevX;
      const mvZ = dk.z - prevZ;
      if (mvX * mvX + mvZ * mvZ > 1e-6) {
        dk.group.rotation.y = lerpAngle(dk.group.rotation.y, Math.atan2(mvX, mvZ), safeDt * 6);
      }
      dk.group.position.set(
        dk.x,
        this.currentWaterLevel + Math.sin(elapsedSec * 2.2 + dk.phase) * 0.04,
        dk.z,
      );
      const wp = (elapsedSec * 0.85 + dk.phase) % 1.0;
      dk.wakeMesh.scale.setScalar(0.85 + wp * 1.65);
      dk.wakeMat.opacity = (1 - wp) * 0.36;
    }

    // 5. Grounded White Storks (stand_peck <-> takeoff -> soar_circle -> glide_land)
    const storkStartleDist = isMountedFast ? 14.0 : 10.0;
    for (const st of this.groundedStorks) {
      st.startleCooldown = Math.max(0, st.startleCooldown - safeDt);
      const distP = Math.hypot(playerPos.x - st.x, playerPos.z - st.z);

      if (st.state === 'stand_peck') {
        st.leftWingPivot.scale.setScalar(0.18);
        st.rightWingPivot.scale.setScalar(0.18);
        st.leftWingPivot.rotation.z = 0;
        st.rightWingPivot.rotation.z = 0;
        const peck = Math.max(0, Math.sin(elapsedSec * 1.15 + st.phase)) * 0.82;
        st.neckPivot.rotation.x = peck;

        if (distP < storkStartleDist && st.startleCooldown <= 0) {
          st.state = 'takeoff';
          st.stateTimer = 0;
          st.startleCooldown = 12.0;
          st.orbitAngle = Math.atan2(st.z - playerPos.z, st.x - playerPos.x);
          this.eventBus?.emit('wildlife:startled', {
            kind: 'stork',
            pos: { x: st.x, y: st.y + 0.8, z: st.z },
          });
        }
      } else if (st.state === 'takeoff') {
        st.stateTimer += safeDt;
        const wingScale = Math.min(1.0, 0.25 + st.stateTimer * 1.6);
        st.leftWingPivot.scale.setScalar(wingScale);
        st.rightWingPivot.scale.setScalar(wingScale);
        st.neckPivot.rotation.x = 0.72; // outstretched flying neck!

        const flap = Math.sin(elapsedSec * 10.5 + st.phase) * 0.65;
        st.leftWingPivot.rotation.z = -flap;
        st.rightWingPivot.rotation.z = flap;

        const targetX = st.homeX + Math.cos(st.orbitAngle) * st.orbitRadius;
        const targetZ = st.homeZ + Math.sin(st.orbitAngle) * st.orbitRadius;
        const targetY = st.homeY + st.targetAlt;
        const prevX = st.x;
        const prevZ = st.z;
        st.x += (targetX - st.x) * Math.min(1, safeDt * 0.9);
        st.z += (targetZ - st.z) * Math.min(1, safeDt * 0.9);
        st.y += (targetY - st.y) * Math.min(1, safeDt * 1.15) + safeDt * 2.2;
        st.yaw = lerpAngle(st.yaw, Math.atan2(st.x - prevX, st.z - prevZ), safeDt * 5);

        if (st.y >= st.homeY + st.targetAlt * 0.88 || st.stateTimer > 4.2) {
          st.state = 'soar_circle';
          st.stateTimer = 8.0 + this.rng() * 4.0;
        }
      } else if (st.state === 'soar_circle') {
        st.stateTimer -= safeDt;
        st.orbitAngle += safeDt * 0.42;
        const tx = st.homeX + Math.cos(st.orbitAngle) * st.orbitRadius;
        const tz = st.homeZ + Math.sin(st.orbitAngle) * st.orbitRadius;
        const ty = st.homeY + st.targetAlt + Math.sin(elapsedSec * 0.8 + st.phase) * 1.4;
        st.yaw = lerpAngle(st.yaw, Math.atan2(tx - st.x, tz - st.z), safeDt * 4);
        st.x = tx;
        st.z = tz;
        st.y = ty;
        st.neckPivot.rotation.x = 0.65;
        const flap = Math.sin(elapsedSec * 4.5 + st.phase) * 0.48;
        st.leftWingPivot.rotation.z = -flap;
        st.rightWingPivot.rotation.z = flap;

        if (st.stateTimer <= 0 && distP > storkStartleDist + 3.0) {
          st.state = 'glide_land';
        }
      } else {
        // glide_land back to home spot
        const dxH = st.homeX - st.x;
        const dzH = st.homeZ - st.z;
        const dyH = st.homeY - st.y;
        const distH = Math.hypot(dxH, dzH, dyH);
        if (distH < 0.4) {
          st.x = st.homeX;
          st.y = st.homeY;
          st.z = st.homeZ;
          st.state = 'stand_peck';
          st.neckPivot.rotation.x = 0;
        } else {
          const prevX = st.x;
          const prevZ = st.z;
          const t = Math.min(1, safeDt * 1.15);
          st.x += dxH * t;
          st.y += dyH * t;
          st.z += dzH * t;
          st.yaw = lerpAngle(st.yaw, Math.atan2(st.x - prevX, st.z - prevZ), safeDt * 4);
          const flap = Math.sin(elapsedSec * 7.5 + st.phase) * 0.38;
          st.leftWingPivot.rotation.z = -flap;
          st.rightWingPivot.rotation.z = flap;
        }
      }

      st.group.position.set(st.x, st.y, st.z);
      st.group.rotation.y = st.yaw;
    }

    // 6. Periodic leaping fish ripple rings
    for (const fr of this.fishRipples) {
      fr.timer += safeDt;
      if (fr.timer >= fr.period) fr.timer -= fr.period;
      if (fr.timer < 1.35) {
        const p = fr.timer / 1.35;
        fr.mesh.visible = true;
        fr.mesh.position.set(fr.x, this.currentWaterLevel + 0.05, fr.z);
        fr.mesh.scale.setScalar(0.7 + p * 4.2);
        fr.mat.opacity = (1 - p) * 0.58;
      } else {
        fr.mesh.visible = false;
      }
    }

    // 7. Shrine firefly trail guiding softly into Miếu Cổ Sương Mù
    this.shrineTrailMat.uniforms.uTime.value = elapsedSec;
    this.shrineTrailMat.uniforms.uOpacity.value = 0.36 + nightFactor * 0.58;

    // 8. Glowing Night Spirit Boat (Thuyền Hò Đêm Trăng)
    const spiritAlpha = Math.max(0, Math.min(1, (nightFactor - 0.12) / 0.45));
    this.spiritBoat.visible = spiritAlpha > 0.02;
    if (this.spiritBoat.visible) {
      this.spiritBoatT = (this.spiritBoatT + safeDt * 0.014) % 1.0;
      const z = 82 + this.spiritBoatT * 212;
      const x = getRiverCenterX(z);
      const nextZ = z + 2.0;
      const nextX = getRiverCenterX(nextZ);
      this.spiritBoat.position.set(
        x,
        this.currentWaterLevel + 0.1 + Math.sin(elapsedSec * 1.1) * 0.08,
        z,
      );
      this.spiritBoat.rotation.y = Math.atan2(nextX - x, nextZ - z) + Math.PI * 0.5;
      this.spiritBoat.rotation.z = Math.sin(elapsedSec * 0.85) * 0.03;

      for (const m of this.spiritLanternMats) {
        m.emissiveIntensity = (1.1 + Math.sin(elapsedSec * 2.5) * 0.25) * spiritAlpha * 1.6;
      }
      for (const h of this.spiritHalos) {
        (h.material as THREE.SpriteMaterial).opacity = 0.56 * spiritAlpha;
      }
    }
  }

  getBuffaloStates(): Array<{ id: string; state: BuffaloState; x: number; z: number }> {
    return this.buffaloes.map((b) => ({ id: b.id, state: b.state, x: b.x, z: b.z }));
  }

  getStorkStates(): Array<{ state: StorkState; x: number; y: number; z: number }> {
    return this.groundedStorks.map((s) => ({ state: s.state, x: s.x, y: s.y, z: s.z }));
  }

  getChickenStates(): Array<{ state: ChickenState; x: number; z: number }> {
    return this.chickens.map((c) => ({ state: c.state, x: c.x, z: c.z }));
  }

  getWildlifeCount(): number {
    return (
      this.birds.length +
      this.buffaloes.length +
      this.chickens.length +
      this.ducks.length +
      this.groundedStorks.length +
      this.fishRipples.length +
      1 // Night Spirit Boat
    );
  }

  dispose(): void {
    this.scene.remove(this.root);
    for (const gp of this.grainPatches) {
      this.root.remove(gp.group);
      gp.mat.dispose();
    }
    this.grainPatches.length = 0;
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
