import {
  CA_DAO_LIST,
  FORTUNE_SLIPS,
  GEAR_MAP,
  RECIPE_MAP,
  TRADE_GOOD_MAP,
  VEHICLE_LABELS_VI,
  VEHICLE_PRICES,
  getFortuneSlipById,
} from '../data/culture';
import type { GameStateStore } from '../state/GameState';
import type {
  CaDaoEntry,
  FortuneSlip,
  GearId,
  LandmarkId,
  RecipeId,
  RegionZone,
  TradeGoodId,
  Vec3,
  VehicleMode,
} from '../types';
import { getLandmarkById } from '../world/TerrainHeight';

export interface LifestyleActionResult {
  ok: boolean;
  messageVi: string;
  coinDelta?: number;
}

export interface FortuneDrawResult extends LifestyleActionResult {
  slip: FortuneSlip;
}

export interface SketchResult extends LifestyleActionResult {
  alreadySketched: boolean;
  caDaoUnlocked?: CaDaoEntry;
}

export type DiceFaceId = 'bau' | 'cua' | 'tom' | 'ca' | 'ga' | 'nai';

export const DICE_FACES: ReadonlyArray<{ id: DiceFaceId; labelVi: string; emoji: string }> = [
  { id: 'bau', labelVi: 'Bầu', emoji: '🍐' },
  { id: 'cua', labelVi: 'Cua', emoji: '🦀' },
  { id: 'tom', labelVi: 'Tôm', emoji: '🦐' },
  { id: 'ca', labelVi: 'Cá', emoji: '🐟' },
  { id: 'ga', labelVi: 'Gà', emoji: '🐓' },
  { id: 'nai', labelVi: 'Nai', emoji: '🦌' },
];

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

export function cookRecipe(store: GameStateStore, recipeId: RecipeId): LifestyleActionResult {
  const recipe = RECIPE_MAP[recipeId];
  const snap = store.getSnapshot();
  if (snap.coins < recipe.costCoins) {
    return {
      ok: false,
      messageVi: `Cần ${recipe.costCoins} xu nguyên liệu để nấu ${recipe.nameVi}.`,
    };
  }
  if (!store.spendCoins(recipe.costCoins, `cook_${recipeId}`)) {
    return { ok: false, messageVi: 'Không đủ xu để nấu món này.' };
  }
  store.cookMeal(recipeId);
  store.showToast({
    titleVi: `Nấu xong: ${recipe.nameVi}`,
    messageVi: `Thơm lừng! Phục hồi +${recipe.staminaRestore} thể lực hoặc đem chia sẻ với dân làng.`,
    kind: 'collectible',
    durationMs: 3500,
  });
  return {
    ok: true,
    coinDelta: -recipe.costCoins,
    messageVi: `Đã nấu ${recipe.nameVi} (tốn ${recipe.costCoins} xu).`,
  };
}

export function eatDish(store: GameStateStore, recipeId: RecipeId): LifestyleActionResult {
  const recipe = RECIPE_MAP[recipeId];
  if (store.getDishCount(recipeId) <= 0) {
    return { ok: false, messageVi: `Bạn chưa có ${recipe.nameVi} trong túi.` };
  }
  const ok = store.consumeDish(recipeId, recipe.staminaRestore);
  if (!ok) {
    return { ok: false, messageVi: 'Không thể dùng món ăn lúc này.' };
  }
  store.showToast({
    titleVi: `Thưởng thức: ${recipe.nameVi}`,
    messageVi: `Cơ thể ấm áp, hồi phục ${recipe.staminaRestore} thể lực!`,
    kind: 'info',
    durationMs: 2800,
  });
  return {
    ok: true,
    messageVi: `Đã ăn ${recipe.nameVi} (+${recipe.staminaRestore} thể lực).`,
  };
}

const SHARE_COIN_REWARD: Readonly<Record<RecipeId, number>> = {
  com_nam: 12,
  com_lam: 20,
  ca_kho_to: 28,
  che_hat_sen: 24,
  nuoc_voi: 10,
};

export function shareDishWithNpc(
  store: GameStateStore,
  recipeId: RecipeId,
  npcName: string,
): LifestyleActionResult {
  const recipe = RECIPE_MAP[recipeId];
  if (store.getDishCount(recipeId) <= 0) {
    return { ok: false, messageVi: `Bạn chưa có ${recipe.nameVi} để mời ${npcName}.` };
  }
  const ok = store.shareDish(recipeId);
  if (!ok) {
    return { ok: false, messageVi: `Không thể mời ${npcName} lúc này.` };
  }
  const bonusCoins = SHARE_COIN_REWARD[recipeId] ?? 12;
  store.addCoins(bonusCoins, `share_${recipeId}`);
  store.showToast({
    titleVi: `Chia sẻ ${recipe.nameVi}`,
    messageVi: `${npcName} rất cảm kích và biếu lại bạn ${bonusCoins} xu lấy thảo!`,
    kind: 'quest',
    durationMs: 3600,
  });
  return {
    ok: true,
    coinDelta: bonusCoins,
    messageVi: `${npcName} mỉm cười đón nhận ${recipe.nameVi} và gửi tặng bạn ${bonusCoins} xu.`,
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
 * Pure Bầu Cua folk dice roll helper.
 */
export function rollDiceGame(
  bet: number,
  rng: () => number = Math.random,
  pickedFace?: DiceFaceId,
): DiceRollResult {
  const safeBet = Math.max(5, Math.floor(Number.isFinite(bet) ? bet : 10));
  const pickIdx = (val: number) =>
    Math.min(DICE_FACES.length - 1, Math.max(0, Math.floor(val * DICE_FACES.length)));

  const d1 = DICE_FACES[pickIdx(rng())].id;
  const d2 = DICE_FACES[pickIdx(rng())].id;
  const d3 = DICE_FACES[pickIdx(rng())].id;
  const picked = pickedFace ?? DICE_FACES[pickIdx(rng())].id;

  const dice: [DiceFaceId, DiceFaceId, DiceFaceId] = [d1, d2, d3];
  const matches = dice.filter((d) => d === picked).length;
  const won = matches > 0;
  const multiplier = matches;
  const coinDelta = won ? safeBet * matches : -safeBet;

  const pickedLabel = DICE_FACES.find((f) => f.id === picked)?.labelVi ?? picked;
  const diceLabels = dice
    .map((id) => DICE_FACES.find((f) => f.id === id)?.labelVi ?? id)
    .join(' · ');

  const messageVi = won
    ? `Ra [${diceLabels}]! Trúng ${matches} mặt ${pickedLabel} (+${coinDelta} xu).`
    : `Ra [${diceLabels}]. Chưa trúng ${pickedLabel} (-${safeBet} xu), thử lại nhé!`;

  return {
    bet: safeBet,
    dice,
    picked,
    matches,
    won,
    multiplier,
    coinDelta,
    messageVi,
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
