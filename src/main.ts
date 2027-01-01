import * as THREE from 'three';
import { AudioEngine } from './audio/AudioEngine';
import {
  CA_DAO_LIST,
  GEAR_ITEMS,
  RARE_MARKET_ITEMS,
  RECIPES,
  TRADE_GOODS,
  VEHICLE_LABELS_VI,
  VEHICLE_PRICES,
  getFortuneSlipById,
} from './data/culture';
import { DIALOGUE_GRAPHS } from './data/dialogues';
import { TRAVELER_NPCS_LIST } from './data/npcs';
import { QUESTS } from './data/quests';
import { CameraRig } from './entities/CameraRig';
import { NpcManager, type ActiveConversationInfo } from './entities/NpcManager';
import { PlayerController, type InteractableCandidate } from './entities/PlayerController';
import { eventBus } from './state/EventBus';
import { gameState, getTimePhase } from './state/GameState';
import { saveSystem } from './state/SaveSystem';
import { advanceCalendarDay, setManualWeather } from './systems/CalendarWeather';
import { DialogueRunner } from './systems/DialogueRunner';
import { FishingController } from './systems/Fishing';
import {
  DICE_FACES,
  buyGear,
  buyGood,
  buyRareMarketItem,
  buyVehicle,
  cookRecipe,
  drawFortuneSlip,
  eatDish,
  evaluateSwingTiming,
  getBuyPrice,
  getSellPrice,
  launchLanternWish,
  performSketch,
  rollBauCua,
  rollDiceGame,
  sellGood,
} from './systems/LifestyleSystems';
import { QuestSystem } from './systems/QuestSystem';
import { RoadEventsSystem } from './systems/RoadEvents';
import { captureAndSaveSketch, getSketchImage } from './systems/SketchCapture';
import {
  ALL_BAU_CUA_FACES,
  ALL_VEHICLE_MODES,
  type ActivityModalKind,
  type BauCuaFace,
  type CalendarWeatherState,
  type CameraViewMode,
  type FishingState,
  type GameStateSnapshot,
  type InteractableTarget,
  type LandmarkId,
  type NpcBubbleEvent,
  type NpcId,
  type NpcRuntimeSnapshot,
  type PlayerActionKind,
  type PricedTradeGood,
  type QuestGuideMarker,
  type QuestMarkerMode,
  type RegionZone,
  type RoadEventKind,
  type RoadEventState,
  type TimeOfDayPhase,
  type Vec3,
  type VehicleMode,
  type WorldCollisionCircle,
} from './types';
import {
  UIManager,
  type ActivityModalData,
  type BauCuaResult,
  type DiceRollResult,
  type QuestTrackerInfo,
  type SwingGameResult,
} from './ui/UIManager';
import { AtmosphereManager } from './world/Atmosphere';
import {
  BEACON_POSITION,
  BELL_POSITION,
  BRIDGES,
  COLLECTIBLES,
  DRUM_POSITION,
  FISHING_SPOTS,
  INCENSE_POSITION,
  INTERIOR_BUILDINGS,
  LANDMARKS,
  ONG_DIA_SHRINE_POS,
  PERFORMANCE_STAGES,
  POEM_STELE_POSITION,
  RELIC_POSITION,
  SEAT_SPOTS,
  SKETCH_SPOTS,
  WATER_LEVEL,
  WISHING_STONE_POSITION,
  getEffectiveWaterLevel,
  getGroundedPos,
  getLandmarkById,
  getNearestLandmark,
  getTerrainHeight,
  getWalkableHeight,
} from './world/TerrainHeight';
import { WildlifeManager } from './world/Wildlife';
import { WorldManager } from './world/WorldBuilder';

// ---------------------------------------------------------------------------
// Constants & Helpers
// ---------------------------------------------------------------------------

const DAY_CYCLE_HOURS_PER_SEC = 24 / 600; // 10 minutes per full 24h cycle
const AUTOSAVE_INTERVAL_SEC = 60;
const GUIDE_REFRESH_INTERVAL_SEC = 0.2; // 5 Hz calm cadence for moving NPC markers
const COLLECTIBLE_BY_ID = new Map(COLLECTIBLES.map((c) => [c.id, c]));
const SEAT_BY_ID = new Map(SEAT_SPOTS.map((s) => [s.id, s]));
const SKETCH_BY_ID = new Map(SKETCH_SPOTS.map((s) => [s.id, s]));
const PERFORMANCE_STAGE_BY_ID = new Map(PERFORMANCE_STAGES.map((s) => [s.id, s]));
const TRAVELER_ID_SET = new Set<string>(TRAVELER_NPCS_LIST.map((n) => n.id));

const REGION_ORIGIN_LABELS: Readonly<Record<RegionZone, string>> = {
  north: 'Bắc Bộ',
  central: 'Miền Trung',
  south: 'Nam Bộ',
  mountain: 'Miền Núi',
};

const VEHICLE_EFFECT_VI: Readonly<Record<VehicleMode, string>> = {
  foot: 'Bước chân tự do, có thể bơi qua sông và vào mọi nội thất',
  sampan: 'Chèo dọc sông Bắc – Trung – Nam, len lỏi Chợ Nổi',
  horse: 'Phi nhanh dọc đường thiên lý Bắc – Trung – Nam',
  ox_cart: 'Chở hàng êm ái, tiết kiệm thể lực đường xa',
  sailboat: 'Lướt sóng sông lớn và dong buồm ra Vịnh Biển Ngọc',
};

const DIGIT_TO_VEHICLE: Readonly<Record<string, VehicleMode>> = {
  Digit1: 'foot',
  Digit2: 'horse',
  Digit3: 'ox_cart',
  Digit4: 'sampan',
  Digit5: 'sailboat',
};

const POEM_COUPLETS: readonly string[] = [
  '“Đào rơi trước gác hương còn đọng, / Mây trắng lưng đèo gió vẫn ngân.”',
  '“Một tiếng chuông chùa tan sương sớm, / Đôi bờ sông biếc giữ hồn quê.”',
  '“Thác bạc tuôn dài theo vách đá, / Lữ khách dừng chân gửi mộng lành.”',
  '“Đèo Mây gió lộng nhìn ra biển, / Một dải non sông thắm nghĩa tình.”',
];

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

interface DebugGameBridge {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  getSnapshot: () => GameStateSnapshot;
  getNpcSnapshots: () => NpcRuntimeSnapshot[];
  getNpcCount: () => number;
  getLandmarkCount: () => number;
  getColliderCount: () => number;
  getInteriorCount: () => number;
  getBridgeCount: () => number;
  getWildlifeCount: () => number;
  getTravelerCount: () => number;
  getCameraMode: () => CameraViewMode;
  setCameraMode: (mode: CameraViewMode) => void;
  getVehicleMode: () => VehicleMode;
  setVehicleMode: (mode: VehicleMode, force?: boolean) => boolean;
  unlockAllVehiclesForTest: () => void;
  isPlayerSitting: () => boolean;
  isPlayerSwimming: () => boolean;
  isPlayerSheltered: () => boolean;
  getEffectiveWaterLevel: () => number;
  setWeatherMood: (partial: Partial<CalendarWeatherState>) => void;
  openActivity: (activity: ActivityModalKind) => void;
  getActiveGuideMarkers: () => QuestGuideMarker[];
  getActiveConversations: () => ActiveConversationInfo[];
  getWorldCounts: () => ReturnType<WorldManager['getDebugCounts']>;
  getAudioEnergy: () => number;
  isAudioUnlocked: () => boolean;
  getInteractables: () => InteractableCandidate[];
  getInteractableAnchors: () => InteractableCandidate[];
  setHour: (h: number) => void;
  teleportTo: (x: number, z: number, yaw?: number) => void;
  teleportToLandmark: (id: LandmarkId) => void;
  triggerBell: () => void;
  triggerBeacon: () => void;
  saveNow: () => boolean;
  getTimePhase: () => TimeOfDayPhase;
  // Expansion 3.5 ("Thổi Hồn") hooks
  getWildlifeStates: () => {
    buffaloes: ReturnType<WildlifeManager['getBuffaloStates']>;
    storks: ReturnType<WildlifeManager['getStorkStates']>;
    chickens: ReturnType<WildlifeManager['getChickenStates']>;
  };
  getDynamicColliderCount: () => number;
  getMarketMerchantVisible: () => boolean;
  getActiveActionAnim: () => PlayerActionKind | null;
  isCinematicActive: () => boolean;
  isMusicMomentActive: () => boolean;
  getMusicGain: () => number;
  forceRoadEvent: (kind?: RoadEventKind) => RoadEventState;
  forceFishingBite: () => void;
  getFishingState: () => FishingState;
  getSketchCount: () => number;
  getSketchImage: (id: string) => Promise<string | null>;
  getLastTradePrices: () => PricedTradeGood[];
  triggerMusicMoment: (
    reason: 'discovery' | 'sit' | 'dusk_dawn' | 'elevation' | 'performance' | 'sketch',
  ) => void;
  isHudHidden: () => boolean;
  setHudHidden: (b: boolean) => void;
  getQuestMarkerMode: () => QuestMarkerMode;
  setQuestMarkerMode: (m: QuestMarkerMode) => void;
}

declare global {
  interface Window {
    __GAME__?: DebugGameBridge;
  }
}

// ---------------------------------------------------------------------------
// Application Bootstrap
// ---------------------------------------------------------------------------

function bootstrap(): void {
  const appRootEl = document.getElementById('app');
  const canvasEl = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!appRootEl || !canvasEl) {
    throw new Error('Không tìm thấy #app hoặc #game-canvas trong index.html.');
  }
  const appRoot: HTMLElement = appRootEl;
  const canvas: HTMLCanvasElement = canvasEl;

  // Renderer (preserveDrawingBuffer: true for Photo Mode PNG capture & Playwright screenshots)
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  // Scene & Camera (far = 1300 for 1200m Thiên Lý Việt Nam + 860m sky dome & coastal horizon)
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    55,
    Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
    0.2,
    1300,
  );

  // Core Managers & Unified CollisionWorld
  const atmosphere = new AtmosphereManager(scene, renderer);
  const worldManager = new WorldManager(scene, gameState);
  const wildlife = new WildlifeManager(scene, eventBus);
  const collisionWorld = worldManager.getCollisionWorld();

  const player = new PlayerController(scene, gameState);
  player.setCollisionWorld(collisionWorld);

  const cameraRig = new CameraRig(camera, canvas);
  cameraRig.setCollisionWorld(collisionWorld);

  const audio = new AudioEngine(gameState);
  const questSystem = new QuestSystem(gameState);
  const dialogueRunner = new DialogueRunner(gameState, questSystem, DIALOGUE_GRAPHS);
  const npcManager = new NpcManager(scene, gameState, questSystem, collisionWorld);
  const fishing = new FishingController(gameState);
  const roadEvents = new RoadEventsSystem(gameState);

  let activeDialogueNpcId: NpcId | null = null;
  let lastAutosaveElapsed = 0;
  let lastGuideRefreshElapsed = -1;
  let guideDirty = true;
  let latestGuideMarkers: QuestGuideMarker[] = [];
  let latestPricedGoods: PricedTradeGood[] = [];
  let lastPriceLandmarkId: LandmarkId = 'lang_an_yen';
  let fishingStartPos: Vec3 | null = null;
  let sketchInFlight = false;
  let sitElapsedSec = 0;
  let sitMomentTriggered = false;
  let elevationMomentTriggered = false;
  let contextLost = false;
  let rafId: number | null = null;

  // Live NPC bubbles tracked via EventBus for smooth viewport projection
  const activeBubbles = new Map<NpcId, NpcBubbleEvent>();

  function getActiveLandmarkId(): LandmarkId {
    const snap = gameState.getSnapshot();
    if (snap.currentLandmark) return snap.currentLandmark;
    const p = player.getPosition();
    return getNearestLandmark(p.x, p.z).landmark.id;
  }

  function applyCameraMode(mode: CameraViewMode): void {
    gameState.setCameraMode(mode);
    if (cameraRig.getViewMode() !== mode) {
      cameraRig.setViewMode(mode);
    }
    player.setFirstPersonHidden(mode === 'first_person');
  }

  function selectVehicle(mode: VehicleMode, force = false): boolean {
    const snap = gameState.getSnapshot();
    if (!snap.unlockedVehicles.includes(mode)) {
      audio.playCue('ui_click', undefined, 0.5);
      gameState.showToast({
        titleVi: `Chưa mở khóa ${VEHICLE_LABELS_VI[mode]}`,
        messageVi: 'Mua phương tiện này tại Chợ Phiên / Trạm Dịch!',
        kind: 'info',
        durationMs: 3200,
      });
      return false;
    }
    if (player.getVehicleMode() === mode && snap.vehicleMode === mode) {
      return true;
    }
    // Boat launch guard: prevent spawning boats far inland unless forced by test harness
    if (!force && (mode === 'sampan' || mode === 'sailboat')) {
      const effWater = getEffectiveWaterLevel(snap.calendarWeather.floodActive);
      if (!player.canBoardBoat(effWater)) {
        audio.playCue('ui_click', undefined, 0.5);
        gameState.showToast({
          titleVi: 'Chưa thể hạ thủy tại đây',
          messageVi: 'Hãy tiến lại gần bờ sông, bến đò hoặc bãi biển để xuống thuyền!',
          kind: 'info',
          durationMs: 3200,
        });
        return false;
      }
    }
    if (fishing.getState() !== 'idle') {
      fishing.cancel();
      fishingStartPos = null;
      if (cameraRig.getCinematicPreset() === 'fishing') {
        cameraRig.setCinematic(false);
      }
    }
    gameState.setVehicleMode(mode);
    player.setVehicleMode(mode);
    cameraRig.setVehicleMode(mode);

    if (mode === 'horse' || mode === 'ox_cart') {
      audio.playCue('horse_hoof', undefined, 0.8);
    } else if (mode === 'sampan') {
      audio.playCue('oar_splash', undefined, 0.85);
    } else if (mode === 'sailboat') {
      audio.playCue('sail_wind', undefined, 0.85);
    } else {
      audio.playCue('ui_click', undefined, 0.7);
    }
    return true;
  }

  function syncMarketMerchant(): void {
    const snap = gameState.getSnapshot();
    const active = Boolean(
      snap.calendarWeather.isMarketDay ||
        snap.calendarWeather.festival === 'ram_thang_bay' ||
        snap.isMarketMerchantActive,
    );
    npcManager.setMarketMerchantVisible(active);
  }

  function tryToggleFishing(explicitSpotId?: string): void {
    const snap = gameState.getSnapshot();
    if (!snap.started || snap.activeModal !== 'none') return;
    audio.unlock();

    const curState = fishing.getState();
    if (curState === 'waiting' || curState === 'bite' || curState === 'casting') {
      const res = fishing.reel();
      player.playAction('fish_reel', 0.65);
      if (!res.caughtFish) {
        audio.playCue('ui_click', undefined, 0.7);
      }
      fishingStartPos = null;
      if (cameraRig.getCinematicPreset() === 'fishing') {
        cameraRig.setCinematic(false);
      }
      return;
    }

    if (curState !== 'idle') return;

    const p = player.getPosition();
    const effWater = getEffectiveWaterLevel(snap.calendarWeather.floodActive);
    let chosenSpotId = explicitSpotId;
    if (!chosenSpotId) {
      let bestDist = 8.5;
      for (const spot of FISHING_SPOTS) {
        const d = Math.hypot(p.x - spot.position.x, p.z - spot.position.z);
        if (d <= bestDist) {
          bestDist = d;
          chosenSpotId = spot.id;
        }
      }
    }

    const mode = player.getVehicleMode();
    const isBoatOverWater =
      (mode === 'sampan' || mode === 'sailboat') &&
      getTerrainHeight(p.x, p.z) < effWater + 0.35;

    if (!chosenSpotId && !isBoatOverWater) {
      audio.playCue('ui_click', undefined, 0.5);
      gameState.showToast({
        titleVi: 'Tìm điểm câu cá ven sông',
        messageVi:
          'Hãy đến gần bờ sông, bến thuyền hoặc chèo thuyền ra mặt nước rồi nhấn [F]!',
        kind: 'info',
        durationMs: 3200,
      });
      return;
    }

    fishingStartPos = { ...p };
    player.playAction('fish_cast', 0.55);
    fishing.cast(chosenSpotId);
    cameraRig.setCinematic(true, 'fishing');
  }

  function triggerRealSketch(lmId: LandmarkId): void {
    if (sketchInFlight) return;
    sketchInFlight = true;
    const lm = getLandmarkById(lmId);
    const snap = gameState.getSnapshot();
    const cal = snap.calendarWeather;
    const lunarLabel = `Ngày ${cal.lunarDay} tháng ${cal.lunarMonth} ÂL`;

    audio.playCue('sketch_pencil');
    cameraRig.setCinematic(true, 'sketch');

    player.playAction('sketch', 1.0, () => {
      if (!contextLost) {
        renderer.render(scene, camera);
      }
      captureAndSaveSketch(
        renderer.domElement,
        lm.id,
        lm.nameVi,
        lm.subtitleVi,
        lunarLabel,
      )
        .then(({ sketchId }) => {
          gameState.recordSketchCapture(sketchId, lm.id, lm.nameVi);
          const res = performSketch(gameState, lm.id);
          audio.playCue('sketch_done');
          gameState.triggerMusicMoment('sketch');
          if (res.alreadySketched) {
            gameState.showToast({
              titleVi: `Cập nhật tranh màu nước: ${lm.nameVi}`,
              messageVi: 'Bức ký họa mới đã được lưu vào Sổ Ký Họa Cố Hương!',
              kind: 'info',
              durationMs: 3000,
            });
          }
        })
        .catch(() => {
          performSketch(gameState, lm.id);
          audio.playCue('sketch_done');
          gameState.triggerMusicMoment('sketch');
        })
        .finally(() => {
          sketchInFlight = false;
          if (cameraRig.getCinematicPreset() === 'sketch') {
            cameraRig.setCinematic(false);
          }
        });
    });
  }

  function toggleLandBoatSmart(): void {
    const snap = gameState.getSnapshot();
    const cur = player.getVehicleMode();
    const isBoat = cur === 'sampan' || cur === 'sailboat';
    if (isBoat) {
      selectVehicle('foot');
      return;
    }
    // Prefer sailboat near southern coastal bay if unlocked, else sampan
    const p = player.getPosition();
    if (p.z > 320 && snap.unlockedVehicles.includes('sailboat')) {
      selectVehicle('sailboat');
    } else {
      selectVehicle('sampan');
    }
  }

  function syncVehicleFromState(): void {
    const mode = gameState.getSnapshot().vehicleMode;
    player.setVehicleMode(mode);
    cameraRig.setVehicleMode(mode);
  }

  function applyWeatherMood(partial: Partial<CalendarWeatherState>): void {
    const current = gameState.getSnapshot().calendarWeather;
    const next = setManualWeather(current, partial);
    gameState.setCalendarState({
      lunarDay: next.lunarDay,
      lunarMonth: next.lunarMonth,
      season: next.season,
      weather: next.weather,
      festival: next.festival,
      autoCycle: next.autoCycle,
      rainIntensity: next.rainIntensity,
    });
  }

  function buildLifestyleModalData(landmarkId: LandmarkId): ActivityModalData {
    const snap = gameState.getSnapshot();
    const isMarketDay = snap.calendarWeather.isMarketDay;
    const hasTheBai = gameState.hasGear('the_bai');
    const luckBonus = snap.lastFortuneSlipId
      ? (getFortuneSlipById(snap.lastFortuneSlipId)?.luckBonus ?? 0)
      : 0;

    const pricedGoods: PricedTradeGood[] = TRADE_GOODS.map((g) => ({
      id: g.id,
      nameVi: g.nameVi,
      originRegion: g.originRegion,
      buyPrice: getBuyPrice(g.id, landmarkId, isMarketDay, hasTheBai, luckBonus),
      sellPrice: getSellPrice(g.id, landmarkId, isMarketDay, hasTheBai, luckBonus),
      owned: snap.inventoryGoods[g.id] ?? 0,
      descriptionVi: g.descriptionVi,
    }));
    latestPricedGoods = pricedGoods;

    return {
      tradeGoods: pricedGoods.map((g) => ({
        ...g,
        originVi: REGION_ORIGIN_LABELS[g.originRegion],
      })),
      rareItems: RARE_MARKET_ITEMS.map((item) => ({
        id: item.id,
        nameVi: item.nameVi,
        effectVi: item.descriptionVi,
        price: item.price,
      })),
      gearItems: GEAR_ITEMS.map((g) => ({
        id: g.id,
        nameVi: g.nameVi,
        effectVi: g.descriptionVi,
        price: g.price,
      })),
      vehicleUnlocks: (['horse', 'ox_cart', 'sailboat'] as const).map((mode) => ({
        mode,
        nameVi: VEHICLE_LABELS_VI[mode],
        effectVi: VEHICLE_EFFECT_VI[mode],
        price: VEHICLE_PRICES[mode],
      })),
      recipes: RECIPES.map((r) => ({
        id: r.id,
        nameVi: r.nameVi,
        staminaRestore: r.staminaRestore,
        cost: r.costCoins,
        descVi: r.descriptionVi,
        ingredients: { ...r.ingredients },
        buffLabelVi: r.buffLabelVi,
      })),
      fortuneSlip: snap.lastFortuneSlipId
        ? (getFortuneSlipById(snap.lastFortuneSlipId) ?? null)
        : null,
    };
  }

  cameraRig.setOnViewModeChange((mode) => {
    applyCameraMode(mode);
  });

  function refreshGuideMarkers(npcSnapshots?: NpcRuntimeSnapshot[]): void {
    const snap = gameState.getSnapshot();
    const snaps = npcSnapshots ?? npcManager.getNpcSnapshots();
    latestGuideMarkers = questSystem.getActiveGuideMarkers(
      snaps,
      snap.questMarkerMode,
      snap.trackedQuestId,
    );
    worldManager.setQuestGuideMarkers(latestGuideMarkers);
    guideDirty = false;
  }

  function performSave(silent = false): boolean {
    const res = saveSystem.save(gameState.toSaveData());
    ui.setHasSave(saveSystem.hasSave());
    eventBus.emit('save:status', {
      action: 'save',
      ok: res.ok,
      source: 'primary',
      messageVi: res.ok
        ? 'Đã lưu hành trình Thiên Lý Việt Nam.'
        : res.error ?? 'Không thể lưu hành trình.',
    });
    if (!silent) {
      gameState.showToast({
        titleVi: res.ok ? 'Đã lưu hành trình' : 'Lưu thất bại',
        messageVi: res.ok
          ? 'Tiến trình của bạn đã được lưu an toàn.'
          : res.error,
        kind: 'save',
        durationMs: 2600,
      });
    }
    return res.ok;
  }

  function refreshQuestTracker(): void {
    const items = questSystem.getActiveTrackerSummary();
    if (items.length === 0) {
      ui.setQuestTracker(null);
      return;
    }
    const top = items[0];
    const tracker: QuestTrackerInfo = {
      title: top.titleVi,
      subtitle: top.progressTextVi,
      current: top.doneCount,
      target: Math.max(1, top.totalCount),
    };
    ui.setQuestTracker(tracker);
  }

  function closeActiveDialogue(): void {
    const npcId = activeDialogueNpcId;
    activeDialogueNpcId = null;
    dialogueRunner.close();
    if (npcId) {
      npcManager.endPlayerInteraction(npcId);
    }
  }

  function capturePhotoPng(): void {
    renderer.render(scene, camera);
    try {
      const dataUrl = renderer.domElement.toDataURL('image/png');
      const link = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      link.download = `lu-khach-co-huong-${stamp}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // Headless or restricted download environment: still count photo & chime
    }
    const total = gameState.incrementPhotosTaken();
    audio.playCue('chime_collect', undefined, 0.7);
    gameState.showToast({
      titleVi: 'Đã lưu bức ảnh kỷ niệm',
      messageVi: `Tổng cộng ${total} bức ảnh cố hương.`,
      kind: 'info',
      durationMs: 2800,
    });
  }

  const ui = new UIManager(appRoot, gameState, {
    onStartNew: () => {
      audio.unlock();
      audio.playCue('ui_click');
      gameState.resetNewGame();
      questSystem.ensureConquerInvited();
      questSystem.syncAllFromState();
      worldManager.syncFromState();
      player.syncFromState();
      syncVehicleFromState();
      npcManager.syncFromState();
      syncMarketMerchant();
      fishing.cancel();
      fishingStartPos = null;
      roadEvents.reset();
      activeBubbles.clear();
      applyCameraMode(gameState.getSnapshot().cameraMode);
      gameState.setStarted(true);
      cameraRig.setTitleMode(false);
      cameraRig.snapBehind(player.getPosition(), player.getYaw());
      refreshLifestyleUiData();
      refreshQuestTracker();
      refreshGuideMarkers();
      lastAutosaveElapsed = elapsedSec;
      performSave(true);
    },
    onContinue: () => {
      audio.unlock();
      audio.playCue('ui_click');
      const loaded = saveSystem.load();
      if (loaded.ok && loaded.data) {
        gameState.applySaveData(loaded.data);
        if (loaded.usedBackup) {
          gameState.showToast({
            titleVi: 'Khôi phục từ bản sao lưu',
            messageVi: loaded.error ?? 'Đã nạp bản lưu dự phòng gần nhất.',
            kind: 'save',
            durationMs: 4200,
          });
        }
      } else if (loaded.futureVersion !== undefined) {
        gameState.showToast({
          titleVi: 'Không thể nạp bản lưu mới hơn',
          messageVi: loaded.error,
          kind: 'save',
          durationMs: 5000,
        });
        return;
      } else {
        gameState.resetNewGame();
      }
      questSystem.syncAllFromState();
      questSystem.ensureConquerInvited();
      worldManager.syncFromState();
      player.syncFromState();
      syncVehicleFromState();
      npcManager.syncFromState();
      syncMarketMerchant();
      fishing.cancel();
      fishingStartPos = null;
      roadEvents.reset();
      activeBubbles.clear();
      applyCameraMode(gameState.getSnapshot().cameraMode);
      gameState.setStarted(true);
      cameraRig.setTitleMode(false);
      cameraRig.snapBehind(player.getPosition(), player.getYaw());
      refreshLifestyleUiData();
      refreshQuestTracker();
      refreshGuideMarkers();
      lastAutosaveElapsed = elapsedSec;
    },
    onDialogueAdvance: () => {
      audio.playCue('ui_click');
      const next = dialogueRunner.advance();
      if (!next && activeDialogueNpcId) {
        npcManager.endPlayerInteraction(activeDialogueNpcId);
        activeDialogueNpcId = null;
      }
    },
    onDialogueChoose: (choiceId: string) => {
      audio.playCue('ui_click');
      const next = dialogueRunner.chooseById(choiceId);
      if (!next && activeDialogueNpcId) {
        npcManager.endPlayerInteraction(activeDialogueNpcId);
        activeDialogueNpcId = null;
      }
    },
    onDialogueClose: () => {
      audio.playCue('ui_close');
      closeActiveDialogue();
    },
    onSave: () => {
      audio.playCue('ui_click');
      performSave(false);
    },
    onExportSave: () => {
      audio.playCue('ui_click');
      const json = saveSystem.exportJson(gameState.toSaveData());
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lu-khach-co-huong-save.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      gameState.showToast({
        titleVi: 'Đã xuất tệp lưu JSON',
        messageVi: 'Tệp lu-khach-co-huong-save.json đã được tải xuống.',
        kind: 'save',
        durationMs: 3000,
      });
    },
    onImportSave: (rawJson: string) => {
      audio.playCue('ui_click');
      const res = saveSystem.importJson(rawJson);
      if (!res.ok || !res.data) {
        gameState.showToast({
          titleVi: 'Nhập tệp lưu thất bại',
          messageVi: res.error ?? 'Tệp JSON không hợp lệ.',
          kind: 'save',
          durationMs: 4200,
        });
        return;
      }
      closeActiveDialogue();
      gameState.applySaveData(res.data);
      saveSystem.save(res.data);
      ui.setHasSave(saveSystem.hasSave());
      questSystem.syncAllFromState();
      questSystem.ensureConquerInvited();
      worldManager.syncFromState();
      player.syncFromState();
      syncVehicleFromState();
      npcManager.syncFromState();
      applyCameraMode(gameState.getSnapshot().cameraMode);
      cameraRig.snapBehind(player.getPosition(), player.getYaw());
      refreshLifestyleUiData();
      refreshQuestTracker();
      refreshGuideMarkers();
      gameState.showToast({
        titleVi: 'Đã nhập hành trình thành công',
        messageVi: 'Thế giới đã được đồng bộ theo tệp lưu.',
        kind: 'save',
        durationMs: 3400,
      });
    },
    onResetGame: () => {
      audio.playCue('ui_click');
      closeActiveDialogue();
      saveSystem.clear();
      ui.setHasSave(false);
      gameState.resetNewGame();
      questSystem.ensureConquerInvited();
      questSystem.syncAllFromState();
      worldManager.syncFromState();
      player.syncFromState();
      syncVehicleFromState();
      npcManager.syncFromState();
      syncMarketMerchant();
      fishing.cancel();
      fishingStartPos = null;
      roadEvents.reset();
      activeBubbles.clear();
      applyCameraMode(gameState.getSnapshot().cameraMode);
      cameraRig.snapBehind(player.getPosition(), player.getYaw());
      refreshLifestyleUiData();
      refreshQuestTracker();
      refreshGuideMarkers();
      eventBus.emit('save:status', {
        action: 'reset',
        ok: true,
        source: 'none',
        messageVi: 'Đã khởi tạo lại hành trình mới.',
      });
      gameState.showToast({
        titleVi: 'Đã đặt lại hành trình',
        messageVi: 'Chào mừng bạn trở về Làng An Yên.',
        kind: 'info',
        durationMs: 3200,
      });
    },
    onCapturePhoto: () => {
      capturePhotoPng();
    },
    onTogglePause: () => {
      const snap = gameState.getSnapshot();
      if (!snap.started) return;
      if (snap.activeModal === 'pause') {
        audio.playCue('ui_close');
        gameState.setActiveModal('none');
      } else if (snap.activeModal === 'none') {
        audio.playCue('ui_open');
        gameState.setActiveModal('pause');
      }
    },
    onToggleCameraMode: () => {
      const snap = gameState.getSnapshot();
      if (!snap.started || snap.activeModal !== 'none') return;
      const next: CameraViewMode =
        cameraRig.getViewMode() === 'third_person' ? 'first_person' : 'third_person';
      audio.playCue('ui_click', undefined, 0.7);
      applyCameraMode(next);
    },
    // Expansion 3.0 Lifestyle Callbacks
    onSelectVehicle: (mode) => {
      selectVehicle(mode);
    },
    onBuyGood: (goodId) => {
      const lmId = getActiveLandmarkId();
      const res = buyGood(gameState, goodId, lmId, 1);
      if (!res.ok) {
        gameState.showToast({
          titleVi: 'Không thể mua hàng',
          messageVi: res.messageVi,
          kind: 'info',
          durationMs: 2800,
        });
      }
      refreshLifestyleUiData();
    },
    onSellGood: (goodId) => {
      const lmId = getActiveLandmarkId();
      const res = sellGood(gameState, goodId, lmId, 1);
      if (!res.ok) {
        gameState.showToast({
          titleVi: 'Không thể bán hàng',
          messageVi: res.messageVi,
          kind: 'info',
          durationMs: 2800,
        });
      }
      refreshLifestyleUiData();
    },
    onBuyRareItem: (itemId) => {
      const res = buyRareMarketItem(gameState, itemId);
      if (!res.ok) {
        gameState.showToast({
          titleVi: 'Chưa thể mua kỳ vật',
          messageVi: res.messageVi,
          kind: 'info',
          durationMs: 2800,
        });
      }
      refreshLifestyleUiData();
    },
    onBuyGear: (gearId) => {
      const res = buyGear(gameState, gearId);
      if (!res.ok) {
        gameState.showToast({
          titleVi: 'Chưa thể mua trang bị',
          messageVi: res.messageVi,
          kind: 'info',
          durationMs: 2800,
        });
      }
      refreshLifestyleUiData();
    },
    onBuyVehicle: (mode) => {
      const res = buyVehicle(gameState, mode);
      if (res.ok) {
        selectVehicle(mode);
      } else {
        gameState.showToast({
          titleVi: 'Chưa thể mở khóa phương tiện',
          messageVi: res.messageVi,
          kind: 'info',
          durationMs: 2800,
        });
      }
      refreshLifestyleUiData();
    },
    onCookRecipe: (recipeId, fireQuality) => {
      player.playAction('cook', 0.85);
      const res = cookRecipe(gameState, recipeId, fireQuality);
      if (!res.ok) {
        gameState.showToast({
          titleVi: 'Chưa thể nấu món',
          messageVi: res.messageVi,
          kind: 'info',
          durationMs: 2800,
        });
      }
      refreshLifestyleUiData();
    },
    onEatDish: (recipeId) => {
      const res = eatDish(gameState, recipeId);
      if (!res.ok) {
        gameState.showToast({
          titleVi: 'Không có món trong túi',
          messageVi: res.messageVi,
          kind: 'info',
          durationMs: 2400,
        });
      } else {
        audio.playCue('rest_chime', undefined, 0.7);
      }
    },
    onDrawFortune: () => {
      const res = drawFortuneSlip(gameState);
      refreshLifestyleUiData();
      return res.slip;
    },
    onPlayBauCua: (bets: Partial<Record<BauCuaFace, number>>): BauCuaResult => {
      const snap = gameState.getSnapshot();
      let requestedTotal = 0;
      for (const face of ALL_BAU_CUA_FACES) {
        const raw = bets[face] ?? 0;
        if (Number.isFinite(raw) && raw > 0) requestedTotal += Math.floor(raw);
      }
      if (requestedTotal <= 0) {
        return {
          dice: ['bau', 'cua', 'tom'],
          totalBet: 0,
          netDelta: 0,
          payoutBreakdown: [],
          messageVi: 'Hãy đặt cược vào ít nhất một linh vật trước khi lắc bát!',
        };
      }
      if (snap.coins < requestedTotal) {
        return {
          dice: ['bau', 'cua', 'tom'],
          totalBet: 0,
          netDelta: 0,
          payoutBreakdown: [],
          messageVi: `Cần ${requestedTotal} xu để đặt cược (hiện có ${snap.coins} xu)!`,
        };
      }
      audio.playCue('dice_roll');
      const res = rollBauCua(bets);
      const payoutBreakdown: BauCuaResult['payoutBreakdown'] = [];
      for (const face of ALL_BAU_CUA_FACES) {
        const raw = bets[face] ?? 0;
        const bet = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
        if (bet <= 0) continue;
        const matches = res.matchesByFace[face];
        payoutBreakdown.push({
          face,
          bet,
          matches,
          delta: matches > 0 ? bet * matches : -bet,
        });
      }
      gameState.recordMinigameResult('dice', res.netDelta > 0, res.netDelta);
      return {
        dice: res.rolled,
        totalBet: res.totalBet,
        netDelta: res.netDelta,
        payoutBreakdown,
        messageVi: res.messageVi,
      };
    },
    onPlayDice: (bet, pickedFace): DiceRollResult => {
      const snap = gameState.getSnapshot();
      const safeBet = Math.max(5, Math.floor(bet));
      if (snap.coins < safeBet) {
        return {
          dice: [1, 1, 1],
          total: 3,
          win: false,
          delta: 0,
          messageVi: `Cần ít nhất ${safeBet} xu để gieo Bầu Cua!`,
        };
      }
      audio.playCue('dice_roll');
      const roll = rollDiceGame(safeBet, Math.random, pickedFace);
      const faceToPip = (id: string) => {
        const idx = DICE_FACES.findIndex((f) => f.id === id);
        return idx >= 0 ? idx + 1 : 1;
      };
      const diceNums: [number, number, number] = [
        faceToPip(roll.dice[0]),
        faceToPip(roll.dice[1]),
        faceToPip(roll.dice[2]),
      ];
      gameState.recordMinigameResult('dice', roll.won, roll.coinDelta);
      return {
        dice: diceNums,
        total: diceNums[0] + diceNums[1] + diceNums[2],
        win: roll.won,
        delta: roll.coinDelta,
        messageVi: roll.messageVi,
      };
    },
    onFinishSwing: (meterPos): SwingGameResult => {
      audio.playCue('swing_whoosh');
      const evalRes = evaluateSwingTiming(meterPos);
      const score = Math.round(Math.max(0, 100 - Math.abs(evalRes.meterPos - 0.5) * 200));
      gameState.recordMinigameResult('swing', evalRes.coins > 0, evalRes.coins);
      return {
        score,
        reward: evalRes.coins,
        messageVi: evalRes.messageVi,
      };
    },
    onLaunchLanternWish: (text) => {
      // Emits 'lantern_wish:launched', which WorldBuilder listens to & spawns the rising river hoa đăng
      launchLanternWish(gameState, text, player.getPosition());
    },
    onCloseActivity: () => {
      audio.playCue('ui_close');
      gameState.closeActivity();
    },
    onSetWeatherMood: (partial) => {
      audio.playCue('ui_click', undefined, 0.7);
      applyWeatherMood(partial);
    },
    onSetMusicStyle: (style) => {
      audio.playCue('ui_click', undefined, 0.7);
      gameState.setMusicStyle(style);
    },
    onSetQuestMarkerMode: (mode) => {
      audio.playCue('ui_click', undefined, 0.7);
      gameState.setQuestMarkerMode(mode);
      guideDirty = true;
    },
    onResolveRoadEvent: (_eventId, choiceId) => {
      audio.playCue('ui_click');
      roadEvents.resolveChoice(choiceId);
      refreshLifestyleUiData();
    },
    onToggleHudHidden: () => {
      audio.playCue('ui_click', undefined, 0.5);
      gameState.toggleHudHidden();
    },
  });

  function refreshLifestyleUiData(): void {
    const lmId = getActiveLandmarkId();
    lastPriceLandmarkId = lmId;
    ui.setLifestyleData({
      ...buildLifestyleModalData(lmId),
      caDaoCatalog: CA_DAO_LIST,
    });
  }

  ui.setQuestDefs(QUESTS);
  ui.setHasSave(saveSystem.hasSave());
  syncMarketMerchant();
  refreshLifestyleUiData();
  refreshQuestTracker();
  refreshGuideMarkers();

  // Start in scenic title orbit around Làng An Yên
  cameraRig.setTitleMode(true);

  // -------------------------------------------------------------------------
  // EventBus Subscriptions
  // -------------------------------------------------------------------------

  const unsubs: Array<() => void> = [];

  unsubs.push(
    eventBus.on('npc:bubble:show', (ev) => {
      activeBubbles.set(ev.npcId, { ...ev, worldPos: { ...ev.worldPos } });
    }),
    eventBus.on('npc:bubble:hide', ({ npcId }) => {
      activeBubbles.delete(npcId);
    }),
    eventBus.on('modal:changed', ({ modal, previous }) => {
      cameraRig.setPhotoMode(modal === 'photo');
      cameraRig.setInputEnabled(modal === 'none' || modal === 'photo');
      player.setInputEnabled(modal === 'none');
      if (modal === 'activity') {
        refreshLifestyleUiData();
      }
      if (previous === 'dialogue' && modal !== 'dialogue' && activeDialogueNpcId) {
        npcManager.endPlayerInteraction(activeDialogueNpcId);
        activeDialogueNpcId = null;
      }
    }),
    eventBus.on('activity:changed', ({ activity }) => {
      if (activity) {
        refreshLifestyleUiData();
      }
    }),
    eventBus.on('calendar:changed', () => {
      syncMarketMerchant();
      refreshLifestyleUiData();
    }),
    eventBus.on('economy:gear_acquired', () => {
      refreshLifestyleUiData();
    }),
    eventBus.on('fortune:drawn', () => {
      refreshLifestyleUiData();
    }),
    eventBus.on('vehicle:changed', ({ mode }) => {
      if (player.getVehicleMode() !== mode) player.setVehicleMode(mode);
      if (cameraRig.getViewMode() !== undefined) cameraRig.setVehicleMode(mode);
    }),
    eventBus.on('player:teleport', ({ landmarkId, position, yaw }) => {
      const lm = getLandmarkById(landmarkId);
      const targetYaw = yaw ?? player.getYaw();
      player.teleportTo(position, targetYaw);
      cameraRig.snapBehind(player.getPosition(), targetYaw);
      if (gameState.getSnapshot().activeModal === 'map') {
        gameState.setActiveModal('none');
      }
      refreshLifestyleUiData();
      audio.playCue('discovery_fanfare', undefined, 0.75);
      gameState.showToast({
        titleVi: `Di chuyển tới ${lm.nameVi}`,
        messageVi: lm.subtitleVi,
        kind: 'info',
        durationMs: 2600,
      });
    }),
    eventBus.on('landmark:discovered', () => {
      refreshQuestTracker();
      guideDirty = true;
      if (gameState.getSnapshot().started) {
        gameState.triggerMusicMoment('discovery');
        performSave(true);
        lastAutosaveElapsed = elapsedSec;
      }
    }),
    eventBus.on('quest:tracked_changed', () => {
      guideDirty = true;
    }),
    eventBus.on('quest:updated', ({ status }) => {
      refreshQuestTracker();
      guideDirty = true;
      if (status === 'completed' && gameState.getSnapshot().started) {
        performSave(true);
        lastAutosaveElapsed = elapsedSec;
      }
    }),
    eventBus.on('collectible:picked', () => {
      guideDirty = true;
    }),
    eventBus.on('world:wharf_lantern_lit', () => {
      guideDirty = true;
    }),
    eventBus.on('world:bell_rung', () => {
      guideDirty = true;
    }),
    eventBus.on('world:drum_played', () => {
      guideDirty = true;
    }),
    eventBus.on('world:poem_read', () => {
      guideDirty = true;
    }),
    eventBus.on('relic:found', () => {
      guideDirty = true;
    }),
    eventBus.on('world:beacon_lit', () => {
      refreshQuestTracker();
      guideDirty = true;
      if (gameState.getSnapshot().started) {
        performSave(true);
        lastAutosaveElapsed = elapsedSec;
      }
    }),
    eventBus.on('state:changed', () => {
      refreshQuestTracker();
      guideDirty = true;
    }),
  );

  // -------------------------------------------------------------------------
  // Interaction Dispatcher ([E]) & Global Hotkeys
  // -------------------------------------------------------------------------

  function interactWithTarget(target: InteractableTarget): void {
    audio.unlock();
    switch (target.kind) {
      case 'npc': {
        const npcId = target.id as NpcId;
        activeDialogueNpcId = npcId;
        questSystem.notifyNpcTalked(npcId);
        npcManager.beginPlayerInteraction(npcId, player.getPosition());
        const view = dialogueRunner.start(npcId, target.labelVi);
        if (!view) {
          npcManager.endPlayerInteraction(npcId);
          activeDialogueNpcId = null;
        }
        break;
      }
      case 'waystone': {
        const lmId = target.id as LandmarkId;
        const newly = gameState.discoverLandmark(lmId);
        if (!newly) {
          const lm = getLandmarkById(lmId);
          audio.playCue('ui_click');
          gameState.showToast({
            titleVi: lm.nameVi,
            messageVi: lm.descriptionVi,
            kind: 'info',
            durationMs: 3600,
          });
        }
        break;
      }
      case 'collectible': {
        const def = COLLECTIBLE_BY_ID.get(target.id);
        if (def) {
          player.playAction('pick', 0.65, () => {
            gameState.collectItem(def.id, def.kind, def.nameVi);
          });
        }
        break;
      }
      case 'wharf_lantern': {
        const lit = gameState.lightWharfLantern(target.id);
        if (lit) {
          const count = gameState.getSnapshot().litLanternIds.length;
          gameState.showToast({
            titleVi: `Thắp sáng ${target.labelVi}`,
            messageVi: `Đã thắp ${count}/4 đèn lồng Bến Đò Chiều.`,
            kind: 'info',
            durationMs: 2800,
          });
        }
        break;
      }
      case 'bell': {
        player.playAction('strike', 0.75, () => {
          const count = gameState.ringTempleBell({ ...BELL_POSITION });
          worldManager.triggerBellRing();
          gameState.showToast({
            titleVi: 'Tiếng Đại Hồng Chung ngân vang',
            messageVi: `Âm thanh trầm ấm lan tỏa khắp núi non (lần thứ ${count}).`,
            kind: 'discovery',
            durationMs: 3600,
          });
        });
        break;
      }
      case 'beacon': {
        const snap = gameState.getSnapshot();
        if (!snap.beaconLit) {
          gameState.lightSummitBeacon({ ...BEACON_POSITION });
          worldManager.triggerBeaconAndLanterns();
        } else {
          gameState.releaseSkyLantern({ ...BEACON_POSITION });
          worldManager.triggerBeaconAndLanterns();
          gameState.showToast({
            titleVi: 'Thả đèn trời từ Đài Vọng Cổ',
            messageVi: 'Những ánh đèn ấm áp chậm rãi bay lên bầu trời cố hương.',
            kind: 'info',
            durationMs: 3400,
          });
        }
        break;
      }
      case 'seat': {
        const seat = SEAT_BY_ID.get(target.id);
        if (seat) {
          player.sitAt(seat.position, seat.facingYaw, seat.labelVi);
          gameState.restAtSeat(seat.id);
          gameState.showToast({
            titleVi: `Ngồi nghỉ tại ${seat.labelVi}`,
            messageVi:
              seat.subLabelVi ??
              'Tĩnh tâm ngắm cảnh cố hương. Nhấn phím di chuyển để đứng dậy.',
            kind: 'info',
            durationMs: 3400,
          });
        } else {
          player.setResting(true);
          gameState.restAtSeat(target.id);
        }
        break;
      }
      case 'incense': {
        player.playAction('pray', 0.95, () => {
          gameState.lightIncense({ ...INCENSE_POSITION });
          worldManager.triggerIncenseLit();
        });
        break;
      }
      case 'drum': {
        player.playAction('strike', 0.75, () => {
          const count = gameState.playDrum({ ...DRUM_POSITION });
          worldManager.triggerDrumBeat();
          gameState.showToast({
            titleVi: 'Tiếng Trống Hội vang rền',
            messageVi: `Âm trống giòn giã rộn khắp Chợ Phiên Ven Sông (lần thứ ${count}).`,
            kind: 'info',
            durationMs: 3200,
          });
        });
        break;
      }
      case 'wishing_stone': {
        gameState.makeWish({ ...WISHING_STONE_POSITION });
        worldManager.triggerWishMade();
        break;
      }
      case 'poem_stele': {
        const count = gameState.readPoem({ ...POEM_STELE_POSITION });
        worldManager.triggerPoemRead();
        const couplet = POEM_COUPLETS[(count - 1) % POEM_COUPLETS.length];
        gameState.showToast({
          titleVi: 'Bia Thơ Cổ Vườn Đào',
          messageVi: couplet,
          kind: 'discovery',
          durationMs: 4600,
        });
        break;
      }
      case 'well': {
        worldManager.triggerWellSplash();
        audio.playCue('water_splash');
        gameState.showToast({
          titleVi: 'Gàu nước Giếng Đá Cổ',
          messageVi: 'Làn nước mát trong vắt gợi nhớ những trưa hè Làng An Yên.',
          kind: 'info',
          durationMs: 3200,
        });
        break;
      }
      case 'rest_bench': {
        const snap = gameState.getSnapshot();
        const nextHour = (snap.time.hour + 4) % 24;
        player.setResting(true);
        gameState.restToHour(nextHour, target.id);
        gameState.showToast({
          titleVi: `Nghỉ chân tại ${target.labelVi}`,
          messageVi: 'Lắng nghe gió thung lũng trong giây lát. Nhấn phím di chuyển để đứng dậy.',
          kind: 'info',
          durationMs: 3400,
        });
        break;
      }
      // ---- Expansion 3.0 & 3.5 Interactables ----
      case 'cook': {
        audio.playCue('ui_open');
        refreshLifestyleUiData();
        gameState.openActivity('cook');
        break;
      }
      case 'trade': {
        audio.playCue('ui_open');
        refreshLifestyleUiData();
        gameState.openActivity('trade');
        break;
      }
      case 'fortune': {
        player.playAction('pray', 0.75, () => {
          audio.playCue('ui_open');
          refreshLifestyleUiData();
          gameState.openActivity('fortune');
        });
        break;
      }
      case 'minigame_dice': {
        audio.playCue('ui_open');
        refreshLifestyleUiData();
        gameState.openActivity('dice');
        break;
      }
      case 'minigame_swing': {
        audio.playCue('ui_open');
        refreshLifestyleUiData();
        gameState.openActivity('swing');
        break;
      }
      case 'minigame_lantern': {
        audio.playCue('ui_open');
        refreshLifestyleUiData();
        gameState.openActivity('lantern_wish');
        break;
      }
      case 'sketch': {
        const spot = SKETCH_BY_ID.get(target.id);
        const lmId = spot?.landmarkId ?? getActiveLandmarkId();
        triggerRealSketch(lmId);
        break;
      }
      case 'dock': {
        toggleLandBoatSmart();
        break;
      }
      case 'relic': {
        const count = gameState.findRelic({ ...RELIC_POSITION });
        audio.playCue('discovery_fanfare');
        gameState.showToast({
          titleVi: 'Cổ Vật Tháp Chăm Pa',
          messageVi: `Bạn chiêm ngưỡng pho cổ vật Chăm linh thiêng tỏa sáng giữa gian điện (lần thứ ${count}).`,
          kind: 'discovery',
          durationMs: 4200,
        });
        break;
      }
      case 'tea_table': {
        gameState.adjustStamina(35, true);
        audio.playCue('ui_click', undefined, 0.7);
        gameState.showToast({
          titleVi: 'Thưởng trà miễn phí',
          messageVi: 'Chén trà sen thơm ấm giúp tinh thần sảng khoái (+35 thể lực)!',
          kind: 'info',
          durationMs: 3200,
        });
        break;
      }
      case 'spirit_shrine': {
        player.playAction('pray', 0.9, () => {
          gameState.discoverLandmark('mieu_co_suong_mu');
          gameState.adjustStamina(30, true);
          gameState.releaseSkyLantern({ ...ONG_DIA_SHRINE_POS });
          audio.playCue('incense_chime');
          gameState.showToast({
            titleVi: 'Miếu Cổ Ông Địa Sương Mù',
            messageVi: 'Ánh đom đóm bừng sáng quanh án thờ, mang lại bình an và +30 thể lực.',
            kind: 'discovery',
            durationMs: 4000,
          });
        });
        break;
      }
      case 'pet_buffalo': {
        player.playAction('pet', 0.85, () => {
          wildlife.triggerPetBuffalo(target.id);
          const total = gameState.recordPetGiven();
          gameState.showToast({
            titleVi: 'Vuốt ve trâu đồng',
            messageVi: `Chú trâu gật đầu hiền lành giữa cánh đồng quê (lần thứ ${total}).`,
            kind: 'info',
            durationMs: 3200,
          });
        });
        break;
      }
      case 'scatter_rice': {
        player.playAction('scatter_rice', 0.7, () => {
          wildlife.triggerScatterRice(target.position);
          gameState.showToast({
            titleVi: 'Rải thóc gọi đàn gà',
            messageVi: 'Đàn gà làng lon ton chạy lại mổ thóc ríu rít!',
            kind: 'info',
            durationMs: 3000,
          });
        });
        break;
      }
      case 'fishing_spot': {
        tryToggleFishing(target.id);
        break;
      }
      case 'performance_stage': {
        const stage = PERFORMANCE_STAGE_BY_ID.get(target.id);
        cameraRig.setCinematic(true, 'performance');
        gameState.triggerMusicMoment('performance', stage?.musicStyle);
        gameState.showToast({
          titleVi: stage?.labelVi ?? 'Thưởng thức âm nhạc dân gian',
          messageVi: `Lắng nghe tiếng ${stage?.instrumentVi ?? 'nhạc cụ cổ truyền'} ngân vang giữa không gian cố hương.`,
          kind: 'discovery',
          durationMs: 4400,
        });
        break;
      }
      case 'remedy': {
        const npcId = (target.id.startsWith('remedy_') ? target.id.slice(7) : target.id) as NpcId;
        activeDialogueNpcId = npcId;
        questSystem.notifyNpcTalked(npcId);
        npcManager.beginPlayerInteraction(npcId, player.getPosition());
        const view = dialogueRunner.start(npcId, target.labelVi);
        if (!view) {
          npcManager.endPlayerInteraction(npcId);
          activeDialogueNpcId = null;
        }
        break;
      }
    }
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    if (isEditableElement(e.target)) return;
    const snap = gameState.getSnapshot();
    if (!snap.started) return;

    const code = e.code;

    if (code === 'Escape') {
      if (snap.activeModal === 'none' || snap.activeModal === 'pause') {
        e.preventDefault();
        if (snap.activeModal === 'pause') {
          audio.playCue('ui_close');
          gameState.setActiveModal('none');
        } else {
          audio.playCue('ui_open');
          gameState.setActiveModal('pause');
        }
      }
      return;
    }

    if (snap.activeModal === 'dialogue' || snap.activeModal === 'activity') return;

    if (code === 'KeyE' && snap.activeModal === 'none') {
      if (snap.nearestInteractable) {
        e.preventDefault();
        interactWithTarget(snap.nearestInteractable);
      }
      return;
    }

    // Vehicle quick-select keys 1-5
    if (snap.activeModal === 'none' && code in DIGIT_TO_VEHICLE && !e.repeat) {
      e.preventDefault();
      selectVehicle(DIGIT_TO_VEHICLE[code]);
      return;
    }

    // B: smart toggle land <-> boat
    if (code === 'KeyB' && snap.activeModal === 'none' && !e.repeat) {
      e.preventDefault();
      toggleLandBoatSmart();
      return;
    }

    // F: Cast / Reel fishing rod
    if (code === 'KeyF' && snap.activeModal === 'none' && !e.repeat) {
      e.preventDefault();
      tryToggleFishing();
      return;
    }

    // K: Real watercolor sketch of current / nearest landmark
    if (code === 'KeyK' && snap.activeModal === 'none' && !e.repeat) {
      e.preventDefault();
      triggerRealSketch(getActiveLandmarkId());
      return;
    }

    // C: Open cooking modal
    if (code === 'KeyC' && snap.activeModal === 'none' && !e.repeat) {
      e.preventDefault();
      audio.playCue('ui_open');
      refreshLifestyleUiData();
      gameState.openActivity('cook');
      return;
    }

    if (
      (code === 'ControlLeft' || code === 'ControlRight') &&
      !e.repeat &&
      (snap.activeModal === 'none' || snap.activeModal === 'photo')
    ) {
      e.preventDefault();
      cameraRig.togglePointerLock();
      return;
    }

    if (code === 'KeyV' && snap.activeModal === 'none') {
      e.preventDefault();
      const next: CameraViewMode =
        cameraRig.getViewMode() === 'third_person' ? 'first_person' : 'third_person';
      audio.playCue('ui_click', undefined, 0.7);
      applyCameraMode(next);
      return;
    }

    if (code === 'KeyM') {
      e.preventDefault();
      if (snap.activeModal === 'map') {
        audio.playCue('ui_close');
        gameState.setActiveModal('none');
      } else if (snap.activeModal === 'none' || snap.activeModal === 'journal') {
        audio.playCue('ui_open');
        gameState.setActiveModal('map');
      }
      return;
    }

    if (code === 'KeyJ') {
      e.preventDefault();
      if (snap.activeModal === 'journal') {
        audio.playCue('ui_close');
        gameState.setActiveModal('none');
      } else if (snap.activeModal === 'none' || snap.activeModal === 'map') {
        audio.playCue('ui_open');
        gameState.setActiveModal('journal');
      }
      return;
    }

    if (code === 'KeyP') {
      e.preventDefault();
      if (snap.activeModal === 'photo') {
        audio.playCue('ui_close');
        gameState.setActiveModal('none');
      } else if (snap.activeModal === 'none') {
        audio.playCue('ui_open');
        gameState.setActiveModal('photo');
      }
    }
  }

  window.addEventListener('keydown', onKeyDown);

  // Unlock Web Audio on first user interaction
  const unlockAudioOnce = () => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  // Resize handling
  function onResize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', onResize);

  // WebGL context loss / restoration handling
  function onContextLost(e: Event): void {
    e.preventDefault();
    contextLost = true;
  }
  function onContextRestored(): void {
    contextLost = false;
    onResize();
  }
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  // -------------------------------------------------------------------------
  // Main Animation Loop (THREE.Timer, clamped dt)
  // -------------------------------------------------------------------------

  const timer = new THREE.Timer();
  timer.connect(document);

  let elapsedSec = 0;
  let lastInteractables: InteractableCandidate[] = [];
  let lastInteractId: string | null = null;
  let lastInteractLabel: string | null = null;

  function stepFrame(): void {
    rafId = requestAnimationFrame(stepFrame);

    timer.update();
    const dt = Math.min(Math.max(timer.getDelta(), 0), 0.1);
    elapsedSec += dt;

    const snapBefore = gameState.getSnapshot();
    const activePlay = snapBefore.started && snapBefore.activeModal === 'none';

    if (activePlay) {
      gameState.addPlayTime(dt);
      const prevHour = snapBefore.time.hour;
      const prevCal = snapBefore.calendarWeather;
      gameState.advanceTime(dt * DAY_CYCLE_HOURS_PER_SEC);
      const afterTime = gameState.getSnapshot().time;
      // Dusk / dawn natural transition triggers a quiet music moment
      if (
        (prevHour < 5.5 && afterTime.hour >= 5.5) ||
        (prevHour < 17.5 && afterTime.hour >= 17.5)
      ) {
        gameState.triggerMusicMoment('dusk_dawn');
      }
      // On full day rollover, cycle weather/season/festival cleanly when autoCycle is on
      if (afterTime.hour < prevHour && prevCal.autoCycle) {
        const nextCal = advanceCalendarDay(prevCal);
        gameState.setCalendarState({
          lunarDay: nextCal.lunarDay,
          lunarMonth: nextCal.lunarMonth,
          season: nextCal.season,
          weather: nextCal.weather,
          festival: nextCal.festival,
          autoCycle: nextCal.autoCycle,
          rainIntensity: nextCal.rainIntensity,
        });
      }
    }

    const snap = gameState.getSnapshot();
    const timeState = snap.time;
    const calendarWeather = snap.calendarWeather;
    const effectiveWaterLevel = getEffectiveWaterLevel(calendarWeather.floodActive);
    const nightFactor = atmosphere.getNightFactor();
    const isMountedFast =
      player.getVehicleMode() === 'horse' || player.getVehicleMode() === 'ox_cart';

    // Update atmosphere, world, and living wildlife
    const pPosBefore = player.getPosition();
    atmosphere.update(
      dt,
      elapsedSec,
      pPosBefore,
      timeState,
      calendarWeather,
      player.getIsSheltered(),
    );
    worldManager.update(
      dt,
      elapsedSec,
      pPosBefore,
      timeState,
      calendarWeather,
      calendarWeather.floodActive,
    );
    wildlife.update(
      dt,
      elapsedSec,
      pPosBefore,
      nightFactor,
      effectiveWaterLevel > WATER_LEVEL + 0.1,
      isMountedFast,
    );

    // Combine light NPC separation colliders + dynamic water buffalo colliders
    const npcSnapsPre = npcManager.getNpcSnapshots();
    const extraColliders: WorldCollisionCircle[] = [
      ...npcSnapsPre.map((n) => ({
        id: `npc_${n.id}`,
        x: n.position.x,
        z: n.position.z,
        radius: 0.45,
      })),
      ...wildlife.getDynamicColliders(),
    ];

    // Update player & NPCs against unified CollisionWorld + live effectiveWaterLevel
    player.update(
      dt,
      elapsedSec,
      cameraRig.getYaw(),
      nightFactor,
      extraColliders,
      collisionWorld,
      effectiveWaterLevel,
    );
    const pPos = player.getPosition();
    const pYaw = player.getYaw();

    // Tick fishing state machine & cancel cleanly if player walks away or opens a modal
    if (fishing.getState() !== 'idle') {
      if (!activePlay) {
        fishing.cancel();
        fishingStartPos = null;
        if (cameraRig.getCinematicPreset() === 'fishing') {
          cameraRig.setCinematic(false);
        }
      } else if (
        fishingStartPos &&
        Math.hypot(pPos.x - fishingStartPos.x, pPos.z - fishingStartPos.z) > 2.2
      ) {
        fishing.cancel();
        fishingStartPos = null;
        if (cameraRig.getCinematicPreset() === 'fishing') {
          cameraRig.setCinematic(false);
        }
      } else {
        fishing.update(dt);
        if (fishing.getState() === 'idle') {
          fishingStartPos = null;
          if (cameraRig.getCinematicPreset() === 'fishing') {
            cameraRig.setCinematic(false);
          }
        }
      }
    }

    npcManager.update(dt, elapsedSec, pPos, timeState, collisionWorld);
    const npcSnapshots = npcManager.getNpcSnapshots();

    // Refresh quest guide markers on dirty flag or calm 5 Hz cadence
    if (guideDirty || elapsedSec - lastGuideRefreshElapsed >= GUIDE_REFRESH_INTERVAL_SEC) {
      lastGuideRefreshElapsed = elapsedSec;
      refreshGuideMarkers(npcSnapshots);
    }

    // Auto-discover landmarks, track current landmark region, road events & music moments
    if (snap.started) {
      const nearest = getNearestLandmark(pPos.x, pPos.z);
      const isNearLandmark = nearest.distance <= nearest.landmark.radius;
      if (isNearLandmark) {
        gameState.setCurrentLandmark(nearest.landmark.id);
        if (nearest.landmark.id !== lastPriceLandmarkId) {
          refreshLifestyleUiData();
        }
        if (nearest.distance <= nearest.landmark.radius * 0.65) {
          gameState.discoverLandmark(nearest.landmark.id);
        }
      } else if (snap.currentLandmark !== null) {
        gameState.setCurrentLandmark(null);
      }

      if (activePlay) {
        roadEvents.update(dt, isNearLandmark);
      }

      // Music moments: high elevation (> 40m, debounced) & calm sitting (>= 4s)
      if (pPos.y > 40 && !elevationMomentTriggered) {
        elevationMomentTriggered = true;
        gameState.triggerMusicMoment('elevation');
      } else if (pPos.y < 28) {
        elevationMomentTriggered = false;
      }

      if (player.isSitting() || player.isResting()) {
        sitElapsedSec += dt;
        if (sitElapsedSec >= 4.0 && !sitMomentTriggered) {
          sitMomentTriggered = true;
          gameState.triggerMusicMoment('sit');
        }
      } else {
        sitElapsedSec = 0;
        sitMomentTriggered = false;
      }
    }

    // Update camera rig
    cameraRig.update(dt, elapsedSec, pPos, player.isResting());

    // Update ambient/music audio
    audio.update(dt, pPos, nightFactor);

    // Scan interactables (NPCs + World anchors + Living Wildlife anchors)
    if (activePlay) {
      lastInteractables = [
        ...npcManager.getInteractableAnchors(),
        ...worldManager.getInteractableAnchors(),
        ...wildlife.getInteractableAnchors(),
      ];
      const nearestTarget = player.findNearestInteractable(lastInteractables, 5.0);
      const nextId = nearestTarget?.id ?? null;
      const nextLabel = nearestTarget?.labelVi ?? null;
      if (nextId !== lastInteractId || nextLabel !== lastInteractLabel) {
        lastInteractId = nextId;
        lastInteractLabel = nextLabel;
        gameState.setNearestInteractable(nearestTarget);
      } else if (nearestTarget) {
        gameState.setNearestInteractable(nearestTarget);
      }
    } else if (lastInteractId !== null) {
      lastInteractId = null;
      lastInteractLabel = null;
      gameState.setNearestInteractable(null);
    }

    // Throttled autosave every 60s during active play
    if (activePlay && elapsedSec - lastAutosaveElapsed >= AUTOSAVE_INTERVAL_SEC) {
      lastAutosaveElapsed = elapsedSec;
      performSave(true);
    }

    // Pull capped closest active chats (max 4 within 38m) & keep live EventBus bubble positions crisp
    const nearbyConvs = npcManager.getActiveConversations(pPos);
    const allowedBubbleSpeakers = new Set<NpcId>(nearbyConvs.map((c) => c.speaker));
    const bubblesList: NpcBubbleEvent[] = [];

    for (const [npcId, bubble] of activeBubbles.entries()) {
      bubble.remaining = Math.max(0, bubble.remaining - dt);
      const livePos = npcManager.getNpcPosition(npcId);
      if (livePos) {
        bubble.worldPos.x = livePos.x;
        bubble.worldPos.y = livePos.y + (npcId === 'be_lua' ? 1.85 : 2.25);
        bubble.worldPos.z = livePos.z;
      }
      if (bubble.remaining > 0) {
        if (allowedBubbleSpeakers.has(npcId)) {
          bubblesList.push(bubble);
        }
      } else {
        activeBubbles.delete(npcId);
      }
    }

    // Ensure any newly-in-range nearby conversation also renders immediately
    const renderedIds = new Set<NpcId>(bubblesList.map((b) => b.npcId));
    for (const conv of nearbyConvs) {
      if (!renderedIds.has(conv.speaker) && bubblesList.length < 4) {
        bubblesList.push({
          npcId: conv.speaker,
          speakerName: conv.speakerName,
          text: conv.text,
          worldPos: { ...conv.worldPos },
          duration: Math.max(conv.remaining, 2.5),
          remaining: conv.remaining,
          pairId: conv.pairId,
          turnIndex: conv.turnIndex,
          totalTurns: conv.totalTurns,
        });
        renderedIds.add(conv.speaker);
      }
    }

    // Render 3D scene (skip while WebGL context is lost)
    if (!contextLost) {
      renderer.render(scene, camera);
    }

    // Update HUD, minimap, compass, quest guides, and 3D-projected NPC speech bubbles
    ui.updateFrame(
      camera,
      cameraRig.getYaw(),
      pPos,
      pYaw,
      npcSnapshots,
      bubblesList,
      timeState,
      latestGuideMarkers,
    );
  }

  // Expose verification bridge on window.__GAME__
  window.__GAME__ = {
    renderer,
    scene,
    camera,
    getSnapshot: () => gameState.getSnapshot(),
    getNpcSnapshots: () => npcManager.getNpcSnapshots(),
    getNpcCount: () => npcManager.getNpcSnapshots().length,
    getLandmarkCount: () => LANDMARKS.length,
    getColliderCount: () => collisionWorld.getCount(),
    getInteriorCount: () => INTERIOR_BUILDINGS.length,
    getBridgeCount: () => BRIDGES.length,
    getWildlifeCount: () => wildlife.getWildlifeCount(),
    getTravelerCount: () =>
      npcManager.getNpcSnapshots().filter((n) => TRAVELER_ID_SET.has(n.id)).length,
    getCameraMode: () => cameraRig.getViewMode(),
    setCameraMode: (mode: CameraViewMode) => {
      applyCameraMode(mode);
    },
    getVehicleMode: () => player.getVehicleMode(),
    setVehicleMode: (mode: VehicleMode, force?: boolean) => selectVehicle(mode, Boolean(force)),
    unlockAllVehiclesForTest: () => {
      for (const mode of ALL_VEHICLE_MODES) {
        gameState.unlockVehicle(mode);
      }
    },
    isPlayerSitting: () => player.isSitting(),
    isPlayerSwimming: () => player.getIsSwimming(),
    isPlayerSheltered: () => player.getIsSheltered(),
    getEffectiveWaterLevel: () =>
      getEffectiveWaterLevel(gameState.getSnapshot().calendarWeather.floodActive),
    setWeatherMood: (partial: Partial<CalendarWeatherState>) => {
      applyWeatherMood(partial);
    },
    openActivity: (activity: ActivityModalKind) => {
      refreshLifestyleUiData();
      gameState.openActivity(activity);
    },
    getActiveGuideMarkers: () => latestGuideMarkers,
    getActiveConversations: () => npcManager.getActiveConversations(player.getPosition()),
    getWorldCounts: () => worldManager.getDebugCounts(),
    getAudioEnergy: () => audio.getAudioEnergy(),
    isAudioUnlocked: () => audio.isUnlocked(),
    getInteractables: () => [
      ...npcManager.getInteractableAnchors(),
      ...worldManager.getInteractableAnchors(),
      ...wildlife.getInteractableAnchors(),
    ],
    getInteractableAnchors: () => [
      ...npcManager.getInteractableAnchors(),
      ...worldManager.getInteractableAnchors(),
      ...wildlife.getInteractableAnchors(),
    ],
    setHour: (h: number) => {
      gameState.setTimeHour(h, true);
    },
    teleportTo: (x: number, z: number, yaw?: number) => {
      const y = getWalkableHeight(x, z);
      player.teleportTo({ x, y, z }, yaw);
      cameraRig.snapBehind({ x, y, z }, player.getYaw());
    },
    teleportToLandmark: (id: LandmarkId) => {
      const lm = getLandmarkById(id);
      const dest = getGroundedPos(lm.waystonePos.x + 2.2, lm.waystonePos.z + 2.2);
      gameState.requestTeleport(id, dest, player.getYaw());
    },
    triggerBell: () => {
      gameState.ringTempleBell({ ...BELL_POSITION });
      worldManager.triggerBellRing();
    },
    triggerBeacon: () => {
      const lit = gameState.lightSummitBeacon({ ...BEACON_POSITION });
      if (!lit) {
        gameState.releaseSkyLantern({ ...BEACON_POSITION });
      }
      worldManager.triggerBeaconAndLanterns();
    },
    saveNow: () => performSave(true),
    getTimePhase: () => getTimePhase(gameState.getSnapshot().time.hour),
    // Expansion 3.5 ("Thổi Hồn") hooks
    getWildlifeStates: () => ({
      buffaloes: wildlife.getBuffaloStates(),
      storks: wildlife.getStorkStates(),
      chickens: wildlife.getChickenStates(),
    }),
    getDynamicColliderCount: () => wildlife.getDynamicColliders().length,
    getMarketMerchantVisible: () => worldManager.isMarketMerchantVisible(),
    getActiveActionAnim: () => player.getActiveActionKind(),
    isCinematicActive: () => cameraRig.isCinematicActive(),
    isMusicMomentActive: () => audio.isMusicMomentActive(),
    getMusicGain: () => audio.getMusicGain(),
    forceRoadEvent: (kind?: RoadEventKind) => roadEvents.forceTrigger(kind),
    forceFishingBite: () => fishing.forceBite(),
    getFishingState: () => fishing.getState(),
    getSketchCount: () => gameState.getSnapshot().sketchedLandmarks.length,
    getSketchImage: (id: string) => getSketchImage(id),
    getLastTradePrices: () => latestPricedGoods.map((g) => ({ ...g })),
    triggerMusicMoment: (reason) => gameState.triggerMusicMoment(reason),
    isHudHidden: () => gameState.getSnapshot().hudHidden,
    setHudHidden: (b: boolean) => gameState.setHudHidden(b),
    getQuestMarkerMode: () => gameState.getSnapshot().questMarkerMode,
    setQuestMarkerMode: (m: QuestMarkerMode) => {
      gameState.setQuestMarkerMode(m);
      guideDirty = true;
    },
  };

  // Cleanup on page unload
  function disposeAll(): void {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (gameState.getSnapshot().started) {
      saveSystem.save(gameState.toSaveData());
    }
    timer.dispose();
    for (const u of unsubs) u();
    unsubs.length = 0;
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('pointerdown', unlockAudioOnce);
    window.removeEventListener('keydown', unlockAudioOnce);
    window.removeEventListener('resize', onResize);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    ui.dispose();
    npcManager.dispose();
    questSystem.dispose();
    audio.dispose();
    cameraRig.dispose();
    player.dispose();
    wildlife.dispose();
    worldManager.dispose();
    atmosphere.dispose();
    renderer.dispose();
  }

  window.addEventListener('beforeunload', disposeAll);

  // Kick off frame loop
  stepFrame();
}

bootstrap();
