import {
  ALL_LANDMARK_IDS,
  ALL_QUEST_IDS,
  type AudioSettings,
  type CameraViewMode,
  type CollectibleKind,
  type DialogueViewState,
  type GameStateSnapshot,
  type InteractableTarget,
  type LandmarkId,
  type ModalKind,
  type QuestDef,
  type QuestId,
  type QuestObjective,
  type QuestProgress,
  type QuestStatus,
  type SaveDataV2,
  type TimeOfDayPhase,
  type TimeOfDayState,
  type ToastEvent,
  type Vec3,
} from '../types';
import { getGroundedPos, getLandmarkById } from '../world/TerrainHeight';
import { eventBus, type GameEventBus } from './EventBus';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: 0.85,
  music: 0.65,
  ambience: 0.75,
  sfx: 0.85,
  ui: 0.8,
  muted: false,
};

export const INITIAL_PLAYER_SPAWN: Vec3 = getGroundedPos(0, 11);
export const INITIAL_PLAYER_YAW = Math.PI; // Facing -Z toward Làng An Yên square
export const INITIAL_HOUR = 9.0;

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

  constructor(bus: GameEventBus = eventBus) {
    this.bus = bus;
  }

  getEventBus(): GameEventBus {
    return this.bus;
  }

  getSnapshot(): GameStateSnapshot {
    return {
      started: this.started,
      playerPos: { ...this.playerPos },
      playerYaw: this.playerYaw,
      currentLandmark: this.currentLandmark,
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
      incenseLitCount: this.incenseLitCount,
      drumsPlayedCount: this.drumsPlayedCount,
      wishesMadeCount: this.wishesMadeCount,
      poemsReadCount: this.poemsReadCount,
      seatsRestedCount: this.seatsRestedCount,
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
      messageVi: 'Hơi nước mát lành mang điều ước bay khắp thung lũng.',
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
    if (!wasSitting) {
      this.bus.emit('player:sitting_changed', { isSitting: true, seatId });
    }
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
      messageVi: 'Ánh lửa thiêng soi rọi khắp thung lũng cố hương.',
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
    const normalized = normalizeHour(this.time.hour + deltaHours);
    const phase = getTimePhase(normalized);
    this.time = { ...this.time, hour: normalized, phase };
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
    this.bus.emit('time:changed', { ...this.time });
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

  toSaveData(): SaveDataV2 {
    return {
      version: 2,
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
    };
  }

  applySaveData(data: SaveDataV2): void {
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
    this.incenseLitCount = data.incenseLitCount ?? 0;
    this.drumsPlayedCount = data.drumsPlayedCount ?? 0;
    this.wishesMadeCount = data.wishesMadeCount ?? 0;
    this.poemsReadCount = data.poemsReadCount ?? 0;
    this.seatsRestedCount = data.seatsRestedCount ?? 0;
    this.activeDialogue = null;
    this.activeModal = 'none';

    this.bus.emit('audio:settings_changed', { settings: { ...this.audio } });
    this.bus.emit('time:changed', { ...this.time });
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
    this.activeDialogue = null;
    this.nearestInteractable = null;
    this.photosTaken = 0;
    this.playTimeSec = 0;
    this.npcChatsWitnessed = 0;
    this.lanternsReleasedCount = 0;
    this.cameraMode = 'third_person';
    this.isSitting = false;
    this.incenseLitCount = 0;
    this.drumsPlayedCount = 0;
    this.wishesMadeCount = 0;
    this.poemsReadCount = 0;
    this.seatsRestedCount = 0;

    this.bus.emit('time:changed', { ...this.time });
    this.bus.emit('camera:mode_changed', { mode: this.cameraMode });
    this.emitStateChanged();
  }
}

export const gameState = new GameStateStore(eventBus);
