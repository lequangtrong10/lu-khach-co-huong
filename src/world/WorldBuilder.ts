import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GameStateStore } from '../state/GameState';
import type {
  CollectibleKind,
  InteractableKind,
  LandmarkId,
  QuestGuideMarker,
  TimeOfDayState,
  Vec3,
} from '../types';
import { CollisionWorld } from './CollisionWorld';
import { ProceduralTextures } from './ProceduralTextures';
import {
  BEACON_POSITION,
  BELL_POSITION,
  BRIDGE_SPEC,
  COLLECTIBLES,
  DRUM_POSITION,
  INCENSE_POSITION,
  INTERIOR_BUILDINGS,
  LANDMARKS,
  POEM_STELE_POSITION,
  SCHOLAR_PAVILION_SPEC,
  SEAT_SPOTS,
  TEMPLE_INTERIOR_SPEC,
  WATERFALL_SPEC,
  WATER_LEVEL,
  WELL_POSITION,
  WHARF_LANTERN_POSITIONS,
  WHARF_SPEC,
  WISHING_STONE_POSITION,
  WORLD_HALF_SIZE,
  buildStaticBaseColliders,
  getBiomeAt,
  getBridgeDeckHeight,
  getRiverCenterX,
  getRiverDistance,
  getRiverWidth,
  getRoadDistance,
  getTerrainHeight,
  getTerrainNormal,
  getWalkableHeight,
  getWharfDeckHeight,
  isInWaterfallPool,
} from './TerrainHeight';

export interface InteractableAnchor {
  id: string;
  kind: InteractableKind;
  labelVi: string;
  subLabelVi?: string;
  position: Vec3;
  maxDist: number;
  available: boolean;
}

interface LanternVisual {
  shadeMat: THREE.MeshStandardMaterial;
  halo: THREE.Sprite;
  baseIntensity: number;
  alwaysWarm?: boolean;
}

interface WharfLanternRuntime {
  id: string;
  labelVi: string;
  position: Vec3;
  shadeMat: THREE.MeshStandardMaterial;
  halo: THREE.Sprite;
  lit: boolean;
}

interface WaystoneRuntime {
  landmarkId: LandmarkId;
  nameVi: string;
  position: Vec3;
  runeMat: THREE.MeshBasicMaterial;
  haloMat: THREE.SpriteMaterial;
  capLightMat: THREE.MeshStandardMaterial;
  discovered: boolean;
}

interface CollectibleRuntime {
  id: string;
  kind: CollectibleKind;
  nameVi: string;
  position: Vec3;
  group: THREE.Group;
  baseY: number;
  phase: number;
  collected: boolean;
}

interface BoatRuntime {
  group: THREE.Group;
  baseY: number;
  baseRotZ: number;
  baseRotX: number;
  phase: number;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  origin: THREE.Vector3;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
  maxScale: number;
  baseOpacity: number;
}

interface MistPuff {
  sprite: THREE.Sprite;
  origin: THREE.Vector3;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
}

interface RingWave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  maxScale: number;
  riseSpeed: number;
}

interface SparkleBurstItem {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
}

interface SkyLantern {
  group: THREE.Group;
  shadeMat: THREE.MeshStandardMaterial;
  halo: THREE.Sprite;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
}

interface QuestGuideSlot {
  group: THREE.Group;
  arrowMesh: THREE.Mesh;
  arrowMat: THREE.MeshBasicMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  halo: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  active: boolean;
  basePos: THREE.Vector3;
  phase: number;
  isTurnIn: boolean;
}

const MAX_QUEST_GUIDE_MARKERS = 12;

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

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function computeNightFactor(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 7.2 && h <= 16.8) return 0.0;
  if (h >= 20.0 || h <= 5.2) return 1.0;
  if (h > 16.8 && h < 20.0) return smoothstep(16.8, 20.0, h);
  return 1.0 - smoothstep(5.2, 7.2, h);
}

function safeMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const nonIndexed = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  });
  for (const p of parts) p.dispose();
  // Ensure consistent attribute set across all parts
  const hasUv = nonIndexed.every((g) => Boolean(g.attributes.uv));
  const hasColor = nonIndexed.every((g) => Boolean(g.attributes.color));
  for (const g of nonIndexed) {
    if (!hasUv && g.attributes.uv) g.deleteAttribute('uv');
    if (!hasColor && g.attributes.color) g.deleteAttribute('color');
  }
  const merged = mergeGeometries(nonIndexed, false);
  for (const g of nonIndexed) g.dispose();
  return merged;
}

export class WorldManager {
  readonly collisionWorld = new CollisionWorld(8);

  private readonly scene: THREE.Scene;
  private readonly store: GameStateStore;
  private readonly root = new THREE.Group();
  private readonly textures: ProceduralTextures;
  private readonly unsubscribers: Array<() => void> = [];
  private readonly disposables: Array<{ dispose(): void }> = [];

  // Shared materials
  private readonly roofMat: THREE.MeshStandardMaterial;
  private readonly thatchMat: THREE.MeshStandardMaterial;
  private readonly plasterMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly darkWoodMat: THREE.MeshStandardMaterial;
  private readonly redLacquerMat: THREE.MeshStandardMaterial;
  private readonly goldMat: THREE.MeshStandardMaterial;
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly mossStoneMat: THREE.MeshStandardMaterial;
  private readonly bambooMat: THREE.MeshStandardMaterial;
  private readonly bronzeMat: THREE.MeshStandardMaterial;
  private readonly mossMat: THREE.MeshStandardMaterial;

  // Dynamic visual elements
  private waterMaterial!: THREE.ShaderMaterial;
  private waterfallMat!: THREE.ShaderMaterial;
  private poolWaterMat!: THREE.ShaderMaterial;
  private readonly lanterns: LanternVisual[] = [];
  private readonly wharfLanterns: WharfLanternRuntime[] = [];
  private readonly keyPointLights: Array<{
    light: THREE.PointLight;
    baseIntensity: number;
    dayFloor: number;
    kind: 'village' | 'wharf' | 'beacon' | 'interior' | 'normal';
  }> = [];
  private readonly waystones: WaystoneRuntime[] = [];
  private readonly collectibles: CollectibleRuntime[] = [];
  private readonly boats: BoatRuntime[] = [];
  private readonly smokePuffs: SmokePuff[] = [];
  private readonly mistPuffs: MistPuff[] = [];
  private readonly ringWaves: RingWave[] = [];
  private readonly sparkleBursts: SparkleBurstItem[] = [];
  private readonly skyLanterns: SkyLantern[] = [];
  private readonly guideSlots: QuestGuideSlot[] = [];

  private readonly skyLanternGeo: THREE.CylinderGeometry;
  private readonly skyLanternBaseMat: THREE.MeshStandardMaterial;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly arrowGeo: THREE.ConeGeometry;

  private bellPivot: THREE.Group | null = null;
  private bellSwingAmp = 0;
  private bellSwingTime = 0;

  private drumBodyGroup: THREE.Group | null = null;
  private drumPunch = 0;

  private incenseGlowBoost = 0;
  private incenseEmberMat: THREE.MeshStandardMaterial | null = null;

  private wishingGlowBoost = 0;
  private wishingRuneMat: THREE.MeshBasicMaterial | null = null;

  private poemGlowBoost = 0;
  private poemGlowMat: THREE.MeshStandardMaterial | null = null;

  private beaconFlameGroup: THREE.Group | null = null;
  private beaconCoreMat: THREE.MeshStandardMaterial | null = null;
  private beaconHalo: THREE.Sprite | null = null;
  private beaconLit = false;

  private bambooCanopyMesh: THREE.InstancedMesh | null = null;
  private riceStalksMesh: THREE.InstancedMesh | null = null;

  private peachPetals: THREE.Points | null = null;
  private peachPetalBasePos: Float32Array | null = null;
  private peachPetalSeeds: Float32Array | null = null;

  private instancedGroupsCount = 0;
  private lastBeaconTriggerTime = -99;
  private lastBellTriggerTime = -99;
  private lastDrumTriggerTime = -99;
  private lastIncenseTriggerTime = -99;
  private lastWishTriggerTime = -99;
  private lastPoemTriggerTime = -99;
  private lastWellTriggerTime = -99;
  private elapsedClock = 0;
  private currentNightFactor = 0;

  constructor(scene: THREE.Scene, store: GameStateStore) {
    this.scene = scene;
    this.store = store;
    this.textures = new ProceduralTextures();
    this.root.name = 'world_root';

    // Register base static colliders FIRST so procedural trees/rocks verify clearance cleanly
    buildStaticBaseColliders(this.collisionWorld);
    this.collisionWorld.addCircle('col_market_drum', DRUM_POSITION.x, DRUM_POSITION.z, 1.05, 'prop');
    this.collisionWorld.addCircle('col_temple_incense', INCENSE_POSITION.x, INCENSE_POSITION.z, 0.55, 'interior_prop');

    this.roofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.roofTileColor,
        bumpMap: this.textures.roofTileBump,
        bumpScale: 0.08,
        roughness: 0.84,
        metalness: 0.0,
      }),
    );
    this.thatchMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#b89452',
        bumpMap: this.textures.woodBump,
        bumpScale: 0.05,
        roughness: 0.96,
        metalness: 0.0,
      }),
    );
    this.plasterMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.plasterWallColor,
        roughness: 0.9,
        metalness: 0.0,
      }),
    );
    this.woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.woodColor,
        bumpMap: this.textures.woodBump,
        bumpScale: 0.05,
        roughness: 0.86,
        metalness: 0.0,
      }),
    );
    this.darkWoodMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.woodColor,
        color: '#c9a07d',
        roughness: 0.84,
        metalness: 0.0,
      }),
    );
    this.redLacquerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#9c2d23',
        roughness: 0.48,
        metalness: 0.08,
      }),
    );
    this.goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e5b84f',
        emissive: '#8f6416',
        emissiveIntensity: 0.22,
        roughness: 0.28,
        metalness: 0.82,
      }),
    );
    this.stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.stoneColor,
        bumpMap: this.textures.stoneBump,
        bumpScale: 0.08,
        roughness: 0.9,
        metalness: 0.0,
      }),
    );
    this.mossStoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.stoneColor,
        color: '#cbd4bc',
        bumpMap: this.textures.stoneBump,
        bumpScale: 0.09,
        roughness: 0.92,
        metalness: 0.0,
      }),
    );
    this.bambooMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.bambooColor,
        roughness: 0.68,
        metalness: 0.0,
      }),
    );
    this.bronzeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8f6d3f',
        roughness: 0.36,
        metalness: 0.78,
      }),
    );
    this.mossMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#5f8449',
        roughness: 0.95,
        metalness: 0.0,
      }),
    );

    this.skyLanternGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.2, 0.56, 10));
    this.skyLanternBaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffd08a',
        emissive: '#ff9c3a',
        emissiveIntensity: 1.6,
        roughness: 0.5,
      }),
    );
    this.ringGeo = this.trackGeo(new THREE.RingGeometry(0.88, 1.18, 48));
    this.ringGeo.rotateX(-Math.PI / 2);

    this.arrowGeo = this.trackGeo(new THREE.ConeGeometry(0.42, 0.95, 4));
    this.arrowGeo.rotateX(Math.PI); // point cleanly downward ▼

    // Build all 800m × 800m world layers & 10 landmarks
    this.buildTerrain();
    this.buildRiverWater();
    this.buildVillageLandmark();
    this.buildBridgeLandmark();
    this.buildWharfLandmark();
    this.buildRiceTerraceLandmark();
    this.buildBambooLandmark();
    this.buildTempleLandmark();
    this.buildSummitLandmark();
    this.buildMarketLandmark();
    this.buildWaterfallLandmark();
    this.buildPeachOrchardLandmark();
    this.buildWaystones();
    this.buildCollectibles();
    this.buildSeatSpots();
    this.buildNatureDressing();
    this.buildKeyLights();
    this.buildQuestGuidePool();

    scene.add(this.root);

    // Wire EventBus listeners for instant reactive visual feedback
    const bus = this.store.getEventBus();
    this.unsubscribers.push(
      bus.on('world:bell_rung', () => this.triggerBellRing()),
      bus.on('world:beacon_lit', () => this.triggerBeaconAndLanterns()),
      bus.on('world:incense_lit', () => this.triggerIncenseLit()),
      bus.on('world:drum_played', () => this.triggerDrumBeat()),
      bus.on('world:wish_made', () => this.triggerWishMade()),
      bus.on('world:poem_read', () => this.triggerPoemRead()),
      bus.on('world:sky_lantern_released', () => {
        if (this.elapsedClock - this.lastBeaconTriggerTime > 0.25) {
          this.spawnSkyLanternBatch(4);
        }
      }),
      bus.on('world:wharf_lantern_lit', ({ lanternId }) => {
        const wl = this.wharfLanterns.find((w) => w.id === lanternId);
        if (wl) wl.lit = true;
      }),
      bus.on('landmark:discovered', ({ landmarkId }) => {
        const ws = this.waystones.find((w) => w.landmarkId === landmarkId);
        if (ws) ws.discovered = true;
      }),
      bus.on('collectible:picked', ({ id }) => {
        const col = this.collectibles.find((c) => c.id === id);
        if (col) {
          col.collected = true;
          col.group.visible = false;
        }
      }),
    );

    this.syncFromState();
  }

  getCollisionWorld(): CollisionWorld {
    return this.collisionWorld;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposables.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposables.push(m);
    return m;
  }

  private placeOnTerrain(obj: THREE.Object3D, x: number, z: number, yaw = 0, yOffset = 0): void {
    obj.position.set(x, getTerrainHeight(x, z) + yOffset, z);
    obj.rotation.y = yaw;
    this.root.add(obj);
  }

  // ---------------------------------------------------------------------------
  // 1. Terrain (800m × 800m, 216×216 resolution, biome vertex colors)
  // ---------------------------------------------------------------------------

  private buildTerrain(): void {
    const size = WORLD_HALF_SIZE * 2;
    const segs = 216;
    const geo = this.trackGeo(new THREE.PlaneGeometry(size, size, segs, segs));
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const colMeadow = new THREE.Color('#7da158');
    const colLushGrass = new THREE.Color('#6a934c');
    const colDryGrass = new THREE.Color('#a4a85c');
    const colRiceTerrace = new THREE.Color('#d8c046');
    const colRiceBerm = new THREE.Color('#7a8444');
    const colBambooFloor = new THREE.Color('#5a7e4a');
    const colVillageEarth = new THREE.Color('#9e9560');
    const colDirtRoad = new THREE.Color('#c4a474');
    const colStonePlaza = new THREE.Color('#b6b2a2');
    const colMarketPlaza = new THREE.Color('#c2a988');
    const colSandBank = new THREE.Color('#c4b187');
    const colRiverBed = new THREE.Color('#597468');
    const colMountainRock = new THREE.Color('#7e847b');
    const colWaterfallMoss = new THREE.Color('#4f705c');
    const colWaterfallPoolBed = new THREE.Color('#4d8e91');
    const colSummitGrass = new THREE.Color('#869967');
    const colPeachCarpet = new THREE.Color('#e6b6c2');
    const colPeachEdge = new THREE.Color('#92a569');
    const tmp = new THREE.Color();
    const tmp2 = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const n = getTerrainNormal(x, z);
      const slope = 1 - clamp(n.y, 0, 1);
      const biome = getBiomeAt(x, z);
      const riverDist = getRiverDistance(x, z);
      const riverHalfW = getRiverWidth(z) * 0.5;
      const roadDist = getRoadDistance(x, z);

      const patch = Math.sin(x * 0.052) * Math.cos(z * 0.045) * 0.5 + 0.5;
      tmp.copy(colMeadow).lerp(colLushGrass, patch * 0.55);

      if (biome === 'village') {
        tmp.lerp(colVillageEarth, 0.35);
      } else if (biome === 'rice_terrace') {
        const dRice = Math.hypot(x + 125, z - 72);
        const w = 1 - smoothstep(16, 56, dRice);
        const riser = smoothstep(0.12, 0.34, slope);
        const stepBand = Math.sin(y * 4.35) * 0.5 + 0.5;
        tmp2.copy(colDryGrass).lerp(colRiceTerrace, 0.62 + stepBand * 0.38);
        tmp2.lerp(colRiceBerm, riser * 0.68);
        tmp.lerp(tmp2, w * 0.94);
      } else if (biome === 'bamboo') {
        const dBam = Math.hypot(x + 145, z + 115);
        tmp.lerp(colBambooFloor, (1 - smoothstep(20, 58, dBam)) * 0.72);
      } else if (biome === 'temple') {
        const dTmp = Math.hypot(x - 148, z - 138);
        tmp.lerp(colSummitGrass, (1 - smoothstep(18, 52, dTmp)) * 0.45);
      } else if (biome === 'summit') {
        const dSum = Math.hypot(x + 25, z - 225);
        tmp.lerp(colSummitGrass, (1 - smoothstep(14, 52, dSum)) * 0.65);
      } else if (biome === 'market') {
        const dMkt = Math.hypot(x - 165, z + 20);
        tmp.lerp(colMarketPlaza, (1 - smoothstep(12, 34, dMkt)) * 0.68);
      } else if (biome === 'waterfall') {
        const dWf = Math.hypot(x + 225, z + 18);
        const gorgeW = 1 - smoothstep(16, 44, dWf);
        tmp.lerp(colWaterfallMoss, gorgeW * 0.72);
        const dPool = Math.hypot(
          x - WATERFALL_SPEC.poolCenter.x,
          z - WATERFALL_SPEC.poolCenter.z,
        );
        if (dPool < WATERFALL_SPEC.poolRadius + 3.5) {
          tmp.lerp(
            colWaterfallPoolBed,
            (1 - smoothstep(WATERFALL_SPEC.poolRadius * 0.4, WATERFALL_SPEC.poolRadius + 3.2, dPool)) *
              0.9,
          );
        }
      } else if (biome === 'peach_orchard') {
        const dPeach = Math.hypot(x + 185, z - 195);
        const orchardW = 1 - smoothstep(16, 46, dPeach);
        const petalNoise =
          Math.sin(x * 0.24 + z * 0.19) * Math.cos(z * 0.21 - x * 0.13) * 0.5 + 0.5;
        tmp2.copy(colPeachEdge).lerp(colPeachCarpet, 0.35 + petalNoise * 0.55);
        tmp.lerp(tmp2, orchardW * 0.85);
      } else if (biome === 'mountain') {
        tmp.lerp(colMountainRock, smoothstep(16, 52, y) * 0.85);
      }

      if (slope > 0.14) {
        tmp.lerp(colMountainRock, smoothstep(0.14, 0.42, slope) * 0.78);
      }

      // Dirt roads
      if (roadDist < 4.5 && y > WATER_LEVEL + 0.55) {
        const rw = 1 - smoothstep(1.5, 4.1, roadDist);
        tmp.lerp(colDirtRoad, rw * 0.86);
      }

      // Stone courtyards across landmarks
      const dVil = Math.hypot(x, z);
      if (dVil < 13.5) {
        tmp.lerp(colStonePlaza, (1 - smoothstep(8.0, 13.5, dVil)) * 0.84);
      }
      const dTmpPlaza = Math.hypot(x - 148, z - 138);
      if (dTmpPlaza < 19.0) {
        tmp.lerp(colStonePlaza, (1 - smoothstep(12.0, 19.0, dTmpPlaza)) * 0.88);
      }
      const dSumPlaza = Math.hypot(x + 25, z - 225);
      if (dSumPlaza < 15.5) {
        tmp.lerp(colStonePlaza, (1 - smoothstep(10.0, 15.5, dSumPlaza)) * 0.84);
      }
      const dMktPlaza = Math.hypot(x - 165, z + 20);
      if (dMktPlaza < 16.5) {
        tmp.lerp(colStonePlaza, (1 - smoothstep(9.0, 16.5, dMktPlaza)) * 0.78);
      }
      const dPavPlaza = Math.hypot(x + 185, z - 195);
      if (dPavPlaza < 11.5) {
        tmp.lerp(colStonePlaza, (1 - smoothstep(6.5, 11.5, dPavPlaza)) * 0.72);
      }

      // Riverbank sandy edge & submerged bed
      if (riverDist < riverHalfW + 5.4) {
        const bankT = 1 - smoothstep(riverHalfW * 0.85, riverHalfW + 4.8, riverDist);
        tmp.lerp(colSandBank, bankT * 0.72);
      }
      if (y < WATER_LEVEL + 0.35) {
        const bedT = 1 - smoothstep(WATER_LEVEL - 1.5, WATER_LEVEL + 0.35, y);
        tmp.lerp(colRiverBed, bedT * 0.82);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: this.textures.grassDetail,
        roughness: 0.92,
        metalness: 0.0,
      }),
    );

    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.name = 'terrain';
    terrain.receiveShadow = true;
    this.root.add(terrain);
  }

  // ---------------------------------------------------------------------------
  // 2. Animated Winding River Water (800m span)
  // ---------------------------------------------------------------------------

  private buildRiverWater(): void {
    const segZ = 220;
    const segX = 28;
    const zMin = -WORLD_HALF_SIZE;
    const zMax = WORLD_HALF_SIZE;
    const positions = new Float32Array((segZ + 1) * (segX + 1) * 3);
    const uvs = new Float32Array((segZ + 1) * (segX + 1) * 2);
    const shore = new Float32Array((segZ + 1) * (segX + 1));
    const indices: number[] = [];

    let ptr = 0;
    for (let iz = 0; iz <= segZ; iz++) {
      const vz = iz / segZ;
      const z = zMin + (zMax - zMin) * vz;
      const cx = getRiverCenterX(z);
      const halfW = getRiverWidth(z) * 0.5 + 5.0;

      for (let ix = 0; ix <= segX; ix++) {
        const vx = ix / segX;
        const x = cx + (vx * 2 - 1) * halfW;
        positions[ptr * 3] = x;
        positions[ptr * 3 + 1] = WATER_LEVEL;
        positions[ptr * 3 + 2] = z;

        uvs[ptr * 2] = vx;
        uvs[ptr * 2 + 1] = vz * 18.0;

        const groundY = getTerrainHeight(x, z);
        shore[ptr] = clamp((WATER_LEVEL - groundY) * 0.65, 0, 1);
        ptr++;
      }
    }

    const row = segX + 1;
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aShore', new THREE.BufferAttribute(shore, 1));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.waterMaterial = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uNight: { value: 0 },
          uDeepColor: { value: new THREE.Color('#2c7873') },
          uShallowColor: { value: new THREE.Color('#5ca89a') },
          uFoamColor: { value: new THREE.Color('#e8f4ee') },
          uNormalTex: { value: this.textures.waterNormal },
          uFogColor: { value: new THREE.Color('#dce8df') },
          uFogDensity: { value: 0.0028 },
        },
        vertexShader: /* glsl */ `
          attribute float aShore;
          uniform float uTime;
          varying vec2 vUv;
          varying float vShore;
          varying float vFogDepth;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vShore = aShore;
            vec3 p = position;
            p.y += sin(p.x * 0.42 + p.z * 0.25 + uTime * 1.4) * 0.035;
            p.y += cos(p.z * 0.48 - uTime * 1.1) * 0.025;
            vec4 world = modelMatrix * vec4(p, 1.0);
            vWorldPos = world.xyz;
            vec4 mv = viewMatrix * world;
            vFogDepth = -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uNight;
          uniform vec3 uDeepColor;
          uniform vec3 uShallowColor;
          uniform vec3 uFoamColor;
          uniform sampler2D uNormalTex;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec2 vUv;
          varying float vShore;
          varying float vFogDepth;
          varying vec3 vWorldPos;
          void main() {
            vec2 uv1 = vUv * vec2(2.2, 1.8) + vec2(0.0, -uTime * 0.065);
            vec2 uv2 = vUv * vec2(3.1, 2.4) + vec2(uTime * 0.025, -uTime * 0.045);
            vec3 n1 = texture2D(uNormalTex, uv1).rgb * 2.0 - 1.0;
            vec3 n2 = texture2D(uNormalTex, uv2).rgb * 2.0 - 1.0;
            vec3 ripple = normalize(n1 + n2);

            float depthT = smoothstep(0.05, 0.72, vShore);
            vec3 waterCol = mix(uShallowColor, uDeepColor, depthT);

            float glint = pow(clamp(ripple.x * 0.5 + ripple.y * 0.5 + 0.55, 0.0, 1.0), 8.0) * 0.28;
            waterCol += vec3(0.95, 0.94, 0.82) * glint * (1.0 - uNight * 0.65);

            waterCol = mix(waterCol, waterCol * vec3(0.42, 0.52, 0.68), uNight * 0.78);

            float foamWave = sin(vWorldPos.z * 0.85 + uTime * 2.0 + vWorldPos.x * 0.5) * 0.04;
            float foam = smoothstep(0.24, 0.04, vShore + foamWave) * smoothstep(0.0, 0.06, vShore);
            waterCol = mix(waterCol, mix(uFoamColor, vec3(0.55, 0.66, 0.78), uNight * 0.6), foam * 0.55);

            float alpha = mix(0.62, 0.84, depthT) * smoothstep(0.0, 0.05, vShore);

            float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
            waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

            gl_FragColor = vec4(waterCol, alpha);
          }
        `,
      }),
    );

    const water = new THREE.Mesh(geo, this.waterMaterial);
    water.name = 'river_water';
    water.receiveShadow = true;
    water.renderOrder = 2;
    this.root.add(water);
  }

  // ---------------------------------------------------------------------------
  // Reusable Architectural Helpers
  // ---------------------------------------------------------------------------

  private createHangingLantern(
    x: number,
    y: number,
    z: number,
    colorHex = '#ff9842',
    scale = 1.0,
    withCordHeight = 0.45,
    alwaysWarm = false,
  ): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const woodParts: THREE.BufferGeometry[] = [];
    if (withCordHeight > 0) {
      const cord = new THREE.CylinderGeometry(0.015, 0.015, withCordHeight, 4);
      cord.translate(0, withCordHeight * 0.5 + 0.2 * scale, 0);
      woodParts.push(cord);
    }
    const topCap = new THREE.CylinderGeometry(0.1 * scale, 0.1 * scale, 0.06 * scale, 7);
    topCap.translate(0, 0.23 * scale, 0);
    woodParts.push(topCap);
    const botCap = new THREE.CylinderGeometry(0.1 * scale, 0.1 * scale, 0.06 * scale, 7);
    botCap.translate(0, -0.23 * scale, 0);
    woodParts.push(botCap);
    const mergedWood = safeMerge(woodParts);
    if (mergedWood) {
      g.add(new THREE.Mesh(this.trackGeo(mergedWood), this.darkWoodMat));
    }

    const shadeGeo = new THREE.SphereGeometry(0.2 * scale, 9, 7);
    shadeGeo.scale(0.88, 1.18, 0.88);
    const tasselGeo = new THREE.CylinderGeometry(0.02 * scale, 0.045 * scale, 0.24 * scale, 5);
    tasselGeo.translate(0, -0.36 * scale, 0);
    const mergedShade = safeMerge([shadeGeo, tasselGeo]);

    const shadeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: alwaysWarm ? 1.35 : 0.25,
        roughness: 0.55,
      }),
    );
    if (mergedShade) {
      g.add(new THREE.Mesh(this.trackGeo(mergedShade), shadeMat));
    }

    const haloMat = this.trackMat(
      new THREE.SpriteMaterial({
        map: this.textures.glowSprite,
        color: colorHex,
        transparent: true,
        opacity: alwaysWarm ? 0.34 : 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(2.4 * scale);
    g.add(halo);

    this.lanterns.push({
      shadeMat,
      halo,
      baseIntensity: alwaysWarm ? 1.65 : 1.5,
      alwaysWarm,
    });
    return g;
  }

  private createStoneLantern(glowColor = '#ffb25c'): THREE.Group {
    const g = new THREE.Group();
    const parts: THREE.BufferGeometry[] = [];
    const base = new THREE.BoxGeometry(0.82, 0.35, 0.82);
    base.translate(0, 0.18, 0);
    parts.push(base);
    const shaft = new THREE.CylinderGeometry(0.18, 0.24, 1.1, 6);
    shaft.translate(0, 0.85, 0);
    parts.push(shaft);
    const roof = new THREE.ConeGeometry(0.68, 0.48, 4);
    roof.rotateY(Math.PI / 4);
    roof.translate(0, 2.08, 0);
    parts.push(roof);
    const merged = safeMerge(parts);
    if (merged) {
      const stoneMesh = new THREE.Mesh(this.trackGeo(merged), this.mossStoneMat);
      stoneMesh.receiveShadow = true;
      g.add(stoneMesh);
    }

    const shadeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: glowColor,
        emissive: glowColor,
        emissiveIntensity: 0.22,
        roughness: 0.55,
      }),
    );
    const box = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.44, 0.42)), shadeMat);
    box.position.y = 1.62;
    g.add(box);

    const halo = new THREE.Sprite(
      this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSprite,
          color: glowColor,
          transparent: true,
          opacity: 0.1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    halo.position.y = 1.62;
    halo.scale.setScalar(2.3);
    g.add(halo);

    this.lanterns.push({ shadeMat, halo, baseIntensity: 1.4 });
    return g;
  }

  private createVietnameseHouse(
    width: number,
    depth: number,
    wallHeight: number,
    options?: {
      thatch?: boolean;
      openFront?: boolean;
      lanternColor?: string;
    },
  ): THREE.Group {
    const g = new THREE.Group();
    const useThatch = options?.thatch ?? false;
    const roofM = useThatch ? this.thatchMat : this.roofMat;

    const plinthH = 0.52;
    const plinth = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(width + 0.9, plinthH, depth + 0.9)),
      this.mossStoneMat,
    );
    plinth.position.y = plinthH * 0.5 - 0.15;
    plinth.receiveShadow = true;
    g.add(plinth);

    const floorY = plinthH - 0.15;

    if (!options?.openFront) {
      const walls = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(width, wallHeight, depth)),
        this.plasterMat,
      );
      walls.position.y = floorY + wallHeight * 0.5;
      walls.castShadow = true;
      walls.receiveShadow = true;
      g.add(walls);

      const door = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(1.5, 2.0, 0.18)),
        this.darkWoodMat,
      );
      door.position.set(0, floorY + 1.0, depth * 0.5 + 0.04);
      g.add(door);

      const winMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f7d89c',
          emissive: '#ffab47',
          emissiveIntensity: 0.18,
          roughness: 0.7,
        }),
      );
      const winParts: THREE.BufferGeometry[] = [];
      const frameParts: THREE.BufferGeometry[] = [];
      for (const sx of [-1, 1]) {
        const wg = new THREE.BoxGeometry(1.05, 0.95, 0.14);
        wg.translate(sx * (width * 0.28), floorY + wallHeight * 0.56, depth * 0.5 + 0.03);
        winParts.push(wg);
        const fg = new THREE.BoxGeometry(1.22, 1.12, 0.08);
        fg.translate(sx * (width * 0.28), floorY + wallHeight * 0.56, depth * 0.5 + 0.01);
        frameParts.push(fg);
      }
      const mergedWins = safeMerge(winParts);
      if (mergedWins) g.add(new THREE.Mesh(this.trackGeo(mergedWins), winMat));
      const mergedFrames = safeMerge(frameParts);
      if (mergedFrames) g.add(new THREE.Mesh(this.trackGeo(mergedFrames), this.darkWoodMat));
      this.lanterns.push({
        shadeMat: winMat,
        halo: new THREE.Sprite(
          this.trackMat(new THREE.SpriteMaterial({ visible: false })),
        ),
        baseIntensity: 0.9,
      });
    } else {
      const back = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(width, wallHeight, 0.28)),
        this.plasterMat,
      );
      back.position.set(0, floorY + wallHeight * 0.5, -depth * 0.5 + 0.14);
      back.castShadow = true;
      back.receiveShadow = true;
      g.add(back);
    }

    const pParts: THREE.BufferGeometry[] = [];
    const px = width * 0.48;
    const pz = depth * 0.48;
    for (const [cx, cz] of [
      [-px, -pz],
      [px, -pz],
      [-px, pz + 0.45],
      [px, pz + 0.45],
    ]) {
      const pg = new THREE.CylinderGeometry(0.13, 0.15, wallHeight + 0.2, 7);
      pg.translate(cx, floorY + wallHeight * 0.5, cz);
      pParts.push(pg);
    }
    const mergedPillars = safeMerge(pParts);
    if (mergedPillars) {
      g.add(new THREE.Mesh(this.trackGeo(mergedPillars), this.darkWoodMat));
    }

    const roofW = width + 2.3;
    const roofD = depth + 2.6;
    const roofGeo = this.trackGeo(new THREE.ConeGeometry(Math.max(roofW, roofD) * 0.72, 2.25, 4));
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale(roofW / Math.max(roofW, roofD), 1, roofD / Math.max(roofW, roofD));

    const roof = new THREE.Mesh(roofGeo, roofM);
    roof.position.y = floorY + wallHeight + 1.02;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    const ridge = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(roofW * 0.36, 0.22, 0.26)),
      useThatch ? this.woodMat : this.stoneMat,
    );
    ridge.position.y = floorY + wallHeight + 2.08;
    g.add(ridge);

    const lColor = options?.lanternColor ?? '#ff9442';
    g.add(
      this.createHangingLantern(-width * 0.32, floorY + wallHeight - 0.35, depth * 0.5 + 0.65, lColor, 0.85, 0.35),
    );
    g.add(
      this.createHangingLantern(width * 0.32, floorY + wallHeight - 0.35, depth * 0.5 + 0.65, lColor, 0.85, 0.35),
    );

    return g;
  }

  // ---------------------------------------------------------------------------
  // 3. Landmark 1: Làng An Yên (0, 0) + Interactive Giếng Đá Cổ
  // ---------------------------------------------------------------------------

  private buildVillageLandmark(): void {
    // Aligned strictly with STATIC_COLLIDERS!
    const houseNW = this.createVietnameseHouse(6.2, 4.6, 2.7, { lanternColor: '#ff9645' });
    this.placeOnTerrain(houseNW, -19, -2, Math.PI * 0.42);

    const teaPavilion = this.createVietnameseHouse(6.0, 4.6, 2.7, {
      openFront: true,
      lanternColor: '#ffa84a',
    });
    const teaTable = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.1, 0.52, 1.0)),
      this.darkWoodMat,
    );
    teaTable.position.set(0, 0.63, 0.9);
    teaPavilion.add(teaTable);
    const potMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#c87e52', roughness: 0.42, metalness: 0.05 }),
    );
    const pot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.16, 10, 8)), potMat);
    pot.position.set(-0.2, 0.98, 0.9);
    teaPavilion.add(pot);
    for (const ox of [0.22, 0.42, 0.6]) {
      const cup = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.06, 0.05, 0.08, 8)),
        this.plasterMat,
      );
      cup.position.set(ox, 0.93, 0.85 + (ox === 0.42 ? 0.14 : -0.06));
      teaPavilion.add(cup);
    }
    this.placeOnTerrain(teaPavilion, 18, -12, -Math.PI * 0.25);

    const weaverHouse = this.createVietnameseHouse(5.8, 4.4, 2.65, { lanternColor: '#ff7a5e' });
    this.placeOnTerrain(weaverHouse, -16, 22, Math.PI * 0.78);

    const silkRack = new THREE.Group();
    const rackPostGeo = this.trackGeo(new THREE.CylinderGeometry(0.07, 0.08, 2.4, 6));
    for (const sx of [-1.4, 1.4]) {
      const post = new THREE.Mesh(rackPostGeo, this.woodMat);
      post.position.set(sx, 1.2, 0);
      silkRack.add(post);
    }
    const crossBar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6)),
      this.woodMat,
    );
    crossBar.rotation.z = Math.PI / 2;
    crossBar.position.y = 2.25;
    silkRack.add(crossBar);
    const silkColors = ['#c84248', '#2f8a75', '#e6a83a', '#44639e'];
    silkColors.forEach((hex, idx) => {
      const sMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.silkColor,
          color: hex,
          roughness: 0.65,
          side: THREE.DoubleSide,
        }),
      );
      const cloth = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.56, 1.75)), sMat);
      cloth.position.set(-1.0 + idx * 0.66, 1.38, 0.04);
      cloth.rotation.x = 0.05;
      silkRack.add(cloth);
    });
    this.placeOnTerrain(silkRack, -11.5, 19.2, Math.PI * 0.75);

    const houseSE = this.createVietnameseHouse(5.8, 4.4, 2.65, { lanternColor: '#ffc25c' });
    this.placeOnTerrain(houseSE, 18, 14, -Math.PI * 0.62);

    // Ancient Banyan Tree (12, 4)
    const banyan = new THREE.Group();
    const trunk = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.15, 1.95, 5.4, 10)),
      this.darkWoodMat,
    );
    trunk.position.y = 2.5;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    banyan.add(trunk);

    const rootParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.3;
      const r = 1.8 + (i % 2) * 0.6;
      const ar = new THREE.CylinderGeometry(0.08, 0.12, 4.4, 5);
      ar.rotateZ(Math.cos(ang) * 0.12);
      ar.translate(Math.cos(ang) * r, 2.1, Math.sin(ang) * r);
      rootParts.push(ar);
    }
    const mergedRoots = safeMerge(rootParts);
    if (mergedRoots) banyan.add(new THREE.Mesh(this.trackGeo(mergedRoots), this.woodMat));

    const banyanLeafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#4f8141', roughness: 0.9, metalness: 0.0 }),
    );
    const puffs: Array<[number, number, number, number, number, number]> = [
      [0, 6.2, 0, 4.6, 2.5, 4.6],
      [-2.8, 5.4, 1.4, 2.9, 1.9, 2.9],
      [2.6, 5.6, -1.6, 3.1, 2.0, 2.8],
      [1.8, 5.2, 2.4, 2.6, 1.7, 2.6],
      [-2.1, 5.5, -2.2, 2.8, 1.8, 2.7],
    ];
    const canopyParts: THREE.BufferGeometry[] = [];
    for (const [px, py, pz, sx, sy, sz] of puffs) {
      const cg = new THREE.IcosahedronGeometry(1, 1);
      cg.scale(sx, sy, sz);
      cg.translate(px, py, pz);
      canopyParts.push(cg);
    }
    const mergedBanyanCrown = safeMerge(canopyParts);
    if (mergedBanyanCrown) {
      const cm = new THREE.Mesh(this.trackGeo(mergedBanyanCrown), banyanLeafMat);
      cm.castShadow = true;
      cm.receiveShadow = true;
      banyan.add(cm);
    }
    banyan.add(this.createHangingLantern(-2.9, 3.7, 1.3, '#ff9840', 0.95, 0.8));
    banyan.add(this.createHangingLantern(2.5, 3.6, 1.6, '#ffbd4f', 0.9, 0.9));
    banyan.add(this.createHangingLantern(0.6, 3.8, -2.4, '#ff7d47', 0.9, 0.85));
    this.placeOnTerrain(banyan, 12, 4, 0);

    // Interactive Ancient Stone Well (Giếng đá cổ) at WELL_POSITION (-4, -12)
    const well = new THREE.Group();
    const wellRing = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.25, 1.35, 0.95, 14)),
      this.mossStoneMat,
    );
    wellRing.position.y = 0.45;
    wellRing.castShadow = true;
    wellRing.receiveShadow = true;
    well.add(wellRing);

    const wellWater = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(1.02, 14)),
      this.trackMat(
        new THREE.MeshStandardMaterial({ color: '#2e7d82', roughness: 0.18, metalness: 0.12 }),
      ),
    );
    wellWater.rotation.x = -Math.PI / 2;
    wellWater.position.y = 0.78;
    well.add(wellWater);

    for (const sx of [-1.08, 1.08]) {
      const wp = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 2.5, 6)),
        this.darkWoodMat,
      );
      wp.position.set(sx, 1.65, 0);
      well.add(wp);
    }
    const cross = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 2.5, 6)),
      this.woodMat,
    );
    cross.rotation.z = Math.PI / 2;
    cross.position.y = 2.65;
    well.add(cross);

    // Hanging wooden bucket & rope
    const rope = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 1.25, 4)),
      this.thatchMat,
    );
    rope.position.set(0.18, 2.02, 0);
    well.add(rope);
    const bucket = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.19, 0.15, 0.3, 9)),
      this.woodMat,
    );
    bucket.position.set(0.18, 1.32, 0);
    well.add(bucket);

    const wellRoof = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(1.85, 0.95, 4)),
      this.roofMat,
    );
    wellRoof.rotation.y = Math.PI / 4;
    wellRoof.scale.set(1.15, 0.85, 0.9);
    wellRoof.position.y = 3.05;
    wellRoof.castShadow = true;
    well.add(wellRoof);
    this.placeOnTerrain(well, WELL_POSITION.x, WELL_POSITION.z, 0.25);

    this.placeOnTerrain(this.createStoneLantern('#ffaa4c'), 7.5, -6.5, 0);
    this.placeOnTerrain(this.createStoneLantern('#ffb858'), -8.5, 1.5, 0);
  }

  // ---------------------------------------------------------------------------
  // 4. Landmark 2: Cầu Đá Rêu (52, -62)
  // ---------------------------------------------------------------------------

  private buildBridgeLandmark(): void {
    const cx = BRIDGE_SPEC.center.x;
    const cz = BRIDGE_SPEC.center.z;
    const halfLen = BRIDGE_SPEC.length * 0.5;
    const halfW = BRIDGE_SPEC.width * 0.5;
    const segs = 30;

    const bridgeGroup = new THREE.Group();
    bridgeGroup.name = 'cau_da_reu';

    const mossParts: THREE.BufferGeometry[] = [];
    const stoneParts: THREE.BufferGeometry[] = [];
    const mossPatchParts: THREE.BufferGeometry[] = [];
    const m4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const vPos = new THREE.Vector3();
    const vScale = new THREE.Vector3(1, 1, 1);

    const pushBox = (
      arr: THREE.BufferGeometry[],
      w: number,
      h: number,
      d: number,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      const g = new THREE.BoxGeometry(w, h, d);
      euler.set(rx, ry, rz);
      quat.setFromEuler(euler);
      vPos.set(px, py, pz);
      m4.compose(vPos, quat, vScale);
      g.applyMatrix4(m4);
      arr.push(g);
    };

    const slabLen = BRIDGE_SPEC.length / segs + 0.08;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const xm = cx - halfLen + (t0 + t1) * 0.5 * BRIDGE_SPEC.length;
      const y0 = getBridgeDeckHeight(cx - halfLen + t0 * BRIDGE_SPEC.length, cz) ?? BRIDGE_SPEC.deckBaseY;
      const y1 = getBridgeDeckHeight(cx - halfLen + t1 * BRIDGE_SPEC.length, cz) ?? BRIDGE_SPEC.deckBaseY;
      const ym = (y0 + y1) * 0.5;
      const pitch = Math.atan2(y1 - y0, BRIDGE_SPEC.length / segs);

      pushBox(mossParts, slabLen, 0.48, BRIDGE_SPEC.width, xm, ym - 0.24, cz, 0, 0, pitch);
      for (const sz of [-1, 1]) {
        pushBox(stoneParts, slabLen, 0.88, 0.42, xm, ym + 0.42, cz + sz * (halfW - 0.22), 0, 0, pitch);
      }
      const absU = Math.abs((xm - cx) / halfLen);
      if (absU > 0.42) {
        const depthH = ym - -2.6;
        pushBox(
          mossParts,
          slabLen,
          Math.max(0.5, depthH),
          BRIDGE_SPEC.width - 0.2,
          xm,
          ym - depthH * 0.5 - 0.24,
          cz,
        );
      }
    }

    for (const sz of [-1, 1]) {
      const arch = new THREE.TorusGeometry(7.2, 0.65, 8, 24, Math.PI);
      arch.translate(cx, -3.0, cz + sz * (halfW - 0.55));
      mossParts.push(arch);
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = cx + sx * (halfLen - 0.6);
        const pz = cz + sz * (halfW - 0.22);
        const py = getBridgeDeckHeight(px, pz) ?? BRIDGE_SPEC.deckBaseY;
        pushBox(mossParts, 0.58, 1.8, 0.58, px, py + 0.9, pz);
        const cap = new THREE.ConeGeometry(0.5, 0.36, 4);
        cap.rotateY(Math.PI / 4);
        cap.translate(px, py + 1.98, pz);
        mossParts.push(cap);
        bridgeGroup.add(this.createHangingLantern(px, py + 1.48, pz + sz * 0.25, '#ffa64a', 0.68, 0.16));
      }
    }

    for (let i = 0; i < 6; i++) {
      const mx = cx - 9 + i * 3.6;
      const my = getBridgeDeckHeight(mx, cz) ?? BRIDGE_SPEC.deckBaseY;
      const mGeo = new THREE.SphereGeometry(0.28, 7, 5);
      mGeo.scale(1.4, 0.24, 0.72);
      mGeo.translate(mx, my + 0.82, cz + (i % 2 === 0 ? 1 : -1) * (halfW - 0.22));
      mossPatchParts.push(mGeo);
    }

    const mergedMoss = safeMerge(mossParts);
    if (mergedMoss) {
      const mesh = new THREE.Mesh(this.trackGeo(mergedMoss), this.mossStoneMat);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      bridgeGroup.add(mesh);
    }
    const mergedStone = safeMerge(stoneParts);
    if (mergedStone) {
      const mesh = new THREE.Mesh(this.trackGeo(mergedStone), this.stoneMat);
      mesh.receiveShadow = true;
      bridgeGroup.add(mesh);
    }
    const mergedPatches = safeMerge(mossPatchParts);
    if (mergedPatches) {
      bridgeGroup.add(new THREE.Mesh(this.trackGeo(mergedPatches), this.mossMat));
    }

    this.root.add(bridgeGroup);
  }

  // ---------------------------------------------------------------------------
  // 5. Landmark 3: Bến Đò Chiều (112, -112)
  // ---------------------------------------------------------------------------

  private buildWharfLandmark(): void {
    const group = new THREE.Group();
    group.name = 'ben_do_chieu';

    const ax = WHARF_SPEC.basePos.x;
    const az = WHARF_SPEC.basePos.z;
    const bx = WHARF_SPEC.tipPos.x;
    const bz = WHARF_SPEC.tipPos.z;
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const len = Math.hypot(bx - ax, bz - az);
    const angle = Math.atan2(bz - az, bx - ax);

    const pier = new THREE.Group();
    pier.position.set(mx, WHARF_SPEC.deckY, mz);
    pier.rotation.y = -angle;

    const deck = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(len + 0.8, 0.28, WHARF_SPEC.width)),
      this.woodMat,
    );
    deck.position.y = -0.14;
    deck.receiveShadow = true;
    deck.castShadow = true;
    pier.add(deck);

    const pilingParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= 4; i++) {
      const lx = -len * 0.48 + (i / 4) * (len * 0.96);
      for (const sz of [-1, 1]) {
        const pg = new THREE.CylinderGeometry(0.18, 0.22, 4.6, 7);
        pg.translate(lx, -2.05, sz * (WHARF_SPEC.width * 0.46));
        pilingParts.push(pg);
        const bg = new THREE.CylinderGeometry(0.17, 0.19, 0.65, 7);
        bg.translate(lx, 0.3, sz * (WHARF_SPEC.width * 0.46));
        pilingParts.push(bg);
      }
    }
    const mergedPilings = safeMerge(pilingParts);
    if (mergedPilings) {
      const mesh = new THREE.Mesh(this.trackGeo(mergedPilings), this.darkWoodMat);
      mesh.castShadow = true;
      pier.add(mesh);
    }
    group.add(pier);

    for (const lp of WHARF_LANTERN_POSITIONS) {
      const postGroup = new THREE.Group();
      const baseY = getWalkableHeight(lp.position.x, lp.position.z);
      postGroup.position.set(lp.position.x, baseY, lp.position.z);

      const post = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 2.35, 6)),
        this.darkWoodMat,
      );
      post.position.y = 1.18;
      postGroup.add(post);

      const arm = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.6, 0.08, 0.08)),
        this.darkWoodMat,
      );
      arm.position.set(0.24, 2.24, 0);
      postGroup.add(arm);

      const shadeMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#b89474',
          emissive: '#ff9638',
          emissiveIntensity: 0.0,
          roughness: 0.62,
        }),
      );
      const shade = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.22, 10, 8)), shadeMat);
      shade.scale.set(0.9, 1.2, 0.9);
      shade.position.set(0.45, 1.94, 0);
      postGroup.add(shade);

      const halo = new THREE.Sprite(
        this.trackMat(
          new THREE.SpriteMaterial({
            map: this.textures.glowSprite,
            color: '#ff9e44',
            transparent: true,
            opacity: 0.0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      halo.position.set(0.45, 1.94, 0);
      halo.scale.setScalar(2.8);
      postGroup.add(halo);

      group.add(postGroup);
      this.wharfLanterns.push({
        id: lp.id,
        labelVi: lp.labelVi,
        position: { x: lp.position.x, y: baseY + 1.2, z: lp.position.z },
        shadeMat,
        halo,
        lit: false,
      });
    }

    // Chú Ba's boatman hut matched to col_wharf_hut (121, -116)
    const hut = this.createVietnameseHouse(4.8, 3.8, 2.35, {
      thatch: true,
      lanternColor: '#ff9248',
    });
    this.placeOnTerrain(hut, 121, -116, -Math.PI * 0.48);

    // 3 bobbing sampan boats moored in the river bay west of the wharf tip
    const boatCoords: Array<[number, number, number]> = [
      [81.5, -104.5, 0.25],
      [78.5, -117.5, -0.35],
      [83.5, -124.5, 0.55],
    ];
    for (let i = 0; i < boatCoords.length; i++) {
      const [bxPos, bzPos, yaw] = boatCoords[i];
      const boat = this.createSampanBoat();
      boat.position.set(bxPos, WATER_LEVEL + 0.08, bzPos);
      boat.rotation.y = yaw;
      group.add(boat);
      this.boats.push({
        group: boat,
        baseY: WATER_LEVEL + 0.08,
        baseRotZ: 0,
        baseRotX: 0,
        phase: i * 1.9,
      });
    }

    this.root.add(group);
  }

  private createSampanBoat(): THREE.Group {
    const boat = new THREE.Group();
    const hullGeo = this.trackGeo(new THREE.CylinderGeometry(0.75, 0.55, 4.4, 8, 1, false, 0, Math.PI));
    hullGeo.rotateZ(Math.PI / 2);
    hullGeo.rotateX(Math.PI);
    const hull = new THREE.Mesh(hullGeo, this.woodMat);
    hull.scale.set(1.0, 0.62, 1.0);
    hull.position.y = 0.28;
    hull.castShadow = true;
    boat.add(hull);

    const hoodGeo = this.trackGeo(new THREE.CylinderGeometry(0.78, 0.78, 1.7, 10, 1, true, 0, Math.PI));
    hoodGeo.rotateZ(Math.PI / 2);
    const hood = new THREE.Mesh(hoodGeo, this.thatchMat);
    hood.position.set(0, 0.35, 0);
    hood.castShadow = true;
    boat.add(hood);

    boat.add(this.createHangingLantern(1.9, 0.85, 0, '#ffae4e', 0.45, 0.1));
    return boat;
  }

  // ---------------------------------------------------------------------------
  // 6. Landmark 4: Đồi Lúa Vàng (-125, 72)
  // ---------------------------------------------------------------------------

  private buildRiceTerraceLandmark(): void {
    const hut = this.createVietnameseHouse(4.6, 3.8, 2.5, {
      thatch: true,
      openFront: true,
      lanternColor: '#ffc957',
    });
    this.placeOnTerrain(hut, -132, 79, 0.58);

    // Bamboo scarecrow with nón lá
    const scarecrow = new THREE.Group();
    const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 2.3, 6)), this.bambooMat);
    pole.position.y = 1.15;
    scarecrow.add(pole);
    const arms = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 1.65, 6)), this.bambooMat);
    arms.rotation.z = Math.PI / 2;
    arms.position.y = 1.52;
    scarecrow.add(arms);
    const tunic = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.45, 0.95, 6)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#4d6f8e', roughness: 0.9 })),
    );
    tunic.position.y = 1.25;
    scarecrow.add(tunic);
    const nonLa = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.56, 0.34, 14)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#e4cd8d', roughness: 0.88 })),
    );
    nonLa.position.y = 2.18;
    scarecrow.add(nonLa);
    this.placeOnTerrain(scarecrow, -118, 69, -0.4);

    // Tufted golden rice clumps hugging terraced contours around (-125, 72)
    const rng = seeded(2044);
    const bladeParts: THREE.BufferGeometry[] = [];
    const bladesPerClump = 7;
    const cBase = new THREE.Color('#6f853c');
    const cMid = new THREE.Color('#ddb632');
    const cTip = new THREE.Color('#f5d55c');
    const cWork = new THREE.Color();

    for (let b = 0; b < bladesPerClump; b++) {
      const ang = (b / bladesPerClump) * Math.PI * 2 + (b % 2) * 0.28;
      const bladeH = 0.72 + (b % 3) * 0.12;
      const lean = 0.24 + (b % 2) * 0.14;
      const seg = new THREE.BoxGeometry(0.055, bladeH, 0.025, 1, 3, 1);
      const bp = seg.attributes.position as THREE.BufferAttribute;
      const bCol = new Float32Array(bp.count * 3);
      for (let v = 0; v < bp.count; v++) {
        const ly = bp.getY(v) + bladeH * 0.5;
        const t = clamp(ly / bladeH, 0, 1);
        const taper = 1 - t * 0.72;
        const archOut = t * t * lean;
        bp.setX(v, bp.getX(v) * taper);
        bp.setY(v, ly - t * t * 0.12);
        bp.setZ(v, bp.getZ(v) * taper + archOut);
        if (t < 0.45) cWork.copy(cBase).lerp(cMid, t / 0.45);
        else cWork.copy(cMid).lerp(cTip, (t - 0.45) / 0.55);
        bCol[v * 3] = cWork.r;
        bCol[v * 3 + 1] = cWork.g;
        bCol[v * 3 + 2] = cWork.b;
      }
      seg.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
      seg.rotateY(ang);
      seg.translate(Math.cos(ang) * 0.14, 0, Math.sin(ang) * 0.14);
      bladeParts.push(seg);
    }
    const stalkGeo = this.trackGeo(safeMerge(bladeParts) ?? new THREE.BoxGeometry(0.3, 0.7, 0.3));
    const stalkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 }),
    );

    const maxStalks = 1150;
    const mesh = new THREE.InstancedMesh(stalkGeo, stalkMat, maxStalks);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();
    let count = 0;

    const rings = [16, 19.5, 23, 26.5, 30, 34, 38, 42, 46.5, 51];
    for (const ringR of rings) {
      const stepsOnRing = Math.floor(ringR * 3.1);
      for (let s = 0; s < stepsOnRing && count < maxStalks; s++) {
        const ang = (s / stepsOnRing) * Math.PI * 2 + (rng() - 0.5) * 0.08;
        const rad = ringR + (rng() - 0.5) * 1.6;
        const x = -125 + Math.cos(ang) * rad;
        const z = 72 + Math.sin(ang) * rad;
        if (getRoadDistance(x, z) < 3.6) continue;
        if (this.collisionWorld.isPointBlocked(x, z, 0.8)) continue;
        const y = getTerrainHeight(x, z);
        const n = getTerrainNormal(x, z);
        if (1 - n.y > 0.34) continue;
        dummy.position.set(x, y - 0.04, z);
        dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
        const sx = 1.05 + rng() * 0.58;
        const sy = 0.85 + rng() * 0.5;
        dummy.scale.set(sx, sy, sx);
        dummy.updateMatrix();
        mesh.setMatrixAt(count, dummy.matrix);
        cTmp.setHSL(0.12 + rng() * 0.03, 0.18 + rng() * 0.12, 0.88 + rng() * 0.12);
        mesh.setColorAt(count, cTmp);
        count++;
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.riceStalksMesh = mesh;
    this.root.add(mesh);
    this.instancedGroupsCount++;
  }

  // ---------------------------------------------------------------------------
  // 7. Landmark 5: Rừng Trúc Sương (-145, -115) — Solid Bamboo Trunk Clusters
  // ---------------------------------------------------------------------------

  private buildBambooLandmark(): void {
    const shrine = this.createVietnameseHouse(4.6, 4.0, 2.5, {
      thatch: true,
      lanternColor: '#8ee6a8',
    });
    this.placeOnTerrain(shrine, -154, -120, Math.PI * 0.28);

    const lanternPts: Array<[number, number]> = [
      [-126, -100],
      [-136, -109],
      [-149, -116],
    ];
    for (const [lx, lz] of lanternPts) {
      this.placeOnTerrain(this.createStoneLantern('#b6f0c0'), lx, lz, 0);
    }

    // Build tight 4-culm bamboo clump geometry so each cluster has 1 solid trunk collider!
    const rng = seeded(3091);
    const culmParts: THREE.BufferGeometry[] = [];
    const clumpOffsets: Array<[number, number, number]> = [
      [0, 0, 1.0],
      [0.36, 0.22, 0.92],
      [-0.32, 0.26, 0.88],
      [0.08, -0.34, 0.96],
    ];
    for (const [ox, oz, hs] of clumpOffsets) {
      const c = new THREE.CylinderGeometry(0.11, 0.16, 10.6 * hs, 6);
      c.translate(ox, 5.3 * hs, oz);
      culmParts.push(c);
    }
    const clumpGeo = this.trackGeo(safeMerge(culmParts) ?? new THREE.CylinderGeometry(0.25, 0.35, 10.5, 6));

    const leafGeo = this.trackGeo(new THREE.IcosahedronGeometry(2.3, 0));
    leafGeo.scale(1.25, 0.56, 1.25);
    const leafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#4f8242', roughness: 0.88, metalness: 0.0 }),
    );

    const maxClumps = 72;
    const culms = new THREE.InstancedMesh(clumpGeo, this.bambooMat, maxClumps);
    const canopies = new THREE.InstancedMesh(leafGeo, leafMat, maxClumps);
    culms.castShadow = true;
    culms.receiveShadow = true;
    canopies.castShadow = false;

    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();
    let count = 0;

    for (let i = 0; i < 650 && count < maxClumps; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = 10 + rng() * 44;
      const x = -145 + Math.cos(ang) * rad;
      const z = -115 + Math.sin(ang) * rad;
      if (!this.isSpotSafeForObstacle(x, z, 1.8)) continue;
      if (getRoadDistance(x, z) < 4.5) continue;
      if (Math.hypot(x + 145, z + 115) < 8) continue;

      const y = getTerrainHeight(x, z);
      const hScale = 0.78 + rng() * 0.55;
      const leanX = (rng() - 0.5) * 0.08;
      const leanZ = (rng() - 0.5) * 0.08;

      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.set(leanX, rng() * Math.PI * 2, leanZ);
      dummy.scale.set(0.95 + rng() * 0.25, hScale, 0.95 + rng() * 0.25);
      dummy.updateMatrix();
      culms.setMatrixAt(count, dummy.matrix);
      cTmp.setHSL(0.24 + rng() * 0.06, 0.36 + rng() * 0.12, 0.42 + rng() * 0.16);
      culms.setColorAt(count, cTmp);

      dummy.position.set(x + leanZ * 7 * hScale, y + 9.4 * hScale, z - leanX * 7 * hScale);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.9 + rng() * 0.65);
      dummy.updateMatrix();
      canopies.setMatrixAt(count, dummy.matrix);
      cTmp.setHSL(0.26 + rng() * 0.06, 0.42 + rng() * 0.12, 0.34 + rng() * 0.14);
      canopies.setColorAt(count, cTmp);

      this.collisionWorld.addCircle(`col_bamboo_clump_${count}`, x, z, 0.68, 'tree');
      count++;
    }

    culms.count = count;
    canopies.count = count;
    culms.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (culms.instanceColor) culms.instanceColor.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;

    this.bambooCanopyMesh = canopies;
    this.root.add(culms, canopies);
    this.instancedGroupsCount += 2;
  }

  // ---------------------------------------------------------------------------
  // 8. Landmark 6: Chùa Cổ Đỉnh Mây — WALK-IN ENTERABLE MAIN HALL!
  // ---------------------------------------------------------------------------

  private buildTempleLandmark(): void {
    const spec = TEMPLE_INTERIOR_SPEC;
    const cx = spec.center.x; // 148
    const cz = spec.center.z; // 130
    const floorY = spec.floorY; // 25.8
    const ceilY = spec.ceilingY; // 30.6
    const wallH = ceilY - floorY; // 4.8
    const hw = spec.halfW; // 5.5 (11m wide)
    const hd = spec.halfD; // 4.5 (9m deep)
    const wt = spec.wallThickness; // 0.7
    const doorW = spec.doorWidth; // 3.4
    const doorH = spec.doorHeight; // 3.4

    const templeGroup = new THREE.Group();
    templeGroup.name = 'chua_co_dinh_may';

    // 1. Stone foundation plinth & warm flush timber interior floor at floorY = 25.8
    const plinthH = floorY - spec.baseGroundY + 0.5;
    const plinth = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2 + 1.8, plinthH, hd * 2 + 1.8)),
      this.mossStoneMat,
    );
    plinth.position.set(cx, floorY - plinthH * 0.5 - 0.04, cz);
    plinth.receiveShadow = true;
    templeGroup.add(plinth);

    const floorMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2 - 0.08, 0.1, hd * 2 - 0.08)),
      this.darkWoodMat,
    );
    floorMesh.position.set(cx, floorY - 0.05, cz);
    floorMesh.receiveShadow = true;
    templeGroup.add(floorMesh);

    // Subtle red ceremonial runner carpet from south doorway to altar
    const runner = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(2.4, hd * 2 - 2.6)),
      this.redLacquerMat,
    );
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(cx, floorY + 0.015, cz + 0.8);
    runner.receiveShadow = true;
    templeGroup.add(runner);

    // 2. Smooth front stone entrance ramp matching getInteriorFloorHeight (south side +Z)
    const rLen = spec.rampLength;
    const rDrop = floorY - spec.baseGroundY;
    const rHyp = Math.hypot(rLen, rDrop);
    const rAngle = Math.atan2(rDrop, rLen);
    const ramp = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(spec.rampWidth, 0.36, rHyp + 0.15)),
      this.stoneMat,
    );
    ramp.position.set(cx, (floorY + spec.baseGroundY) * 0.5 - 0.16, cz + hd + rLen * 0.5);
    ramp.rotation.x = rAngle;
    ramp.receiveShadow = true;
    templeGroup.add(ramp);

    // Subtle step tread strips along the ramp for visual craft
    for (let s = 1; s <= 4; s++) {
      const t = s / 5;
      const tread = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(spec.rampWidth - 0.1, 0.05, 0.18)),
        this.mossStoneMat,
      );
      tread.position.set(cx, floorY - rDrop * t - 0.01, cz + hd + rLen * t);
      templeGroup.add(tread);
    }

    // Low decorative stone ramp cheek curbs
    for (const sx of [-1, 1]) {
      const cheek = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.32, 0.58, rHyp)),
        this.mossStoneMat,
      );
      cheek.position.set(
        cx + sx * (spec.rampWidth * 0.5 + 0.16),
        (floorY + spec.baseGroundY) * 0.5 + 0.08,
        cz + hd + rLen * 0.5,
      );
      cheek.rotation.x = rAngle;
      templeGroup.add(cheek);
    }

    // 3. OPEN-DOORWAY WALLS matching buildInteriorWallColliders exactly!
    const wallY = floorY + wallH * 0.5;
    // North back wall
    const wallN = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2, wallH, wt)),
      this.plasterMat,
    );
    wallN.position.set(cx, wallY, cz - hd);
    wallN.castShadow = true;
    wallN.receiveShadow = true;
    templeGroup.add(wallN);

    // Warm interior back wood paneling accent
    const backPanel = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2 - 1.2, wallH - 0.4, 0.12)),
      this.redLacquerMat,
    );
    backPanel.position.set(cx, wallY, cz - hd + wt * 0.5 + 0.06);
    templeGroup.add(backPanel);

    // Glowing paper lattice windows on East & West walls for bright airy feel
    const winGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffe8bc',
        emissive: '#ffbc6b',
        emissiveIntensity: 0.58,
        roughness: 0.65,
      }),
    );
    for (const sx of [-1, 1]) {
      const wMesh = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(wt, wallH, hd * 2)),
        this.plasterMat,
      );
      wMesh.position.set(cx + sx * hw, wallY, cz);
      wMesh.castShadow = true;
      wMesh.receiveShadow = true;
      templeGroup.add(wMesh);

      // Warm translucent window panels inside & outside
      const winPanel = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(wt + 0.14, 1.8, 3.2)),
        winGlowMat,
      );
      winPanel.position.set(cx + sx * hw, floorY + 2.55, cz + 0.2);
      templeGroup.add(winPanel);
    }

    // TWO South front wall segments leaving the 3.4m doorway CLEANLY OPEN!
    const segW = hw - doorW * 0.5;
    for (const sx of [-1, 1]) {
      const seg = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(segW, wallH, wt)),
        this.plasterMat,
      );
      seg.position.set(cx + sx * (doorW * 0.5 + segW * 0.5), wallY, cz + hd);
      seg.castShadow = true;
      seg.receiveShadow = true;
      templeGroup.add(seg);

      // Front glowing side windows
      const frontWin = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(1.5, 1.65, wt + 0.12)),
        winGlowMat,
      );
      frontWin.position.set(cx + sx * (doorW * 0.5 + segW * 0.5), floorY + 2.5, cz + hd);
      templeGroup.add(frontWin);

      // Ornate red-lacquered door jamb
      const jamb = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.28, doorH + 0.2, wt + 0.22)),
        this.redLacquerMat,
      );
      jamb.position.set(cx + sx * (doorW * 0.5 + 0.14), floorY + doorH * 0.5, cz + hd);
      templeGroup.add(jamb);
    }

    // High doorway transom above doorH (3.4m) up to ceilingY (4.8m)
    const transomH = wallH - doorH;
    const transom = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(doorW + 0.56, transomH, wt + 0.1)),
      this.redLacquerMat,
    );
    transom.position.set(cx, floorY + doorH + transomH * 0.5, cz + hd);
    templeGroup.add(transom);

    // Golden plaque above the doorway
    const plaque = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.6, 0.72, 0.16)),
      this.goldMat,
    );
    plaque.position.set(cx, floorY + doorH + 0.65, cz + hd + wt * 0.5 + 0.12);
    templeGroup.add(plaque);

    // 4. Interior ceiling (flat warm wood strictly above ceilingY) + red-lacquered nave pillars
    const ceilingSlab = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2 + 0.6, 0.24, hd * 2 + 0.6)),
      this.darkWoodMat,
    );
    ceilingSlab.position.set(cx, ceilY + 0.12, cz);
    templeGroup.add(ceilingSlab);

    const pillarParts: THREE.BufferGeometry[] = [];
    for (const [ox, oz] of [
      [-3.8, 2.2],
      [3.8, 2.2],
      [-3.8, -1.6],
      [3.8, -1.6],
      [-4.9, hd + 0.9],
      [4.9, hd + 0.9],
      [-2.1, hd + 0.9],
      [2.1, hd + 0.9],
    ]) {
      const pg = new THREE.CylinderGeometry(0.24, 0.28, wallH, 8);
      pg.translate(cx + ox, wallY, cz + oz);
      pillarParts.push(pg);
    }
    const mergedTemplePillars = safeMerge(pillarParts);
    if (mergedTemplePillars) {
      const pm = new THREE.Mesh(this.trackGeo(mergedTemplePillars), this.redLacquerMat);
      pm.castShadow = true;
      templeGroup.add(pm);
    }

    // 5. Elevated Triple-Tier Curved Pagoda Roof (strictly above ceilingY = 30.6!)
    const neck1 = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(7.8, 1.4, 6.2)),
      this.plasterMat,
    );
    neck1.position.set(cx, ceilY + 2.0, cz);
    templeGroup.add(neck1);
    const neck2 = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(4.6, 1.25, 3.6)),
      this.plasterMat,
    );
    neck2.position.set(cx, ceilY + 3.85, cz);
    templeGroup.add(neck2);

    const tiers: Array<[number, number, number]> = [
      [15.2, 12.6, ceilY + 1.35],
      [10.8, 8.8, ceilY + 3.25],
      [6.8, 5.4, ceilY + 4.95],
    ];
    tiers.forEach(([rw, rd, ry], idx) => {
      const rGeo = this.trackGeo(new THREE.ConeGeometry(Math.max(rw, rd) * 0.68, 2.25, 4));
      rGeo.rotateY(Math.PI / 4);
      rGeo.scale(rw / Math.max(rw, rd), 1, rd / Math.max(rw, rd));
      const rMesh = new THREE.Mesh(rGeo, this.roofMat);
      rMesh.position.set(cx, ry, cz);
      rMesh.castShadow = idx === 0;
      rMesh.receiveShadow = true;
      templeGroup.add(rMesh);
    });
    const finial = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.14, 0.36, 1.4, 8)),
      this.goldMat,
    );
    finial.position.set(cx, ceilY + 6.45, cz);
    templeGroup.add(finial);

    // 6. Golden Buddha & Lotus Altar at north wall (matching interior_temple_altar box!)
    const altarZ = cz - hd + 1.3; // 126.8
    const altarGroup = new THREE.Group();
    altarGroup.position.set(cx, floorY, altarZ);

    const altarTable = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(5.0, 1.15, 1.35)),
      this.redLacquerMat,
    );
    altarTable.position.y = 0.58;
    altarGroup.add(altarTable);

    const altarTrim = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(5.12, 0.14, 1.42)),
      this.goldMat,
    );
    altarTrim.position.y = 1.16;
    altarGroup.add(altarTrim);

    // Radiant golden halo disc behind the Buddha
    const haloDisc = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(1.45, 24)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#ffd978',
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
        }),
      ),
    );
    haloDisc.position.set(0, 2.7, -0.52);
    altarGroup.add(haloDisc);

    // Stylized serene seated Golden Buddha on lotus pedestal (merged into 1 gold mesh)
    const buddhaParts: THREE.BufferGeometry[] = [];
    const lotusBase = new THREE.CylinderGeometry(0.95, 0.68, 0.42, 12);
    lotusBase.translate(0, 1.42, 0);
    buddhaParts.push(lotusBase);
    const knees = new THREE.CylinderGeometry(0.68, 0.78, 0.42, 10);
    knees.translate(0, 1.78, 0);
    buddhaParts.push(knees);
    const torso = new THREE.CylinderGeometry(0.38, 0.48, 0.88, 10);
    torso.translate(0, 2.32, 0);
    buddhaParts.push(torso);
    const head = new THREE.SphereGeometry(0.32, 12, 10);
    head.translate(0, 2.98, 0);
    buddhaParts.push(head);
    const crown = new THREE.SphereGeometry(0.14, 8, 6);
    crown.translate(0, 3.26, 0);
    buddhaParts.push(crown);
    const mergedBuddha = safeMerge(buddhaParts);
    if (mergedBuddha) altarGroup.add(new THREE.Mesh(this.trackGeo(mergedBuddha), this.goldMat));

    // Candles & lotus vases flanking the altar
    const candleFlameMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#ffcf6b' }),
    );
    for (const sx of [-1.75, 1.75]) {
      const candle = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.42, 8)),
        this.redLacquerMat,
      );
      candle.position.set(sx, 1.42, 0.25);
      altarGroup.add(candle);
      const flame = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.07, 6, 5)),
        candleFlameMat,
      );
      flame.scale.set(0.8, 1.6, 0.8);
      flame.position.set(sx, 1.7, 0.25);
      altarGroup.add(flame);

      const vase = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.12, 0.16, 0.48, 8)),
        this.bronzeMat,
      );
      vase.position.set(sx * 1.25, 1.45, -0.1);
      altarGroup.add(vase);
      const bloom = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.16, 7, 6)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: '#f598b2', roughness: 0.6 })),
      );
      bloom.position.set(sx * 1.25, 1.82, -0.1);
      altarGroup.add(bloom);
    }
    templeGroup.add(altarGroup);

    // 7. Interactive Bronze Incense Burner INSIDE the hall at exact INCENSE_POSITION!
    const burner = new THREE.Group();
    burner.position.set(INCENSE_POSITION.x, floorY, INCENSE_POSITION.z);
    const bBody = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.56, 0.42, 0.72, 12)),
      this.bronzeMat,
    );
    bBody.position.y = 0.68;
    burner.add(bBody);
    const ashBed = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.49, 0.49, 0.08, 12)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#a8a296', roughness: 0.96 })),
    );
    ashBed.position.y = 1.05;
    burner.add(ashBed);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.08, 0.07, 0.42, 6)),
        this.bronzeMat,
      );
      leg.position.set(Math.cos(a) * 0.34, 0.21, Math.sin(a) * 0.34);
      burner.add(leg);
    }
    const stickParts: THREE.BufferGeometry[] = [];
    const tipParts: THREE.BufferGeometry[] = [];
    const stickMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#8a342a', roughness: 0.9 }));
    this.incenseEmberMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ff642e',
        emissive: '#ff4212',
        emissiveIntensity: 1.8,
      }),
    );
    const sm4 = new THREE.Matrix4();
    const sq = new THREE.Quaternion();
    const se = new THREE.Euler();
    const sp = new THREE.Vector3();
    const ss = new THREE.Vector3(1, 1, 1);
    for (const [ox, oz, rx, rz] of [
      [0, 0, 0.02, -0.02],
      [0.12, 0.08, -0.08, 0.12],
      [-0.12, 0.06, 0.06, -0.1],
      [0.08, -0.1, 0.11, 0.06],
      [-0.09, -0.09, -0.09, -0.08],
    ]) {
      se.set(rx, 0, rz);
      sq.setFromEuler(se);
      sp.set(ox, 1.07, oz);
      sm4.compose(sp, sq, ss);
      const sg = new THREE.CylinderGeometry(0.015, 0.018, 0.52, 5);
      sg.translate(0, 0.25, 0);
      sg.applyMatrix4(sm4);
      stickParts.push(sg);
      const tg = new THREE.SphereGeometry(0.032, 6, 5);
      tg.translate(0, 0.52, 0);
      tg.applyMatrix4(sm4);
      tipParts.push(tg);
    }
    const mergedSticks = safeMerge(stickParts);
    if (mergedSticks) burner.add(new THREE.Mesh(this.trackGeo(mergedSticks), stickMat));
    const mergedTips = safeMerge(tipParts);
    if (mergedTips) burner.add(new THREE.Mesh(this.trackGeo(mergedTips), this.incenseEmberMat));
    templeGroup.add(burner);

    // Fragrant incense smoke wisps rising inside the sanctuary
    const smokeOrigin = new THREE.Vector3(INCENSE_POSITION.x, floorY + 1.55, INCENSE_POSITION.z);
    for (let i = 0; i < 8; i++) {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.smokeSprite,
          color: '#f2ece0',
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
        }),
      );
      const sp = new THREE.Sprite(mat);
      sp.position.copy(smokeOrigin);
      this.root.add(sp);
      this.smokePuffs.push({
        sprite: sp,
        origin: smokeOrigin.clone(),
        age: i * 0.52,
        life: 4.2,
        driftX: (i % 2 === 0 ? 1 : -0.7) * 0.18,
        driftZ: 0.12,
        maxScale: 1.5,
        baseOpacity: 0.32,
      });
    }

    // Warm ALWAYS-ON interior hanging silk lanterns + porch lanterns
    templeGroup.add(this.createHangingLantern(cx - 2.6, ceilY - 0.9, cz + 0.6, '#ffac4e', 0.95, 0.55, true));
    templeGroup.add(this.createHangingLantern(cx + 2.6, ceilY - 0.9, cz + 0.6, '#ffac4e', 0.95, 0.55, true));
    templeGroup.add(this.createHangingLantern(cx - 2.8, floorY + 3.25, cz + hd + 1.15, '#ff8a3b', 0.92, 0.35, false));
    templeGroup.add(this.createHangingLantern(cx + 2.8, floorY + 3.25, cz + hd + 1.15, '#ff8a3b', 0.92, 0.35, false));

    // 8. Stone Stupa (136, 132) — merged into 2 meshes
    const stupa = new THREE.Group();
    const stupaBodyParts: THREE.BufferGeometry[] = [];
    const stupaEaveParts: THREE.BufferGeometry[] = [];
    for (let t = 0; t < 4; t++) {
      const s = 1.65 - t * 0.32;
      const b = new THREE.BoxGeometry(s, 1.2, s);
      b.translate(0, 0.6 + t * 1.32, 0);
      stupaBodyParts.push(b);
      const e = new THREE.ConeGeometry(s * 0.95, 0.45, 4);
      e.rotateY(Math.PI / 4);
      e.translate(0, 1.25 + t * 1.32, 0);
      stupaEaveParts.push(e);
    }
    const mergedStupaBody = safeMerge(stupaBodyParts);
    if (mergedStupaBody) {
      const bm = new THREE.Mesh(this.trackGeo(mergedStupaBody), this.mossStoneMat);
      bm.castShadow = true;
      stupa.add(bm);
    }
    const mergedStupaEaves = safeMerge(stupaEaveParts);
    if (mergedStupaEaves) stupa.add(new THREE.Mesh(this.trackGeo(mergedStupaEaves), this.stoneMat));
    this.placeOnTerrain(stupa, 136, 132, 0.2);

    // 9. Timber Belfry + Swinging Bronze Bell at BELL_POSITION (158, 141)
    const belfry = new THREE.Group();
    const bellBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.2, 0.35, 4.2)), this.mossStoneMat);
    bellBase.position.y = 0.15;
    bellBase.receiveShadow = true;
    belfry.add(bellBase);
    for (const sx of [-1.65, 1.65]) {
      for (const sz of [-1.65, 1.65]) {
        const p = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.16, 0.2, 4.2, 8)), this.darkWoodMat);
        p.position.set(sx, 2.25, sz);
        p.castShadow = true;
        belfry.add(p);
      }
    }
    const belfryRoof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(4.1, 1.8, 4)), this.roofMat);
    belfryRoof.rotation.y = Math.PI / 4;
    belfryRoof.position.y = 5.0;
    belfryRoof.castShadow = true;
    belfry.add(belfryRoof);
    const beam = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.6, 0.28, 0.28)), this.darkWoodMat);
    beam.position.y = 3.95;
    belfry.add(beam);

    this.bellPivot = new THREE.Group();
    this.bellPivot.position.set(0, 3.85, 0);
    const chain = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 6)), this.bronzeMat);
    chain.position.y = -0.45;
    const bellBody = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.45, 0.85, 1.65, 18)), this.bronzeMat);
    bellBody.position.y = -1.65;
    bellBody.castShadow = true;
    const bellRim = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.84, 0.08, 8, 24)), this.bronzeMat);
    bellRim.rotation.x = Math.PI / 2;
    bellRim.position.y = -2.42;
    this.bellPivot.add(chain, bellBody, bellRim);
    belfry.add(this.bellPivot);
    this.placeOnTerrain(belfry, BELL_POSITION.x, BELL_POSITION.z, -0.4);

    this.placeOnTerrain(this.createStoneLantern('#ffaa55'), 143, 144, 0);
    this.placeOnTerrain(this.createStoneLantern('#ffaa55'), 153, 144, 0);
    this.root.add(templeGroup);
  }

  // ---------------------------------------------------------------------------
  // 9. Landmark 7: Đài Vọng Cổ (-25, 225)
  // ---------------------------------------------------------------------------

  private buildSummitLandmark(): void {
    const summit = new THREE.Group();
    summit.name = 'dai_vong_co';

    const by = getTerrainHeight(BEACON_POSITION.x, BEACON_POSITION.z);
    const dial = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(11.0, 11.8, 0.3, 32)),
      this.mossStoneMat,
    );
    dial.position.set(BEACON_POSITION.x, by + 0.02, BEACON_POSITION.z);
    dial.receiveShadow = true;
    summit.add(dial);

    const inlay = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(10.0, 10.0)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.textures.runeSprite,
          color: '#d8cfa6',
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
        }),
      ),
    );
    inlay.rotation.x = -Math.PI / 2;
    inlay.position.set(BEACON_POSITION.x, by + 0.25, BEACON_POSITION.z);
    summit.add(inlay);

    // Monolith pillars strictly matching STATIC_COLLIDERS col_summit_pillar_1..4
    const pillarCoords: Array<[number, number, number]> = [
      [-35, 227, 5.2],
      [-15, 222, 4.6],
      [-32, 235, 6.4],
      [-18, 236, 6.0],
    ];
    for (const [px, pz, h] of pillarCoords) {
      const py = getTerrainHeight(px, pz);
      const col = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.4, h, 1.4)), this.mossStoneMat);
      col.position.set(px, py + h * 0.5 - 0.2, pz);
      col.rotation.y = Math.atan2(BEACON_POSITION.x - px, BEACON_POSITION.z - pz);
      col.castShadow = true;
      col.receiveShadow = true;
      summit.add(col);
    }

    const archY = Math.min(getTerrainHeight(-32, 235) + 6.0, getTerrainHeight(-18, 236) + 5.8);
    const lintel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(16.2, 1.0, 1.65)), this.mossStoneMat);
    lintel.position.set(-25, archY, 235.5);
    lintel.rotation.y = -0.07;
    lintel.castShadow = true;
    summit.add(lintel);

    // Beacon altar
    const altar = new THREE.Group();
    const pedestal = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.15, 1.55, 1.45, 8)), this.mossStoneMat);
    pedestal.position.y = 0.7;
    pedestal.castShadow = true;
    altar.add(pedestal);
    const bowl = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.05, 0.55, 0.65, 12)), this.bronzeMat);
    bowl.position.y = 1.65;
    altar.add(bowl);

    this.beaconFlameGroup = new THREE.Group();
    this.beaconFlameGroup.position.y = 2.25;
    this.beaconCoreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffb84a',
        emissive: '#ff8a24',
        emissiveIntensity: 0.12,
        roughness: 0.35,
      }),
    );
    const flame = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.62, 1)), this.beaconCoreMat);
    flame.scale.set(0.85, 1.45, 0.85);
    this.beaconFlameGroup.add(flame);

    this.beaconHalo = new THREE.Sprite(
      this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSprite,
          color: '#ffb04f',
          transparent: true,
          opacity: 0.06,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    this.beaconHalo.scale.setScalar(8.5);
    this.beaconFlameGroup.add(this.beaconHalo);
    altar.add(this.beaconFlameGroup);
    this.placeOnTerrain(altar, BEACON_POSITION.x, BEACON_POSITION.z, 0, 0.18);

    this.root.add(summit);
  }

  // ---------------------------------------------------------------------------
  // 10. Landmark 8: Chợ Phiên Ven Sông (165, -20) — 4 Stalls, Festoons & Drum!
  // ---------------------------------------------------------------------------

  private buildMarketLandmark(): void {
    const market = new THREE.Group();
    market.name = 'cho_phien';

    const stallConfigs: Array<{
      x: number;
      z: number;
      w: number;
      d: number;
      yaw: number;
      tex: THREE.CanvasTexture;
      goods: 'pottery' | 'silk' | 'fruit' | 'tea';
    }> = [
      { x: 175, z: -26, w: 5.4, d: 3.0, yaw: -0.3, tex: this.textures.awningRed, goods: 'pottery' },
      { x: 176, z: -16, w: 5.4, d: 3.0, yaw: 0.25, tex: this.textures.awningIndigo, goods: 'silk' },
      { x: 162, z: -33, w: 5.8, d: 3.0, yaw: 0.08, tex: this.textures.awningSaffron, goods: 'fruit' },
      { x: 156, z: -8, w: 5.4, d: 2.8, yaw: 0.12, tex: this.textures.awningJade, goods: 'tea' },
    ];

    for (const sc of stallConfigs) {
      const sg = new THREE.Group();
      const postParts: THREE.BufferGeometry[] = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const h = sz > 0 ? 2.65 : 2.95;
          const p = new THREE.CylinderGeometry(0.09, 0.1, h, 6);
          p.translate(sx * (sc.w * 0.46), h * 0.5, sz * (sc.d * 0.44));
          postParts.push(p);
        }
      }
      const counter = new THREE.BoxGeometry(sc.w * 0.92, 0.85, sc.d * 0.52);
      counter.translate(0, 0.42, 0);
      postParts.push(counter);
      const mergedFrame = safeMerge(postParts);
      if (mergedFrame) {
        const frame = new THREE.Mesh(this.trackGeo(mergedFrame), this.woodMat);
        frame.castShadow = true;
        frame.receiveShadow = true;
        sg.add(frame);
      }

      // Striped cloth canopy tilted gracefully toward the square
      const awningMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: sc.tex,
          roughness: 0.82,
          side: THREE.DoubleSide,
        }),
      );
      const awning = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(sc.w + 0.7, sc.d + 1.0)),
        awningMat,
      );
      awning.rotation.x = -Math.PI * 0.44;
      awning.position.set(0, 2.82, 0.15);
      awning.castShadow = true;
      sg.add(awning);

      // Market merchandise displays (merged per material for lean draw calls)
      if (sc.goods === 'pottery') {
        const clayMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b5613b', roughness: 0.72 }));
        const glazeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#427c7a', roughness: 0.35 }));
        const clayParts: THREE.BufferGeometry[] = [];
        const glazeParts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 4; i++) {
          const j = new THREE.SphereGeometry(0.24 + (i % 2) * 0.08, 9, 7);
          j.scale(1, 1.25, 1);
          j.translate(-1.5 + i * 1.0, 1.06, 0.1);
          (i % 2 === 0 ? clayParts : glazeParts).push(j);
        }
        const mc = safeMerge(clayParts);
        if (mc) sg.add(new THREE.Mesh(this.trackGeo(mc), clayMat));
        const mg = safeMerge(glazeParts);
        if (mg) sg.add(new THREE.Mesh(this.trackGeo(mg), glazeMat));
      } else if (sc.goods === 'silk') {
        const colors = ['#cf444c', '#e6b23e', '#4674a8', '#8a529c'];
        colors.forEach((hex, idx) => {
          const roll = new THREE.Mesh(
            this.trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.85, 8)),
            this.trackMat(new THREE.MeshStandardMaterial({ map: this.textures.silkColor, color: hex, roughness: 0.65 })),
          );
          roll.rotation.z = Math.PI / 2;
          roll.position.set(-1.5 + idx * 1.0, 0.98, 0.05);
          sg.add(roll);
        });
      } else if (sc.goods === 'fruit') {
        const fruitCols = ['#e6782e', '#f2c83b', '#c93a52', '#6fa842'];
        for (let b = 0; b < 4; b++) {
          const fMat = this.trackMat(new THREE.MeshStandardMaterial({ color: fruitCols[b], roughness: 0.58 }));
          const fp: THREE.BufferGeometry[] = [];
          for (let f = 0; f < 3; f++) {
            const orb = new THREE.SphereGeometry(0.16, 7, 6);
            orb.translate(-1.6 + b * 1.05 + (f - 1) * 0.22, 0.98 + (f === 1 ? 0.12 : 0), 0.1);
            fp.push(orb);
          }
          const mf = safeMerge(fp);
          if (mf) sg.add(new THREE.Mesh(this.trackGeo(mf), fMat));
        }
      } else {
        const teaMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c48f5a', roughness: 0.5 }));
        const pot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.22, 9, 7)), teaMat);
        pot.position.set(-0.6, 1.04, 0);
        sg.add(pot);
        const bowlParts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 4; i++) {
          const b = new THREE.CylinderGeometry(0.16, 0.09, 0.14, 8);
          b.translate(0.2 + i * 0.42, 0.92, 0.08);
          bowlParts.push(b);
        }
        const mb = safeMerge(bowlParts);
        if (mb) sg.add(new THREE.Mesh(this.trackGeo(mb), this.plasterMat));
      }

      sg.add(this.createHangingLantern(-sc.w * 0.42, 2.38, sc.d * 0.52, '#ff8e3c', 0.65, 0.2));
      sg.add(this.createHangingLantern(sc.w * 0.42, 2.38, sc.d * 0.52, '#ffc14e', 0.65, 0.2));
      this.placeOnTerrain(sg, sc.x, sc.z, sc.yaw);
    }

    // Overhead festive lantern festoons high above headroom (y ~ 5.6-6.4m)
    const festoonPairs: Array<[number, number, number, number]> = [
      [158, -14, 173, -24],
      [158, -28, 173, -18],
    ];
    const festoonColors = ['#ff5f40', '#ffb838', '#ff75a0', '#4ed496'];
    const ropeMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#4a3525' }));
    festoonPairs.forEach(([x0, z0, x1, z1], pairIdx) => {
      const y0 = getTerrainHeight(x0, z0) + 5.8;
      const y1 = getTerrainHeight(x1, z1) + 5.8;
      for (const [px, pz] of [
        [x0, z0],
        [x1, z1],
      ]) {
        const pole = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 6.2, 6)),
          this.darkWoodMat,
        );
        pole.position.set(px, getTerrainHeight(px, pz) + 3.0, pz);
        market.add(pole);
      }
      const steps = 6;
      const curvePts: THREE.Vector3[] = [];
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const sag = Math.sin(t * Math.PI) * 0.72;
        curvePts.push(new THREE.Vector3(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - sag, z0 + (z1 - z0) * t));
      }
      const ropeGeo = this.trackGeo(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 14, 0.025, 4, false),
      );
      market.add(new THREE.Mesh(ropeGeo, ropeMat));

      for (let s = 1; s < steps; s++) {
        const p = curvePts[s];
        const col = festoonColors[(s + pairIdx) % festoonColors.length];
        market.add(this.createHangingLantern(p.x, p.y - 0.35, p.z, col, 0.62, 0.18));
      }
    });

    // Interactive Giant Festival Drum (Trống hội Chợ Phiên) at exact DRUM_POSITION (165, -20)
    const drumStand = new THREE.Group();
    const basePlinth = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.35, 1.5, 0.32, 12)),
      this.mossStoneMat,
    );
    basePlinth.position.y = 0.16;
    basePlinth.receiveShadow = true;
    drumStand.add(basePlinth);

    for (const sx of [-0.95, 0.95]) {
      const leg = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.18, 1.45, 0.85)),
        this.redLacquerMat,
      );
      leg.position.set(sx, 0.95, 0);
      drumStand.add(leg);
    }

    this.drumBodyGroup = new THREE.Group();
    this.drumBodyGroup.position.set(0, 1.55, 0);
    const drumShell = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.76, 0.76, 1.15, 18)),
      this.redLacquerMat,
    );
    drumShell.rotation.z = Math.PI / 2;
    drumShell.castShadow = true;
    this.drumBodyGroup.add(drumShell);

    const drumHeadMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f3dfb6', roughness: 0.72 }),
    );
    for (const sx of [-0.58, 0.58]) {
      const head = new THREE.Mesh(
        this.trackGeo(new THREE.CircleGeometry(0.72, 18)),
        drumHeadMat,
      );
      head.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      head.position.x = sx;
      this.drumBodyGroup.add(head);

      const band = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.76, 0.045, 6, 20)),
        this.goldMat,
      );
      band.rotation.y = Math.PI / 2;
      band.position.x = sx * 0.92;
      this.drumBodyGroup.add(band);
    }
    drumStand.add(this.drumBodyGroup);
    this.placeOnTerrain(drumStand, DRUM_POSITION.x, DRUM_POSITION.z, 0.65);

    this.root.add(market);
  }

  // ---------------------------------------------------------------------------
  // 11. Landmark 9: Thác Bạc Khe Đá (-220, -18) — Animated Waterfall & Pool!
  // ---------------------------------------------------------------------------

  private buildWaterfallLandmark(): void {
    const wf = WATERFALL_SPEC;
    const group = new THREE.Group();
    group.name = 'thac_bac';

    // Sculpted mossy cliff buttresses framing the cascade (no boxy flat wall!)
    const rockParts: THREE.BufferGeometry[] = [];
    const cliffSpecs: Array<[number, number, number, number, number, number]> = [
      [-246.5, 16.5, -18, 5.5, 22, 18],
      [-245.5, 15.0, -29.5, 5.8, 19, 10],
      [-245.5, 14.5, -6.5, 5.8, 18.5, 10],
      [-242.0, 14.8, -18, 4.2, 2.2, 12.5], // mid rock ledge splitting cascade into 2 tiers!
      [-243.5, 25.0, -18, 5.0, 3.4, 14.0], // top lip
      [-227, 5.2, -31, 3.1, 2.4, 3.0], // matches col_waterfall_boulder_n
      [-227, 5.2, -5, 3.1, 2.4, 3.0], // matches col_waterfall_boulder_s
    ];
    for (const [rx, ry, rz, sx, sy, sz] of cliffSpecs) {
      const r = new THREE.DodecahedronGeometry(1, 1);
      r.scale(sx, sy, sz);
      r.translate(rx, ry, rz);
      rockParts.push(r);
    }
    const mergedRocks = safeMerge(rockParts);
    if (mergedRocks) {
      const rockMesh = new THREE.Mesh(this.trackGeo(mergedRocks), this.mossStoneMat);
      rockMesh.castShadow = true;
      rockMesh.receiveShadow = true;
      group.add(rockMesh);
    }

    // Animated scrolling translucent multi-ribbon waterfall shader!
    this.waterfallMat = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uNight: { value: 0 },
          uTex: { value: this.textures.waterfallTex },
          uFogColor: { value: new THREE.Color('#dce8df') },
          uFogDensity: { value: 0.0028 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying float vFogDepth;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vFogDepth = -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uNight;
          uniform sampler2D uTex;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec2 vUv;
          varying float vFogDepth;
          void main() {
            vec2 uv1 = vec2(vUv.x * 1.4, vUv.y * 1.6 + uTime * 1.05);
            vec2 uv2 = vec2(vUv.x * 2.1 + 0.35, vUv.y * 2.3 + uTime * 1.45);
            vec3 c1 = texture2D(uTex, uv1).rgb;
            vec3 c2 = texture2D(uTex, uv2).rgb;
            vec3 col = mix(c1, c2, 0.45);

            // Frothy white top & bottom plunge edges
            float edgeFoam = smoothstep(0.18, 0.0, vUv.y) + smoothstep(0.84, 1.0, vUv.y);
            col = mix(col, vec3(0.95, 1.0, 1.0), clamp(edgeFoam * 0.8, 0.0, 1.0));
            col = mix(col, col * vec3(0.55, 0.7, 0.85), uNight * 0.65);

            // Soft feathered side edges
            float sideMask = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
            float alpha = mix(0.76, 0.94, edgeFoam) * sideMask;

            float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );

    // Upper & lower cascading water ribbons (exact slope from cascadeTop -> cascadeMid -> cascadeBottom)
    const upperPlane = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(8.0, 11.0)), this.waterfallMat);
    upperPlane.position.set(-239.75, 20.35, -18);
    upperPlane.rotation.order = 'YXZ';
    upperPlane.rotation.y = Math.PI / 2;
    upperPlane.rotation.x = -Math.atan2(2.5, 10.3);
    upperPlane.renderOrder = 3;
    group.add(upperPlane);

    const lowerPlane = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(9.8, 11.2)), this.waterfallMat);
    lowerPlane.position.set(-237.0, 10.0, -18);
    lowerPlane.rotation.order = 'YXZ';
    lowerPlane.rotation.y = Math.PI / 2;
    lowerPlane.rotation.x = -Math.atan2(3.0, 10.4);
    lowerPlane.renderOrder = 3;
    group.add(lowerPlane);

    // Glowing turquoise plunge pool surface at exact WATERFALL_SPEC.poolCenter & poolLevel (4.8)
    const poolGeo = this.trackGeo(new THREE.CircleGeometry(wf.poolRadius + 0.6, 36));
    poolGeo.rotateX(-Math.PI / 2);
    this.poolWaterMat = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uNight: { value: 0 },
          uNormalTex: { value: this.textures.waterNormal },
          uFogColor: { value: new THREE.Color('#dce8df') },
          uFogDensity: { value: 0.0028 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying float vFogDepth;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vFogDepth = -mv.z;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uNight;
          uniform sampler2D uNormalTex;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec2 vUv;
          varying float vFogDepth;
          void main() {
            vec2 centered = vUv * 2.0 - 1.0;
            float dist = length(centered);
            vec2 ruv = vUv * 3.0 + vec2(uTime * 0.05, -uTime * 0.04);
            vec3 n = texture2D(uNormalTex, ruv).rgb * 2.0 - 1.0;

            vec3 deepCol = vec3(0.14, 0.56, 0.64);
            vec3 shallowCol = vec3(0.38, 0.84, 0.84);
            vec3 col = mix(deepCol, shallowCol, smoothstep(0.2, 0.9, dist));

            // Concentric splash foam waves near the waterfall side (-X -> centered.x < 0)
            float impDist = length(centered - vec2(-0.32, 0.0));
            float foamRing = sin(impDist * 22.0 - uTime * 3.5) * 0.5 + 0.5;
            float foamMask = smoothstep(0.42, 0.05, impDist) * (0.45 + 0.55 * foamRing);
            col = mix(col, vec3(0.92, 1.0, 1.0), foamMask * 0.72);
            col += vec3(0.85, 0.98, 1.0) * pow(clamp(n.x + n.y + 0.5, 0.0, 1.0), 6.0) * 0.25;
            col = mix(col, col * vec3(0.5, 0.66, 0.82), uNight * 0.65);

            float alpha = mix(0.82, 0.35, smoothstep(0.75, 1.0, dist));
            float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );
    const pool = new THREE.Mesh(poolGeo, this.poolWaterMat);
    pool.position.set(wf.poolCenter.x, wf.poolLevel, wf.poolCenter.z);
    pool.renderOrder = 2;
    group.add(pool);

    // Rising mist sprites across waterfall base & turquoise plunge pool
    const rng = seeded(6021);
    for (let i = 0; i < 16; i++) {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.mistSprite,
          color: '#e6fbfc',
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
        }),
      );
      const sp = new THREE.Sprite(mat);
      const ox = -236.0 + (rng() - 0.3) * 5.0;
      const oy = wf.poolLevel + 0.6 + rng() * 1.4;
      const oz = -18 + (rng() - 0.5) * 10.5;
      sp.position.set(ox, oy, oz);
      group.add(sp);
      this.mistPuffs.push({
        sprite: sp,
        origin: new THREE.Vector3(ox, oy, oz),
        age: rng() * 4.5,
        life: 3.6 + rng() * 2.2,
        vx: 0.65 + rng() * 0.55,
        vy: 0.85 + rng() * 0.6,
        vz: (rng() - 0.5) * 0.45,
        baseScale: 3.2 + rng() * 2.8,
      });
    }

    // Small wooden lookout pier jutting gracefully toward the pool from east bank
    const pier = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(3.8, 0.24, 3.0)),
      this.woodMat,
    );
    pier.position.set(-224.0, wf.poolLevel + 0.85, -18);
    pier.receiveShadow = true;
    group.add(pier);
    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-1.2, 1.2]) {
        const post = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 2.2, 6)),
          this.darkWoodMat,
        );
        post.position.set(-224.0 + sx, wf.poolLevel - 0.1, -18 + sz);
        group.add(post);
      }
    }

    // Interactive Wishing Stone (Đá Nguyện Ước) at WISHING_STONE_POSITION (-221, -24)
    const wishGroup = new THREE.Group();
    const wBase = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.05, 1.22, 0.36, 9)),
      this.mossStoneMat,
    );
    wBase.position.y = 0.18;
    wishGroup.add(wBase);
    const wStone = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(0.92, 1)),
      this.mossStoneMat,
    );
    wStone.scale.set(0.88, 1.55, 0.68);
    wStone.position.y = 1.42;
    wStone.castShadow = true;
    wishGroup.add(wStone);

    this.wishingRuneMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.runeSprite,
        color: '#7ce3ff',
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const wRune = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.88, 0.88)), this.wishingRuneMat);
    wRune.position.set(0.54, 1.45, 0);
    wRune.rotation.y = Math.PI / 2;
    wishGroup.add(wRune);

    const wHalo = new THREE.Sprite(
      this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSprite,
          color: '#75dcff',
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    wHalo.position.set(0, 1.55, 0);
    wHalo.scale.setScalar(2.8);
    wishGroup.add(wHalo);
    this.placeOnTerrain(wishGroup, WISHING_STONE_POSITION.x, WISHING_STONE_POSITION.z, 0.4);

    this.root.add(group);
  }

  // ---------------------------------------------------------------------------
  // 12. Landmark 10: Vườn Đào Thư Các — WALK-IN PAVILION & PEACH ORCHARD!
  // ---------------------------------------------------------------------------

  private buildPeachOrchardLandmark(): void {
    const spec = SCHOLAR_PAVILION_SPEC;
    const cx = spec.center.x; // -185
    const cz = spec.center.z; // 188
    const floorY = spec.floorY; // 18.2
    const ceilY = spec.ceilingY; // 22.4
    const wallH = ceilY - floorY; // 4.2
    const hw = spec.halfW; // 4.2 (8.4m wide)
    const hd = spec.halfD; // 3.6 (7.2m deep)
    const wt = spec.wallThickness; // 0.6
    const doorW = spec.doorWidth; // 3.0
    const doorH = spec.doorHeight; // 3.1

    const orchard = new THREE.Group();
    orchard.name = 'vuon_dao';

    // 1. Raised timber foundation & warm floor flush at floorY = 18.2
    const plinthH = floorY - spec.baseGroundY + 0.45;
    const plinth = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2 + 1.4, plinthH, hd * 2 + 1.4)),
      this.mossStoneMat,
    );
    plinth.position.set(cx, floorY - plinthH * 0.5 - 0.04, cz);
    plinth.receiveShadow = true;
    orchard.add(plinth);

    const floorMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2 - 0.06, 0.1, hd * 2 - 0.06)),
      this.woodMat,
    );
    floorMesh.position.set(cx, floorY - 0.05, cz);
    floorMesh.receiveShadow = true;
    orchard.add(floorMesh);

    // Front south wooden entrance ramp matching getInteriorFloorHeight
    const rLen = spec.rampLength;
    const rDrop = floorY - spec.baseGroundY;
    const rHyp = Math.hypot(rLen, rDrop);
    const rAngle = Math.atan2(rDrop, rLen);
    const ramp = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(spec.rampWidth, 0.32, rHyp + 0.14)),
      this.woodMat,
    );
    ramp.position.set(cx, (floorY + spec.baseGroundY) * 0.5 - 0.14, cz + hd + rLen * 0.5);
    ramp.rotation.x = rAngle;
    ramp.receiveShadow = true;
    orchard.add(ramp);

    // 2. Open-doorway walls (north/west/east + TWO south segments!)
    const wallY = floorY + wallH * 0.5;
    const wallN = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2, wallH, wt)),
      this.plasterMat,
    );
    wallN.position.set(cx, wallY, cz - hd);
    wallN.castShadow = true;
    orchard.add(wallN);

    const winGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffebd0',
        emissive: '#ffc480',
        emissiveIntensity: 0.45,
        roughness: 0.65,
      }),
    );
    for (const sx of [-1, 1]) {
      const wSide = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(wt, wallH, hd * 2)),
        this.plasterMat,
      );
      wSide.position.set(cx + sx * hw, wallY, cz);
      wSide.castShadow = true;
      orchard.add(wSide);

      const lattice = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(wt + 0.12, 1.8, 2.8)),
        winGlowMat,
      );
      lattice.position.set(cx + sx * hw, floorY + 2.25, cz);
      orchard.add(lattice);
    }

    const segW = hw - doorW * 0.5;
    for (const sx of [-1, 1]) {
      const seg = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(segW, wallH, wt)),
        this.plasterMat,
      );
      seg.position.set(cx + sx * (doorW * 0.5 + segW * 0.5), wallY, cz + hd);
      seg.castShadow = true;
      orchard.add(seg);

      const jamb = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.22, doorH + 0.15, wt + 0.16)),
        this.darkWoodMat,
      );
      jamb.position.set(cx + sx * (doorW * 0.5 + 0.11), floorY + doorH * 0.5, cz + hd);
      orchard.add(jamb);
    }
    const transomH = wallH - doorH;
    const transom = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(doorW + 0.44, transomH, wt + 0.08)),
      this.darkWoodMat,
    );
    transom.position.set(cx, floorY + doorH + transomH * 0.5, cz + hd);
    orchard.add(transom);

    // Flat ceiling & elevated graceful curved tiled roof above ceilingY (22.4)
    const ceilSlab = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2 + 0.5, 0.2, hd * 2 + 0.5)),
      this.darkWoodMat,
    );
    ceilSlab.position.set(cx, ceilY + 0.1, cz);
    orchard.add(ceilSlab);

    const roofLow = new THREE.ConeGeometry(Math.max(hw * 2 + 3.4, hd * 2 + 3.2) * 0.68, 2.0, 4);
    roofLow.rotateY(Math.PI / 4);
    roofLow.scale(1.06, 1, 0.9);
    const roofMesh1 = new THREE.Mesh(this.trackGeo(roofLow), this.roofMat);
    roofMesh1.position.set(cx, ceilY + 1.25, cz);
    roofMesh1.castShadow = true;
    roofMesh1.receiveShadow = true;
    orchard.add(roofMesh1);

    const roofTop = new THREE.ConeGeometry(5.6, 1.5, 4);
    roofTop.rotateY(Math.PI / 4);
    roofTop.scale(1.08, 1, 0.88);
    const roofMesh2 = new THREE.Mesh(this.trackGeo(roofTop), this.roofMat);
    roofMesh2.position.set(cx, ceilY + 2.85, cz);
    orchard.add(roofMesh2);

    // 3. Low Calligraphy & Tea Desk inside Thư Các (matching interior_pavilion_desk!)
    const desk = new THREE.Group();
    desk.position.set(cx, floorY, cz - hd + 1.1);
    const tableTop = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(3.2, 0.12, 1.0)),
      this.darkWoodMat,
    );
    tableTop.position.y = 0.52;
    desk.add(tableTop);
    for (const sx of [-1.35, 1.35]) {
      const leg = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.16, 0.5, 0.82)),
        this.darkWoodMat,
      );
      leg.position.set(sx, 0.25, 0);
      desk.add(leg);
    }
    const scrollMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.scrollTex, roughness: 0.82 }),
    );
    const scrollSheet = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.15, 0.68)),
      scrollMat,
    );
    scrollSheet.rotation.x = -Math.PI / 2;
    scrollSheet.position.set(-0.35, 0.59, 0.02);
    desk.add(scrollSheet);

    const inkstone = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.28, 0.06, 0.18)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.4 })),
    );
    inkstone.position.set(0.42, 0.61, 0.05);
    desk.add(inkstone);

    const teapot = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.14, 9, 7)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#8ab09d', roughness: 0.3 })),
    );
    teapot.position.set(1.05, 0.68, -0.05);
    desk.add(teapot);
    orchard.add(desk);

    // Always-warm interior lantern + pale pink porch lanterns
    orchard.add(this.createHangingLantern(cx, ceilY - 0.85, cz + 0.3, '#ffb2c8', 0.9, 0.55, true));
    orchard.add(this.createHangingLantern(cx - 2.3, floorY + 2.85, cz + hd + 0.9, '#ffa2c0', 0.78, 0.28));
    orchard.add(this.createHangingLantern(cx + 2.3, floorY + 2.85, cz + hd + 0.9, '#ffa2c0', 0.78, 0.28));

    // 4. Interactive Ancient Poem Stele (Bia Thơ Cổ) at POEM_STELE_POSITION (-181, 202)
    const steleGroup = new THREE.Group();
    const sBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.5, 0.42, 0.95)), this.mossStoneMat);
    sBase.position.y = 0.21;
    const sBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.08, 2.15, 0.34)), this.mossStoneMat);
    sBody.position.y = 1.48;
    sBody.castShadow = true;
    const sCap = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.84, 0.48, 4)), this.stoneMat);
    sCap.rotation.y = Math.PI / 4;
    sCap.position.y = 2.75;
    this.poemGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.scrollTex,
        emissive: '#f4a8c4',
        emissiveIntensity: 0.22,
        roughness: 0.75,
      }),
    );
    const face = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.88, 1.55)), this.poemGlowMat);
    face.position.set(0, 1.48, 0.18);
    steleGroup.add(sBase, sBody, sCap, face);
    this.placeOnTerrain(steleGroup, POEM_STELE_POSITION.x, POEM_STELE_POSITION.z, -0.4);

    // 5. Ancient Grand Peach Tree at col_peach_grand_tree (-195, 202)
    const grandPeach = new THREE.Group();
    const gpTrunk = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.62, 1.15, 4.4, 9)),
      this.darkWoodMat,
    );
    gpTrunk.position.y = 2.1;
    gpTrunk.castShadow = true;
    grandPeach.add(gpTrunk);
    const blossomMat1 = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f5a8be', roughness: 0.86 }));
    const blossomMat2 = this.trackMat(new THREE.MeshStandardMaterial({ color: '#fbd0dc', roughness: 0.86 }));
    const pGeo = this.trackGeo(new THREE.IcosahedronGeometry(1, 1));
    [
      [0, 5.1, 0, 3.8, 2.2, 3.6, true],
      [-2.4, 4.5, 1.1, 2.4, 1.6, 2.3, false],
      [2.3, 4.7, -1.0, 2.5, 1.6, 2.2, true],
      [1.2, 4.4, 2.0, 2.1, 1.5, 2.1, false],
    ].forEach(([px, py, pz, sx, sy, sz, isLight], idx) => {
      const m = new THREE.Mesh(pGeo, isLight ? blossomMat2 : blossomMat1);
      m.position.set(px as number, py as number, pz as number);
      m.scale.set(sx as number, sy as number, sz as number);
      m.castShadow = idx === 0;
      grandPeach.add(m);
    });
    grandPeach.add(this.createHangingLantern(-2.1, 3.2, 0.9, '#ffb8cf', 0.72, 0.55));
    grandPeach.add(this.createHangingLantern(1.9, 3.3, -0.7, '#ff9ebb', 0.72, 0.55));
    this.placeOnTerrain(grandPeach, -195, 202, 0.2);

    // 6. Lush Instanced Peach Blossom Orchard encircling Vườn Đào
    const rng = seeded(7088);
    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.38, 3.0, 7));
    trunkGeo.translate(0, 1.5, 0);
    const crownParts: THREE.BufferGeometry[] = [];
    const cMain = new THREE.IcosahedronGeometry(1.95, 1);
    cMain.scale(1.15, 0.78, 1.1);
    crownParts.push(cMain);
    const cSide = new THREE.IcosahedronGeometry(1.35, 0);
    cSide.translate(1.25, -0.25, 0.6);
    crownParts.push(cSide);
    const cSide2 = new THREE.IcosahedronGeometry(1.25, 0);
    cSide2.translate(-1.1, 0.2, -0.75);
    crownParts.push(cSide2);
    const peachCrownGeo = this.trackGeo(safeMerge(crownParts) ?? new THREE.IcosahedronGeometry(2.0, 1));
    const peachCrownMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0.0 }),
    );

    const maxPeach = 56;
    const trunks = new THREE.InstancedMesh(trunkGeo, this.darkWoodMat, maxPeach);
    const crowns = new THREE.InstancedMesh(peachCrownGeo, peachCrownMat, maxPeach);
    trunks.castShadow = true;
    crowns.castShadow = false;
    crowns.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();
    const pinks = ['#f49eb8', '#f9c2d2', '#f7b0c6', '#ffe0e8', '#ee8eaa'];
    let count = 0;

    for (let i = 0; i < 600 && count < maxPeach; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = 11.5 + rng() * 34;
      const x = -185 + Math.cos(ang) * rad;
      const z = 195 + Math.sin(ang) * rad;
      if (!this.isSpotSafeForObstacle(x, z, 1.8)) continue;
      if (getRoadDistance(x, z) < 4.5) continue;

      const y = getTerrainHeight(x, z);
      const s = 0.78 + rng() * 0.56;
      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunks.setMatrixAt(count, dummy.matrix);

      dummy.position.set(x, y + 3.4 * s, z);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      crowns.setMatrixAt(count, dummy.matrix);
      cTmp.set(pinks[count % pinks.length]);
      crowns.setColorAt(count, cTmp);

      this.collisionWorld.addCircle(`col_peach_tree_${count}`, x, z, 0.52 * s, 'tree');
      count++;
    }
    trunks.count = count;
    crowns.count = count;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    orchard.add(trunks, crowns);
    this.instancedGroupsCount += 2;

    // 7. Drifting soft pink peach blossom petals floating lazily across Vườn Đào
    const petalCount = 120;
    const pPos = new Float32Array(petalCount * 3);
    const pBase = new Float32Array(petalCount * 3);
    const pSeeds = new Float32Array(petalCount);
    for (let i = 0; i < petalCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = rng() * 34;
      const px = -185 + Math.cos(a) * r;
      const pz = 195 + Math.sin(a) * r;
      const py = getTerrainHeight(px, pz) + 0.8 + rng() * 7.5;
      pPos[i * 3] = px;
      pPos[i * 3 + 1] = py;
      pPos[i * 3 + 2] = pz;
      pBase[i * 3] = px;
      pBase[i * 3 + 1] = py;
      pBase[i * 3 + 2] = pz;
      pSeeds[i] = rng() * 100;
    }
    const petalGeo = this.trackGeo(new THREE.BufferGeometry());
    petalGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const petalMat = this.trackMat(
      new THREE.PointsMaterial({
        map: this.textures.petalSprite,
        size: 0.42,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    this.peachPetals = new THREE.Points(petalGeo, petalMat);
    this.peachPetalBasePos = pBase;
    this.peachPetalSeeds = pSeeds;
    orchard.add(this.peachPetals);

    this.root.add(orchard);
  }

  // ---------------------------------------------------------------------------
  // 13. Waystones (10), Collectibles (24), Seat Spots (14)
  // ---------------------------------------------------------------------------

  private buildWaystones(): void {
    const runeGeo = this.trackGeo(new THREE.PlaneGeometry(0.76, 0.76));
    for (const lm of LANDMARKS) {
      const g = new THREE.Group();
      const wsBase = new THREE.BoxGeometry(1.4, 0.4, 0.95);
      wsBase.translate(0, 0.2, 0);
      const wsStele = new THREE.BoxGeometry(0.95, 2.2, 0.36);
      wsStele.translate(0, 1.42, 0);
      const wsCap = new THREE.ConeGeometry(0.75, 0.52, 4);
      wsCap.rotateY(Math.PI / 4);
      wsCap.translate(0, 2.75, 0);
      const mergedWs = safeMerge([wsBase, wsStele, wsCap]);
      if (mergedWs) {
        const wm = new THREE.Mesh(this.trackGeo(mergedWs), this.mossStoneMat);
        wm.castShadow = true;
        wm.receiveShadow = true;
        g.add(wm);
      }

      const capLightMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#7da189',
          emissive: lm.accentColor,
          emissiveIntensity: 0.1,
          roughness: 0.5,
        }),
      );
      const gem = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.22, 0)), capLightMat);
      gem.position.y = 3.2;
      g.add(gem);

      const runeMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: this.textures.runeSprite,
          color: lm.accentColor,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const rF = runeGeo.clone();
      rF.translate(0, 1.52, 0.19);
      const rB = runeGeo.clone();
      rB.rotateY(Math.PI);
      rB.translate(0, 1.52, -0.19);
      const mergedRunes = safeMerge([rF, rB]);
      if (mergedRunes) g.add(new THREE.Mesh(this.trackGeo(mergedRunes), runeMat));

      const haloMat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSprite,
          color: lm.accentColor,
          transparent: true,
          opacity: 0.18,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(0, 3.2, 0);
      halo.scale.setScalar(1.1);
      g.add(halo);

      const yaw = Math.atan2(lm.position.x - lm.waystonePos.x, lm.position.z - lm.waystonePos.z);
      const wy = getWalkableHeight(lm.waystonePos.x, lm.waystonePos.z);
      g.position.set(lm.waystonePos.x, wy, lm.waystonePos.z);
      g.rotation.y = yaw;
      this.root.add(g);

      this.waystones.push({
        landmarkId: lm.id,
        nameVi: lm.nameVi,
        position: { x: lm.waystonePos.x, y: wy + 1.1, z: lm.waystonePos.z },
        runeMat,
        haloMat,
        capLightMat,
        discovered: false,
      });
    }
  }

  private buildCollectibles(): void {
    const lotusMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f7a6ba',
        emissive: '#f57da0',
        emissiveIntensity: 0.35,
        roughness: 0.5,
      }),
    );
    const herbMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#76e08c',
        emissive: '#42b868',
        emissiveIntensity: 0.35,
        roughness: 0.55,
      }),
    );
    const chimeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e8c458',
        emissive: '#c89624',
        emissiveIntensity: 0.3,
        roughness: 0.32,
        metalness: 0.72,
      }),
    );
    const woodCharmMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#c48342',
        emissive: '#945a20',
        emissiveIntensity: 0.25,
        roughness: 0.6,
      }),
    );

    const petalParts: THREE.BufferGeometry[] = [];
    for (let p = 0; p < 6; p++) {
      const ang = (p / 6) * Math.PI * 2;
      const petal = new THREE.ConeGeometry(0.16, 0.42, 5);
      const m4 = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(ang) * 0.16, 0.08, Math.sin(ang) * 0.16),
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(Math.sin(ang) * 0.65, 0, -Math.cos(ang) * 0.65),
        ),
        new THREE.Vector3(1, 1, 1),
      );
      petal.applyMatrix4(m4);
      petalParts.push(petal);
    }
    const mergedLotusGeo = this.trackGeo(safeMerge(petalParts) ?? new THREE.SphereGeometry(0.24, 8, 6));

    const leafParts: THREE.BufferGeometry[] = [];
    for (let p = 0; p < 3; p++) {
      const lf = new THREE.OctahedronGeometry(0.22, 0);
      lf.scale(0.55, 1.5, 0.3);
      lf.rotateZ((p - 1) * 0.55);
      lf.translate(0, 0.1, 0);
      leafParts.push(lf);
    }
    const mergedHerbGeo = this.trackGeo(safeMerge(leafParts) ?? new THREE.OctahedronGeometry(0.22, 0));

    const chimeCap = new THREE.ConeGeometry(0.24, 0.22, 8);
    chimeCap.translate(0, 0.26, 0);
    const chimeTube = new THREE.CylinderGeometry(0.1, 0.1, 0.42, 8);
    chimeTube.translate(0, -0.02, 0);
    const mergedChimeGeo = this.trackGeo(
      safeMerge([chimeCap, chimeTube]) ?? new THREE.CylinderGeometry(0.14, 0.14, 0.5, 8),
    );

    COLLECTIBLES.forEach((col, i) => {
      const g = new THREE.Group();
      const baseY = getWalkableHeight(col.position.x, col.position.z) + 0.55;

      let haloColor = '#ffe082';
      if (col.kind === 'hoa_sen') {
        haloColor = '#ffb8ce';
        g.add(new THREE.Mesh(mergedLotusGeo, lotusMat));
        const core = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.12, 7, 5)), chimeMat);
        core.position.y = 0.08;
        g.add(core);
      } else if (col.kind === 'thao_duoc') {
        haloColor = '#9af0ad';
        g.add(new THREE.Mesh(mergedHerbGeo, herbMat));
      } else if (col.kind === 'chuong_gio') {
        haloColor = '#ffe278';
        g.add(new THREE.Mesh(mergedChimeGeo, chimeMat));
      } else {
        haloColor = '#f2b86e';
        const charm = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.26, 0)), woodCharmMat);
        charm.scale.set(1.0, 1.35, 0.55);
        g.add(charm);
      }

      const halo = new THREE.Sprite(
        this.trackMat(
          new THREE.SpriteMaterial({
            map: this.textures.glowSprite,
            color: haloColor,
            transparent: true,
            opacity: 0.48,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      halo.scale.setScalar(1.85);
      g.add(halo);

      g.position.set(col.position.x, baseY, col.position.z);
      this.root.add(g);

      this.collectibles.push({
        id: col.id,
        kind: col.kind,
        nameVi: col.nameVi,
        position: { x: col.position.x, y: baseY, z: col.position.z },
        group: g,
        baseY,
        phase: i * 0.85,
        collected: false,
      });
    });
  }

  private buildSeatSpots(): void {
    const cushionMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#b52e2b', roughness: 0.78 }),
    );
    const matStraw = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#ccb26e', roughness: 0.94 }),
    );
    const matTrim = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#9c3b2e', roughness: 0.84 }),
    );

    for (const seat of SEAT_SPOTS) {
      const g = new THREE.Group();
      const by = getWalkableHeight(seat.position.x, seat.position.z);

      if (seat.seatType === 'cushion') {
        // Plush red/gold meditation cushion (bồ đoàn) inside Chùa Cổ Đỉnh Mây
        const body = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.56, 0.62, 0.18, 16)),
          cushionMat,
        );
        body.position.y = 0.09;
        const goldRim = new THREE.Mesh(
          this.trackGeo(new THREE.TorusGeometry(0.52, 0.035, 6, 20)),
          this.goldMat,
        );
        goldRim.rotation.x = Math.PI / 2;
        goldRim.position.y = 0.16;
        g.add(body, goldRim);
      } else if (seat.seatType === 'mat') {
        // Woven tea/calligraphy mat
        const woven = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(1.5, 0.06, 1.1)),
          matStraw,
        );
        woven.position.y = 0.03;
        woven.receiveShadow = true;
        const border = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(1.58, 0.05, 1.18)),
          matTrim,
        );
        border.position.y = 0.025;
        g.add(border, woven);
      } else {
        const isWood =
          seat.landmarkId === 'ben_do_chieu' ||
          seat.landmarkId === 'doi_lua_vang' ||
          seat.landmarkId === 'cho_phien' ||
          seat.landmarkId === 'rung_truc_suong';
        const mat = isWood ? this.woodMat : this.mossStoneMat;
        const top = new THREE.BoxGeometry(2.05, 0.16, 0.6);
        top.translate(0, 0.5, 0);
        const legL = new THREE.BoxGeometry(0.24, 0.46, 0.5);
        legL.translate(-0.7, 0.23, 0);
        const legR = new THREE.BoxGeometry(0.24, 0.46, 0.5);
        legR.translate(0.7, 0.23, 0);
        const mergedBench = safeMerge([top, legL, legR]);
        if (mergedBench) {
          const bm = new THREE.Mesh(this.trackGeo(mergedBench), mat);
          bm.receiveShadow = true;
          g.add(bm);
        }
      }

      g.position.set(seat.position.x, by, seat.position.z);
      g.rotation.y = seat.facingYaw;
      this.root.add(g);
    }
  }

  // ---------------------------------------------------------------------------
  // 14. Safety Checks & Instanced Nature Dressing (ALL trunks & rocks solid!)
  // ---------------------------------------------------------------------------

  private isSpotSafeForObstacle(x: number, z: number, radius: number): boolean {
    if (this.collisionWorld.isPointBlocked(x, z, radius + 0.5)) return false;
    if (getBridgeDeckHeight(x, z) !== null) return false;
    if (getWharfDeckHeight(x, z) !== null) return false;
    if (isInWaterfallPool(x, z)) return false;
    if (getTerrainHeight(x, z) < WATER_LEVEL + 0.55) return false;

    // Keep all interior building footprints + front ramps completely unobstructed!
    for (const b of INTERIOR_BUILDINGS) {
      if (
        Math.abs(x - b.center.x) < b.halfW + 3.2 + radius &&
        Math.abs(z - b.center.z) < b.halfD + b.rampLength + 3.0 + radius
      ) {
        return false;
      }
    }

    // Keep all 14 seats unobstructed
    for (const s of SEAT_SPOTS) {
      if (Math.hypot(x - s.position.x, z - s.position.z) < radius + 2.6) return false;
    }
    // Keep all 24 collectibles unobstructed
    for (const c of COLLECTIBLES) {
      if (Math.hypot(x - c.position.x, z - c.position.z) < radius + 2.4) return false;
    }
    // Keep all 10 waystones unobstructed
    for (const lm of LANDMARKS) {
      if (Math.hypot(x - lm.waystonePos.x, z - lm.waystonePos.z) < radius + 3.0) return false;
    }
    return true;
  }

  private isClearForNature(x: number, z: number, radius = 0.8): boolean {
    if (Math.hypot(x, z) < 25) return false;
    if (Math.hypot(x - 148, z - 138) < 22) return false; // temple plaza
    if (Math.hypot(x + 25, z - 225) < 20) return false; // summit circle
    if (Math.hypot(x - 165, z + 20) < 24) return false; // market square
    if (Math.hypot(x + 225, z + 18) < 24) return false; // waterfall gorge
    if (Math.hypot(x + 185, z - 195) < 42) return false; // peach orchard zone
    if (Math.hypot(x + 125, z - 72) < 52) return false; // rice terraces open
    if (Math.hypot(x + 145, z + 115) < 48) return false; // bamboo grove own area
    if (Math.hypot(x - 112, z + 112) < 18) return false; // wharf approach
    if (Math.hypot(x - 52, z + 62) < 18) return false; // bridge clear
    if (getRoadDistance(x, z) < 5.5 + radius) return false;
    return this.isSpotSafeForObstacle(x, z, radius);
  }

  private buildNatureDressing(): void {
    const rng = seeded(5102);
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();

    // A. Deciduous canopy trees (meadows & hillsides across 800m!)
    const maxTrees = 260;
    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.44, 3.6, 7));
    trunkGeo.translate(0, 1.8, 0);
    const crownGeo = this.trackGeo(new THREE.IcosahedronGeometry(2.5, 1));
    const crownMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#6b9446', roughness: 0.9, metalness: 0.0 }),
    );
    const trunks = new THREE.InstancedMesh(trunkGeo, this.darkWoodMat, maxTrees);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, maxTrees);
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    crowns.castShadow = false;
    crowns.receiveShadow = true;

    let tCount = 0;
    for (let i = 0; i < 2400 && tCount < maxTrees; i++) {
      const x = (rng() - 0.5) * 680;
      const z = (rng() - 0.5) * 680;
      const s = 0.8 + rng() * 0.9;
      const trunkR = 0.58 * Math.min(1.3, s);
      if (!this.isClearForNature(x, z, trunkR + 0.6)) continue;
      const riverDist = getRiverDistance(x, z);
      if (riverDist < getRiverWidth(z) * 0.5 + 5.8) continue;
      const y = getTerrainHeight(x, z);
      if (y > 28) continue;

      dummy.position.set(x, y - 0.2, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunks.setMatrixAt(tCount, dummy.matrix);

      dummy.position.set(x, y + 4.1 * s, z);
      dummy.scale.set(s * (1.0 + rng() * 0.3), s * (0.8 + rng() * 0.25), s * (1.0 + rng() * 0.3));
      dummy.updateMatrix();
      crowns.setMatrixAt(tCount, dummy.matrix);
      const warmAccent = rng() > 0.78;
      cTmp.setHSL(warmAccent ? 0.14 + rng() * 0.05 : 0.24 + rng() * 0.07, 0.44 + rng() * 0.16, 0.38 + rng() * 0.15);
      crowns.setColorAt(tCount, cTmp);

      this.collisionWorld.addCircle(`col_tree_${tCount}`, x, z, trunkR, 'tree');
      tCount++;
    }
    trunks.count = tCount;
    crowns.count = tCount;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    this.root.add(trunks, crowns);
    this.instancedGroupsCount += 2;

    // B. Highland 2-tier merged pines on slopes & mountain rim
    const maxPines = 240;
    const pineTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.36, 0.58, 3.8, 7));
    pineTrunkGeo.translate(0, 1.8, 0);
    const tierLow = new THREE.ConeGeometry(2.7, 4.4, 7);
    tierLow.translate(0, 3.4, 0);
    const tierHigh = new THREE.ConeGeometry(2.0, 4.3, 7);
    tierHigh.translate(0, 5.9, 0);
    const pineGeo = this.trackGeo(safeMerge([tierLow, tierHigh]) ?? new THREE.ConeGeometry(2.5, 7.2, 7));
    const pineMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#476e49', roughness: 0.92, metalness: 0.0 }),
    );
    const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, this.darkWoodMat, maxPines);
    const pineCrowns = new THREE.InstancedMesh(pineGeo, pineMat, maxPines);
    pineTrunks.castShadow = true;
    pineCrowns.castShadow = false;
    let pCount = 0;

    for (let i = 0; i < 2000 && pCount < maxPines; i++) {
      const x = (rng() - 0.5) * 740;
      const z = (rng() - 0.5) * 740;
      const s = 0.85 + rng() * 1.1;
      const trunkR = 0.68 * Math.min(1.25, s);
      if (!this.isClearForNature(x, z, trunkR + 0.6)) continue;
      const y = getTerrainHeight(x, z);
      if (y < 14 && Math.max(Math.abs(x), Math.abs(z)) < 260) continue;

      dummy.position.set(x, y - 0.2, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(s * 0.9);
      dummy.updateMatrix();
      pineTrunks.setMatrixAt(pCount, dummy.matrix);
      pineCrowns.setMatrixAt(pCount, dummy.matrix);
      cTmp.setHSL(0.32 + rng() * 0.05, 0.28 + rng() * 0.1, 0.28 + rng() * 0.12);
      pineCrowns.setColorAt(pCount, cTmp);

      this.collisionWorld.addCircle(`col_pine_${pCount}`, x, z, trunkR, 'tree');
      pCount++;
    }
    pineTrunks.count = pCount;
    pineCrowns.count = pCount;
    pineTrunks.instanceMatrix.needsUpdate = true;
    pineCrowns.instanceMatrix.needsUpdate = true;
    if (pineCrowns.instanceColor) pineCrowns.instanceColor.needsUpdate = true;
    this.root.add(pineTrunks, pineCrowns);
    this.instancedGroupsCount += 2;

    // C. Solid mossy boulders
    const maxRocks = 110;
    const rockGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.1, 0));
    const rocks = new THREE.InstancedMesh(rockGeo, this.mossStoneMat, maxRocks);
    rocks.receiveShadow = true;
    let rCount = 0;
    for (let i = 0; i < 950 && rCount < maxRocks; i++) {
      const x = (rng() - 0.5) * 650;
      const z = (rng() - 0.5) * 650;
      const s = 0.65 + rng() * 1.15;
      const rockR = 0.85 * s;
      if (!this.isClearForNature(x, z, rockR + 0.8)) continue;
      const y = getTerrainHeight(x, z);
      dummy.position.set(x, y + 0.1 * s, z);
      dummy.rotation.set(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5);
      dummy.scale.set(s * (0.95 + rng() * 0.3), s * 0.64, s * (0.95 + rng() * 0.3));
      dummy.updateMatrix();
      rocks.setMatrixAt(rCount, dummy.matrix);
      this.collisionWorld.addCircle(`col_rock_${rCount}`, x, z, rockR, 'rock');
      rCount++;
    }
    rocks.count = rCount;
    rocks.instanceMatrix.needsUpdate = true;
    this.root.add(rocks);
    this.instancedGroupsCount++;

    // D. Graceful weeping willow trees along riverbanks
    const maxWillows = 36;
    const willowCrownGeo = this.trackGeo(new THREE.SphereGeometry(2.6, 8, 7));
    willowCrownGeo.scale(1.1, 1.35, 1.1);
    const willowMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#6f9d58', roughness: 0.9, metalness: 0.0 }),
    );
    const willowTrunks = new THREE.InstancedMesh(trunkGeo, this.darkWoodMat, maxWillows);
    const willowCrowns = new THREE.InstancedMesh(willowCrownGeo, willowMat, maxWillows);
    willowTrunks.castShadow = true;
    willowCrowns.castShadow = false;
    let wCount = 0;
    for (let i = 0; i < 650 && wCount < maxWillows; i++) {
      const z = -290 + rng() * 580;
      const side = rng() > 0.5 ? 1 : -1;
      const cx = getRiverCenterX(z);
      const halfW = getRiverWidth(z) * 0.5;
      const x = cx + side * (halfW + 3.4 + rng() * 4.8);
      if (Math.hypot(x - 52, z + 62) < 18) continue;
      if (Math.hypot(x - 102, z + 112) < 24) continue;
      if (Math.hypot(x - 165, z + 20) < 24) continue;
      if (getRoadDistance(x, z) < 5.8) continue;
      const s = 0.85 + rng() * 0.55;
      const trunkR = 0.62 * s;
      if (!this.isSpotSafeForObstacle(x, z, trunkR + 0.6)) continue;
      const y = getTerrainHeight(x, z);

      dummy.position.set(x, y - 0.25, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, side * -0.14);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      willowTrunks.setMatrixAt(wCount, dummy.matrix);

      dummy.position.set(x - side * 0.6 * s, y + 3.9 * s, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      willowCrowns.setMatrixAt(wCount, dummy.matrix);
      cTmp.setHSL(0.25 + rng() * 0.04, 0.36 + rng() * 0.1, 0.44 + rng() * 0.1);
      willowCrowns.setColorAt(wCount, cTmp);

      this.collisionWorld.addCircle(`col_willow_${wCount}`, x, z, trunkR, 'tree');
      wCount++;
    }
    willowTrunks.count = wCount;
    willowCrowns.count = wCount;
    willowTrunks.instanceMatrix.needsUpdate = true;
    willowCrowns.instanceMatrix.needsUpdate = true;
    if (willowCrowns.instanceColor) willowCrowns.instanceColor.needsUpdate = true;
    this.root.add(willowTrunks, willowCrowns);
    this.instancedGroupsCount += 2;

    // E. Wildflowers (purely decorative, no colliders, no shadow casting!)
    const maxFlowers = 320;
    const flowerGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.18, 0));
    const flowerMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0.0 }),
    );
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, maxFlowers);
    const fPalette = ['#f8b8c8', '#f5da6a', '#fff6dc', '#b8d8f8'];
    let fCount = 0;
    for (let i = 0; i < 1200 && fCount < maxFlowers; i++) {
      const x = (rng() - 0.5) * 440;
      const z = (rng() - 0.5) * 440;
      if (getRoadDistance(x, z) < 3.0) continue;
      if (getTerrainHeight(x, z) < WATER_LEVEL + 0.55) continue;
      if (isInWaterfallPool(x, z)) continue;
      const y = getTerrainHeight(x, z);
      dummy.position.set(x, y + 0.14, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.8 + rng() * 0.7);
      dummy.updateMatrix();
      flowers.setMatrixAt(fCount, dummy.matrix);
      cTmp.set(fPalette[fCount % fPalette.length]);
      flowers.setColorAt(fCount, cTmp);
      fCount++;
    }
    flowers.count = fCount;
    flowers.instanceMatrix.needsUpdate = true;
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
    this.root.add(flowers);
    this.instancedGroupsCount++;
  }

  // ---------------------------------------------------------------------------
  // 15. Warm Focal Point Lights (always-lit cozy interiors!)
  // ---------------------------------------------------------------------------

  private buildKeyLights(): void {
    const specs: Array<{
      x: number;
      z: number;
      y: number;
      color: string;
      intensity: number;
      dist: number;
      dayFloor: number;
      kind: 'village' | 'wharf' | 'beacon' | 'interior' | 'normal';
    }> = [
      { x: 10, z: 3, y: getWalkableHeight(10, 3) + 4.5, color: '#ffad54', intensity: 14, dist: 24, dayFloor: 0.14, kind: 'village' },
      { x: 52, z: -62, y: getWalkableHeight(52, -62) + 5.8, color: '#ffa852', intensity: 10, dist: 24, dayFloor: 0.12, kind: 'normal' },
      { x: 98, z: -112, y: getWalkableHeight(98, -112) + 3.8, color: '#ff9642', intensity: 16, dist: 28, dayFloor: 0.12, kind: 'wharf' },
      { x: 165, z: -20, y: getWalkableHeight(165, -20) + 5.4, color: '#ffb050', intensity: 15, dist: 28, dayFloor: 0.14, kind: 'normal' },
      { x: -145, z: -115, y: getWalkableHeight(-145, -115) + 3.6, color: '#a8f0bc', intensity: 10, dist: 22, dayFloor: 0.1, kind: 'normal' },
      {
        x: TEMPLE_INTERIOR_SPEC.center.x,
        z: TEMPLE_INTERIOR_SPEC.center.z,
        y: TEMPLE_INTERIOR_SPEC.floorY + 3.3,
        color: '#ffb862',
        intensity: 24,
        dist: 18,
        dayFloor: 0.85,
        kind: 'interior',
      },
      {
        x: SCHOLAR_PAVILION_SPEC.center.x,
        z: SCHOLAR_PAVILION_SPEC.center.z,
        y: SCHOLAR_PAVILION_SPEC.floorY + 3.0,
        color: '#ffc69c',
        intensity: 18,
        dist: 15,
        dayFloor: 0.82,
        kind: 'interior',
      },
      { x: BEACON_POSITION.x, z: BEACON_POSITION.z, y: getWalkableHeight(BEACON_POSITION.x, BEACON_POSITION.z) + 4.0, color: '#ffb34d', intensity: 30, dist: 48, dayFloor: 0.75, kind: 'beacon' },
    ];

    for (const s of specs) {
      const light = new THREE.PointLight(s.color, s.kind === 'interior' ? s.intensity * s.dayFloor : 0, s.dist, 1.45);
      light.position.set(s.x, s.y, s.z);
      this.root.add(light);
      this.keyPointLights.push({
        light,
        baseIntensity: s.intensity,
        dayFloor: s.dayFloor,
        kind: s.kind,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 16. In-World 3D Quest Guide Arrows (pool of max 12 downward chevrons + rings)
  // ---------------------------------------------------------------------------

  private buildQuestGuidePool(): void {
    const ringGeo = this.trackGeo(new THREE.RingGeometry(0.95, 1.25, 28));
    ringGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < MAX_QUEST_GUIDE_MARKERS; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const arrowMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#ffd15c',
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        }),
      );
      const arrowMesh = new THREE.Mesh(this.arrowGeo, arrowMat);
      arrowMesh.position.y = 3.2;
      group.add(arrowMesh);

      const haloMat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSprite,
          color: '#ffd15c',
          transparent: true,
          opacity: 0.58,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const halo = new THREE.Sprite(haloMat);
      halo.position.y = 3.2;
      halo.scale.setScalar(2.4);
      group.add(halo);

      const ringMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#ffd15c',
          transparent: true,
          opacity: 0.5,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.y = 0.22;
      group.add(ringMesh);

      this.root.add(group);
      this.guideSlots.push({
        group,
        arrowMesh,
        arrowMat,
        ringMesh,
        ringMat,
        halo,
        haloMat,
        active: false,
        basePos: new THREE.Vector3(),
        phase: i * 0.7,
        isTurnIn: false,
      });
    }
  }

  setQuestGuideMarkers(markers: QuestGuideMarker[]): void {
    const count = Math.min(MAX_QUEST_GUIDE_MARKERS, markers.length);
    for (let i = 0; i < MAX_QUEST_GUIDE_MARKERS; i++) {
      const slot = this.guideSlots[i];
      if (i < count) {
        const m = markers[i];
        const y = getWalkableHeight(m.position.x, m.position.z);
        slot.active = true;
        slot.basePos.set(m.position.x, y, m.position.z);
        slot.isTurnIn = Boolean(m.isTurnIn);
        slot.group.position.copy(slot.basePos);
        slot.group.visible = true;

        const hex =
          m.color ??
          (m.isTurnIn
            ? '#5ef29a'
            : m.kind === 'wishing_stone'
              ? '#6cd4ff'
              : m.kind === 'poem_stele'
                ? '#ff9ec4'
                : '#ffd15c');
        slot.arrowMat.color.set(hex);
        slot.ringMat.color.set(hex);
        slot.haloMat.color.set(hex);
      } else {
        slot.active = false;
        slot.group.visible = false;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 17. Interactive Visual Triggers & Sparkle Helpers
  // ---------------------------------------------------------------------------

  private spawnRingWave(x: number, y: number, z: number, colorHex: string, maxScale: number, life: number, delay = 0, riseSpeed = 0): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.8);
    this.root.add(mesh);
    this.ringWaves.push({ mesh, mat, age: -delay, life, maxScale, riseSpeed });
  }

  private spawnSparkleBurst(x: number, y: number, z: number, colorHex: string, count: number, speedXZ: number, speedY: number): void {
    const rng = seeded(Math.floor(this.elapsedClock * 1000) + this.sparkleBursts.length + 31);
    for (let i = 0; i < count; i++) {
      if (this.sparkleBursts.length > 96) break;
      const mat = new THREE.SpriteMaterial({
        map: this.textures.glowSprite,
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const a = rng() * Math.PI * 2;
      const r = rng() * 0.65;
      sp.position.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      const bs = 0.45 + rng() * 0.45;
      sp.scale.setScalar(bs);
      this.root.add(sp);
      this.sparkleBursts.push({
        sprite: sp,
        mat,
        vx: Math.cos(a) * speedXZ * (0.4 + rng() * 0.7),
        vy: speedY * (0.65 + rng() * 0.75),
        vz: Math.sin(a) * speedXZ * (0.4 + rng() * 0.7),
        age: 0,
        life: 1.2 + rng() * 1.1,
        baseScale: bs,
      });
    }
  }

  triggerBellRing(): void {
    if (this.elapsedClock - this.lastBellTriggerTime < 0.25) return;
    this.lastBellTriggerTime = this.elapsedClock;
    this.bellSwingAmp = 0.34;
    this.bellSwingTime = 0;
    this.spawnRingWave(BELL_POSITION.x, BELL_POSITION.y + 1.8, BELL_POSITION.z, '#ffd978', 28, 2.2, 0);
    this.spawnRingWave(BELL_POSITION.x, BELL_POSITION.y + 1.8, BELL_POSITION.z, '#ffd978', 28, 2.2, 0.28);
  }

  triggerDrumBeat(): void {
    if (this.elapsedClock - this.lastDrumTriggerTime < 0.18) return;
    this.lastDrumTriggerTime = this.elapsedClock;
    this.drumPunch = 1.0;
    this.spawnRingWave(DRUM_POSITION.x, DRUM_POSITION.y + 1.15, DRUM_POSITION.z, '#ffb84d', 16, 1.4, 0);
    this.spawnRingWave(DRUM_POSITION.x, DRUM_POSITION.y + 1.4, DRUM_POSITION.z, '#ffd978', 11, 1.1, 0.12);
    this.spawnSparkleBurst(DRUM_POSITION.x, DRUM_POSITION.y + 1.8, DRUM_POSITION.z, '#ffd170', 12, 2.8, 2.6);
  }

  triggerIncenseLit(): void {
    if (this.elapsedClock - this.lastIncenseTriggerTime < 0.2) return;
    this.lastIncenseTriggerTime = this.elapsedClock;
    this.incenseGlowBoost = 1.0;
    this.spawnRingWave(INCENSE_POSITION.x, INCENSE_POSITION.y + 1.2, INCENSE_POSITION.z, '#ffaa55', 4.5, 1.8, 0, 0.8);
    this.spawnSparkleBurst(INCENSE_POSITION.x, INCENSE_POSITION.y + 1.65, INCENSE_POSITION.z, '#ffbe66', 14, 0.9, 1.8);
  }

  triggerWishMade(): void {
    if (this.elapsedClock - this.lastWishTriggerTime < 0.2) return;
    this.lastWishTriggerTime = this.elapsedClock;
    this.wishingGlowBoost = 1.0;
    this.spawnRingWave(WISHING_STONE_POSITION.x, WISHING_STONE_POSITION.y + 0.6, WISHING_STONE_POSITION.z, '#72e3ff', 9.0, 2.1, 0, 0.9);
    this.spawnSparkleBurst(WISHING_STONE_POSITION.x, WISHING_STONE_POSITION.y + 1.6, WISHING_STONE_POSITION.z, '#7ae7ff', 14, 1.8, 3.2);
    this.spawnSparkleBurst(WISHING_STONE_POSITION.x, WISHING_STONE_POSITION.y + 1.8, WISHING_STONE_POSITION.z, '#ffd978', 10, 1.2, 2.8);
  }

  triggerPoemRead(): void {
    if (this.elapsedClock - this.lastPoemTriggerTime < 0.2) return;
    this.lastPoemTriggerTime = this.elapsedClock;
    this.poemGlowBoost = 1.0;
    this.spawnRingWave(POEM_STELE_POSITION.x, POEM_STELE_POSITION.y + 0.9, POEM_STELE_POSITION.z, '#ffa8c8', 6.5, 1.8, 0, 0.45);
    this.spawnSparkleBurst(POEM_STELE_POSITION.x, POEM_STELE_POSITION.y + 1.9, POEM_STELE_POSITION.z, '#ffb8d4', 12, 1.5, 2.0);
  }

  triggerWellSplash(): void {
    if (this.elapsedClock - this.lastWellTriggerTime < 0.2) return;
    this.lastWellTriggerTime = this.elapsedClock;
    this.spawnRingWave(WELL_POSITION.x, WELL_POSITION.y + 0.85, WELL_POSITION.z, '#9be8f5', 1.4, 0.9, 0);
    this.spawnSparkleBurst(WELL_POSITION.x, WELL_POSITION.y + 1.2, WELL_POSITION.z, '#c7f5ff', 14, 1.5, 3.0);
  }

  triggerBeaconAndLanterns(): void {
    this.beaconLit = true;
    if (this.elapsedClock - this.lastBeaconTriggerTime < 0.25) return;
    this.lastBeaconTriggerTime = this.elapsedClock;
    this.spawnSkyLanternBatch(14);
  }

  private spawnSkyLanternBatch(count: number): void {
    const rng = seeded(Math.floor(this.elapsedClock * 1000) + this.skyLanterns.length + 17);
    for (let i = 0; i < count; i++) {
      if (this.skyLanterns.length > 42) break;
      const g = new THREE.Group();
      const shadeMat = this.skyLanternBaseMat.clone();
      const body = new THREE.Mesh(this.skyLanternGeo, shadeMat);
      g.add(body);
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.textures.glowSprite,
          color: '#ffaa44',
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      halo.scale.setScalar(2.6);
      g.add(halo);

      const angle = (i / Math.max(1, count)) * Math.PI * 2 + rng() * 0.6;
      const rad = 1.2 + rng() * 3.8;
      g.position.set(
        BEACON_POSITION.x + Math.cos(angle) * rad,
        BEACON_POSITION.y + 2.8 + rng() * 2.5,
        BEACON_POSITION.z + Math.sin(angle) * rad,
      );
      this.root.add(g);
      this.skyLanterns.push({
        group: g,
        shadeMat,
        halo,
        age: 0,
        life: 16 + rng() * 12,
        vx: (rng() - 0.5) * 1.1,
        vy: 1.8 + rng() * 1.2,
        vz: (rng() - 0.5) * 1.1,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  syncFromState(): void {
    const snap = this.store.getSnapshot();
    const discSet = new Set(snap.discoveredLandmarks);
    const colSet = new Set(snap.collectedIds);
    const litSet = new Set(snap.litLanternIds);

    for (const ws of this.waystones) ws.discovered = discSet.has(ws.landmarkId);
    for (const c of this.collectibles) {
      c.collected = colSet.has(c.id);
      c.group.visible = !c.collected;
    }
    for (const wl of this.wharfLanterns) wl.lit = litSet.has(wl.id);
    this.beaconLit = snap.beaconLit;
  }

  getInteractableAnchors(): InteractableAnchor[] {
    const anchors: InteractableAnchor[] = [];

    for (const ws of this.waystones) {
      anchors.push({
        id: ws.landmarkId,
        kind: 'waystone',
        labelVi: `Bia Đá ${ws.nameVi}`,
        subLabelVi: ws.discovered ? 'Đã khắc ghi ký ức' : 'Chạm để khám phá địa danh',
        position: { ...ws.position },
        maxDist: 4.0,
        available: !ws.discovered,
      });
    }

    for (const c of this.collectibles) {
      anchors.push({
        id: c.id,
        kind: 'collectible',
        labelVi: c.nameVi,
        subLabelVi: 'Nhặt kỷ vật cố hương',
        position: { ...c.position },
        maxDist: 3.4,
        available: !c.collected,
      });
    }

    for (const wl of this.wharfLanterns) {
      anchors.push({
        id: wl.id,
        kind: 'wharf_lantern',
        labelVi: wl.labelVi,
        subLabelVi: wl.lit ? 'Đang tỏa sáng' : 'Thắp sáng đèn lồng bến sông',
        position: { ...wl.position },
        maxDist: 3.8,
        available: !wl.lit,
      });
    }

    anchors.push({
      id: 'temple_bell',
      kind: 'bell',
      labelVi: 'Đại Hồng Chung',
      subLabelVi: 'Thỉnh chuông ngân giữa sườn non',
      position: { x: BELL_POSITION.x, y: BELL_POSITION.y + 1.4, z: BELL_POSITION.z },
      maxDist: 4.5,
      available: true,
    });

    anchors.push({
      id: 'temple_incense',
      kind: 'incense',
      labelVi: 'Lư Hương Chính Điện',
      subLabelVi: 'Thắp nén hương trầm trong Chùa Cổ',
      position: { x: INCENSE_POSITION.x, y: INCENSE_POSITION.y + 1.1, z: INCENSE_POSITION.z },
      maxDist: 3.4,
      available: true,
    });

    anchors.push({
      id: 'market_drum',
      kind: 'drum',
      labelVi: 'Trống Hội Chợ Phiên',
      subLabelVi: 'Đánh trống vang rộn cả khúc sông',
      position: { x: DRUM_POSITION.x, y: DRUM_POSITION.y + 1.4, z: DRUM_POSITION.z },
      maxDist: 4.2,
      available: true,
    });

    anchors.push({
      id: 'waterfall_wishing_stone',
      kind: 'wishing_stone',
      labelVi: 'Đá Nguyện Ước Thác Bạc',
      subLabelVi: 'Gửi lời nguyện theo hơi nước hồ ngọc',
      position: { x: WISHING_STONE_POSITION.x, y: WISHING_STONE_POSITION.y + 1.3, z: WISHING_STONE_POSITION.z },
      maxDist: 3.8,
      available: true,
    });

    anchors.push({
      id: 'peach_poem_stele',
      kind: 'poem_stele',
      labelVi: 'Bia Thơ Cổ Vườn Đào',
      subLabelVi: 'Đọc những vần thơ ngàn năm khắc đá',
      position: { x: POEM_STELE_POSITION.x, y: POEM_STELE_POSITION.y + 1.3, z: POEM_STELE_POSITION.z },
      maxDist: 3.6,
      available: true,
    });

    anchors.push({
      id: 'village_well',
      kind: 'well',
      labelVi: 'Giếng Đá Cổ',
      subLabelVi: 'Kéo gầu nước mát làng quê xưa',
      position: { x: WELL_POSITION.x, y: WELL_POSITION.y + 1.1, z: WELL_POSITION.z },
      maxDist: 3.4,
      available: true,
    });

    anchors.push({
      id: 'summit_beacon',
      kind: 'beacon',
      labelVi: this.beaconLit ? 'Thả đèn trời Đài Vọng Cổ' : 'Thắp sáng Đài Vọng Cổ',
      subLabelVi: this.beaconLit ? 'Gửi ước nguyện lên bầu trời sao' : 'Đốt lửa thiêng & thả đèn trời',
      position: { x: BEACON_POSITION.x, y: BEACON_POSITION.y + 1.6, z: BEACON_POSITION.z },
      maxDist: 4.6,
      available: true,
    });

    for (const seat of SEAT_SPOTS) {
      anchors.push({
        id: seat.id,
        kind: 'seat',
        labelVi: seat.labelVi,
        subLabelVi: seat.subLabelVi ?? 'Ngồi nghỉ ngơi thư giãn',
        position: { x: seat.position.x, y: seat.position.y + 0.55, z: seat.position.z },
        maxDist: seat.interior ? 2.6 : 3.2,
        available: true,
      });
    }

    return anchors;
  }

  // ---------------------------------------------------------------------------
  // 18. Per-Frame Animation Update
  // ---------------------------------------------------------------------------

  update(dt: number, elapsedSec: number, playerPos: Vec3, timeState: TimeOfDayState): void {
    this.elapsedClock = elapsedSec;
    const targetNight = computeNightFactor(timeState.hour);
    this.currentNightFactor += (targetNight - this.currentNightFactor) * Math.min(1, dt * 4);
    const nf = this.currentNightFactor;

    // Water, waterfall & plunge pool shaders
    this.waterMaterial.uniforms.uTime.value = elapsedSec;
    this.waterMaterial.uniforms.uNight.value = nf;
    this.waterfallMat.uniforms.uTime.value = elapsedSec;
    this.waterfallMat.uniforms.uNight.value = nf;
    this.poolWaterMat.uniforms.uTime.value = elapsedSec;
    this.poolWaterMat.uniforms.uNight.value = nf;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.waterMaterial.uniforms.uFogColor.value.copy(this.scene.fog.color);
      this.waterMaterial.uniforms.uFogDensity.value = this.scene.fog.density;
      this.waterfallMat.uniforms.uFogColor.value.copy(this.scene.fog.color);
      this.waterfallMat.uniforms.uFogDensity.value = this.scene.fog.density;
      this.poolWaterMat.uniforms.uFogColor.value.copy(this.scene.fog.color);
      this.poolWaterMat.uniforms.uFogDensity.value = this.scene.fog.density;
    }

    // Boats bobbing
    for (const b of this.boats) {
      b.group.position.y = b.baseY + Math.sin(elapsedSec * 1.15 + b.phase) * 0.09;
      b.group.rotation.z = b.baseRotZ + Math.sin(elapsedSec * 0.85 + b.phase) * 0.035;
      b.group.rotation.x = b.baseRotX + Math.cos(elapsedSec * 0.7 + b.phase) * 0.02;
    }

    // Subtle breeze sway
    if (this.bambooCanopyMesh) {
      this.bambooCanopyMesh.position.x = Math.sin(elapsedSec * 0.85) * 0.16;
      this.bambooCanopyMesh.position.z = Math.cos(elapsedSec * 0.62) * 0.1;
    }
    if (this.riceStalksMesh) {
      this.riceStalksMesh.position.x = Math.sin(elapsedSec * 1.45) * 0.05;
    }

    // Drifting peach blossom petals
    if (this.peachPetals && this.peachPetalBasePos && this.peachPetalSeeds) {
      const attr = this.peachPetals.geometry.attributes.position as THREE.BufferAttribute;
      const count = attr.count;
      for (let i = 0; i < count; i++) {
        const seed = this.peachPetalSeeds[i];
        const bx = this.peachPetalBasePos[i * 3];
        const by = this.peachPetalBasePos[i * 3 + 1];
        const bz = this.peachPetalBasePos[i * 3 + 2];
        const fall = ((elapsedSec * 0.8 + seed) % 6.8);
        attr.setXYZ(
          i,
          bx + Math.sin(elapsedSec * 0.9 + seed) * 1.8,
          by - fall * 0.7 + 2.4,
          bz + Math.cos(elapsedSec * 0.75 + seed * 1.1) * 1.6,
        );
      }
      attr.needsUpdate = true;
    }

    // Decorative lanterns (alwaysWarm interior lamps stay glowing during daytime!)
    for (const l of this.lanterns) {
      if (l.alwaysWarm) {
        l.shadeMat.emissiveIntensity = 1.25 + nf * 0.8;
        (l.halo.material as THREE.SpriteMaterial).opacity = 0.34 + nf * 0.25;
      } else {
        l.shadeMat.emissiveIntensity = 0.2 + nf * l.baseIntensity;
        (l.halo.material as THREE.SpriteMaterial).opacity = 0.08 + nf * 0.48;
      }
    }

    // Wharf interactive lanterns
    let litCount = 0;
    for (const wl of this.wharfLanterns) {
      if (wl.lit) litCount++;
      const targetEmissive = wl.lit ? 1.55 + nf * 0.9 : 0.0;
      wl.shadeMat.emissiveIntensity +=
        (targetEmissive - wl.shadeMat.emissiveIntensity) * Math.min(1, dt * 6);
      const hm = wl.halo.material as THREE.SpriteMaterial;
      hm.opacity += ((wl.lit ? 0.36 + nf * 0.42 : 0.0) - hm.opacity) * Math.min(1, dt * 6);
    }

    // Focal point lights
    for (const kp of this.keyPointLights) {
      let target = kp.baseIntensity * (kp.dayFloor + nf * (1.0 - kp.dayFloor * 0.5));
      if (kp.kind === 'wharf') {
        target *= 0.2 + (litCount / 4) * 1.15;
      } else if (kp.kind === 'beacon') {
        target = this.beaconLit ? kp.baseIntensity * (0.75 + nf * 0.65) : 0.0;
      } else if (kp.kind === 'interior') {
        target = kp.baseIntensity * (kp.dayFloor + nf * 0.35);
      }
      kp.light.intensity += (target - kp.light.intensity) * Math.min(1, dt * 4);
    }

    // Waystones
    for (const ws of this.waystones) {
      const pulse = 0.85 + Math.sin(elapsedSec * 2.2) * 0.15;
      ws.runeMat.opacity = ws.discovered ? 0.88 * pulse : 0.34 * pulse;
      ws.haloMat.opacity = ws.discovered ? 0.62 * pulse : 0.16 * pulse;
      ws.capLightMat.emissiveIntensity = ws.discovered ? 1.25 * pulse : 0.14;
    }

    // Collectibles
    for (const c of this.collectibles) {
      if (c.collected) continue;
      c.group.position.y = c.baseY + Math.sin(elapsedSec * 2.1 + c.phase) * 0.16;
      c.group.rotation.y += dt * 1.05;
    }

    // Temple incense smoke + glow boost
    this.incenseGlowBoost = Math.max(0, this.incenseGlowBoost - dt * 0.45);
    if (this.incenseEmberMat) {
      this.incenseEmberMat.emissiveIntensity = 1.8 + this.incenseGlowBoost * 3.0;
    }
    for (const sp of this.smokePuffs) {
      sp.age += dt * (1.0 + this.incenseGlowBoost * 0.8);
      if (sp.age >= sp.life) sp.age -= sp.life;
      const p = sp.age / sp.life;
      sp.sprite.position.set(
        sp.origin.x + sp.driftX * p * 2.2 + Math.sin(elapsedSec * 1.1 + p * 4) * 0.18,
        sp.origin.y + p * 2.9,
        sp.origin.z + sp.driftZ * p * 1.8,
      );
      sp.sprite.scale.setScalar((0.45 + p * sp.maxScale) * (1.0 + this.incenseGlowBoost * 0.35));
      (sp.sprite.material as THREE.SpriteMaterial).opacity =
        Math.sin(p * Math.PI) * (sp.baseOpacity + this.incenseGlowBoost * 0.25);
    }

    // Waterfall rising mist sprites
    for (const mp of this.mistPuffs) {
      mp.age += dt;
      if (mp.age >= mp.life) mp.age -= mp.life;
      const p = mp.age / mp.life;
      mp.sprite.position.set(
        mp.origin.x + mp.vx * p * 4.2,
        mp.origin.y + mp.vy * p * 3.2,
        mp.origin.z + mp.vz * p * 2.8,
      );
      mp.sprite.scale.setScalar(mp.baseScale * (0.75 + p * 0.95));
      (mp.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI) * 0.38;
    }

    // Wishing stone & poem stele glow boosts
    this.wishingGlowBoost = Math.max(0, this.wishingGlowBoost - dt * 0.4);
    if (this.wishingRuneMat) {
      this.wishingRuneMat.opacity =
        0.5 + Math.sin(elapsedSec * 2.4) * 0.12 + this.wishingGlowBoost * 0.45;
    }
    this.poemGlowBoost = Math.max(0, this.poemGlowBoost - dt * 0.38);
    if (this.poemGlowMat) {
      this.poemGlowMat.emissiveIntensity = 0.22 + this.poemGlowBoost * 1.25;
    }

    // Bell swing
    if (this.bellPivot && this.bellSwingAmp > 0.001) {
      this.bellSwingTime += dt;
      this.bellPivot.rotation.z = Math.sin(this.bellSwingTime * 4.8) * this.bellSwingAmp;
      this.bellSwingAmp *= Math.exp(-dt * 0.65);
    } else if (this.bellPivot) {
      this.bellPivot.rotation.z = 0;
    }

    // Drum punch vibration
    if (this.drumBodyGroup && this.drumPunch > 0.005) {
      this.drumPunch = Math.max(0, this.drumPunch - dt * 3.2);
      const vib = 1.0 + Math.sin(elapsedSec * 42) * 0.09 * this.drumPunch;
      this.drumBodyGroup.scale.set(1.0 + 0.06 * this.drumPunch, vib, vib);
    } else if (this.drumBodyGroup) {
      this.drumBodyGroup.scale.set(1, 1, 1);
    }

    // Expanding resonance/shockwave rings
    for (let i = this.ringWaves.length - 1; i >= 0; i--) {
      const rw = this.ringWaves[i];
      rw.age += dt;
      if (rw.age < 0) {
        rw.mesh.visible = false;
        continue;
      }
      rw.mesh.visible = true;
      const p = rw.age / rw.life;
      if (p >= 1) {
        this.root.remove(rw.mesh);
        rw.mat.dispose();
        this.ringWaves.splice(i, 1);
        continue;
      }
      rw.mesh.scale.setScalar(0.8 + p * rw.maxScale);
      rw.mesh.position.y += rw.riseSpeed * dt;
      rw.mat.opacity = (1 - p) * 0.72;
    }

    // Sparkle bursts (wish, incense, drum, well splash)
    for (let i = this.sparkleBursts.length - 1; i >= 0; i--) {
      const sb = this.sparkleBursts[i];
      sb.age += dt;
      if (sb.age >= sb.life) {
        this.root.remove(sb.sprite);
        sb.mat.dispose();
        this.sparkleBursts.splice(i, 1);
        continue;
      }
      const p = sb.age / sb.life;
      sb.sprite.position.x += sb.vx * dt;
      sb.sprite.position.y += sb.vy * dt;
      sb.sprite.position.z += sb.vz * dt;
      sb.vy -= dt * 0.85;
      sb.mat.opacity = (1 - p) * 0.95;
      sb.sprite.scale.setScalar(sb.baseScale * (1 - p * 0.55));
    }

    // Quest Guide 3D bobbing arrows & pulsing ground rings
    for (const slot of this.guideSlots) {
      if (!slot.active) continue;
      const dist = Math.hypot(playerPos.x - slot.basePos.x, playerPos.z - slot.basePos.z);
      const distScale = clamp(1.0 + dist * 0.011, 0.9, 3.0);
      const bob = Math.sin(elapsedSec * 3.1 + slot.phase) * 0.32;
      slot.arrowMesh.position.y = 3.2 + bob;
      slot.arrowMesh.rotation.y = elapsedSec * 1.45 + slot.phase;
      slot.arrowMesh.scale.setScalar(distScale * 0.85);
      slot.halo.position.y = 3.2 + bob;
      slot.halo.scale.setScalar(2.2 * distScale);
      const pulse = 0.88 + Math.sin(elapsedSec * 3.6 + slot.phase) * 0.24;
      slot.ringMesh.scale.setScalar(pulse * Math.min(1.6, distScale * 0.72));
      slot.ringMat.opacity = 0.38 + Math.sin(elapsedSec * 3.6 + slot.phase) * 0.18;
    }

    // Summit beacon flame
    if (this.beaconCoreMat && this.beaconHalo && this.beaconFlameGroup) {
      const flicker = 0.88 + Math.sin(elapsedSec * 9.0) * 0.12;
      this.beaconCoreMat.emissiveIntensity = this.beaconLit ? 2.4 * flicker : 0.12;
      (this.beaconHalo.material as THREE.SpriteMaterial).opacity = this.beaconLit
        ? (0.48 + nf * 0.32) * flicker
        : 0.04;
      this.beaconFlameGroup.scale.setScalar(
        this.beaconLit ? 1.0 + Math.sin(elapsedSec * 5) * 0.06 : 0.65,
      );
    }

    // Floating sky lanterns
    for (let i = this.skyLanterns.length - 1; i >= 0; i--) {
      const sl = this.skyLanterns[i];
      sl.age += dt;
      if (sl.age >= sl.life) {
        this.root.remove(sl.group);
        sl.shadeMat.dispose();
        sl.halo.material.dispose();
        this.skyLanterns.splice(i, 1);
        continue;
      }
      const p = sl.age / sl.life;
      sl.group.position.x += (sl.vx + Math.sin(elapsedSec * 0.7 + sl.phase) * 0.5) * dt;
      sl.group.position.y += sl.vy * dt;
      sl.group.position.z += (sl.vz + Math.cos(elapsedSec * 0.6 + sl.phase) * 0.5) * dt;
      sl.group.rotation.y += dt * 0.4;
      const fade = p < 0.8 ? 1.0 : 1.0 - (p - 0.8) / 0.2;
      (sl.halo.material as THREE.SpriteMaterial).opacity = 0.65 * fade;
      sl.shadeMat.emissiveIntensity = 1.65 * fade;
    }
  }

  getDebugCounts(): {
    meshes: number;
    instancedGroups: number;
    collectiblesVisible: number;
    skyLanternsActive: number;
    colliders: number;
    questGuideMarkersActive: number;
  } {
    let meshes = 0;
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshes++;
    });
    return {
      meshes,
      instancedGroups: this.instancedGroupsCount,
      collectiblesVisible: this.collectibles.filter((c) => !c.collected).length,
      skyLanternsActive: this.skyLanterns.length,
      colliders: this.collisionWorld.getCount(),
      questGuideMarkersActive: this.guideSlots.filter((s) => s.active).length,
    };
  }

  dispose(): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers.length = 0;

    for (const rw of this.ringWaves) {
      this.root.remove(rw.mesh);
      rw.mat.dispose();
    }
    this.ringWaves.length = 0;

    for (const sb of this.sparkleBursts) {
      this.root.remove(sb.sprite);
      sb.mat.dispose();
    }
    this.sparkleBursts.length = 0;

    for (const sl of this.skyLanterns) {
      this.root.remove(sl.group);
      sl.shadeMat.dispose();
      sl.halo.material.dispose();
    }
    this.skyLanterns.length = 0;

    this.scene.remove(this.root);
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.textures.dispose();
  }
}
