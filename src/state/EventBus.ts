import type {
  AudioCueName,
  AudioSettings,
  CameraViewMode,
  CollectibleKind,
  DialogueViewState,
  GameStateSnapshot,
  LandmarkId,
  ModalKind,
  NpcBubbleEvent,
  NpcId,
  QuestId,
  QuestProgress,
  QuestStatus,
  TimeOfDayState,
  ToastEvent,
  Vec3,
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
  'time:changed': TimeOfDayState;
  'camera:mode_changed': { mode: CameraViewMode };
  'player:sitting_changed': { isSitting: boolean; seatId?: string };
  'player:rested': { previousHour: number; newHour: number; benchId?: string };
  'player:teleport': { landmarkId: LandmarkId; position: Vec3; yaw?: number };
  'save:status': {
    action: 'save' | 'load' | 'reset';
    ok: boolean;
    source?: 'primary' | 'backup' | 'import' | 'none';
    messageVi: string;
  };
  'photo:taken': { totalPhotos: number };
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

  emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    const snapshot = Array.from(set);
    for (const handler of snapshot) {
      (handler as EventHandler<TEvents[K]>)(payload);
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
