import {
  BAU_CUA_FACES,
  CA_DAO_LIST,
  FORTUNE_SLIPS,
  GEAR_MAP,
  INGREDIENT_LABELS_VI,
  NPC_SECRET_STORIES,
  RARE_MARKET_ITEM_MAP,
  RECIPE_MAP,
  TRADE_GOODS,
  TRADE_GOOD_MAP,
  VEHICLE_LABELS_VI,
  VEHICLE_PRICES,
  getFortuneSlipById,
} from '../data/culture';
import { NPCS, NPC_MAP } from '../data/npcs';
import type { GameStateStore } from '../state/GameState';
import {
  ALL_BAU_CUA_FACES,
  getAffinityTier,
  getAffinityTierLabelVi,
  type AffinityTier,
  type BauCuaFace,
  type CaDaoEntry,
  type FortuneSlip,
  type GearId,
  type IngredientId,
  type LandmarkId,
  type NpcDef,
  type NpcId,
  type RecipeId,
  type RegionZone,
  type RumorEntry,
  type SecretStoryEntry,
  type StoryNpcId,
  type TradeGoodId,
  type Vec3,
  type VehicleMode,
} from '../types';
import { getLandmarkById } from '../world/TerrainHeight';

export { BAU_CUA_FACES };

export const REGION_LABELS_VI: Readonly<Record<RegionZone, string>> = {
  north: 'Miền Bắc',
  central: 'Miền Trung',
  south: 'Miền Nam',
  mountain: 'Vùng Núi',
};

export interface LifestyleActionResult {
  ok: boolean;
  messageVi: string;
  coinDelta?: number;
}

export interface CookRecipeResult extends LifestyleActionResult {
  quality?: number;
  staminaRestore?: number;
  buffDurationSec?: number;
  buffLabelVi?: string;
}

export interface ShareDishResult extends LifestyleActionResult {
  affinityDelta: number;
  newAffinity: number;
  tier: AffinityTier;
  isFavorite: boolean;
  unlockedRumor?: RumorEntry;
  unlockedStory?: SecretStoryEntry;
  caDaoUnlocked?: CaDaoEntry;
}

export interface RemedyResult extends LifestyleActionResult {
  affinityDelta: number;
  newAffinity: number;
  staminaRestored: number;
  unlockedRumor?: RumorEntry;
  unlockedStory?: SecretStoryEntry;
}

export interface FortuneDrawResult extends LifestyleActionResult {
  slip: FortuneSlip;
}

export interface SketchResult extends LifestyleActionResult {
  alreadySketched: boolean;
  caDaoUnlocked?: CaDaoEntry;
}

export type DiceFaceId = BauCuaFace;

/** Backward-compatible alias pointing to `BAU_CUA_FACES`. */
export const DICE_FACES = BAU_CUA_FACES;

export interface BauCuaRollResult {
  rolled: [BauCuaFace, BauCuaFace, BauCuaFace];
  totalBet: number;
  totalPayout: number;
  netDelta: number;
  matchesByFace: Record<BauCuaFace, number>;
  messageVi: string;
}

export interface DiceRollResult {
  bet: number;
  dice: [DiceFaceId, DiceFaceId, DiceFaceId];
  picked: DiceFaceId;
  matches: number;
  won: boolean;
  multiplier: number;
  coinDelta: number;
  messageVi: string;
}

export interface SwingEvaluationResult {
  meterPos: number;
  tier: 'perfect' | 'good' | 'ok' | 'miss';
  coins: number;
  messageVi: string;
}

// Per-store FIFO queue preserving fire-minigame quality multipliers (0.4..1.25) for cooked dishes.
const cookedQualityQueues = new WeakMap<GameStateStore, Partial<Record<RecipeId, number[]>>>();

function pushCookedQuality(store: GameStateStore, recipeId: RecipeId, quality: number): void {
  let map = cookedQualityQueues.get(store);
  if (!map) {
    map = {};
    cookedQualityQueues.set(store, map);
  }
  const q = map[recipeId] ?? [];
  q.push(quality);
  map[recipeId] = q;
}

function popCookedQuality(store: GameStateStore, recipeId: RecipeId): number {
  const map = cookedQualityQueues.get(store);
  const q = map?.[recipeId];
  if (!q || q.length === 0) return 1.0;
  return q.shift() ?? 1.0;
}

function clampFireQuality(q: number): number {
  if (!Number.isFinite(q)) return 1.0;
  return Math.max(0.4, Math.min(1.25, q));
}

function resolveNpcDef(npcIdOrName: string, optionalNpcId?: NpcId): NpcDef | undefined {
  if (optionalNpcId && NPC_MAP[optionalNpcId]) return NPC_MAP[optionalNpcId];
  if (NPC_MAP[npcIdOrName]) return NPC_MAP[npcIdOrName];
  return NPCS.find((n) => n.nameVi === npcIdOrName);
}

/**
 * Generates an accurate live trade rumor naming which region pays highest for a specialty.
 */
export function buildTradeRumor(
  sourceNpcName: string,
  preferredGoods?: readonly TradeGoodId[],
  rng: () => number = Math.random,
  idPrefix = 'rumor',
): RumorEntry {
  const pool =
    preferredGoods && preferredGoods.length > 0
      ? preferredGoods.map((id) => TRADE_GOOD_MAP[id]).filter(Boolean)
      : TRADE_GOODS;
  const pickIdx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  const good = pool[pickIdx] ?? TRADE_GOODS[0];

  let bestRegion: RegionZone = good.originRegion;
  let bestMult = -1;
  for (const region of ['north', 'central', 'south', 'mountain'] as const) {
    const mult = good.sellMultipliers[region] ?? 1.0;
    if (mult > bestMult) {
      bestMult = mult;
      bestRegion = region;
    }
  }

  const pct = Math.round((bestMult - 1) * 100);
  const originLabel = REGION_LABELS_VI[good.originRegion];
  const bestLabel = REGION_LABELS_VI[bestRegion];

  return {
    id: `${idPrefix}_${good.id}_${bestRegion}`,
    sourceNpcName,
    region: bestRegion,
    textVi: `${sourceNpcName} mách nhỏ: ${good.nameVi} mua ở ${originLabel}, mang sang ${bestLabel} bán được giá cao hơn (+${pct}%).`,
    createdAt: Date.now(),
  };
}

function unlockStoryAndCaDaoForNpc(
  store: GameStateStore,
  def: NpcDef,
): { story?: SecretStoryEntry; caDao?: CaDaoEntry } {
  const storyId = `story_${def.id}`;
  const authored = NPC_SECRET_STORIES[def.id as StoryNpcId];
  const lm = getLandmarkById(def.homeLandmark);

  const story: SecretStoryEntry = authored
    ? {
        id: storyId,
        npcId: def.id,
        npcNameVi: def.nameVi,
        titleVi: authored.titleVi,
        textVi: authored.textVi,
        unlockedAt: Date.now(),
      }
    : {
        id: storyId,
        npcId: def.id,
        npcNameVi: def.nameVi,
        titleVi: `Tâm sự ở ${lm.nameVi}`,
        textVi: `${def.nameVi} mỉm cười kể rằng điều giữ chân mình lại ${lm.nameVi} bao năm qua không chỉ là cảnh đẹp quê hương, mà là những người lữ khách chân tình biết dừng lại lắng nghe.`,
        unlockedAt: Date.now(),
      };

  const added = store.unlockSecretStory(story);
  let caDao: CaDaoEntry | undefined;
  if (added) {
    const snap = store.getSnapshot();
    const collectedSet = new Set(snap.collectedCaDaoIds);
    const preferred = authored
      ? CA_DAO_LIST.find((c) => c.id === authored.caDaoId && !collectedSet.has(c.id))
      : undefined;
    const regional = CA_DAO_LIST.find(
      (c) => c.region === lm.region && !collectedSet.has(c.id),
    );
    const anyLeft = CA_DAO_LIST.find((c) => !collectedSet.has(c.id));
    caDao = preferred ?? regional ?? anyLeft;
    if (caDao) {
      store.collectCaDao(caDao.id);
    }
  }

  return { story: added ? story : undefined, caDao };
}

function getLuckBonusFromStore(store: GameStateStore): number {
  const slipId = store.getSnapshot().lastFortuneSlipId;
  if (!slipId) return 0;
  return getFortuneSlipById(slipId)?.luckBonus ?? 0;
}

function getRegionForLandmark(landmarkId: LandmarkId): RegionZone {
  return getLandmarkById(landmarkId).region;
}

/**
 * Computes buy price for a regional trade good.
 * Lower at its origin region, discounted further on lunar market days, with Thẻ Bài, or good fortune.
 */
export function getBuyPrice(
  goodId: TradeGoodId,
  landmarkId: LandmarkId,
  isMarketDay: boolean,
  hasTheBai: boolean,
  luckBonus = 0,
): number {
  const good = TRADE_GOOD_MAP[goodId];
  const region = getRegionForLandmark(landmarkId);
  const regionFactor =
    good.originLandmark === landmarkId
      ? 0.82
      : good.originRegion === region
        ? 0.92
        : 1.0 + (good.sellMultipliers[region] - 1.0) * 0.55;
  const marketFactor = isMarketDay ? 0.9 : 1.0;
  const badgeFactor = hasTheBai ? 0.88 : 1.0;
  const luckFactor = Math.max(0.85, Math.min(1.12, 1 - luckBonus * 0.5));
  return Math.max(5, Math.round(good.basePrice * regionFactor * marketFactor * badgeFactor * luckFactor));
}

/**
 * Computes sell price for a regional trade good.
 * Highest when carried across regions far from its origin!
 */
export function getSellPrice(
  goodId: TradeGoodId,
  landmarkId: LandmarkId,
  isMarketDay: boolean,
  hasTheBai: boolean,
  luckBonus = 0,
): number {
  const good = TRADE_GOOD_MAP[goodId];
  const region = getRegionForLandmark(landmarkId);
  const mult = good.sellMultipliers[region] ?? 1.0;
  const marketBonus = isMarketDay ? 1.12 : 1.0;
  const badgeBonus = hasTheBai ? 1.12 : 1.0;
  const luckFactor = Math.max(0.9, Math.min(1.18, 1 + luckBonus * 0.6));
  return Math.max(4, Math.round(good.basePrice * mult * marketBonus * badgeBonus * luckFactor));
}

export function buyGood(
  store: GameStateStore,
  goodId: TradeGoodId,
  landmarkId: LandmarkId,
  quantity = 1,
): LifestyleActionResult {
  const qty = Math.max(1, Math.floor(quantity));
  const snap = store.getSnapshot();
  const unitPrice = getBuyPrice(
    goodId,
    landmarkId,
    snap.calendarWeather.isMarketDay,
    store.hasGear('the_bai'),
    getLuckBonusFromStore(store),
  );
  const totalPrice = unitPrice * qty;
  const good = TRADE_GOOD_MAP[goodId];

  if (snap.coins < totalPrice) {
    return {
      ok: false,
      messageVi: `Cần ${totalPrice} xu để mua ${qty} ${good.nameVi} (hiện có ${snap.coins} xu).`,
    };
  }

  const ok = store.recordTrade(goodId, 'buy', qty, totalPrice);
  if (!ok) {
    return { ok: false, messageVi: 'Không thể hoàn tất giao dịch mua hàng.' };
  }

  store.showToast({
    titleVi: `Mua ${good.nameVi}`,
    messageVi: `-${totalPrice} xu (x${qty}). Hãy mang sang vùng khác bán giá cao!`,
    kind: 'info',
    durationMs: 3200,
  });
  return {
    ok: true,
    coinDelta: -totalPrice,
    messageVi: `Đã mua ${qty} ${good.nameVi} với giá ${totalPrice} xu.`,
  };
}

export function sellGood(
  store: GameStateStore,
  goodId: TradeGoodId,
  landmarkId: LandmarkId,
  quantity = 1,
): LifestyleActionResult {
  const qty = Math.max(1, Math.floor(quantity));
  const owned = store.getTradeGoodCount(goodId);
  const good = TRADE_GOOD_MAP[goodId];

  if (owned < qty) {
    return {
      ok: false,
      messageVi: `Bạn không đủ ${good.nameVi} để bán (đang có ${owned}).`,
    };
  }

  const snap = store.getSnapshot();
  const unitPrice = getSellPrice(
    goodId,
    landmarkId,
    snap.calendarWeather.isMarketDay,
    store.hasGear('the_bai'),
    getLuckBonusFromStore(store),
  );
  const totalPrice = unitPrice * qty;

  const ok = store.recordTrade(goodId, 'sell', qty, totalPrice);
  if (!ok) {
    return { ok: false, messageVi: 'Không thể hoàn tất giao dịch bán hàng.' };
  }

  store.showToast({
    titleVi: `Bán ${good.nameVi}`,
    messageVi: `+${totalPrice} xu (x${qty}). Thương lái rất ưng ý!`,
    kind: 'discovery',
    durationMs: 3200,
  });
  return {
    ok: true,
    coinDelta: totalPrice,
    messageVi: `Đã bán ${qty} ${good.nameVi} thu về ${totalPrice} xu.`,
  };
}

export function buyGear(store: GameStateStore, gearId: GearId): LifestyleActionResult {
  const gear = GEAR_MAP[gearId];
  if (store.hasGear(gearId)) {
    return { ok: false, messageVi: `Bạn đã sở hữu ${gear.nameVi}.` };
  }
  const snap = store.getSnapshot();
  if (snap.coins < gear.price) {
    return {
      ok: false,
      messageVi: `Cần ${gear.price} xu để mua ${gear.nameVi} (hiện có ${snap.coins} xu).`,
    };
  }
  if (!store.spendCoins(gear.price, `gear_${gearId}`)) {
    return { ok: false, messageVi: 'Không đủ xu để mua trang bị.' };
  }
  store.addGear(gearId);
  store.showToast({
    titleVi: `Trang bị mới: ${gear.nameVi}`,
    messageVi: gear.descriptionVi,
    kind: 'discovery',
    durationMs: 3800,
  });
  return {
    ok: true,
    coinDelta: -gear.price,
    messageVi: `Đã mua ${gear.nameVi} với giá ${gear.price} xu.`,
  };
}

export function buyVehicle(store: GameStateStore, mode: VehicleMode): LifestyleActionResult {
  const label = VEHICLE_LABELS_VI[mode];
  if (store.hasVehicle(mode)) {
    return { ok: false, messageVi: `Bạn đã có ${label}.` };
  }
  const price = VEHICLE_PRICES[mode] ?? 0;
  if (price > 0) {
    const snap = store.getSnapshot();
    if (snap.coins < price) {
      return {
        ok: false,
        messageVi: `Cần ${price} xu để sắm ${label} (hiện có ${snap.coins} xu).`,
      };
    }
    if (!store.spendCoins(price, `vehicle_${mode}`)) {
      return { ok: false, messageVi: 'Không đủ xu để mua phương tiện.' };
    }
  }
  store.unlockVehicle(mode);
  store.showToast({
    titleVi: `Mở khóa phương tiện: ${label}`,
    messageVi: 'Bấm phím phương tiện hoặc chọn trên thanh HUD để sử dụng!',
    kind: 'discovery',
    durationMs: 3800,
  });
  return {
    ok: true,
    coinDelta: -price,
    messageVi: `Đã mở khóa ${label}!`,
  };
}

/**
 * Buys one of the mysterious merchant's rare goods ONLY when Market Day / Rằm is active.
 */
export function buyRareMarketItem(
  store: GameStateStore,
  itemId: string,
): LifestyleActionResult {
  const item = RARE_MARKET_ITEM_MAP[itemId];
  if (!item) {
    return { ok: false, messageVi: 'Không tìm thấy kỳ vật này.' };
  }
  const snap = store.getSnapshot();
  if (!snap.isMarketMerchantActive) {
    return {
      ok: false,
      messageVi: 'Thương nhân bí ẩn chỉ mở sạp vào ngày Chợ Phiên hoặc đêm Rằm!',
    };
  }
  if (store.hasRareItem(itemId)) {
    return { ok: false, messageVi: `Bạn đã sở hữu ${item.nameVi}.` };
  }
  if (snap.coins < item.price) {
    return {
      ok: false,
      messageVi: `Cần ${item.price} xu để mua ${item.nameVi} (hiện có ${snap.coins} xu).`,
    };
  }
  if (!store.spendCoins(item.price, `rare_${itemId}`)) {
    return { ok: false, messageVi: 'Không đủ xu để mua kỳ vật.' };
  }
  store.buyRareItem(itemId);
  if (itemId === 'cong_thuc_bi_truyen') {
    store.unlockRecipe('che_hat_sen');
    store.addIngredient('hoa_sen', 2);
    store.addIngredient('duong_phen', 1);
    store.addRumor(
      buildTradeRumor('Thương Nhân Bí Ẩn', ['tram_huong', 'vai_thieu'], Math.random, 'rare'),
    );
  }
  store.getEventBus().emit('audio:cue', { cue: 'discovery_fanfare' });
  store.showToast({
    titleVi: `Sở hữu kỳ vật: ${item.nameVi}`,
    messageVi: item.descriptionVi,
    kind: 'discovery',
    durationMs: 4200,
  });
  return {
    ok: true,
    coinDelta: -item.price,
    messageVi: `Đã mua ${item.nameVi} với giá ${item.price} xu!`,
  };
}

/**
 * Checks whether the player has unlocked the recipe and holds all required ingredients + coins.
 */
export function canCookRecipe(
  store: GameStateStore,
  recipeId: RecipeId,
): { ok: boolean; missingVi: string[] } {
  const recipe = RECIPE_MAP[recipeId];
  const snap = store.getSnapshot();
  const missingVi: string[] = [];

  if (!store.hasUnlockedRecipe(recipeId)) {
    missingVi.push('Chưa học công thức');
  }
  if (recipe.costCoins > 0 && snap.coins < recipe.costCoins) {
    missingVi.push(`${recipe.costCoins - snap.coins} xu (gạo/lửa)`);
  }
  for (const [rawId, rawNeed] of Object.entries(recipe.ingredients)) {
    const ingId = rawId as IngredientId;
    const need = rawNeed ?? 0;
    if (need <= 0) continue;
    const have = store.getIngredientCount(ingId);
    if (have < need) {
      missingVi.push(`${need - have} ${INGREDIENT_LABELS_VI[ingId] ?? ingId}`);
    }
  }

  return { ok: missingVi.length === 0, missingVi };
}

export function cookRecipe(
  store: GameStateStore,
  recipeId: RecipeId,
  fireQuality = 1.0,
): CookRecipeResult {
  const recipe = RECIPE_MAP[recipeId];
  const check = canCookRecipe(store, recipeId);
  if (!check.ok) {
    return {
      ok: false,
      messageVi: `Thiếu nguyên liệu nấu ${recipe.nameVi}: ${check.missingVi.join(', ')}.`,
    };
  }

  for (const [rawId, rawNeed] of Object.entries(recipe.ingredients)) {
    const ingId = rawId as IngredientId;
    const need = rawNeed ?? 0;
    if (need > 0) {
      store.consumeIngredient(ingId, need);
    }
  }
  if (recipe.costCoins > 0) {
    store.spendCoins(recipe.costCoins, `cook_${recipeId}`);
  }

  const quality = clampFireQuality(fireQuality);
  pushCookedQuality(store, recipeId, quality);
  store.cookMeal(recipeId);

  const staminaRestore = Math.round(recipe.staminaRestore * quality);
  const buffDurationSec = Math.round(recipe.buffDurationSec * quality);
  const qualityTag =
    quality >= 1.1 ? 'Lửa vừa chuẩn!' : quality <= 0.6 ? 'Hơi quá lửa.' : 'Vừa miệng!';

  store.showToast({
    titleVi: `Nấu xong: ${recipe.nameVi}`,
    messageVi: `${qualityTag} Hồi +${staminaRestore} thể lực & buff ${recipe.buffLabelVi} (${buffDurationSec}s).`,
    kind: 'collectible',
    durationMs: 3600,
  });

  return {
    ok: true,
    coinDelta: -recipe.costCoins,
    quality,
    staminaRestore,
    buffDurationSec,
    buffLabelVi: recipe.buffLabelVi,
    messageVi: `Đã nấu ${recipe.nameVi} (${qualityTag}).`,
  };
}

export function eatDish(store: GameStateStore, recipeId: RecipeId): LifestyleActionResult {
  const recipe = RECIPE_MAP[recipeId];
  if (store.getDishCount(recipeId) <= 0) {
    return { ok: false, messageVi: `Bạn chưa có ${recipe.nameVi} trong túi.` };
  }
  const quality = popCookedQuality(store, recipeId);
  const staminaRestore = Math.round(recipe.staminaRestore * quality);
  const durationSec = Math.round(recipe.buffDurationSec * quality);

  const ok = store.consumeDish(recipeId, staminaRestore);
  if (!ok) {
    return { ok: false, messageVi: 'Không thể dùng món ăn lúc này.' };
  }

  store.applyStaminaBuff(recipe.buffLabelVi, 1.8, durationSec);
  store.showToast({
    titleVi: `Thưởng thức: ${recipe.nameVi}`,
    messageVi: `Hồi +${staminaRestore} thể lực · ${recipe.buffLabelVi} (${durationSec}s).`,
    kind: 'info',
    durationMs: 3200,
  });
  return {
    ok: true,
    messageVi: `Đã ăn ${recipe.nameVi} (+${staminaRestore} thể lực, buff ${durationSec}s).`,
  };
}

/**
 * Shares a cooked dish with an NPC — NO flat coin selling!
 * Grants +25 affinity if it matches the NPC's favoriteDishes, +12 otherwise.
 * Crossing Tier 2 (>=33) unlocks a live trade price rumor; crossing Tier 3 (>=66)
 * unlocks that NPC's unique Secret Story + a rare Ca Dao entry!
 */
export function shareDishWithNpc(
  store: GameStateStore,
  recipeId: RecipeId,
  npcIdOrName: string,
  optionalNpcId?: NpcId,
  rng: () => number = Math.random,
): ShareDishResult {
  const recipe = RECIPE_MAP[recipeId];
  const def = resolveNpcDef(npcIdOrName, optionalNpcId);
  const npcId = def?.id ?? optionalNpcId ?? npcIdOrName;
  const npcName = def?.nameVi ?? npcIdOrName;

  if (store.getDishCount(recipeId) <= 0) {
    return {
      ok: false,
      affinityDelta: 0,
      newAffinity: store.getNpcAffinity(npcId),
      tier: getAffinityTier(store.getNpcAffinity(npcId)),
      isFavorite: false,
      messageVi: `Bạn chưa có ${recipe.nameVi} để mời ${npcName}.`,
    };
  }
  const ok = store.shareDish(recipeId);
  if (!ok) {
    return {
      ok: false,
      affinityDelta: 0,
      newAffinity: store.getNpcAffinity(npcId),
      tier: getAffinityTier(store.getNpcAffinity(npcId)),
      isFavorite: false,
      messageVi: `Không thể mời ${npcName} lúc này.`,
    };
  }

  const isFavorite = def?.favoriteDishes?.includes(recipeId) ?? false;
  const affinityDelta = isFavorite ? 25 : 12;
  const prevScore = store.getNpcAffinity(npcId);
  const prevTier = getAffinityTier(prevScore);
  const newScore = store.addNpcAffinity(npcId, affinityDelta);
  const newTier = getAffinityTier(newScore);

  let unlockedRumor: RumorEntry | undefined;
  let unlockedStory: SecretStoryEntry | undefined;
  let caDaoUnlocked: CaDaoEntry | undefined;

  if (newScore >= 33 && prevTier < 2) {
    const rumor = buildTradeRumor(npcName, def?.likedGoods, rng, `rumor_${npcId}`);
    if (store.addRumor(rumor)) {
      unlockedRumor = rumor;
    }
  }

  if (newScore >= 66 && prevTier < 3 && def) {
    const res = unlockStoryAndCaDaoForNpc(store, def);
    unlockedStory = res.story;
    caDaoUnlocked = res.caDao;
  }

  const extraNotes: string[] = [];
  if (unlockedRumor) extraNotes.push(`Tin đồn mới: ${unlockedRumor.textVi}`);
  if (unlockedStory) extraNotes.push(`Mở khóa chuyện xưa: "${unlockedStory.titleVi}"`);
  if (caDaoUnlocked) extraNotes.push(`Ca dao: "${caDaoUnlocked.titleVi}"`);

  const tierLabel = getAffinityTierLabelVi(newTier);
  const favNote = isFavorite ? ' (món yêu thích!)' : '';
  store.showToast({
    titleVi: `Mời ${npcName} · +${affinityDelta} hảo cảm${favNote}`,
    messageVi:
      extraNotes.length > 0
        ? `${tierLabel} (${newScore}/100) · ${extraNotes[0]}`
        : `Tình cảm với ${npcName}: ${tierLabel} (${newScore}/100).`,
    kind: unlockedStory ? 'discovery' : 'quest',
    durationMs: 4200,
  });

  return {
    ok: true,
    coinDelta: 0,
    affinityDelta,
    newAffinity: newScore,
    tier: newTier,
    isFavorite,
    unlockedRumor,
    unlockedStory,
    caDaoUnlocked,
    messageVi:
      `${npcName} rất cảm kích nhận ${recipe.nameVi}${favNote} (+${affinityDelta} hảo cảm, ${tierLabel} ${newScore}/100).` +
      (extraNotes.length > 0 ? ` ${extraNotes.join(' ')}` : ''),
  };
}

export function isNpcHealed(store: GameStateStore, npcId: NpcId): boolean {
  return store.getDialogueVar(`healed_${npcId}`) === true;
}

/**
 * Thầy Thuốc remedy: consumes 1 thao_duoc to heal a sick villager,
 * grants +25 affinity, +45 stamina rest, emits remediesGivenCount++, and shares a warm rumor/story.
 */
export function giveRemedyToNpc(
  store: GameStateStore,
  npcId: NpcId,
  rng: () => number = Math.random,
): RemedyResult {
  const def = NPC_MAP[npcId];
  if (!def || !def.isSick) {
    return {
      ok: false,
      affinityDelta: 0,
      newAffinity: store.getNpcAffinity(npcId),
      staminaRestored: 0,
      messageVi: 'Người này đang khỏe mạnh rồi.',
    };
  }
  if (isNpcHealed(store, npcId)) {
    return {
      ok: false,
      affinityDelta: 0,
      newAffinity: store.getNpcAffinity(npcId),
      staminaRestored: 0,
      messageVi: `${def.nameVi} đã khỏe hẳn rồi, cảm ơn bạn!`,
    };
  }
  if (store.getIngredientCount('thao_duoc') < 1) {
    return {
      ok: false,
      affinityDelta: 0,
      newAffinity: store.getNpcAffinity(npcId),
      staminaRestored: 0,
      messageVi: `Cần 1 Thảo dược để bốc thuốc cho ${def.nameVi}.`,
    };
  }

  store.consumeIngredient('thao_duoc', 1);
  store.setDialogueVar(`healed_${npcId}`, true);
  store.recordRemedyGiven();

  const prevScore = store.getNpcAffinity(npcId);
  const prevTier = getAffinityTier(prevScore);
  const newScore = store.addNpcAffinity(npcId, 25);
  const prevStamina = store.getSnapshot().stamina;
  const nextStamina = store.adjustStamina(45, true);
  const staminaRestored = Math.round(nextStamina - prevStamina);

  let unlockedRumor: RumorEntry | undefined;
  let unlockedStory: SecretStoryEntry | undefined;
  const rumor = buildTradeRumor(def.nameVi, def.likedGoods, rng, `remedy_rumor_${npcId}`);
  if (store.addRumor(rumor)) {
    unlockedRumor = rumor;
  }
  if (newScore >= 66 && prevTier < 3) {
    unlockedStory = unlockStoryAndCaDaoForNpc(store, def).story;
  }

  store.getEventBus().emit('audio:cue', { cue: 'chime_collect' });
  store.showToast({
    titleVi: `Bốc thuốc cho ${def.nameVi} thành công!`,
    messageVi: `+25 hảo cảm, nghỉ hồi +45 thể lực${unlockedRumor ? ' & nghe được lời đồn quý!' : '!'}`,
    kind: 'discovery',
    durationMs: 4200,
  });

  return {
    ok: true,
    affinityDelta: 25,
    newAffinity: newScore,
    staminaRestored,
    unlockedRumor,
    unlockedStory,
    messageVi: `${def.nameVi} uống bát thuốc ấm thấy khỏe hẳn (+25 hảo cảm, +45 thể lực).`,
  };
}

export function drawFortuneSlip(
  store: GameStateStore,
  rng: () => number = Math.random,
): FortuneDrawResult {
  const idx = Math.min(
    FORTUNE_SLIPS.length - 1,
    Math.max(0, Math.floor(rng() * FORTUNE_SLIPS.length)),
  );
  const slip = FORTUNE_SLIPS[idx] ?? FORTUNE_SLIPS[0];
  store.recordFortuneSlip(slip);

  const deltaNote =
    slip.coinDelta > 0
      ? ` (+${slip.coinDelta} xu lộc)`
      : slip.coinDelta < 0
        ? ` (${slip.coinDelta} xu lộ phí)`
        : '';
  store.showToast({
    titleVi: `Quẻ số ${slip.number}: ${slip.titleVi}`,
    messageVi: `${slip.meaningVi}${deltaNote}`,
    kind: slip.tier === 'tieu_hung' ? 'info' : 'discovery',
    durationMs: 4600,
  });

  return {
    ok: true,
    slip,
    coinDelta: slip.coinDelta,
    messageVi: `${slip.titleVi} — ${slip.meaningVi}`,
  };
}

export function performSketch(
  store: GameStateStore,
  landmarkId: LandmarkId,
): SketchResult {
  const lm = getLandmarkById(landmarkId);
  const wasNew = store.recordSketch(landmarkId);

  if (!wasNew) {
    return {
      ok: true,
      alreadySketched: true,
      messageVi: `Bạn đã lưu bức ký họa ${lm.nameVi} trong sổ tay rồi.`,
    };
  }

  // Unlock a matching regional Ca Dao entry (prefer uncollected in same region, else any uncollected)
  const snap = store.getSnapshot();
  const collectedSet = new Set(snap.collectedCaDaoIds);
  const regionalPool = CA_DAO_LIST.filter(
    (c) => c.region === lm.region && !collectedSet.has(c.id),
  );
  const fallbackPool = CA_DAO_LIST.filter((c) => !collectedSet.has(c.id));
  const unlocked = regionalPool[0] ?? fallbackPool[0];

  if (unlocked) {
    store.collectCaDao(unlocked.id);
  }
  store.addCoins(15, `sketch_${landmarkId}`);

  store.showToast({
    titleVi: `Ký họa hoàn tất: ${lm.nameVi}`,
    messageVi: unlocked
      ? `Mở khóa ca dao "${unlocked.titleVi}" & nhận +15 xu!`
      : 'Đã lưu nét vẽ tuyệt đẹp vào sổ tay (+15 xu).',
    kind: 'discovery',
    durationMs: 4200,
  });

  return {
    ok: true,
    alreadySketched: false,
    caDaoUnlocked: unlocked,
    coinDelta: 15,
    messageVi: unlocked
      ? `Ký họa ${lm.nameVi} thành công! Mở khóa ca dao "${unlocked.titleVi}".`
      : `Ký họa ${lm.nameVi} thành công!`,
  };
}

/**
 * Authentic Bầu Cua Tôm Cá folk dice roller.
 * Rolls 3 random faces from `['bau','cua','tom','ca','ga','nai']`.
 * Payout rule: for each bet face with k >= 1 matches, returns bet + bet * k (profit bet * k);
 * if 0 matches, the bet on that face is lost.
 */
export function rollBauCua(
  bets: Partial<Record<BauCuaFace, number>>,
  rng: () => number = Math.random,
): BauCuaRollResult {
  const pickIdx = (val: number) =>
    Math.min(
      ALL_BAU_CUA_FACES.length - 1,
      Math.max(0, Math.floor(Math.max(0, Math.min(0.999999, val)) * ALL_BAU_CUA_FACES.length)),
    );

  const rolled: [BauCuaFace, BauCuaFace, BauCuaFace] = [
    ALL_BAU_CUA_FACES[pickIdx(rng())],
    ALL_BAU_CUA_FACES[pickIdx(rng())],
    ALL_BAU_CUA_FACES[pickIdx(rng())],
  ];

  const matchesByFace: Record<BauCuaFace, number> = {
    bau: 0,
    cua: 0,
    tom: 0,
    ca: 0,
    ga: 0,
    nai: 0,
  };
  for (let i = 0; i < rolled.length; i++) {
    matchesByFace[rolled[i]] += 1;
  }

  let totalBet = 0;
  let totalPayout = 0;
  const hitParts: string[] = [];

  for (const face of ALL_BAU_CUA_FACES) {
    const rawBet = bets[face] ?? 0;
    const bet = Number.isFinite(rawBet) && rawBet > 0 ? Math.floor(rawBet) : 0;
    if (bet <= 0) continue;
    totalBet += bet;
    const k = matchesByFace[face];
    if (k >= 1) {
      totalPayout += bet + bet * k;
      const meta = BAU_CUA_FACES.find((f) => f.id === face);
      hitParts.push(`${k} ${meta?.labelVi ?? face}`);
    }
  }

  const netDelta = totalPayout - totalBet;
  const rolledLabels = rolled
    .map((id) => {
      const meta = BAU_CUA_FACES.find((f) => f.id === id);
      return meta ? `${meta.emoji} ${meta.labelVi}` : id;
    })
    .join(' · ');

  let messageVi: string;
  if (totalBet <= 0) {
    messageVi = `Mở bát: [${rolledLabels}]. Hãy chọn linh vật để đặt cược!`;
  } else if (netDelta > 0) {
    messageVi = `Mở bát: [${rolledLabels}]! Trúng ${hitParts.join(', ')} (+${netDelta} xu).`;
  } else if (netDelta === 0) {
    messageVi = `Mở bát: [${rolledLabels}]. Trúng ${hitParts.join(', ')}, hòa vốn (0 xu).`;
  } else {
    messageVi = `Mở bát: [${rolledLabels}]. Chưa trúng linh vật đã đặt (${netDelta} xu), thử lại nhé!`;
  }

  return {
    rolled,
    totalBet,
    totalPayout,
    netDelta,
    matchesByFace,
    messageVi,
  };
}

/**
 * Backward-compatible single-face wrapper delegating cleanly to `rollBauCua`.
 */
export function rollDiceGame(
  bet: number,
  rng: () => number = Math.random,
  pickedFace?: DiceFaceId,
): DiceRollResult {
  const safeBet = Math.max(5, Math.floor(Number.isFinite(bet) ? bet : 10));
  const picked =
    pickedFace ??
    ALL_BAU_CUA_FACES[
      Math.min(
        ALL_BAU_CUA_FACES.length - 1,
        Math.max(0, Math.floor(rng() * ALL_BAU_CUA_FACES.length)),
      )
    ];

  const bc = rollBauCua({ [picked]: safeBet }, rng);
  const matches = bc.matchesByFace[picked];
  const won = matches > 0;

  return {
    bet: safeBet,
    dice: bc.rolled,
    picked,
    matches,
    won,
    multiplier: matches,
    coinDelta: bc.netDelta,
    messageVi: bc.messageVi,
  };
}

/**
 * Pure Đánh Đu swing timing evaluator.
 * `meterPos` in [0..1]; sweet spot sits right at 0.5!
 */
export function evaluateSwingTiming(meterPos: number): SwingEvaluationResult {
  const pos = Math.max(0, Math.min(1, Number.isFinite(meterPos) ? meterPos : 0));
  const distFromCenter = Math.abs(pos - 0.5);

  if (distFromCenter <= 0.08) {
    return {
      meterPos: pos,
      tier: 'perfect',
      coins: 30,
      messageVi: 'Tuyệt hảo! Đu vút ngang ngọn đa, dân làng reo hò (+30 xu)!',
    };
  }
  if (distFromCenter <= 0.19) {
    return {
      meterPos: pos,
      tier: 'good',
      coins: 16,
      messageVi: 'Nhịp đu rất đẹp! Gió sân đình thổi mát rượi (+16 xu).',
    };
  }
  if (distFromCenter <= 0.34) {
    return {
      meterPos: pos,
      tier: 'ok',
      coins: 8,
      messageVi: 'Đu nhịp nhàng vui vẻ (+8 xu).',
    };
  }
  return {
    meterPos: pos,
    tier: 'miss',
    coins: 0,
    messageVi: 'Lệch nhịp một chút rồi, chờ con lắc về giữa thử lại nhé!',
  };
}

export function launchLanternWish(
  store: GameStateStore,
  text: string,
  position?: Vec3,
): LifestyleActionResult {
  const clean = text.trim().slice(0, 120) || 'Cầu cho non sông an lành, người thương bình an.';
  const pos = position ?? { ...store.getSnapshot().playerPos };
  const total = store.launchLanternWish(clean, { x: pos.x, y: pos.y + 1.2, z: pos.z });
  store.showToast({
    titleVi: 'Hoa đăng mang lời nguyện',
    messageVi: `"${clean}" — Đã thả chiếc đèn thứ ${total}.`,
    kind: 'info',
    durationMs: 4200,
  });
  return {
    ok: true,
    messageVi: `Đã thả hoa đăng mang lời ước: "${clean}"`,
  };
}
