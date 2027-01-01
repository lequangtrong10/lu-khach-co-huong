import * as THREE from 'three';
import type { GameStateStore } from '../state/GameState';
import type {
  AudioCueName,
  InteractableKind,
  InteractableTarget,
  SurfaceType,
  Vec3,
  WorldCollisionCircle,
} from '../types';
import type { CollisionWorld } from '../world/CollisionWorld';
import {
  STATIC_COLLIDERS,
  WATER_LEVEL,
  clampToPlayableWorld,
  getSurfaceType,
  getTerrainHeight,
  getWalkableHeight,
} from '../world/TerrainHeight';

export interface InteractableCandidate {
  id: string;
  kind: InteractableKind;
  labelVi: string;
  subLabelVi?: string;
  position: Vec3;
  maxDist: number;
  available: boolean;
}

const WALK_SPEED = 5.4;
const JOG_SPEED = 9.0;
const WADE_SPEED_FACTOR = 0.68;
const SHALLOW_WATER_DEPTH = 0.55; // Below WATER_LEVEL - 0.55 is considered deep water
const PLAYER_RADIUS = 0.48;
const GRAVITY = 22.0;
const JUMP_VELOCITY = 7.4;
const TURN_RATE = 11.0;

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, alpha: number): number {
  return current + normalizeAngle(target - current) * alpha;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function mapSurfaceToCue(surface: SurfaceType): AudioCueName {
  switch (surface) {
    case 'stone':
      return 'footstep_stone';
    case 'dirt':
      return 'footstep_dirt';
    case 'wood':
      return 'footstep_wood';
    case 'shallow_water':
      return 'footstep_water';
    case 'grass':
    default:
      return 'footstep_grass';
  }
}

function createLanternHaloTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      2,
      size / 2,
      size / 2,
      size / 2,
    );
    grad.addColorStop(0, 'rgba(255, 232, 168, 0.95)');
    grad.addColorStop(0.28, 'rgba(255, 186, 92, 0.55)');
    grad.addColorStop(0.62, 'rgba(240, 128, 48, 0.16)');
    grad.addColorStop(1, 'rgba(240, 128, 48, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShadowDiscTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      4,
      size / 2,
      size / 2,
      size / 2,
    );
    grad.addColorStop(0, 'rgba(22, 26, 20, 0.42)');
    grad.addColorStop(0.6, 'rgba(22, 26, 20, 0.18)');
    grad.addColorStop(1, 'rgba(22, 26, 20, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNonLaTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Base warm palm-leaf gradient (slightly darker near rim)
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#ebd398');
    grad.addColorStop(0.7, '#e2c27e');
    grad.addColorStop(1, '#cfa95f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // ConeGeometry UV: V runs apex -> rim (horizontal rows = concentric woven rings)
    for (let y = 10; y < size; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.strokeStyle = y % 28 === 10 ? 'rgba(148, 108, 48, 0.44)' : 'rgba(255, 244, 208, 0.34)';
      ctx.lineWidth = y % 28 === 10 ? 2.2 : 1.1;
      ctx.stroke();
    }

    // ConeGeometry UV: U wraps around circumference (vertical lines = radial bamboo ribs)
    for (let i = 0; i < 24; i++) {
      const x = (i / 24) * size;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.strokeStyle = 'rgba(138, 100, 44, 0.24)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export class PlayerController {
  readonly group: THREE.Group;

  private readonly scene: THREE.Scene;
  private readonly store: GameStateStore;
  private readonly visualRoot: THREE.Group;
  private readonly bodyPivot: THREE.Group;
  private readonly headPivot: THREE.Group;
  private readonly leftArmPivot: THREE.Group;
  private readonly rightArmPivot: THREE.Group;
  private readonly leftLegPivot: THREE.Group;
  private readonly rightLegPivot: THREE.Group;
  private readonly tunicSkirt: THREE.Mesh;
  private readonly scarfUpperPivot: THREE.Group;
  private readonly scarfLowerPivot: THREE.Group;
  private readonly staffGroup: THREE.Group;
  private readonly staffTasselPivot: THREE.Group;
  private readonly lanternPivot: THREE.Group;
  private readonly lanternLight: THREE.PointLight;
  private readonly lanternBulbMat: THREE.MeshStandardMaterial;
  private readonly lanternHalo: THREE.Sprite;
  private readonly shadowDisc: THREE.Mesh;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly unsubs: Array<() => void> = [];

  private pos: Vec3 = { x: 0, y: 0, z: 0 };
  private yaw = Math.PI;
  private velY = 0;
  private grounded = true;
  private moving = false;
  private speedNorm = 0; // 0 idle, ~0.6 walk, ~1.0 jog
  private currentSpeed = 0;
  private resting = false;
  private restBlend = 0; // 0 standing, 1 seated
  private inputEnabled = true;
  private firstPersonHidden = false;
  private collisionWorld: CollisionWorld | null = null;

  private stridePhase = 0;
  private lastFootstepHalf = 0;
  private landingSquash = 0;
  private waveTimer = 0;

  private readonly keys = new Set<string>();

  private readonly boundKeyDown = (e: KeyboardEvent): void => this.onKeyDown(e);
  private readonly boundKeyUp = (e: KeyboardEvent): void => this.onKeyUp(e);
  private readonly boundBlur = (): void => {
    this.keys.clear();
  };

  constructor(scene: THREE.Scene, store: GameStateStore) {
    this.scene = scene;
    this.store = store;

    this.group = new THREE.Group();
    this.group.name = 'player_traveler';

    this.visualRoot = new THREE.Group();
    this.group.add(this.visualRoot);

    // Track helpers for disposal
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.ownedGeometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.ownedMaterials.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      this.ownedTextures.push(t);
      return t;
    };

    // Materials (warm painterly Vietnamese traveler palette)
    const matJade = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2f746b, roughness: 0.78, metalness: 0.04 }),
    );
    const matCream = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf1e7d0, roughness: 0.82, metalness: 0.02 }),
    );
    const matSash = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc99247, roughness: 0.65, metalness: 0.08 }),
    );
    const matScarf = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6d3b1,
        roughness: 0.76,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
    );
    const matTrousers = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x333c44, roughness: 0.88, metalness: 0.02 }),
    );
    const matSandals = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.9, metalness: 0.02 }),
    );
    const matSkin = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf0c9a5, roughness: 0.72, metalness: 0.0 }),
    );
    const matHair = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x26201d, roughness: 0.86, metalness: 0.04 }),
    );
    const matEye = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1d1816, roughness: 0.5, metalness: 0.05 }),
    );
    const matBlush = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe59684,
        roughness: 0.9,
        transparent: true,
        opacity: 0.5,
      }),
    );
    const nonLaTex = trackTex(createNonLaTexture());
    const matNonLa = trackMat(
      new THREE.MeshStandardMaterial({
        map: nonLaTex,
        color: 0xffffff,
        roughness: 0.82,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
    );
    const matNonLaRim = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb9914b, roughness: 0.85, metalness: 0.04 }),
    );
    const matWood = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x764f2f, roughness: 0.85, metalness: 0.03 }),
    );
    const matBrass = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc89a45, roughness: 0.35, metalness: 0.65 }),
    );
    const matTassel = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc6493a, roughness: 0.78, metalness: 0.04 }),
    );
    this.lanternBulbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd788,
        emissive: 0xffa842,
        emissiveIntensity: 0.45,
        roughness: 0.32,
        metalness: 0.05,
      }),
    );

    const castAll = (mesh: THREE.Mesh, receive = true): THREE.Mesh => {
      mesh.castShadow = true;
      mesh.receiveShadow = receive;
      return mesh;
    };

    // Soft ground contact shadow disc
    const shadowTex = trackTex(createShadowDiscTexture());
    const shadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.shadowDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.15, 1.15)), shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.03;
    this.group.add(this.shadowDisc);

    // Legs (pivots at hip height ~0.68m)
    const buildLeg = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.145, 0.68, 0);

      const thigh = castAll(
        new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.092, 0.36, 10)), matTrousers),
      );
      thigh.position.y = -0.18;
      pivot.add(thigh);

      const shin = castAll(
        new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.088, 0.072, 0.28, 10)), matCream),
      );
      shin.position.y = -0.46;
      pivot.add(shin);

      const wrapBand = castAll(
        new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.092, 0.092, 0.05, 10)), matJade),
      );
      wrapBand.position.y = -0.34;
      pivot.add(wrapBand);

      const foot = castAll(
        new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.13, 0.07, 0.23)), matSandals),
      );
      foot.position.set(0, -0.63, 0.045);
      pivot.add(foot);

      return pivot;
    };

    this.leftLegPivot = buildLeg(-1);
    this.rightLegPivot = buildLeg(1);
    this.visualRoot.add(this.leftLegPivot, this.rightLegPivot);

    // Torso / Body Pivot
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.set(0, 0.68, 0);
    this.visualRoot.add(this.bodyPivot);

    // Flowing tunic lower flap / skirt (ao dai wanderer silhouette)
    this.tunicSkirt = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.36, 0.48, 14)), matJade),
    );
    this.tunicSkirt.position.y = -0.14;
    this.bodyPivot.add(this.tunicSkirt);

    // Cream trim border along bottom of tunic skirt
    const skirtTrim = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.352, 0.368, 0.055, 14)), matCream),
    );
    skirtTrim.position.y = -0.22;
    this.tunicSkirt.add(skirtTrim);

    // Upper torso
    const torso = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.235, 0.245, 0.54, 14)), matJade),
    );
    torso.position.y = 0.29;
    this.bodyPivot.add(torso);

    // Cream crossed lapel / collar
    const lapel = castAll(
      new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.32, 0.06)), matCream),
    );
    lapel.position.set(0, 0.37, 0.2);
    lapel.rotation.x = -0.05;
    this.bodyPivot.add(lapel);

    // Gold/amber waist sash
    const sash = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.258, 0.256, 0.11, 14)), matSash),
    );
    sash.position.y = 0.08;
    this.bodyPivot.add(sash);

    // Back knot on sash
    const sashKnot = castAll(
      new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.065, 10, 8)), matSash),
    );
    sashKnot.position.set(0, 0.08, -0.255);
    this.bodyPivot.add(sashKnot);

    // Scarf around neck + 2 swaying tail segments behind
    const scarfRing = castAll(
      new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.18, 0.055, 10, 18)), matScarf),
    );
    scarfRing.rotation.x = Math.PI / 2;
    scarfRing.position.set(0, 0.56, 0);
    this.bodyPivot.add(scarfRing);

    this.scarfUpperPivot = new THREE.Group();
    this.scarfUpperPivot.position.set(0.06, 0.54, -0.18);
    this.bodyPivot.add(this.scarfUpperPivot);

    const scarfSeg1 = castAll(
      new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.34, 0.032)), matScarf),
    );
    scarfSeg1.position.set(0, -0.17, -0.02);
    this.scarfUpperPivot.add(scarfSeg1);

    this.scarfLowerPivot = new THREE.Group();
    this.scarfLowerPivot.position.set(0, -0.34, -0.02);
    this.scarfUpperPivot.add(this.scarfLowerPivot);

    const scarfSeg2 = castAll(
      new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.135, 0.34, 0.026)), matScarf),
    );
    scarfSeg2.position.set(0, -0.17, -0.01);
    this.scarfLowerPivot.add(scarfSeg2);

    const scarfTip = castAll(
      new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.135, 0.06, 0.028)), matSash),
    );
    scarfTip.position.set(0, -0.31, -0.01);
    this.scarfLowerPivot.add(scarfTip);

    // Head Pivot
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.61, 0);
    this.bodyPivot.add(this.headPivot);

    const neck = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.075, 0.088, 0.12, 10)), matSkin),
    );
    neck.position.y = 0.02;
    this.headPivot.add(neck);

    const head = castAll(
      new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.185, 16, 14)), matSkin),
    );
    head.position.y = 0.21;
    this.headPivot.add(head);

    // Hair cap + neat back bun
    const hairCap = castAll(
      new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.193, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)),
        matHair,
      ),
    );
    hairCap.position.set(0, 0.22, -0.01);
    this.headPivot.add(hairCap);

    const hairBun = castAll(
      new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.078, 10, 8)), matHair),
    );
    hairBun.position.set(0, 0.18, -0.18);
    this.headPivot.add(hairBun);

    // Friendly subtle eyes & warm cheeks
    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.02, 8, 8));
    const eyeL = new THREE.Mesh(eyeGeo, matEye);
    eyeL.position.set(-0.062, 0.205, 0.168);
    const eyeR = new THREE.Mesh(eyeGeo, matEye);
    eyeR.position.set(0.062, 0.205, 0.168);
    this.headPivot.add(eyeL, eyeR);

    const cheekGeo = trackGeo(new THREE.SphereGeometry(0.026, 8, 8));
    const cheekL = new THREE.Mesh(cheekGeo, matBlush);
    cheekL.scale.set(1.2, 0.6, 0.4);
    cheekL.position.set(-0.095, 0.165, 0.155);
    const cheekR = new THREE.Mesh(cheekGeo, matBlush);
    cheekR.scale.set(1.2, 0.6, 0.4);
    cheekR.position.set(0.095, 0.165, 0.155);
    this.headPivot.add(cheekL, cheekR);

    // Iconic Nón Lá conical woven hat
    const nonLa = castAll(
      new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.51, 0.255, 28, 1, true)), matNonLa),
    );
    nonLa.position.set(0, 0.425, 0.01);
    nonLa.rotation.x = -0.05;
    this.headPivot.add(nonLa);

    const nonLaRim = castAll(
      new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.506, 0.014, 8, 28)), matNonLaRim),
    );
    nonLaRim.rotation.x = Math.PI / 2 - 0.05;
    nonLaRim.position.set(0, 0.298, 0.01);
    this.headPivot.add(nonLaRim);

    const nonLaCap = castAll(
      new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.032, 8, 6)), matNonLaRim),
    );
    nonLaCap.position.set(0, 0.55, 0.004);
    this.headPivot.add(nonLaCap);

    // Arms (pivots at shoulders)
    const buildArm = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.29, 0.51, 0);

      const shoulder = castAll(
        new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 10, 8)), matJade),
      );
      pivot.add(shoulder);

      const sleeve = castAll(
        new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.088, 0.34, 10)), matJade),
      );
      sleeve.position.y = -0.17;
      pivot.add(sleeve);

      const cuff = castAll(
        new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.045, 10)), matCream),
      );
      cuff.position.y = -0.32;
      pivot.add(cuff);

      const hand = castAll(
        new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.058, 10, 8)), matSkin),
      );
      hand.position.y = -0.39;
      pivot.add(hand);

      return pivot;
    };

    this.leftArmPivot = buildArm(-1);
    this.rightArmPivot = buildArm(1);
    this.bodyPivot.add(this.leftArmPivot, this.rightArmPivot);

    // Wooden Traveler's Staff slung on back with red silk tassel
    this.staffGroup = new THREE.Group();
    this.staffGroup.position.set(-0.08, 0.33, -0.29);
    this.staffGroup.rotation.z = -0.52;
    this.staffGroup.rotation.x = 0.08;
    this.bodyPivot.add(this.staffGroup);

    const shaft = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.022, 1.52, 8)), matWood),
    );
    this.staffGroup.add(shaft);

    const staffTipRing = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.055, 8)), matBrass),
    );
    staffTipRing.position.y = 0.72;
    this.staffGroup.add(staffTipRing);

    const staffGourd = castAll(
      new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 10, 8)), matSash),
    );
    staffGourd.position.set(0.04, 0.56, 0);
    staffGourd.scale.set(0.9, 1.25, 0.9);
    this.staffGroup.add(staffGourd);

    this.staffTasselPivot = new THREE.Group();
    this.staffTasselPivot.position.set(0, 0.7, -0.02);
    this.staffGroup.add(this.staffTasselPivot);

    const tassel = castAll(
      new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.028, 0.16, 8)), matTassel),
    );
    tassel.position.y = -0.09;
    this.staffTasselPivot.add(tassel);

    // Small warm Waist Lantern (left hip)
    this.lanternPivot = new THREE.Group();
    this.lanternPivot.position.set(-0.27, 0.07, 0.16);
    this.bodyPivot.add(this.lanternPivot);

    const lanternCord = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 6)),
      matBrass,
    );
    lanternCord.position.y = -0.04;
    this.lanternPivot.add(lanternCord);

    const lanternCapTop = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.045, 0.068, 0.03, 10)),
      matBrass,
    );
    lanternCapTop.position.y = -0.095;
    this.lanternPivot.add(lanternCapTop);

    const lanternBulb = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.068, 10, 10)),
      this.lanternBulbMat,
    );
    lanternBulb.scale.set(0.9, 1.12, 0.9);
    lanternBulb.position.y = -0.175;
    this.lanternPivot.add(lanternBulb);

    const lanternCapBot = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.055, 0.036, 0.028, 10)),
      matBrass,
    );
    lanternCapBot.position.y = -0.255;
    this.lanternPivot.add(lanternCapBot);

    const haloTex = trackTex(createLanternHaloTexture());
    const haloMat = trackMat(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xffc66d,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.lanternHalo = new THREE.Sprite(haloMat);
    this.lanternHalo.position.set(0, -0.175, 0);
    this.lanternHalo.scale.set(0.75, 0.75, 1);
    this.lanternPivot.add(this.lanternHalo);

    // Attach point light directly to root group so night/interior illumination stays active in 1st-person
    this.lanternLight = new THREE.PointLight(0xffb85c, 0.35, 9.5, 1.8);
    this.lanternLight.position.set(-0.27, 0.75, 0.16);
    this.lanternLight.castShadow = false;
    this.group.add(this.lanternLight);

    // Add to scene & sync initial position from state
    this.scene.add(this.group);
    this.syncFromState();

    // Input listeners
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);

    // Bus listeners
    const bus = this.store.getEventBus();
    this.unsubs.push(
      bus.on('dialogue:open', () => {
        this.keys.clear();
        this.waveTimer = 1.6;
        if (this.resting) this.setResting(false);
      }),
      bus.on('modal:changed', ({ modal }) => {
        if (modal !== 'none') {
          this.keys.clear();
        }
      }),
      bus.on('player:teleport', ({ position, yaw }) => {
        this.teleportTo(position, yaw);
      }),
    );
  }

  getPosition(): Vec3 {
    return { x: this.pos.x, y: this.pos.y, z: this.pos.z };
  }

  getYaw(): number {
    return this.yaw;
  }

  isMoving(): boolean {
    return this.moving;
  }

  isResting(): boolean {
    return this.resting;
  }

  isSitting(): boolean {
    return this.resting;
  }

  isGrounded(): boolean {
    return this.grounded;
  }

  setCollisionWorld(world: CollisionWorld | null): void {
    this.collisionWorld = world;
  }

  setFirstPersonHidden(hidden: boolean): void {
    this.firstPersonHidden = hidden;
    this.visualRoot.visible = !hidden;
    this.shadowDisc.visible = !hidden;
  }

  setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.keys.clear();
    }
  }

  setResting(resting: boolean): void {
    if (this.resting === resting) return;
    this.resting = resting;
    if (resting) {
      this.moving = false;
      this.currentSpeed = 0;
    }
    this.store.setIsSitting(resting);
  }

  sitAt(pos: Vec3, facingYaw: number, labelVi?: string): void {
    const clamped = clampToPlayableWorld(pos.x, pos.z);
    const groundY = getWalkableHeight(clamped.x, clamped.z);
    this.pos = { x: clamped.x, y: groundY, z: clamped.z };
    this.yaw = normalizeAngle(facingYaw);
    this.velY = 0;
    this.grounded = true;
    this.moving = false;
    this.currentSpeed = 0;
    this.speedNorm = 0;
    this.resting = true;
    this.restBlend = 1.0;
    this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.group.rotation.y = this.yaw;
    this.store.setPlayerTransform(this.pos, this.yaw, false);
    this.store.setIsSitting(true, labelVi);
    this.store.getEventBus().emit('audio:cue', {
      cue: 'seat_rest',
      position: { ...this.pos },
    });
  }

  triggerWave(): void {
    this.waveTimer = 1.6;
  }

  teleportTo(pos: Vec3, yaw?: number): void {
    const clamped = clampToPlayableWorld(pos.x, pos.z);
    const groundY = getWalkableHeight(clamped.x, clamped.z);
    this.pos = { x: clamped.x, y: groundY, z: clamped.z };
    if (yaw !== undefined && Number.isFinite(yaw)) {
      this.yaw = normalizeAngle(yaw);
    }
    this.velY = 0;
    this.grounded = true;
    this.moving = false;
    this.currentSpeed = 0;
    this.speedNorm = 0;
    if (this.resting) {
      this.resting = false;
      this.store.setIsSitting(false);
    }
    this.restBlend = 0;
    this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.group.rotation.y = this.yaw;
    this.store.setPlayerTransform(this.pos, this.yaw, false);
  }

  syncFromState(): void {
    const snap = this.store.getSnapshot();
    const clamped = clampToPlayableWorld(snap.playerPos.x, snap.playerPos.z);
    const groundY = getWalkableHeight(clamped.x, clamped.z);
    this.pos = { x: clamped.x, y: groundY, z: clamped.z };
    this.yaw = normalizeAngle(snap.playerYaw);
    this.velY = 0;
    this.grounded = true;
    this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.group.rotation.y = this.yaw;
  }

  update(
    dt: number,
    elapsedSec: number,
    cameraYaw: number,
    nightFactor: number,
    extraColliders?: WorldCollisionCircle[],
    collisionWorld?: CollisionWorld,
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const snap = this.store.getSnapshot();
    const controlsActive = this.inputEnabled && snap.activeModal === 'none';

    // Read movement input in camera-relative horizontal basis
    let inputX = 0;
    let inputZ = 0;
    let jogging = false;

    if (controlsActive) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputZ += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputZ -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;
      jogging = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    }

    const hasMoveInput = inputX !== 0 || inputZ !== 0;

    // Any movement key gently stands up from resting
    if (hasMoveInput && this.resting) {
      this.setResting(false);
    }

    // Desired world movement direction
    let moveDirX = 0;
    let moveDirZ = 0;
    if (hasMoveInput) {
      const len = Math.hypot(inputX, inputZ) || 1;
      const nx = inputX / len;
      const nz = inputZ / len;
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);
      moveDirX = forwardX * nz + rightX * nx;
      moveDirZ = forwardZ * nz + rightZ * nx;
      const dLen = Math.hypot(moveDirX, moveDirZ) || 1;
      moveDirX /= dLen;
      moveDirZ /= dLen;
    }

    // Check shallow water wading vs deep water guard
    const currentWalkY = getWalkableHeight(this.pos.x, this.pos.z);
    const currentTerrainY = getTerrainHeight(this.pos.x, this.pos.z);
    const onDeck = currentWalkY > currentTerrainY + 0.08;
    const inShallowWater =
      !onDeck && currentTerrainY < WATER_LEVEL + 0.12 && currentTerrainY >= WATER_LEVEL - SHALLOW_WATER_DEPTH;

    let targetSpeed = 0;
    if (hasMoveInput && !this.resting) {
      targetSpeed = jogging ? JOG_SPEED : WALK_SPEED;
      if (inShallowWater && this.grounded) {
        targetSpeed *= WADE_SPEED_FACTOR;
      }
    }

    // Smooth acceleration / deceleration
    const accel = hasMoveInput ? 11.5 : 13.0;
    this.currentSpeed += (targetSpeed - this.currentSpeed) * (1 - Math.exp(-accel * clampedDt));
    if (this.currentSpeed < 0.04) this.currentSpeed = 0;
    this.moving = this.currentSpeed > 0.2;
    this.speedNorm = Math.min(1, this.currentSpeed / JOG_SPEED);

    // Apply horizontal motion with deep-water guard & circle collisions
    if (hasMoveInput && this.currentSpeed > 0.01) {
      const stepDist = this.currentSpeed * clampedDt;
      let nextX = this.pos.x + moveDirX * stepDist;
      let nextZ = this.pos.z + moveDirZ * stepDist;

      // Deep-water check (skip when walking on bridge/wharf decks)
      const nextWalkY = getWalkableHeight(nextX, nextZ);
      const nextTerrainY = getTerrainHeight(nextX, nextZ);
      const nextOnDeck = nextWalkY > nextTerrainY + 0.08;
      if (!nextOnDeck && nextTerrainY < WATER_LEVEL - SHALLOW_WATER_DEPTH) {
        // Allow moving only if it gets shallower, otherwise slide along X or Z
        if (nextTerrainY <= currentTerrainY) {
          const tryXWalk = getWalkableHeight(nextX, this.pos.z);
          const tryXTerr = getTerrainHeight(nextX, this.pos.z);
          const canX =
            tryXWalk > tryXTerr + 0.08 || tryXTerr >= WATER_LEVEL - SHALLOW_WATER_DEPTH || tryXTerr > currentTerrainY;

          const tryZWalk = getWalkableHeight(this.pos.x, nextZ);
          const tryZTerr = getTerrainHeight(this.pos.x, nextZ);
          const canZ =
            tryZWalk > tryZTerr + 0.08 || tryZTerr >= WATER_LEVEL - SHALLOW_WATER_DEPTH || tryZTerr > currentTerrainY;

          if (canX) {
            nextZ = this.pos.z;
          } else if (canZ) {
            nextX = this.pos.x;
          } else {
            nextX = this.pos.x;
            nextZ = this.pos.z;
          }
        }
      }

      // Resolve solid obstacle collisions via CollisionWorld (with STATIC_COLLIDERS fallback)
      const activeWorld = collisionWorld ?? this.collisionWorld;
      const resolved = this.resolveCollisions(nextX, nextZ, extraColliders, activeWorld);
      const clampedWorld = clampToPlayableWorld(resolved.x, resolved.z);
      this.pos.x = clampedWorld.x;
      this.pos.z = clampedWorld.z;

      // Smoothly turn traveler to face movement direction
      const targetYaw = Math.atan2(moveDirX, moveDirZ);
      this.yaw = lerpAngle(this.yaw, targetYaw, 1 - Math.exp(-TURN_RATE * clampedDt));
    }

    // Vertical hop & strict terrain/bridge/wharf grounding
    const groundY = getWalkableHeight(this.pos.x, this.pos.z);
    if (!this.grounded) {
      this.velY -= GRAVITY * clampedDt;
      this.pos.y += this.velY * clampedDt;
      if (this.pos.y <= groundY) {
        this.pos.y = groundY;
        const impact = Math.min(1, Math.abs(this.velY) / 10);
        this.landingSquash = Math.max(this.landingSquash, impact * 0.24);
        this.velY = 0;
        this.grounded = true;
        // Soft landing footstep
        const cue = mapSurfaceToCue(getSurfaceType(this.pos.x, this.pos.z));
        this.store.getEventBus().emit('audio:cue', { cue, volume: 0.72 });
      }
    } else {
      // Smoothly hug slopes, bridge arch, and wharf steps
      const heightDiff = groundY - this.pos.y;
      if (Math.abs(heightDiff) < 1.2) {
        this.pos.y = groundY;
      } else {
        this.pos.y += heightDiff * (1 - Math.exp(-18 * clampedDt));
      }
      this.velY = 0;
    }

    // Footstep emitter synced to stride phase
    if (this.grounded && this.moving && !this.resting) {
      const strideFreq = jogging ? 10.6 : 7.2;
      this.stridePhase += clampedDt * strideFreq;
      const halfStep = Math.floor(this.stridePhase / Math.PI);
      if (halfStep !== this.lastFootstepHalf) {
        this.lastFootstepHalf = halfStep;
        const cue = mapSurfaceToCue(getSurfaceType(this.pos.x, this.pos.z));
        this.store.getEventBus().emit('audio:cue', {
          cue,
          volume: jogging ? 0.85 : 0.62,
        });
      }
    } else {
      this.lastFootstepHalf = Math.floor(this.stridePhase / Math.PI);
    }

    // Update wave timer & landing squash recovery
    if (this.waveTimer > 0) this.waveTimer = Math.max(0, this.waveTimer - clampedDt);
    if (this.landingSquash > 0) {
      this.landingSquash = Math.max(0, this.landingSquash - clampedDt * 1.45);
    }

    // Blend rest pose
    const targetRest = this.resting ? 1 : 0;
    this.restBlend += (targetRest - this.restBlend) * (1 - Math.exp(-7.5 * clampedDt));

    // Apply procedural character animation
    this.updateAnimation(elapsedSec, groundY, nightFactor);

    // Commit transform & sync to store
    this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.group.rotation.y = this.yaw;
    this.store.setPlayerTransform(this.pos, this.yaw, false);
  }

  private resolveCollisions(
    x: number,
    z: number,
    extraColliders?: WorldCollisionCircle[],
    collisionWorld?: CollisionWorld | null,
  ): { x: number; z: number } {
    let rx = x;
    let rz = z;
    const passCircles = (list: readonly WorldCollisionCircle[]): void => {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const minDist = c.radius + PLAYER_RADIUS;
        const dx = rx - c.x;
        const dz = rz - c.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          if (dist > 1e-5) {
            const push = minDist - dist;
            rx += (dx / dist) * push;
            rz += (dz / dist) * push;
          } else {
            rx += minDist;
          }
        }
      }
    };

    if (collisionWorld) {
      const worldRes = collisionWorld.resolveCircleMove(rx, rz, PLAYER_RADIUS, 4);
      rx = worldRes.x;
      rz = worldRes.z;
      if (extraColliders && extraColliders.length > 0) {
        passCircles(extraColliders);
        // Re-clamp against solid walls so dynamic NPCs never push player through geometry
        const finalRes = collisionWorld.resolveCircleMove(rx, rz, PLAYER_RADIUS, 2);
        rx = finalRes.x;
        rz = finalRes.z;
      }
      return { x: rx, z: rz };
    }

    // Fallback when no CollisionWorld is attached
    for (let iter = 0; iter < 2; iter++) {
      passCircles(STATIC_COLLIDERS);
      if (extraColliders && extraColliders.length > 0) {
        passCircles(extraColliders);
      }
    }
    return { x: rx, z: rz };
  }

  private updateAnimation(elapsedSec: number, groundY: number, nightFactor: number): void {
    const rest = this.restBlend;
    const active = 1 - rest;
    const moveFactor = this.moving ? Math.min(1, this.currentSpeed / WALK_SPEED) : 0;
    const jogFactor = Math.max(0, (this.currentSpeed - WALK_SPEED) / (JOG_SPEED - WALK_SPEED));

    // Squash / stretch for hop takeoff and landing
    let sy = 1 - this.landingSquash;
    let sx = 1 + this.landingSquash * 0.52;
    if (!this.grounded) {
      const stretch = Math.min(0.11, Math.abs(this.velY) * 0.015);
      sy = 1 + stretch;
      sx = 1 - stretch * 0.45;
    }
    this.visualRoot.scale.set(sx, sy, sx);

    // Shadow disc softens/shrinks slightly when jumping
    const altitude = Math.max(0, this.pos.y - groundY);
    const shadowScale = Math.max(0.55, 1 - altitude * 0.16);
    this.shadowDisc.scale.setScalar(shadowScale);
    this.shadowDisc.position.y = groundY - this.pos.y + 0.03;

    // Stride wave
    const s = Math.sin(this.stridePhase);
    const c = Math.cos(this.stridePhase);
    const breath = Math.sin(elapsedSec * 2.1);

    // Body height & lean
    const walkBob = Math.abs(c) * 0.055 * moveFactor * active;
    const sitDrop = -0.37 * rest;
    this.bodyPivot.position.y = 0.68 + walkBob + breath * 0.014 + sitDrop;
    this.bodyPivot.rotation.x =
      (0.08 * moveFactor + 0.12 * jogFactor) * active + 0.05 * rest;
    this.bodyPivot.rotation.z = s * 0.035 * moveFactor * active;

    // Legs (walk swing vs crossed-leg meditation pose)
    const legSwing = s * (0.48 + 0.24 * jogFactor) * moveFactor * active;
    this.leftLegPivot.position.y = 0.68 - 0.37 * rest;
    this.rightLegPivot.position.y = 0.68 - 0.37 * rest;
    this.leftLegPivot.rotation.x = legSwing - 1.38 * rest;
    this.rightLegPivot.rotation.x = -legSwing - 1.38 * rest;
    this.leftLegPivot.rotation.z = -0.28 * rest;
    this.rightLegPivot.rotation.z = 0.28 * rest;
    this.leftLegPivot.rotation.y = 0.32 * rest;
    this.rightLegPivot.rotation.y = -0.32 * rest;

    // Skirt gently billows during walk and spreads slightly when seated
    this.tunicSkirt.rotation.x = -0.1 * moveFactor * active - 0.14 * rest;
    this.tunicSkirt.scale.set(1 + rest * 0.22, 1 - rest * 0.22, 1 + rest * 0.22);

    // Left arm swings naturally / rests gently on knee
    const armSwing = -s * (0.52 + 0.26 * jogFactor) * moveFactor * active;
    this.leftArmPivot.rotation.x = armSwing - 0.45 * rest;
    this.leftArmPivot.rotation.z = 0.06 + 0.22 * rest + breath * 0.015;

    // Right arm swings, rests, OR waves warmly on NPC dialogue start
    if (this.waveTimer > 0) {
      const waveFade = Math.min(1, this.waveTimer * 2.5);
      const waveOsc = Math.sin(elapsedSec * 12.5) * 0.28;
      this.rightArmPivot.rotation.x = -0.35 * waveFade;
      this.rightArmPivot.rotation.z = (-2.35 + waveOsc) * waveFade;
    } else {
      this.rightArmPivot.rotation.x = -armSwing - 0.45 * rest;
      this.rightArmPivot.rotation.z = -0.06 - 0.22 * rest - breath * 0.015;
    }

    // Head serene idle / slight tilt when meditating
    this.headPivot.rotation.x = breath * 0.018 + 0.12 * rest - 0.04 * moveFactor * active;
    this.headPivot.rotation.y = Math.sin(elapsedSec * 0.8) * 0.04 * (1 - moveFactor);

    // Scarf & staff tassel react dynamically to breeze and speed
    const breeze = Math.sin(elapsedSec * 2.8) * 0.12;
    const flutter = Math.sin(elapsedSec * (5.5 + this.speedNorm * 8.0)) * (0.08 + this.speedNorm * 0.22);
    this.scarfUpperPivot.rotation.x = 0.12 + this.speedNorm * 0.82 + breeze + flutter * 0.5;
    this.scarfUpperPivot.rotation.z = Math.sin(elapsedSec * 1.9) * 0.09;
    this.scarfLowerPivot.rotation.x = 0.08 + this.speedNorm * 0.45 + flutter;
    this.staffTasselPivot.rotation.z = 0.48 + breeze * 0.9 + Math.sin(this.stridePhase) * 0.18 * moveFactor;

    // Subtle lantern swing while walking
    this.lanternPivot.rotation.x = Math.sin(this.stridePhase + 0.4) * 0.24 * moveFactor * active + breeze * 0.25;
    this.lanternPivot.rotation.z = Math.cos(this.stridePhase * 0.5) * 0.1 * moveFactor * active;

    // Keep waist lantern point light synced with standing/sitting pose & first-person visibility
    this.visualRoot.visible = !this.firstPersonHidden;
    this.shadowDisc.visible = !this.firstPersonHidden;
    this.lanternLight.position.set(
      this.firstPersonHidden ? 0 : -0.27,
      0.75 + walkBob - 0.37 * rest,
      this.firstPersonHidden ? 0.25 : 0.16,
    );

    // Warm lantern glow scales smoothly with dusk/night
    const nf = Math.max(0, Math.min(1, nightFactor));
    const flicker = 0.94 + Math.sin(elapsedSec * 6.5) * 0.04 + Math.sin(elapsedSec * 11.3) * 0.02;
    this.lanternBulbMat.emissiveIntensity = (0.35 + nf * 1.95) * flicker;
    this.lanternLight.intensity = (0.18 + nf * 2.9) * flicker;
    (this.lanternHalo.material as THREE.SpriteMaterial).opacity = (0.12 + nf * 0.58) * flicker;
    const haloSize = 0.55 + nf * 0.72;
    this.lanternHalo.scale.set(haloSize, haloSize, 1);
  }

  findNearestInteractable(
    candidates: readonly InteractableCandidate[],
    maxRange = 5.0,
  ): InteractableTarget | null {
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);

    let best: InteractableTarget | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (!c.available) continue;
      const dx = c.position.x - this.pos.x;
      const dz = c.position.z - this.pos.z;
      const dy = c.position.y - this.pos.y;
      const dist = Math.hypot(dx, dy * 0.45, dz);
      const limit = Math.min(c.maxDist, maxRange);
      if (dist > limit) continue;

      const hDist = Math.hypot(dx, dz) || 1;
      const dot = (dx / hDist) * fwdX + (dz / hDist) * fwdZ;
      // Gentle facing preference so looking toward an object selects it smoothly
      const facingPenalty = (1 - Math.max(-0.5, dot)) * 0.85;
      const score = dist + facingPenalty;

      if (score < bestScore) {
        bestScore = score;
        best = {
          id: c.id,
          kind: c.kind,
          labelVi: c.labelVi,
          subLabelVi: c.subLabelVi ?? '',
          position: { ...c.position },
          distance: dist,
        };
      }
    }

    return best;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (isEditableElement(e.target)) return;

    const snap = this.store.getSnapshot();
    const active = this.inputEnabled && snap.activeModal === 'none';

    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      if (active) e.preventDefault();
    }

    this.keys.add(e.code);

    if (!active || e.repeat) return;

    if (e.code === 'KeyR') {
      this.setResting(!this.resting);
      return;
    }

    if (e.code === 'Space') {
      if (this.resting) {
        this.setResting(false);
      } else if (this.grounded) {
        this.velY = JUMP_VELOCITY;
        this.grounded = false;
        this.landingSquash = 0;
        const cue = mapSurfaceToCue(getSurfaceType(this.pos.x, this.pos.z));
        this.store.getEventBus().emit('audio:cue', { cue, volume: 0.45 });
      }
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    for (const unsub of this.unsubs) unsub();
    this.unsubs.length = 0;

    this.scene.remove(this.group);
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.ownedTextures) t.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.ownedTextures.length = 0;
  }
}
