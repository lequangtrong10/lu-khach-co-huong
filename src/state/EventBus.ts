import type {
  ActivityModalKind,
  AffinityTier,
  AudioCueName,
  AudioSettings,
  CalendarWeatherState,
  CameraViewMode,
  CollectibleKind,
  DialogueViewState,
  FishingState,
  FortuneSlip,
  GameStateSnapshot,
  GearId,
  LandmarkId,
  ModalKind,
  NpcBubbleEvent,
  NpcId,
  PlayerActionKind,
  QuestId,
  QuestProgress,
  QuestStatus,
  RecipeId,
  RegionalMusicStyle,
  RoadEventState,
  TimeOfDayState,
  ToastEvent,
  TradeGoodId,
  Vec3,
  VehicleMode,
} from '../types';

export interface GameEventMap {
  'state:changed': { snapshot: GameStateSnapshot };
  'toast:show': ToastEvent;
  'npc:bubble:show': NpcBubbleEvent;
  'npc:bubble:hide': { npcId: NpcId };
  'dialogue:open': DialogueViewState;
  'dialogue:update': DialogueViewState;
  'dialogue:close': { npcId: NpcId | null };
  'modal:changed': { modal: ModalKind; previous: ModalKind };
  'activity:changed': {
    activity: ActivityModalKind | null;
    previous: ActivityModalKind | null;
  };
  'world:bell_rung': { count: number; position: Vec3 };
  'world:beacon_lit': { position: Vec3 };
  'world:sky_lantern_released': { position: Vec3; totalCount: number };
  'world:wharf_lantern_lit': { lanternId: string; totalLit: number };
  'world:incense_lit': { count: number; position: Vec3 };
  'world:drum_played': { count: number; position: Vec3 };
  'world:wish_made': { count: number; position: Vec3 };
  'world:poem_read': { count: number; position: Vec3 };
  'landmark:discovered': { landmarkId: LandmarkId; totalDiscovered: number };
  'quest:updated': { questId: QuestId; status: QuestStatus; progress: QuestProgress };
  'collectible:picked': { id: string; kind: CollectibleKind; totalCollected: number };
  'audio:cue': { cue: AudioCueName; volume?: number; position?: Vec3 };
  'audio:settings_changed': { settings: AudioSettings };
  'music:style_changed': { style: RegionalMusicStyle };
  'time:changed': TimeOfDayState;
  'calendar:changed': CalendarWeatherState;
  'camera:mode_changed': { mode: CameraViewMode };
  'player:sitting_changed': { isSitting: boolean; seatId?: string };
  'player:swimming_changed': { isSwimming: boolean };
  'player:shelter_changed': { isSheltered: boolean; interiorId: string | null };
  'player:stamina_changed': { stamina: number };
  'player:rested': { previousHour: number; newHour: number; benchId?: string };
  'player:teleport': { landmarkId: LandmarkId; position: Vec3; yaw?: number };
  'vehicle:changed': { mode: VehicleMode; previous: VehicleMode };
  'vehicle:unlocked': { mode: VehicleMode };
  'economy:coins_changed': { coins: number; delta: number; reason?: string };
  'economy:trade_completed': {
    goodId: TradeGoodId;
    action: 'buy' | 'sell';
    quantity: number;
    totalCoins: number;
  };
  'economy:gear_acquired': { gearId: GearId };
  'cooking:meal_cooked': { recipeId: RecipeId; totalCooked: number };
  'cooking:dish_consumed': { recipeId: RecipeId; staminaRestored: number };
  'cooking:dish_shared': { recipeId: RecipeId; totalShared: number };
  'fortune:drawn': { slip: FortuneSlip; lunarDay: number };
  'sketch:completed': { landmarkId: LandmarkId; totalSketches: number };
  'cadao:collected': { id: string; totalCollected: number };
  'lantern_wish:launched': { text: string; totalWishes: number; position?: Vec3 };
  'minigame:completed': {
    kind: 'dice' | 'swing' | 'lantern';
    won: boolean;
    coinDelta: number;
    totalPlayed: number;
  };
  'relic:found': { count: number; position?: Vec3 };
  'save:status': {
    action: 'save' | 'load' | 'reset';
    ok: boolean;
    source?: 'primary' | 'backup' | 'import' | 'none';
    messageVi: string;
  };
  'photo:taken': { totalPhotos: number };
  // Expansion 3.5: Thổi Hồn events
  'player:action_anim': { kind: PlayerActionKind; durationSec: number };
  'wildlife:startled': { kind: 'chicken' | 'duck' | 'stork'; pos: Vec3 };
  'road_event:shown': { event: RoadEventState };
  'road_event:resolved': { eventId: string; choiceId: string };
  'road_event:cleared': void;
  'npc:affinity_changed': { npcId: NpcId; score: number; tier: AffinityTier; delta: number };
  'sketch:captured': { sketchId: string; landmarkId: LandmarkId; titleVi: string };
  'fishing:state_changed': { state: FishingState; messageVi?: string };
  'music:moment': {
    reason: 'discovery' | 'sit' | 'dusk_dawn' | 'elevation' | 'performance' | 'sketch';
    style?: RegionalMusicStyle;
  };
  'hud:visibility_changed': { hidden: boolean };
  'quest:tracked_changed': { questId: QuestId | null };
}

export type EventHandler<TPayload> = (payload: TPayload) => void;

export class EventBus<TEvents extends object = GameEventMap> {
  private listeners = new Map<keyof TEvents, Set<EventHandler<unknown>>>();

  on<K extends keyof TEvents>(event: K, handler: EventHandler<TEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<unknown>);
    return () => {
      this.off(event, handler);
    };
  }

  off<K extends keyof TEvents>(event: K, handler: EventHandler<TEvents[K]>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as EventHandler<unknown>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends keyof TEvents>(
    ...args: TEvents[K] extends void
      ? [event: K, payload?: void]
      : [event: K, payload: TEvents[K]]
  ): void {
    const [event, payload] = args;
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    const snapshot = Array.from(set);
    for (const handler of snapshot) {
      (handler as EventHandler<TEvents[K]>)(payload as TEvents[K]);
    }
  }

  clear(event?: keyof TEvents): void {
    if (event !== undefined) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }
}

export type GameEventBus = EventBus<GameEventMap>;

export const eventBus: GameEventBus = new EventBus<GameEventMap>();
