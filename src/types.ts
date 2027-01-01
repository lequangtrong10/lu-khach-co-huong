export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export type LandmarkId =
  | 'lang_an_yen'
  | 'cau_da_reu'
  | 'ben_do_chieu'
  | 'doi_lua_vang'
  | 'rung_truc_suong'
  | 'chua_co_dinh_may'
  | 'dai_vong_co'
  | 'cho_phien'
  | 'thac_bac'
  | 'vuon_dao';

export const ALL_LANDMARK_IDS: readonly LandmarkId[] = [
  'lang_an_yen',
  'cau_da_reu',
  'ben_do_chieu',
  'doi_lua_vang',
  'rung_truc_suong',
  'chua_co_dinh_may',
  'dai_vong_co',
  'cho_phien',
  'thac_bac',
  'vuon_dao',
] as const;

export interface LandmarkDef {
  id: LandmarkId;
  nameVi: string;
  subtitleVi: string;
  descriptionVi: string;
  position: Vec3;
  radius: number;
  waystonePos: Vec3;
  accentColor: string;
}

export type StoryNpcId =
  | 'bac_nam'
  | 'co_may'
  | 'chu_ba'
  | 'be_lua'
  | 'ong_hai'
  | 'ba_tu'
  | 'tieu_su'
  | 'minh_khoi'
  | 'co_dao'
  | 'cu_do';

export const STORY_NPC_IDS: readonly StoryNpcId[] = [
  'bac_nam',
  'co_may',
  'chu_ba',
  'be_lua',
  'ong_hai',
  'ba_tu',
  'tieu_su',
  'minh_khoi',
  'co_dao',
  'cu_do',
] as const;

/** Flexible string identifier supporting 10 named story NPCs plus ambient regional villagers. */
export type NpcId = string;

export const ALL_NPC_IDS: readonly StoryNpcId[] = STORY_NPC_IDS;

export type NpcRole =
  | 'tea_master'
  | 'weaver'
  | 'boatman'
  | 'child'
  | 'elder'
  | 'herbalist'
  | 'monk'
  | 'painter'
  | 'merchant'
  | 'scholar'
  | 'farmer'
  | 'monk_novice'
  | 'villager'
  | 'fisher'
  | 'pilgrim'
  | 'musician'
  | 'artisan';

export type NpcBehaviorState =
  | 'idle'
  | 'patrol'
  | 'seek_chat'
  | 'talking'
  | 'talking_player'
  | 'wave';

export interface NpcDef {
  id: NpcId;
  nameVi: string;
  titleVi: string;
  role: NpcRole;
  homeLandmark: LandmarkId;
  homePos: Vec3;
  patrolPoints: Vec3[];
  primaryColor: string;
  secondaryColor: string;
  hatStyle: 'non_la' | 'khan_dong' | 'none' | 'monk_shaved' | 'beret';
  greetingVi: string;
  walkSpeed: number;
  socialAffinity: NpcId[];
  regionIndex?: number;
  isStoryNpc?: boolean;
  patrolRadius?: number;
}

export interface NpcRuntimeSnapshot {
  id: NpcId;
  nameVi: string;
  titleVi: string;
  state: NpcBehaviorState;
  position: Vec3;
  yaw: number;
  chatPartnerId: NpcId | null;
  currentBubbleText: string | null;
}

export interface NpcBubbleEvent {
  npcId: NpcId;
  speakerName: string;
  text: string;
  worldPos: Vec3;
  duration: number;
  remaining: number;
  pairId: string;
  turnIndex: number;
  totalTurns: number;
}

export type CollectibleKind = 'hoa_sen' | 'thao_duoc' | 'chuong_gio' | 'go_khac';

export interface CollectibleDef {
  id: string;
  kind: CollectibleKind;
  nameVi: string;
  position: Vec3;
  landmarkId: LandmarkId;
}

export type QuestId =
  | 'q_tea'
  | 'q_wharf'
  | 'q_bell'
  | 'q_painter'
  | 'q_herbs'
  | 'q_conquer'
  | 'q_market'
  | 'q_blossom';

export const ALL_QUEST_IDS: readonly QuestId[] = [
  'q_tea',
  'q_wharf',
  'q_bell',
  'q_painter',
  'q_herbs',
  'q_conquer',
  'q_market',
  'q_blossom',
] as const;

export type QuestStatus = 'available' | 'active' | 'ready' | 'completed';

export interface QuestObjective {
  id: string;
  descriptionVi: string;
  current: number;
  target: number;
  done: boolean;
}

export interface QuestDef {
  id: QuestId;
  titleVi: string;
  giverNpcId: NpcId;
  landmarkId: LandmarkId;
  summaryVi: string;
  rewardTextVi: string;
  objectives: Array<{
    id: string;
    descriptionVi: string;
    target: number;
  }>;
}

export interface QuestProgress {
  id: QuestId;
  status: QuestStatus;
  objectives: QuestObjective[];
  startedAt?: number;
  completedAt?: number;
}

export interface QuestGuideMarker {
  id: string;
  questId: QuestId;
  labelVi: string;
  subLabelVi?: string;
  kind:
    | 'collectible'
    | 'npc'
    | 'landmark'
    | 'wharf_lantern'
    | 'bell'
    | 'beacon'
    | 'drum'
    | 'poem_stele'
    | 'incense'
    | 'wishing_stone';
  position: Vec3;
  isTurnIn?: boolean;
  color?: string;
}

export type CameraViewMode = 'third_person' | 'first_person';

export type DialogueAction =
  | { type: 'start_quest'; questId: QuestId }
  | { type: 'complete_quest'; questId: QuestId }
  | { type: 'set_var'; key: string; value: string | number | boolean }
  | { type: 'release_lantern' }
  | { type: 'rest_time'; targetHour: number }
  | { type: 'none' };

export interface DialogueChoice {
  id: string;
  textVi: string;
  nextNodeId: string | null;
  condition?: (
    vars: Record<string, string | number | boolean>,
    snapshot: GameStateSnapshot,
  ) => boolean;
  onSelectAction?: DialogueAction;
}

export interface DialogueNode {
  id: string;
  speakerNameVi: string;
  speakerTitleVi?: string;
  textVi: string;
  choices: DialogueChoice[];
}

export interface DialogueGraph {
  npcId: NpcId;
  entryNodeId:
    | string
    | ((
        vars: Record<string, string | number | boolean>,
        snapshot: GameStateSnapshot,
      ) => string);
  nodes: Record<string, DialogueNode>;
}

export interface DialogueViewState {
  npcId: NpcId;
  speakerNameVi: string;
  speakerTitleVi: string;
  nodeId: string;
  textVi: string;
  choices: Array<{
    id: string;
    textVi: string;
    nextNodeId: string | null;
  }>;
}

export type InteractableKind =
  | 'npc'
  | 'waystone'
  | 'collectible'
  | 'bell'
  | 'beacon'
  | 'wharf_lantern'
  | 'rest_bench'
  | 'seat'
  | 'incense'
  | 'drum'
  | 'wishing_stone'
  | 'poem_stele'
  | 'well';

export interface InteractableTarget {
  id: string;
  kind: InteractableKind;
  labelVi: string;
  subLabelVi: string;
  position: Vec3;
  distance: number;
}

export interface SeatSpotDef {
  id: string;
  labelVi: string;
  subLabelVi?: string;
  position: Vec3;
  facingYaw: number;
  landmarkId: LandmarkId;
  interior?: boolean;
  seatType: 'cushion' | 'bench' | 'mat';
}

export interface AudioSettings {
  master: number;
  music: number;
  ambience: number;
  sfx: number;
  ui: number;
  muted: boolean;
}

export type AudioCueName =
  | 'footstep_grass'
  | 'footstep_stone'
  | 'footstep_dirt'
  | 'footstep_wood'
  | 'footstep_water'
  | 'chime_collect'
  | 'bell_toll'
  | 'lantern_light'
  | 'beacon_ignite'
  | 'discovery_fanfare'
  | 'quest_accept'
  | 'quest_complete'
  | 'ui_click'
  | 'ui_open'
  | 'ui_close'
  | 'npc_greet'
  | 'camera_shutter'
  | 'rest_chime'
  | 'drum_beat'
  | 'water_splash'
  | 'wish_chime'
  | 'incense_chime'
  | 'seat_rest';

export type TimeOfDayPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface TimeOfDayState {
  hour: number;
  phase: TimeOfDayPhase;
  paused: boolean;
}

export type BiomeId =
  | 'village'
  | 'river'
  | 'rice_terrace'
  | 'bamboo'
  | 'temple'
  | 'summit'
  | 'meadow'
  | 'mountain'
  | 'market'
  | 'waterfall'
  | 'peach_orchard';

export type SurfaceType = 'grass' | 'stone' | 'dirt' | 'wood' | 'shallow_water';

export interface CircleCollider {
  kind: 'circle';
  id: string;
  x: number;
  z: number;
  radius: number;
  tag?: string;
}

export interface BoxCollider {
  kind: 'box';
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  yaw?: number;
  tag?: string;
}

export type ColliderDef = CircleCollider | BoxCollider;

export interface WorldCollisionCircle {
  id: string;
  x: number;
  z: number;
  radius: number;
  label?: string;
  tag?: string;
}

export interface SaveDataV1 {
  version: 1;
  savedAt: string;
  playerPos: Vec3;
  playerYaw: number;
  hour: number;
  discoveredLandmarks: LandmarkId[];
  collectedIds: string[];
  litLanternIds: string[];
  bellRungCount: number;
  beaconLit: boolean;
  quests: Partial<Record<QuestId, QuestProgress>>;
  dialogueVars: Record<string, string | number | boolean>;
  audio: AudioSettings;
  photosTaken: number;
  playTimeSec: number;
  npcChatsWitnessed: number;
}

export interface SaveDataV2 {
  version: 2;
  savedAt: string;
  playerPos: Vec3;
  playerYaw: number;
  hour: number;
  discoveredLandmarks: LandmarkId[];
  collectedIds: string[];
  litLanternIds: string[];
  bellRungCount: number;
  beaconLit: boolean;
  quests: Record<QuestId, QuestProgress>;
  dialogueVars: Record<string, string | number | boolean>;
  audio: AudioSettings;
  photosTaken: number;
  playTimeSec: number;
  npcChatsWitnessed: number;
  cameraMode: CameraViewMode;
  incenseLitCount: number;
  drumsPlayedCount: number;
  wishesMadeCount: number;
  poemsReadCount: number;
  seatsRestedCount: number;
}

export type SaveData = SaveDataV2;

export interface ToastEvent {
  id: string;
  titleVi: string;
  messageVi?: string;
  kind: 'info' | 'discovery' | 'quest' | 'collectible' | 'save';
  durationMs?: number;
}

export type ModalKind = 'none' | 'dialogue' | 'map' | 'journal' | 'pause' | 'photo';

export interface WorldMapMarker {
  id: string;
  kind: 'landmark' | 'npc' | 'player' | 'quest' | 'collectible';
  labelVi: string;
  x: number;
  z: number;
  discovered?: boolean;
  accentColor?: string;
}

export interface GameStateSnapshot {
  started: boolean;
  playerPos: Vec3;
  playerYaw: number;
  currentLandmark: LandmarkId | null;
  time: TimeOfDayState;
  discoveredLandmarks: LandmarkId[];
  collectedIds: string[];
  litLanternIds: string[];
  bellRungCount: number;
  beaconLit: boolean;
  quests: Record<QuestId, QuestProgress>;
  dialogueVars: Record<string, string | number | boolean>;
  audio: AudioSettings;
  activeModal: ModalKind;
  activeDialogue: DialogueViewState | null;
  nearestInteractable: InteractableTarget | null;
  photosTaken: number;
  playTimeSec: number;
  npcChatsWitnessed: number;
  lanternsReleasedCount: number;
  cameraMode: CameraViewMode;
  isSitting: boolean;
  incenseLitCount: number;
  drumsPlayedCount: number;
  wishesMadeCount: number;
  poemsReadCount: number;
  seatsRestedCount: number;
  guideMarkersCount?: number;
}
