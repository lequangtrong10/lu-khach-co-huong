import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GameStateStore } from '../state/GameState';
import type {
  CalendarWeatherState,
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
  BRIDGES,
  CHAM_TOWER_INTERIOR_SPEC,
  COAST_PIER_SPEC,
  COAST_START_Z,
  COLLECTIBLES,
  COOK_POSITIONS,
  DINH_LANG_INTERIOR_SPEC,
  DOCK_POSITIONS,
  DRUM_POSITION,
  FISHING_SPOTS,
  FORDS,
  FORTUNE_POSITIONS,
  HUONG_WHARF_SPEC,
  INCENSE_POSITION,
  INN_INTERIOR_SPEC,
  INTERIOR_BUILDINGS,
  LANDMARKS,
  MARKET_MERCHANT_POS,
  MIEU_CO_INTERIOR_SPEC,
  MINIGAME_POSITIONS,
  NHA_RUONG_INTERIOR_SPEC,
  ONG_DIA_SHRINE_POS,
  PERFORMANCE_STAGES,
  POEM_STELE_POSITION,
  RELIC_POSITION,
  SCHOLAR_PAVILION_SPEC,
  SEAT_SPOTS,
  SKETCH_SPOTS,
  TEA_HOUSE_INTERIOR_SPEC,
  TEMPLE_INTERIOR_SPEC,
  TRADE_POSITIONS,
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
  getEffectiveWaterLevel,
  getRiverCenterX,
  getRiverDistance,
  getRiverWidth,
  getRoadDistance,
  getTerrainHeight,
  getTerrainNormal,
  getWalkableHeight,
  getWharfDeckHeight,
  isInWaterfallPool,
  type BridgeSpec,
  type InteriorBuildingSpec,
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
  followsWaterLevel: boolean;
}

interface FloatingLotusLantern {
  group: THREE.Group;
  mat: THREE.MeshStandardMaterial;
  halo: THREE.Sprite;
  zBase: number;
  xRatio: number;
  speed: number;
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
  isRiverWish?: boolean;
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
  private readonly hoiAnMat: THREE.MeshStandardMaterial;
  private readonly chamBrickMat: THREE.MeshStandardMaterial;
  private readonly cobaltMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly darkWoodMat: THREE.MeshStandardMaterial;
  private readonly redLacquerMat: THREE.MeshStandardMaterial;
  private readonly goldMat: THREE.MeshStandardMaterial;
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly mossStoneMat: THREE.MeshStandardMaterial;
  private readonly bambooMat: THREE.MeshStandardMaterial;
  private readonly bronzeMat: THREE.MeshStandardMaterial;

  // Dynamic visual elements
  private riverWaterMesh!: THREE.Mesh;
  private bayWaterMesh!: THREE.Mesh;
  private waterMaterial!: THREE.ShaderMaterial;
  private waterfallMat!: THREE.ShaderMaterial;
  private poolWaterMat!: THREE.ShaderMaterial;
  private currentWaterLevel = WATER_LEVEL;

  // Dynamic lights, lanterns, festivals, props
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
  private readonly lotusLanterns: FloatingLotusLantern[] = [];
  private readonly tetDecorGroup = new THREE.Group();
  private readonly smokePuffs: SmokePuff[] = [];
  private readonly mistPuffs: MistPuff[] = [];
  private readonly ringWaves: RingWave[] = [];
  private readonly sparkleBursts: SparkleBurstItem[] = [];
  private readonly skyLanterns: SkyLantern[] = [];
  private readonly guideSlots: QuestGuideSlot[] = [];

  private readonly skyLanternGeo: THREE.CylinderGeometry;
  private readonly skyLanternBaseMat: THREE.MeshStandardMaterial;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly rainRippleGeo: THREE.RingGeometry;
  private readonly arrowGeo: THREE.ConeGeometry;

  private marketMerchantGroup: THREE.Group | null = null;
  private marketMerchantActive = false;
  private lastTimeHour = -1;
  private readonly rainRipples: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    x: number;
    z: number;
    age: number;
    life: number;
    maxScale: number;
  }> = [];
  private rainRippleSpawnTimer = 0;
  private readonly contactShadowPositions: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sz: number;
  }> = [];
  private duskClusterHalos: THREE.Sprite[] = [];

  private bellPivot: THREE.Group | null = null;
  private bellSwingAmp = 0;
  private bellSwingTime = 0;

  private swingPivot: THREE.Group | null = null;

  private drumBodyGroup: THREE.Group | null = null;
  private drumPunch = 0;

  private incenseGlowBoost = 0;
  private incenseEmberMat: THREE.MeshStandardMaterial | null = null;

  private hearthEmberMat: THREE.MeshStandardMaterial | null = null;
  private relicOrb: THREE.Mesh | null = null;
  private relicHalo: THREE.Sprite | null = null;
  private relicFound = false;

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
  private coconutCrownsMesh: THREE.InstancedMesh | null = null;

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
    this.collisionWorld.addCircle(
      'col_temple_incense',
      INCENSE_POSITION.x,
      INCENSE_POSITION.z,
      0.55,
      'interior_prop',
    );
    // Expansion 3.5: Full solid colliders for interactive props, frames, lanterns, hearths & stands
    this.registerAdditionalPropColliders();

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
    this.hoiAnMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.hoiAnWallColor,
        roughness: 0.88,
        metalness: 0.0,
      }),
    );
    this.chamBrickMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.chamBrickColor,
        bumpMap: this.textures.stoneBump,
        bumpScale: 0.06,
        roughness: 0.92,
        metalness: 0.0,
      }),
    );
    this.cobaltMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.cobaltCeramicColor,
        roughness: 0.25,
        metalness: 0.05,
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
    this.rainRippleGeo = this.trackGeo(new THREE.RingGeometry(0.14, 0.24, 16));
    this.rainRippleGeo.rotateX(-Math.PI / 2);
    this.arrowGeo = this.trackGeo(new THREE.ConeGeometry(0.42, 0.95, 4));
    this.arrowGeo.rotateX(Math.PI);

    // Core terrain & dynamic water
    this.buildTerrain();
    this.buildRiverAndBayWater();
    this.buildFords();

    // 3 Walkable Bridges
    this.buildStoneArchBridge(BRIDGES[0]); // cau_da_reu
    this.buildCoveredHoiAnBridge(BRIDGES[1]); // chua_cau_hoi_an
    this.buildWoodenSouthernBridge(BRIDGES[2]); // cau_go_mien_tay

    // 3 Wharves & Waterways
    this.buildWharfLandmark(); // ben_do_chieu
    this.buildHuongWharfLandmark(); // song_huong_ben_thuyen
    this.buildCoastBayLandmark(); // vinh_bien_ngoc

    // Miền Bắc landmarks & interiors
    this.buildVillageLandmark(); // lang_an_yen + TEA_HOUSE_INTERIOR_SPEC
    this.buildDinhLangLandmark(); // dinh_lang_co + DINH_LANG_INTERIOR_SPEC + đánh đu
    this.buildMarketLandmark(); // cho_phien
    this.buildBatTrangLandmark(); // lang_gom_bat_trang
    this.buildRiceTerraceLandmark(); // doi_lua_vang
    this.buildBambooLandmark(); // rung_truc_suong
    this.buildMieuCoLandmark(); // mieu_co_suong_mu + MIEU_CO_INTERIOR_SPEC
    this.buildWaterfallLandmark(); // thac_bac
    this.buildTempleLandmark(); // chua_co_dinh_may + TEMPLE_INTERIOR_SPEC
    this.buildSummitLandmark(); // dai_vong_co

    // Miền Trung landmarks & interiors
    this.buildPeachOrchardLandmark(); // vuon_dao + SCHOLAR_PAVILION_SPEC
    this.buildNhaRuongLandmark(); // nha_ruong_co + NHA_RUONG_INTERIOR_SPEC
    this.buildHoiAnPortLandmark(); // thuong_cang_hoi_an
    this.buildInnLandmark(); // quan_tro_dem_mua + INN_INTERIOR_SPEC
    this.buildHaiVanLandmark(); // deo_may_hai_van
    this.buildChamTowerLandmark(); // thap_co_cham_pa + CHAM_TOWER_INTERIOR_SPEC

    // Miền Nam landmarks
    this.buildFloatingMarketLandmark(); // cho_noi_mien_tay
    this.buildNhaLaLandmark(); // lang_nha_la + coconut palms
    this.buildTramDichLandmark(); // tram_dich_nam_bo

    // Festivals, waystones, collectibles, seats, instanced nature, lights & quest markers
    this.buildFloatingLotusLanterns();
    this.buildTetDecorations();
    this.buildWaystones();
    this.buildCollectibles();
    this.buildSeatSpots();
    this.buildMarketMerchantStall();
    this.buildFishingSpotProps();
    this.buildPerformanceStageProps();
    this.buildCookingHearthBeacons();
    this.buildContactShadowDiscs();
    this.buildRainRipplePool();
    this.buildNatureDressing();
    this.buildKeyLights();
    this.buildQuestGuidePool();

    scene.add(this.root);

    const bus = this.store.getEventBus();
    this.unsubscribers.push(
      bus.on('world:bell_rung', () => this.triggerBellRing()),
      bus.on('world:beacon_lit', () => this.triggerBeaconAndLanterns()),
      bus.on('world:incense_lit', () => this.triggerIncenseLit()),
      bus.on('world:drum_played', () => this.triggerDrumBeat()),
      bus.on('world:wish_made', () => this.triggerWishMade()),
      bus.on('world:poem_read', () => this.triggerPoemRead()),
      bus.on('relic:found', () => {
        this.relicFound = true;
      }),
      bus.on('lantern_wish:launched', ({ text }) => {
        this.triggerLanternWishLaunch(text);
      }),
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
  // 1. Terrain (1200m × 1200m, 240×240 segs, rich regional Bắc -> Trung -> Nam)
  // ---------------------------------------------------------------------------

  private buildTerrain(): void {
    const size = WORLD_HALF_SIZE * 2;
    const segs = 240;
    const geo = this.trackGeo(new THREE.PlaneGeometry(size, size, segs, segs));
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const colNorthEmerald = new THREE.Color('#5d9652');
    const colNorthMeadow = new THREE.Color('#74a358');
    const colCentralOchre = new THREE.Color('#9c9f58');
    const colCentralTerracotta = new THREE.Color('#b68c60');
    const colSouthDelta = new THREE.Color('#5ea350');
    const colBeachSand = new THREE.Color('#e2cfa0');
    const colSeaBed = new THREE.Color('#47949b');
    const colRiceTerrace = new THREE.Color('#dcb83e');
    const colRiceBerm = new THREE.Color('#7a8444');
    const colBambooFloor = new THREE.Color('#4f7946');
    const colVillageEarth = new THREE.Color('#9e9560');
    const colDirtRoad = new THREE.Color('#c4a474');
    const colStonePlaza = new THREE.Color('#b6b2a2');
    const colMarketPlaza = new THREE.Color('#c2a988');
    const colSandBank = new THREE.Color('#cbb688');
    const colRiverBed = new THREE.Color('#527468');
    const colMountainRock = new THREE.Color('#7e847b');
    const colWaterfallMoss = new THREE.Color('#4b6e58');
    const colWaterfallPoolBed = new THREE.Color('#4d8e91');
    const colSummitGrass = new THREE.Color('#869967');
    const colPeachCarpet = new THREE.Color('#e6b6c2');
    const colPeachEdge = new THREE.Color('#92a569');
    const colChamEarth = new THREE.Color('#b57756');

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

      const patch = Math.sin(x * 0.044) * Math.cos(z * 0.039) * 0.5 + 0.5;
      // Smooth North emerald -> Central heritage ochre -> South vibrant delta green
      const centralBlend = smoothstep(-80, 70, z);
      const southBlend = smoothstep(185, 290, z);

      tmp.copy(colNorthEmerald).lerp(colNorthMeadow, patch * 0.55);
      tmp2.copy(colCentralOchre).lerp(colCentralTerracotta, patch * 0.32);
      tmp.lerp(tmp2, centralBlend * 0.72);
      tmp.lerp(colSouthDelta, southBlend * 0.85);

      if (biome === 'village' || biome === 'communal') {
        tmp.lerp(colVillageEarth, 0.35);
      } else if (biome === 'rice_terrace') {
        const dRice = Math.hypot(x + 140, z + 185);
        const w = 1 - smoothstep(16, 56, dRice);
        const riser = smoothstep(0.12, 0.34, slope);
        const stepBand = Math.sin(y * 4.35) * 0.5 + 0.5;
        tmp2.copy(colCentralOchre).lerp(colRiceTerrace, 0.65 + stepBand * 0.35);
        tmp2.lerp(colRiceBerm, riser * 0.68);
        tmp.lerp(tmp2, w * 0.94);
      } else if (biome === 'bamboo' || biome === 'misty_shrine') {
        const dBam = Math.hypot(x + 180, z + 305);
        tmp.lerp(colBambooFloor, Math.max(0.35, (1 - smoothstep(20, 58, dBam)) * 0.72));
      } else if (biome === 'temple' || biome === 'summit' || biome === 'mountain_pass') {
        tmp.lerp(colSummitGrass, 0.48);
      } else if (biome === 'market' || biome === 'lantern_port' || biome === 'kiln') {
        tmp.lerp(colMarketPlaza, 0.55);
      } else if (biome === 'cham_ruin') {
        const dCham = Math.hypot(x - 250, z - 220);
        tmp.lerp(colChamEarth, (1 - smoothstep(14, 42, dCham)) * 0.72);
      } else if (biome === 'waterfall') {
        const dWf = Math.hypot(x + 280, z + 170);
        tmp.lerp(colWaterfallMoss, (1 - smoothstep(16, 44, dWf)) * 0.72);
        const dPool = Math.hypot(x - WATERFALL_SPEC.poolCenter.x, z - WATERFALL_SPEC.poolCenter.z);
        if (dPool < WATERFALL_SPEC.poolRadius + 3.5) {
          tmp.lerp(
            colWaterfallPoolBed,
            (1 - smoothstep(WATERFALL_SPEC.poolRadius * 0.4, WATERFALL_SPEC.poolRadius + 3.2, dPool)) *
              0.9,
          );
        }
      } else if (biome === 'peach_orchard') {
        const dPeach = Math.hypot(x + 200, z + 15);
        const petalNoise =
          Math.sin(x * 0.24 + z * 0.19) * Math.cos(z * 0.21 - x * 0.13) * 0.5 + 0.5;
        tmp2.copy(colPeachEdge).lerp(colPeachCarpet, 0.35 + petalNoise * 0.55);
        tmp.lerp(tmp2, (1 - smoothstep(16, 46, dPeach)) * 0.85);
      } else if (biome === 'beach') {
        tmp.lerp(colBeachSand, smoothstep(COAST_START_Z - 26, COAST_START_Z + 2, z));
      } else if (biome === 'coastal_bay') {
        tmp.copy(colSeaBed).lerp(colBeachSand, 1 - smoothstep(COAST_START_Z - 6, COAST_START_Z + 24, z));
      } else if (biome === 'mountain') {
        tmp.lerp(colMountainRock, smoothstep(16, 54, y) * 0.85);
      }

      if (slope > 0.14 && z < COAST_START_Z - 16) {
        tmp.lerp(colMountainRock, smoothstep(0.14, 0.42, slope) * 0.78);
      }

      // Dirt roads
      if (roadDist < 4.5 && y > WATER_LEVEL + 0.5 && z < COAST_START_Z - 4) {
        tmp.lerp(colDirtRoad, (1 - smoothstep(1.5, 4.1, roadDist)) * 0.86);
      }

      // Landmark stone courtyards
      const plazas: Array<[number, number, number]> = [
        [0, -240, 13],
        [-55, -265, 14],
        [150, -190, 16],
        [190, -100, 18],
        [-65, -45, 15],
        [-200, -15, 12],
        [205, 120, 18],
        [250, 220, 15],
      ];
      for (const [px, pz, pr] of plazas) {
        const dp = Math.hypot(x - px, z - pz);
        if (dp < pr) {
          tmp.lerp(colStonePlaza, (1 - smoothstep(pr * 0.62, pr, dp)) * 0.84);
        }
      }

      // Riverbank sandy edge & submerged bed
      if (riverDist < riverHalfW + 5.4 && z < COAST_START_Z + 4) {
        tmp.lerp(colSandBank, (1 - smoothstep(riverHalfW * 0.85, riverHalfW + 4.8, riverDist)) * 0.72);
      }
      if (y < WATER_LEVEL + 0.35 && z < COAST_START_Z - 6) {
        tmp.lerp(colRiverBed, (1 - smoothstep(WATER_LEVEL - 1.5, WATER_LEVEL + 0.35, y)) * 0.82);
      }

      // Smooth warm sand band right along coastline
      if (z > COAST_START_Z - 26 && z < COAST_START_Z + 22) {
        const sb = smoothstep(COAST_START_Z - 26, COAST_START_Z - 4, z) * (1 - smoothstep(COAST_START_Z + 6, COAST_START_Z + 22, z));
        tmp.lerp(colBeachSand, sb * 0.92);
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
  // 2. Dynamic Winding River & Southern Coastal Bay (Vịnh Biển Ngọc)
  // ---------------------------------------------------------------------------

  private buildRiverAndBayWater(): void {
    const segZ = 240;
    const segX = 28;
    const zMin = -WORLD_HALF_SIZE;
    const zMax = COAST_START_Z + 28;
    const positions = new Float32Array((segZ + 1) * (segX + 1) * 3);
    const uvs = new Float32Array((segZ + 1) * (segX + 1) * 2);
    const shore = new Float32Array((segZ + 1) * (segX + 1));
    const indices: number[] = [];

    let ptr = 0;
    for (let iz = 0; iz <= segZ; iz++) {
      const vz = iz / segZ;
      const z = zMin + (zMax - zMin) * vz;
      const cx = getRiverCenterX(z);
      const halfW = getRiverWidth(z) * 0.5 + 12.0; // extra width so Mùa Nước Nổi spills cleanly onto low banks

      for (let ix = 0; ix <= segX; ix++) {
        const vx = ix / segX;
        const x = cx + (vx * 2 - 1) * halfW;
        positions[ptr * 3] = x;
        positions[ptr * 3 + 1] = WATER_LEVEL;
        positions[ptr * 3 + 2] = z;

        uvs[ptr * 2] = vx;
        uvs[ptr * 2 + 1] = vz * 22.0;

        const groundY = getTerrainHeight(x, z);
        shore[ptr] = clamp((WATER_LEVEL + 0.6 - groundY) * 0.52, 0, 1);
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

    const riverGeo = this.trackGeo(new THREE.BufferGeometry());
    riverGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    riverGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    riverGeo.setAttribute('aShore', new THREE.BufferAttribute(shore, 1));
    riverGeo.setIndex(indices);
    riverGeo.computeVertexNormals();

    this.waterMaterial = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uNight: { value: 0 },
          uDeepColor: { value: new THREE.Color('#1d727c') },
          uShallowColor: { value: new THREE.Color('#4db2ab') },
          uFoamColor: { value: new THREE.Color('#e8f6f2') },
          uNormalTex: { value: this.textures.waterNormal },
          uFogColor: { value: new THREE.Color('#dce8df') },
          uFogDensity: { value: 0.0020 },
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
            p.y += sin(p.x * 0.36 + p.z * 0.22 + uTime * 1.45) * 0.04;
            p.y += cos(p.z * 0.42 - uTime * 1.1) * 0.03;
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

            // Brighter turquoise tint out in the open southern bay
            float bayMix = smoothstep(355.0, 440.0, vWorldPos.z);
            vec3 deepCol = mix(uDeepColor, vec3(0.09, 0.48, 0.62), bayMix);
            vec3 shalCol = mix(uShallowColor, vec3(0.28, 0.78, 0.80), bayMix);

            float depthT = smoothstep(0.08, 0.72, vShore);
            vec3 waterCol = mix(shalCol, deepCol, depthT);

            float glint = pow(clamp(ripple.x * 0.5 + ripple.y * 0.5 + 0.55, 0.0, 1.0), 8.0) * 0.3;
            waterCol += vec3(0.95, 0.96, 0.84) * glint * (1.0 - uNight * 0.62);

            waterCol = mix(waterCol, waterCol * vec3(0.42, 0.52, 0.68), uNight * 0.78);

            float foamWave = sin(vWorldPos.z * 0.75 + uTime * 2.0 + vWorldPos.x * 0.42) * 0.045;
            float foam = smoothstep(0.28, 0.04, vShore + foamWave) * smoothstep(0.0, 0.06, vShore);
            waterCol = mix(waterCol, mix(uFoamColor, vec3(0.55, 0.68, 0.78), uNight * 0.6), foam * 0.56);

            float alpha = mix(0.62, 0.86, depthT) * smoothstep(0.0, 0.05, vShore);
            float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
            waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));
            gl_FragColor = vec4(waterCol, alpha);
          }
        `,
      }),
    );

    this.riverWaterMesh = new THREE.Mesh(riverGeo, this.waterMaterial);
    this.riverWaterMesh.name = 'river_water';
    this.riverWaterMesh.receiveShadow = true;
    this.riverWaterMesh.renderOrder = 2;
    this.root.add(this.riverWaterMesh);

    // Wide open turquoise coastal sea bay sheet (Vịnh Biển Ngọc, z > 358..615)
    const bayGeo = this.trackGeo(new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2 + 120, 260, 48, 24));
    bayGeo.rotateX(-Math.PI / 2);
    const bp = bayGeo.attributes.position as THREE.BufferAttribute;
    const bayShore = new Float32Array(bp.count);
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i);
      const z = bp.getZ(i) + 488;
      bp.setZ(i, z);
      const gy = getTerrainHeight(x, z);
      bayShore[i] = clamp((WATER_LEVEL + 0.5 - gy) * 0.48, 0, 1);
    }
    bayGeo.setAttribute('aShore', new THREE.BufferAttribute(bayShore, 1));
    bayGeo.computeVertexNormals();

    this.bayWaterMesh = new THREE.Mesh(bayGeo, this.waterMaterial);
    this.bayWaterMesh.name = 'coastal_bay_water';
    this.bayWaterMesh.receiveShadow = true;
    this.bayWaterMesh.renderOrder = 2;
    this.root.add(this.bayWaterMesh);
  }

  private buildFords(): void {
    const rng = seeded(1902);
    const parts: THREE.BufferGeometry[] = [];
    for (const f of FORDS) {
      const count = 13;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const sx = f.x + (t - 0.5) * 16.5;
        const sz = f.z + Math.sin(t * Math.PI * 2 + rng()) * 1.4;
        const stone = new THREE.CylinderGeometry(
          0.72 + rng() * 0.32,
          0.88 + rng() * 0.25,
          0.36,
          7,
        );
        stone.scale(1.0 + rng() * 0.25, 1.0, 0.85 + rng() * 0.28);
        stone.translate(sx, WATER_LEVEL + 0.02, sz);
        parts.push(stone);
      }
    }
    const merged = safeMerge(parts);
    if (merged) {
      const m = new THREE.Mesh(this.trackGeo(merged), this.mossStoneMat);
      m.name = 'river_stepping_fords';
      m.receiveShadow = true;
      this.root.add(m);
    }
  }

  // ---------------------------------------------------------------------------
  // Reusable Architecture Helpers (Hanging Lanterns, Houses, Walk-In Shell)
  // ---------------------------------------------------------------------------

  private createHangingLantern(
    x: number,
    y: number,
    z: number,
    colorHex = '#ff9842',
    scale = 1.0,
    _withCordHeight = 0.45,
    alwaysWarm = false,
  ): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);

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
    if (mergedShade) g.add(new THREE.Mesh(this.trackGeo(mergedShade), shadeMat));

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
      const m = new THREE.Mesh(this.trackGeo(merged), this.mossStoneMat);
      m.receiveShadow = true;
      g.add(m);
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
      wallMat?: THREE.Material;
      stiltHeight?: number;
    },
  ): THREE.Group {
    const g = new THREE.Group();
    const useThatch = options?.thatch ?? false;
    const roofM = useThatch ? this.thatchMat : this.roofMat;
    const wallM = options?.wallMat ?? this.plasterMat;
    const stiltH = options?.stiltHeight ?? 0;

    const plinthH = 0.52;
    const floorY = stiltH > 0 ? stiltH : plinthH - 0.15;

    if (stiltH > 0) {
      const sParts: THREE.BufferGeometry[] = [];
      for (const sx of [-1, 0, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.CylinderGeometry(0.11, 0.13, stiltH + 0.8, 6);
          post.translate(sx * (width * 0.42), (stiltH - 0.4) * 0.5, sz * (depth * 0.4));
          sParts.push(post);
        }
      }
      const deck = new THREE.BoxGeometry(width + 1.0, 0.2, depth + 1.2);
      deck.translate(0, stiltH - 0.08, 0.2);
      sParts.push(deck);
      const ms = safeMerge(sParts);
      if (ms) g.add(new THREE.Mesh(this.trackGeo(ms), this.darkWoodMat));
    } else {
      const plinth = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(width + 0.9, plinthH, depth + 0.9)),
        this.mossStoneMat,
      );
      plinth.position.y = plinthH * 0.5 - 0.15;
      plinth.receiveShadow = true;
      g.add(plinth);
    }

    if (!options?.openFront) {
      const walls = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(width, wallHeight, depth)),
        wallM,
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
      for (const sx of [-1, 1]) {
        const wg = new THREE.BoxGeometry(1.05, 0.95, 0.14);
        wg.translate(sx * (width * 0.28), floorY + wallHeight * 0.56, depth * 0.5 + 0.03);
        winParts.push(wg);
      }
      const mw = safeMerge(winParts);
      if (mw) g.add(new THREE.Mesh(this.trackGeo(mw), winMat));
      this.lanterns.push({
        shadeMat: winMat,
        halo: new THREE.Sprite(this.trackMat(new THREE.SpriteMaterial({ visible: false }))),
        baseIntensity: 0.9,
      });
    } else {
      const back = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(width, wallHeight, 0.28)),
        wallM,
      );
      back.position.set(0, floorY + wallHeight * 0.5, -depth * 0.5 + 0.14);
      back.receiveShadow = true;
      g.add(back);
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

    const lColor = options?.lanternColor ?? '#ff9442';
    g.add(
      this.createHangingLantern(-width * 0.32, floorY + wallHeight - 0.35, depth * 0.5 + 0.65, lColor, 0.85, 0.35),
    );
    g.add(
      this.createHangingLantern(width * 0.32, floorY + wallHeight - 0.35, depth * 0.5 + 0.65, lColor, 0.85, 0.35),
    );
    return g;
  }

  /**
   * Shared walk-in interior shell strictly matching TerrainHeight.ts buildInteriorWallColliders!
   * Guarantees open doorway (NO blocking wall), smooth entrance ramp, warm always-on lighting,
   * glowing lattice windows, and flat warm ceiling strictly above ceilingY.
   */
  private buildInteriorShell(
    spec: InteriorBuildingSpec,
    opts: {
      wallMat: THREE.Material;
      floorMat: THREE.Material;
      trimMat: THREE.Material;
      windowColor: string;
      lanternColor: string;
      rampMat?: THREE.Material;
      skipFlatRoof?: boolean;
      runnerColor?: string;
    },
  ): THREE.Group {
    const g = new THREE.Group();
    g.name = spec.id;
    const cx = spec.center.x;
    const cz = spec.center.z;
    const floorY = spec.floorY;
    const ceilY = spec.ceilingY;
    const wallH = ceilY - floorY;
    const hw = spec.halfW;
    const hd = spec.halfD;
    const wt = spec.wallThickness;
    const doorW = spec.doorWidth;
    const doorH = spec.doorHeight;

    // Foundation plinth + smooth south ramp + treads merged into 1 mesh
    const rampParts: THREE.BufferGeometry[] = [];
    const plinthH = floorY - spec.baseGroundY + 0.6;
    const plinthGeo = new THREE.BoxGeometry(hw * 2 + 1.8, plinthH, hd * 2 + 1.8);
    plinthGeo.translate(cx, floorY - plinthH * 0.5 - 0.04, cz);
    rampParts.push(plinthGeo);

    const rLen = spec.rampLength;
    const rDrop = floorY - spec.baseGroundY;
    const rHyp = Math.hypot(rLen, rDrop);
    const rAngle = Math.atan2(rDrop, rLen);
    const rampGeo = new THREE.BoxGeometry(spec.rampWidth, 0.34, rHyp + 0.16);
    rampGeo.rotateX(rAngle);
    rampGeo.translate(cx, (floorY + spec.baseGroundY) * 0.5 - 0.15, cz + hd + rLen * 0.5);
    rampParts.push(rampGeo);

    for (let s = 1; s <= 3; s++) {
      const t = s / 4;
      const treadGeo = new THREE.BoxGeometry(spec.rampWidth - 0.12, 0.045, 0.18);
      treadGeo.translate(cx, floorY - rDrop * t - 0.01, cz + hd + rLen * t);
      rampParts.push(treadGeo);
    }
    const mergedRamp = safeMerge(rampParts);
    if (mergedRamp) {
      const rm = new THREE.Mesh(this.trackGeo(mergedRamp), opts.rampMat ?? this.mossStoneMat);
      rm.receiveShadow = true;
      g.add(rm);
    }

    const floorMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(hw * 2 - 0.06, 0.1, hd * 2 - 0.06)),
      opts.floorMat,
    );
    floorMesh.position.set(cx, floorY - 0.05, cz);
    floorMesh.receiveShadow = true;
    g.add(floorMesh);

    if (opts.runnerColor) {
      const runner = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(Math.min(2.4, doorW - 0.6), hd * 2 - 2.4)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: opts.runnerColor, roughness: 0.85 })),
      );
      runner.rotation.x = -Math.PI / 2;
      runner.position.set(cx, floorY + 0.015, cz + 0.6);
      runner.receiveShadow = true;
      g.add(runner);
    }

    // Walls (doorSide is 'south' for all 8 specs) merged into 1 wall mesh, 1 window mesh, 1 trim mesh
    const wallY = floorY + wallH * 0.5;
    const wallParts: THREE.BufferGeometry[] = [];
    const winParts: THREE.BufferGeometry[] = [];
    const trimParts: THREE.BufferGeometry[] = [];

    const wnGeo = new THREE.BoxGeometry(hw * 2, wallH, wt);
    wnGeo.translate(cx, wallY, cz - hd);
    wallParts.push(wnGeo);

    const winGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fff1d0',
        emissive: opts.windowColor,
        emissiveIntensity: 0.62,
        roughness: 0.62,
      }),
    );

    for (const sx of [-1, 1]) {
      const swGeo = new THREE.BoxGeometry(wt, wallH, hd * 2);
      swGeo.translate(cx + sx * hw, wallY, cz);
      wallParts.push(swGeo);

      const wpGeo = new THREE.BoxGeometry(wt + 0.14, Math.min(1.8, wallH * 0.42), Math.min(3.0, hd * 0.72));
      wpGeo.translate(cx + sx * hw, floorY + wallH * 0.54, cz + 0.2);
      winParts.push(wpGeo);
    }

    // Two South wall segments leaving doorW cleanly OPEN!
    const segW = Math.max(0.4, hw - doorW * 0.5);
    for (const sx of [-1, 1]) {
      const sgGeo = new THREE.BoxGeometry(segW, wallH, wt);
      sgGeo.translate(cx + sx * (doorW * 0.5 + segW * 0.5), wallY, cz + hd);
      wallParts.push(sgGeo);

      const jGeo = new THREE.BoxGeometry(0.24, doorH + 0.16, wt + 0.18);
      jGeo.translate(cx + sx * (doorW * 0.5 + 0.12), floorY + doorH * 0.5, cz + hd);
      trimParts.push(jGeo);
    }

    const transomH = Math.max(0.25, wallH - doorH);
    const trGeo = new THREE.BoxGeometry(doorW + 0.48, transomH, wt + 0.08);
    trGeo.translate(cx, floorY + doorH + transomH * 0.5, cz + hd);
    trimParts.push(trGeo);

    const mergedWalls = safeMerge(wallParts);
    if (mergedWalls) {
      const wm = new THREE.Mesh(this.trackGeo(mergedWalls), opts.wallMat);
      wm.castShadow = true;
      wm.receiveShadow = true;
      g.add(wm);
    }
    const mergedWins = safeMerge(winParts);
    if (mergedWins) g.add(new THREE.Mesh(this.trackGeo(mergedWins), winGlowMat));
    const mergedTrim = safeMerge(trimParts);
    if (mergedTrim) g.add(new THREE.Mesh(this.trackGeo(mergedTrim), opts.trimMat));

    if (!opts.skipFlatRoof) {
      const ceilSlab = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(hw * 2 + 0.6, 0.24, hd * 2 + 0.6)),
        this.darkWoodMat,
      );
      ceilSlab.position.set(cx, ceilY + 0.12, cz);
      g.add(ceilSlab);
    }

    // Warm ALWAYS-ON interior lantern(s) + exterior porch lanterns
    g.add(
      this.createHangingLantern(cx - Math.min(2.2, hw * 0.42), ceilY - 0.85, cz + 0.4, opts.lanternColor, 0.9, 0.48, true),
    );
    if (hw >= 5.0) {
      g.add(
        this.createHangingLantern(cx + Math.min(2.2, hw * 0.42), ceilY - 0.85, cz + 0.4, opts.lanternColor, 0.9, 0.48, true),
      );
    }
    g.add(this.createHangingLantern(cx - doorW * 0.65, floorY + Math.min(3.1, doorH), cz + hd + 0.95, opts.lanternColor, 0.78, 0.28));
    g.add(this.createHangingLantern(cx + doorW * 0.65, floorY + Math.min(3.1, doorH), cz + hd + 0.95, opts.lanternColor, 0.78, 0.28));

    // Dedicated always-lit interior PointLight
    const iLight = new THREE.PointLight(opts.lanternColor, 20, 18, 1.4);
    iLight.position.set(cx, floorY + Math.min(3.1, wallH * 0.7), cz + 0.2);
    this.root.add(iLight);
    this.keyPointLights.push({
      light: iLight,
      baseIntensity: 24,
      dayFloor: 0.85,
      kind: 'interior',
    });

    return g;
  }

  private addHipRoof(group: THREE.Group, spec: InteriorBuildingSpec, roofMat: THREE.Material, height = 2.3): void {
    const rw = spec.halfW * 2 + 3.4;
    const rd = spec.halfD * 2 + 3.2;
    const rg = this.trackGeo(new THREE.ConeGeometry(Math.max(rw, rd) * 0.7, height, 4));
    rg.rotateY(Math.PI / 4);
    rg.scale(rw / Math.max(rw, rd), 1, rd / Math.max(rw, rd));
    const mesh = new THREE.Mesh(rg, roofMat);
    mesh.position.set(spec.center.x, spec.ceilingY + height * 0.5 + 0.08, spec.center.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // ---------------------------------------------------------------------------
  // 3. The 3 Walkable Bridges (all curbs match 'low_parapet' jumpable colliders!)
  // ---------------------------------------------------------------------------

  private buildStoneArchBridge(spec: BridgeSpec): void {
    const cx = spec.center.x;
    const cz = spec.center.z;
    const halfLen = spec.length * 0.5;
    const halfW = spec.width * 0.5;
    const segs = 28;
    const g = new THREE.Group();
    g.name = spec.id;

    const mossParts: THREE.BufferGeometry[] = [];
    const curbParts: THREE.BufferGeometry[] = [];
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
      rz = 0,
    ) => {
      const box = new THREE.BoxGeometry(w, h, d);
      euler.set(0, 0, rz);
      quat.setFromEuler(euler);
      vPos.set(px, py, pz);
      m4.compose(vPos, quat, vScale);
      box.applyMatrix4(m4);
      arr.push(box);
    };

    const slabLen = spec.length / segs + 0.08;
    for (let i = 0; i < segs; i++) {
      const x0 = cx - halfLen + (i / segs) * spec.length;
      const x1 = cx - halfLen + ((i + 1) / segs) * spec.length;
      const xm = (x0 + x1) * 0.5;
      const y0 = getBridgeDeckHeight(x0, cz) ?? spec.deckBaseY;
      const y1 = getBridgeDeckHeight(x1, cz) ?? spec.deckBaseY;
      const ym = (y0 + y1) * 0.5;
      const pitch = Math.atan2(y1 - y0, spec.length / segs);
      pushBox(mossParts, slabLen, 0.48, spec.width, xm, ym - 0.24, cz, pitch);
      for (const sz of [-1, 1]) {
        // Low parapet curb (0.78m) visually matches jumpable 'low_parapet' collider!
        pushBox(curbParts, slabLen, 0.78, 0.42, xm, ym + 0.36, cz + sz * (halfW - 0.18), pitch);
      }
      if (Math.abs((xm - cx) / halfLen) > 0.44) {
        const depthH = ym + 2.6;
        pushBox(mossParts, slabLen, Math.max(0.5, depthH), spec.width - 0.2, xm, ym - depthH * 0.5 - 0.24, cz);
      }
    }
    for (const sz of [-1, 1]) {
      const arch = new THREE.TorusGeometry(7.2, 0.65, 8, 22, Math.PI);
      arch.translate(cx, -3.0, cz + sz * (halfW - 0.55));
      mossParts.push(arch);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = cx + sx * (halfLen - 0.6);
        const pz = cz + sz * (halfW - 0.22);
        const py = getBridgeDeckHeight(px, pz) ?? spec.deckBaseY;
        pushBox(mossParts, 0.58, 1.75, 0.58, px, py + 0.88, pz);
        g.add(this.createHangingLantern(px, py + 1.48, pz + sz * 0.24, '#ffa64a', 0.68, 0.16));
      }
    }

    const mm = safeMerge(mossParts);
    if (mm) {
      const mesh = new THREE.Mesh(this.trackGeo(mm), this.mossStoneMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    const mc = safeMerge(curbParts);
    if (mc) {
      const mesh = new THREE.Mesh(this.trackGeo(mc), this.stoneMat);
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    this.root.add(g);
  }

  /** Iconic covered Japanese/Vietnamese tile-roofed Chùa Cầu Hội An! */
  private buildCoveredHoiAnBridge(spec: BridgeSpec): void {
    const cx = spec.center.x;
    const cz = spec.center.z;
    const halfLen = spec.length * 0.5;
    const halfW = spec.width * 0.5;
    const segs = 26;
    const g = new THREE.Group();
    g.name = spec.id;

    const stoneParts: THREE.BufferGeometry[] = [];
    const timberParts: THREE.BufferGeometry[] = [];
    const redParts: THREE.BufferGeometry[] = [];
    const roofParts: THREE.BufferGeometry[] = [];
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
      rz = 0,
    ) => {
      const b = new THREE.BoxGeometry(w, h, d);
      euler.set(0, 0, rz);
      quat.setFromEuler(euler);
      vPos.set(px, py, pz);
      m4.compose(vPos, quat, vScale);
      b.applyMatrix4(m4);
      arr.push(b);
    };

    const slabLen = spec.length / segs + 0.08;
    for (let i = 0; i < segs; i++) {
      const x0 = cx - halfLen + (i / segs) * spec.length;
      const x1 = cx - halfLen + ((i + 1) / segs) * spec.length;
      const xm = (x0 + x1) * 0.5;
      const y0 = getBridgeDeckHeight(x0, cz) ?? spec.deckBaseY;
      const y1 = getBridgeDeckHeight(x1, cz) ?? spec.deckBaseY;
      const ym = (y0 + y1) * 0.5;
      const pitch = Math.atan2(y1 - y0, spec.length / segs);

      // Deck & low timber/red railing matching jumpable 'low_parapet'
      pushBox(timberParts, slabLen, 0.42, spec.width, xm, ym - 0.21, cz, pitch);
      for (const sz of [-1, 1]) {
        pushBox(redParts, slabLen, 0.72, 0.34, xm, ym + 0.36, cz + sz * (halfW - 0.16), pitch);
      }
      // Pitched yin-yang roof ribs spanning overhead cleanly (clear > 3.6m headroom!)
      for (const sz of [-1, 1]) {
        const slope = new THREE.BoxGeometry(slabLen + 0.1, 0.24, halfW + 1.15);
        euler.set(sz * 0.44, 0, pitch);
        quat.setFromEuler(euler);
        vPos.set(xm, ym + 4.35, cz + sz * (halfW * 0.5 + 0.3));
        m4.compose(vPos, quat, vScale);
        slope.applyMatrix4(m4);
        roofParts.push(slope);
      }
      // Decorative ridge cap
      pushBox(stoneParts, slabLen, 0.32, 0.48, xm, ym + 5.15, cz, pitch);

      // Stone abutment piers under both ends
      if (Math.abs((xm - cx) / halfLen) > 0.55) {
        const h = ym + 2.8;
        pushBox(stoneParts, slabLen, Math.max(0.8, h), spec.width + 0.3, xm, ym - h * 0.5 - 0.2, cz);
      }
    }

    // Red-lacquered wooden support pillars + hanging lanterns along both eaves!
    for (let i = 0; i <= 6; i++) {
      const lx = -halfLen + 1.6 + (i / 6) * (spec.length - 3.2);
      const px = cx + lx;
      const py = getBridgeDeckHeight(px, cz) ?? spec.deckBaseY;
      for (const sz of [-1, 1]) {
        const pillar = new THREE.CylinderGeometry(0.16, 0.19, 3.8, 7);
        pillar.translate(px, py + 1.9, cz + sz * (halfW - 0.22));
        redParts.push(pillar);
        g.add(
          this.createHangingLantern(
            px,
            py + 3.1,
            cz + sz * (halfW + 0.55),
            i % 2 === 0 ? '#ff6442' : '#ffbd48',
            0.78,
            0.35,
            true,
          ),
        );
      }
    }

    // Iconic central shrine gable tower rising gently above the covered bridge
    const centerY = getBridgeDeckHeight(cx, cz) ?? (spec.deckBaseY + spec.archHeight);
    const towerRoof = new THREE.ConeGeometry(4.2, 2.2, 4);
    towerRoof.rotateY(Math.PI / 4);
    towerRoof.scale(1.15, 1.0, 1.05);
    towerRoof.translate(cx, centerY + 6.4, cz);
    roofParts.push(towerRoof);

    const mStone = safeMerge(stoneParts);
    if (mStone) {
      const m = new THREE.Mesh(this.trackGeo(mStone), this.mossStoneMat);
      m.receiveShadow = true;
      g.add(m);
    }
    const mTimber = safeMerge(timberParts);
    if (mTimber) {
      const m = new THREE.Mesh(this.trackGeo(mTimber), this.darkWoodMat);
      m.receiveShadow = true;
      g.add(m);
    }
    const mRed = safeMerge(redParts);
    if (mRed) {
      const m = new THREE.Mesh(this.trackGeo(mRed), this.redLacquerMat);
      m.castShadow = true;
      g.add(m);
    }
    const mRoof = safeMerge(roofParts);
    if (mRoof) {
      const m = new THREE.Mesh(this.trackGeo(mRoof), this.roofMat);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    this.root.add(g);
  }

  private buildWoodenSouthernBridge(spec: BridgeSpec): void {
    const cx = spec.center.x;
    const cz = spec.center.z;
    const halfLen = spec.length * 0.5;
    const halfW = spec.width * 0.5;
    const segs = 24;
    const g = new THREE.Group();
    g.name = spec.id;

    const woodParts: THREE.BufferGeometry[] = [];
    const bambooParts: THREE.BufferGeometry[] = [];
    const m4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const vPos = new THREE.Vector3();
    const vScale = new THREE.Vector3(1, 1, 1);

    const slabLen = spec.length / segs + 0.08;
    for (let i = 0; i < segs; i++) {
      const x0 = cx - halfLen + (i / segs) * spec.length;
      const x1 = cx - halfLen + ((i + 1) / segs) * spec.length;
      const xm = (x0 + x1) * 0.5;
      const y0 = getBridgeDeckHeight(x0, cz) ?? spec.deckBaseY;
      const y1 = getBridgeDeckHeight(x1, cz) ?? spec.deckBaseY;
      const ym = (y0 + y1) * 0.5;
      const pitch = Math.atan2(y1 - y0, spec.length / segs);

      const plank = new THREE.BoxGeometry(slabLen, 0.34, spec.width);
      euler.set(0, 0, pitch);
      quat.setFromEuler(euler);
      vPos.set(xm, ym - 0.17, cz);
      m4.compose(vPos, quat, vScale);
      plank.applyMatrix4(m4);
      woodParts.push(plank);

      for (const sz of [-1, 1]) {
        const rail = new THREE.BoxGeometry(slabLen, 0.14, 0.18);
        vPos.set(xm, ym + 0.72, cz + sz * (halfW - 0.18));
        m4.compose(vPos, quat, vScale);
        rail.applyMatrix4(m4);
        bambooParts.push(rail);
      }
    }

    // Timber pilings driving cleanly into river bed + oil lanterns at bridge ends
    for (let i = 0; i <= 5; i++) {
      const px = cx - halfLen + 2.0 + (i / 5) * (spec.length - 4.0);
      const py = getBridgeDeckHeight(px, cz) ?? spec.deckBaseY;
      for (const sz of [-1, 1]) {
        const pile = new THREE.CylinderGeometry(0.18, 0.22, py + 3.2, 6);
        pile.translate(px, (py - 2.8) * 0.5, cz + sz * (halfW - 0.32));
        woodParts.push(pile);
        const post = new THREE.CylinderGeometry(0.08, 0.09, 0.9, 6);
        post.translate(px, py + 0.45, cz + sz * (halfW - 0.18));
        bambooParts.push(post);
      }
      if (i === 0 || i === 5) {
        g.add(this.createHangingLantern(px, py + 1.35, cz + halfW - 0.18, '#ffbe52', 0.68, 0.18));
        g.add(this.createHangingLantern(px, py + 1.35, cz - halfW + 0.18, '#ffbe52', 0.68, 0.18));
      }
    }

    const mw = safeMerge(woodParts);
    if (mw) {
      const m = new THREE.Mesh(this.trackGeo(mw), this.woodMat);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    const mb = safeMerge(bambooParts);
    if (mb) g.add(new THREE.Mesh(this.trackGeo(mb), this.bambooMat));
    this.root.add(g);
  }

  // ---------------------------------------------------------------------------
  // 4. 3 Wharves & Boats (Bến Đò Chiều, Sông Hương, Vịnh Biển Ngọc)
  // ---------------------------------------------------------------------------

  private buildWoodenPier(spec: {
    basePos: Vec3;
    tipPos: Vec3;
    width: number;
    deckY: number;
  }): THREE.Group {
    const ax = spec.basePos.x;
    const az = spec.basePos.z;
    const bx = spec.tipPos.x;
    const bz = spec.tipPos.z;
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const len = Math.hypot(bx - ax, bz - az);
    const angle = Math.atan2(bz - az, bx - ax);

    const pier = new THREE.Group();
    pier.position.set(mx, spec.deckY, mz);
    pier.rotation.y = -angle;

    const deck = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(len + 0.8, 0.28, spec.width)),
      this.woodMat,
    );
    deck.position.y = -0.14;
    deck.receiveShadow = true;
    deck.castShadow = true;
    pier.add(deck);

    const pilingCount = Math.max(4, Math.floor(len / 5));
    const pilingParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= pilingCount; i++) {
      const lx = -len * 0.48 + (i / pilingCount) * (len * 0.96);
      for (const sz of [-1, 1]) {
        const pg = new THREE.CylinderGeometry(0.18, 0.22, 5.2, 7);
        pg.translate(lx, -2.35, sz * (spec.width * 0.46));
        pilingParts.push(pg);
        const bg = new THREE.CylinderGeometry(0.17, 0.19, 0.65, 7);
        bg.translate(lx, 0.3, sz * (spec.width * 0.46));
        pilingParts.push(bg);
      }
    }
    const mergedPilings = safeMerge(pilingParts);
    if (mergedPilings) {
      pier.add(new THREE.Mesh(this.trackGeo(mergedPilings), this.darkWoodMat));
    }
    return pier;
  }

  private createSampanBoat(lanternColor = '#ffae4e'): THREE.Group {
    const boat = new THREE.Group();
    const hullGeo = this.trackGeo(new THREE.CylinderGeometry(0.75, 0.55, 4.4, 8, 1, false, 0, Math.PI));
    hullGeo.rotateZ(Math.PI / 2);
    hullGeo.rotateX(Math.PI);
    const hull = new THREE.Mesh(hullGeo, this.woodMat);
    hull.scale.set(1.0, 0.62, 1.0);
    hull.position.y = 0.28;
    hull.castShadow = false;
    boat.add(hull);

    const hoodGeo = this.trackGeo(new THREE.CylinderGeometry(0.78, 0.78, 1.7, 10, 1, true, 0, Math.PI));
    hoodGeo.rotateZ(Math.PI / 2);
    const hood = new THREE.Mesh(hoodGeo, this.thatchMat);
    hood.position.set(0, 0.35, 0);
    boat.add(hood);

    boat.add(this.createHangingLantern(1.9, 0.85, 0, lanternColor, 0.45, 0.1));
    return boat;
  }

  private createSailboat(): THREE.Group {
    const boat = new THREE.Group();
    const hullGeo = this.trackGeo(new THREE.CylinderGeometry(1.15, 0.75, 6.8, 9, 1, false, 0, Math.PI));
    hullGeo.rotateZ(Math.PI / 2);
    hullGeo.rotateX(Math.PI);
    const hull = new THREE.Mesh(hullGeo, this.darkWoodMat);
    hull.scale.set(1.0, 0.65, 1.0);
    hull.position.y = 0.32;
    boat.add(hull);

    const mast = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 7.2, 6)), this.woodMat);
    mast.position.set(0.2, 3.8, 0);
    boat.add(mast);

    const sailMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f2e0b6',
        roughness: 0.88,
        side: THREE.DoubleSide,
      }),
    );
    const sail = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(3.8, 5.2, 4, 4)), sailMat);
    sail.position.set(0.95, 4.1, 0);
    sail.rotation.y = Math.PI * 0.42;
    boat.add(sail);
    boat.add(this.createHangingLantern(-2.8, 1.0, 0, '#ffae4e', 0.55, 0.12));
    return boat;
  }

  private buildWharfLandmark(): void {
    const group = new THREE.Group();
    group.name = 'ben_do_chieu';
    group.add(this.buildWoodenPier(WHARF_SPEC));

    for (const lp of WHARF_LANTERN_POSITIONS) {
      const postGroup = new THREE.Group();
      const baseY = getWalkableHeight(lp.position.x, lp.position.z);
      postGroup.position.set(lp.position.x, baseY, lp.position.z);

      const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 2.35, 6)), this.darkWoodMat);
      post.position.y = 1.18;
      postGroup.add(post);
      const arm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.6, 0.08, 0.08)), this.darkWoodMat);
      arm.position.set(0.24, 2.24, 0);
      postGroup.add(arm);

      const shadeMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: '#b89474', emissive: '#ff9638', emissiveIntensity: 0.0, roughness: 0.62 }),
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

    const hut = this.createVietnameseHouse(4.8, 3.8, 2.35, { thatch: true, lanternColor: '#ff9248' });
    this.placeOnTerrain(hut, 124, -319, -Math.PI * 0.48);

    const boatCoords: Array<[number, number, number]> = [
      [81, -308, 0.25],
      [78, -320, -0.35],
      [83, -327, 0.55],
    ];
    for (let i = 0; i < boatCoords.length; i++) {
      const [bxPos, bzPos, yaw] = boatCoords[i];
      const boat = this.createSampanBoat();
      boat.position.set(bxPos, WATER_LEVEL + 0.08, bzPos);
      boat.rotation.y = yaw;
      group.add(boat);
      this.boats.push({ group: boat, baseY: 0.08, baseRotZ: 0, baseRotX: 0, phase: i * 1.9, followsWaterLevel: true });
    }
    this.root.add(group);
  }

  private buildHuongWharfLandmark(): void {
    const group = new THREE.Group();
    group.name = 'song_huong_ben_thuyen';
    group.add(this.buildWoodenPier(HUONG_WHARF_SPEC));

    // Royal purple & gold lanterns welcoming visitors to Bến Thuyền Sông Hương
    group.add(this.createHangingLantern(62, 4.1, 82.8, '#c084fc', 0.85, 0.35, true));
    group.add(this.createHangingLantern(62, 4.1, 87.2, '#facc15', 0.85, 0.35, true));
    group.add(this.createHangingLantern(74, 4.1, 82.8, '#a855f7', 0.85, 0.35, true));
    group.add(this.createHangingLantern(74, 4.1, 87.2, '#fbbf24', 0.85, 0.35, true));

    for (const [lx, lz] of [[62, 82.8], [62, 87.2], [74, 82.8], [74, 87.2]]) {
      const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 2.5, 6)), this.redLacquerMat);
      post.position.set(lx, 3.25, lz);
      group.add(post);
    }

    // Ornate Dragon-Prow Royal Boat (Thuyền Rồng Sông Hương)
    const dragonBoat = new THREE.Group();
    const hull = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(7.2, 0.65, 2.2)),
      this.redLacquerMat,
    );
    hull.position.y = 0.25;
    dragonBoat.add(hull);
    const prow = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.55, 1.8, 6)), this.goldMat);
    prow.rotation.z = -Math.PI * 0.36;
    prow.position.set(4.1, 1.05, 0);
    dragonBoat.add(prow);
    const canopy = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(2.6, 1.25, 4)), this.goldMat);
    canopy.rotation.y = Math.PI / 4;
    canopy.scale.set(1.4, 0.8, 0.75);
    canopy.position.set(-0.2, 2.05, 0);
    dragonBoat.add(canopy);
    dragonBoat.add(this.createHangingLantern(3.4, 1.6, 0, '#c084fc', 0.75, 0.2, true));
    dragonBoat.add(this.createHangingLantern(-3.4, 1.4, 0, '#fbbf24', 0.7, 0.2, true));
    dragonBoat.position.set(82, WATER_LEVEL + 0.08, 88);
    dragonBoat.rotation.y = Math.PI * 0.45;
    group.add(dragonBoat);
    this.boats.push({ group: dragonBoat, baseY: 0.08, baseRotZ: 0, baseRotX: 0, phase: 2.4, followsWaterLevel: true });

    this.root.add(group);
  }

  private buildCoastBayLandmark(): void {
    const group = new THREE.Group();
    group.name = 'vinh_bien_ngoc';
    group.add(this.buildWoodenPier(COAST_PIER_SPEC));

    // Coastal pier bollards & glowing turquoise/amber sea lanterns
    for (const lz of [394, 412, 430]) {
      for (const sx of [-2.5, 2.5]) {
        const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 2.2, 6)), this.darkWoodMat);
        post.position.set(40 + sx, 3.25, lz);
        group.add(post);
        group.add(this.createHangingLantern(40 + sx, 4.15, lz, lz === 430 ? '#38bdf8' : '#ffb84d', 0.78, 0.22, lz === 430));
      }
    }

    // Beach thatch umbrellas & fishing baskets along golden sand
    const beachSpots: Array<[number, number]> = [[20, 382], [58, 381], [74, 378]];
    for (const [bx, bz] of beachSpots) {
      const umb = new THREE.Group();
      const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 2.8, 6)), this.bambooMat);
      pole.position.y = 1.4;
      const cap = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(2.1, 0.85, 10)), this.thatchMat);
      cap.position.y = 2.75;
      umb.add(pole, cap);
      this.placeOnTerrain(umb, bx, bz, 0);
    }

    // 3 Moored Wooden Sailboats in Vịnh Biển Ngọc
    const sailCoords: Array<[number, number, number]> = [
      [25, 424, -0.3],
      [56, 430, 0.45],
      [42, 466, 1.15],
    ];
    sailCoords.forEach(([sx, sz, yaw], i) => {
      const sb = this.createSailboat();
      sb.position.set(sx, WATER_LEVEL + 0.08, sz);
      sb.rotation.y = yaw;
      group.add(sb);
      this.boats.push({ group: sb, baseY: 0.08, baseRotZ: 0, baseRotX: 0, phase: i * 1.6, followsWaterLevel: true });
    });

    this.root.add(group);
  }

  // ---------------------------------------------------------------------------
  // 5. Miền Bắc Landmarks & Interiors
  // ---------------------------------------------------------------------------

  private buildVillageLandmark(): void {
    const houseNW = this.createVietnameseHouse(6.2, 4.6, 2.7, { lanternColor: '#ff9645' });
    this.placeOnTerrain(houseNW, -19, -252, Math.PI * 0.42);
    const weaverHouse = this.createVietnameseHouse(5.8, 4.4, 2.65, { lanternColor: '#ff7a5e' });
    this.placeOnTerrain(weaverHouse, -17, -222, Math.PI * 0.78);
    const houseSE = this.createVietnameseHouse(5.8, 4.4, 2.65, { lanternColor: '#ffc25c' });
    this.placeOnTerrain(houseSE, 18, -226, -Math.PI * 0.62);

    // Walk-In Interior #3: Quán Trà Bác Năm (TEA_HOUSE_INTERIOR_SPEC at (16, -248))
    const spec = TEA_HOUSE_INTERIOR_SPEC;
    const teaHouse = this.buildInteriorShell(spec, {
      wallMat: this.plasterMat,
      floorMat: this.woodMat,
      trimMat: this.darkWoodMat,
      windowColor: '#ffbc6b',
      lanternColor: '#ffa84a',
      rampMat: this.woodMat,
    });
    this.addHipRoof(teaHouse, spec, this.roofMat, 2.2);

    // Tea counter, teapot, cups & hearth matching interior_teahouse_counter
    const counter = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.2, 0.85, 0.95)), this.darkWoodMat);
    counter.position.set(spec.center.x, spec.floorY + 0.42, spec.center.z - spec.halfD + 1.0);
    teaHouse.add(counter);
    const pot = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.18, 9, 7)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#c87e52', roughness: 0.42 })),
    );
    pot.position.set(spec.center.x - 0.5, spec.floorY + 0.98, spec.center.z - spec.halfD + 1.0);
    teaHouse.add(pot);
    for (const ox of [0.1, 0.35, 0.6]) {
      const cup = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.05, 0.09, 7)), this.plasterMat);
      cup.position.set(spec.center.x + ox, spec.floorY + 0.9, spec.center.z - spec.halfD + 1.02);
      teaHouse.add(cup);
    }
    // Village tea brazier at COOK_POSITIONS[1]
    const brazier = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.36, 0.32, 0.55, 10)), this.bronzeMat);
    brazier.position.set(COOK_POSITIONS[1].position.x, spec.floorY + 0.28, COOK_POSITIONS[1].position.z);
    teaHouse.add(brazier);
    this.root.add(teaHouse);

    // Village Dice Table (Sới Bầu Cua Sân Làng) at MINIGAME_POSITIONS[1]
    const diceTable = new THREE.Group();
    const dTop = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.5, 0.14, 1.1)), this.redLacquerMat);
    dTop.position.y = 0.62;
    const dLeg = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.9, 0.58, 0.7)), this.darkWoodMat);
    dLeg.position.y = 0.29;
    diceTable.add(dTop, dLeg);
    this.placeOnTerrain(diceTable, MINIGAME_POSITIONS[1].position.x, MINIGAME_POSITIONS[1].position.z, 0.35);

    // Ancient Banyan Tree (11, -237)
    const banyan = new THREE.Group();
    const trunk = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.15, 1.95, 5.4, 10)), this.darkWoodMat);
    trunk.position.y = 2.5;
    trunk.castShadow = true;
    banyan.add(trunk);
    const leafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#4f8141', roughness: 0.9 }));
    const crownParts: THREE.BufferGeometry[] = [];
    for (const [px, py, pz, sx, sy, sz] of [
      [0, 6.2, 0, 4.6, 2.5, 4.6],
      [-2.8, 5.4, 1.4, 2.9, 1.9, 2.9],
      [2.6, 5.6, -1.6, 3.1, 2.0, 2.8],
    ]) {
      const cg = new THREE.IcosahedronGeometry(1, 1);
      cg.scale(sx, sy, sz);
      cg.translate(px, py, pz);
      crownParts.push(cg);
    }
    const mc = safeMerge(crownParts);
    if (mc) banyan.add(new THREE.Mesh(this.trackGeo(mc), leafMat));
    banyan.add(this.createHangingLantern(-2.9, 3.7, 1.3, '#ff9840', 0.95, 0.8));
    banyan.add(this.createHangingLantern(2.5, 3.6, 1.6, '#ffbd4f', 0.9, 0.9));
    this.placeOnTerrain(banyan, 11, -237, 0);

    // Ancient Stone Well at WELL_POSITION (-6, -248)
    const well = new THREE.Group();
    const wellRing = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.25, 1.35, 0.95, 14)), this.mossStoneMat);
    wellRing.position.y = 0.45;
    well.add(wellRing);
    const wellWater = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(1.02, 14)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#2e7d82', roughness: 0.2 })),
    );
    wellWater.rotation.x = -Math.PI / 2;
    wellWater.position.y = 0.78;
    well.add(wellWater);
    const wellRoof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(1.85, 0.95, 4)), this.roofMat);
    wellRoof.rotation.y = Math.PI / 4;
    wellRoof.position.y = 2.95;
    well.add(wellRoof);
    for (const sx of [-1.08, 1.08]) {
      const wp = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 2.5, 6)), this.darkWoodMat);
      wp.position.set(sx, 1.65, 0);
      well.add(wp);
    }
    this.placeOnTerrain(well, WELL_POSITION.x, WELL_POSITION.z, 0.25);

    this.placeOnTerrain(this.createStoneLantern('#ffaa4c'), 7, -242, 0);
    this.placeOnTerrain(this.createStoneLantern('#ffb858'), -9, -238, 0);
  }

  /** Walk-In Interior #4: Đình Làng Cổ Bắc Bộ + Xin Xăm + Animated Village Swing (Đánh Đu)! */
  private buildDinhLangLandmark(): void {
    const spec = DINH_LANG_INTERIOR_SPEC;
    const g = this.buildInteriorShell(spec, {
      wallMat: this.plasterMat,
      floorMat: this.darkWoodMat,
      trimMat: this.redLacquerMat,
      windowColor: '#ffb85a',
      lanternColor: '#ff7043',
      runnerColor: '#992a22',
    });
    // Grand double curved tiled communal house roof
    this.addHipRoof(g, spec, this.roofMat, 2.75);
    const ridge = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.5, 0.35, 0.42)), this.goldMat);
    ridge.position.set(spec.center.x, spec.ceilingY + 2.7, spec.center.z);
    g.add(ridge);

    // Red-gold ancestral altar matching interior_dinh_altar
    const altar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.2, 1.25, 1.2)), this.redLacquerMat);
    altar.position.set(spec.center.x, spec.floorY + 0.62, spec.center.z - spec.halfD + 1.2);
    g.add(altar);
    const trim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.32, 0.14, 1.28)), this.goldMat);
    trim.position.set(spec.center.x, spec.floorY + 1.25, spec.center.z - spec.halfD + 1.2);
    g.add(trim);

    // Xin Xăm cylinder stand at FORTUNE_POSITIONS[0]
    const fPos = FORTUNE_POSITIONS[0].position;
    const xam = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.16, 0.15, 0.52, 10)), this.bambooMat);
    xam.position.set(fPos.x, spec.floorY + 1.52, fPos.z);
    g.add(xam);

    // Village courtyard banyan (-68, -257)
    const banyan = new THREE.Group();
    const bt = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.2, 2.0, 5.2, 9)), this.darkWoodMat);
    bt.position.y = 2.5;
    const bc = new THREE.Mesh(
      this.trackGeo(new THREE.IcosahedronGeometry(4.2, 1)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#477a3f', roughness: 0.9 })),
    );
    bc.scale.set(1.1, 0.65, 1.1);
    bc.position.y = 6.0;
    banyan.add(bt, bc);
    this.placeOnTerrain(banyan, -68, -257, 0);

    // Animated Traditional Village Swing (Cây Đu Sân Đình) at MINIGAME_POSITIONS[2] (-44, -261)
    const swing = new THREE.Group();
    const swMat = this.bambooMat;
    for (const sx of [-1.4, 1.4]) {
      const legA = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.1, 0.13, 5.4, 6)), swMat);
      legA.position.set(sx, 2.45, -1.0);
      legA.rotation.x = 0.24;
      const legB = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.1, 0.13, 5.4, 6)), swMat);
      legB.position.set(sx, 2.45, 1.0);
      legB.rotation.x = -0.24;
      swing.add(legA, legB);
    }
    const topBar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 3.8, 6)), swMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.y = 4.9;
    swing.add(topBar);

    this.swingPivot = new THREE.Group();
    this.swingPivot.position.set(0, 4.9, 0);
    for (const rx of [-0.45, 0.45]) {
      const rope = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 3.7, 5)), this.thatchMat);
      rope.position.set(rx, -1.85, 0);
      this.swingPivot.add(rope);
    }
    const board = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.15, 0.12, 0.42)), this.woodMat);
    board.position.set(0, -3.7, 0);
    this.swingPivot.add(board);
    swing.add(this.swingPivot);
    this.placeOnTerrain(swing, MINIGAME_POSITIONS[2].position.x, MINIGAME_POSITIONS[2].position.z, 0.2);

    this.root.add(g);
  }

  private buildMarketLandmark(): void {
    const market = new THREE.Group();
    market.name = 'cho_phien';

    const stallConfigs = [
      { x: 161, z: -197, w: 5.2, d: 3.0, yaw: -0.3, tex: this.textures.awningRed },
      { x: 162, z: -185, w: 5.2, d: 3.0, yaw: 0.25, tex: this.textures.awningIndigo },
      { x: 147, z: -203, w: 5.6, d: 3.0, yaw: 0.08, tex: this.textures.awningSaffron },
      { x: 141, z: -178, w: 5.2, d: 2.8, yaw: 0.12, tex: this.textures.awningJade },
    ];
    for (const sc of stallConfigs) {
      const sg = new THREE.Group();
      const frame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(sc.w * 0.9, 0.85, sc.d * 0.5)), this.woodMat);
      frame.position.y = 0.42;
      sg.add(frame);
      const awning = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(sc.w + 0.7, sc.d + 1.0)),
        this.trackMat(new THREE.MeshStandardMaterial({ map: sc.tex, roughness: 0.82, side: THREE.DoubleSide })),
      );
      awning.rotation.x = -Math.PI * 0.44;
      awning.position.set(0, 2.75, 0.15);
      sg.add(awning);
      sg.add(this.createHangingLantern(-sc.w * 0.4, 2.35, sc.d * 0.5, '#ff8e3c', 0.65, 0.2));
      sg.add(this.createHangingLantern(sc.w * 0.4, 2.35, sc.d * 0.5, '#ffc14e', 0.65, 0.2));
      this.placeOnTerrain(sg, sc.x, sc.z, sc.yaw);
    }

    // Interactive Giant Festival Drum at DRUM_POSITION (150, -190)
    const drumStand = new THREE.Group();
    const basePlinth = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.35, 1.5, 0.32, 12)), this.mossStoneMat);
    basePlinth.position.y = 0.16;
    drumStand.add(basePlinth);
    for (const sx of [-0.95, 0.95]) {
      const leg = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 1.45, 0.85)), this.redLacquerMat);
      leg.position.set(sx, 0.95, 0);
      drumStand.add(leg);
    }
    this.drumBodyGroup = new THREE.Group();
    this.drumBodyGroup.position.set(0, 1.55, 0);
    const drumShell = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.76, 0.76, 1.15, 18)), this.redLacquerMat);
    drumShell.rotation.z = Math.PI / 2;
    this.drumBodyGroup.add(drumShell);
    const drumHeadMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f3dfb6', roughness: 0.72 }));
    for (const sx of [-0.58, 0.58]) {
      const head = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(0.72, 18)), drumHeadMat);
      head.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      head.position.x = sx;
      this.drumBodyGroup.add(head);
    }
    drumStand.add(this.drumBodyGroup);
    this.placeOnTerrain(drumStand, DRUM_POSITION.x, DRUM_POSITION.z, 0.65);

    this.root.add(market);
  }

  /** Làng Gốm Bát Tràng (240, -250): brick kiln, smoking chimney & cobalt ceramic jars! */
  private buildBatTrangLandmark(): void {
    const group = new THREE.Group();
    group.name = 'lang_gom_bat_trang';

    // Domed brick pottery kiln (lò bầu) matching col_bat_trang_kiln (252, -246)
    const kiln = new THREE.Group();
    const body = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(2.6, 3.4, 3.6, 12)), this.chamBrickMat);
    body.position.y = 1.8;
    body.castShadow = true;
    const dome = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(2.6, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)), this.chamBrickMat);
    dome.position.y = 3.5;
    const chimney = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.55, 0.78, 4.2, 8)), this.chamBrickMat);
    chimney.position.set(1.2, 5.4, -0.8);
    kiln.add(body, dome, chimney);
    this.placeOnTerrain(kiln, 252, -246, -0.4);

    // Kiln smoke puffs
    const kOrigin = new THREE.Vector3(253.2, getTerrainHeight(252, -246) + 7.6, -246.8);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(
        this.trackMat(
          new THREE.SpriteMaterial({
            map: this.textures.smokeSprite,
            color: '#dedad2',
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
          }),
        ),
      );
      sp.position.copy(kOrigin);
      this.root.add(sp);
      this.smokePuffs.push({
        sprite: sp,
        origin: kOrigin.clone(),
        age: i * 0.7,
        life: 4.5,
        driftX: 0.35,
        driftZ: -0.25,
        maxScale: 2.2,
        baseOpacity: 0.28,
      });
    }

    // Drying shelves & rows of cobalt-blue Bát Tràng ceramic jars + raw terracotta pots
    const clayMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b8623c', roughness: 0.72 }));
    const jarGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.24, 0.85, 10));
    const potParts: THREE.BufferGeometry[] = [];
    const cobaltParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) {
      const px = 234 + (i % 5) * 1.45;
      const pz = -252 + Math.floor(i / 5) * 2.2;
      const j = jarGeo.clone();
      j.scale(0.95 + (i % 3) * 0.14, 0.85 + (i % 2) * 0.35, 0.95 + (i % 3) * 0.14);
      j.translate(px, getTerrainHeight(px, pz) + 0.42, pz);
      (i % 2 === 0 ? cobaltParts : potParts).push(j);
    }
    const mc = safeMerge(cobaltParts);
    if (mc) group.add(new THREE.Mesh(this.trackGeo(mc), this.cobaltMat));
    const mp = safeMerge(potParts);
    if (mp) group.add(new THREE.Mesh(this.trackGeo(mp), clayMat));

    const house = this.createVietnameseHouse(5.8, 4.4, 2.6, { openFront: true, lanternColor: '#60a5fa' });
    this.placeOnTerrain(house, 240, -261, 0.15);
    this.root.add(group);
  }

  private buildRiceTerraceLandmark(): void {
    const hut = this.createVietnameseHouse(4.6, 3.8, 2.5, { thatch: true, openFront: true, lanternColor: '#ffc957' });
    this.placeOnTerrain(hut, -152, -178, 0.58);

    const rng = seeded(2044);
    const stalkGeo = this.trackGeo(new THREE.ConeGeometry(0.28, 0.92, 5));
    stalkGeo.translate(0, 0.44, 0);
    const stalkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e2bd38', roughness: 0.9 }));
    const maxStalks = 1100;
    const mesh = new THREE.InstancedMesh(stalkGeo, stalkMat, maxStalks);
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();
    let count = 0;

    for (const ringR of [16, 20, 24, 28, 32, 36, 40, 44, 48, 52]) {
      const steps = Math.floor(ringR * 3.0);
      for (let s = 0; s < steps && count < maxStalks; s++) {
        const ang = (s / steps) * Math.PI * 2 + (rng() - 0.5) * 0.08;
        const rad = ringR + (rng() - 0.5) * 1.5;
        const x = -140 + Math.cos(ang) * rad;
        const z = -185 + Math.sin(ang) * rad;
        if (getRoadDistance(x, z) < 3.6) continue;
        if (this.collisionWorld.isPointBlocked(x, z, 0.8)) continue;
        const y = getTerrainHeight(x, z);
        if (1 - getTerrainNormal(x, z).y > 0.34) continue;
        dummy.position.set(x, y - 0.05, z);
        dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
        dummy.scale.set(1.0 + rng() * 0.5, 0.85 + rng() * 0.48, 1.0 + rng() * 0.5);
        dummy.updateMatrix();
        mesh.setMatrixAt(count, dummy.matrix);
        cTmp.setHSL(0.12 + rng() * 0.03, 0.62 + rng() * 0.16, 0.52 + rng() * 0.16);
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

  private buildBambooLandmark(): void {
    const shrine = this.createVietnameseHouse(4.6, 4.0, 2.5, { thatch: true, lanternColor: '#8ee6a8' });
    this.placeOnTerrain(shrine, -192, -312, Math.PI * 0.28);
    for (const [lx, lz] of [[-162, -298], [-174, -304], [-186, -308]]) {
      this.placeOnTerrain(this.createStoneLantern('#b6f0c0'), lx, lz, 0);
    }

    const rng = seeded(3091);
    const culmParts: THREE.BufferGeometry[] = [];
    for (const [ox, oz, hs] of [[0, 0, 1.0], [0.36, 0.22, 0.92], [-0.32, 0.26, 0.88], [0.08, -0.34, 0.96]]) {
      const c = new THREE.CylinderGeometry(0.11, 0.16, 10.6 * hs, 6);
      c.translate(ox, 5.3 * hs, oz);
      culmParts.push(c);
    }
    const clumpGeo = this.trackGeo(safeMerge(culmParts) ?? new THREE.CylinderGeometry(0.25, 0.35, 10.5, 6));
    const leafGeo = this.trackGeo(new THREE.IcosahedronGeometry(2.3, 0));
    leafGeo.scale(1.25, 0.56, 1.25);
    const leafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#4f8242', roughness: 0.88 }));

    const maxClumps = 84;
    const culms = new THREE.InstancedMesh(clumpGeo, this.bambooMat, maxClumps);
    const canopies = new THREE.InstancedMesh(leafGeo, leafMat, maxClumps);
    culms.castShadow = false;
    culms.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();
    let count = 0;

    for (let i = 0; i < 750 && count < maxClumps; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = 10 + rng() * 44;
      const x = -180 + Math.cos(ang) * rad;
      const z = -305 + Math.sin(ang) * rad;
      if (!this.isSpotSafeForObstacle(x, z, 1.8)) continue;
      if (getRoadDistance(x, z) < 4.5) continue;
      const y = getTerrainHeight(x, z);
      const hScale = 0.78 + rng() * 0.55;
      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(1, hScale, 1);
      dummy.updateMatrix();
      culms.setMatrixAt(count, dummy.matrix);
      cTmp.setHSL(0.24 + rng() * 0.06, 0.36, 0.44);
      culms.setColorAt(count, cTmp);

      dummy.position.set(x, y + 9.4 * hScale, z);
      dummy.scale.setScalar(0.9 + rng() * 0.65);
      dummy.updateMatrix();
      canopies.setMatrixAt(count, dummy.matrix);
      cTmp.setHSL(0.26 + rng() * 0.06, 0.42, 0.35);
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

  /** Walk-In Interior #5: Miếu Cổ Sương Mù with jade/amber spirit lanterns & Ông Địa altar! */
  private buildMieuCoLandmark(): void {
    const spec = MIEU_CO_INTERIOR_SPEC;
    const g = this.buildInteriorShell(spec, {
      wallMat: this.mossStoneMat,
      floorMat: this.stoneMat,
      trimMat: this.darkWoodMat,
      windowColor: '#2dd4bf',
      lanternColor: '#34d399',
      rampMat: this.mossStoneMat,
    });
    this.addHipRoof(g, spec, this.roofMat, 2.3);

    // Ông Địa / Thổ Công altar at ONG_DIA_SHRINE_POS (-255, -289.8)
    const altar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.2, 1.05, 1.0)), this.redLacquerMat);
    altar.position.set(spec.center.x, spec.floorY + 0.52, spec.center.z - spec.halfD + 1.05);
    g.add(altar);

    const shrineOrb = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(0.42, 1)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#5eead4', emissive: '#14b8a6', emissiveIntensity: 1.4, roughness: 0.3 })),
    );
    shrineOrb.position.set(ONG_DIA_SHRINE_POS.x, spec.floorY + 1.62, ONG_DIA_SHRINE_POS.z);
    g.add(shrineOrb);

    // Xin Xăm stand at FORTUNE_POSITIONS[2]
    const fPos = FORTUNE_POSITIONS[2].position;
    const xam = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.45, 9)), this.bambooMat);
    xam.position.set(fPos.x, spec.floorY + 1.25, fPos.z);
    g.add(xam);

    this.placeOnTerrain(this.createStoneLantern('#5eead4'), spec.center.x - 3.6, spec.center.z + 6.2, 0);
    this.placeOnTerrain(this.createStoneLantern('#ffba52'), spec.center.x + 4.8, spec.center.z + 4.8, 0);
    this.root.add(g);
  }

  private buildWaterfallLandmark(): void {
    const wf = WATERFALL_SPEC;
    const group = new THREE.Group();
    group.name = 'thac_bac';

    const rockParts: THREE.BufferGeometry[] = [];
    for (const [rx, ry, rz, sx, sy, sz] of [
      [-306.5, 16.5, -170, 5.5, 22, 18],
      [-305.5, 15.0, -181.5, 5.8, 19, 10],
      [-305.5, 14.5, -158.5, 5.8, 18.5, 10],
      [-302.0, 14.8, -170, 4.2, 2.2, 12.5],
      [-287, 5.2, -183, 3.1, 2.4, 3.0],
      [-287, 5.2, -157, 3.1, 2.4, 3.0],
    ]) {
      const r = new THREE.DodecahedronGeometry(1, 1);
      r.scale(sx, sy, sz);
      r.translate(rx, ry, rz);
      rockParts.push(r);
    }
    const mr = safeMerge(rockParts);
    if (mr) {
      const m = new THREE.Mesh(this.trackGeo(mr), this.mossStoneMat);
      m.receiveShadow = true;
      group.add(m);
    }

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
          uFogDensity: { value: 0.0020 },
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
            vec3 c1 = texture2D(uTex, vec2(vUv.x * 1.4, vUv.y * 1.6 + uTime * 1.05)).rgb;
            vec3 c2 = texture2D(uTex, vec2(vUv.x * 2.1 + 0.35, vUv.y * 2.3 + uTime * 1.45)).rgb;
            vec3 col = mix(c1, c2, 0.45);
            float edgeFoam = smoothstep(0.18, 0.0, vUv.y) + smoothstep(0.84, 1.0, vUv.y);
            col = mix(col, vec3(0.95, 1.0, 1.0), clamp(edgeFoam * 0.8, 0.0, 1.0));
            col = mix(col, col * vec3(0.55, 0.7, 0.85), uNight * 0.65);
            float sideMask = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
            float alpha = mix(0.76, 0.94, edgeFoam) * sideMask;
            float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );

    const upperPlane = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(8.0, 11.2)), this.waterfallMat);
    upperPlane.position.set(-299.8, 20.6, -170);
    upperPlane.rotation.order = 'YXZ';
    upperPlane.rotation.y = Math.PI / 2;
    upperPlane.rotation.x = -Math.atan2(2.5, 10.4);
    upperPlane.renderOrder = 3;
    group.add(upperPlane);

    const lowerPlane = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(9.8, 11.2)), this.waterfallMat);
    lowerPlane.position.set(-297.0, 10.4, -170);
    lowerPlane.rotation.order = 'YXZ';
    lowerPlane.rotation.y = Math.PI / 2;
    lowerPlane.rotation.x = -Math.atan2(3.0, 10.4);
    lowerPlane.renderOrder = 3;
    group.add(lowerPlane);

    const poolGeo = this.trackGeo(new THREE.CircleGeometry(wf.poolRadius + 0.6, 32));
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
          uFogDensity: { value: 0.0020 },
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
            vec3 col = mix(vec3(0.14, 0.56, 0.64), vec3(0.38, 0.84, 0.84), smoothstep(0.2, 0.9, dist));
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

    const rng = seeded(6021);
    for (let i = 0; i < 12; i++) {
      const sp = new THREE.Sprite(
        this.trackMat(new THREE.SpriteMaterial({ map: this.textures.mistSprite, color: '#e6fbfc', transparent: true, opacity: 0.35, depthWrite: false })),
      );
      const ox = -296.0 + (rng() - 0.3) * 5.0;
      const oy = wf.poolLevel + 0.6 + rng() * 1.4;
      const oz = -170 + (rng() - 0.5) * 10.5;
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

    // Wishing Stone at WISHING_STONE_POSITION (-282, -163)
    const wishGroup = new THREE.Group();
    const wStone = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.92, 1)), this.mossStoneMat);
    wStone.scale.set(0.88, 1.55, 0.68);
    wStone.position.y = 1.42;
    wishGroup.add(wStone);
    this.wishingRuneMat = this.trackMat(
      new THREE.MeshBasicMaterial({ map: this.textures.runeSprite, color: '#7ce3ff', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const wRune = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.88, 0.88)), this.wishingRuneMat);
    wRune.position.set(0.54, 1.45, 0);
    wRune.rotation.y = Math.PI / 2;
    wishGroup.add(wRune);
    this.placeOnTerrain(wishGroup, WISHING_STONE_POSITION.x, WISHING_STONE_POSITION.z, 0.4);

    this.root.add(group);
  }

  /** Walk-In Interior #1: Chùa Cổ Đỉnh Mây (TEMPLE_INTERIOR_SPEC at (190, -109)) */
  private buildTempleLandmark(): void {
    const spec = TEMPLE_INTERIOR_SPEC;
    const g = this.buildInteriorShell(spec, {
      wallMat: this.plasterMat,
      floorMat: this.darkWoodMat,
      trimMat: this.redLacquerMat,
      windowColor: '#ffbc6b',
      lanternColor: '#ffac4e',
      runnerColor: '#9c2d23',
    });

    // Triple-tier pagoda roof strictly above ceilingY
    for (const [rw, rd, ry] of [
      [15.4, 12.6, spec.ceilingY + 1.35],
      [10.8, 8.8, spec.ceilingY + 3.25],
      [6.8, 5.4, spec.ceilingY + 4.95],
    ]) {
      const rGeo = this.trackGeo(new THREE.ConeGeometry(Math.max(rw, rd) * 0.68, 2.25, 4));
      rGeo.rotateY(Math.PI / 4);
      rGeo.scale(rw / Math.max(rw, rd), 1, rd / Math.max(rw, rd));
      const rMesh = new THREE.Mesh(rGeo, this.roofMat);
      rMesh.position.set(spec.center.x, ry, spec.center.z);
      rMesh.castShadow = rw > 12;
      g.add(rMesh);
    }
    const finial = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.14, 0.36, 1.4, 8)), this.goldMat);
    finial.position.set(spec.center.x, spec.ceilingY + 6.45, spec.center.z);
    g.add(finial);

    // Golden Buddha & layered lotus pedestal at north wall (Expansion 3.5 sculptural upgrade)
    const altar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.0, 1.15, 1.35)), this.redLacquerMat);
    altar.position.set(spec.center.x, spec.floorY + 0.58, spec.center.z - spec.halfD + 1.2);
    altar.castShadow = true;
    altar.receiveShadow = true;
    g.add(altar);

    const bx = spec.center.x;
    const bz = spec.center.z - spec.halfD + 1.2;
    const byBase = spec.floorY + 1.15;
    const buddhaGroup = new THREE.Group();
    buddhaGroup.name = 'chua_co_buddha_statue';
    buddhaGroup.position.set(bx, byBase, bz);

    // Tiered lotus pedestal (octagonal stone plinth + golden lotus bowl + merged petals)
    const plinth = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.95, 1.08, 0.24, 8)), this.mossStoneMat);
    plinth.position.y = 0.12;
    plinth.castShadow = true;
    buddhaGroup.add(plinth);

    const petalParts: THREE.BufferGeometry[] = [];
    const petalMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c44b4b', roughness: 0.55, metalness: 0.1 }));
    for (let p = 0; p < 10; p++) {
      const a = (p / 10) * Math.PI * 2;
      const pg = new THREE.SphereGeometry(0.18, 6, 5);
      pg.scale(1.0, 0.68, 1.55);
      pg.rotateX(0.32);
      pg.rotateY(-a + Math.PI * 0.5);
      pg.translate(Math.cos(a) * 0.72, 0.35, Math.sin(a) * 0.72);
      petalParts.push(pg);
    }
    const mergedPetals = safeMerge(petalParts);
    if (mergedPetals) {
      const pm = new THREE.Mesh(this.trackGeo(mergedPetals), petalMat);
      pm.castShadow = true;
      buddhaGroup.add(pm);
    }

    // Merged sculpted golden Buddha body, robe drape, head, earlobes & ushnisha
    const goldParts: THREE.BufferGeometry[] = [];
    const lotusBase = new THREE.CylinderGeometry(0.88, 0.62, 0.26, 12);
    lotusBase.translate(0, 0.36, 0);
    goldParts.push(lotusBase);

    const lap = new THREE.SphereGeometry(0.68, 12, 8);
    lap.scale(1.18, 0.42, 0.85);
    lap.translate(0, 0.66, 0.04);
    goldParts.push(lap);

    const torso = new THREE.CylinderGeometry(0.36, 0.54, 0.96, 12);
    torso.scale(1.15, 1.0, 0.72);
    torso.translate(0, 1.18, 0);
    goldParts.push(torso);

    const shoulders = new THREE.SphereGeometry(0.46, 10, 8);
    shoulders.scale(1.24, 0.52, 0.68);
    shoulders.translate(0, 1.56, 0);
    goldParts.push(shoulders);

    const hands = new THREE.SphereGeometry(0.18, 8, 6);
    hands.scale(1.4, 0.55, 0.9);
    hands.translate(0, 0.92, 0.34);
    goldParts.push(hands);

    const bHead = new THREE.SphereGeometry(0.3, 12, 10);
    bHead.scale(0.95, 1.08, 0.98);
    bHead.translate(0, 1.98, 0.02);
    goldParts.push(bHead);

    const ushnisha = new THREE.SphereGeometry(0.14, 9, 7);
    ushnisha.translate(0, 2.28, 0.01);
    goldParts.push(ushnisha);

    for (const sx of [-1, 1]) {
      const ear = new THREE.CapsuleGeometry(0.045, 0.18, 4, 6);
      ear.translate(sx * 0.29, 1.89, 0.0);
      goldParts.push(ear);
    }

    const mergedBuddha = safeMerge(goldParts);
    if (mergedBuddha) {
      const bm = new THREE.Mesh(this.trackGeo(mergedBuddha), this.goldMat);
      bm.castShadow = true;
      bm.receiveShadow = true;
      buddhaGroup.add(bm);
    }

    const robeSash = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.46, 0.09, 6, 14)),
      this.redLacquerMat,
    );
    robeSash.position.set(0.02, 1.24, 0.06);
    robeSash.rotation.set(0.25, 0.18, 0.68);
    buddhaGroup.add(robeSash);

    // Golden halo ring (hào quang) + warm subtle backlight sprite
    const haloRingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffe07d',
        emissive: '#f5b027',
        emissiveIntensity: 0.95,
        roughness: 0.25,
        metalness: 0.78,
      }),
    );
    const outerHaloGeo = new THREE.TorusGeometry(0.76, 0.045, 8, 28);
    outerHaloGeo.translate(0, 1.98, -0.26);
    const innerHaloGeo = new THREE.TorusGeometry(0.56, 0.024, 6, 24);
    innerHaloGeo.translate(0, 1.98, -0.25);
    const mergedHalo = safeMerge([outerHaloGeo, innerHaloGeo]);
    if (mergedHalo) buddhaGroup.add(new THREE.Mesh(this.trackGeo(mergedHalo), haloRingMat));

    const buddhaGlow = new THREE.Sprite(
      this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSprite,
          color: '#ffd670',
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    buddhaGlow.position.set(0, 1.98, -0.32);
    buddhaGlow.scale.setScalar(2.9);
    buddhaGroup.add(buddhaGlow);
    g.add(buddhaGroup);

    // Incense burner at INCENSE_POSITION (190, -110.8)
    const burner = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.56, 0.42, 0.72, 12)), this.bronzeMat);
    burner.position.set(INCENSE_POSITION.x, spec.floorY + 0.68, INCENSE_POSITION.z);
    g.add(burner);
    this.incenseEmberMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#ff642e', emissive: '#ff4212', emissiveIntensity: 1.8 }),
    );
    const ember = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.18, 7, 6)), this.incenseEmberMat);
    ember.position.set(INCENSE_POSITION.x, spec.floorY + 1.12, INCENSE_POSITION.z);
    g.add(ember);

    const smokeOrigin = new THREE.Vector3(INCENSE_POSITION.x, spec.floorY + 1.55, INCENSE_POSITION.z);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(
        this.trackMat(new THREE.SpriteMaterial({ map: this.textures.smokeSprite, color: '#f2ece0', transparent: true, opacity: 0.3, depthWrite: false })),
      );
      sp.position.copy(smokeOrigin);
      this.root.add(sp);
      this.smokePuffs.push({ sprite: sp, origin: smokeOrigin.clone(), age: i * 0.6, life: 4.2, driftX: 0.16, driftZ: 0.1, maxScale: 1.4, baseOpacity: 0.3 });
    }

    // Exterior Xin Xăm stand at FORTUNE_POSITIONS[1]
    const fx = FORTUNE_POSITIONS[1].position;
    const xamStand = new THREE.Group();
    const xp = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.65, 1.0, 0.65)), this.redLacquerMat);
    xp.position.y = 0.5;
    const xc = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.16, 0.15, 0.48, 9)), this.bambooMat);
    xc.position.y = 1.24;
    xamStand.add(xp, xc);
    this.placeOnTerrain(xamStand, fx.x, fx.z, 0);

    // Stone stupa (175, -112)
    const stupa = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(1.5, 4.8, 4)), this.mossStoneMat);
    stupa.rotation.y = Math.PI / 4;
    this.placeOnTerrain(stupa, 175, -112, 0.2, 2.3);

    // Belfry & swinging bronze bell at BELL_POSITION (200, -98)
    const belfry = new THREE.Group();
    for (const sx of [-1.6, 1.6]) {
      for (const sz of [-1.6, 1.6]) {
        const p = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.16, 0.2, 4.2, 7)), this.darkWoodMat);
        p.position.set(sx, 2.1, sz);
        belfry.add(p);
      }
    }
    const bRoof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(4.1, 1.8, 4)), this.roofMat);
    bRoof.rotation.y = Math.PI / 4;
    bRoof.position.y = 4.95;
    belfry.add(bRoof);
    this.bellPivot = new THREE.Group();
    this.bellPivot.position.set(0, 3.8, 0);
    const bellBody = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.45, 0.85, 1.65, 16)), this.bronzeMat);
    bellBody.position.y = -1.55;
    this.bellPivot.add(bellBody);
    belfry.add(this.bellPivot);
    this.placeOnTerrain(belfry, BELL_POSITION.x, BELL_POSITION.z, -0.4);

    this.root.add(g);
  }

  private buildSummitLandmark(): void {
    const summit = new THREE.Group();
    summit.name = 'dai_vong_co';
    const by = getTerrainHeight(BEACON_POSITION.x, BEACON_POSITION.z);
    const dial = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(11.0, 11.8, 0.3, 28)), this.mossStoneMat);
    dial.position.set(BEACON_POSITION.x, by + 0.02, BEACON_POSITION.z);
    dial.receiveShadow = true;
    summit.add(dial);

    for (const [px, pz, h] of [[-76, -48, 5.2], [-54, -43, 4.6], [-72, -34, 6.4], [-58, -32, 6.0]]) {
      const col = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.4, h, 1.4)), this.mossStoneMat);
      col.position.set(px, getTerrainHeight(px, pz) + h * 0.5 - 0.2, pz);
      summit.add(col);
    }

    const altar = new THREE.Group();
    const ped = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.15, 1.55, 1.45, 8)), this.mossStoneMat);
    ped.position.y = 0.7;
    const bowl = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.05, 0.55, 0.65, 10)), this.bronzeMat);
    bowl.position.y = 1.65;
    altar.add(ped, bowl);

    this.beaconFlameGroup = new THREE.Group();
    this.beaconFlameGroup.position.y = 2.25;
    this.beaconCoreMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#ffb84a', emissive: '#ff8a24', emissiveIntensity: 0.12, roughness: 0.35 }),
    );
    const flame = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.62, 1)), this.beaconCoreMat);
    flame.scale.set(0.85, 1.45, 0.85);
    this.beaconFlameGroup.add(flame);
    this.beaconHalo = new THREE.Sprite(
      this.trackMat(new THREE.SpriteMaterial({ map: this.textures.glowSprite, color: '#ffb04f', transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false })),
    );
    this.beaconHalo.scale.setScalar(8.5);
    this.beaconFlameGroup.add(this.beaconHalo);
    altar.add(this.beaconFlameGroup);
    this.placeOnTerrain(altar, BEACON_POSITION.x, BEACON_POSITION.z, 0, 0.18);
    this.root.add(summit);
  }

  // ---------------------------------------------------------------------------
  // 6. Miền Trung Landmarks & Interiors
  // ---------------------------------------------------------------------------

  /** Walk-In Interior #2: Thư Các Vườn Đào (SCHOLAR_PAVILION_SPEC at (-200, -23)) */
  private buildPeachOrchardLandmark(): void {
    const spec = SCHOLAR_PAVILION_SPEC;
    const g = this.buildInteriorShell(spec, {
      wallMat: this.plasterMat,
      floorMat: this.woodMat,
      trimMat: this.darkWoodMat,
      windowColor: '#ffc480',
      lanternColor: '#ffb2c8',
      rampMat: this.woodMat,
    });
    this.addHipRoof(g, spec, this.roofMat, 2.3);

    // Calligraphy desk matching interior_pavilion_desk
    const desk = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.2, 0.56, 1.0)), this.darkWoodMat);
    desk.position.set(spec.center.x, spec.floorY + 0.28, spec.center.z - spec.halfD + 1.1);
    g.add(desk);
    const scroll = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.15, 0.68)),
      this.trackMat(new THREE.MeshStandardMaterial({ map: this.textures.scrollTex, roughness: 0.82 })),
    );
    scroll.rotation.x = -Math.PI / 2;
    scroll.position.set(spec.center.x - 0.3, spec.floorY + 0.58, spec.center.z - spec.halfD + 1.1);
    g.add(scroll);

    // Poem stele at POEM_STELE_POSITION (-191, -12)
    const stele = new THREE.Group();
    const sBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.08, 2.15, 0.34)), this.mossStoneMat);
    sBody.position.y = 1.15;
    this.poemGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.scrollTex, emissive: '#f4a8c4', emissiveIntensity: 0.22, roughness: 0.75 }),
    );
    const face = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.88, 1.55)), this.poemGlowMat);
    face.position.set(0, 1.18, 0.18);
    stele.add(sBody, face);
    this.placeOnTerrain(stele, POEM_STELE_POSITION.x, POEM_STELE_POSITION.z, -0.4);

    // Grand peach tree (-211, -8)
    const gp = new THREE.Group();
    const tr = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.62, 1.15, 4.4, 8)), this.darkWoodMat);
    tr.position.y = 2.1;
    const cr = new THREE.Mesh(
      this.trackGeo(new THREE.IcosahedronGeometry(3.5, 1)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#f5a8be', roughness: 0.86 })),
    );
    cr.scale.set(1.1, 0.65, 1.1);
    cr.position.y = 5.0;
    gp.add(tr, cr);
    this.placeOnTerrain(gp, -211, -8, 0.2);

    // Instanced pink peach orchard around (-200, -15)
    const rng = seeded(7088);
    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.38, 3.0, 6));
    trunkGeo.translate(0, 1.5, 0);
    const crownGeo = this.trackGeo(new THREE.IcosahedronGeometry(2.1, 1));
    const crownMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }));
    const maxP = 48;
    const trunks = new THREE.InstancedMesh(trunkGeo, this.darkWoodMat, maxP);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, maxP);
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();
    const pinks = ['#f49eb8', '#f9c2d2', '#f7b0c6', '#ffe0e8'];
    let cnt = 0;
    for (let i = 0; i < 420 && cnt < maxP; i++) {
      const a = rng() * Math.PI * 2;
      const r = 12 + rng() * 34;
      const x = -200 + Math.cos(a) * r;
      const z = -15 + Math.sin(a) * r;
      if (!this.isSpotSafeForObstacle(x, z, 1.8) || getRoadDistance(x, z) < 4.5) continue;
      const y = getTerrainHeight(x, z);
      const s = 0.8 + rng() * 0.5;
      dummy.position.set(x, y - 0.15, z);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunks.setMatrixAt(cnt, dummy.matrix);
      dummy.position.set(x, y + 3.4 * s, z);
      dummy.updateMatrix();
      crowns.setMatrixAt(cnt, dummy.matrix);
      cTmp.set(pinks[cnt % pinks.length]);
      crowns.setColorAt(cnt, cTmp);
      this.collisionWorld.addCircle(`col_peach_tree_${cnt}`, x, z, 0.52 * s, 'tree');
      cnt++;
    }
    trunks.count = cnt;
    crowns.count = cnt;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    g.add(trunks, crowns);
    this.instancedGroupsCount += 2;

    // Drifting pink petals
    const pCount = 96;
    const pPos = new Float32Array(pCount * 3);
    const pBase = new Float32Array(pCount * 3);
    const pSeeds = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = rng() * 34;
      const px = -200 + Math.cos(a) * r;
      const pz = -15 + Math.sin(a) * r;
      const py = getTerrainHeight(px, pz) + 0.8 + rng() * 7.5;
      pPos[i * 3] = px; pPos[i * 3 + 1] = py; pPos[i * 3 + 2] = pz;
      pBase[i * 3] = px; pBase[i * 3 + 1] = py; pBase[i * 3 + 2] = pz;
      pSeeds[i] = rng() * 100;
    }
    const petalGeo = this.trackGeo(new THREE.BufferGeometry());
    petalGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    this.peachPetals = new THREE.Points(
      petalGeo,
      this.trackMat(new THREE.PointsMaterial({ map: this.textures.petalSprite, size: 0.42, transparent: true, opacity: 0.9, depthWrite: false })),
    );
    this.peachPetalBasePos = pBase;
    this.peachPetalSeeds = pSeeds;
    g.add(this.peachPetals);

    this.root.add(g);
  }

  /** Walk-In Interior #6: Nhà Rường Cố Đô (NHA_RUONG_INTERIOR_SPEC at (-95, 61)) + Đàn Nguyệt lute */
  private buildNhaRuongLandmark(): void {
    const spec = NHA_RUONG_INTERIOR_SPEC;
    const g = this.buildInteriorShell(spec, {
      wallMat: this.hoiAnMat,
      floorMat: this.darkWoodMat,
      trimMat: this.darkWoodMat,
      windowColor: '#d8b4fe',
      lanternColor: '#f5b041',
      runnerColor: '#6d3b68',
    });
    this.addHipRoof(g, spec, this.roofMat, 2.5);

    // Carved altar cabinet & Đàn Nguyệt (moon lute) display stand!
    const cabinet = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.6, 1.15, 1.1)), this.darkWoodMat);
    cabinet.position.set(spec.center.x, spec.floorY + 0.58, spec.center.z - spec.halfD + 1.15);
    g.add(cabinet);

    const luteBody = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 16)), this.goldMat);
    luteBody.rotation.x = Math.PI / 2;
    luteBody.position.set(spec.center.x - 1.1, spec.floorY + 1.72, spec.center.z - spec.halfD + 1.1);
    const luteNeck = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 0.95, 0.08)), this.darkWoodMat);
    luteNeck.position.set(spec.center.x - 1.1, spec.floorY + 2.38, spec.center.z - spec.halfD + 1.1);
    g.add(luteBody, luteNeck);

    // Garden ornamental screen pillars outside
    this.placeOnTerrain(this.createStoneLantern('#d8b4fe'), spec.center.x - 4.0, spec.center.z + 7.2, 0);
    this.placeOnTerrain(this.createStoneLantern('#fbbf24'), spec.center.x + 4.0, spec.center.z + 7.2, 0);
    this.root.add(g);
  }

  /** Thương Cảng Hội An (205, 120): iconic yellow-walled merchant houses & colorful lantern street! */
  private buildHoiAnPortLandmark(): void {
    const g = new THREE.Group();
    g.name = 'thuong_cang_hoi_an';
    const shopN = this.createVietnameseHouse(6.6, 4.0, 3.2, { wallMat: this.hoiAnMat, lanternColor: '#fb7185' });
    this.placeOnTerrain(shopN, 214, 109, -Math.PI * 0.45);
    const shopS = this.createVietnameseHouse(6.6, 4.0, 3.2, { wallMat: this.hoiAnMat, lanternColor: '#fbbf24' });
    this.placeOnTerrain(shopS, 214, 132, -Math.PI * 0.52);

    // Colorful hanging lantern garlands strung high above the street
    const cols = ['#ff5f56', '#ffb838', '#34d399', '#c084fc', '#fb7185', '#38bdf8'];
    for (let i = 0; i < 6; i++) {
      const lz = 113 + i * 3.0;
      const ly = getTerrainHeight(204, lz) + 5.2;
      g.add(this.createHangingLantern(204 + (i % 2 === 0 ? -1.4 : 1.4), ly, lz, cols[i % cols.length], 0.78, 0.25, true));
    }

    // Warm Hội An dusk lantern glow clusters visible from across the central valley
    const clusterCoords: Array<[number, number, number, string, number]> = [
      [205, 7.6, 118, '#ffae42', 14.0],
      [212, 8.2, 128, '#ff7e67', 12.0],
      [115, 7.8, 110, '#ffc259', 13.0], // Chùa Cầu Hội An dusk beacon cluster
      [196, 6.4, 112, '#fb923c', 10.5],
    ];
    for (const [cx, cyOff, cz, hex, scale] of clusterCoords) {
      const halo = new THREE.Sprite(
        this.trackMat(
          new THREE.SpriteMaterial({
            map: this.textures.glowSprite,
            color: hex,
            transparent: true,
            opacity: 0.14,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      halo.position.set(cx, getTerrainHeight(cx, cz) + cyOff, cz);
      halo.scale.setScalar(scale);
      g.add(halo);
      this.duskClusterHalos.push(halo);
    }
    this.root.add(g);
  }

  /** Walk-In Interior #7: Quán Trọ Đêm Mưa (INN_INTERIOR_SPEC at (-25, 146)) + hearth + dice table! */
  private buildInnLandmark(): void {
    const spec = INN_INTERIOR_SPEC;
    const g = this.buildInteriorShell(spec, {
      wallMat: this.plasterMat,
      floorMat: this.woodMat,
      trimMat: this.darkWoodMat,
      windowColor: '#fb923c',
      lanternColor: '#ff9640',
      rampMat: this.woodMat,
    });
    this.addHipRoof(g, spec, this.roofMat, 2.5);

    const counter = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.0, 1.0, 1.1)), this.darkWoodMat);
    counter.position.set(spec.center.x, spec.floorY + 0.5, spec.center.z - spec.halfD + 1.1);
    g.add(counter);

    // Glowing Cooking Hearth (bếp lửa) at COOK_POSITIONS[0] (-28.4, 144.4)
    const cPos = COOK_POSITIONS[0].position;
    const hearthBase = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.68, 0.78, 0.72, 10)), this.stoneMat);
    hearthBase.position.set(cPos.x, spec.floorY + 0.36, cPos.z);
    this.hearthEmberMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#ff8a38', emissive: '#ff4e12', emissiveIntensity: 2.2 }),
    );
    const coals = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 0.14, 10)), this.hearthEmberMat);
    coals.position.set(cPos.x, spec.floorY + 0.72, cPos.z);
    const pot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.32, 9, 7)), this.bronzeMat);
    pot.scale.set(1.1, 0.75, 1.1);
    pot.position.set(cPos.x, spec.floorY + 0.96, cPos.z);
    g.add(hearthBase, coals, pot);

    // Dice Game Table (bàn xí ngầu Bầu Cua) at MINIGAME_POSITIONS[0] (-21.6, 146.5)
    const dPos = MINIGAME_POSITIONS[0].position;
    const dTable = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.6, 0.72, 1.2)), this.redLacquerMat);
    dTable.position.set(dPos.x, spec.floorY + 0.36, dPos.z);
    g.add(dTable);

    this.root.add(g);
  }

  /** Đèo Mây Hải Vân (-230, 145): grand stone mountain-pass gate (Hải Vân Quan)! */
  private buildHaiVanLandmark(): void {
    const g = new THREE.Group();
    g.name = 'deo_may_hai_van';
    const baseY = getTerrainHeight(-230, 145);

    const wallL = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.2, 6.2, 3.6)), this.mossStoneMat);
    wallL.position.set(-239, baseY + 3.0, 138);
    wallL.castShadow = true;
    const wallR = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.2, 6.2, 3.6)), this.mossStoneMat);
    wallR.position.set(-229, baseY + 3.0, 138);
    wallR.castShadow = true;
    const lintel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(14.5, 2.2, 4.0)), this.mossStoneMat);
    lintel.position.set(-234, baseY + 6.4, 138);
    const roof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(8.5, 2.4, 4)), this.roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.2, 0.85, 0.55);
    roof.position.set(-234, baseY + 8.3, 138);
    g.add(wallL, wallR, lintel, roof);
    g.add(this.createHangingLantern(-234, baseY + 4.9, 139.6, '#60a5fa', 0.9, 0.35, true));
    this.root.add(g);
  }

  /** Walk-In Interior #8: Tháp Cổ Chăm Pa (CHAM_TOWER_INTERIOR_SPEC at (250, 211)) + Relic Pedestal! */
  private buildChamTowerLandmark(): void {
    const spec = CHAM_TOWER_INTERIOR_SPEC;
    const g = this.buildInteriorShell(spec, {
      wallMat: this.chamBrickMat,
      floorMat: this.stoneMat,
      trimMat: this.chamBrickMat,
      windowColor: '#fb923c',
      lanternColor: '#f97316',
      rampMat: this.chamBrickMat,
      skipFlatRoof: true,
    });

    // Stepped iconic terracotta Cham tower pyramid strictly above ceilingY (21.5)
    for (let t = 0; t < 4; t++) {
      const s = 10.6 - t * 2.1;
      const tier = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(s, 2.0, s)), this.chamBrickMat);
      tier.position.set(spec.center.x, spec.ceilingY + 0.8 + t * 2.0, spec.center.z);
      tier.castShadow = t === 0;
      g.add(tier);
    }
    const apex = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(1.9, 2.8, 4)), this.chamBrickMat);
    apex.rotation.y = Math.PI / 4;
    apex.position.set(spec.center.x, spec.ceilingY + 9.4, spec.center.z);
    g.add(apex);

    // Inner Relic Pedestal at RELIC_POSITION (250, 209.4)
    const ped = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.6, 1.35, 1.2)), this.stoneMat);
    ped.position.set(RELIC_POSITION.x, spec.floorY + 0.68, RELIC_POSITION.z);
    g.add(ped);

    this.relicOrb = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(0.45, 0)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#ffd978', emissive: '#ff9d2e', emissiveIntensity: 2.0, metalness: 0.7, roughness: 0.25 })),
    );
    this.relicOrb.position.set(RELIC_POSITION.x, spec.floorY + 1.85, RELIC_POSITION.z);
    g.add(this.relicOrb);

    this.relicHalo = new THREE.Sprite(
      this.trackMat(new THREE.SpriteMaterial({ map: this.textures.glowSprite, color: '#ffc252', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })),
    );
    this.relicHalo.position.copy(this.relicOrb.position);
    this.relicHalo.scale.setScalar(2.8);
    g.add(this.relicHalo);

    this.root.add(g);
  }

  // ---------------------------------------------------------------------------
  // 7. Miền Nam Landmarks (Chợ Nổi, Làng Nhà Lá + Coconut Palms, Trạm Dịch)
  // ---------------------------------------------------------------------------

  private buildFloatingMarketLandmark(): void {
    const g = new THREE.Group();
    g.name = 'cho_noi_mien_tay';

    // 5 colorful floating market boats heaped with fruits/flowers + cây bẹo offering poles
    const fruitCols = ['#ef4444', '#facc15', '#22c55e', '#fb923c', '#ec4899'];
    const boatSpots: Array<[number, number, number]> = [
      [38, 282, 0.2],
      [29, 291, -0.35],
      [44, 298, 0.45],
      [34, 308, -0.15],
      [49, 285, 0.65],
    ];
    boatSpots.forEach(([bx, bz, yaw], i) => {
      const boat = this.createSampanBoat('#ffcf6b');
      const fruitMat = this.trackMat(new THREE.MeshStandardMaterial({ color: fruitCols[i % fruitCols.length], roughness: 0.55 }));
      const pile = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.55, 8, 6)), fruitMat);
      pile.scale.set(1.2, 0.6, 0.9);
      pile.position.set(-1.1, 0.68, 0);
      boat.add(pile);
      // Tall bamboo offering pole (cây bẹo)
      const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 3.6, 5)), this.bambooMat);
      pole.position.set(-1.3, 2.0, 0.3);
      pole.rotation.z = 0.22;
      boat.add(pole);
      boat.position.set(bx, WATER_LEVEL + 0.08, bz);
      boat.rotation.y = yaw;
      g.add(boat);
      this.boats.push({ group: boat, baseY: 0.08, baseRotZ: 0, baseRotX: 0, phase: i * 1.3 + 0.5, followsWaterLevel: true });
    });

    // Small market dock hut at (66, 286)
    const hut = this.createVietnameseHouse(4.6, 3.6, 2.4, { thatch: true, openFront: true, lanternColor: '#22c55e' });
    this.placeOnTerrain(hut, 72, 286, -Math.PI * 0.42);
    this.root.add(g);
  }

  private buildNhaLaLandmark(): void {
    const g = new THREE.Group();
    g.name = 'lang_nha_la';

    // Thatched stilt houses matching col_nha_la_hut_w (-107,274) & col_nha_la_hut_e (-82,296)
    const hutW = this.createVietnameseHouse(5.4, 4.2, 2.4, { thatch: true, stiltHeight: 1.3, lanternColor: '#facc15' });
    this.placeOnTerrain(hutW, -107, 274, 0.42);
    const hutE = this.createVietnameseHouse(5.0, 4.0, 2.3, { thatch: true, stiltHeight: 1.2, lanternColor: '#a3e635' });
    this.placeOnTerrain(hutE, -82, 296, -0.55);

    // Instanced Curved Coconut Palms (cây dừa) across southern delta!
    const rng = seeded(9090);
    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.34, 8.2, 6));
    trunkGeo.translate(0, 4.1, 0);
    const frondParts: THREE.BufferGeometry[] = [];
    for (let f = 0; f < 6; f++) {
      const a = (f / 6) * Math.PI * 2;
      const blade = new THREE.ConeGeometry(0.65, 3.6, 4);
      blade.scale(1.0, 1.0, 0.25);
      blade.rotateZ(Math.PI * 0.38);
      blade.rotateY(a);
      blade.translate(Math.cos(a) * 1.4, -0.35, Math.sin(a) * 1.4);
      frondParts.push(blade);
    }
    const crownGeo = this.trackGeo(safeMerge(frondParts) ?? new THREE.IcosahedronGeometry(2.2, 0));
    const palmMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#4d8a3c', roughness: 0.85 }));

    const maxPalms = 48;
    const trunks = new THREE.InstancedMesh(trunkGeo, this.woodMat, maxPalms);
    const crowns = new THREE.InstancedMesh(crownGeo, palmMat, maxPalms);
    const dummy = new THREE.Object3D();
    let cnt = 0;
    for (let i = 0; i < 420 && cnt < maxPalms; i++) {
      const x = -220 + rng() * 340;
      const z = 240 + rng() * 140;
      if (getRiverDistance(x, z) < getRiverWidth(z) * 0.5 + 5.5) continue;
      if (getRoadDistance(x, z) < 5.0) continue;
      if (!this.isSpotSafeForObstacle(x, z, 1.8)) continue;
      const y = getTerrainHeight(x, z);
      const s = 0.85 + rng() * 0.45;
      const tilt = (rng() - 0.5) * 0.22;
      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.set(tilt * 0.6, rng() * Math.PI * 2, tilt);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunks.setMatrixAt(cnt, dummy.matrix);

      dummy.position.set(x - Math.sin(tilt) * 8.0 * s, y + 8.0 * s, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      crowns.setMatrixAt(cnt, dummy.matrix);
      this.collisionWorld.addCircle(`col_palm_${cnt}`, x, z, 0.55, 'tree');
      cnt++;
    }
    trunks.count = cnt;
    crowns.count = cnt;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    this.coconutCrownsMesh = crowns;
    g.add(trunks, crowns);
    this.instancedGroupsCount += 2;
    this.root.add(g);
  }

  private buildTramDichLandmark(): void {
    const g = new THREE.Group();
    g.name = 'tram_dich_nam_bo';

    // Stable shed matching col_tram_dich_stable (-192, 332)
    const stable = this.createVietnameseHouse(6.2, 4.4, 2.7, { thatch: true, openFront: true, lanternColor: '#eab308' });
    this.placeOnTerrain(stable, -192, 332, 0.52);

    // Horse hitching rail & signboard
    const rail = new THREE.Group();
    for (const sx of [-1.4, 1.4]) {
      const p = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 1.4, 6)), this.darkWoodMat);
      p.position.set(sx, 0.7, 0);
      rail.add(p);
    }
    const bar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6)), this.darkWoodMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 1.25;
    rail.add(bar);
    this.placeOnTerrain(rail, -184, 326, 0.4);

    // Parked rustic ox-cart display
    const cart = new THREE.Group();
    const bed = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.8, 0.35, 2.8)), this.woodMat);
    bed.position.y = 0.85;
    cart.add(bed);
    for (const sx of [-1.02, 1.02]) {
      const wheel = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.65, 0.09, 6, 14)), this.darkWoodMat);
      wheel.rotation.y = Math.PI / 2;
      wheel.position.set(sx, 0.65, 0);
      cart.add(wheel);
    }
    this.placeOnTerrain(cart, -173, 330, -0.35);
    this.root.add(g);
  }

  // ---------------------------------------------------------------------------
  // 8. Festivals: Rằm Tháng Bảy Floating Hoa Đăng & Tết Red Lantern Garlands
  // ---------------------------------------------------------------------------

  private buildFloatingLotusLanterns(): void {
    const rng = seeded(4411);
    const baseGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.2, 0.14, 7));
    const petalCols = ['#ff9ebb', '#ffd166', '#ffb4a2', '#ffe0a3'];

    for (let i = 0; i < 28; i++) {
      const g = new THREE.Group();
      const hex = petalCols[i % petalCols.length];
      const mat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.5, roughness: 0.45 }),
      );
      const lotus = new THREE.Mesh(baseGeo, mat);
      g.add(lotus);
      const halo = new THREE.Sprite(
        this.trackMat(
          new THREE.SpriteMaterial({
            map: this.textures.glowSprite,
            color: hex,
            transparent: true,
            opacity: 0.45,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      halo.position.y = 0.22;
      halo.scale.setScalar(1.85);
      g.add(halo);
      g.visible = false;
      this.root.add(g);

      this.lotusLanterns.push({
        group: g,
        mat,
        halo,
        zBase: -320 + i * 24 + (rng() - 0.5) * 12,
        xRatio: (rng() - 0.5) * 0.65,
        speed: 1.1 + rng() * 0.85,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  private buildTetDecorations(): void {
    this.tetDecorGroup.name = 'festival_tet_decor';
    const hotspots: Array<[number, number]> = [
      [0, -240],
      [-55, -265],
      [150, -190],
      [205, 120],
      [75, 290],
    ];
    for (const [hx, hz] of hotspots) {
      const by = getTerrainHeight(hx, hz);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const px = hx + Math.cos(a) * 6.8;
        const pz = hz + Math.sin(a) * 6.8;
        this.tetDecorGroup.add(this.createHangingLantern(px, by + 3.8, pz, '#ef4444', 0.92, 0.3, true));
      }
    }
    this.tetDecorGroup.visible = false;
    this.root.add(this.tetDecorGroup);
  }

  // ---------------------------------------------------------------------------
  // 9. Waystones (24), Collectibles (36), Seat Spots (26)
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
        wm.receiveShadow = true;
        g.add(wm);
      }

      const capLightMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: '#7da189', emissive: lm.accentColor, emissiveIntensity: 0.1, roughness: 0.5 }),
      );
      const gem = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.22, 0)), capLightMat);
      gem.position.y = 3.2;
      g.add(gem);

      const runeMat = this.trackMat(
        new THREE.MeshBasicMaterial({ map: this.textures.runeSprite, color: lm.accentColor, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      );
      const rF = runeGeo.clone(); rF.translate(0, 1.52, 0.19);
      const rB = runeGeo.clone(); rB.rotateY(Math.PI); rB.translate(0, 1.52, -0.19);
      const mr = safeMerge([rF, rB]);
      if (mr) g.add(new THREE.Mesh(this.trackGeo(mr), runeMat));

      const haloMat = this.trackMat(
        new THREE.SpriteMaterial({ map: this.textures.glowSprite, color: lm.accentColor, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(0, 3.2, 0);
      halo.scale.setScalar(1.1);
      g.add(halo);

      // Offset Vịnh Biển Ngọc waystone cleanly off the coastal pier centerline!
      const wx = lm.id === 'vinh_bien_ngoc' ? lm.waystonePos.x + 2.15 : lm.waystonePos.x;
      const wz = lm.waystonePos.z;
      const wy = getWalkableHeight(wx, wz);
      g.position.set(wx, wy, wz);
      g.rotation.y = Math.atan2(lm.position.x - wx, lm.position.z - wz);
      this.root.add(g);

      // Expansion 3.5: Solid collider for EVERY waystone (24/24)
      this.collisionWorld.addCircle(
        `col_waystone_${lm.id}`,
        wx,
        wz,
        0.82,
        'waystone',
      );
      this.contactShadowPositions.push({
        x: wx,
        y: wy + 0.03,
        z: wz,
        sx: 2.1,
        sz: 1.7,
      });

      this.waystones.push({
        landmarkId: lm.id,
        nameVi: lm.nameVi,
        position: { x: wx, y: wy + 1.1, z: wz },
        runeMat,
        haloMat,
        capLightMat,
        discovered: false,
      });
    }
  }

  private buildCollectibles(): void {
    const lotusMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f7a6ba', emissive: '#f57da0', emissiveIntensity: 0.35, roughness: 0.5 }));
    const herbMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#76e08c', emissive: '#42b868', emissiveIntensity: 0.35, roughness: 0.55 }));
    const chimeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e8c458', emissive: '#c89624', emissiveIntensity: 0.3, roughness: 0.32, metalness: 0.72 }));
    const woodCharmMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c48342', emissive: '#945a20', emissiveIntensity: 0.25, roughness: 0.6 }));
    const orbGeo = this.trackGeo(new THREE.OctahedronGeometry(0.28, 0));

    COLLECTIBLES.forEach((col, i) => {
      const g = new THREE.Group();
      const baseY = getWalkableHeight(col.position.x, col.position.z) + 0.55;
      const mat =
        col.kind === 'hoa_sen' ? lotusMat : col.kind === 'thao_duoc' ? herbMat : col.kind === 'chuong_gio' ? chimeMat : woodCharmMat;
      const haloColor =
        col.kind === 'hoa_sen' ? '#ffb8ce' : col.kind === 'thao_duoc' ? '#9af0ad' : col.kind === 'chuong_gio' ? '#ffe278' : '#f2b86e';
      g.add(new THREE.Mesh(orbGeo, mat));
      const halo = new THREE.Sprite(
        this.trackMat(new THREE.SpriteMaterial({ map: this.textures.glowSprite, color: haloColor, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false })),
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
    const cushionMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b52e2b', roughness: 0.78 }));
    const matStraw = this.trackMat(new THREE.MeshStandardMaterial({ color: '#ccb26e', roughness: 0.94 }));
    const cushionParts: THREE.BufferGeometry[] = [];
    const matParts: THREE.BufferGeometry[] = [];
    const woodBenchParts: THREE.BufferGeometry[] = [];
    const stoneBenchParts: THREE.BufferGeometry[] = [];

    for (const seat of SEAT_SPOTS) {
      const by = getWalkableHeight(seat.position.x, seat.position.z);
      // Expansion 3.5: Small solid collider on every seat (reachable from outside!)
      this.collisionWorld.addCircle(
        `col_seat_${seat.id}`,
        seat.position.x,
        seat.position.z,
        seat.seatType === 'bench' ? 0.52 : 0.42,
        'seat',
      );
      if (seat.seatType === 'cushion') {
        const body = new THREE.CylinderGeometry(0.56, 0.62, 0.18, 14);
        body.translate(seat.position.x, by + 0.09, seat.position.z);
        cushionParts.push(body);
      } else if (seat.seatType === 'mat') {
        const woven = new THREE.BoxGeometry(1.5, 0.06, 1.1);
        woven.rotateY(seat.facingYaw);
        woven.translate(seat.position.x, by + 0.03, seat.position.z);
        matParts.push(woven);
      } else {
        const top = new THREE.BoxGeometry(2.05, 0.16, 0.6); top.translate(0, 0.5, 0);
        const legL = new THREE.BoxGeometry(0.24, 0.46, 0.5); legL.translate(-0.7, 0.23, 0);
        const legR = new THREE.BoxGeometry(0.24, 0.46, 0.5); legR.translate(0.7, 0.23, 0);
        const mb = safeMerge([top, legL, legR]);
        if (mb) {
          mb.rotateY(seat.facingYaw);
          mb.translate(seat.position.x, by, seat.position.z);
          (seat.interior ? woodBenchParts : stoneBenchParts).push(mb);
        }
      }
    }
    const mc = safeMerge(cushionParts);
    if (mc) this.root.add(new THREE.Mesh(this.trackGeo(mc), cushionMat));
    const mm = safeMerge(matParts);
    if (mm) this.root.add(new THREE.Mesh(this.trackGeo(mm), matStraw));
    const mw = safeMerge(woodBenchParts);
    if (mw) this.root.add(new THREE.Mesh(this.trackGeo(mw), this.woodMat));
    const ms = safeMerge(stoneBenchParts);
    if (ms) {
      const mesh = new THREE.Mesh(this.trackGeo(ms), this.mossStoneMat);
      mesh.receiveShadow = true;
      this.root.add(mesh);
    }
  }

  // ---------------------------------------------------------------------------
  // Expansion 3.5 ("Thổi Hồn"): Full Prop Colliders, Market-Day Merchant Stall,
  // Fishing Spot Props, Performance Stages, Distant Smoke Beacons, Contact
  // Shadows & Pooled Rain Water Ripples
  // ---------------------------------------------------------------------------

  private registerAdditionalPropColliders(): void {
    // Bell frame (Đại Hồng Chung): bronze bell center + 4 corner pillars (rotated -0.4 rad)
    this.collisionWorld.addCircle('col_bell_center', BELL_POSITION.x, BELL_POSITION.z, 0.92, 'prop');
    const bellCos = Math.cos(-0.4);
    const bellSin = Math.sin(-0.4);
    let bp = 0;
    for (const sx of [-1.6, 1.6]) {
      for (const sz of [-1.6, 1.6]) {
        const px = BELL_POSITION.x + sx * bellCos + sz * bellSin;
        const pz = BELL_POSITION.z - sx * bellSin + sz * bellCos;
        this.collisionWorld.addCircle(`col_bell_pillar_${bp++}`, px, pz, 0.28, 'prop');
      }
    }

    // Beacon plinth (Đài Vọng Cổ)
    this.collisionWorld.addCircle(
      'col_summit_beacon',
      BEACON_POSITION.x,
      BEACON_POSITION.z,
      1.55,
      'prop',
    );

    // Wharf lantern posts (Bến Đò Chiều)
    for (const lp of WHARF_LANTERN_POSITIONS) {
      this.collisionWorld.addCircle(`col_${lp.id}`, lp.position.x, lp.position.z, 0.28, 'prop');
    }

    // Sông Hương wharf lantern posts
    const huongPosts: Array<[number, number]> = [
      [62, 82.8],
      [62, 87.2],
      [74, 82.8],
      [74, 87.2],
    ];
    huongPosts.forEach(([px, pz], i) => {
      this.collisionWorld.addCircle(`col_huong_lantern_post_${i}`, px, pz, 0.26, 'prop');
    });

    // Coastal pier lantern bollards (Vịnh Biển Ngọc)
    let cb = 0;
    for (const lz of [394, 412, 430]) {
      for (const sx of [-2.5, 2.5]) {
        this.collisionWorld.addCircle(`col_coast_bollard_${cb++}`, 40 + sx, lz, 0.26, 'prop');
      }
    }

    // Stone lanterns at village, Miếu Cổ, Nhà Rường
    const stoneLanterns: Array<[number, number]> = [
      [7, -242],
      [-9, -238],
      [MIEU_CO_INTERIOR_SPEC.center.x - 3.6, MIEU_CO_INTERIOR_SPEC.center.z + 6.2],
      [MIEU_CO_INTERIOR_SPEC.center.x + 4.8, MIEU_CO_INTERIOR_SPEC.center.z + 4.8],
      [NHA_RUONG_INTERIOR_SPEC.center.x - 4.0, NHA_RUONG_INTERIOR_SPEC.center.z + 7.2],
      [NHA_RUONG_INTERIOR_SPEC.center.x + 4.0, NHA_RUONG_INTERIOR_SPEC.center.z + 7.2],
    ];
    stoneLanterns.forEach(([lx, lz], i) => {
      this.collisionWorld.addCircle(`col_stone_lantern_${i}`, lx, lz, 0.42, 'prop');
    });

    // Village swing frame (Đánh Đu) — 4 A-frame leg posts rotated 0.2 rad
    const swingSpot = MINIGAME_POSITIONS[2].position;
    const swCos = Math.cos(0.2);
    const swSin = Math.sin(0.2);
    let sl = 0;
    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-1.0, 1.0]) {
        const px = swingSpot.x + sx * swCos + sz * swSin;
        const pz = swingSpot.z - sx * swSin + sz * swCos;
        this.collisionWorld.addCircle(`col_swing_leg_${sl++}`, px, pz, 0.26, 'prop');
      }
    }

    // Cook hearths (all 4 COOK_POSITIONS)
    this.collisionWorld.addCircle(
      'col_cook_quan_tro',
      COOK_POSITIONS[0].position.x,
      COOK_POSITIONS[0].position.z,
      0.78,
      'interior_prop',
    );
    this.collisionWorld.addCircle(
      'col_cook_lang_an_yen',
      COOK_POSITIONS[1].position.x,
      COOK_POSITIONS[1].position.z,
      0.46,
      'interior_prop',
    );
    this.collisionWorld.addCircle(
      'col_cook_cho_noi',
      COOK_POSITIONS[2].position.x,
      COOK_POSITIONS[2].position.z,
      0.55,
      'prop',
    );
    this.collisionWorld.addCircle(
      'col_cook_lang_nha_la',
      COOK_POSITIONS[3].position.x,
      COOK_POSITIONS[3].position.z,
      0.55,
      'prop',
    );

    // Fortune stands (FORTUNE_POSITIONS[1] exterior & [2] interior; [0] sits on dinh altar)
    this.collisionWorld.addCircle(
      'col_fortune_chua_co',
      FORTUNE_POSITIONS[1].position.x,
      FORTUNE_POSITIONS[1].position.z,
      0.52,
      'prop',
    );
    this.collisionWorld.addCircle(
      'col_fortune_mieu_co',
      FORTUNE_POSITIONS[2].position.x,
      FORTUNE_POSITIONS[2].position.z,
      0.34,
      'interior_prop',
    );

    // Dice tables (Quán Trọ interior & Làng An Yên courtyard)
    this.collisionWorld.addBox(
      'col_dice_table_inn',
      MINIGAME_POSITIONS[0].position.x,
      MINIGAME_POSITIONS[0].position.z,
      0.82,
      0.62,
      0,
      'interior_prop',
    );
    this.collisionWorld.addBox(
      'col_dice_table_village',
      MINIGAME_POSITIONS[1].position.x,
      MINIGAME_POSITIONS[1].position.z,
      0.78,
      0.58,
      0.35,
      'prop',
    );

    // Floating market dock hut (72, 286) & Bát Tràng house (240, -261)
    this.collisionWorld.addBox('col_floating_market_hut', 72, 286, 2.3, 1.8, -Math.PI * 0.42, 'building');
    this.collisionWorld.addBox('col_bat_trang_house', 240, -261, 2.9, 2.2, 0.15, 'building');

    // Beach thatch umbrellas (poles)
    const umbrellas: Array<[number, number]> = [
      [20, 382],
      [58, 381],
      [74, 378],
    ];
    umbrellas.forEach(([ux, uz], i) => {
      this.collisionWorld.addCircle(`col_beach_umbrella_${i}`, ux, uz, 0.28, 'prop');
    });

    // Trạm Dịch parked ox-cart
    this.collisionWorld.addCircle('col_tram_dich_cart', -173, 330, 1.45, 'prop');

    // Hải Vân Quan right gate pillar (-229, 138)
    this.collisionWorld.addCircle('col_hai_van_pillar_r', -229, 138, 2.0, 'prop');

    // Decorative moored boats (kept clear of boatSpawnPos at docks!)
    const mooredSampans: Array<[number, number, number]> = [
      [81, -308, 1.3],
      [78, -320, 1.3],
      [83, -327, 1.3],
      [38, 282, 1.3],
      [29, 291, 1.3],
      [44, 298, 1.3],
      [34, 308, 1.3],
      [49, 285, 1.3],
      [25, 424, 1.85],
      [56, 430, 1.85],
      [42, 466, 1.85],
    ];
    mooredSampans.forEach(([bx, bz, br], i) => {
      this.collisionWorld.addCircle(`col_moored_boat_${i}`, bx, bz, br, 'boat');
    });
  }

  /** Mysterious ornate red-gold & jade merchant canopy stall — visible ONLY on Market Days / Rằm! */
  private buildMarketMerchantStall(): void {
    const g = new THREE.Group();
    g.name = 'mysterious_market_merchant_stall';
    const mx = MARKET_MERCHANT_POS.x;
    const mz = MARKET_MERCHANT_POS.z;
    const by = getWalkableHeight(mx, mz);

    const jadeSilkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#1b6f63', roughness: 0.62, metalness: 0.08 }),
    );
    const goldTrimMat = this.goldMat;

    // Platform base
    const rug = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.8, 0.14, 2.6)), this.redLacquerMat);
    rug.position.y = 0.07;
    rug.receiveShadow = true;
    g.add(rug);

    // Ornate carved counter
    const counter = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.8, 0.88, 0.95)), this.darkWoodMat);
    counter.position.set(0, 0.52, -0.3);
    counter.castShadow = true;
    counter.receiveShadow = true;
    g.add(counter);
    const runner = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.9, 0.08, 1.04)), goldTrimMat);
    runner.position.set(0, 0.96, -0.3);
    g.add(runner);

    // Rare treasure jars & lacquer chest on counter
    const chest = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.62, 0.4, 0.42)), this.redLacquerMat);
    chest.position.set(-0.78, 1.2, -0.3);
    const jar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.14, 0.46, 10)), this.cobaltMat);
    jar.position.set(0.65, 1.23, -0.3);
    g.add(chest, jar);

    // 4 gold-trimmed red lacquer posts
    for (const sx of [-1.72, 1.72]) {
      for (const sz of [-1.1, 1.1]) {
        const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.095, 2.95, 8)), this.redLacquerMat);
        post.position.set(sx, 1.5, sz);
        g.add(post);
      }
    }

    // Layered red-gold & jade pagoda canopy awning
    const canopy = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(2.75, 1.1, 4)), jadeSilkMat);
    canopy.rotation.y = Math.PI / 4;
    canopy.scale.set(1.22, 0.92, 0.88);
    canopy.position.y = 3.4;
    canopy.castShadow = true;
    g.add(canopy);
    const apex = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.24, 0)), goldTrimMat);
    apex.position.y = 4.02;
    g.add(apex);

    // Hanging golden/jade lanterns
    g.add(this.createHangingLantern(-1.6, 2.68, 1.05, '#ffd166', 0.78, 0.25, true));
    g.add(this.createHangingLantern(1.6, 2.68, 1.05, '#34d399', 0.78, 0.25, true));

    g.position.set(mx, by, mz);
    g.rotation.y = -0.32;
    this.marketMerchantGroup = g;
    this.root.add(g);

    this.syncMarketMerchantVisibility(this.store.getSnapshot().isMarketMerchantActive);
  }

  private syncMarketMerchantVisibility(active: boolean): void {
    this.marketMerchantActive = active;
    if (this.marketMerchantGroup) {
      this.marketMerchantGroup.visible = active;
    }
    if (active) {
      this.collisionWorld.addBox(
        'col_market_merchant_stall',
        MARKET_MERCHANT_POS.x,
        MARKET_MERCHANT_POS.z,
        1.65,
        0.95,
        -0.32,
        'market_stall',
      );
    } else {
      this.collisionWorld.removeById('col_market_merchant_stall');
    }
  }

  isMarketMerchantVisible(): boolean {
    return this.marketMerchantActive;
  }

  /** Subtle fishing spot props (wooden rod rack + woven bamboo basket) offset beside each spot. */
  private buildFishingSpotProps(): void {
    const basketParts: THREE.BufferGeometry[] = [];
    const poleParts: THREE.BufferGeometry[] = [];

    for (const fs of FISHING_SPOTS) {
      const sideX = -Math.sin(fs.facingYaw + Math.PI * 0.5);
      const sideZ = -Math.cos(fs.facingYaw + Math.PI * 0.5);
      const px = fs.position.x + sideX * 1.15;
      const pz = fs.position.z + sideZ * 1.15;
      const py = getWalkableHeight(px, pz);

      const b = new THREE.CylinderGeometry(0.24, 0.18, 0.34, 8);
      b.translate(px, py + 0.17, pz);
      basketParts.push(b);

      const r = new THREE.CylinderGeometry(0.025, 0.035, 2.4, 5);
      r.rotateZ(-0.35);
      r.rotateX(0.25);
      r.rotateY(fs.facingYaw);
      r.translate(px + Math.cos(fs.facingYaw) * 0.18, py + 1.05, pz - Math.sin(fs.facingYaw) * 0.18);
      poleParts.push(r);
    }
    const mb = safeMerge(basketParts);
    if (mb) this.root.add(new THREE.Mesh(this.trackGeo(mb), this.thatchMat));
    const mp = safeMerge(poleParts);
    if (mp) this.root.add(new THREE.Mesh(this.trackGeo(mp), this.bambooMat));
  }

  /** Cultural folk performance stages (woven mat + corner lantern + instrument stand). */
  private buildPerformanceStageProps(): void {
    const matStraw = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c49d56', roughness: 0.92 }));
    const rugParts: THREE.BufferGeometry[] = [];
    const wovenParts: THREE.BufferGeometry[] = [];
    const standParts: THREE.BufferGeometry[] = [];
    const bodyParts: THREE.BufferGeometry[] = [];
    const g = new THREE.Group();
    g.name = 'performance_stage_props';

    for (const st of PERFORMANCE_STAGES) {
      const by = getWalkableHeight(st.position.x, st.position.z);
      const cos = Math.cos(st.facingYaw);
      const sin = Math.sin(st.facingYaw);

      const rug = new THREE.BoxGeometry(3.2, 0.08, 2.4);
      rug.rotateY(st.facingYaw);
      rug.translate(st.position.x, by + 0.04, st.position.z);
      rugParts.push(rug);

      const woven = new THREE.BoxGeometry(2.85, 0.09, 2.05);
      woven.rotateY(st.facingYaw);
      woven.translate(st.position.x, by + 0.045, st.position.z);
      wovenParts.push(woven);

      const sx = st.position.x + 1.05 * cos - 0.75 * sin;
      const sz = st.position.z - 1.05 * sin - 0.75 * cos;
      const stand = new THREE.CylinderGeometry(0.1, 0.16, 0.72, 6);
      stand.translate(sx, by + 0.36, sz);
      standParts.push(stand);

      const body = new THREE.CylinderGeometry(0.24, 0.24, 0.09, 12);
      body.rotateX(Math.PI / 2);
      body.rotateY(st.facingYaw);
      body.translate(sx, by + 0.88, sz);
      bodyParts.push(body);

      const lx = st.position.x - 1.35 * cos - 0.95 * sin;
      const lz = st.position.z + 1.35 * sin - 0.95 * cos;
      g.add(this.createHangingLantern(lx, by + 1.4, lz, '#ffbe5c', 0.65, 0.18, true));
    }
    const mr = safeMerge(rugParts);
    if (mr) g.add(new THREE.Mesh(this.trackGeo(mr), this.redLacquerMat));
    const mw = safeMerge(wovenParts);
    if (mw) g.add(new THREE.Mesh(this.trackGeo(mw), matStraw));
    const ms = safeMerge(standParts);
    if (ms) g.add(new THREE.Mesh(this.trackGeo(ms), this.darkWoodMat));
    const mb = safeMerge(bodyParts);
    if (mb) g.add(new THREE.Mesh(this.trackGeo(mb), this.goldMat));
    this.root.add(g);
  }

  /** Exterior hearths at COOK_POSITIONS[2,3] + tall gentle rising kitchen smoke plumes visible from afar! */
  private buildCookingHearthBeacons(): void {
    const g = new THREE.Group();
    g.name = 'cooking_hearth_beacons';

    // Visible rustic outdoor hearths at Chợ Nổi & Làng Nhà Lá
    for (const idx of [2, 3]) {
      const cp = COOK_POSITIONS[idx].position;
      const by = getWalkableHeight(cp.x, cp.z);
      const base = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.52, 0.6, 0.56, 10)), this.stoneMat);
      base.position.set(cp.x, by + 0.28, cp.z);
      const pot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.28, 9, 7)), this.bronzeMat);
      pot.scale.set(1.08, 0.75, 1.08);
      pot.position.set(cp.x, by + 0.7, cp.z);
      g.add(base, pot);
    }
    this.root.add(g);

    // Tall gentle rising kitchen smoke plumes above all 4 inns/hearths for diegetic sight-navigation!
    const beaconSpecs: Array<{ x: number; y: number; z: number; maxScale: number; opacity: number }> = [
      { x: COOK_POSITIONS[0].position.x, y: INN_INTERIOR_SPEC.ceilingY + 2.2, z: COOK_POSITIONS[0].position.z, maxScale: 6.2, opacity: 0.24 },
      { x: COOK_POSITIONS[1].position.x, y: TEA_HOUSE_INTERIOR_SPEC.ceilingY + 1.8, z: COOK_POSITIONS[1].position.z, maxScale: 5.5, opacity: 0.22 },
      { x: COOK_POSITIONS[2].position.x, y: getWalkableHeight(COOK_POSITIONS[2].position.x, COOK_POSITIONS[2].position.z) + 1.2, z: COOK_POSITIONS[2].position.z, maxScale: 5.0, opacity: 0.22 },
      { x: COOK_POSITIONS[3].position.x, y: getWalkableHeight(COOK_POSITIONS[3].position.x, COOK_POSITIONS[3].position.z) + 1.2, z: COOK_POSITIONS[3].position.z, maxScale: 5.0, opacity: 0.22 },
    ];
    for (const bs of beaconSpecs) {
      const origin = new THREE.Vector3(bs.x, bs.y, bs.z);
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Sprite(
          this.trackMat(
            new THREE.SpriteMaterial({
              map: this.textures.smokeSprite,
              color: '#ebe4d6',
              transparent: true,
              opacity: bs.opacity,
              depthWrite: false,
            }),
          ),
        );
        sp.position.copy(origin);
        this.root.add(sp);
        this.smokePuffs.push({
          sprite: sp,
          origin: origin.clone(),
          age: i * 1.4,
          life: 5.6,
          driftX: 0.65,
          driftZ: -0.35,
          maxScale: bs.maxScale,
          baseOpacity: bs.opacity,
        });
      }
    }
  }

  /** Single InstancedMesh of subtle soft contact shadow discs under landmarks, stalls & props (1 draw call!). */
  private buildContactShadowDiscs(): void {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
      grad.addColorStop(0, 'rgba(18, 22, 16, 0.48)');
      grad.addColorStop(0.55, 'rgba(18, 22, 16, 0.2)');
      grad.addColorStop(1, 'rgba(18, 22, 16, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.disposables.push(tex);

    // Add major static props & stalls to contact shadow list
    const extras: Array<[number, number, number, number]> = [
      [161, -197, 6.4, 4.2], // market stall ne
      [162, -185, 6.4, 4.2], // market stall se
      [147, -203, 6.8, 4.2], // market stall n
      [141, -178, 6.4, 4.0], // market stall s
      [DRUM_POSITION.x, DRUM_POSITION.z, 3.6, 3.6],
      [WELL_POSITION.x, WELL_POSITION.z, 3.5, 3.5],
      [BELL_POSITION.x, BELL_POSITION.z, 5.2, 5.2],
      [BEACON_POSITION.x, BEACON_POSITION.z, 4.2, 4.2],
      [175, -112, 4.2, 4.2], // temple stupa
      [-173, 330, 3.4, 4.2], // tram dich cart
      [20, 382, 4.8, 4.8], // beach umbrella 1
      [58, 381, 4.8, 4.8], // beach umbrella 2
      [74, 378, 4.8, 4.8], // beach umbrella 3
      [11, -237, 8.2, 8.2], // village banyan
      [-68, -257, 8.0, 8.0], // dinh banyan
      [-211, -8, 6.2, 6.2], // grand peach tree
    ];
    for (const [x, z, sx, sz] of extras) {
      this.contactShadowPositions.push({ x, y: getWalkableHeight(x, z) + 0.04, z, sx, sz });
    }

    if (this.contactShadowPositions.length === 0) return;
    const geo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    geo.rotateX(-Math.PI / 2);
    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const mesh = new THREE.InstancedMesh(geo, mat, this.contactShadowPositions.length);
    mesh.name = 'prop_contact_shadows';
    const dummy = new THREE.Object3D();
    this.contactShadowPositions.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(p.sx, 1, p.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    this.root.add(mesh);
    this.instancedGroupsCount++;
  }

  /** Pooled rain droplet ripple rings on rivers & coastal bay around the player. */
  private buildRainRipplePool(): void {
    const count = 18;
    for (let i = 0; i < count; i++) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#e6f7fa',
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const mesh = new THREE.Mesh(this.rainRippleGeo, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.rainRipples.push({
        mesh,
        mat,
        x: 0,
        z: 0,
        age: 1.0,
        life: 0.9,
        maxScale: 3.2,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 10. Safety Checks & Instanced Nature Dressing (1200m!)
  // ---------------------------------------------------------------------------

  private isSpotSafeForObstacle(x: number, z: number, radius: number): boolean {
    if (this.collisionWorld.isPointBlocked(x, z, radius + 0.5)) return false;
    if (getBridgeDeckHeight(x, z) !== null) return false;
    if (getWharfDeckHeight(x, z) !== null) return false;
    if (isInWaterfallPool(x, z)) return false;
    if (getTerrainHeight(x, z) < WATER_LEVEL + 0.55) return false;
    if (z > COAST_START_Z - 14) return false;

    for (const b of INTERIOR_BUILDINGS) {
      if (
        Math.abs(x - b.center.x) < b.halfW + 3.4 + radius &&
        Math.abs(z - b.center.z) < b.halfD + b.rampLength + 3.2 + radius
      ) {
        return false;
      }
    }
    for (const lm of LANDMARKS) {
      if (Math.hypot(x - lm.waystonePos.x, z - lm.waystonePos.z) < radius + 3.0) return false;
    }
    for (const c of COLLECTIBLES) {
      if (Math.hypot(x - c.position.x, z - c.position.z) < radius + 2.2) return false;
    }
    return true;
  }

  private isClearForNature(x: number, z: number, radius = 0.8): boolean {
    for (const lm of LANDMARKS) {
      if (Math.hypot(x - lm.position.x, z - lm.position.z) < Math.min(28, lm.radius)) return false;
    }
    if (Math.hypot(x + 140, z + 185) < 52) return false; // rice terraces open
    if (Math.hypot(x + 180, z + 305) < 46) return false; // bamboo grove own area
    if (Math.hypot(x + 200, z + 15) < 42) return false; // peach orchard own area
    if (getRoadDistance(x, z) < 5.5 + radius) return false;
    return this.isSpotSafeForObstacle(x, z, radius);
  }

  private buildNatureDressing(): void {
    const rng = seeded(5102);
    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();

    // A. Deciduous canopy trees across 1200m
    const maxTrees = 340;
    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.44, 3.6, 6));
    trunkGeo.translate(0, 1.8, 0);
    const crownGeo = this.trackGeo(new THREE.IcosahedronGeometry(2.5, 1));
    const crownMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#6b9446', roughness: 0.9 }));
    const trunks = new THREE.InstancedMesh(trunkGeo, this.darkWoodMat, maxTrees);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, maxTrees);
    trunks.castShadow = false;
    crowns.castShadow = false;
    let tCount = 0;
    for (let i = 0; i < 3200 && tCount < maxTrees; i++) {
      const x = (rng() - 0.5) * 1020;
      const z = -520 + rng() * 880;
      const s = 0.8 + rng() * 0.95;
      const trunkR = 0.58 * Math.min(1.3, s);
      if (!this.isClearForNature(x, z, trunkR + 0.6)) continue;
      if (getRiverDistance(x, z) < getRiverWidth(z) * 0.5 + 5.8) continue;
      const y = getTerrainHeight(x, z);
      if (y > 28) continue;
      dummy.position.set(x, y - 0.2, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunks.setMatrixAt(tCount, dummy.matrix);
      dummy.position.set(x, y + 4.1 * s, z);
      dummy.updateMatrix();
      crowns.setMatrixAt(tCount, dummy.matrix);
      cTmp.setHSL(0.24 + rng() * 0.08, 0.42, 0.39 + rng() * 0.14);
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

    // B. Highland 2-tier pines on mountain ridges & perimeter
    const maxPines = 280;
    const pineTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.36, 0.58, 3.8, 6));
    pineTrunkGeo.translate(0, 1.8, 0);
    const tLow = new THREE.ConeGeometry(2.7, 4.4, 7); tLow.translate(0, 3.4, 0);
    const tHigh = new THREE.ConeGeometry(2.0, 4.3, 7); tHigh.translate(0, 5.9, 0);
    const pineGeo = this.trackGeo(safeMerge([tLow, tHigh]) ?? new THREE.ConeGeometry(2.5, 7.2, 7));
    const pineMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#476e49', roughness: 0.92 }));
    const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, this.darkWoodMat, maxPines);
    const pineCrowns = new THREE.InstancedMesh(pineGeo, pineMat, maxPines);
    let pCount = 0;
    for (let i = 0; i < 2600 && pCount < maxPines; i++) {
      const x = (rng() - 0.5) * 1080;
      const z = -540 + rng() * 880;
      const s = 0.85 + rng() * 1.15;
      const trunkR = 0.68 * Math.min(1.25, s);
      if (!this.isClearForNature(x, z, trunkR + 0.6)) continue;
      const y = getTerrainHeight(x, z);
      if (y < 14 && Math.abs(x) < 380 && z > -380) continue;
      dummy.position.set(x, y - 0.2, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(s * 0.9);
      dummy.updateMatrix();
      pineTrunks.setMatrixAt(pCount, dummy.matrix);
      pineCrowns.setMatrixAt(pCount, dummy.matrix);
      cTmp.setHSL(0.32 + rng() * 0.05, 0.28, 0.28 + rng() * 0.12);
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
    const maxRocks = 120;
    const rocks = new THREE.InstancedMesh(this.trackGeo(new THREE.DodecahedronGeometry(1.1, 0)), this.mossStoneMat, maxRocks);
    let rCount = 0;
    for (let i = 0; i < 1100 && rCount < maxRocks; i++) {
      const x = (rng() - 0.5) * 980;
      const z = -500 + rng() * 860;
      const s = 0.65 + rng() * 1.15;
      const rockR = 0.85 * s;
      if (!this.isClearForNature(x, z, rockR + 0.8)) continue;
      const y = getTerrainHeight(x, z);
      dummy.position.set(x, y + 0.1 * s, z);
      dummy.rotation.set(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5);
      dummy.scale.set(s, s * 0.64, s);
      dummy.updateMatrix();
      rocks.setMatrixAt(rCount, dummy.matrix);
      this.collisionWorld.addCircle(`col_rock_${rCount}`, x, z, rockR, 'rock');
      rCount++;
    }
    rocks.count = rCount;
    rocks.instanceMatrix.needsUpdate = true;
    this.root.add(rocks);
    this.instancedGroupsCount++;

    // D. Wildflowers across meadows (no colliders)
    const maxFlowers = 360;
    const flowers = new THREE.InstancedMesh(
      this.trackGeo(new THREE.DodecahedronGeometry(0.19, 0)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 })),
      maxFlowers,
    );
    const fPalette = ['#f8b8c8', '#f5da6a', '#fff6dc', '#b8d8f8'];
    let fCount = 0;
    for (let i = 0; i < 1400 && fCount < maxFlowers; i++) {
      const x = (rng() - 0.5) * 680;
      const z = -340 + rng() * 680;
      if (getRoadDistance(x, z) < 3.0 || getTerrainHeight(x, z) < WATER_LEVEL + 0.55) continue;
      dummy.position.set(x, getTerrainHeight(x, z) + 0.14, z);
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

  private buildKeyLights(): void {
    const specs: Array<{
      x: number; z: number; y: number; color: string; intensity: number; dist: number; dayFloor: number;
      kind: 'village' | 'wharf' | 'beacon' | 'interior' | 'normal';
    }> = [
      { x: 10, z: -237, y: getWalkableHeight(10, -237) + 4.5, color: '#ffad54', intensity: 14, dist: 24, dayFloor: 0.14, kind: 'village' },
      { x: 62, z: -255, y: getWalkableHeight(62, -255) + 5.8, color: '#ffa852', intensity: 10, dist: 24, dayFloor: 0.12, kind: 'normal' },
      { x: 96, z: -315, y: getWalkableHeight(96, -315) + 3.8, color: '#ff9642', intensity: 16, dist: 28, dayFloor: 0.12, kind: 'wharf' },
      { x: 115, z: 110, y: getWalkableHeight(115, 110) + 5.2, color: '#ff8a48', intensity: 18, dist: 28, dayFloor: 0.35, kind: 'normal' },
      { x: 205, z: 120, y: getWalkableHeight(205, 120) + 5.4, color: '#ffb050', intensity: 16, dist: 30, dayFloor: 0.25, kind: 'normal' },
      { x: BEACON_POSITION.x, z: BEACON_POSITION.z, y: getWalkableHeight(BEACON_POSITION.x, BEACON_POSITION.z) + 4.0, color: '#ffb34d', intensity: 30, dist: 48, dayFloor: 0.75, kind: 'beacon' },
    ];
    for (const s of specs) {
      const light = new THREE.PointLight(s.color, 0, s.dist, 1.45);
      light.position.set(s.x, s.y, s.z);
      this.root.add(light);
      this.keyPointLights.push({ light, baseIntensity: s.intensity, dayFloor: s.dayFloor, kind: s.kind });
    }
  }

  private buildQuestGuidePool(): void {
    const ringGeo = this.trackGeo(new THREE.RingGeometry(0.95, 1.25, 28));
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_QUEST_GUIDE_MARKERS; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const arrowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffd15c', transparent: true, opacity: 0.92, depthWrite: false }));
      const arrowMesh = new THREE.Mesh(this.arrowGeo, arrowMat);
      arrowMesh.position.y = 3.2;
      group.add(arrowMesh);
      const haloMat = this.trackMat(new THREE.SpriteMaterial({ map: this.textures.glowSprite, color: '#ffd15c', transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false }));
      const halo = new THREE.Sprite(haloMat);
      halo.position.y = 3.2;
      halo.scale.setScalar(2.4);
      group.add(halo);
      const ringMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffd15c', transparent: true, opacity: 0.5, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.y = 0.22;
      group.add(ringMesh);
      this.root.add(group);
      this.guideSlots.push({ group, arrowMesh, arrowMat, ringMesh, ringMat, halo, haloMat, active: false, basePos: new THREE.Vector3(), phase: i * 0.7, isTurnIn: false });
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
        const hex = m.color ?? (m.isTurnIn ? '#5ef29a' : '#ffd15c');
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
  // 11. Interactive Visual Triggers & Lantern Wish Launch
  // ---------------------------------------------------------------------------

  private spawnRingWave(x: number, y: number, z: number, colorHex: string, maxScale: number, life: number, delay = 0, riseSpeed = 0): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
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
      const mat = new THREE.SpriteMaterial({ map: this.textures.glowSprite, color: colorHex, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      const a = rng() * Math.PI * 2;
      sp.position.set(x + Math.cos(a) * rng() * 0.65, y, z + Math.sin(a) * rng() * 0.65);
      const bs = 0.45 + rng() * 0.45;
      sp.scale.setScalar(bs);
      this.root.add(sp);
      this.sparkleBursts.push({ sprite: sp, mat, vx: Math.cos(a) * speedXZ * (0.4 + rng() * 0.7), vy: speedY * (0.65 + rng() * 0.75), vz: Math.sin(a) * speedXZ * (0.4 + rng() * 0.7), age: 0, life: 1.2 + rng() * 1.1, baseScale: bs });
    }
  }

  triggerBellRing(): void {
    if (this.elapsedClock - this.lastBellTriggerTime < 0.25) return;
    this.lastBellTriggerTime = this.elapsedClock;
    this.bellSwingAmp = 0.34;
    this.bellSwingTime = 0;
    this.spawnRingWave(BELL_POSITION.x, BELL_POSITION.y + 1.8, BELL_POSITION.z, '#ffd978', 28, 2.2, 0);
  }

  triggerDrumBeat(): void {
    if (this.elapsedClock - this.lastDrumTriggerTime < 0.18) return;
    this.lastDrumTriggerTime = this.elapsedClock;
    this.drumPunch = 1.0;
    this.spawnRingWave(DRUM_POSITION.x, DRUM_POSITION.y + 1.15, DRUM_POSITION.z, '#ffb84d', 16, 1.4, 0);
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

  triggerLanternWishLaunch(_text?: string): void {
    const p = this.store.getSnapshot().playerPos;
    const g = new THREE.Group();
    const shadeMat = this.skyLanternBaseMat.clone();
    shadeMat.color.set('#ffe2a8');
    shadeMat.emissive.set('#ff88aa');
    const body = new THREE.Mesh(this.skyLanternGeo, shadeMat);
    g.add(body);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.textures.glowSprite, color: '#ff9ebb', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    halo.scale.setScalar(3.2);
    g.add(halo);
    g.position.set(p.x, p.y + 1.2, p.z);
    this.root.add(g);
    this.skyLanterns.push({ group: g, shadeMat, halo, age: 0, life: 20, vx: 0.25, vy: 1.4, vz: 0.35, phase: this.elapsedClock, isRiverWish: true });
    this.spawnSparkleBurst(p.x, p.y + 1.3, p.z, '#ffcf80', 14, 1.8, 2.6);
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
      g.add(new THREE.Mesh(this.skyLanternGeo, shadeMat));
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.textures.glowSprite, color: '#ffaa44', transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      halo.scale.setScalar(2.6);
      g.add(halo);
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + rng() * 0.6;
      const rad = 1.2 + rng() * 3.8;
      g.position.set(BEACON_POSITION.x + Math.cos(angle) * rad, BEACON_POSITION.y + 2.8 + rng() * 2.5, BEACON_POSITION.z + Math.sin(angle) * rad);
      this.root.add(g);
      this.skyLanterns.push({ group: g, shadeMat, halo, age: 0, life: 16 + rng() * 12, vx: (rng() - 0.5) * 1.1, vy: 1.8 + rng() * 1.2, vz: (rng() - 0.5) * 1.1, phase: rng() * Math.PI * 2 });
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
    this.relicFound = snap.relicsFoundCount > 0;
    this.syncMarketMerchantVisibility(snap.isMarketMerchantActive);
  }

  // ---------------------------------------------------------------------------
  // 12. Full Interactable Anchor Registry (ALL 24 Landmarks + Expansion 3.0!)
  // ---------------------------------------------------------------------------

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

    // Classic landmark ritual anchors
    anchors.push(
      { id: 'temple_bell', kind: 'bell', labelVi: 'Đại Hồng Chung', subLabelVi: 'Thỉnh chuông ngân giữa sườn non', position: { x: BELL_POSITION.x, y: BELL_POSITION.y + 1.4, z: BELL_POSITION.z }, maxDist: 4.5, available: true },
      { id: 'temple_incense', kind: 'incense', labelVi: 'Lư Hương Chính Điện', subLabelVi: 'Thắp nén hương trầm trong Chùa Cổ', position: { x: INCENSE_POSITION.x, y: INCENSE_POSITION.y + 1.1, z: INCENSE_POSITION.z }, maxDist: 3.4, available: true },
      { id: 'market_drum', kind: 'drum', labelVi: 'Trống Hội Chợ Phiên', subLabelVi: 'Đánh trống vang rộn cả khúc sông', position: { x: DRUM_POSITION.x, y: DRUM_POSITION.y + 1.4, z: DRUM_POSITION.z }, maxDist: 4.2, available: true },
      { id: 'waterfall_wishing_stone', kind: 'wishing_stone', labelVi: 'Đá Nguyện Ước Thác Bạc', subLabelVi: 'Gửi lời nguyện theo hơi nước hồ ngọc', position: { x: WISHING_STONE_POSITION.x, y: WISHING_STONE_POSITION.y + 1.3, z: WISHING_STONE_POSITION.z }, maxDist: 3.8, available: true },
      { id: 'peach_poem_stele', kind: 'poem_stele', labelVi: 'Bia Thơ Cổ Vườn Đào', subLabelVi: 'Đọc những vần thơ ngàn năm khắc đá', position: { x: POEM_STELE_POSITION.x, y: POEM_STELE_POSITION.y + 1.3, z: POEM_STELE_POSITION.z }, maxDist: 3.6, available: true },
      { id: 'village_well', kind: 'well', labelVi: 'Giếng Đá Cổ', subLabelVi: 'Kéo gầu nước mát làng quê xưa', position: { x: WELL_POSITION.x, y: WELL_POSITION.y + 1.1, z: WELL_POSITION.z }, maxDist: 3.4, available: true },
      { id: 'summit_beacon', kind: 'beacon', labelVi: this.beaconLit ? 'Thả đèn trời Đài Vọng Cổ' : 'Thắp sáng Đài Vọng Cổ', subLabelVi: 'Đốt lửa thiêng & thả đèn trời', position: { x: BEACON_POSITION.x, y: BEACON_POSITION.y + 1.6, z: BEACON_POSITION.z }, maxDist: 4.6, available: true },
      { id: 'cham_relic', kind: 'relic', labelVi: 'Cổ Vật Tháp Chăm', subLabelVi: this.relicFound ? 'Đã ghi nhận cổ vật' : 'Khám phá cổ vật trên bệ thờ', position: { x: RELIC_POSITION.x, y: RELIC_POSITION.y + 1.5, z: RELIC_POSITION.z }, maxDist: 3.5, available: !this.relicFound },
      { id: 'ong_dia_shrine', kind: 'spirit_shrine', labelVi: 'Miếu Thờ Ông Địa', subLabelVi: 'Khấn lễ bình an nơi miếu cổ sương mù', position: { x: ONG_DIA_SHRINE_POS.x, y: ONG_DIA_SHRINE_POS.y + 1.3, z: ONG_DIA_SHRINE_POS.z }, maxDist: 3.4, available: true },
    );

    // Expansion 3.0 activities & exploration anchors
    for (const sk of SKETCH_SPOTS) {
      anchors.push({ id: sk.id, kind: 'sketch', labelVi: sk.labelVi, subLabelVi: 'Ký họa phong cảnh vào sổ tay', position: { ...sk.position }, maxDist: 3.8, available: true });
    }
    for (const fp of FORTUNE_POSITIONS) {
      anchors.push({ id: fp.id, kind: 'fortune', labelVi: fp.labelVi, subLabelVi: 'Lắc ống xin xăm cầu duyên lành', position: { ...fp.position }, maxDist: 3.4, available: true });
    }
    for (const cp of COOK_POSITIONS) {
      anchors.push({ id: cp.id, kind: 'cook', labelVi: cp.labelVi, subLabelVi: 'Nấu món ngon ba miền', position: { ...cp.position }, maxDist: 3.4, available: true });
    }
    for (const tp of TRADE_POSITIONS) {
      anchors.push({ id: tp.id, kind: 'trade', labelVi: tp.labelVi, subLabelVi: 'Mua bán đặc sản Bắc – Trung – Nam', position: { ...tp.position }, maxDist: 3.8, available: true });
    }
    for (const mp of MINIGAME_POSITIONS) {
      const kind: InteractableKind =
        mp.kind === 'dice' ? 'minigame_dice' : mp.kind === 'swing' ? 'minigame_swing' : 'minigame_lantern';
      anchors.push({ id: mp.id, kind, labelVi: mp.labelVi, subLabelVi: 'Trò chơi dân gian Việt Nam', position: { ...mp.position }, maxDist: 3.8, available: true });
    }
    for (const dk of DOCK_POSITIONS) {
      anchors.push({ id: dk.id, kind: 'dock', labelVi: dk.labelVi, subLabelVi: 'Hạ thủy thuyền / xuồng du ngoạn', position: { ...dk.position }, maxDist: 4.5, available: true });
    }
    for (const fs of FISHING_SPOTS) {
      anchors.push({ id: fs.id, kind: 'fishing_spot', labelVi: fs.labelVi, subLabelVi: 'Buông cần câu cá thư giãn', position: { ...fs.position }, maxDist: 3.8, available: true });
    }
    for (const st of PERFORMANCE_STAGES) {
      anchors.push({ id: st.id, kind: 'performance_stage', labelVi: st.labelVi, subLabelVi: `Nghe / biểu diễn ${st.instrumentVi}`, position: { ...st.position }, maxDist: 3.8, available: true });
    }
    for (const seat of SEAT_SPOTS) {
      anchors.push({ id: seat.id, kind: 'seat', labelVi: seat.labelVi, subLabelVi: seat.subLabelVi ?? 'Ngồi nghỉ ngơi thư giãn', position: { x: seat.position.x, y: seat.position.y + 0.55, z: seat.position.z }, maxDist: seat.interior ? 2.6 : 3.2, available: true });
    }

    return anchors;
  }

  // ---------------------------------------------------------------------------
  // 13. Per-Frame Animation Update (dynamic water level + festivals!)
  // ---------------------------------------------------------------------------

  update(
    dt: number,
    elapsedSec: number,
    playerPos: Vec3,
    timeState: TimeOfDayState,
    calendarWeather?: CalendarWeatherState,
    floodActive?: boolean,
  ): void {
    this.elapsedClock = elapsedSec;
    const targetNight = computeNightFactor(timeState.hour);
    this.currentNightFactor += (targetNight - this.currentNightFactor) * Math.min(1, dt * 4);
    const nf = this.currentNightFactor;

    const isFlood = floodActive ?? calendarWeather?.floodActive ?? false;
    const targetWater = getEffectiveWaterLevel(isFlood);
    this.currentWaterLevel += (targetWater - this.currentWaterLevel) * Math.min(1, dt * 1.4);
    this.riverWaterMesh.position.y = this.currentWaterLevel;
    this.bayWaterMesh.position.y = this.currentWaterLevel;

    // Shaders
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

    // Boats follow dynamic flood water height
    for (const b of this.boats) {
      const base = b.followsWaterLevel ? this.currentWaterLevel + b.baseY : b.baseY;
      b.group.position.y = base + Math.sin(elapsedSec * 1.15 + b.phase) * 0.09;
      b.group.rotation.z = b.baseRotZ + Math.sin(elapsedSec * 0.85 + b.phase) * 0.035;
      b.group.rotation.x = b.baseRotX + Math.cos(elapsedSec * 0.7 + b.phase) * 0.02;
    }

    // Festivals: Rằm Tháng Bảy floating hoa đăng + Tết garlands
    const isRam = calendarWeather?.festival === 'ram_thang_bay';
    const isTet = calendarWeather?.festival === 'tet';
    this.tetDecorGroup.visible = isTet;

    const showLotus = isRam || nf > 0.35;
    for (let i = 0; i < this.lotusLanterns.length; i++) {
      const ll = this.lotusLanterns[i];
      const active = isRam || i % 3 === 0;
      ll.group.visible = showLotus && active;
      if (!ll.group.visible) continue;
      const z = ((ll.zBase + elapsedSec * ll.speed + 360) % 720) - 360;
      const cx = getRiverCenterX(z);
      const hw = getRiverWidth(z) * 0.5;
      ll.group.position.set(
        cx + ll.xRatio * hw,
        this.currentWaterLevel + 0.06 + Math.sin(elapsedSec * 2.1 + ll.phase) * 0.04,
        z,
      );
      const intensity = isRam ? 1.85 : 1.05;
      ll.mat.emissiveIntensity = intensity + Math.sin(elapsedSec * 3.0 + ll.phase) * 0.25;
      (ll.halo.material as THREE.SpriteMaterial).opacity = isRam ? 0.62 : 0.32;
    }

    // Subtle wind sway
    if (this.bambooCanopyMesh) {
      this.bambooCanopyMesh.position.x = Math.sin(elapsedSec * 0.85) * 0.16;
      this.bambooCanopyMesh.position.z = Math.cos(elapsedSec * 0.62) * 0.1;
    }
    if (this.riceStalksMesh) this.riceStalksMesh.position.x = Math.sin(elapsedSec * 1.45) * 0.05;
    if (this.coconutCrownsMesh) this.coconutCrownsMesh.position.x = Math.sin(elapsedSec * 0.95) * 0.14;

    // Animated village swing (đánh đu)
    if (this.swingPivot) {
      this.swingPivot.rotation.x = Math.sin(elapsedSec * 1.35) * 0.38;
    }

    // Glowing Cham relic orb & inn cooking hearth flicker
    if (this.relicOrb && this.relicHalo) {
      this.relicOrb.visible = !this.relicFound;
      this.relicHalo.visible = !this.relicFound;
      this.relicOrb.rotation.y += dt * 1.2;
      this.relicOrb.position.y = CHAM_TOWER_INTERIOR_SPEC.floorY + 1.85 + Math.sin(elapsedSec * 2.4) * 0.14;
      this.relicHalo.position.y = this.relicOrb.position.y;
    }
    if (this.hearthEmberMat) {
      this.hearthEmberMat.emissiveIntensity = 1.9 + Math.sin(elapsedSec * 8.5) * 0.35;
    }

    // Drifting peach petals
    if (this.peachPetals && this.peachPetalBasePos && this.peachPetalSeeds) {
      const attr = this.peachPetals.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const seed = this.peachPetalSeeds[i];
        const fall = ((elapsedSec * 0.8 + seed) % 6.8);
        attr.setXYZ(
          i,
          this.peachPetalBasePos[i * 3] + Math.sin(elapsedSec * 0.9 + seed) * 1.8,
          this.peachPetalBasePos[i * 3 + 1] - fall * 0.7 + 2.4,
          this.peachPetalBasePos[i * 3 + 2] + Math.cos(elapsedSec * 0.75 + seed * 1.1) * 1.6,
        );
      }
      attr.needsUpdate = true;
    }

    // Auto temple bell chime at dawn (05:30) and dusk (18:00) crossings
    if (this.lastTimeHour >= 0) {
      const prevH = this.lastTimeHour;
      const currH = timeState.hour;
      const deltaH = currH - prevH;
      if (deltaH > 0 && deltaH < 1.0) {
        if ((prevH < 5.5 && currH >= 5.5) || (prevH < 18.0 && currH >= 18.0)) {
          this.triggerBellRing();
        }
      }
    }
    this.lastTimeHour = timeState.hour;

    // Mysterious Market-Day Merchant Stall visibility sync
    const merchantShouldShow = calendarWeather
      ? Boolean(calendarWeather.isMarketDay || calendarWeather.festival === 'ram_thang_bay')
      : this.store.getSnapshot().isMarketMerchantActive;
    if (merchantShouldShow !== this.marketMerchantActive) {
      this.syncMarketMerchantVisibility(merchantShouldShow);
    }

    // Hội An dusk lantern glow clusters
    for (let i = 0; i < this.duskClusterHalos.length; i++) {
      const halo = this.duskClusterHalos[i];
      const flicker = 0.9 + Math.sin(elapsedSec * 1.9 + i * 1.4) * 0.1;
      (halo.material as THREE.SpriteMaterial).opacity = (0.04 + nf * 0.34) * flicker;
    }

    // Pooled rain droplet ripples on river/bay surface around player
    const isRaining = calendarWeather?.weather === 'rain' || calendarWeather?.weather === 'flood';
    if (isRaining) {
      this.rainRippleSpawnTimer -= dt;
      if (this.rainRippleSpawnTimer <= 0) {
        this.rainRippleSpawnTimer = 0.045;
        const slot = this.rainRipples.find((r) => r.age >= r.life);
        if (slot) {
          for (let attempt = 0; attempt < 5; attempt++) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 2.0 + Math.random() * 20.0;
            const rx = playerPos.x + Math.cos(ang) * rad;
            const rz = playerPos.z + Math.sin(ang) * rad;
            if (getTerrainHeight(rx, rz) < this.currentWaterLevel - 0.06) {
              slot.x = rx;
              slot.z = rz;
              slot.age = 0;
              slot.life = 0.65 + Math.random() * 0.45;
              slot.maxScale = 2.4 + Math.random() * 2.2;
              break;
            }
          }
        }
      }
    }
    for (const rr of this.rainRipples) {
      if (rr.age < rr.life) {
        rr.age += dt;
        const p = rr.age / rr.life;
        if (p >= 1) {
          rr.mesh.visible = false;
        } else {
          rr.mesh.visible = true;
          rr.mesh.position.set(rr.x, this.currentWaterLevel + 0.045, rr.z);
          rr.mesh.scale.setScalar(0.5 + p * rr.maxScale);
          rr.mat.opacity = (1 - p) * 0.52;
        }
      } else {
        rr.mesh.visible = false;
      }
    }

    // Lanterns
    for (const l of this.lanterns) {
      if (l.alwaysWarm) {
        l.shadeMat.emissiveIntensity = 1.25 + nf * 0.8;
        (l.halo.material as THREE.SpriteMaterial).opacity = 0.34 + nf * 0.25;
      } else {
        l.shadeMat.emissiveIntensity = 0.2 + nf * l.baseIntensity;
        (l.halo.material as THREE.SpriteMaterial).opacity = 0.08 + nf * 0.48;
      }
    }

    let litCount = 0;
    for (const wl of this.wharfLanterns) {
      if (wl.lit) litCount++;
      wl.shadeMat.emissiveIntensity += ((wl.lit ? 1.55 + nf * 0.9 : 0.0) - wl.shadeMat.emissiveIntensity) * Math.min(1, dt * 6);
      const hm = wl.halo.material as THREE.SpriteMaterial;
      hm.opacity += ((wl.lit ? 0.36 + nf * 0.42 : 0.0) - hm.opacity) * Math.min(1, dt * 6);
    }

    for (const kp of this.keyPointLights) {
      let target = kp.baseIntensity * (kp.dayFloor + nf * (1.0 - kp.dayFloor * 0.5));
      if (kp.kind === 'wharf') target *= 0.2 + (litCount / 4) * 1.15;
      else if (kp.kind === 'beacon') target = this.beaconLit ? kp.baseIntensity * (0.75 + nf * 0.65) : 0.0;
      else if (kp.kind === 'interior') target = kp.baseIntensity * (kp.dayFloor + nf * 0.35);
      kp.light.intensity += (target - kp.light.intensity) * Math.min(1, dt * 4);
    }

    for (const ws of this.waystones) {
      const pulse = 0.85 + Math.sin(elapsedSec * 2.2) * 0.15;
      ws.runeMat.opacity = ws.discovered ? 0.88 * pulse : 0.34 * pulse;
      ws.haloMat.opacity = ws.discovered ? 0.62 * pulse : 0.16 * pulse;
      ws.capLightMat.emissiveIntensity = ws.discovered ? 1.25 * pulse : 0.14;
    }

    for (const c of this.collectibles) {
      if (c.collected) continue;
      c.group.position.y = c.baseY + Math.sin(elapsedSec * 2.1 + c.phase) * 0.16;
      c.group.rotation.y += dt * 1.05;
    }

    this.incenseGlowBoost = Math.max(0, this.incenseGlowBoost - dt * 0.45);
    if (this.incenseEmberMat) this.incenseEmberMat.emissiveIntensity = 1.8 + this.incenseGlowBoost * 3.0;
    for (const sp of this.smokePuffs) {
      sp.age += dt;
      if (sp.age >= sp.life) sp.age -= sp.life;
      const p = sp.age / sp.life;
      sp.sprite.position.set(
        sp.origin.x + sp.driftX * p * 2.2 + Math.sin(elapsedSec * 1.1 + p * 4) * 0.18,
        sp.origin.y + p * 2.9,
        sp.origin.z + sp.driftZ * p * 1.8,
      );
      sp.sprite.scale.setScalar(0.45 + p * sp.maxScale);
      (sp.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI) * sp.baseOpacity;
    }

    for (const mp of this.mistPuffs) {
      mp.age += dt;
      if (mp.age >= mp.life) mp.age -= mp.life;
      const p = mp.age / mp.life;
      mp.sprite.position.set(mp.origin.x + mp.vx * p * 4.2, mp.origin.y + mp.vy * p * 3.2, mp.origin.z + mp.vz * p * 2.8);
      mp.sprite.scale.setScalar(mp.baseScale * (0.75 + p * 0.95));
      (mp.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI) * 0.38;
    }

    this.wishingGlowBoost = Math.max(0, this.wishingGlowBoost - dt * 0.4);
    if (this.wishingRuneMat) this.wishingRuneMat.opacity = 0.5 + Math.sin(elapsedSec * 2.4) * 0.12 + this.wishingGlowBoost * 0.45;
    this.poemGlowBoost = Math.max(0, this.poemGlowBoost - dt * 0.38);
    if (this.poemGlowMat) this.poemGlowMat.emissiveIntensity = 0.22 + this.poemGlowBoost * 1.25;

    if (this.bellPivot && this.bellSwingAmp > 0.001) {
      this.bellSwingTime += dt;
      this.bellPivot.rotation.z = Math.sin(this.bellSwingTime * 4.8) * this.bellSwingAmp;
      this.bellSwingAmp *= Math.exp(-dt * 0.65);
    } else if (this.bellPivot) this.bellPivot.rotation.z = 0;

    if (this.drumBodyGroup && this.drumPunch > 0.005) {
      this.drumPunch = Math.max(0, this.drumPunch - dt * 3.2);
      const vib = 1.0 + Math.sin(elapsedSec * 42) * 0.09 * this.drumPunch;
      this.drumBodyGroup.scale.set(1.0 + 0.06 * this.drumPunch, vib, vib);
    } else if (this.drumBodyGroup) this.drumBodyGroup.scale.set(1, 1, 1);

    for (let i = this.ringWaves.length - 1; i >= 0; i--) {
      const rw = this.ringWaves[i];
      rw.age += dt;
      if (rw.age < 0) { rw.mesh.visible = false; continue; }
      rw.mesh.visible = true;
      const p = rw.age / rw.life;
      if (p >= 1) { this.root.remove(rw.mesh); rw.mat.dispose(); this.ringWaves.splice(i, 1); continue; }
      rw.mesh.scale.setScalar(0.8 + p * rw.maxScale);
      rw.mesh.position.y += rw.riseSpeed * dt;
      rw.mat.opacity = (1 - p) * 0.72;
    }

    for (let i = this.sparkleBursts.length - 1; i >= 0; i--) {
      const sb = this.sparkleBursts[i];
      sb.age += dt;
      if (sb.age >= sb.life) { this.root.remove(sb.sprite); sb.mat.dispose(); this.sparkleBursts.splice(i, 1); continue; }
      const p = sb.age / sb.life;
      sb.sprite.position.x += sb.vx * dt;
      sb.sprite.position.y += sb.vy * dt;
      sb.sprite.position.z += sb.vz * dt;
      sb.vy -= dt * 0.85;
      sb.mat.opacity = (1 - p) * 0.95;
      sb.sprite.scale.setScalar(sb.baseScale * (1 - p * 0.55));
    }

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

    if (this.beaconCoreMat && this.beaconHalo && this.beaconFlameGroup) {
      const flicker = 0.88 + Math.sin(elapsedSec * 9.0) * 0.12;
      this.beaconCoreMat.emissiveIntensity = this.beaconLit ? 2.4 * flicker : 0.12;
      (this.beaconHalo.material as THREE.SpriteMaterial).opacity = this.beaconLit ? (0.48 + nf * 0.32) * flicker : 0.04;
      this.beaconFlameGroup.scale.setScalar(this.beaconLit ? 1.0 + Math.sin(elapsedSec * 5) * 0.06 : 0.65);
    }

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
    interiors: number;
    shadowCasters: number;
  } {
    let meshes = 0;
    let shadowCasters = 0;
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshes++;
        if (obj.castShadow) shadowCasters++;
      }
    });
    return {
      meshes,
      instancedGroups: this.instancedGroupsCount,
      collectiblesVisible: this.collectibles.filter((c) => !c.collected).length,
      skyLanternsActive: this.skyLanterns.length,
      colliders: this.collisionWorld.getCount(),
      questGuideMarkersActive: this.guideSlots.filter((s) => s.active).length,
      interiors: INTERIOR_BUILDINGS.length,
      shadowCasters,
    };
  }

  dispose(): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers.length = 0;
    for (const rw of this.ringWaves) { this.root.remove(rw.mesh); rw.mat.dispose(); }
    this.ringWaves.length = 0;
    for (const sb of this.sparkleBursts) { this.root.remove(sb.sprite); sb.mat.dispose(); }
    this.sparkleBursts.length = 0;
    for (const sl of this.skyLanterns) { this.root.remove(sl.group); sl.shadeMat.dispose(); sl.halo.material.dispose(); }
    this.skyLanterns.length = 0;
    this.scene.remove(this.root);
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.textures.dispose();
  }
}
