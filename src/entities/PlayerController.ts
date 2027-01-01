import * as THREE from 'three';
import type { GameStateStore } from '../state/GameState';
import type {
  AudioCueName,
  InteractableKind,
  InteractableTarget,
  PlayerActionKind,
  SurfaceType,
  Vec3,
  VehicleMode,
  WorldCollisionCircle,
} from '../types';
import type { CollisionWorld } from '../world/CollisionWorld';
import {
  COAST_START_Z,
  STATIC_COLLIDERS,
  WATERFALL_SPEC,
  WATER_LEVEL,
  WHARVES,
  clampToPlayableWorld,
  getInteriorAt,
  getRiverDistance,
  getRiverWidth,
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

const WALK_SPEED = 5.6;
const JOG_SPEED = 9.0;
const SWIM_SPEED = 4.4;
const SWIM_FAST_SPEED = 6.2;
const WADE_SPEED_FACTOR = 0.72;
const SWIM_ENTER_DEPTH = 0.85;
const SWIM_FLOAT_OFFSET = 0.52;
const LAND_VEHICLE_MAX_WATER_DEPTH = 1.25;
const BOAT_BEACH_DEPTH = 0.05;
const STEP_UP_ALLOWANCE = 1.05;
const GRAVITY = 22.0;
const JUMP_VELOCITY = 7.6;
const TURN_RATE = 11.0;

const JUMP_IGNORE_TAGS: ReadonlySet<string> = new Set(['low_parapet']);
const LOCKED_ACTION_KINDS: ReadonlySet<PlayerActionKind> = new Set<PlayerActionKind>([
  'fish_cast',
  'fish_reel',
  'pick',
  'pray',
  'strike',
  'pet',
  'sketch',
]);
const VEHICLE_TRANSITION_DURATION = 0.65;
const BOAT_BOARD_MAX_DIST = 6.5;

function easeOutCubic(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, 3);
}

/**
 * Returns true if the given world position is within 6.5m of navigable water or any dock/wharf,
 * including during flood rises.
 */
export function canBoardBoat(
  pos: Vec3,
  effectiveWaterLevel: number = WATER_LEVEL,
): boolean {
  // 1. Check proximity to any wharf / pier deck
  for (let i = 0; i < WHARVES.length; i++) {
    const w = WHARVES[i];
    const ax = w.basePos.x;
    const az = w.basePos.z;
    const bx = w.tipPos.x;
    const bz = w.tipPos.z;
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((pos.x - ax) * abx + (pos.z - az) * abz) / lenSq)) : 0;
    const cx = ax + abx * t;
    const cz = az + abz * t;
    if (Math.hypot(pos.x - cx, pos.z - cz) <= w.width * 0.5 + BOAT_BOARD_MAX_DIST) {
      return true;
    }
  }

  // 2. Check river bay / channel edge
  if (getRiverDistance(pos.x, pos.z) <= getRiverWidth(pos.z) * 0.5 + BOAT_BOARD_MAX_DIST) {
    return true;
  }

  // 3. Check southern coastal bay
  if (pos.z >= COAST_START_Z - BOAT_BOARD_MAX_DIST) {
    return true;
  }

  // 4. Check waterfall plunge pool
  if (
    Math.hypot(
      pos.x - WATERFALL_SPEC.poolCenter.x,
      pos.z - WATERFALL_SPEC.poolCenter.z,
    ) <=
    WATERFALL_SPEC.poolRadius + BOAT_BOARD_MAX_DIST
  ) {
    return true;
  }

  // 5. Check actual terrain water depth around player (covers seasonal floods!)
  if (effectiveWaterLevel - getTerrainHeight(pos.x, pos.z) > 0.05) {
    return true;
  }
  const radii = [3.25, BOAT_BOARD_MAX_DIST];
  for (let ri = 0; ri < radii.length; ri++) {
    const r = radii[ri];
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const sx = pos.x + Math.cos(ang) * r;
      const sz = pos.z + Math.sin(ang) * r;
      if (effectiveWaterLevel - getTerrainHeight(sx, sz) > 0.05) {
        return true;
      }
    }
  }
  return false;
}

interface VehicleSpeedProfile {
  walk: number;
  fast: number;
  radius: number;
  staminaDrainPerSec: number;
  turnRate: number;
}

const VEHICLE_PROFILES: Record<VehicleMode, VehicleSpeedProfile> = {
  foot: { walk: WALK_SPEED, fast: JOG_SPEED, radius: 0.48, staminaDrainPerSec: 4.8, turnRate: TURN_RATE },
  horse: { walk: 11.5, fast: 15.0, radius: 0.62, staminaDrainPerSec: 4.2, turnRate: 7.5 },
  ox_cart: { walk: 8.5, fast: 11.5, radius: 0.78, staminaDrainPerSec: 2.8, turnRate: 5.2 },
  sampan: { walk: 9.5, fast: 13.5, radius: 0.72, staminaDrainPerSec: 3.8, turnRate: 6.2 },
  sailboat: { walk: 12.5, fast: 17.5, radius: 0.85, staminaDrainPerSec: 2.5, turnRate: 4.4 },
};

function isWaterVehicle(mode: VehicleMode): boolean {
  return mode === 'sampan' || mode === 'sailboat';
}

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
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#ebd398');
    grad.addColorStop(0.7, '#e2c27e');
    grad.addColorStop(1, '#cfa95f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    for (let y = 10; y < size; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.strokeStyle = y % 28 === 10 ? 'rgba(148, 108, 48, 0.44)' : 'rgba(255, 244, 208, 0.34)';
      ctx.lineWidth = y % 28 === 10 ? 2.2 : 1.1;
      ctx.stroke();
    }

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

interface HorseRig {
  root: THREE.Group;
  body: THREE.Group;
  neckPivot: THREE.Group;
  tailPivot: THREE.Group;
  legs: THREE.Group[];
}

interface OxCartRig {
  root: THREE.Group;
  wheelL: THREE.Group;
  wheelR: THREE.Group;
  oxLegs: THREE.Group[];
  oxTail: THREE.Group;
}

interface SampanRig {
  root: THREE.Group;
  oarPivot: THREE.Group;
  lanternMat: THREE.MeshStandardMaterial;
  emberMat: THREE.MeshStandardMaterial;
}

interface SailboatRig {
  root: THREE.Group;
  sailPivot: THREE.Group;
  pennant: THREE.Mesh;
  lanternMat: THREE.MeshStandardMaterial;
}

export class PlayerController {
  readonly group: THREE.Group;

  private readonly scene: THREE.Scene;
  private readonly store: GameStateStore;
  private readonly visualRoot: THREE.Group;
  private readonly vehicleRoot: THREE.Group;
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
  private readonly rippleRing: THREE.Mesh;
  private readonly rippleRingMat: THREE.MeshBasicMaterial;
  private readonly rippleRing2: THREE.Mesh;
  private readonly rippleRing2Mat: THREE.MeshBasicMaterial;

  // Curved V-wake trailing arms for sampan / sailboat
  private readonly wakeGroup: THREE.Group;
  private readonly wakeArmL: THREE.Mesh;
  private readonly wakeArmR: THREE.Mesh;
  private readonly wakeMat: THREE.MeshBasicMaterial;
  private readonly wakeCrest: THREE.Mesh;
  private readonly wakeCrestMat: THREE.MeshBasicMaterial;

  // Slender 3D bamboo fishing rod + bobber line (shown when fishingState !== 'idle')
  private readonly fishingRodGroup: THREE.Group;
  private readonly fishingRodTip: THREE.Object3D;
  private readonly bobberGroup: THREE.Group;
  private readonly bobberRipple: THREE.Mesh;
  private readonly bobberRippleMat: THREE.MeshBasicMaterial;
  private readonly fishingLine: THREE.Line;
  private readonly fishingLinePositions: Float32Array;

  private readonly horseRig: HorseRig;
  private readonly oxCartRig: OxCartRig;
  private readonly sampanRig: SampanRig;
  private readonly sailboatRig: SailboatRig;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly unsubs: Array<() => void> = [];

  private pos: Vec3 = { x: 0, y: 0, z: 0 };
  private yaw = Math.PI;
  private velY = 0;
  private grounded = true;
  private moving = false;
  private speedNorm = 0;
  private currentSpeed = 0;
  private resting = false;
  private restBlend = 0;
  private isSwimming = false;
  private swimBlend = 0;
  private inShallowWater = false;
  private isSheltered = false;
  private currentInteriorId: string | null = null;
  private currentWaterLevel = WATER_LEVEL;
  private vehicleMode: VehicleMode = 'foot';
  private stamina = 100;
  private staminaExhausted = false;
  private lastSyncedStamina = 100;
  private jumpGraceTimer = 0;
  private inputEnabled = true;
  private firstPersonHidden = false;
  private collisionWorld: CollisionWorld | null = null;

  // Interaction action animation state
  private actionKind: PlayerActionKind | null = null;
  private actionTimer = 0;
  private actionDuration = 0.85;
  private actionMidpointFired = false;
  private actionOnMidpoint: (() => void) | null = null;

  // Smooth mount/dismount transition state
  private vehicleTransitionTimer = 0;
  private vehicleTransitionKind: 'mount' | 'dismount' | 'switch' | null = null;
  private hasInitializedVehicle = false;

  private stridePhase = 0;
  private lastFootstepHalf = 0;
  private cartWheelAngle = 0;
  private landingSquash = 0;
  private waveTimer = 0;
  private ripplePhase = 0;
  private swimCueTimer = 0;
  private boatCueTimer = 0;
  private readonly rodTipWorldTemp = new THREE.Vector3();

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

    this.vehicleRoot = new THREE.Group();
    this.group.add(this.vehicleRoot);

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

    const castAll = (mesh: THREE.Mesh, receive = true): THREE.Mesh => {
      mesh.castShadow = true;
      mesh.receiveShadow = receive;
      return mesh;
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

    // Subtle expanding water ripple rings (visible while wading, swimming, or boating)
    this.rippleRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe6f6f4,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.rippleRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.45, 0.56, 28)), this.rippleRingMat);
    this.rippleRing.rotation.x = -Math.PI / 2;
    this.rippleRing.visible = false;
    this.group.add(this.rippleRing);

    this.rippleRing2Mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd9f0ee,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.rippleRing2 = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.45, 0.54, 28)), this.rippleRing2Mat);
    this.rippleRing2.rotation.x = -Math.PI / 2;
    this.rippleRing2.visible = false;
    this.group.add(this.rippleRing2);

    // Curved V-wake trailing arms for moving sampan / sailboat
    this.wakeGroup = new THREE.Group();
    this.wakeGroup.visible = false;
    this.wakeMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xeef9f7,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const buildWakeWingGeo = (side: -1 | 1): THREE.BufferGeometry => {
      const geo = trackGeo(new THREE.PlaneGeometry(0.28, 3.8, 2, 10));
      geo.rotateX(-Math.PI / 2);
      const attr = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const px = attr.getX(i);
        const pz = attr.getZ(i);
        const t = (pz + 1.9) / 3.8; // 0 = bow/front (+Z), 1 = trailing stern (-Z)
        const spread = 0.22 + Math.pow(t, 1.15) * 1.95;
        const widthScale = 0.45 + Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.85) * 1.65;
        attr.setX(i, px * widthScale + side * spread);
        attr.setZ(i, -t * 3.8);
      }
      geo.computeVertexNormals();
      return geo;
    };
    this.wakeArmL = new THREE.Mesh(buildWakeWingGeo(-1), this.wakeMat);
    this.wakeArmR = new THREE.Mesh(buildWakeWingGeo(1), this.wakeMat);
    this.wakeCrestMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.wakeCrest = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.4, 0.56, 18, 1, -Math.PI * 0.35, Math.PI * 0.7)), this.wakeCrestMat);
    this.wakeCrest.rotation.x = -Math.PI / 2;
    this.wakeCrest.rotation.z = Math.PI * 0.5;
    this.wakeGroup.add(this.wakeArmL, this.wakeArmR, this.wakeCrest);
    this.group.add(this.wakeGroup);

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

    this.tunicSkirt = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.36, 0.48, 14)), matJade),
    );
    this.tunicSkirt.position.y = -0.14;
    this.bodyPivot.add(this.tunicSkirt);

    const skirtTrim = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.352, 0.368, 0.055, 14)), matCream),
    );
    skirtTrim.position.y = -0.22;
    this.tunicSkirt.add(skirtTrim);

    const torso = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.235, 0.245, 0.54, 14)), matJade),
    );
    torso.position.y = 0.29;
    this.bodyPivot.add(torso);

    const lapel = castAll(
      new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.32, 0.06)), matCream),
    );
    lapel.position.set(0, 0.37, 0.2);
    lapel.rotation.x = -0.05;
    this.bodyPivot.add(lapel);

    const sash = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.258, 0.256, 0.11, 14)), matSash),
    );
    sash.position.y = 0.08;
    this.bodyPivot.add(sash);

    const sashKnot = castAll(
      new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.065, 10, 8)), matSash),
    );
    sashKnot.position.set(0, 0.08, -0.255);
    this.bodyPivot.add(sashKnot);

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

    // Arms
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

    // Slender 3D Bamboo Fishing Rod attached to right hand (hidden until fishing)
    const matBambooRod = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb99852, roughness: 0.72, metalness: 0.04 }),
    );
    const matRodNode = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6e5226, roughness: 0.8 }),
    );
    this.fishingRodGroup = new THREE.Group();
    this.fishingRodGroup.position.set(0, -0.37, 0.04);
    this.fishingRodGroup.rotation.x = Math.PI * 0.36;
    this.fishingRodGroup.visible = false;

    const rodButt = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.024, 0.85, 8)), matBambooRod),
    );
    rodButt.position.set(0, 0.38, 0);
    this.fishingRodGroup.add(rodButt);

    const rodMid = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.018, 1.05, 7)), matBambooRod),
    );
    rodMid.position.set(0, 1.28, -0.02);
    rodMid.rotation.x = 0.05;
    this.fishingRodGroup.add(rodMid);

    const rodTipSeg = castAll(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.005, 0.012, 1.1, 6)), matBambooRod),
    );
    rodTipSeg.position.set(0, 2.28, -0.09);
    rodTipSeg.rotation.x = 0.12;
    this.fishingRodGroup.add(rodTipSeg);

    const knot1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 7)), matRodNode);
    knot1.position.set(0, 0.8, 0);
    const knot2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.026, 7)), matRodNode);
    knot2.position.set(0, 1.78, -0.045);
    this.fishingRodGroup.add(knot1, knot2);

    this.fishingRodTip = new THREE.Object3D();
    this.fishingRodTip.position.set(0, 2.8, -0.17);
    this.fishingRodGroup.add(this.fishingRodTip);
    this.rightArmPivot.add(this.fishingRodGroup);

    // Floating red-white painted bobber + soft water ripple in world space
    this.bobberGroup = new THREE.Group();
    this.bobberGroup.visible = false;
    const matBobberTop = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd94b3b, roughness: 0.45 }),
    );
    const matBobberBot = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf6f0e2, roughness: 0.55 }),
    );
    const bobberTop = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.068, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      matBobberTop,
    );
    const bobberBot = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.068, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
      matBobberBot,
    );
    const bobberStem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.14, 6)),
      matBambooRod,
    );
    bobberStem.position.y = 0.09;
    this.bobberRippleMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xeaf8f6,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.bobberRipple = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(0.11, 0.16, 20)),
      this.bobberRippleMat,
    );
    this.bobberRipple.rotation.x = -Math.PI / 2;
    this.bobberRipple.position.y = 0.015;
    this.bobberGroup.add(bobberTop, bobberBot, bobberStem, this.bobberRipple);
    this.scene.add(this.bobberGroup);

    // Fishing line connecting rod tip to floating bobber (8-segment gentle catenary)
    this.fishingLinePositions = new Float32Array(9 * 3);
    const lineGeo = trackGeo(new THREE.BufferGeometry());
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.fishingLinePositions, 3));
    const lineMat = trackMat(
      new THREE.LineBasicMaterial({
        color: 0xf4f0e4,
        transparent: true,
        opacity: 0.72,
      }),
    );
    this.fishingLine = new THREE.Line(lineGeo, lineMat);
    this.fishingLine.frustumCulled = false;
    this.fishingLine.visible = false;
    this.scene.add(this.fishingLine);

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

    // Waist Lantern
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

    this.lanternLight = new THREE.PointLight(0xffb85c, 0.35, 9.5, 1.8);
    this.lanternLight.position.set(-0.27, 0.75, 0.16);
    this.lanternLight.castShadow = false;
    this.group.add(this.lanternLight);

    // Build stylized 3D vehicle rigs
    this.horseRig = this.buildHorseRig(trackGeo, trackMat, castAll, matBrass, matTassel);
    this.oxCartRig = this.buildOxCartRig(trackGeo, trackMat, castAll, matBrass, matNonLa);
    this.sampanRig = this.buildSampanRig(trackGeo, trackMat, castAll, matBrass, matNonLa);
    this.sailboatRig = this.buildSailboatRig(trackGeo, trackMat, castAll, matBrass, matTassel);

    this.vehicleRoot.add(
      this.horseRig.root,
      this.oxCartRig.root,
      this.sampanRig.root,
      this.sailboatRig.root,
    );
    this.applyVehicleVisibility();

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
      bus.on('vehicle:changed', ({ mode }) => {
        if (this.vehicleMode !== mode) {
          this.applyVehicleModeInternal(mode);
        }
      }),
    );
  }

  private buildHorseRig(
    trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
    trackMat: <T extends THREE.Material>(m: T) => T,
    castAll: (m: THREE.Mesh, r?: boolean) => THREE.Mesh,
    matBrass: THREE.Material,
    matBlanket: THREE.Material,
  ): HorseRig {
    const root = new THREE.Group();
    root.name = 'vehicle_horse';
    const body = new THREE.Group();
    body.position.set(0, 1.02, 0);
    root.add(body);

    const matCoat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x824927, roughness: 0.78, metalness: 0.03 }),
    );
    const matDark = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2e1a12, roughness: 0.85, metalness: 0.02 }),
    );
    const matLeather = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x56321b, roughness: 0.7, metalness: 0.08 }),
    );
    const matBlaze = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf0e5d1, roughness: 0.85 }),
    );

    // Barrel torso + rounded chest & rump
    const torso = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.64, 0.56, 1.48)), matCoat));
    body.add(torso);
    const chest = castAll(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.35, 12, 10)), matCoat));
    chest.position.set(0, 0.0, 0.68);
    chest.scale.set(0.95, 0.9, 1.05);
    body.add(chest);
    const rump = castAll(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.34, 12, 10)), matCoat));
    rump.position.set(0, 0.03, -0.68);
    rump.scale.set(0.95, 0.92, 1.0);
    body.add(rump);

    // Saddle blanket & leather saddle
    const blanket = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 0.24, 0.72)), matBlanket));
    blanket.position.set(0, 0.22, -0.02);
    body.add(blanket);
    const saddle = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.66, 0.14, 0.56)), matLeather));
    saddle.position.set(0, 0.32, -0.04);
    body.add(saddle);
    const pommel = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.18, 0.1)), matBrass));
    pommel.position.set(0, 0.38, 0.24);
    body.add(pommel);

    // Neck & expressive head
    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, 0.16, 0.72);
    body.add(neckPivot);

    const neck = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.27, 0.72, 10)), matCoat));
    neck.position.set(0, 0.3, 0.16);
    neck.rotation.x = 0.52;
    neckPivot.add(neck);

    const mane = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.68, 0.16)), matDark));
    mane.position.set(0, 0.34, 0.02);
    mane.rotation.x = 0.52;
    neckPivot.add(mane);

    const head = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.28, 0.58)), matCoat));
    head.position.set(0, 0.56, 0.52);
    head.rotation.x = 0.32;
    neckPivot.add(head);

    const blaze = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.06, 0.42)), matBlaze);
    blaze.position.set(0, 0.67, 0.58);
    blaze.rotation.x = 0.32;
    neckPivot.add(blaze);

    const earGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.16, 6));
    const earL = castAll(new THREE.Mesh(earGeo, matCoat));
    earL.position.set(-0.09, 0.74, 0.33);
    earL.rotation.x = -0.15;
    const earR = castAll(new THREE.Mesh(earGeo, matCoat));
    earR.position.set(0.09, 0.74, 0.33);
    earR.rotation.x = -0.15;
    neckPivot.add(earL, earR);

    // Flowing tail
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.12, -0.96);
    body.add(tailPivot);
    const tail = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.05, 0.72, 8)), matDark));
    tail.position.set(0, -0.32, -0.14);
    tail.rotation.x = 0.38;
    tailPivot.add(tail);

    // 4 galloping legs
    const legOffsets: Array<[number, number]> = [
      [-0.22, 0.58],
      [0.22, 0.58],
      [-0.22, -0.58],
      [0.22, -0.58],
    ];
    const legs: THREE.Group[] = [];
    for (const [lx, lz] of legOffsets) {
      const lp = new THREE.Group();
      lp.position.set(lx, -0.16, lz);
      const upper = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.095, 0.072, 0.48, 8)), matCoat));
      upper.position.y = -0.22;
      lp.add(upper);
      const lower = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.056, 0.42, 8)), matDark));
      lower.position.y = -0.6;
      lp.add(lower);
      const hoof = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.065, 0.075, 0.1, 8)), matDark));
      hoof.position.y = -0.82;
      lp.add(hoof);
      body.add(lp);
      legs.push(lp);
    }

    return { root, body, neckPivot, tailPivot, legs };
  }

  private buildOxCartRig(
    trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
    trackMat: <T extends THREE.Material>(m: T) => T,
    castAll: (m: THREE.Mesh, r?: boolean) => THREE.Mesh,
    matBrass: THREE.Material,
    matBamboo: THREE.Material,
  ): OxCartRig {
    const root = new THREE.Group();
    root.name = 'vehicle_ox_cart';

    const matWood = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x764c2b, roughness: 0.88, metalness: 0.03 }),
    );
    const matDarkWood = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4b2f19, roughness: 0.9, metalness: 0.02 }),
    );
    const matOx = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6f5540, roughness: 0.86, metalness: 0.02 }),
    );
    const matHorn = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xdccbb0, roughness: 0.65 }),
    );
    const matCrate = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb6894b, roughness: 0.85 }),
    );
    const matSack = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd8cba8, roughness: 0.92 }),
    );

    // Cart bed
    const bed = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.14, 1.95)), matWood));
    bed.position.set(0, 0.72, -0.35);
    root.add(bed);

    const railL = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.42, 1.95)), matWood));
    railL.position.set(-0.69, 0.96, -0.35);
    const railR = railL.clone();
    railR.position.x = 0.69;
    root.add(railL, railR);

    // Woven arched bamboo canopy
    const canopy = castAll(
      new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.84, 0.84, 1.48, 16, 1, true, 0, Math.PI)),
        matBamboo,
      ),
    );
    canopy.rotation.z = Math.PI * 0.5;
    canopy.rotation.y = Math.PI * 0.5;
    canopy.position.set(0, 1.12, -0.58);
    root.add(canopy);

    // Cargo crate & rice sack inside cart
    const crate = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.46, 0.56)), matCrate));
    crate.position.set(-0.28, 1.02, -0.68);
    const sack = castAll(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 10, 8)), matSack));
    sack.scale.set(1.0, 0.78, 1.25);
    sack.position.set(0.28, 0.96, -0.68);
    root.add(crate, sack);

    // Driver bench
    const bench = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.36, 0.1, 0.44)), matDarkWood));
    bench.position.set(0, 0.95, 0.35);
    root.add(bench);

    // Twin shafts forward to ox yoke
    const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.05, 2.0, 8));
    const shaftL = castAll(new THREE.Mesh(shaftGeo, matDarkWood));
    shaftL.rotation.x = Math.PI * 0.5;
    shaftL.position.set(-0.46, 0.76, 1.35);
    const shaftR = shaftL.clone();
    shaftR.position.x = 0.46;
    const yoke = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.08, 0.1)), matDarkWood));
    yoke.position.set(0, 1.02, 1.98);
    root.add(shaftL, shaftR, yoke);

    // 2 spinning spoked wheels
    const buildWheel = (xOffset: number): THREE.Group => {
      const wg = new THREE.Group();
      wg.position.set(xOffset, 0.66, -0.35);
      const rim = castAll(new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.62, 0.055, 8, 20)), matDarkWood));
      rim.rotation.y = Math.PI * 0.5;
      wg.add(rim);
      const hub = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 10)), matBrass));
      hub.rotation.z = Math.PI * 0.5;
      wg.add(hub);
      for (let i = 0; i < 8; i++) {
        const spoke = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 1.18, 0.045)), matWood));
        spoke.rotation.x = (i / 8) * Math.PI;
        wg.add(spoke);
      }
      return wg;
    };
    const wheelL = buildWheel(-0.82);
    const wheelR = buildWheel(0.82);
    root.add(wheelL, wheelR);

    // Sturdy Ox pulling in front
    const ox = new THREE.Group();
    ox.position.set(0, 0.82, 1.72);
    root.add(ox);

    const oxBody = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.66, 1.24)), matOx));
    ox.add(oxBody);
    const oxHump = castAll(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 10, 8)), matOx));
    oxHump.position.set(0, 0.3, 0.34);
    ox.add(oxHump);
    const oxHead = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.38, 0.48)), matOx));
    oxHead.position.set(0, 0.12, 0.78);
    ox.add(oxHead);
    const hornGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.36, 7));
    const hornL = castAll(new THREE.Mesh(hornGeo, matHorn));
    hornL.position.set(-0.26, 0.34, 0.74);
    hornL.rotation.z = 0.72;
    const hornR = castAll(new THREE.Mesh(hornGeo, matHorn));
    hornR.position.set(0.26, 0.34, 0.74);
    hornR.rotation.z = -0.72;
    ox.add(hornL, hornR);

    const oxTail = new THREE.Group();
    oxTail.position.set(0, 0.16, -0.62);
    ox.add(oxTail);
    const tMesh = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.025, 0.56, 6)), matOx));
    tMesh.position.set(0, -0.26, -0.05);
    oxTail.add(tMesh);

    const oxLegs: THREE.Group[] = [];
    for (const [lx, lz] of [
      [-0.25, 0.42],
      [0.25, 0.42],
      [-0.25, -0.42],
      [0.25, -0.42],
    ]) {
      const lp = new THREE.Group();
      lp.position.set(lx, -0.22, lz);
      const leg = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.07, 0.62, 8)), matOx));
      leg.position.y = -0.3;
      lp.add(leg);
      ox.add(lp);
      oxLegs.push(lp);
    }

    return { root, wheelL, wheelR, oxLegs, oxTail };
  }

  private buildSampanRig(
    trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
    trackMat: <T extends THREE.Material>(m: T) => T,
    castAll: (m: THREE.Mesh, r?: boolean) => THREE.Mesh,
    matBrass: THREE.Material,
    matBamboo: THREE.Material,
  ): SampanRig {
    const root = new THREE.Group();
    root.name = 'vehicle_sampan';

    const matHull = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6b4324, roughness: 0.85, metalness: 0.03 }),
    );
    const matTrim = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x452815, roughness: 0.88 }),
    );
    const matBrazier = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.72, metalness: 0.4 }),
    );
    const emberMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff9238,
        emissive: 0xff5a1f,
        emissiveIntensity: 0.9,
        roughness: 0.5,
      }),
    );
    const lanternMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe29b,
        emissive: 0xffaa3d,
        emissiveIntensity: 0.85,
        roughness: 0.3,
      }),
    );

    // Curved wooden hull bottom & sides
    const floor = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.12, 0.14, 2.75)), matHull));
    floor.position.set(0, 0.06, 0);
    root.add(floor);

    const sideL = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.42, 2.85)), matHull));
    sideL.position.set(-0.62, 0.24, 0);
    sideL.rotation.z = 0.24;
    const sideR = sideL.clone();
    sideR.position.x = 0.62;
    sideR.rotation.z = -0.24;
    root.add(sideL, sideR);

    // Upturned bow & stern
    const bow = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.86, 0.16, 1.05)), matTrim));
    bow.position.set(0, 0.34, 1.65);
    bow.rotation.x = -0.45;
    const stern = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.16, 0.95)), matTrim));
    stern.position.set(0, 0.3, -1.62);
    stern.rotation.x = 0.4;
    root.add(bow, stern);

    // Small cooking brazier with glowing embers
    const brazier = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.14, 0.24, 10)), matBrazier));
    brazier.position.set(-0.26, 0.24, -0.72);
    const ember = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 8, 6)), emberMat);
    ember.scale.set(1, 0.55, 1);
    ember.position.set(-0.26, 0.36, -0.72);
    root.add(brazier, ember);

    // Warm bow lantern on curved bamboo hook
    const hook = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.032, 1.05, 6)), matBamboo));
    hook.position.set(0, 0.85, 1.95);
    hook.rotation.x = 0.25;
    const lCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 0.05, 8)), matBrass);
    lCap.position.set(0, 1.24, 2.15);
    const lGlow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 10, 8)), lanternMat);
    lGlow.scale.set(0.9, 1.2, 0.9);
    lGlow.position.set(0, 1.08, 2.15);
    root.add(hook, lCap, lGlow);

    // Low rear bamboo canopy arch
    const arch = castAll(
      new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.7, 0.7, 1.15, 14, 1, true, 0, Math.PI)),
        matBamboo,
      ),
    );
    arch.rotation.z = Math.PI * 0.5;
    arch.rotation.y = Math.PI * 0.5;
    arch.position.set(0, 0.52, -0.68);
    root.add(arch);

    // Animated bamboo paddle oar
    const oarPivot = new THREE.Group();
    oarPivot.position.set(0.68, 0.42, 0.2);
    root.add(oarPivot);
    const oarShaft = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 1.95, 6)), matBamboo));
    oarShaft.rotation.z = -1.05;
    oarShaft.position.set(0.7, -0.22, 0);
    const blade = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.04, 0.19)), matTrim));
    blade.rotation.z = -1.05;
    blade.position.set(1.24, -0.52, 0);
    oarPivot.add(oarShaft, blade);

    return { root, oarPivot, lanternMat, emberMat };
  }

  private buildSailboatRig(
    trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
    trackMat: <T extends THREE.Material>(m: T) => T,
    castAll: (m: THREE.Mesh, r?: boolean) => THREE.Mesh,
    matBrass: THREE.Material,
    matPennant: THREE.Material,
  ): SailboatRig {
    const root = new THREE.Group();
    root.name = 'vehicle_sailboat';

    const matHull = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5c361e, roughness: 0.82, metalness: 0.04 }),
    );
    const matDeck = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8e5d35, roughness: 0.86 }),
    );
    const matSail = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8a85e,
        roughness: 0.84,
        side: THREE.DoubleSide,
      }),
    );
    const matBatten = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x623b1e, roughness: 0.88 }),
    );
    const lanternMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe4a0,
        emissive: 0xffa838,
        emissiveIntensity: 0.9,
        roughness: 0.3,
      }),
    );

    // Grand wooden hull
    const hullBase = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.72, 4.9)), matHull));
    hullBase.position.set(0, 0.28, 0);
    root.add(hullBase);
    const deck = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.02, 0.14, 4.6)), matDeck));
    deck.position.set(0, 0.66, 0);
    root.add(deck);

    // Swept bowsprit & raised stern cabin deck
    const bow = castAll(new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.18, 1.8, 4)), matHull));
    bow.rotation.x = Math.PI * 0.5;
    bow.rotation.y = Math.PI * 0.25;
    bow.scale.set(1.25, 1.0, 0.52);
    bow.position.set(0, 0.38, 3.05);
    root.add(bow);

    const sternDeck = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.98, 0.52, 1.55)), matHull));
    sternDeck.position.set(0, 0.94, -1.55);
    root.add(sternDeck);

    // Tall mast
    const mast = castAll(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 6.4, 10)), matBatten));
    mast.position.set(0, 3.7, 0.35);
    root.add(mast);

    // Billowing ribbed junk sail
    const sailPivot = new THREE.Group();
    sailPivot.position.set(0, 1.65, 0.35);
    root.add(sailPivot);

    const sailGeo = trackGeo(new THREE.PlaneGeometry(3.2, 4.3, 8, 8));
    const sPos = sailGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sPos.count; i++) {
      const px = sPos.getX(i);
      const py = sPos.getY(i);
      // Graceful junk-sail billow outward along +Z
      const billow =
        Math.cos((px / 1.6) * Math.PI * 0.45) *
        Math.cos((py / 2.15) * Math.PI * 0.42) *
        0.58;
      sPos.setZ(i, billow);
    }
    sailGeo.computeVertexNormals();
    const sailMesh = castAll(new THREE.Mesh(sailGeo, matSail));
    sailMesh.position.set(0, 2.25, 0.14);
    sailPivot.add(sailMesh);

    for (let b = -2; b <= 2; b++) {
      const batten = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.32, 0.06, 0.06)), matBatten));
      batten.position.set(0, 2.25 + b * 0.85, 0.38 - Math.abs(b) * 0.08);
      sailPivot.add(batten);
    }

    // Masthead pennant flag
    const pennant = castAll(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.36, 1.05)), matPennant));
    pennant.position.set(0, 6.72, -0.52);
    root.add(pennant);

    // Bow lantern
    const lPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6)), matBrass);
    lPole.position.set(0, 1.2, 3.25);
    const lOrb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 10, 8)), lanternMat);
    lOrb.position.set(0, 1.75, 3.25);
    root.add(lPole, lOrb);

    return { root, sailPivot, pennant, lanternMat };
  }

  private applyVehicleVisibility(): void {
    this.horseRig.root.visible = this.vehicleMode === 'horse';
    this.oxCartRig.root.visible = this.vehicleMode === 'ox_cart';
    this.sampanRig.root.visible = this.vehicleMode === 'sampan';
    this.sailboatRig.root.visible = this.vehicleMode === 'sailboat';
  }

  private applyVehicleModeInternal(mode: VehicleMode): void {
    const prevMode = this.vehicleMode;
    this.vehicleMode = mode;
    this.applyVehicleVisibility();
    if (this.hasInitializedVehicle && prevMode !== mode) {
      this.vehicleTransitionTimer = VEHICLE_TRANSITION_DURATION;
      this.vehicleTransitionKind =
        mode === 'foot' ? 'dismount' : prevMode === 'foot' ? 'mount' : 'switch';
    }
    this.hasInitializedVehicle = true;
    if (mode !== 'foot') {
      if (this.resting) {
        this.resting = false;
        this.restBlend = 0;
        this.store.setIsSitting(false);
      }
      if (this.isSwimming) {
        this.isSwimming = false;
        this.store.setIsSwimming(false);
      }
      if (this.actionKind) {
        this.clearActionAnim();
      }
    }
    // Re-seat smoothly onto the proper surface height
    const groundY = getWalkableHeight(this.pos.x, this.pos.z);
    if (isWaterVehicle(mode)) {
      this.pos.y = Math.max(this.currentWaterLevel, groundY);
    } else {
      this.pos.y = groundY;
    }
    this.velY = 0;
    this.grounded = true;
    this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
  }

  canBoardBoat(effectiveWaterLevel: number = this.currentWaterLevel): boolean {
    return canBoardBoat(this.pos, effectiveWaterLevel);
  }

  getVehicleTransitionProgress(): number {
    if (!this.vehicleTransitionKind || this.vehicleTransitionTimer <= 0) return 1;
    return 1 - Math.max(0, Math.min(1, this.vehicleTransitionTimer / VEHICLE_TRANSITION_DURATION));
  }

  playAction(
    kind: PlayerActionKind,
    durationSec = 0.85,
    onMidpoint?: () => void,
  ): void {
    const dur = Math.max(0.2, Number.isFinite(durationSec) ? durationSec : 0.85);
    this.actionKind = kind;
    this.actionTimer = 0;
    this.actionDuration = dur;
    this.actionMidpointFired = false;
    this.actionOnMidpoint = onMidpoint ?? null;
    if (kind === 'wave') {
      this.waveTimer = dur;
    }
    if (this.resting && kind !== 'sketch' && kind !== 'pray' && kind !== 'wave') {
      this.setResting(false);
    }
    if (LOCKED_ACTION_KINDS.has(kind)) {
      this.moving = false;
      this.currentSpeed = 0;
      this.speedNorm = 0;
    }
    this.store.setActiveActionAnim(kind, dur);
  }

  isPlayingAction(): boolean {
    return this.actionKind !== null;
  }

  getActiveActionKind(): PlayerActionKind | null {
    return this.actionKind;
  }

  private clearActionAnim(): void {
    this.actionKind = null;
    this.actionTimer = 0;
    this.actionMidpointFired = false;
    this.actionOnMidpoint = null;
    if (this.store.getSnapshot().activeActionAnim !== null) {
      this.store.setActiveActionAnim(null);
    }
  }

  setVehicleMode(mode: VehicleMode): void {
    if (this.vehicleMode === mode) return;
    this.applyVehicleModeInternal(mode);
    // Sync store if already unlocked (if locked, local visual still respects caller)
    if (this.store.hasVehicle(mode)) {
      this.store.setVehicleMode(mode);
    }
  }

  getVehicleMode(): VehicleMode {
    return this.vehicleMode;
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

  getIsSwimming(): boolean {
    return this.isSwimming;
  }

  getIsSheltered(): boolean {
    return this.isSheltered;
  }

  setCollisionWorld(world: CollisionWorld | null): void {
    this.collisionWorld = world;
  }

  setFirstPersonHidden(hidden: boolean): void {
    this.firstPersonHidden = hidden;
    this.visualRoot.visible = !hidden;
    this.vehicleRoot.visible = !hidden;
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
    if (resting && this.vehicleMode !== 'foot') return;
    this.resting = resting;
    if (resting) {
      this.moving = false;
      this.currentSpeed = 0;
    }
    this.store.setIsSitting(resting);
  }

  sitAt(pos: Vec3, facingYaw: number, labelVi?: string): void {
    if (this.vehicleMode !== 'foot') {
      this.applyVehicleModeInternal('foot');
    }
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
    this.isSwimming = false;
    this.store.setIsSwimming(false);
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
    this.playAction('wave', 1.6);
  }

  teleportTo(pos: Vec3, yaw?: number): void {
    const clamped = clampToPlayableWorld(pos.x, pos.z);
    const groundY = getWalkableHeight(clamped.x, clamped.z);
    const y = isWaterVehicle(this.vehicleMode)
      ? Math.max(this.currentWaterLevel, groundY)
      : groundY;
    this.pos = { x: clamped.x, y, z: clamped.z };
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
    this.vehicleMode = snap.vehicleMode;
    this.hasInitializedVehicle = true;
    this.stamina = snap.stamina;
    this.staminaExhausted = snap.stamina <= 0.5;
    this.lastSyncedStamina = snap.stamina;
    this.currentWaterLevel = snap.effectiveWaterLevel ?? WATER_LEVEL;
    this.applyVehicleVisibility();
    const clamped = clampToPlayableWorld(snap.playerPos.x, snap.playerPos.z);
    const groundY = getWalkableHeight(clamped.x, clamped.z);
    this.pos = {
      x: clamped.x,
      y: isWaterVehicle(this.vehicleMode)
        ? Math.max(this.currentWaterLevel, groundY)
        : groundY,
      z: clamped.z,
    };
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
    effectiveWaterLevel: number = WATER_LEVEL,
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    this.currentWaterLevel = effectiveWaterLevel;
    this.store.tickStaminaBuff(clampedDt);
    const snap = this.store.getSnapshot();
    const controlsActive = this.inputEnabled && snap.activeModal === 'none';

    if (this.jumpGraceTimer > 0) {
      this.jumpGraceTimer = Math.max(0, this.jumpGraceTimer - clampedDt);
    }

    // Advance smooth vehicle mount/dismount ease
    if (this.vehicleTransitionTimer > 0) {
      this.vehicleTransitionTimer = Math.max(0, this.vehicleTransitionTimer - clampedDt);
      if (this.vehicleTransitionTimer === 0) {
        this.vehicleTransitionKind = null;
      }
    }

    // Advance active procedural action animation & midpoint callback (~45%)
    if (this.actionKind !== null) {
      this.actionTimer += clampedDt;
      const progress = this.actionDuration > 0 ? this.actionTimer / this.actionDuration : 1;
      if (!this.actionMidpointFired && progress >= 0.45) {
        this.actionMidpointFired = true;
        const cb = this.actionOnMidpoint;
        this.actionOnMidpoint = null;
        if (cb) cb();
      }
      if (this.actionTimer >= this.actionDuration) {
        this.clearActionAnim();
      }
    }

    const actionLocksMovement =
      this.actionKind !== null && LOCKED_ACTION_KINDS.has(this.actionKind);

    // Read movement input in camera-relative horizontal basis
    let inputX = 0;
    let inputZ = 0;
    let fastHeld = false;

    if (controlsActive && !actionLocksMovement) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputZ += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputZ -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;
      fastHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    }

    const hasMoveInput = inputX !== 0 || inputZ !== 0;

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

    const profile = VEHICLE_PROFILES[this.vehicleMode];
    const inBoat = isWaterVehicle(this.vehicleMode);

    // Relaxing stamina rhythm (zero death/fail: reaching 0 only eases down to calm walk!)
    const buffMult = snap.staminaBuff ? snap.staminaBuff.regenMultiplier : 1.0;
    if (this.staminaExhausted && this.stamina >= 12) {
      this.staminaExhausted = false;
    }
    const canSprint =
      fastHeld && hasMoveInput && !this.resting && !this.staminaExhausted && this.stamina > 0.5;
    if (canSprint) {
      const drain = this.isSwimming ? 5.2 : profile.staminaDrainPerSec;
      this.stamina = Math.max(0, this.stamina - drain * clampedDt);
      if (this.stamina <= 0.01) {
        this.stamina = 0;
        this.staminaExhausted = true;
      }
    } else {
      const baseRefill = this.resting ? 28.0 : hasMoveInput ? 3.8 : 11.0;
      this.stamina = Math.min(100, this.stamina + baseRefill * buffMult * clampedDt);
    }
    if (
      Math.abs(this.stamina - this.lastSyncedStamina) >= 0.35 ||
      (this.stamina === 0 && this.lastSyncedStamina !== 0) ||
      (this.stamina === 100 && this.lastSyncedStamina !== 100)
    ) {
      this.lastSyncedStamina = this.stamina;
      this.store.setStamina(this.stamina, false);
    }

    // Current water depth & deck check
    const currentWalkY = getWalkableHeight(this.pos.x, this.pos.z);
    const currentTerrainY = getTerrainHeight(this.pos.x, this.pos.z);
    const onDeck = currentWalkY > currentTerrainY + 0.08;
    const currentDepth = effectiveWaterLevel - currentTerrainY;

    // Swimming state ONLY when on foot in deep water and NOT on a bridge/wharf/interior floor
    const shouldSwim = this.vehicleMode === 'foot' && !onDeck && currentDepth > SWIM_ENTER_DEPTH;
    if (shouldSwim !== this.isSwimming) {
      this.isSwimming = shouldSwim;
      this.store.setIsSwimming(shouldSwim);
      if (shouldSwim) {
        this.grounded = true;
        this.velY = 0;
        this.store.getEventBus().emit('audio:cue', { cue: 'swim_splash', volume: 0.72 });
      }
    }

    this.inShallowWater =
      !onDeck && !this.isSwimming && currentDepth > -0.12 && currentDepth <= SWIM_ENTER_DEPTH;

    // Determine target speed
    let targetSpeed = 0;
    if (hasMoveInput && !this.resting) {
      if (this.isSwimming) {
        targetSpeed = canSprint ? SWIM_FAST_SPEED : SWIM_SPEED;
      } else {
        targetSpeed = canSprint ? profile.fast : profile.walk;
        if (!inBoat && this.inShallowWater && this.grounded) {
          targetSpeed *= WADE_SPEED_FACTOR;
        }
        // Gentle beaching resistance for boats near dry banks (depth < 0.05)
        if (inBoat && currentDepth < BOAT_BEACH_DEPTH) {
          targetSpeed *= 0.28;
        }
      }
    }

    // Smooth acceleration / deceleration (slightly glidey on boats)
    const accel = inBoat ? (hasMoveInput ? 5.2 : 3.2) : hasMoveInput ? 11.5 : 13.0;
    this.currentSpeed += (targetSpeed - this.currentSpeed) * (1 - Math.exp(-accel * clampedDt));
    if (this.currentSpeed < 0.04) this.currentSpeed = 0;
    this.moving = this.currentSpeed > 0.2;
    const maxRefSpeed = this.isSwimming ? SWIM_FAST_SPEED : profile.fast;
    this.speedNorm = Math.min(1, this.currentSpeed / maxRefSpeed);

    // Apply horizontal motion (NO deep-water invisible blocker for foot or boats!)
    let stepDistMoved = 0;
    if (hasMoveInput && this.currentSpeed > 0.01) {
      const stepDist = this.currentSpeed * clampedDt;
      let nextX = this.pos.x + moveDirX * stepDist;
      let nextZ = this.pos.z + moveDirZ * stepDist;

      const nextWalkY = getWalkableHeight(nextX, nextZ);
      const nextTerrainY = getTerrainHeight(nextX, nextZ);
      const nextOnDeck = nextWalkY > nextTerrainY + 0.08;
      const nextDepth = effectiveWaterLevel - nextTerrainY;

      if (this.vehicleMode === 'horse' || this.vehicleMode === 'ox_cart') {
        // Land vehicles wade shallow water & fords freely; gently nudge back from very deep water
        if (!nextOnDeck && nextDepth > LAND_VEHICLE_MAX_WATER_DEPTH && nextDepth > currentDepth) {
          const tryXWalk = getWalkableHeight(nextX, this.pos.z);
          const tryXTerr = getTerrainHeight(nextX, this.pos.z);
          const canX =
            tryXWalk > tryXTerr + 0.08 ||
            effectiveWaterLevel - tryXTerr <= LAND_VEHICLE_MAX_WATER_DEPTH ||
            tryXTerr > currentTerrainY;

          const tryZWalk = getWalkableHeight(this.pos.x, nextZ);
          const tryZTerr = getTerrainHeight(this.pos.x, nextZ);
          const canZ =
            tryZWalk > tryZTerr + 0.08 ||
            effectiveWaterLevel - tryZTerr <= LAND_VEHICLE_MAX_WATER_DEPTH ||
            tryZTerr > currentTerrainY;

          if (canX) {
            nextZ = this.pos.z;
          } else if (canZ) {
            nextX = this.pos.x;
          } else {
            nextX = this.pos.x;
            nextZ = this.pos.z;
          }
        }
      } else if (inBoat) {
        // Boats smoothly glide on rivers/floods/sea; gently resist pushing uphill onto dry shore
        if (nextDepth < BOAT_BEACH_DEPTH && nextDepth < currentDepth) {
          const tryXDepth = effectiveWaterLevel - getTerrainHeight(nextX, this.pos.z);
          const tryZDepth = effectiveWaterLevel - getTerrainHeight(this.pos.x, nextZ);
          const canX = tryXDepth >= BOAT_BEACH_DEPTH || tryXDepth > currentDepth;
          const canZ = tryZDepth >= BOAT_BEACH_DEPTH || tryZDepth > currentDepth;
          if (canX) {
            nextZ = this.pos.z;
          } else if (canZ) {
            nextX = this.pos.x;
          } else {
            // Very slight nudge only so player never gets permanently stuck on land
            nextX = this.pos.x + (nextX - this.pos.x) * 0.16;
            nextZ = this.pos.z + (nextZ - this.pos.z) * 0.16;
          }
        }
      }

      // Skip 'low_parapet' colliders while jumping or airborne above terrain so players can leap onto ALL 3 bridges from EITHER side!
      const airborneAboveTerrain = !this.grounded && this.pos.y > currentTerrainY + 0.18;
      const ignoreTags =
        airborneAboveTerrain || this.jumpGraceTimer > 0 ? JUMP_IGNORE_TAGS : undefined;

      const activeWorld = collisionWorld ?? this.collisionWorld;
      const prevX = this.pos.x;
      const prevZ = this.pos.z;
      const resolved = this.resolveCollisions(
        nextX,
        nextZ,
        profile.radius,
        extraColliders,
        activeWorld,
        ignoreTags,
      );
      const clampedWorld = clampToPlayableWorld(resolved.x, resolved.z);
      this.pos.x = clampedWorld.x;
      this.pos.z = clampedWorld.z;
      stepDistMoved = Math.hypot(this.pos.x - prevX, this.pos.z - prevZ);

      // Smoothly turn traveler / mount / boat to face movement direction
      const targetYaw = Math.atan2(moveDirX, moveDirZ);
      this.yaw = lerpAngle(this.yaw, targetYaw, 1 - Math.exp(-profile.turnRate * clampedDt));
    }

    // Vertical physics: swimming float, boat buoyancy, OR walking/jumping w/ bridge step-up assist
    const groundY = getWalkableHeight(this.pos.x, this.pos.z);
    if (inBoat) {
      const floatY = Math.max(effectiveWaterLevel, groundY);
      this.pos.y += (floatY - this.pos.y) * (1 - Math.exp(-10 * clampedDt));
      this.velY = 0;
      this.grounded = true;
    } else if (this.isSwimming) {
      const floatTarget = effectiveWaterLevel - SWIM_FLOAT_OFFSET;
      this.pos.y += (floatTarget - this.pos.y) * (1 - Math.exp(-7.5 * clampedDt));
      this.velY = 0;
      this.grounded = true;
    } else if (!this.grounded) {
      this.velY -= GRAVITY * clampedDt;
      this.pos.y += this.velY * clampedDt;

      // Generous step-up assist when jumping/rising onto a bridge deck edge
      const stepDiff = groundY - this.pos.y;
      if (stepDiff > 0 && stepDiff <= STEP_UP_ALLOWANCE && this.velY > -2.5) {
        this.pos.y = groundY;
        this.velY = 0;
        this.grounded = true;
        this.landingSquash = Math.max(this.landingSquash, 0.14);
        const cue = mapSurfaceToCue(getSurfaceType(this.pos.x, this.pos.z));
        this.store.getEventBus().emit('audio:cue', { cue, volume: 0.62 });
      } else if (this.pos.y <= groundY) {
        this.pos.y = groundY;
        const impact = Math.min(1, Math.abs(this.velY) / 10);
        this.landingSquash = Math.max(this.landingSquash, impact * 0.24);
        this.velY = 0;
        this.grounded = true;
        const cue = this.vehicleMode === 'horse'
          ? 'horse_hoof'
          : mapSurfaceToCue(getSurfaceType(this.pos.x, this.pos.z));
        this.store.getEventBus().emit('audio:cue', { cue, volume: 0.72 });
      }
    } else {
      const heightDiff = groundY - this.pos.y;
      if (heightDiff > 0 && heightDiff <= STEP_UP_ALLOWANCE) {
        this.pos.y = groundY;
      } else if (Math.abs(heightDiff) < 1.2) {
        this.pos.y = groundY;
      } else {
        this.pos.y += heightDiff * (1 - Math.exp(-18 * clampedDt));
      }
      this.velY = 0;
    }

    // Track interior shelter state (rain muffling & cozy indicator)
    const interior = getInteriorAt(this.pos.x, this.pos.z);
    const shelteredNow = interior !== null;
    const interiorIdNow = interior?.id ?? null;
    if (shelteredNow !== this.isSheltered || interiorIdNow !== this.currentInteriorId) {
      this.isSheltered = shelteredNow;
      this.currentInteriorId = interiorIdNow;
      this.store.setIsSheltered(shelteredNow, interiorIdNow);
    }

    // Footstep / hoof / oar / sail / swim audio cue emitters
    const isRainingOut = !shelteredNow && snap.calendarWeather.rainIntensity > 0.35;
    if (this.vehicleMode === 'ox_cart' && stepDistMoved > 0) {
      this.cartWheelAngle += stepDistMoved / 0.62;
    }

    if (this.isSwimming && this.moving) {
      this.stridePhase += clampedDt * (canSprint ? 6.6 : 4.8);
      this.swimCueTimer -= clampedDt;
      if (this.swimCueTimer <= 0) {
        this.swimCueTimer = canSprint ? 0.58 : 0.85;
        this.store.getEventBus().emit('audio:cue', {
          cue: 'swim_splash',
          volume: canSprint ? 0.68 : 0.48,
        });
      }
    } else if (this.vehicleMode === 'sampan' && this.moving) {
      this.stridePhase += clampedDt * (canSprint ? 4.4 : 3.2);
      this.boatCueTimer -= clampedDt;
      if (this.boatCueTimer <= 0) {
        this.boatCueTimer = canSprint ? 0.78 : 1.08;
        this.store.getEventBus().emit('audio:cue', {
          cue: 'oar_splash',
          volume: canSprint ? 0.72 : 0.52,
        });
      }
    } else if (this.vehicleMode === 'sailboat' && this.moving) {
      this.stridePhase += clampedDt * 2.2;
      this.boatCueTimer -= clampedDt;
      if (this.boatCueTimer <= 0) {
        this.boatCueTimer = canSprint ? 1.85 : 2.6;
        this.store.getEventBus().emit('audio:cue', {
          cue: 'sail_wind',
          volume: canSprint ? 0.72 : 0.48,
        });
      }
    } else if (this.grounded && this.moving && !this.resting) {
      const strideFreq =
        this.vehicleMode === 'horse'
          ? canSprint
            ? 12.2
            : 9.4
          : this.vehicleMode === 'ox_cart'
            ? canSprint
              ? 7.8
              : 6.0
            : canSprint
              ? 10.6
              : 7.2;
      this.stridePhase += clampedDt * strideFreq;
      const halfStep = Math.floor(this.stridePhase / Math.PI);
      if (halfStep !== this.lastFootstepHalf) {
        this.lastFootstepHalf = halfStep;
        if (this.vehicleMode === 'horse') {
          this.store.getEventBus().emit('audio:cue', {
            cue: 'horse_hoof',
            volume: canSprint ? 0.85 : 0.65,
          });
        } else {
          const surface = getSurfaceType(this.pos.x, this.pos.z);
          const cue: AudioCueName =
            isRainingOut && surface !== 'wood' && surface !== 'shallow_water'
              ? 'rain_step'
              : mapSurfaceToCue(surface);
          this.store.getEventBus().emit('audio:cue', {
            cue,
            volume: canSprint ? 0.82 : 0.6,
          });
        }
      }
    } else {
      this.lastFootstepHalf = Math.floor(this.stridePhase / Math.PI);
    }

    // Update timers & animation blends
    if (this.waveTimer > 0) this.waveTimer = Math.max(0, this.waveTimer - clampedDt);
    if (this.landingSquash > 0) {
      this.landingSquash = Math.max(0, this.landingSquash - clampedDt * 1.45);
    }

    const targetRest = this.resting ? 1 : 0;
    this.restBlend += (targetRest - this.restBlend) * (1 - Math.exp(-7.5 * clampedDt));
    const targetSwim = this.isSwimming ? 1 : 0;
    this.swimBlend += (targetSwim - this.swimBlend) * (1 - Math.exp(-6.5 * clampedDt));

    this.ripplePhase = (this.ripplePhase + clampedDt * (this.moving ? 1.05 : 0.42)) % 1.0;

    this.updateAnimation(elapsedSec, groundY, effectiveWaterLevel, nightFactor, snap.fishingState);

    this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.group.rotation.y = this.yaw;
    this.store.setPlayerTransform(this.pos, this.yaw, false);
  }

  private resolveCollisions(
    x: number,
    z: number,
    radius: number,
    extraColliders?: WorldCollisionCircle[],
    collisionWorld?: CollisionWorld | null,
    ignoreTags?: ReadonlySet<string>,
  ): { x: number; z: number } {
    let rx = x;
    let rz = z;
    const passCircles = (list: readonly WorldCollisionCircle[]): void => {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (ignoreTags && c.tag && ignoreTags.has(c.tag)) continue;
        const minDist = c.radius + radius;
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
      const hasExtras = Boolean(extraColliders && extraColliders.length > 0);
      const passes = hasExtras ? 2 : 1;
      for (let i = 0; i < passes; i++) {
        const worldRes = collisionWorld.resolveCircleMove(
          rx,
          rz,
          radius,
          i === 0 ? 4 : 2,
          ignoreTags,
        );
        rx = worldRes.x;
        rz = worldRes.z;
        if (hasExtras && extraColliders) {
          passCircles(extraColliders);
        }
      }
      if (hasExtras) {
        const finalRes = collisionWorld.resolveCircleMove(rx, rz, radius, 2, ignoreTags);
        rx = finalRes.x;
        rz = finalRes.z;
      }
      return { x: rx, z: rz };
    }

    for (let iter = 0; iter < 2; iter++) {
      passCircles(STATIC_COLLIDERS);
      if (extraColliders && extraColliders.length > 0) {
        passCircles(extraColliders);
      }
    }
    return { x: rx, z: rz };
  }

  private updateAnimation(
    elapsedSec: number,
    groundY: number,
    effectiveWaterLevel: number,
    nightFactor: number,
    fishingState: string = 'idle',
  ): void {
    const rest = this.restBlend;
    const swim = this.swimBlend;
    const onFoot = this.vehicleMode === 'foot';
    const inBoat = isWaterVehicle(this.vehicleMode);
    const active = (1 - rest) * (1 - swim);
    const moveFactor = this.moving ? Math.min(1, this.currentSpeed / WALK_SPEED) : 0;
    const jogFactor = onFoot
      ? Math.max(0, (this.currentSpeed - WALK_SPEED) / (JOG_SPEED - WALK_SPEED))
      : 0;

    // Smooth mount/dismount transition ease (~0.65s)
    const transP = this.getVehicleTransitionProgress();
    const easedTrans = easeOutCubic(transP);
    let mountDropY = 0;
    let dismountHopY = 0;
    if (this.vehicleTransitionKind === 'mount' || this.vehicleTransitionKind === 'switch') {
      const sScale = 0.82 + easedTrans * 0.18;
      this.vehicleRoot.scale.set(sScale, sScale, sScale);
      this.vehicleRoot.position.y = (1 - easedTrans) * -0.28;
      mountDropY = (1 - easedTrans) * -0.24;
    } else {
      this.vehicleRoot.scale.set(1, 1, 1);
      this.vehicleRoot.position.y = 0;
      if (this.vehicleTransitionKind === 'dismount') {
        dismountHopY = Math.sin(transP * Math.PI) * 0.24;
      }
    }

    // Squash / stretch on jump takeoff and landing
    let sy = 1 - this.landingSquash;
    let sx = 1 + this.landingSquash * 0.52;
    if (!this.grounded && onFoot) {
      const stretch = Math.min(0.11, Math.abs(this.velY) * 0.015);
      sy = 1 + stretch;
      sx = 1 - stretch * 0.45;
    }
    this.visualRoot.scale.set(sx, sy, sx);

    // Mount / boat seating offset for traveler visualRoot
    let riderYOffset = 0;
    let riderZOffset = 0;
    let vehicleBob = 0;
    if (this.vehicleMode === 'horse') {
      const gallop = Math.sin(this.stridePhase);
      vehicleBob = this.moving ? Math.abs(gallop) * 0.14 : Math.sin(elapsedSec * 2.0) * 0.02;
      riderYOffset = 0.96 + vehicleBob;
      riderZOffset = -0.05;
      this.horseRig.body.position.y = 1.02 + vehicleBob;
      this.horseRig.body.rotation.x = this.moving ? gallop * 0.09 : 0;
      this.horseRig.neckPivot.rotation.x = Math.sin(this.stridePhase + 0.5) * 0.14 * moveFactor;
      this.horseRig.tailPivot.rotation.x = 0.18 + this.speedNorm * 0.42 + Math.sin(elapsedSec * 3.5) * 0.1;
      const g = this.stridePhase;
      this.horseRig.legs[0].rotation.x = Math.sin(g) * 0.68 * moveFactor;
      this.horseRig.legs[1].rotation.x = Math.sin(g + 0.45) * 0.68 * moveFactor;
      this.horseRig.legs[2].rotation.x = Math.sin(g + Math.PI) * 0.68 * moveFactor;
      this.horseRig.legs[3].rotation.x = Math.sin(g + Math.PI + 0.45) * 0.68 * moveFactor;
    } else if (this.vehicleMode === 'ox_cart') {
      riderYOffset = 0.62;
      riderZOffset = 0.32;
      this.oxCartRig.wheelL.rotation.x = this.cartWheelAngle;
      this.oxCartRig.wheelR.rotation.x = this.cartWheelAngle;
      const os = this.stridePhase;
      this.oxCartRig.oxLegs[0].rotation.x = Math.sin(os) * 0.42 * moveFactor;
      this.oxCartRig.oxLegs[1].rotation.x = Math.sin(os + Math.PI) * 0.42 * moveFactor;
      this.oxCartRig.oxLegs[2].rotation.x = Math.sin(os + Math.PI) * 0.42 * moveFactor;
      this.oxCartRig.oxLegs[3].rotation.x = Math.sin(os) * 0.42 * moveFactor;
      this.oxCartRig.oxTail.rotation.z = Math.sin(elapsedSec * 3.0) * 0.22;
    } else if (this.vehicleMode === 'sampan') {
      vehicleBob = Math.sin(elapsedSec * 2.0) * 0.05;
      const roll = Math.sin(elapsedSec * 1.45) * 0.035;
      this.sampanRig.root.position.y = vehicleBob;
      this.sampanRig.root.rotation.z = roll;
      this.sampanRig.root.rotation.x = Math.cos(elapsedSec * 1.6) * 0.025;
      this.sampanRig.oarPivot.rotation.y = this.moving
        ? Math.sin(this.stridePhase) * 0.58
        : 0.2;
      this.sampanRig.oarPivot.rotation.z = this.moving
        ? Math.cos(this.stridePhase) * 0.16
        : 0;
      const nf = Math.max(0, Math.min(1, nightFactor));
      this.sampanRig.lanternMat.emissiveIntensity = 0.5 + nf * 1.9;
      this.sampanRig.emberMat.emissiveIntensity = 0.75 + Math.sin(elapsedSec * 6.0) * 0.25;
      riderYOffset = 0.08 + vehicleBob;
      riderZOffset = -0.15;
    } else if (this.vehicleMode === 'sailboat') {
      vehicleBob = Math.sin(elapsedSec * 1.55) * 0.08;
      const roll = Math.sin(elapsedSec * 1.15) * 0.04;
      this.sailboatRig.root.position.y = vehicleBob;
      this.sailboatRig.root.rotation.z = roll;
      this.sailboatRig.root.rotation.x = Math.cos(elapsedSec * 1.3) * 0.02;
      this.sailboatRig.sailPivot.rotation.y = Math.sin(elapsedSec * 0.9) * 0.09 + (this.moving ? 0.12 : 0.0);
      this.sailboatRig.pennant.rotation.y = Math.sin(elapsedSec * 4.8) * 0.25;
      const nf = Math.max(0, Math.min(1, nightFactor));
      this.sailboatRig.lanternMat.emissiveIntensity = 0.55 + nf * 2.0;
      riderYOffset = 1.05 + vehicleBob;
      riderZOffset = -1.45;
    }

    this.visualRoot.position.set(0, riderYOffset + mountDropY + dismountHopY, riderZOffset);

    // Shadow disc (hide in deep water/boat, soften on jump)
    const hideShadow = this.firstPersonHidden || this.isSwimming || inBoat;
    this.shadowDisc.visible = !hideShadow;
    const altitude = Math.max(0, this.pos.y - groundY);
    const baseShadowScale =
      this.vehicleMode === 'horse' ? 1.75 : this.vehicleMode === 'ox_cart' ? 2.45 : 1.0;
    const shadowScale = Math.max(0.55, (1 - altitude * 0.16) * baseShadowScale);
    this.shadowDisc.scale.setScalar(shadowScale);
    this.shadowDisc.position.y = groundY - this.pos.y + 0.03;

    // Subtle expanding water ripple rings for wading, swimming, and boats
    const showRipples =
      !this.firstPersonHidden && (this.isSwimming || this.inShallowWater || inBoat);
    this.rippleRing.visible = showRipples;
    this.rippleRing2.visible = showRipples;
    if (showRipples) {
      const rippleY = effectiveWaterLevel - this.pos.y + 0.035;
      const baseR =
        this.vehicleMode === 'sailboat'
          ? 2.8
          : this.vehicleMode === 'sampan'
            ? 1.75
            : this.isSwimming
              ? 1.05
              : 0.72;
      const p1 = this.ripplePhase;
      const p2 = (this.ripplePhase + 0.5) % 1.0;
      this.rippleRing.position.set(0, rippleY, 0);
      this.rippleRing.scale.setScalar(baseR * (0.7 + p1 * 1.15));
      this.rippleRingMat.opacity = Math.sin(p1 * Math.PI) * (this.moving ? 0.55 : 0.3);

      this.rippleRing2.position.set(0, rippleY, 0);
      this.rippleRing2.scale.setScalar(baseR * (0.7 + p2 * 1.15));
      this.rippleRing2Mat.opacity = Math.sin(p2 * Math.PI) * (this.moving ? 0.45 : 0.24);
    }

    // Curved V-wake trailing behind moving sampan / sailboat
    const showWake = !this.firstPersonHidden && inBoat && this.currentSpeed > 0.35;
    this.wakeGroup.visible = showWake;
    if (showWake) {
      const wakeY = effectiveWaterLevel - this.pos.y + 0.04;
      const speedRatio = Math.min(1, this.currentSpeed / (this.vehicleMode === 'sailboat' ? 14 : 10));
      const lengthScale = (this.vehicleMode === 'sailboat' ? 1.38 : 0.92) * (0.65 + speedRatio * 0.75);
      const widthScale = (this.vehicleMode === 'sailboat' ? 1.25 : 0.86) * (0.78 + speedRatio * 0.38);
      const zStart = this.vehicleMode === 'sailboat' ? 2.4 : 1.1;
      const shimmer = 0.88 + Math.sin(elapsedSec * 7.5) * 0.12;
      this.wakeGroup.position.set(0, wakeY, zStart);
      this.wakeGroup.scale.set(widthScale, 1, lengthScale);
      this.wakeMat.opacity = speedRatio * 0.52 * shimmer;
      this.wakeCrest.position.set(0, 0.01, this.vehicleMode === 'sailboat' ? 0.5 : 0.25);
      this.wakeCrest.scale.setScalar(this.vehicleMode === 'sailboat' ? 1.45 : 0.85);
      this.wakeCrestMat.opacity = speedRatio * 0.46 * shimmer;
    }

    // Stride wave & breath
    const s = Math.sin(this.stridePhase);
    const c = Math.cos(this.stridePhase);
    const breath = Math.sin(elapsedSec * 2.1);

    // Body height & lean (sitting in horse/ox_cart/sampan keeps legs neatly seated)
    const mountedSit =
      this.vehicleMode === 'horse' || this.vehicleMode === 'ox_cart' || this.vehicleMode === 'sampan'
        ? 1
        : 0;
    const poseSit = Math.max(rest, mountedSit);
    const walkBob = onFoot ? Math.abs(c) * 0.055 * moveFactor * active : 0;
    const swimBob = Math.sin(elapsedSec * 2.2) * 0.06 * swim;
    const sitDrop = -0.37 * poseSit + (this.vehicleMode === 'horse' ? 0.08 : 0);

    // Procedural action animation offsets
    const actKind = this.actionKind;
    const actP =
      actKind !== null && this.actionDuration > 0
        ? Math.max(0, Math.min(1, this.actionTimer / this.actionDuration))
        : 0;
    const actEnv = actKind !== null ? Math.sin(actP * Math.PI) : 0;

    let actBodyDrop = 0;
    let actBodyPitch = 0;
    let actBodyYaw = 0;
    let actHeadPitch = 0;
    let actLeftArmX: number | null = null;
    let actLeftArmZ: number | null = null;
    let actRightArmX: number | null = null;
    let actRightArmZ: number | null = null;

    if (actKind === 'pick') {
      actBodyDrop = -0.2 * actEnv;
      actBodyPitch = 0.72 * actEnv;
      actHeadPitch = -0.18 * actEnv;
      actRightArmX = -1.15 * actEnv;
      actRightArmZ = -0.16 * actEnv;
      actLeftArmX = -0.28 * actEnv;
      actLeftArmZ = 0.25 * actEnv;
    } else if (actKind === 'pray') {
      actBodyDrop = -0.04 * actEnv;
      actBodyPitch = 0.42 * actEnv;
      actHeadPitch = 0.22 * actEnv;
      actLeftArmX = -1.25 * actEnv;
      actLeftArmZ = -0.38 * actEnv;
      actRightArmX = -1.25 * actEnv;
      actRightArmZ = 0.38 * actEnv;
    } else if (actKind === 'strike') {
      const swing = actP < 0.38 ? -actP / 0.38 : Math.cos(((actP - 0.38) / 0.62) * Math.PI * 0.5) * -1 + (1 - Math.cos(((actP - 0.38) / 0.62) * Math.PI)) * 0.68;
      actBodyYaw = -swing * 0.32 * actEnv;
      actBodyPitch = (actP >= 0.38 ? 0.24 : -0.08) * actEnv;
      actRightArmX = -1.05 - swing * 1.15;
      actRightArmZ = -0.22;
      actLeftArmX = -0.25 * actEnv;
    } else if (actKind === 'sketch') {
      actBodyDrop = -0.22 * actEnv;
      actBodyPitch = 0.26 * actEnv;
      actHeadPitch = 0.24 * actEnv;
      actLeftArmX = -0.82 * actEnv;
      actLeftArmZ = -0.28 * actEnv;
      actRightArmX = -0.95 * actEnv + Math.sin(elapsedSec * 14.0) * 0.14 * actEnv;
      actRightArmZ = 0.18 * actEnv + Math.cos(elapsedSec * 10.5) * 0.16 * actEnv;
    } else if (actKind === 'pet') {
      const stroke = Math.sin(actP * Math.PI * 3.0) * 0.28;
      actBodyDrop = -0.26 * actEnv;
      actBodyPitch = 0.52 * actEnv;
      actHeadPitch = -0.1 * actEnv;
      actRightArmX = (-1.1 + stroke) * actEnv;
      actRightArmZ = -0.12 * actEnv;
      actLeftArmX = -0.45 * actEnv;
      actLeftArmZ = 0.18 * actEnv;
    } else if (actKind === 'cook') {
      actBodyDrop = -0.2 * actEnv;
      actBodyPitch = 0.36 * actEnv;
      actRightArmX = -0.92 * actEnv + Math.sin(elapsedSec * 8.5) * 0.16 * actEnv;
      actRightArmZ = -0.18 * actEnv + Math.cos(elapsedSec * 8.5) * 0.22 * actEnv;
      actLeftArmX = -0.58 * actEnv;
      actLeftArmZ = 0.24 * actEnv;
    } else if (actKind === 'fish_cast') {
      // Wind-up overhead then clean forward cast arc
      const castArc = actP < 0.4 ? -actP / 0.4 : -1 + ((actP - 0.4) / 0.6) * 2.1;
      actBodyPitch = castArc * 0.18 * actEnv;
      actRightArmX = -1.65 + castArc * 0.85;
      actRightArmZ = -0.12;
      actLeftArmX = -0.48 * actEnv;
    } else if (actKind === 'fish_reel') {
      // Smooth upward/backward tug on bamboo rod
      actBodyPitch = -0.22 * actEnv;
      actRightArmX = -1.42 * actEnv - Math.sin(actP * Math.PI * 2.0) * 0.18;
      actRightArmZ = -0.16;
      actLeftArmX = -1.05 * actEnv;
      actLeftArmZ = -0.25 * actEnv;
    } else if (actKind === 'scatter_rice') {
      const toss = Math.sin(actP * Math.PI * 2.5);
      actBodyPitch = 0.2 * actEnv;
      actBodyYaw = toss * 0.16 * actEnv;
      actRightArmX = (-0.85 + Math.abs(toss) * -0.42) * actEnv;
      actRightArmZ = (-0.28 + toss * 0.45) * actEnv;
    }

    const isFishingActive =
      fishingState !== 'idle' || actKind === 'fish_cast' || actKind === 'fish_reel';
    if (isFishingActive && actKind === null) {
      // Holding bamboo fishing rod calmly over water
      const nibble = fishingState === 'bite' ? Math.sin(elapsedSec * 22.0) * 0.14 : Math.sin(elapsedSec * 1.8) * 0.03;
      actRightArmX = -0.92 + nibble;
      actRightArmZ = -0.1;
      actLeftArmX = -0.62;
      actLeftArmZ = -0.2;
    }

    this.bodyPivot.position.y = 0.68 + walkBob + swimBob + breath * 0.014 + sitDrop + actBodyDrop;
    this.bodyPivot.rotation.x =
      (0.08 * moveFactor + 0.12 * jogFactor) * active * (onFoot ? 1 : 0) +
      0.05 * poseSit * (1 - swim) +
      (this.moving ? 0.38 : 0.14) * swim +
      actBodyPitch;
    this.bodyPivot.rotation.y = actBodyYaw;
    this.bodyPivot.rotation.z = s * 0.035 * moveFactor * active * (onFoot ? 1 : 0);

    // Legs (walk swing vs seated vs gentle swim flutter kick)
    if (swim > 0.05) {
      const kick = Math.sin(elapsedSec * (this.moving ? 9.5 : 3.2)) * 0.36;
      this.leftLegPivot.position.y = 0.68 - 0.18 * swim;
      this.rightLegPivot.position.y = 0.68 - 0.18 * swim;
      this.leftLegPivot.rotation.x = (0.45 + kick) * swim;
      this.rightLegPivot.rotation.x = (0.45 - kick) * swim;
      this.leftLegPivot.rotation.z = -0.08;
      this.rightLegPivot.rotation.z = 0.08;
    } else if (this.vehicleMode === 'horse') {
      // Astride saddle
      this.leftLegPivot.position.y = 0.68 - 0.22;
      this.rightLegPivot.position.y = 0.68 - 0.22;
      this.leftLegPivot.rotation.x = -0.55;
      this.rightLegPivot.rotation.x = -0.55;
      this.leftLegPivot.rotation.z = -0.58;
      this.rightLegPivot.rotation.z = 0.58;
      this.leftLegPivot.rotation.y = 0;
      this.rightLegPivot.rotation.y = 0;
    } else {
      const legSwing = onFoot ? s * (0.48 + 0.24 * jogFactor) * moveFactor * active : 0;
      this.leftLegPivot.position.y = 0.68 - 0.37 * poseSit + actBodyDrop * 0.65;
      this.rightLegPivot.position.y = 0.68 - 0.37 * poseSit + actBodyDrop * 0.65;
      this.leftLegPivot.rotation.x = legSwing - 1.38 * poseSit;
      this.rightLegPivot.rotation.x = -legSwing - 1.38 * poseSit;
      this.leftLegPivot.rotation.z = -0.28 * poseSit;
      this.rightLegPivot.rotation.z = 0.28 * poseSit;
      this.leftLegPivot.rotation.y = 0.32 * poseSit;
      this.rightLegPivot.rotation.y = -0.32 * poseSit;
    }

    this.tunicSkirt.rotation.x = -0.1 * moveFactor * active - 0.14 * poseSit;
    this.tunicSkirt.scale.set(1 + poseSit * 0.22, 1 - poseSit * 0.22, 1 + poseSit * 0.22);

    // Arms (swimming breaststroke / calm swing / waving / interaction actions)
    if (swim > 0.05) {
      const stroke = elapsedSec * (this.moving ? 4.8 : 2.1);
      const sweep = Math.sin(stroke);
      const lift = Math.cos(stroke);
      this.leftArmPivot.rotation.x = (-1.1 + lift * 0.35) * swim;
      this.leftArmPivot.rotation.z = (0.35 + sweep * 0.72) * swim;
      this.rightArmPivot.rotation.x = (-1.1 + lift * 0.35) * swim;
      this.rightArmPivot.rotation.z = (-0.35 - sweep * 0.72) * swim;
    } else {
      const armSwing = onFoot ? -s * (0.52 + 0.26 * jogFactor) * moveFactor * active : 0;
      this.leftArmPivot.rotation.x = actLeftArmX !== null ? actLeftArmX : armSwing - 0.45 * poseSit;
      this.leftArmPivot.rotation.z =
        actLeftArmZ !== null ? actLeftArmZ : 0.06 + 0.22 * poseSit + breath * 0.015;

      if (actRightArmX !== null || actRightArmZ !== null) {
        this.rightArmPivot.rotation.x = actRightArmX ?? 0;
        this.rightArmPivot.rotation.z = actRightArmZ ?? -0.08;
      } else if (this.waveTimer > 0) {
        const waveFade = Math.min(1, this.waveTimer * 2.5);
        const waveOsc = Math.sin(elapsedSec * 12.5) * 0.28;
        this.rightArmPivot.rotation.x = -0.35 * waveFade;
        this.rightArmPivot.rotation.z = (-2.35 + waveOsc) * waveFade;
      } else {
        this.rightArmPivot.rotation.x = -armSwing - 0.45 * poseSit;
        this.rightArmPivot.rotation.z = -0.06 - 0.22 * poseSit - breath * 0.015;
      }
    }

    // Update 3D bamboo fishing rod, bobber, and catenary line
    this.fishingRodGroup.visible = isFishingActive;
    const showBobber =
      isFishingActive &&
      (fishingState === 'waiting' || fishingState === 'bite' || fishingState === 'caught' || actKind === 'fish_cast');
    this.bobberGroup.visible = showBobber;
    this.fishingLine.visible = showBobber;
    if (showBobber) {
      const castDist = actKind === 'fish_cast' ? 1.8 + easeOutCubic(actP) * 3.4 : 4.6;
      const fwdX = Math.sin(this.yaw);
      const fwdZ = Math.cos(this.yaw);
      const bx = this.pos.x + fwdX * castDist;
      const bz = this.pos.z + fwdZ * castDist;
      const isBite = fishingState === 'bite';
      const bobYOffset = isBite
        ? -0.14 + Math.sin(elapsedSec * 24.0) * 0.08
        : Math.sin(elapsedSec * 2.8) * 0.035;
      const by = effectiveWaterLevel + bobYOffset;
      this.bobberGroup.position.set(bx, by, bz);

      const rp = (elapsedSec * (isBite ? 2.4 : 0.75)) % 1.0;
      this.bobberRipple.scale.setScalar((isBite ? 1.8 : 0.9) + rp * (isBite ? 3.2 : 1.5));
      this.bobberRippleMat.opacity = Math.sin(rp * Math.PI) * (isBite ? 0.85 : 0.38);

      // Keep world matrix fresh for rod tip position
      this.group.updateMatrixWorld(true);
      this.fishingRodTip.getWorldPosition(this.rodTipWorldTemp);
      const attr = this.fishingLine.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const lx = this.rodTipWorldTemp.x + (bx - this.rodTipWorldTemp.x) * t;
        const lz = this.rodTipWorldTemp.z + (bz - this.rodTipWorldTemp.z) * t;
        const sag = Math.sin(t * Math.PI) * (isBite ? 0.05 : 0.38);
        const ly = this.rodTipWorldTemp.y + (by - this.rodTipWorldTemp.y) * t - sag;
        attr.setXYZ(i, lx, ly, lz);
      }
      attr.needsUpdate = true;
    }

    this.headPivot.rotation.x =
      breath * 0.018 + 0.1 * poseSit - 0.04 * moveFactor * active + actHeadPitch;
    this.headPivot.rotation.y = Math.sin(elapsedSec * 0.8) * 0.04 * (1 - moveFactor);

    // Scarf & staff tassel react dynamically to breeze and speed
    const breeze = Math.sin(elapsedSec * 2.8) * 0.12;
    const flutter = Math.sin(elapsedSec * (5.5 + this.speedNorm * 8.0)) * (0.08 + this.speedNorm * 0.22);
    this.scarfUpperPivot.rotation.x = 0.12 + this.speedNorm * 0.82 + breeze + flutter * 0.5;
    this.scarfUpperPivot.rotation.z = Math.sin(elapsedSec * 1.9) * 0.09;
    this.scarfLowerPivot.rotation.x = 0.08 + this.speedNorm * 0.45 + flutter;
    this.staffTasselPivot.rotation.z = 0.48 + breeze * 0.9 + Math.sin(this.stridePhase) * 0.18 * moveFactor;

    this.lanternPivot.rotation.x =
      Math.sin(this.stridePhase + 0.4) * 0.24 * moveFactor * active + breeze * 0.25;
    this.lanternPivot.rotation.z = Math.cos(this.stridePhase * 0.5) * 0.1 * moveFactor * active;

    // Keep visibility synced
    this.visualRoot.visible = !this.firstPersonHidden;
    this.vehicleRoot.visible = !this.firstPersonHidden;
    this.lanternLight.position.set(
      this.firstPersonHidden ? 0 : -0.27,
      0.75 + riderYOffset + walkBob + swimBob - 0.37 * poseSit,
      this.firstPersonHidden ? 0.25 : 0.16 + riderZOffset,
    );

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

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      if (active) e.preventDefault();
    }

    this.keys.add(e.code);

    if (!active || e.repeat) return;

    if (e.code === 'KeyR' && this.vehicleMode === 'foot' && !this.isSwimming) {
      this.setResting(!this.resting);
      return;
    }

    if (e.code === 'Space') {
      if (this.resting) {
        this.setResting(false);
      } else if (
        this.grounded &&
        !this.isSwimming &&
        !isWaterVehicle(this.vehicleMode) &&
        this.vehicleMode !== 'ox_cart'
      ) {
        this.velY = this.vehicleMode === 'horse' ? JUMP_VELOCITY * 1.08 : JUMP_VELOCITY;
        this.grounded = false;
        this.jumpGraceTimer = 0.24;
        this.landingSquash = 0;
        const cue =
          this.vehicleMode === 'horse'
            ? 'horse_hoof'
            : mapSurfaceToCue(getSurfaceType(this.pos.x, this.pos.z));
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
    this.scene.remove(this.bobberGroup);
    this.scene.remove(this.fishingLine);
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.ownedTextures) t.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.ownedTextures.length = 0;
  }
}
