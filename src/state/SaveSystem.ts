import {
  ALL_FESTIVAL_KINDS,
  ALL_GEAR_IDS,
  ALL_LANDMARK_IDS,
  ALL_MUSIC_STYLES,
  ALL_QUEST_IDS,
  ALL_RECIPE_IDS,
  ALL_SEASON_IDS,
  ALL_TRADE_GOOD_IDS,
  ALL_VEHICLE_MODES,
  ALL_WEATHER_KINDS,
  type AudioSettings,
  type CameraViewMode,
  type FestivalKind,
  type GearId,
  type LandmarkId,
  type LanternWishEntry,
  type QuestId,
  type QuestObjective,
  type QuestProgress,
  type QuestStatus,
  type RecipeId,
  type RegionalMusicStyle,
  type SaveData,
  type SaveDataV1,
  type SaveDataV2,
  type SaveDataV3,
  type SeasonId,
  type TradeGoodId,
  type Vec3,
  type VehicleMode,
  type WeatherKind,
} from '../types';
import { clampToPlayableWorld, getWalkableHeight } from '../world/TerrainHeight';
import {
  DEFAULT_AUDIO_SETTINGS,
  INITIAL_HOUR,
  INITIAL_PLAYER_SPAWN,
  INITIAL_PLAYER_YAW,
  STARTER_COINS,
  STARTER_STAMINA,
  STARTER_UNLOCKED_VEHICLES,
  normalizeHour,
} from './GameState';

export const SAVE_STORAGE_KEY = 'lu_khach_co_huong_save';
export const SAVE_BACKUP_KEY = 'lu_khach_co_huong_save_bak';
export const CURRENT_SAVE_VERSION = 3;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveResult {
  ok: boolean;
  error?: string;
}

export interface LoadResult {
  ok: boolean;
  data: SaveDataV3 | null;
  source: 'primary' | 'backup' | 'import' | 'none';
  usedBackup: boolean;
  error?: string;
  futureVersion?: number;
}

type MigrationFn = (raw: Record<string, unknown>) => Record<string, unknown>;

// Keep every version migration here (v -> v+1) so old saves stay loadable forever.
const MIGRATIONS: Record<number, MigrationFn> = {
  // v1 -> v2 (Expansion 2.0: Đại Thung Lũng)
  1: (raw) => {
    const existingQuests = isPlainRecord(raw.quests) ? { ...raw.quests } : {};
    for (const qId of ALL_QUEST_IDS) {
      if (!isPlainRecord(existingQuests[qId])) {
        existingQuests[qId] = { id: qId, status: 'available', objectives: [] };
      }
    }
    return {
      ...raw,
      version: 2,
      quests: existingQuests,
      cameraMode:
        raw.cameraMode === 'first_person' ? 'first_person' : 'third_person',
      incenseLitCount: nonNegativeInt(raw.incenseLitCount, 0),
      drumsPlayedCount: nonNegativeInt(raw.drumsPlayedCount, 0),
      wishesMadeCount: nonNegativeInt(raw.wishesMadeCount, 0),
      poemsReadCount: nonNegativeInt(raw.poemsReadCount, 0),
      seatsRestedCount: nonNegativeInt(raw.seatsRestedCount, 0),
    };
  },

  // v2 -> v3 (Expansion 3.0: Thiên Lý Việt Nam)
  2: (raw) => {
    const existingQuests = isPlainRecord(raw.quests) ? { ...raw.quests } : {};
    for (const qId of ALL_QUEST_IDS) {
      if (!isPlainRecord(existingQuests[qId])) {
        existingQuests[qId] = { id: qId, status: 'available', objectives: [] };
      }
    }

    // Translate legacy v1/v2 coordinates near old Làng An Yên (0, 0) smoothly to new Làng An Yên (0, -240)
    // and ensure coordinates remain grounded inside valid playable bounds.
    let migratedPos = raw.playerPos;
    if (isPlainRecord(raw.playerPos)) {
      const px = finiteNumber(raw.playerPos.x, INITIAL_PLAYER_SPAWN.x);
      const pz = finiteNumber(raw.playerPos.z, INITIAL_PLAYER_SPAWN.z);
      if (Math.hypot(px, pz) < 48) {
        const clamped = clampToPlayableWorld(px, pz - 240);
        migratedPos = {
          x: clamped.x,
          y: getWalkableHeight(clamped.x, clamped.z),
          z: clamped.z,
        };
      } else {
        const clamped = clampToPlayableWorld(px, pz);
        migratedPos = {
          x: clamped.x,
          y: getWalkableHeight(clamped.x, clamped.z),
          z: clamped.z,
        };
      }
    }

    return {
      ...raw,
      version: 3,
      playerPos: migratedPos,
      quests: existingQuests,
      coins: nonNegativeInt(raw.coins, STARTER_COINS),
      stamina: Math.max(0, Math.min(100, finiteNumber(raw.stamina, STARTER_STAMINA))),
      vehicleMode: sanitizeVehicleMode(raw.vehicleMode),
      unlockedVehicles: Array.isArray(raw.unlockedVehicles)
        ? raw.unlockedVehicles
        : [...STARTER_UNLOCKED_VEHICLES],
      ownedGear: Array.isArray(raw.ownedGear) ? raw.ownedGear : [],
      inventoryGoods: isPlainRecord(raw.inventoryGoods) ? raw.inventoryGoods : {},
      inventoryDishes: isPlainRecord(raw.inventoryDishes) ? raw.inventoryDishes : {},
      sketchedLandmarks: Array.isArray(raw.sketchedLandmarks)
        ? raw.sketchedLandmarks
        : [],
      collectedCaDaoIds: Array.isArray(raw.collectedCaDaoIds)
        ? raw.collectedCaDaoIds
        : [],
      lastFortuneSlipId:
        typeof raw.lastFortuneSlipId === 'string' ? raw.lastFortuneSlipId : null,
      lastFortuneDay:
        typeof raw.lastFortuneDay === 'number' && Number.isFinite(raw.lastFortuneDay)
          ? Math.max(1, Math.min(30, Math.floor(raw.lastFortuneDay)))
          : null,
      lunarDay: Math.max(1, Math.min(30, nonNegativeInt(raw.lunarDay, 1) || 1)),
      lunarMonth: Math.max(1, Math.min(12, nonNegativeInt(raw.lunarMonth, 1) || 1)),
      season: sanitizeSeason(raw.season),
      weather: sanitizeWeather(raw.weather),
      festival: sanitizeFestival(raw.festival),
      weatherAutoCycle:
        typeof raw.weatherAutoCycle === 'boolean' ? raw.weatherAutoCycle : true,
      musicStyle: sanitizeMusicStyle(raw.musicStyle),
      wishesLaunched: Array.isArray(raw.wishesLaunched) ? raw.wishesLaunched : [],
      minigamesPlayedCount: nonNegativeInt(raw.minigamesPlayedCount, 0),
      mealsCookedCount: nonNegativeInt(raw.mealsCookedCount, 0),
      tradesCompletedCount: nonNegativeInt(raw.tradesCompletedCount, 0),
      dishesSharedCount: nonNegativeInt(raw.dishesSharedCount, 0),
      relicsFoundCount: nonNegativeInt(raw.relicsFoundCount, 0),
    };
  },
};

const VALID_LANDMARKS = new Set<string>(ALL_LANDMARK_IDS);
const VALID_VEHICLES = new Set<string>(ALL_VEHICLE_MODES);
const VALID_GEAR = new Set<string>(ALL_GEAR_IDS);
const VALID_TRADE_GOODS = new Set<string>(ALL_TRADE_GOOD_IDS);
const VALID_RECIPES = new Set<string>(ALL_RECIPE_IDS);
const VALID_SEASONS = new Set<string>(ALL_SEASON_IDS);
const VALID_WEATHERS = new Set<string>(ALL_WEATHER_KINDS);
const VALID_FESTIVALS = new Set<string>(ALL_FESTIVAL_KINDS);
const VALID_MUSIC_STYLES = new Set<string>(ALL_MUSIC_STYLES);
const VALID_QUEST_STATUSES = new Set<QuestStatus>([
  'available',
  'active',
  'ready',
  'completed',
]);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function finiteNumber(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function nonNegativeInt(val: unknown, fallback = 0): number {
  const n = finiteNumber(val, fallback);
  return Math.max(0, Math.floor(n));
}

function clamp01(val: unknown, fallback: number): number {
  const n = finiteNumber(val, fallback);
  return Math.max(0, Math.min(1, n));
}

function sanitizeCameraMode(val: unknown): CameraViewMode {
  return val === 'first_person' ? 'first_person' : 'third_person';
}

function sanitizeVehicleMode(val: unknown): VehicleMode {
  return typeof val === 'string' && VALID_VEHICLES.has(val)
    ? (val as VehicleMode)
    : 'foot';
}

function sanitizeSeason(val: unknown): SeasonId {
  return typeof val === 'string' && VALID_SEASONS.has(val)
    ? (val as SeasonId)
    : 'spring';
}

function sanitizeWeather(val: unknown): WeatherKind {
  return typeof val === 'string' && VALID_WEATHERS.has(val)
    ? (val as WeatherKind)
    : 'sunny';
}

function sanitizeFestival(val: unknown): FestivalKind {
  return typeof val === 'string' && VALID_FESTIVALS.has(val)
    ? (val as FestivalKind)
    : 'none';
}

function sanitizeMusicStyle(val: unknown): RegionalMusicStyle {
  return typeof val === 'string' && VALID_MUSIC_STYLES.has(val)
    ? (val as RegionalMusicStyle)
    : 'auto';
}

function sanitizeVec3(val: unknown, fallback: Vec3): Vec3 {
  if (!isPlainRecord(val)) return { ...fallback };
  const x = val.x;
  const y = val.y;
  const z = val.z;
  if (
    typeof x === 'number' &&
    Number.isFinite(x) &&
    typeof y === 'number' &&
    Number.isFinite(y) &&
    typeof z === 'number' &&
    Number.isFinite(z)
  ) {
    const clamped = clampToPlayableWorld(x, z);
    return { x: clamped.x, y, z: clamped.z };
  }
  return { ...fallback };
}

function sanitizeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  for (const item of val) {
    if (typeof item === 'string' && item.length > 0) {
      seen.add(item);
    }
  }
  return Array.from(seen);
}

function sanitizeLandmarks(val: unknown, requireOrigin = true): LandmarkId[] {
  const list = sanitizeStringArray(val).filter((id): id is LandmarkId =>
    VALID_LANDMARKS.has(id),
  );
  if (requireOrigin && !list.includes('lang_an_yen')) {
    list.unshift('lang_an_yen');
  }
  return list;
}

function sanitizeUnlockedVehicles(val: unknown): VehicleMode[] {
  const list = sanitizeStringArray(val).filter((id): id is VehicleMode =>
    VALID_VEHICLES.has(id),
  );
  const set = new Set<VehicleMode>(list);
  set.add('foot');
  if (set.size === 1) {
    for (const v of STARTER_UNLOCKED_VEHICLES) set.add(v);
  }
  return Array.from(set);
}

function sanitizeGear(val: unknown): GearId[] {
  return sanitizeStringArray(val).filter((id): id is GearId => VALID_GEAR.has(id));
}

function sanitizeCountRecord<TKey extends string>(
  val: unknown,
  validSet: ReadonlySet<string>,
): Partial<Record<TKey, number>> {
  if (!isPlainRecord(val)) return {};
  const out: Partial<Record<TKey, number>> = {};
  for (const [k, v] of Object.entries(val)) {
    if (!validSet.has(k)) continue;
    const count = nonNegativeInt(v, 0);
    if (count > 0) {
      out[k as TKey] = count;
    }
  }
  return out;
}

function sanitizeWishesLaunched(val: unknown): LanternWishEntry[] {
  if (!Array.isArray(val)) return [];
  const out: LanternWishEntry[] = [];
  for (const item of val) {
    if (!isPlainRecord(item)) continue;
    if (typeof item.text !== 'string' || item.text.trim().length === 0) continue;
    out.push({
      text: item.text.trim().slice(0, 120),
      createdAt: finiteNumber(item.createdAt, Date.now()),
    });
  }
  return out;
}

function sanitizeAudio(val: unknown): AudioSettings {
  if (!isPlainRecord(val)) return { ...DEFAULT_AUDIO_SETTINGS };
  return {
    master: clamp01(val.master, DEFAULT_AUDIO_SETTINGS.master),
    music: clamp01(val.music, DEFAULT_AUDIO_SETTINGS.music),
    ambience: clamp01(val.ambience, DEFAULT_AUDIO_SETTINGS.ambience),
    sfx: clamp01(val.sfx, DEFAULT_AUDIO_SETTINGS.sfx),
    ui: clamp01(val.ui, DEFAULT_AUDIO_SETTINGS.ui),
    muted: typeof val.muted === 'boolean' ? val.muted : DEFAULT_AUDIO_SETTINGS.muted,
  };
}

function sanitizeObjectives(val: unknown): QuestObjective[] {
  if (!Array.isArray(val)) return [];
  const out: QuestObjective[] = [];
  for (const item of val) {
    if (!isPlainRecord(item)) continue;
    if (typeof item.id !== 'string' || item.id.length === 0) continue;
    const target = Math.max(1, nonNegativeInt(item.target, 1));
    const current = Math.min(target, nonNegativeInt(item.current, 0));
    out.push({
      id: item.id,
      descriptionVi: typeof item.descriptionVi === 'string' ? item.descriptionVi : '',
      current,
      target,
      done: typeof item.done === 'boolean' ? item.done : current >= target,
    });
  }
  return out;
}

function sanitizeQuests(val: unknown): Record<QuestId, QuestProgress> {
  const record = {} as Record<QuestId, QuestProgress>;
  const src = isPlainRecord(val) ? val : {};
  for (const qId of ALL_QUEST_IDS) {
    const rawQ = src[qId];
    if (isPlainRecord(rawQ)) {
      const status: QuestStatus =
        typeof rawQ.status === 'string' &&
        VALID_QUEST_STATUSES.has(rawQ.status as QuestStatus)
          ? (rawQ.status as QuestStatus)
          : 'available';
      const entry: QuestProgress = {
        id: qId,
        status,
        objectives: sanitizeObjectives(rawQ.objectives),
      };
      if (typeof rawQ.startedAt === 'number' && Number.isFinite(rawQ.startedAt)) {
        entry.startedAt = rawQ.startedAt;
      }
      if (typeof rawQ.completedAt === 'number' && Number.isFinite(rawQ.completedAt)) {
        entry.completedAt = rawQ.completedAt;
      }
      record[qId] = entry;
    } else {
      record[qId] = { id: qId, status: 'available', objectives: [] };
    }
  }
  return record;
}

function sanitizeDialogueVars(
  val: unknown,
): Record<string, string | number | boolean> {
  if (!isPlainRecord(val)) return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(val)) {
    if (
      typeof v === 'string' ||
      typeof v === 'boolean' ||
      (typeof v === 'number' && Number.isFinite(v))
    ) {
      out[k] = v;
    }
  }
  return out;
}

export interface ValidationOutcome {
  ok: boolean;
  data: SaveDataV3 | null;
  error?: string;
  futureVersion?: number;
}

export function validateAndMigrateSave(raw: unknown): ValidationOutcome {
  if (!isPlainRecord(raw)) {
    return { ok: false, data: null, error: 'Dữ liệu lưu không hợp lệ (không phải đối tượng JSON).' };
  }

  const rawVersion = raw.version;
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
    return { ok: false, data: null, error: 'Thiếu hoặc sai phiên bản tệp lưu.' };
  }

  if (rawVersion > CURRENT_SAVE_VERSION) {
    return {
      ok: false,
      data: null,
      futureVersion: rawVersion,
      error: `Tệp lưu thuộc phiên bản mới hơn (v${rawVersion}, bản hiện tại hỗ trợ tới v${CURRENT_SAVE_VERSION}).`,
    };
  }

  let current: Record<string, unknown> = { ...raw };
  let v = rawVersion;
  while (v < CURRENT_SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) {
      return {
        ok: false,
        data: null,
        error: `Không tìm thấy bước nâng cấp dữ liệu từ v${v}.`,
      };
    }
    current = step(current);
    v += 1;
    current.version = v;
  }

  if (!isPlainRecord(current.playerPos)) {
    return { ok: false, data: null, error: 'Thiếu tọa độ nhân vật trong tệp lưu.' };
  }

  const unlockedVehicles = sanitizeUnlockedVehicles(current.unlockedVehicles);
  const requestedVehicle = sanitizeVehicleMode(current.vehicleMode);
  const vehicleMode: VehicleMode = unlockedVehicles.includes(requestedVehicle)
    ? requestedVehicle
    : 'foot';

  const data: SaveDataV3 = {
    version: 3,
    savedAt:
      typeof current.savedAt === 'string' && current.savedAt.length > 0
        ? current.savedAt
        : new Date().toISOString(),
    playerPos: sanitizeVec3(current.playerPos, INITIAL_PLAYER_SPAWN),
    playerYaw: finiteNumber(current.playerYaw, INITIAL_PLAYER_YAW),
    hour: normalizeHour(finiteNumber(current.hour, INITIAL_HOUR)),
    discoveredLandmarks: sanitizeLandmarks(current.discoveredLandmarks, true),
    collectedIds: sanitizeStringArray(current.collectedIds),
    litLanternIds: sanitizeStringArray(current.litLanternIds),
    bellRungCount: nonNegativeInt(current.bellRungCount, 0),
    beaconLit: typeof current.beaconLit === 'boolean' ? current.beaconLit : false,
    quests: sanitizeQuests(current.quests),
    dialogueVars: sanitizeDialogueVars(current.dialogueVars),
    audio: sanitizeAudio(current.audio),
    photosTaken: nonNegativeInt(current.photosTaken, 0),
    playTimeSec: nonNegativeInt(current.playTimeSec, 0),
    npcChatsWitnessed: nonNegativeInt(current.npcChatsWitnessed, 0),
    cameraMode: sanitizeCameraMode(current.cameraMode),
    incenseLitCount: nonNegativeInt(current.incenseLitCount, 0),
    drumsPlayedCount: nonNegativeInt(current.drumsPlayedCount, 0),
    wishesMadeCount: nonNegativeInt(current.wishesMadeCount, 0),
    poemsReadCount: nonNegativeInt(current.poemsReadCount, 0),
    seatsRestedCount: nonNegativeInt(current.seatsRestedCount, 0),
    coins: nonNegativeInt(current.coins, STARTER_COINS),
    stamina: Math.max(0, Math.min(100, finiteNumber(current.stamina, STARTER_STAMINA))),
    vehicleMode,
    unlockedVehicles,
    ownedGear: sanitizeGear(current.ownedGear),
    inventoryGoods: sanitizeCountRecord<TradeGoodId>(
      current.inventoryGoods,
      VALID_TRADE_GOODS,
    ),
    inventoryDishes: sanitizeCountRecord<RecipeId>(
      current.inventoryDishes,
      VALID_RECIPES,
    ),
    sketchedLandmarks: sanitizeLandmarks(current.sketchedLandmarks, false),
    collectedCaDaoIds: sanitizeStringArray(current.collectedCaDaoIds),
    lastFortuneSlipId:
      typeof current.lastFortuneSlipId === 'string' && current.lastFortuneSlipId.length > 0
        ? current.lastFortuneSlipId
        : null,
    lastFortuneDay:
      typeof current.lastFortuneDay === 'number' && Number.isFinite(current.lastFortuneDay)
        ? Math.max(1, Math.min(30, Math.floor(current.lastFortuneDay)))
        : null,
    lunarDay: Math.max(1, Math.min(30, nonNegativeInt(current.lunarDay, 1) || 1)),
    lunarMonth: Math.max(1, Math.min(12, nonNegativeInt(current.lunarMonth, 1) || 1)),
    season: sanitizeSeason(current.season),
    weather: sanitizeWeather(current.weather),
    festival: sanitizeFestival(current.festival),
    weatherAutoCycle:
      typeof current.weatherAutoCycle === 'boolean' ? current.weatherAutoCycle : true,
    musicStyle: sanitizeMusicStyle(current.musicStyle),
    wishesLaunched: sanitizeWishesLaunched(current.wishesLaunched),
    minigamesPlayedCount: nonNegativeInt(current.minigamesPlayedCount, 0),
    mealsCookedCount: nonNegativeInt(current.mealsCookedCount, 0),
    tradesCompletedCount: nonNegativeInt(current.tradesCompletedCount, 0),
    dishesSharedCount: nonNegativeInt(current.dishesSharedCount, 0),
    relicsFoundCount: nonNegativeInt(current.relicsFoundCount, 0),
  };

  return { ok: true, data };
}

export function exportSaveToJson(data: SaveData): string {
  return JSON.stringify(data, null, 2);
}

export function importSaveFromJson(rawJson: string): LoadResult {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    const outcome = validateAndMigrateSave(parsed);
    if (!outcome.ok || !outcome.data) {
      return {
        ok: false,
        data: null,
        source: 'import',
        usedBackup: false,
        error: outcome.error,
        futureVersion: outcome.futureVersion,
      };
    }
    return {
      ok: true,
      data: outcome.data,
      source: 'import',
      usedBackup: false,
    };
  } catch (err) {
    return {
      ok: false,
      data: null,
      source: 'import',
      usedBackup: false,
      error: `Không thể đọc JSON tệp lưu: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

class MemoryStorage implements KeyValueStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) ?? null) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function getDefaultStorage(): KeyValueStorage {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Restricted storage environment; fall back to in-memory storage.
  }
  return new MemoryStorage();
}

export class SaveSystem {
  private readonly storage: KeyValueStorage;
  private readonly primaryKey: string;
  private readonly backupKey: string;

  constructor(
    storage: KeyValueStorage = getDefaultStorage(),
    primaryKey = SAVE_STORAGE_KEY,
    backupKey = SAVE_BACKUP_KEY,
  ) {
    this.storage = storage;
    this.primaryKey = primaryKey;
    this.backupKey = backupKey;
  }

  save(data: SaveDataV1 | SaveDataV2 | SaveDataV3): SaveResult {
    const validated = validateAndMigrateSave(data);
    if (!validated.ok || !validated.data) {
      return { ok: false, error: validated.error ?? 'Dữ liệu lưu không hợp lệ.' };
    }

    const serialized = JSON.stringify(validated.data);

    try {
      // Preserve last known-good primary into backup slot before overwriting primary
      const prevPrimary = this.storage.getItem(this.primaryKey);
      if (prevPrimary) {
        try {
          const prevParsed: unknown = JSON.parse(prevPrimary);
          if (validateAndMigrateSave(prevParsed).ok) {
            this.storage.setItem(this.backupKey, prevPrimary);
          }
        } catch {
          // Existing primary was corrupt; keep previous valid backup intact
        }
      }

      this.storage.setItem(this.primaryKey, serialized);

      // Verify read-back succeeds
      const readBack = this.storage.getItem(this.primaryKey);
      if (readBack !== serialized) {
        return { ok: false, error: 'Xác minh dữ liệu sau khi lưu thất bại.' };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: `Lỗi khi ghi dữ liệu lưu: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  load(): LoadResult {
    let primaryRaw: string | null = null;
    let backupRaw: string | null = null;
    try {
      primaryRaw = this.storage.getItem(this.primaryKey);
      backupRaw = this.storage.getItem(this.backupKey);
    } catch (err) {
      return {
        ok: false,
        data: null,
        source: 'none',
        usedBackup: false,
        error: `Không thể truy cập bộ nhớ lưu: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    if (!primaryRaw && !backupRaw) {
      return { ok: false, data: null, source: 'none', usedBackup: false };
    }

    let primaryError: string | undefined;

    if (primaryRaw) {
      try {
        const parsed: unknown = JSON.parse(primaryRaw);
        const outcome = validateAndMigrateSave(parsed);
        if (outcome.futureVersion !== undefined) {
          return {
            ok: false,
            data: null,
            source: 'primary',
            usedBackup: false,
            error: outcome.error,
            futureVersion: outcome.futureVersion,
          };
        }
        if (outcome.ok && outcome.data) {
          return {
            ok: true,
            data: outcome.data,
            source: 'primary',
            usedBackup: false,
          };
        }
        primaryError = outcome.error;
      } catch (err) {
        primaryError = err instanceof Error ? err.message : String(err);
      }
    }

    if (backupRaw) {
      try {
        const parsed: unknown = JSON.parse(backupRaw);
        const outcome = validateAndMigrateSave(parsed);
        if (outcome.futureVersion !== undefined) {
          return {
            ok: false,
            data: null,
            source: 'backup',
            usedBackup: true,
            error: outcome.error,
            futureVersion: outcome.futureVersion,
          };
        }
        if (outcome.ok && outcome.data) {
          return {
            ok: true,
            data: outcome.data,
            source: 'backup',
            usedBackup: true,
            error: primaryError
              ? 'Bản lưu chính bị lỗi, đã khôi phục từ bản sao lưu.'
              : undefined,
          };
        }
      } catch {
        // Both primary and backup failed
      }
    }

    return {
      ok: false,
      data: null,
      source: 'none',
      usedBackup: false,
      error: primaryError
        ? `Không thể khôi phục tệp lưu: ${primaryError}`
        : 'Tệp lưu bị hỏng.',
    };
  }

  hasSave(): boolean {
    try {
      return (
        this.storage.getItem(this.primaryKey) !== null ||
        this.storage.getItem(this.backupKey) !== null
      );
    } catch {
      return false;
    }
  }

  clear(): void {
    try {
      this.storage.removeItem(this.primaryKey);
      this.storage.removeItem(this.backupKey);
    } catch {
      // Ignore storage errors on clear
    }
  }

  exportJson(data: SaveData): string {
    return exportSaveToJson(data);
  }

  importJson(rawJson: string): LoadResult {
    return importSaveFromJson(rawJson);
  }
}

export const saveSystem = new SaveSystem();
