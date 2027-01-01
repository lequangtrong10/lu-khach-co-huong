import { INGREDIENT_LABELS_VI } from '../data/culture';
import type { GameStateStore } from '../state/GameState';
import type {
  IngredientId,
  RoadEventKind,
  RoadEventState,
  RumorEntry,
  Vec3,
} from '../types';
import {
  HIDDEN_SHRINE_TRAIL_TARGETS,
  SHELTER_POINTS,
} from '../world/TerrainHeight';
import { buildTradeRumor } from './LifestyleSystems';

export const ROAD_EVENT_MIN_INTERVAL_SEC = 90;
export const ROAD_EVENT_MAX_INTERVAL_SEC = 180;
const ROAD_EVENT_DURATION_MS = 45_000;

export interface RoadEventResolution {
  ok: boolean;
  kind: RoadEventKind;
  choiceId: string;
  messageVi: string;
  coinDelta?: number;
  staminaDelta?: number;
  rumorAdded?: RumorEntry;
  targetPos?: Vec3;
}

function distSqXZ(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

function findNearest<T extends { position: Vec3 }>(
  items: readonly T[],
  origin: Vec3,
): T {
  let best = items[0];
  let bestDist = distSqXZ(origin, best.position);
  for (let i = 1; i < items.length; i++) {
    const d = distSqXZ(origin, items[i].position);
    if (d < bestDist) {
      bestDist = d;
      best = items[i];
    }
  }
  return best;
}

const SWAP_OFFER_INGREDIENTS: readonly IngredientId[] = [
  'hoa_sen',
  'thao_duoc',
  'chuong_gio',
  'go_khac',
];
const SWAP_REWARD_INGREDIENTS: readonly IngredientId[] = [
  'duong_phen',
  'nuoc_mam',
  'tra_thai_nguyen',
  'ca',
];

/**
 * Pure resolver handling a player's choice on an active road event.
 */
export function resolveRoadEventChoice(
  store: GameStateStore,
  event: RoadEventState,
  choiceId: string,
  rng: () => number = Math.random,
): RoadEventResolution {
  let messageVi = 'Bạn mỉm cười chào rồi thong thả bước tiếp.';
  let coinDelta = 0;
  let staminaDelta = 0;
  let rumorAdded: RumorEntry | undefined;

  switch (event.kind) {
    case 'firefly_shrine': {
      if (choiceId === 'follow') {
        staminaDelta = 10;
        store.adjustStamina(staminaDelta, true);
        messageVi = `Ánh đom đóm lấp lánh dẫn lối về ${event.targetPos ? 'ngôi miếu cổ phía trước' : 'chốn linh thiêng'} (+10 thể lực).`;
        store.showToast({
          titleVi: 'Theo dấu đom đóm',
          messageVi,
          kind: 'discovery',
          durationMs: 4200,
        });
      }
      break;
    }

    case 'rain_shelter': {
      if (choiceId === 'accept') {
        staminaDelta = 45;
        store.adjustStamina(staminaDelta, true);
        messageVi = 'Bạn ghé trú mưa bên hiên nhà dân, uống chén nước ấm và hồi +45 thể lực!';
        store.showToast({
          titleVi: 'Trú mưa ấm lòng',
          messageVi,
          kind: 'info',
          durationMs: 3800,
        });
      }
      break;
    }

    case 'traveler_swap': {
      if (choiceId === 'swap_ingredient') {
        const giveId = SWAP_OFFER_INGREDIENTS.find(
          (id) => store.getIngredientCount(id) >= 1,
        );
        if (giveId) {
          const rewardPool = SWAP_REWARD_INGREDIENTS;
          const rewardId =
            rewardPool[Math.min(rewardPool.length - 1, Math.floor(rng() * rewardPool.length))];
          store.consumeIngredient(giveId, 1);
          store.addIngredient(rewardId, 1);
          messageVi = `Đổi 1 ${INGREDIENT_LABELS_VI[giveId]} lấy 1 ${INGREDIENT_LABELS_VI[rewardId]} tươi ngon!`;
        } else if (store.getSnapshot().coins >= 10) {
          coinDelta = -10;
          store.spendCoins(10, 'road_swap_herb');
          store.addIngredient('thao_duoc', 1);
          messageVi = 'Mua lại 1 Thảo dược núi tươi từ lữ khách (-10 xu).';
        } else {
          messageVi = 'Chưa đủ nguyên liệu hoặc xu để đổi, lữ khách hẹn gặp lại!';
        }
        store.showToast({
          titleVi: 'Trao đổi dọc đường',
          messageVi,
          kind: 'collectible',
          durationMs: 3600,
        });
      } else if (choiceId === 'swap_coins') {
        const giveId = SWAP_OFFER_INGREDIENTS.find(
          (id) => store.getIngredientCount(id) >= 1,
        );
        if (giveId) {
          store.consumeIngredient(giveId, 1);
          coinDelta = 22;
          store.addCoins(coinDelta, 'road_swap_coins');
          messageVi = `Nhượng lại 1 ${INGREDIENT_LABELS_VI[giveId]} và nhận +22 xu lộ phí!`;
        } else {
          messageVi = 'Bạn chưa có nguyên liệu địa phương để nhượng lại.';
        }
        store.showToast({
          titleVi: 'Đổi lấy lộ phí',
          messageVi,
          kind: 'info',
          durationMs: 3400,
        });
      }
      break;
    }

    case 'peddler_rumor': {
      if (choiceId === 'listen') {
        const rumor = buildTradeRumor(
          event.speakerNameVi ?? 'Bác Hàng Rong',
          undefined,
          rng,
          'road_rumor',
        );
        if (store.addRumor(rumor)) {
          rumorAdded = rumor;
        }
        messageVi = rumor.textVi;
        store.showToast({
          titleVi: 'Ghi chép tin đồn buôn xa',
          messageVi,
          kind: 'discovery',
          durationMs: 4200,
        });
      }
      break;
    }

    case 'lost_item': {
      if (choiceId === 'return') {
        coinDelta = 25;
        store.addCoins(coinDelta, 'road_lost_item');
        store.addNpcAffinity('tram_truong', 12);
        messageVi = 'Bạn trao trả kỷ vật bị đánh rơi. Người lữ khách cảm kích biếu +25 xu (+12 hảo cảm)!';
        store.showToast({
          titleVi: 'Trả lại kỷ vật',
          messageVi,
          kind: 'quest',
          durationMs: 4000,
        });
      }
      break;
    }
  }

  store.resolveRoadEvent(choiceId);
  store.recordRoadEventCompleted();

  return {
    ok: true,
    kind: event.kind,
    choiceId,
    messageVi,
    coinDelta,
    staminaDelta,
    rumorAdded,
    targetPos: event.targetPos ? { ...event.targetPos } : undefined,
  };
}

/**
 * Pure TypeScript road events controller (zero Three.js imports).
 * Rolls a contextual encounter every 90–180s of off-landmark travel.
 */
export class RoadEventsSystem {
  private readonly store: GameStateStore;
  private readonly rng: () => number;
  private travelTimer = 0;
  private nextIntervalSec: number;
  private eventSeq = 0;

  constructor(store: GameStateStore, rng: () => number = Math.random) {
    this.store = store;
    this.rng = rng;
    this.nextIntervalSec = this.rollNextInterval();
  }

  private rollNextInterval(): number {
    return (
      ROAD_EVENT_MIN_INTERVAL_SEC +
      this.rng() * (ROAD_EVENT_MAX_INTERVAL_SEC - ROAD_EVENT_MIN_INTERVAL_SEC)
    );
  }

  private pickContextualKind(): RoadEventKind {
    const snap = this.store.getSnapshot();
    const weather = snap.calendarWeather.weather;
    const phase = snap.time.phase;

    if ((weather === 'rain' || weather === 'flood') && this.rng() < 0.65) {
      return 'rain_shelter';
    }
    if (phase === 'night' && this.rng() < 0.65) {
      return 'firefly_shrine';
    }

    const pool: readonly RoadEventKind[] = [
      'traveler_swap',
      'peddler_rumor',
      'lost_item',
    ];
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(this.rng() * pool.length)));
    return pool[idx];
  }

  private buildEvent(kind: RoadEventKind): RoadEventState {
    this.eventSeq += 1;
    const snap = this.store.getSnapshot();
    const origin = snap.playerPos;
    const expiresAt = Date.now() + ROAD_EVENT_DURATION_MS;
    const id = `road_evt_${this.eventSeq}_${kind}`;

    switch (kind) {
      case 'firefly_shrine': {
        const shrine = findNearest(HIDDEN_SHRINE_TRAIL_TARGETS, origin);
        return {
          id,
          kind,
          titleVi: 'Đàn đom đóm dẫn lối',
          textVi: `Giữa màn đêm tĩnh mịch, một đàn đom đóm vàng dịu bay lượn hướng về phía ${shrine.labelVi}. Bạn có muốn đi theo ánh sáng ấy không?`,
          speakerNameVi: 'Đêm Thiên Lý',
          targetPos: { ...shrine.position },
          choices: [
            { id: 'follow', labelVi: `Theo dấu về ${shrine.labelVi} (+10 thể lực)` },
            { id: 'rest', labelVi: 'Đứng ngắm một lát rồi đi tiếp' },
          ],
          expiresAt,
        };
      }
      case 'rain_shelter': {
        const shelter = findNearest(SHELTER_POINTS, origin);
        return {
          id,
          kind,
          titleVi: 'Lời mời trú mưa',
          textVi: `Trời nặng hạt rồi! Một người dân gần đó vẫy tay mời bạn ghé ${shelter.labelVi} trú mưa và uống bát nước nóng cho lại sức.`,
          speakerNameVi: 'Người dân ven đường',
          targetPos: { ...shelter.position },
          choices: [
            { id: 'accept', labelVi: 'Ghé trú mưa (+45 thể lực)' },
            { id: 'decline', labelVi: 'Cảm ơn, tôi mặc áo tơi đi tiếp' },
          ],
          expiresAt,
        };
      }
      case 'traveler_swap':
        return {
          id,
          kind,
          titleVi: 'Gặp lữ khách trao đổi hàng',
          textVi:
            'Một người gánh hàng dừng chân bên gốc cây đa, mở lời muốn đổi nguyên liệu địa phương hoặc nhường vài gia vị quý từ phương xa.',
          speakerNameVi: 'Lữ khách ngược đường',
          choices: [
            { id: 'swap_ingredient', labelVi: 'Đổi nguyên liệu lấy gia vị/cá tươi' },
            { id: 'swap_coins', labelVi: 'Nhượng 1 nguyên liệu (+22 xu)' },
            { id: 'decline', labelVi: 'Chào rồi đi tiếp' },
          ],
          expiresAt,
        };
      case 'peddler_rumor':
        return {
          id,
          kind,
          titleVi: 'Tin đồn của bác hàng rong',
          textVi:
            'Bác hàng rong vừa từ bến sông lên, bảo biết rõ vùng nào đang trả giá cao cho đặc sản hôm nay. Nghe bác kể chuyện một lát chứ?',
          speakerNameVi: 'Bác Hàng Rong',
          choices: [
            { id: 'listen', labelVi: 'Lắng nghe & ghi vào Sổ Tay' },
            { id: 'decline', labelVi: 'Hẹn bác dịp khác nhé' },
          ],
          expiresAt,
        };
      case 'lost_item':
        return {
          id,
          kind,
          titleVi: 'Kỷ vật đánh rơi bên đường',
          textVi:
            'Bạn nhặt được chiếc túi vải thêu tay cạnh cột mốc đường cái — ngay phía trước có người thương khách đang loay hoay tìm kiếm.',
          speakerNameVi: 'Thương khách lỡ đường',
          choices: [
            { id: 'return', labelVi: 'Trao trả tận tay (+25 xu & hảo cảm)' },
            { id: 'keep_ignore', labelVi: 'Đặt gọn lên bệ đá cho dễ thấy' },
          ],
          expiresAt,
        };
    }
  }

  /**
   * Advances the road event timer when the player travels off-landmark.
   */
  update(dt: number, isNearLandmark: boolean): RoadEventState | null {
    const safeDt = Math.max(0, Math.min(1.0, Number.isFinite(dt) ? dt : 0));
    const snap = this.store.getSnapshot();

    if (snap.activeRoadEvent) {
      if (Date.now() >= snap.activeRoadEvent.expiresAt) {
        this.store.setActiveRoadEvent(null);
      }
      return null;
    }

    if (isNearLandmark || snap.activeModal !== 'none' || !snap.started) {
      return null;
    }

    this.travelTimer += safeDt;
    if (this.travelTimer >= this.nextIntervalSec) {
      this.travelTimer = 0;
      this.nextIntervalSec = this.rollNextInterval();
      return this.forceTrigger();
    }
    return null;
  }

  /**
   * Immediately triggers a road event (contextual if `kind` is omitted).
   * Handy for automated QA tests and manual verification.
   */
  forceTrigger(kind?: RoadEventKind): RoadEventState {
    const chosen = kind ?? this.pickContextualKind();
    const event = this.buildEvent(chosen);
    this.store.setActiveRoadEvent(event);
    return event;
  }

  resolveChoice(choiceId: string): RoadEventResolution | null {
    const event = this.store.getSnapshot().activeRoadEvent;
    if (!event) return null;
    return resolveRoadEventChoice(this.store, event, choiceId, this.rng);
  }

  dismiss(): void {
    this.store.setActiveRoadEvent(null);
  }

  getTimeUntilNextEvent(): number {
    return Math.max(0, this.nextIntervalSec - this.travelTimer);
  }

  reset(): void {
    this.travelTimer = 0;
    this.nextIntervalSec = this.rollNextInterval();
  }
}
