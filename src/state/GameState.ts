import {
  ALL_LANDMARK_IDS,
  ALL_QUEST_IDS,
  ALL_RECIPE_IDS,
  getAffinityTier,
  type ActivityModalKind,
  type AudioSettings,
  type CalendarWeatherState,
  type CameraViewMode,
  type CollectibleKind,
  type DialogueViewState,
  type FestivalKind,
  type FishingState,
  type FortuneSlip,
  type GameStateSnapshot,
  type GearId,
  type IngredientId,
  type InteractableTarget,
  type LandmarkId,
  type LanternWishEntry,
  type ModalKind,
  type NpcId,
  type PlayerActionKind,
  type QuestDef,
  type QuestId,
  type QuestMarkerMode,
  type QuestObjective,
  type QuestProgress,
  type QuestStatus,
  type RecipeId,
  type RegionalMusicStyle,
  type RoadEventState,
  type RumorEntry,
  type SaveDataV4,
  type SeasonId,
  type SecretStoryEntry,
  type StaminaBuffState,
  type TimeOfDayPhase,
  type TimeOfDayState,
  type ToastEvent,
  type TradeGoodId,
  type Vec3,
  type VehicleMode,
  type WeatherKind,
} from '../types';
import {
  getEffectiveWaterLevel,
  getGroundedPos,
  getLandmarkById,
  getRegionZone,
} from '../world/TerrainHeight';
import { eventBus, type GameEventBus } from './EventBus';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: 0.85,
  music: 0.65,
  ambience: 0.75,
  sfx: 0.85,
  ui: 0.8,
  muted: false,
};

export const INITIAL_PLAYER_SPAWN: Vec3 = getGroundedPos(0, -229);
export const INITIAL_PLAYER_YAW = Math.PI; // Facing -Z (north) toward Làng An Yên square, Bác Năm & Cô Mây
export const INITIAL_HOUR = 9.0;
export const STARTER_COINS = 150;
export const STARTER_STAMINA = 100;
export const STARTER_UNLOCKED_VEHICLES: readonly VehicleMode[] = ['foot', 'sampan'] as const;
export const STARTER_INGREDIENTS: Readonly<Partial<Record<IngredientId, number>>> = {
  hoa_sen: 2,
  duong_phen: 1,
  thao_duoc: 2,
};
export const STARTER_UNLOCKED_RECIPES: readonly RecipeId[] = [...ALL_RECIPE_IDS];
export const COOKING_TRADE_INGREDIENTS: ReadonlySet<TradeGoodId> = new Set<TradeGoodId>([
  'duong_phen',
  'nuoc_mam',
  'tra_thai_nguyen',
]);

export function getTimePhase(hour: number): TimeOfDayPhase {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 7.5) return 'dawn';
  if (h >= 7.5 && h < 17) return 'day';
  if (h >= 17 && h < 19.5) return 'dusk';
  return 'night';
}

export function normalizeHour(hour: number): number {
  if (!Number.isFinite(hour)) return INITIAL_HOUR;
  return ((hour % 24) + 24) % 24;
}

export function getSeasonForLunarMonth(lunarMonth: number): SeasonId {
  const m = ((Math.floor(lunarMonth) - 1) % 12 + 12) % 12 + 1;
  if (m <= 3) return 'spring';
  if (m <= 6) return 'summer';
  if (m <= 9) return 'autumn';
  return 'winter';
}

export function getFestivalForLunarDate(
  lunarDay: number,
  lunarMonth: number,
): FestivalKind {
  if (lunarMonth === 1 && lunarDay >= 1 && lunarDay <= 5) return 'tet';
  if (lunarMonth === 7 && lunarDay >= 14 && lunarDay <= 16) return 'ram_thang_bay';
  return 'none';
}

export function getDefaultRainIntensity(weather: WeatherKind): number {
  if (weather === 'flood') return 0.9;
  if (weather === 'rain') return 0.65;
  return 0;
}

function createEmptyQuestRecord(): Record<QuestId, QuestProgress> {
  const record = {} as Record<QuestId, QuestProgress>;
  for (const id of ALL_QUEST_IDS) {
    record[id] = {
      id,
      status: 'available',
      objectives: [],
    };
  }
  return record;
}

function cloneQuestProgress(q: QuestProgress): QuestProgress {
  return {
    id: q.id,
    status: q.status,
    startedAt: q.startedAt,
    completedAt: q.completedAt,
    objectives: q.objectives.map((o) => ({ ...o })),
  };
}

function cloneQuestsRecord(
  quests: Partial<Record<QuestId, QuestProgress>>,
): Record<QuestId, QuestProgress> {
  const out = {} as Record<QuestId, QuestProgress>;
  for (const id of ALL_QUEST_IDS) {
    out[id] = cloneQuestProgress(
      quests[id] ?? { id, status: 'available', objectives: [] },
    );
  }
  return out;
}

export class GameStateStore {
  private readonly bus: GameEventBus;
  private toastSeq = 0;

  private started = false;
  private playerPos: Vec3 = { ...INITIAL_PLAYER_SPAWN };
  private playerYaw = INITIAL_PLAYER_YAW;
  private currentLandmark: LandmarkId | null = 'lang_an_yen';
  private time: TimeOfDayState = {
    hour: INITIAL_HOUR,
    phase: getTimePhase(INITIAL_HOUR),
    paused: false,
  };
  private discoveredLandmarks = new Set<LandmarkId>(['lang_an_yen']);
  private collectedIds = new Set<string>();
  private litLanternIds = new Set<string>();
  private bellRungCount = 0;
  private beaconLit = false;
  private quests: Record<QuestId, QuestProgress> = createEmptyQuestRecord();
  private questTemplates = new Map<QuestId, QuestDef>();
  private dialogueVars: Record<string, string | number | boolean> = {};
  private audio: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  private activeModal: ModalKind = 'none';
  private activeActivity: ActivityModalKind | null = null;
  private activeDialogue: DialogueViewState | null = null;
  private nearestInteractable: InteractableTarget | null = null;
  private photosTaken = 0;
  private playTimeSec = 0;
  private npcChatsWitnessed = 0;
  private lanternsReleasedCount = 0;

  // Expansion 2.0 state
  private cameraMode: CameraViewMode = 'third_person';
  private isSitting = false;
  private incenseLitCount = 0;
  private drumsPlayedCount = 0;
  private wishesMadeCount = 0;
  private poemsReadCount = 0;
  private seatsRestedCount = 0;

  // Expansion 3.0 state: Thiên Lý Việt Nam
  private coins = STARTER_COINS;
  private stamina = STARTER_STAMINA;
  private vehicleMode: VehicleMode = 'foot';
  private unlockedVehicles = new Set<VehicleMode>(STARTER_UNLOCKED_VEHICLES);
  private ownedGear = new Set<GearId>();
  private inventoryGoods: Partial<Record<TradeGoodId, number>> = {};
  private inventoryDishes: Partial<Record<RecipeId, number>> = {};
  private sketchedLandmarks = new Set<LandmarkId>();
  private collectedCaDaoIds = new Set<string>();
  private lastFortuneSlipId: string | null = null;
  private lastFortuneDay: number | null = null;
  private lunarDay = 1;
  private lunarMonth = 1;
  private season: SeasonId = 'spring';
  private weather: WeatherKind = 'sunny';
  private festival: FestivalKind = 'none';
  private weatherAutoCycle = true;
  private rainIntensity = 0;
  private musicStyle: RegionalMusicStyle = 'auto';
  private wishesLaunched: LanternWishEntry[] = [];
  private minigamesPlayedCount = 0;
  private mealsCookedCount = 0;
  private tradesCompletedCount = 0;
  private dishesSharedCount = 0;
  private relicsFoundCount = 0;
  private isSwimming = false;
  private isSheltered = false;

  // Expansion 3.5 state: Thổi Hồn
  private npcAffinity: Record<string, number> = {};
  private unlockedSecretStories: SecretStoryEntry[] = [];
  private rumors: RumorEntry[] = [];
  private unlockedRecipes = new Set<RecipeId>(STARTER_UNLOCKED_RECIPES);
  private inventoryIngredients: Partial<Record<IngredientId, number>> = {
    ...STARTER_INGREDIENTS,
  };
  private questMarkerMode: QuestMarkerMode = 'tracked_only';
  private fishCaughtCount = 0;
  private petsGivenCount = 0;
  private remediesGivenCount = 0;
  private roadEventsCompletedCount = 0;
  private rareItemsBought = new Set<string>();
  private sketchedIds = new Set<string>();
  private hudHidden = false;
  private musicMomentsEnabled = true;
  private activeActionAnim: PlayerActionKind | null = null;
  private fishingState: FishingState = 'idle';
  private activeRoadEvent: RoadEventState | null = null;
  private staminaBuff: StaminaBuffState = null;
  private trackedQuestId: QuestId | null = null;

  constructor(bus: GameEventBus = eventBus) {
    this.bus = bus;
  }

  getEventBus(): GameEventBus {
    return this.bus;
  }

  getCalendarWeatherState(): CalendarWeatherState {
    const floodActive = this.weather === 'flood';
    return {
      lunarDay: this.lunarDay,
      lunarMonth: this.lunarMonth,
      season: this.season,
      weather: this.weather,
      festival: this.festival,
      isMarketDay: this.lunarDay % 5 === 1 || this.lunarDay === 15,
      floodActive,
      autoCycle: this.weatherAutoCycle,
      rainIntensity: this.rainIntensity,
    };
  }

  getSnapshot(): GameStateSnapshot {
    const calendarWeather = this.getCalendarWeatherState();
    return {
      started: this.started,
      playerPos: { ...this.playerPos },
      playerYaw: this.playerYaw,
      currentLandmark: this.currentLandmark,
      currentZone: getRegionZone(this.playerPos.x, this.playerPos.z),
      time: { ...this.time },
      discoveredLandmarks: Array.from(this.discoveredLandmarks),
      collectedIds: Array.from(this.collectedIds),
      litLanternIds: Array.from(this.litLanternIds),
      bellRungCount: this.bellRungCount,
      beaconLit: this.beaconLit,
      quests: cloneQuestsRecord(this.quests),
      dialogueVars: { ...this.dialogueVars },
      audio: { ...this.audio },
      activeModal: this.activeModal,
      activeActivity: this.activeActivity,
      activeDialogue: this.activeDialogue
        ? {
            ...this.activeDialogue,
            choices: this.activeDialogue.choices.map((c) => ({ ...c })),
          }
        : null,
      nearestInteractable: this.nearestInteractable
        ? {
            ...this.nearestInteractable,
            position: { ...this.nearestInteractable.position },
          }
        : null,
      photosTaken: this.photosTaken,
      playTimeSec: this.playTimeSec,
      npcChatsWitnessed: this.npcChatsWitnessed,
      lanternsReleasedCount: this.lanternsReleasedCount,
      cameraMode: this.cameraMode,
      isSitting: this.isSitting,
      isSwimming: this.isSwimming,
      isSheltered: this.isSheltered,
      effectiveWaterLevel: getEffectiveWaterLevel(calendarWeather.floodActive),
      incenseLitCount: this.incenseLitCount,
      drumsPlayedCount: this.drumsPlayedCount,
      wishesMadeCount: this.wishesMadeCount,
      poemsReadCount: this.poemsReadCount,
      seatsRestedCount: this.seatsRestedCount,
      coins: this.coins,
      stamina: this.stamina,
      vehicleMode: this.vehicleMode,
      unlockedVehicles: Array.from(this.unlockedVehicles),
      ownedGear: Array.from(this.ownedGear),
      inventoryGoods: { ...this.inventoryGoods },
      inventoryDishes: { ...this.inventoryDishes },
      sketchedLandmarks: Array.from(this.sketchedLandmarks),
      collectedCaDaoIds: Array.from(this.collectedCaDaoIds),
      lastFortuneSlipId: this.lastFortuneSlipId,
      lastFortuneDay: this.lastFortuneDay,
      lunarDay: this.lunarDay,
      lunarMonth: this.lunarMonth,
      season: this.season,
      weather: this.weather,
      festival: this.festival,
      weatherAutoCycle: this.weatherAutoCycle,
      calendarWeather,
      musicStyle: this.musicStyle,
      wishesLaunched: this.wishesLaunched.map((w) => ({ ...w })),
      minigamesPlayedCount: this.minigamesPlayedCount,
      mealsCookedCount: this.mealsCookedCount,
      tradesCompletedCount: this.tradesCompletedCount,
      dishesSharedCount: this.dishesSharedCount,
      relicsFoundCount: this.relicsFoundCount,
      // Expansion 3.5: Thổi Hồn
      npcAffinity: { ...this.npcAffinity },
      unlockedSecretStories: this.unlockedSecretStories.map((s) => ({ ...s })),
      rumors: this.rumors.map((r) => ({ ...r })),
      unlockedRecipes: Array.from(this.unlockedRecipes),
      inventoryIngredients: { ...this.inventoryIngredients },
      questMarkerMode: this.questMarkerMode,
      fishCaughtCount: this.fishCaughtCount,
      petsGivenCount: this.petsGivenCount,
      remediesGivenCount: this.remediesGivenCount,
      roadEventsCompletedCount: this.roadEventsCompletedCount,
      rareItemsBought: Array.from(this.rareItemsBought),
      sketchedIds: Array.from(this.sketchedIds),
      hudHidden: this.hudHidden,
      musicMomentsEnabled: this.musicMomentsEnabled,
      activeActionAnim: this.activeActionAnim,
      fishingState: this.fishingState,
      activeRoadEvent: this.activeRoadEvent
        ? {
            ...this.activeRoadEvent,
            targetPos: this.activeRoadEvent.targetPos
              ? { ...this.activeRoadEvent.targetPos }
              : undefined,
            choices: this.activeRoadEvent.choices.map((c) => ({ ...c })),
          }
        : null,
      staminaBuff: this.staminaBuff ? { ...this.staminaBuff } : null,
      isMarketMerchantActive: calendarWeather.isMarketDay || this.lunarDay === 15,
      trackedQuestId: this.trackedQuestId,
    };
  }

  private emitStateChanged(): void {
    this.bus.emit('state:changed', { snapshot: this.getSnapshot() });
  }

  setStarted(started: boolean): void {
    if (this.started === started) return;
    this.started = started;
    this.emitStateChanged();
  }

  setPlayerTransform(pos: Vec3, yaw: number, emitChange = false): void {
    this.playerPos = { x: pos.x, y: pos.y, z: pos.z };
    this.playerYaw = yaw;
    if (emitChange) {
      this.emitStateChanged();
    }
  }

  setCurrentLandmark(landmarkId: LandmarkId | null): void {
    if (this.currentLandmark === landmarkId) return;
    this.currentLandmark = landmarkId;
    this.emitStateChanged();
  }

  setCameraMode(mode: CameraViewMode): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.bus.emit('camera:mode_changed', { mode });
    this.emitStateChanged();
  }

  setIsSitting(isSitting: boolean, seatId?: string): void {
    if (this.isSitting === isSitting) return;
    this.isSitting = isSitting;
    this.bus.emit('player:sitting_changed', { isSitting, seatId });
    this.emitStateChanged();
  }

  setIsSwimming(isSwimming: boolean): void {
    if (this.isSwimming === isSwimming) return;
    this.isSwimming = isSwimming;
    this.bus.emit('player:swimming_changed', { isSwimming });
    this.emitStateChanged();
  }

  setIsSheltered(isSheltered: boolean, interiorId: string | null = null): void {
    if (this.isSheltered === isSheltered) return;
    this.isSheltered = isSheltered;
    this.bus.emit('player:shelter_changed', { isSheltered, interiorId });
    this.emitStateChanged();
  }

  // ---------------------------------------------------------------------------
  // Expansion 3.0 Mutators: Vehicles, Coins, Stamina, Economy, Cooking, Culture
  // ---------------------------------------------------------------------------

  unlockVehicle(mode: VehicleMode): boolean {
    if (this.unlockedVehicles.has(mode)) return false;
    this.unlockedVehicles.add(mode);
    this.bus.emit('vehicle:unlocked', { mode });
    this.emitStateChanged();
    return true;
  }

  hasVehicle(mode: VehicleMode): boolean {
    return this.unlockedVehicles.has(mode);
  }

  setVehicleMode(mode: VehicleMode): boolean {
    if (!this.unlockedVehicles.has(mode)) return false;
    if (this.vehicleMode === mode) return true;
    const previous = this.vehicleMode;
    this.vehicleMode = mode;
    if (this.isSitting && mode !== 'foot') {
      this.isSitting = false;
      this.bus.emit('player:sitting_changed', { isSitting: false });
    }
    this.bus.emit('vehicle:changed', { mode, previous });
    this.emitStateChanged();
    return true;
  }

  addCoins(delta: number, reason?: string): number {
    if (!Number.isFinite(delta) || delta === 0) return this.coins;
    const rounded = Math.trunc(delta);
    const next = Math.max(0, this.coins + rounded);
    const actualDelta = next - this.coins;
    this.coins = next;
    if (actualDelta !== 0) {
      this.bus.emit('economy:coins_changed', {
        coins: this.coins,
        delta: actualDelta,
        reason,
      });
      if (actualDelta > 0) {
        this.bus.emit('audio:cue', { cue: 'coin_clink' });
      }
      this.emitStateChanged();
    }
    return this.coins;
  }

  spendCoins(amount: number, reason?: string): boolean {
    if (!Number.isFinite(amount) || amount < 0) return false;
    const cost = Math.trunc(amount);
    if (cost === 0) return true;
    if (this.coins < cost) return false;
    this.coins -= cost;
    this.bus.emit('economy:coins_changed', {
      coins: this.coins,
      delta: -cost,
      reason,
    });
    this.bus.emit('audio:cue', { cue: 'coin_clink' });
    this.emitStateChanged();
    return true;
  }

  setStamina(value: number, emitChange = false): number {
    if (!Number.isFinite(value)) return this.stamina;
    const clamped = Math.max(0, Math.min(100, value));
    if (Math.abs(clamped - this.stamina) < 1e-4) return this.stamina;
    this.stamina = clamped;
    this.bus.emit('player:stamina_changed', { stamina: this.stamina });
    if (emitChange) {
      this.emitStateChanged();
    }
    return this.stamina;
  }

  adjustStamina(delta: number, emitChange = false): number {
    return this.setStamina(this.stamina + delta, emitChange);
  }

  addGear(gearId: GearId): boolean {
    if (this.ownedGear.has(gearId)) return false;
    this.ownedGear.add(gearId);
    this.bus.emit('economy:gear_acquired', { gearId });
    this.bus.emit('audio:cue', { cue: 'chime_collect' });
    this.emitStateChanged();
    return true;
  }

  hasGear(gearId: GearId): boolean {
    return this.ownedGear.has(gearId);
  }

  getTradeGoodCount(goodId: TradeGoodId): number {
    return this.inventoryGoods[goodId] ?? 0;
  }

  addTradeGood(goodId: TradeGoodId, qty = 1): number {
    const count = Math.max(0, Math.floor(qty));
    if (count === 0) return this.getTradeGoodCount(goodId);
    const next = this.getTradeGoodCount(goodId) + count;
    this.inventoryGoods[goodId] = next;
    this.emitStateChanged();
    return next;
  }

  removeTradeGood(goodId: TradeGoodId, qty = 1): boolean {
    const count = Math.max(0, Math.floor(qty));
    const current = this.getTradeGoodCount(goodId);
    if (count === 0) return true;
    if (current < count) return false;
    const next = current - count;
    if (next === 0) {
      delete this.inventoryGoods[goodId];
    } else {
      this.inventoryGoods[goodId] = next;
    }
    this.emitStateChanged();
    return true;
  }

  recordTrade(
    goodId: TradeGoodId,
    action: 'buy' | 'sell',
    quantity: number,
    totalCoins: number,
  ): boolean {
    const qty = Math.max(1, Math.floor(quantity));
    const price = Math.max(0, Math.floor(totalCoins));
    if (action === 'buy') {
      if (this.coins < price) return false;
      this.coins -= price;
      this.inventoryGoods[goodId] = this.getTradeGoodCount(goodId) + qty;
      if (COOKING_TRADE_INGREDIENTS.has(goodId)) {
        const ingId = goodId as IngredientId;
        this.inventoryIngredients[ingId] = (this.inventoryIngredients[ingId] ?? 0) + qty;
      }
      this.bus.emit('economy:coins_changed', {
        coins: this.coins,
        delta: -price,
        reason: `buy_${goodId}`,
      });
    } else {
      if (this.getTradeGoodCount(goodId) < qty) return false;
      const next = this.getTradeGoodCount(goodId) - qty;
      if (next === 0) delete this.inventoryGoods[goodId];
      else this.inventoryGoods[goodId] = next;
      if (COOKING_TRADE_INGREDIENTS.has(goodId)) {
        const ingId = goodId as IngredientId;
        const nextIng = Math.max(0, (this.inventoryIngredients[ingId] ?? 0) - qty);
        if (nextIng === 0) delete this.inventoryIngredients[ingId];
        else this.inventoryIngredients[ingId] = nextIng;
      }
      this.coins += price;
      this.bus.emit('economy:coins_changed', {
        coins: this.coins,
        delta: price,
        reason: `sell_${goodId}`,
      });
    }
    this.tradesCompletedCount += 1;
    this.bus.emit('economy:trade_completed', {
      goodId,
      action,
      quantity: qty,
      totalCoins: price,
    });
    this.bus.emit('audio:cue', { cue: 'coin_clink' });
    this.emitStateChanged();
    return true;
  }

  getDishCount(recipeId: RecipeId): number {
    return this.inventoryDishes[recipeId] ?? 0;
  }

  addDish(recipeId: RecipeId, qty = 1): number {
    const count = Math.max(0, Math.floor(qty));
    if (count === 0) return this.getDishCount(recipeId);
    const next = this.getDishCount(recipeId) + count;
    this.inventoryDishes[recipeId] = next;
    this.emitStateChanged();
    return next;
  }

  cookMeal(recipeId: RecipeId): number {
    this.inventoryDishes[recipeId] = this.getDishCount(recipeId) + 1;
    this.mealsCookedCount += 1;
    this.bus.emit('cooking:meal_cooked', {
      recipeId,
      totalCooked: this.mealsCookedCount,
    });
    this.bus.emit('audio:cue', { cue: 'cook_sizzle' });
    this.emitStateChanged();
    return this.mealsCookedCount;
  }

  consumeDish(recipeId: RecipeId, staminaRestore = 35): boolean {
    const current = this.getDishCount(recipeId);
    if (current <= 0) return false;
    if (current === 1) delete this.inventoryDishes[recipeId];
    else this.inventoryDishes[recipeId] = current - 1;
    const prev = this.stamina;
    this.stamina = Math.min(100, this.stamina + Math.max(0, staminaRestore));
    const restored = this.stamina - prev;
    this.bus.emit('player:stamina_changed', { stamina: this.stamina });
    this.bus.emit('cooking:dish_consumed', { recipeId, staminaRestored: restored });
    this.emitStateChanged();
    return true;
  }

  shareDish(recipeId: RecipeId): boolean {
    const current = this.getDishCount(recipeId);
    if (current <= 0) return false;
    if (current === 1) delete this.inventoryDishes[recipeId];
    else this.inventoryDishes[recipeId] = current - 1;
    this.dishesSharedCount += 1;
    this.bus.emit('cooking:dish_shared', {
      recipeId,
      totalShared: this.dishesSharedCount,
    });
    this.emitStateChanged();
    return true;
  }

  recordSketch(landmarkId: LandmarkId): boolean {
    if (!ALL_LANDMARK_IDS.includes(landmarkId)) return false;
    if (this.sketchedLandmarks.has(landmarkId)) return false;
    this.sketchedLandmarks.add(landmarkId);
    this.bus.emit('sketch:completed', {
      landmarkId,
      totalSketches: this.sketchedLandmarks.size,
    });
    this.bus.emit('audio:cue', { cue: 'sketch_pencil' });
    this.emitStateChanged();
    return true;
  }

  hasSketched(landmarkId: LandmarkId): boolean {
    return this.sketchedLandmarks.has(landmarkId);
  }

  collectCaDao(id: string): boolean {
    if (!id || this.collectedCaDaoIds.has(id)) return false;
    this.collectedCaDaoIds.add(id);
    this.bus.emit('cadao:collected', {
      id,
      totalCollected: this.collectedCaDaoIds.size,
    });
    this.bus.emit('audio:cue', { cue: 'chime_collect' });
    this.emitStateChanged();
    return true;
  }

  hasCaDao(id: string): boolean {
    return this.collectedCaDaoIds.has(id);
  }

  recordFortuneSlip(slip: FortuneSlip): void {
    this.lastFortuneSlipId = slip.id;
    this.lastFortuneDay = this.lunarDay;
    if (slip.coinDelta !== 0) {
      this.coins = Math.max(0, this.coins + Math.trunc(slip.coinDelta));
      this.bus.emit('economy:coins_changed', {
        coins: this.coins,
        delta: Math.trunc(slip.coinDelta),
        reason: `fortune_${slip.id}`,
      });
    }
    this.bus.emit('fortune:drawn', { slip, lunarDay: this.lunarDay });
    this.bus.emit('audio:cue', { cue: 'fortune_shake' });
    this.emitStateChanged();
  }

  launchLanternWish(text: string, position?: Vec3): number {
    const trimmed = text.trim().slice(0, 120) || 'Bình an vạn dặm';
    this.wishesLaunched.push({ text: trimmed, createdAt: Date.now() });
    this.lanternsReleasedCount += 1;
    this.bus.emit('lantern_wish:launched', {
      text: trimmed,
      totalWishes: this.wishesLaunched.length,
      position: position ? { ...position } : undefined,
    });
    if (position) {
      this.bus.emit('world:sky_lantern_released', {
        position: { ...position },
        totalCount: this.lanternsReleasedCount,
      });
    }
    this.bus.emit('audio:cue', { cue: 'lantern_light', position });
    this.emitStateChanged();
    return this.wishesLaunched.length;
  }

  recordMinigameResult(
    kind: 'dice' | 'swing' | 'lantern',
    won: boolean,
    coinDelta = 0,
  ): number {
    this.minigamesPlayedCount += 1;
    if (coinDelta !== 0) {
      const delta = Math.trunc(coinDelta);
      this.coins = Math.max(0, this.coins + delta);
      this.bus.emit('economy:coins_changed', {
        coins: this.coins,
        delta,
        reason: `minigame_${kind}`,
      });
    }
    this.bus.emit('minigame:completed', {
      kind,
      won,
      coinDelta: Math.trunc(coinDelta),
      totalPlayed: this.minigamesPlayedCount,
    });
    this.emitStateChanged();
    return this.minigamesPlayedCount;
  }

  findRelic(position?: Vec3): number {
    this.relicsFoundCount += 1;
    this.bus.emit('relic:found', {
      count: this.relicsFoundCount,
      position: position ? { ...position } : undefined,
    });
    this.bus.emit('audio:cue', { cue: 'discovery_fanfare', position });
    this.emitStateChanged();
    return this.relicsFoundCount;
  }

  setCalendarState(
    partial: Partial<{
      lunarDay: number;
      lunarMonth: number;
      season: SeasonId;
      weather: WeatherKind;
      festival: FestivalKind;
      autoCycle: boolean;
      rainIntensity: number;
    }>,
  ): void {
    if (partial.lunarDay !== undefined && Number.isFinite(partial.lunarDay)) {
      this.lunarDay = Math.max(1, Math.min(30, Math.floor(partial.lunarDay)));
    }
    if (partial.lunarMonth !== undefined && Number.isFinite(partial.lunarMonth)) {
      this.lunarMonth = Math.max(1, Math.min(12, Math.floor(partial.lunarMonth)));
    }
    if (partial.season !== undefined) {
      this.season = partial.season;
    } else if (partial.lunarMonth !== undefined) {
      this.season = getSeasonForLunarMonth(this.lunarMonth);
    }
    if (partial.weather !== undefined) {
      this.weather = partial.weather;
      if (partial.rainIntensity === undefined) {
        this.rainIntensity = getDefaultRainIntensity(this.weather);
      }
    }
    if (partial.rainIntensity !== undefined && Number.isFinite(partial.rainIntensity)) {
      this.rainIntensity = Math.max(0, Math.min(1, partial.rainIntensity));
    }
    if (partial.festival !== undefined) {
      this.festival = partial.festival;
    } else if (partial.lunarDay !== undefined || partial.lunarMonth !== undefined) {
      this.festival = getFestivalForLunarDate(this.lunarDay, this.lunarMonth);
    }
    if (partial.autoCycle !== undefined) {
      this.weatherAutoCycle = partial.autoCycle;
    }
    this.bus.emit('calendar:changed', this.getCalendarWeatherState());
    this.emitStateChanged();
  }

  advanceLunarDay(days = 1): void {
    const step = Math.max(1, Math.floor(days));
    const totalDays = (this.lunarMonth - 1) * 30 + (this.lunarDay - 1) + step;
    const wrapped = ((totalDays % 360) + 360) % 360;
    this.lunarMonth = Math.floor(wrapped / 30) + 1;
    this.lunarDay = (wrapped % 30) + 1;
    this.season = getSeasonForLunarMonth(this.lunarMonth);
    this.festival = getFestivalForLunarDate(this.lunarDay, this.lunarMonth);
    this.bus.emit('calendar:changed', this.getCalendarWeatherState());
    this.emitStateChanged();
  }

  setMusicStyle(style: RegionalMusicStyle): void {
    if (this.musicStyle === style) return;
    this.musicStyle = style;
    this.bus.emit('music:style_changed', { style });
    this.emitStateChanged();
  }

  openActivity(activity: ActivityModalKind): void {
    const prevModal = this.activeModal;
    const prevActivity = this.activeActivity;
    this.activeActivity = activity;
    this.activeModal = 'activity';
    if (prevModal !== 'activity') {
      if (prevModal === 'dialogue' && this.activeDialogue !== null) {
        const prevNpc = this.activeDialogue.npcId;
        this.activeDialogue = null;
        this.bus.emit('dialogue:close', { npcId: prevNpc });
      }
      this.bus.emit('modal:changed', { modal: 'activity', previous: prevModal });
    }
    if (prevActivity !== activity) {
      this.bus.emit('activity:changed', { activity, previous: prevActivity });
    }
    this.emitStateChanged();
  }

  closeActivity(): void {
    const prevActivity = this.activeActivity;
    const prevModal = this.activeModal;
    this.activeActivity = null;
    if (this.activeModal === 'activity') {
      this.activeModal = 'none';
      this.bus.emit('modal:changed', { modal: 'none', previous: prevModal });
    }
    if (prevActivity !== null) {
      this.bus.emit('activity:changed', { activity: null, previous: prevActivity });
    }
    this.emitStateChanged();
  }

  // ---------------------------------------------------------------------------
  // Core World Discovery, Collectibles, Rituals & Quests
  // ---------------------------------------------------------------------------

  discoverLandmark(landmarkId: LandmarkId): boolean {
    if (!ALL_LANDMARK_IDS.includes(landmarkId)) return false;
    if (this.discoveredLandmarks.has(landmarkId)) return false;
    this.discoveredLandmarks.add(landmarkId);
    const lm = getLandmarkById(landmarkId);
    this.bus.emit('landmark:discovered', {
      landmarkId,
      totalDiscovered: this.discoveredLandmarks.size,
    });
    this.bus.emit('audio:cue', { cue: 'discovery_fanfare' });
    this.showToast({
      titleVi: `Khám phá: ${lm.nameVi}`,
      messageVi: lm.subtitleVi,
      kind: 'discovery',
      durationMs: 4200,
    });
    this.emitStateChanged();
    return true;
  }

  isLandmarkDiscovered(landmarkId: LandmarkId): boolean {
    return this.discoveredLandmarks.has(landmarkId);
  }

  collectItem(id: string, kind: CollectibleKind, nameVi?: string): boolean {
    if (this.collectedIds.has(id)) return false;
    this.collectedIds.add(id);
    // Feed gathering directly into cooking & remedies ingredients
    this.inventoryIngredients[kind] = (this.inventoryIngredients[kind] ?? 0) + 1;
    this.bus.emit('collectible:picked', {
      id,
      kind,
      totalCollected: this.collectedIds.size,
    });
    this.bus.emit('audio:cue', { cue: 'chime_collect' });
    if (nameVi) {
      this.showToast({
        titleVi: `Nhặt được ${nameVi}`,
        messageVi: `Đã sưu tầm ${this.collectedIds.size} kỷ vật cố hương`,
        kind: 'collectible',
        durationMs: 3200,
      });
    }
    this.emitStateChanged();
    return true;
  }

  hasCollected(id: string): boolean {
    return this.collectedIds.has(id);
  }

  lightWharfLantern(lanternId: string): boolean {
    if (this.litLanternIds.has(lanternId)) return false;
    this.litLanternIds.add(lanternId);
    this.bus.emit('world:wharf_lantern_lit', {
      lanternId,
      totalLit: this.litLanternIds.size,
    });
    this.bus.emit('audio:cue', { cue: 'lantern_light' });
    this.emitStateChanged();
    return true;
  }

  isWharfLanternLit(lanternId: string): boolean {
    return this.litLanternIds.has(lanternId);
  }

  ringTempleBell(position: Vec3): number {
    this.bellRungCount += 1;
    this.bus.emit('world:bell_rung', {
      count: this.bellRungCount,
      position: { ...position },
    });
    this.bus.emit('audio:cue', { cue: 'bell_toll', position: { ...position } });
    this.emitStateChanged();
    return this.bellRungCount;
  }

  lightIncense(position: Vec3): number {
    this.incenseLitCount += 1;
    this.bus.emit('world:incense_lit', {
      count: this.incenseLitCount,
      position: { ...position },
    });
    this.bus.emit('audio:cue', { cue: 'incense_chime', position: { ...position } });
    this.showToast({
      titleVi: 'Thắp nén hương trầm',
      messageVi: 'Khói hương lan nhẹ giữa chính điện Chùa Cổ Đỉnh Mây.',
      kind: 'info',
      durationMs: 3400,
    });
    this.emitStateChanged();
    return this.incenseLitCount;
  }

  playDrum(position: Vec3): number {
    this.drumsPlayedCount += 1;
    this.bus.emit('world:drum_played', {
      count: this.drumsPlayedCount,
      position: { ...position },
    });
    this.bus.emit('audio:cue', { cue: 'drum_beat', position: { ...position } });
    this.emitStateChanged();
    return this.drumsPlayedCount;
  }

  makeWish(position: Vec3): number {
    this.wishesMadeCount += 1;
    this.bus.emit('world:wish_made', {
      count: this.wishesMadeCount,
      position: { ...position },
    });
    this.bus.emit('audio:cue', { cue: 'wish_chime', position: { ...position } });
    this.showToast({
      titleVi: 'Gửi lời nguyện bên Thác Bạc',
      messageVi: 'Hơi nước mát lành mang điều ước bay khắp non sông.',
      kind: 'info',
      durationMs: 3600,
    });
    this.emitStateChanged();
    return this.wishesMadeCount;
  }

  readPoem(position: Vec3): number {
    this.poemsReadCount += 1;
    this.bus.emit('world:poem_read', {
      count: this.poemsReadCount,
      position: { ...position },
    });
    this.bus.emit('audio:cue', { cue: 'ui_open', position: { ...position } });
    this.emitStateChanged();
    return this.poemsReadCount;
  }

  restAtSeat(seatId?: string): number {
    this.seatsRestedCount += 1;
    const wasSitting = this.isSitting;
    this.isSitting = true;
    this.stamina = Math.min(100, this.stamina + 25);
    if (!wasSitting) {
      this.bus.emit('player:sitting_changed', { isSitting: true, seatId });
    }
    this.bus.emit('player:stamina_changed', { stamina: this.stamina });
    this.bus.emit('audio:cue', { cue: 'seat_rest' });
    this.emitStateChanged();
    return this.seatsRestedCount;
  }

  lightSummitBeacon(position: Vec3): boolean {
    if (this.beaconLit) return false;
    this.beaconLit = true;
    this.bus.emit('world:beacon_lit', { position: { ...position } });
    this.bus.emit('audio:cue', { cue: 'beacon_ignite', position: { ...position } });
    this.showToast({
      titleVi: 'Đài Vọng Cổ rực sáng!',
      messageVi: 'Ánh lửa thiêng soi rọi khắp dải đất Thiên Lý Việt Nam.',
      kind: 'discovery',
      durationMs: 4500,
    });
    this.emitStateChanged();
    return true;
  }

  releaseSkyLantern(position: Vec3): number {
    this.lanternsReleasedCount += 1;
    this.bus.emit('world:sky_lantern_released', {
      position: { ...position },
      totalCount: this.lanternsReleasedCount,
    });
    this.bus.emit('audio:cue', { cue: 'lantern_light', position: { ...position } });
    this.emitStateChanged();
    return this.lanternsReleasedCount;
  }

  registerQuestDefs(defs: readonly QuestDef[]): void {
    for (const def of defs) {
      this.questTemplates.set(def.id, def);
      const existing = this.quests[def.id];
      if (!existing || existing.objectives.length === 0) {
        this.quests[def.id] = {
          id: def.id,
          status: existing?.status ?? 'available',
          startedAt: existing?.startedAt,
          completedAt: existing?.completedAt,
          objectives: def.objectives.map<QuestObjective>((obj) => ({
            id: obj.id,
            descriptionVi: obj.descriptionVi,
            current: 0,
            target: obj.target,
            done: false,
          })),
        };
      }
    }
    this.emitStateChanged();
  }

  getQuest(questId: QuestId): QuestProgress {
    return cloneQuestProgress(this.quests[questId]);
  }

  startQuest(questId: QuestId): boolean {
    const q = this.quests[questId];
    if (!q || q.status !== 'available') return false;
    q.status = 'active';
    q.startedAt = Date.now();
    const def = this.questTemplates.get(questId);
    this.bus.emit('quest:updated', {
      questId,
      status: q.status,
      progress: cloneQuestProgress(q),
    });
    this.bus.emit('audio:cue', { cue: 'quest_accept' });
    this.showToast({
      titleVi: `Nhiệm vụ mới: ${def?.titleVi ?? questId}`,
      messageVi: def?.summaryVi,
      kind: 'quest',
      durationMs: 4000,
    });
    this.emitStateChanged();
    return true;
  }

  updateQuestObjective(
    questId: QuestId,
    objectiveId: string,
    current: number,
  ): boolean {
    const q = this.quests[questId];
    if (!q || (q.status !== 'active' && q.status !== 'ready')) return false;
    const obj = q.objectives.find((o) => o.id === objectiveId);
    if (!obj) return false;
    const clamped = Math.max(0, Math.min(obj.target, Math.floor(current)));
    if (obj.current === clamped && obj.done === (clamped >= obj.target)) {
      return false;
    }
    obj.current = clamped;
    obj.done = obj.current >= obj.target;

    const allDone = q.objectives.length > 0 && q.objectives.every((o) => o.done);
    if (allDone && q.status === 'active') {
      q.status = 'ready';
    } else if (!allDone && q.status === 'ready') {
      q.status = 'active';
    }

    this.bus.emit('quest:updated', {
      questId,
      status: q.status,
      progress: cloneQuestProgress(q),
    });
    this.emitStateChanged();
    return true;
  }

  setQuestStatus(questId: QuestId, status: QuestStatus): void {
    const q = this.quests[questId];
    if (!q || q.status === status) return;
    q.status = status;
    if (status === 'active' && !q.startedAt) q.startedAt = Date.now();
    if (status === 'completed') {
      q.completedAt = Date.now();
      for (const obj of q.objectives) {
        obj.current = obj.target;
        obj.done = true;
      }
    }
    this.bus.emit('quest:updated', {
      questId,
      status: q.status,
      progress: cloneQuestProgress(q),
    });
    this.emitStateChanged();
  }

  completeQuest(questId: QuestId): boolean {
    const q = this.quests[questId];
    if (!q || q.status === 'completed') return false;
    q.status = 'completed';
    q.completedAt = Date.now();
    for (const obj of q.objectives) {
      obj.current = obj.target;
      obj.done = true;
    }
    const def = this.questTemplates.get(questId);
    this.bus.emit('quest:updated', {
      questId,
      status: q.status,
      progress: cloneQuestProgress(q),
    });
    this.bus.emit('audio:cue', { cue: 'quest_complete' });
    this.showToast({
      titleVi: `Hoàn thành: ${def?.titleVi ?? questId}`,
      messageVi: def?.rewardTextVi,
      kind: 'quest',
      durationMs: 4500,
    });
    this.emitStateChanged();
    return true;
  }

  setDialogueVar(key: string, value: string | number | boolean): void {
    if (this.dialogueVars[key] === value) return;
    this.dialogueVars[key] = value;
    this.emitStateChanged();
  }

  getDialogueVar(key: string): string | number | boolean | undefined {
    return this.dialogueVars[key];
  }

  setActiveModal(modal: ModalKind): void {
    if (this.activeModal === modal) return;
    const previous = this.activeModal;
    this.activeModal = modal;
    if (modal !== 'dialogue' && this.activeDialogue !== null) {
      const prevNpc = this.activeDialogue.npcId;
      this.activeDialogue = null;
      this.bus.emit('dialogue:close', { npcId: prevNpc });
    }
    if (modal !== 'activity' && this.activeActivity !== null) {
      const prevActivity = this.activeActivity;
      this.activeActivity = null;
      this.bus.emit('activity:changed', { activity: null, previous: prevActivity });
    }
    this.bus.emit('modal:changed', { modal, previous });
    this.emitStateChanged();
  }

  openDialogue(view: DialogueViewState): void {
    const previous = this.activeModal;
    this.activeDialogue = {
      ...view,
      choices: view.choices.map((c) => ({ ...c })),
    };
    this.activeModal = 'dialogue';
    if (this.activeActivity !== null) {
      const prevAct = this.activeActivity;
      this.activeActivity = null;
      this.bus.emit('activity:changed', { activity: null, previous: prevAct });
    }
    if (previous !== 'dialogue') {
      this.bus.emit('modal:changed', { modal: 'dialogue', previous });
    }
    this.bus.emit('dialogue:open', this.activeDialogue);
    this.emitStateChanged();
  }

  updateDialogue(view: DialogueViewState): void {
    this.activeDialogue = {
      ...view,
      choices: view.choices.map((c) => ({ ...c })),
    };
    this.bus.emit('dialogue:update', this.activeDialogue);
    this.emitStateChanged();
  }

  closeDialogue(): void {
    const prevNpc = this.activeDialogue?.npcId ?? null;
    const previous = this.activeModal;
    this.activeDialogue = null;
    if (this.activeModal === 'dialogue') {
      this.activeModal = 'none';
      this.bus.emit('modal:changed', { modal: 'none', previous });
    }
    this.bus.emit('dialogue:close', { npcId: prevNpc });
    this.emitStateChanged();
  }

  setNearestInteractable(target: InteractableTarget | null): void {
    const prev = this.nearestInteractable;
    const unchanged =
      (prev === null && target === null) ||
      (prev !== null &&
        target !== null &&
        prev.id === target.id &&
        prev.kind === target.kind &&
        prev.labelVi === target.labelVi &&
        Math.abs(prev.distance - target.distance) < 0.15);
    this.nearestInteractable = target
      ? { ...target, position: { ...target.position } }
      : null;
    if (!unchanged) {
      this.emitStateChanged();
    }
  }

  setTimeHour(hour: number, emitEvent = true): void {
    const normalized = normalizeHour(hour);
    const phase = getTimePhase(normalized);
    this.time = { ...this.time, hour: normalized, phase };
    if (emitEvent) {
      this.bus.emit('time:changed', { ...this.time });
      this.emitStateChanged();
    }
  }

  advanceTime(deltaHours: number): void {
    if (this.time.paused || !Number.isFinite(deltaHours) || deltaHours === 0) return;
    const prevPhase = this.time.phase;
    const rawNext = this.time.hour + deltaHours;
    const wrappedDays = Math.floor(rawNext / 24);
    const normalized = normalizeHour(rawNext);
    const phase = getTimePhase(normalized);
    this.time = { ...this.time, hour: normalized, phase };
    if (wrappedDays > 0) {
      this.advanceLunarDay(wrappedDays);
    }
    if (phase !== prevPhase) {
      this.bus.emit('time:changed', { ...this.time });
      this.emitStateChanged();
    }
  }

  setTimePaused(paused: boolean): void {
    if (this.time.paused === paused) return;
    this.time = { ...this.time, paused };
    this.bus.emit('time:changed', { ...this.time });
    this.emitStateChanged();
  }

  restToHour(targetHour: number, benchId?: string): void {
    const previousHour = this.time.hour;
    const newHour = normalizeHour(targetHour);
    this.time = {
      ...this.time,
      hour: newHour,
      phase: getTimePhase(newHour),
    };
    this.stamina = 100;
    if (newHour < previousHour) {
      this.advanceLunarDay(1);
    }
    this.bus.emit('time:changed', { ...this.time });
    this.bus.emit('player:stamina_changed', { stamina: this.stamina });
    this.bus.emit('player:rested', { previousHour, newHour, benchId });
    this.bus.emit('audio:cue', { cue: 'rest_chime' });
    this.emitStateChanged();
  }

  requestTeleport(landmarkId: LandmarkId, position: Vec3, yaw?: number): void {
    this.playerPos = { x: position.x, y: position.y, z: position.z };
    if (yaw !== undefined) {
      this.playerYaw = yaw;
    }
    this.currentLandmark = landmarkId;
    if (this.isSitting) {
      this.isSitting = false;
      this.bus.emit('player:sitting_changed', { isSitting: false });
    }
    this.bus.emit('player:teleport', {
      landmarkId,
      position: { ...position },
      yaw,
    });
    this.emitStateChanged();
  }

  updateAudioSettings(partial: Partial<AudioSettings>): void {
    const clamp01 = (n: number | undefined, fallback: number): number => {
      if (n === undefined || !Number.isFinite(n)) return fallback;
      return Math.max(0, Math.min(1, n));
    };
    this.audio = {
      master: clamp01(partial.master, this.audio.master),
      music: clamp01(partial.music, this.audio.music),
      ambience: clamp01(partial.ambience, this.audio.ambience),
      sfx: clamp01(partial.sfx, this.audio.sfx),
      ui: clamp01(partial.ui, this.audio.ui),
      muted: partial.muted ?? this.audio.muted,
    };
    this.bus.emit('audio:settings_changed', { settings: { ...this.audio } });
    this.emitStateChanged();
  }

  incrementPhotosTaken(): number {
    this.photosTaken += 1;
    this.bus.emit('photo:taken', { totalPhotos: this.photosTaken });
    this.bus.emit('audio:cue', { cue: 'camera_shutter' });
    this.emitStateChanged();
    return this.photosTaken;
  }

  incrementNpcChatsWitnessed(): number {
    this.npcChatsWitnessed += 1;
    this.emitStateChanged();
    return this.npcChatsWitnessed;
  }

  addPlayTime(deltaSec: number): void {
    if (Number.isFinite(deltaSec) && deltaSec > 0) {
      this.playTimeSec += deltaSec;
    }
  }

  showToast(toast: Omit<ToastEvent, 'id'>): void {
    this.toastSeq += 1;
    this.bus.emit('toast:show', {
      id: `toast_${this.toastSeq}`,
      ...toast,
    });
  }

  // ---------------------------------------------------------------------------
  // Expansion 3.5 Mutators: Affinity, Stories, Rumors, Ingredients, Fishing,
  // Road Events, Stamina Buffs, HUD/Marker Settings, Music Moments
  // ---------------------------------------------------------------------------

  getNpcAffinity(npcId: NpcId): number {
    return this.npcAffinity[npcId] ?? 0;
  }

  addNpcAffinity(npcId: NpcId, delta: number): number {
    if (!npcId || !Number.isFinite(delta) || delta === 0) {
      return this.getNpcAffinity(npcId);
    }
    const prev = this.getNpcAffinity(npcId);
    const next = Math.max(0, Math.min(100, Math.round(prev + delta)));
    const actualDelta = next - prev;
    if (actualDelta !== 0) {
      this.npcAffinity[npcId] = next;
      this.bus.emit('npc:affinity_changed', {
        npcId,
        score: next,
        tier: getAffinityTier(next),
        delta: actualDelta,
      });
      this.emitStateChanged();
    }
    return next;
  }

  unlockSecretStory(story: SecretStoryEntry): boolean {
    if (!story.id) return false;
    if (this.unlockedSecretStories.some((s) => s.id === story.id)) return false;
    this.unlockedSecretStories.push({ ...story });
    this.emitStateChanged();
    return true;
  }

  addRumor(rumor: RumorEntry): boolean {
    if (!rumor.id) return false;
    if (this.rumors.some((r) => r.id === rumor.id)) return false;
    this.rumors.push({ ...rumor });
    if (this.rumors.length > 50) {
      this.rumors.splice(0, this.rumors.length - 50);
    }
    this.emitStateChanged();
    return true;
  }

  unlockRecipe(id: RecipeId): boolean {
    if (this.unlockedRecipes.has(id)) return false;
    this.unlockedRecipes.add(id);
    this.emitStateChanged();
    return true;
  }

  hasUnlockedRecipe(id: RecipeId): boolean {
    return this.unlockedRecipes.has(id);
  }

  getIngredientCount(id: IngredientId): number {
    return this.inventoryIngredients[id] ?? 0;
  }

  addIngredient(id: IngredientId, count = 1): number {
    const qty = Math.max(0, Math.floor(count));
    if (qty === 0) return this.getIngredientCount(id);
    const next = this.getIngredientCount(id) + qty;
    this.inventoryIngredients[id] = next;
    this.emitStateChanged();
    return next;
  }

  consumeIngredient(id: IngredientId, count = 1): boolean {
    const qty = Math.max(0, Math.floor(count));
    if (qty === 0) return true;
    const current = this.getIngredientCount(id);
    if (current < qty) return false;
    const next = current - qty;
    if (next === 0) {
      delete this.inventoryIngredients[id];
    } else {
      this.inventoryIngredients[id] = next;
    }
    this.emitStateChanged();
    return true;
  }

  setQuestMarkerMode(mode: QuestMarkerMode): void {
    if (this.questMarkerMode === mode) return;
    this.questMarkerMode = mode;
    this.emitStateChanged();
  }

  setHudHidden(hidden: boolean): void {
    if (this.hudHidden === hidden) return;
    this.hudHidden = hidden;
    this.bus.emit('hud:visibility_changed', { hidden });
    this.emitStateChanged();
  }

  toggleHudHidden(): boolean {
    this.setHudHidden(!this.hudHidden);
    return this.hudHidden;
  }

  setMusicMomentsEnabled(enabled: boolean): void {
    if (this.musicMomentsEnabled === enabled) return;
    this.musicMomentsEnabled = enabled;
    this.emitStateChanged();
  }

  setActiveActionAnim(kind: PlayerActionKind | null, durationSec = 0.85): void {
    this.activeActionAnim = kind;
    if (kind !== null) {
      this.bus.emit('player:action_anim', {
        kind,
        durationSec: Math.max(0.1, durationSec),
      });
    }
    this.emitStateChanged();
  }

  setFishingState(state: FishingState, messageVi?: string): void {
    if (this.fishingState === state && messageVi === undefined) return;
    this.fishingState = state;
    this.bus.emit('fishing:state_changed', { state, messageVi });
    this.emitStateChanged();
  }

  setActiveRoadEvent(event: RoadEventState | null): void {
    if (event) {
      const cloned: RoadEventState = {
        ...event,
        targetPos: event.targetPos ? { ...event.targetPos } : undefined,
        choices: event.choices.map((c) => ({ ...c })),
      };
      this.activeRoadEvent = cloned;
      this.bus.emit('road_event:shown', { event: cloned });
      this.emitStateChanged();
      return;
    }
    if (this.activeRoadEvent !== null) {
      this.activeRoadEvent = null;
      this.bus.emit('road_event:cleared');
      this.emitStateChanged();
    }
  }

  resolveRoadEvent(choiceId: string): void {
    if (!this.activeRoadEvent) return;
    const eventId = this.activeRoadEvent.id;
    this.activeRoadEvent = null;
    this.bus.emit('road_event:resolved', { eventId, choiceId });
    this.bus.emit('road_event:cleared');
    this.emitStateChanged();
  }

  applyStaminaBuff(labelVi: string, regenMultiplier: number, durationSec: number): void {
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      if (this.staminaBuff !== null) {
        this.staminaBuff = null;
        this.emitStateChanged();
      }
      return;
    }
    this.staminaBuff = {
      labelVi,
      regenMultiplier: Math.max(1, Number.isFinite(regenMultiplier) ? regenMultiplier : 1),
      remainingSec: durationSec,
    };
    this.emitStateChanged();
  }

  tickStaminaBuff(dt: number): void {
    if (!this.staminaBuff || !Number.isFinite(dt) || dt <= 0) return;
    const prevCeil = Math.ceil(this.staminaBuff.remainingSec);
    this.staminaBuff.remainingSec -= dt;
    if (this.staminaBuff.remainingSec <= 0) {
      this.staminaBuff = null;
      this.emitStateChanged();
    } else if (Math.ceil(this.staminaBuff.remainingSec) !== prevCeil) {
      this.emitStateChanged();
    }
  }

  recordFishCaught(addFishIngredient = true): number {
    this.fishCaughtCount += 1;
    if (addFishIngredient) {
      this.inventoryIngredients.ca = (this.inventoryIngredients.ca ?? 0) + 1;
    }
    this.emitStateChanged();
    return this.fishCaughtCount;
  }

  recordPetGiven(): number {
    this.petsGivenCount += 1;
    this.emitStateChanged();
    return this.petsGivenCount;
  }

  recordRemedyGiven(): number {
    this.remediesGivenCount += 1;
    this.emitStateChanged();
    return this.remediesGivenCount;
  }

  recordRoadEventCompleted(): number {
    this.roadEventsCompletedCount += 1;
    this.emitStateChanged();
    return this.roadEventsCompletedCount;
  }

  buyRareItem(id: string): boolean {
    if (!id || this.rareItemsBought.has(id)) return false;
    this.rareItemsBought.add(id);
    this.emitStateChanged();
    return true;
  }

  hasRareItem(id: string): boolean {
    return this.rareItemsBought.has(id);
  }

  recordSketchCapture(sketchId: string, landmarkId: LandmarkId, titleVi: string): boolean {
    if (!sketchId) return false;
    const isNew = !this.sketchedIds.has(sketchId);
    this.sketchedIds.add(sketchId);
    this.bus.emit('sketch:captured', { sketchId, landmarkId, titleVi });
    this.emitStateChanged();
    return isNew;
  }

  setTrackedQuestId(id: QuestId | null): void {
    if (this.trackedQuestId === id) return;
    this.trackedQuestId = id;
    this.bus.emit('quest:tracked_changed', { questId: id });
    this.emitStateChanged();
  }

  triggerMusicMoment(
    reason: 'discovery' | 'sit' | 'dusk_dawn' | 'elevation' | 'performance' | 'sketch',
    style?: RegionalMusicStyle,
  ): void {
    if (!this.musicMomentsEnabled) return;
    this.bus.emit('music:moment', { reason, style });
  }

  toSaveData(): SaveDataV4 {
    return {
      version: 4,
      savedAt: new Date().toISOString(),
      playerPos: { ...this.playerPos },
      playerYaw: this.playerYaw,
      hour: this.time.hour,
      discoveredLandmarks: Array.from(this.discoveredLandmarks),
      collectedIds: Array.from(this.collectedIds),
      litLanternIds: Array.from(this.litLanternIds),
      bellRungCount: this.bellRungCount,
      beaconLit: this.beaconLit,
      quests: cloneQuestsRecord(this.quests),
      dialogueVars: { ...this.dialogueVars },
      audio: { ...this.audio },
      photosTaken: this.photosTaken,
      playTimeSec: Math.floor(this.playTimeSec),
      npcChatsWitnessed: this.npcChatsWitnessed,
      cameraMode: this.cameraMode,
      incenseLitCount: this.incenseLitCount,
      drumsPlayedCount: this.drumsPlayedCount,
      wishesMadeCount: this.wishesMadeCount,
      poemsReadCount: this.poemsReadCount,
      seatsRestedCount: this.seatsRestedCount,
      coins: this.coins,
      stamina: this.stamina,
      vehicleMode: this.vehicleMode,
      unlockedVehicles: Array.from(this.unlockedVehicles),
      ownedGear: Array.from(this.ownedGear),
      inventoryGoods: { ...this.inventoryGoods },
      inventoryDishes: { ...this.inventoryDishes },
      sketchedLandmarks: Array.from(this.sketchedLandmarks),
      collectedCaDaoIds: Array.from(this.collectedCaDaoIds),
      lastFortuneSlipId: this.lastFortuneSlipId,
      lastFortuneDay: this.lastFortuneDay,
      lunarDay: this.lunarDay,
      lunarMonth: this.lunarMonth,
      season: this.season,
      weather: this.weather,
      festival: this.festival,
      weatherAutoCycle: this.weatherAutoCycle,
      musicStyle: this.musicStyle,
      wishesLaunched: this.wishesLaunched.map((w) => ({ ...w })),
      minigamesPlayedCount: this.minigamesPlayedCount,
      mealsCookedCount: this.mealsCookedCount,
      tradesCompletedCount: this.tradesCompletedCount,
      dishesSharedCount: this.dishesSharedCount,
      relicsFoundCount: this.relicsFoundCount,
      // Expansion 3.5: Thổi Hồn
      npcAffinity: { ...this.npcAffinity },
      unlockedSecretStories: this.unlockedSecretStories.map((s) => ({ ...s })),
      rumors: this.rumors.map((r) => ({ ...r })),
      unlockedRecipes: Array.from(this.unlockedRecipes),
      inventoryIngredients: { ...this.inventoryIngredients },
      questMarkerMode: this.questMarkerMode,
      fishCaughtCount: this.fishCaughtCount,
      petsGivenCount: this.petsGivenCount,
      remediesGivenCount: this.remediesGivenCount,
      roadEventsCompletedCount: this.roadEventsCompletedCount,
      rareItemsBought: Array.from(this.rareItemsBought),
      sketchedIds: Array.from(this.sketchedIds),
    };
  }

  applySaveData(data: SaveDataV4): void {
    this.playerPos = { ...data.playerPos };
    this.playerYaw = data.playerYaw;
    const h = normalizeHour(data.hour);
    this.time = {
      hour: h,
      phase: getTimePhase(h),
      paused: false,
    };
    this.discoveredLandmarks = new Set<LandmarkId>(
      data.discoveredLandmarks.length > 0 ? data.discoveredLandmarks : ['lang_an_yen'],
    );
    this.collectedIds = new Set<string>(data.collectedIds);
    this.litLanternIds = new Set<string>(data.litLanternIds);
    this.bellRungCount = data.bellRungCount;
    this.beaconLit = data.beaconLit;
    this.quests = cloneQuestsRecord(data.quests);

    // Ensure registered quest definitions fill in any missing objective metadata
    for (const [qId, def] of this.questTemplates.entries()) {
      const q = this.quests[qId];
      if (q && q.objectives.length === 0) {
        q.objectives = def.objectives.map((o) => ({
          id: o.id,
          descriptionVi: o.descriptionVi,
          current: q.status === 'completed' ? o.target : 0,
          target: o.target,
          done: q.status === 'completed',
        }));
      }
    }

    this.dialogueVars = { ...data.dialogueVars };
    this.audio = { ...data.audio };
    this.photosTaken = data.photosTaken;
    this.playTimeSec = data.playTimeSec;
    this.npcChatsWitnessed = data.npcChatsWitnessed;
    this.cameraMode = data.cameraMode ?? 'third_person';
    this.isSitting = false;
    this.isSwimming = false;
    this.isSheltered = false;
    this.incenseLitCount = data.incenseLitCount ?? 0;
    this.drumsPlayedCount = data.drumsPlayedCount ?? 0;
    this.wishesMadeCount = data.wishesMadeCount ?? 0;
    this.poemsReadCount = data.poemsReadCount ?? 0;
    this.seatsRestedCount = data.seatsRestedCount ?? 0;

    // Expansion 3.0 restore
    this.coins = data.coins ?? STARTER_COINS;
    this.stamina = data.stamina ?? STARTER_STAMINA;
    const unlocked =
      data.unlockedVehicles && data.unlockedVehicles.length > 0
        ? data.unlockedVehicles
        : [...STARTER_UNLOCKED_VEHICLES];
    this.unlockedVehicles = new Set<VehicleMode>(['foot', ...unlocked]);
    this.vehicleMode = this.unlockedVehicles.has(data.vehicleMode)
      ? data.vehicleMode
      : 'foot';
    this.ownedGear = new Set<GearId>(data.ownedGear ?? []);
    this.inventoryGoods = { ...(data.inventoryGoods ?? {}) };
    this.inventoryDishes = { ...(data.inventoryDishes ?? {}) };
    this.sketchedLandmarks = new Set<LandmarkId>(data.sketchedLandmarks ?? []);
    this.collectedCaDaoIds = new Set<string>(data.collectedCaDaoIds ?? []);
    this.lastFortuneSlipId = data.lastFortuneSlipId ?? null;
    this.lastFortuneDay = data.lastFortuneDay ?? null;
    this.lunarDay = data.lunarDay ?? 1;
    this.lunarMonth = data.lunarMonth ?? 1;
    this.season = data.season ?? getSeasonForLunarMonth(this.lunarMonth);
    this.weather = data.weather ?? 'sunny';
    this.festival = data.festival ?? 'none';
    this.weatherAutoCycle = data.weatherAutoCycle ?? true;
    this.rainIntensity = getDefaultRainIntensity(this.weather);
    this.musicStyle = data.musicStyle ?? 'auto';
    this.wishesLaunched = (data.wishesLaunched ?? []).map((w) => ({ ...w }));
    this.minigamesPlayedCount = data.minigamesPlayedCount ?? 0;
    this.mealsCookedCount = data.mealsCookedCount ?? 0;
    this.tradesCompletedCount = data.tradesCompletedCount ?? 0;
    this.dishesSharedCount = data.dishesSharedCount ?? 0;
    this.relicsFoundCount = data.relicsFoundCount ?? 0;

    // Expansion 3.5 restore
    this.npcAffinity = { ...(data.npcAffinity ?? {}) };
    this.unlockedSecretStories = (data.unlockedSecretStories ?? []).map((s) => ({ ...s }));
    this.rumors = (data.rumors ?? []).map((r) => ({ ...r }));
    const recipes =
      data.unlockedRecipes && data.unlockedRecipes.length > 0
        ? data.unlockedRecipes
        : [...STARTER_UNLOCKED_RECIPES];
    this.unlockedRecipes = new Set<RecipeId>(recipes);
    this.inventoryIngredients = { ...(data.inventoryIngredients ?? STARTER_INGREDIENTS) };
    this.questMarkerMode = data.questMarkerMode ?? 'tracked_only';
    this.fishCaughtCount = data.fishCaughtCount ?? 0;
    this.petsGivenCount = data.petsGivenCount ?? 0;
    this.remediesGivenCount = data.remediesGivenCount ?? 0;
    this.roadEventsCompletedCount = data.roadEventsCompletedCount ?? 0;
    this.rareItemsBought = new Set<string>(data.rareItemsBought ?? []);
    this.sketchedIds = new Set<string>(data.sketchedIds ?? []);
    this.hudHidden = false;
    this.activeActionAnim = null;
    this.fishingState = 'idle';
    this.activeRoadEvent = null;
    this.staminaBuff = null;
    this.trackedQuestId = null;

    this.activeDialogue = null;
    this.activeActivity = null;
    this.activeModal = 'none';

    this.bus.emit('audio:settings_changed', { settings: { ...this.audio } });
    this.bus.emit('music:style_changed', { style: this.musicStyle });
    this.bus.emit('time:changed', { ...this.time });
    this.bus.emit('calendar:changed', this.getCalendarWeatherState());
    this.bus.emit('camera:mode_changed', { mode: this.cameraMode });
    this.emitStateChanged();
  }

  resetNewGame(): void {
    this.playerPos = { ...INITIAL_PLAYER_SPAWN };
    this.playerYaw = INITIAL_PLAYER_YAW;
    this.currentLandmark = 'lang_an_yen';
    this.time = {
      hour: INITIAL_HOUR,
      phase: getTimePhase(INITIAL_HOUR),
      paused: false,
    };
    this.discoveredLandmarks = new Set<LandmarkId>(['lang_an_yen']);
    this.collectedIds.clear();
    this.litLanternIds.clear();
    this.bellRungCount = 0;
    this.beaconLit = false;
    this.quests = createEmptyQuestRecord();
    for (const [qId, def] of this.questTemplates.entries()) {
      this.quests[qId] = {
        id: qId,
        status: 'available',
        objectives: def.objectives.map((o) => ({
          id: o.id,
          descriptionVi: o.descriptionVi,
          current: 0,
          target: o.target,
          done: false,
        })),
      };
    }
    this.dialogueVars = {};
    this.activeModal = 'none';
    this.activeActivity = null;
    this.activeDialogue = null;
    this.nearestInteractable = null;
    this.photosTaken = 0;
    this.playTimeSec = 0;
    this.npcChatsWitnessed = 0;
    this.lanternsReleasedCount = 0;
    this.cameraMode = 'third_person';
    this.isSitting = false;
    this.isSwimming = false;
    this.isSheltered = false;
    this.incenseLitCount = 0;
    this.drumsPlayedCount = 0;
    this.wishesMadeCount = 0;
    this.poemsReadCount = 0;
    this.seatsRestedCount = 0;

    // Reset Expansion 3.0 fields
    this.coins = STARTER_COINS;
    this.stamina = STARTER_STAMINA;
    this.vehicleMode = 'foot';
    this.unlockedVehicles = new Set<VehicleMode>(STARTER_UNLOCKED_VEHICLES);
    this.ownedGear.clear();
    this.inventoryGoods = {};
    this.inventoryDishes = {};
    this.sketchedLandmarks.clear();
    this.collectedCaDaoIds.clear();
    this.lastFortuneSlipId = null;
    this.lastFortuneDay = null;
    this.lunarDay = 1;
    this.lunarMonth = 1;
    this.season = 'spring';
    this.weather = 'sunny';
    this.festival = 'none';
    this.weatherAutoCycle = true;
    this.rainIntensity = 0;
    this.musicStyle = 'auto';
    this.wishesLaunched = [];
    this.minigamesPlayedCount = 0;
    this.mealsCookedCount = 0;
    this.tradesCompletedCount = 0;
    this.dishesSharedCount = 0;
    this.relicsFoundCount = 0;

    // Reset Expansion 3.5 fields
    this.npcAffinity = {};
    this.unlockedSecretStories = [];
    this.rumors = [];
    this.unlockedRecipes = new Set<RecipeId>(STARTER_UNLOCKED_RECIPES);
    this.inventoryIngredients = { ...STARTER_INGREDIENTS };
    this.questMarkerMode = 'tracked_only';
    this.fishCaughtCount = 0;
    this.petsGivenCount = 0;
    this.remediesGivenCount = 0;
    this.roadEventsCompletedCount = 0;
    this.rareItemsBought.clear();
    this.sketchedIds.clear();
    this.hudHidden = false;
    this.musicMomentsEnabled = true;
    this.activeActionAnim = null;
    this.fishingState = 'idle';
    this.activeRoadEvent = null;
    this.staminaBuff = null;
    this.trackedQuestId = null;

    this.bus.emit('time:changed', { ...this.time });
    this.bus.emit('calendar:changed', this.getCalendarWeatherState());
    this.bus.emit('music:style_changed', { style: this.musicStyle });
    this.bus.emit('camera:mode_changed', { mode: this.cameraMode });
    this.emitStateChanged();
  }
}

export const gameState = new GameStateStore(eventBus);
