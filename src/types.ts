export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export type RegionZone = 'north' | 'central' | 'south' | 'mountain';

export type LandmarkId =
  // Miền Bắc (12)
  | 'lang_an_yen'
  | 'dinh_lang_co'
  | 'cau_da_reu'
  | 'ben_do_chieu'
  | 'cho_phien'
  | 'doi_lua_vang'
  | 'rung_truc_suong'
  | 'mieu_co_suong_mu'
  | 'thac_bac'
  | 'chua_co_dinh_may'
  | 'dai_vong_co'
  | 'lang_gom_bat_trang'
  // Miền Trung (8)
  | 'vuon_dao'
  | 'nha_ruong_co'
  | 'song_huong_ben_thuyen'
  | 'chua_cau_hoi_an'
  | 'thuong_cang_hoi_an'
  | 'quan_tro_dem_mua'
  | 'deo_may_hai_van'
  | 'thap_co_cham_pa'
  // Miền Nam & Duyên Hải (4)
  | 'cho_noi_mien_tay'
  | 'lang_nha_la'
  | 'tram_dich_nam_bo'
  | 'vinh_bien_ngoc';

export const ALL_LANDMARK_IDS: readonly LandmarkId[] = [
  // Miền Bắc (12)
  'lang_an_yen',
  'dinh_lang_co',
  'cau_da_reu',
  'ben_do_chieu',
  'cho_phien',
  'doi_lua_vang',
  'rung_truc_suong',
  'mieu_co_suong_mu',
  'thac_bac',
  'chua_co_dinh_may',
  'dai_vong_co',
  'lang_gom_bat_trang',
  // Miền Trung (8)
  'vuon_dao',
  'nha_ruong_co',
  'song_huong_ben_thuyen',
  'chua_cau_hoi_an',
  'thuong_cang_hoi_an',
  'quan_tro_dem_mua',
  'deo_may_hai_van',
  'thap_co_cham_pa',
  // Miền Nam & Duyên Hải (4)
  'cho_noi_mien_tay',
  'lang_nha_la',
  'tram_dich_nam_bo',
  'vinh_bien_ngoc',
] as const;

export interface LandmarkDef {
  id: LandmarkId;
  region: RegionZone;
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
  | 'cu_do'
  | 'ong_dia'
  | 'ba_chu_tro'
  | 'thuong_nhan_ha'
  | 'tram_truong';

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
  'ong_dia',
  'ba_chu_tro',
  'thuong_nhan_ha',
  'tram_truong',
] as const;

/** Flexible string identifier supporting 14 named story NPCs plus ambient regional villagers. */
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
  | 'artisan'
  | 'innkeeper'
  | 'spirit'
  | 'courier'
  | 'potter'
  | 'trader';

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
  isTraveler?: boolean;
  travelRoute?: LandmarkId[];
  // Expansion 3.5: Thổi Hồn
  favoriteDishes?: RecipeId[];
  likedGoods?: TradeGoodId[];
  isSick?: boolean;
  workPose?: 'row' | 'sell' | 'pound' | 'sweep' | 'pray' | 'tea';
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
  | 'q_blossom'
  | 'q_courier_letter'
  | 'q_mieu_co'
  | 'q_cho_noi'
  | 'q_tho_co_cham';

export const ALL_QUEST_IDS: readonly QuestId[] = [
  'q_tea',
  'q_wharf',
  'q_bell',
  'q_painter',
  'q_herbs',
  'q_conquer',
  'q_market',
  'q_blossom',
  'q_courier_letter',
  'q_mieu_co',
  'q_cho_noi',
  'q_tho_co_cham',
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
    | 'wishing_stone'
    | 'relic'
    | 'spirit_shrine'
    | 'trade'
    | 'cook'
    | 'dock'
    | 'fortune';
  position: Vec3;
  isTurnIn?: boolean;
  color?: string;
}

export type CameraViewMode = 'third_person' | 'first_person';

// ---------------------------------------------------------------------------
// Expansion 3.0: Thiên Lý Việt Nam domain types
// ---------------------------------------------------------------------------

export type VehicleMode = 'foot' | 'horse' | 'ox_cart' | 'sampan' | 'sailboat';

export const ALL_VEHICLE_MODES: readonly VehicleMode[] = [
  'foot',
  'horse',
  'ox_cart',
  'sampan',
  'sailboat',
] as const;

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export const ALL_SEASON_IDS: readonly SeasonId[] = [
  'spring',
  'summer',
  'autumn',
  'winter',
] as const;

export type WeatherKind = 'sunny' | 'rain' | 'flood' | 'harvest';

export const ALL_WEATHER_KINDS: readonly WeatherKind[] = [
  'sunny',
  'rain',
  'flood',
  'harvest',
] as const;

export type FestivalKind = 'none' | 'tet' | 'ram_thang_bay';

export const ALL_FESTIVAL_KINDS: readonly FestivalKind[] = [
  'none',
  'tet',
  'ram_thang_bay',
] as const;

export type RegionalMusicStyle =
  | 'auto'
  | 'dan_tranh_bac'
  | 'sao_truc_nui'
  | 'dan_nguyet_hue'
  | 'don_ca_nam';

export const ALL_MUSIC_STYLES: readonly RegionalMusicStyle[] = [
  'auto',
  'dan_tranh_bac',
  'sao_truc_nui',
  'dan_nguyet_hue',
  'don_ca_nam',
] as const;

export type TradeGoodId =
  | 'gom_bat_trang'
  | 'lua_van_phuc'
  | 'tra_thai_nguyen'
  | 'tram_huong'
  | 'nuoc_mam'
  | 'duong_phen'
  | 'vai_thieu'
  | 'thao_duoc_quy';

export const ALL_TRADE_GOOD_IDS: readonly TradeGoodId[] = [
  'gom_bat_trang',
  'lua_van_phuc',
  'tra_thai_nguyen',
  'tram_huong',
  'nuoc_mam',
  'duong_phen',
  'vai_thieu',
  'thao_duoc_quy',
] as const;

export type RecipeId =
  | 'com_nam'
  | 'com_lam'
  | 'ca_kho_to'
  | 'che_hat_sen'
  | 'nuoc_voi';

export const ALL_RECIPE_IDS: readonly RecipeId[] = [
  'com_nam',
  'com_lam',
  'ca_kho_to',
  'che_hat_sen',
  'nuoc_voi',
] as const;

export type GearId = 'ao_toi' | 'den_long_lon' | 'ong_tre' | 'the_bai';

export const ALL_GEAR_IDS: readonly GearId[] = [
  'ao_toi',
  'den_long_lon',
  'ong_tre',
  'the_bai',
] as const;

export type ActivityModalKind =
  | 'trade'
  | 'cook'
  | 'fortune'
  | 'dice'
  | 'bau_cua'
  | 'swing'
  | 'lantern_wish';

// ---------------------------------------------------------------------------
// Expansion 3.5: Thổi Hồn domain types
// ---------------------------------------------------------------------------

export type IngredientId =
  | 'hoa_sen'
  | 'thao_duoc'
  | 'chuong_gio'
  | 'go_khac'
  | 'ca'
  | 'duong_phen'
  | 'nuoc_mam'
  | 'tra_thai_nguyen';

export const ALL_INGREDIENT_IDS: readonly IngredientId[] = [
  'hoa_sen',
  'thao_duoc',
  'chuong_gio',
  'go_khac',
  'ca',
  'duong_phen',
  'nuoc_mam',
  'tra_thai_nguyen',
] as const;

export type BauCuaFace = 'bau' | 'cua' | 'tom' | 'ca' | 'ga' | 'nai';

export const ALL_BAU_CUA_FACES: readonly BauCuaFace[] = [
  'bau',
  'cua',
  'tom',
  'ca',
  'ga',
  'nai',
] as const;

export type AffinityTier = 1 | 2 | 3; // 0-32: Xa lạ (1), 33-65: Quen biết (2), 66+: Thân thiết (3)

export function getAffinityTier(score: number): AffinityTier {
  if (score >= 66) return 3;
  if (score >= 33) return 2;
  return 1;
}

export function getAffinityTierLabelVi(tier: AffinityTier): string {
  if (tier === 3) return 'Thân thiết';
  if (tier === 2) return 'Quen biết';
  return 'Xa lạ';
}

export interface RumorEntry {
  id: string;
  sourceNpcName: string;
  region: RegionZone;
  textVi: string;
  createdAt: number;
}

export interface SecretStoryEntry {
  id: string;
  npcId: NpcId;
  npcNameVi: string;
  titleVi: string;
  textVi: string;
  unlockedAt: number;
}

export type PlayerActionKind =
  | 'pick'
  | 'pray'
  | 'strike'
  | 'sketch'
  | 'pet'
  | 'cook'
  | 'fish_cast'
  | 'fish_reel'
  | 'wave'
  | 'scatter_rice';

export type FishingState =
  | 'idle'
  | 'casting'
  | 'waiting'
  | 'bite'
  | 'caught'
  | 'missed';

export type RoadEventKind =
  | 'firefly_shrine'
  | 'rain_shelter'
  | 'traveler_swap'
  | 'peddler_rumor'
  | 'lost_item';

export interface RoadEventChoice {
  id: string;
  labelVi: string;
}

export interface RoadEventState {
  id: string;
  kind: RoadEventKind;
  titleVi: string;
  textVi: string;
  speakerNameVi?: string;
  targetPos?: Vec3;
  choices: RoadEventChoice[];
  expiresAt: number;
}

export type QuestMarkerMode = 'tracked_only' | 'all' | 'off';

export const ALL_QUEST_MARKER_MODES: readonly QuestMarkerMode[] = [
  'tracked_only',
  'all',
  'off',
] as const;

export type StaminaBuffState = {
  labelVi: string;
  regenMultiplier: number;
  remainingSec: number;
} | null;

export interface FishingSpotDef {
  id: string;
  landmarkId: LandmarkId;
  labelVi: string;
  position: Vec3;
  waterTargetPos: Vec3;
  facingYaw: number;
  region: RegionZone;
}

export interface PerformanceStageDef {
  id: string;
  landmarkId: LandmarkId;
  labelVi: string;
  instrumentVi: string;
  musicStyle: RegionalMusicStyle;
  position: Vec3;
  facingYaw: number;
  region: RegionZone;
}

export interface ShelterPointDef {
  id: string;
  landmarkId: LandmarkId;
  region: RegionZone;
  labelVi: string;
  position: Vec3;
  interiorId?: string;
}

export interface PricedTradeGood {
  id: TradeGoodId;
  nameVi: string;
  originRegion: RegionZone;
  buyPrice: number; // FINAL charged price (incl. market day / the_bai / luck!)
  sellPrice: number; // FINAL payout price (incl. market day / the_bai / luck!)
  owned: number;
  descriptionVi: string;
  isRare?: boolean;
}

export interface CalendarWeatherState {
  lunarDay: number;
  lunarMonth: number;
  season: SeasonId;
  weather: WeatherKind;
  festival: FestivalKind;
  isMarketDay: boolean;
  floodActive: boolean;
  autoCycle: boolean;
  rainIntensity: number;
}

export interface FortuneSlip {
  id: string;
  number: number;
  titleVi: string;
  tier: 'dai_cat' | 'thuong_cat' | 'binh_an' | 'tieu_hung';
  verseVi: string;
  meaningVi: string;
  coinDelta: number;
  luckBonus: number;
}

export interface SketchEntry {
  landmarkId: LandmarkId;
  titleVi: string;
  sketchedAt: number;
  poemVi: string;
  sketchId?: string;
  hasImage?: boolean;
}

export interface CaDaoEntry {
  id: string;
  region: RegionZone;
  titleVi: string;
  linesVi: string;
}

export interface LanternWishEntry {
  text: string;
  createdAt: number;
}

export type DialogueAction =
  | { type: 'start_quest'; questId: QuestId }
  | { type: 'complete_quest'; questId: QuestId }
  | { type: 'set_var'; key: string; value: string | number | boolean }
  | { type: 'release_lantern' }
  | { type: 'rest_time'; targetHour: number }
  | { type: 'open_activity'; activity: ActivityModalKind }
  | { type: 'give_coins'; amount: number }
  | { type: 'unlock_vehicle'; mode: VehicleMode }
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
  | 'well'
  | 'cook'
  | 'trade'
  | 'fortune'
  | 'minigame_dice'
  | 'minigame_swing'
  | 'minigame_lantern'
  | 'sketch'
  | 'dock'
  | 'relic'
  | 'tea_table'
  | 'spirit_shrine'
  | 'pet_buffalo'
  | 'scatter_rice'
  | 'fishing_spot'
  | 'performance_stage'
  | 'remedy';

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
  | 'seat_rest'
  | 'horse_hoof'
  | 'oar_splash'
  | 'sail_wind'
  | 'rain_step'
  | 'coin_clink'
  | 'cook_sizzle'
  | 'dice_roll'
  | 'fortune_shake'
  | 'swing_whoosh'
  | 'sketch_pencil'
  | 'swim_splash'
  | 'fish_cast'
  | 'fish_bite'
  | 'fish_catch'
  | 'buffalo_moo'
  | 'chicken_cluck'
  | 'stork_flap'
  | 'fire_crackle'
  | 'sketch_done';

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
  | 'peach_orchard'
  | 'communal'
  | 'misty_shrine'
  | 'kiln'
  | 'heritage'
  | 'lantern_port'
  | 'inn'
  | 'mountain_pass'
  | 'cham_ruin'
  | 'floating_market'
  | 'delta_palm'
  | 'post_station'
  | 'coastal_bay'
  | 'beach';

export type SurfaceType = 'grass' | 'stone' | 'dirt' | 'wood' | 'shallow_water';

export interface CircleCollider {
  kind: 'circle';
  id: string;
  x: number;
  z: number;
  radius: number;
  tag?: string;
  jumpable?: boolean;
  maxY?: number;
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
  jumpable?: boolean;
  maxY?: number;
}

export type ColliderDef = CircleCollider | BoxCollider;

export interface WorldCollisionCircle {
  id: string;
  x: number;
  z: number;
  radius: number;
  label?: string;
  tag?: string;
  jumpable?: boolean;
  maxY?: number;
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
  quests: Partial<Record<QuestId, QuestProgress>>;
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

export interface SaveDataV3 {
  version: 3;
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
  // Expansion 3.0: Thiên Lý Việt Nam
  coins: number;
  stamina: number;
  vehicleMode: VehicleMode;
  unlockedVehicles: VehicleMode[];
  ownedGear: GearId[];
  inventoryGoods: Partial<Record<TradeGoodId, number>>;
  inventoryDishes: Partial<Record<RecipeId, number>>;
  sketchedLandmarks: LandmarkId[];
  collectedCaDaoIds: string[];
  lastFortuneSlipId: string | null;
  lastFortuneDay: number | null;
  lunarDay: number;
  lunarMonth: number;
  season: SeasonId;
  weather: WeatherKind;
  festival: FestivalKind;
  weatherAutoCycle: boolean;
  musicStyle: RegionalMusicStyle;
  wishesLaunched: LanternWishEntry[];
  minigamesPlayedCount: number;
  mealsCookedCount: number;
  tradesCompletedCount: number;
  dishesSharedCount: number;
  relicsFoundCount: number;
}

export interface SaveDataV4 extends Omit<SaveDataV3, 'version'> {
  version: 4;
  // Expansion 3.5: Thổi Hồn
  npcAffinity: Record<string, number>;
  unlockedSecretStories: SecretStoryEntry[];
  rumors: RumorEntry[];
  unlockedRecipes: RecipeId[];
  inventoryIngredients: Partial<Record<IngredientId, number>>;
  questMarkerMode: QuestMarkerMode;
  fishCaughtCount: number;
  petsGivenCount: number;
  remediesGivenCount: number;
  roadEventsCompletedCount: number;
  rareItemsBought: string[];
  sketchedIds: string[];
}

export type SaveData = SaveDataV4;

export interface ToastEvent {
  id: string;
  titleVi: string;
  messageVi?: string;
  kind: 'info' | 'discovery' | 'quest' | 'collectible' | 'save';
  durationMs?: number;
}

export type ModalKind =
  | 'none'
  | 'dialogue'
  | 'map'
  | 'journal'
  | 'pause'
  | 'photo'
  | 'activity';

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
  currentZone: RegionZone;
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
  activeActivity: ActivityModalKind | null;
  activeDialogue: DialogueViewState | null;
  nearestInteractable: InteractableTarget | null;
  photosTaken: number;
  playTimeSec: number;
  npcChatsWitnessed: number;
  lanternsReleasedCount: number;
  cameraMode: CameraViewMode;
  isSitting: boolean;
  isSwimming: boolean;
  isSheltered: boolean;
  effectiveWaterLevel: number;
  incenseLitCount: number;
  drumsPlayedCount: number;
  wishesMadeCount: number;
  poemsReadCount: number;
  seatsRestedCount: number;
  guideMarkersCount?: number;
  // Expansion 3.0 state
  coins: number;
  stamina: number;
  vehicleMode: VehicleMode;
  unlockedVehicles: VehicleMode[];
  ownedGear: GearId[];
  inventoryGoods: Partial<Record<TradeGoodId, number>>;
  inventoryDishes: Partial<Record<RecipeId, number>>;
  sketchedLandmarks: LandmarkId[];
  collectedCaDaoIds: string[];
  lastFortuneSlipId: string | null;
  lastFortuneDay: number | null;
  lunarDay: number;
  lunarMonth: number;
  season: SeasonId;
  weather: WeatherKind;
  festival: FestivalKind;
  weatherAutoCycle: boolean;
  calendarWeather: CalendarWeatherState;
  musicStyle: RegionalMusicStyle;
  wishesLaunched: LanternWishEntry[];
  minigamesPlayedCount: number;
  mealsCookedCount: number;
  tradesCompletedCount: number;
  dishesSharedCount: number;
  relicsFoundCount: number;
  // Expansion 3.5: Thổi Hồn state
  npcAffinity: Record<string, number>;
  unlockedSecretStories: SecretStoryEntry[];
  rumors: RumorEntry[];
  unlockedRecipes: RecipeId[];
  inventoryIngredients: Partial<Record<IngredientId, number>>;
  questMarkerMode: QuestMarkerMode;
  fishCaughtCount: number;
  petsGivenCount: number;
  remediesGivenCount: number;
  roadEventsCompletedCount: number;
  rareItemsBought: string[];
  sketchedIds: string[];
  hudHidden: boolean;
  musicMomentsEnabled: boolean;
  activeActionAnim: PlayerActionKind | null;
  fishingState: FishingState;
  activeRoadEvent: RoadEventState | null;
  staminaBuff: StaminaBuffState;
  isMarketMerchantActive: boolean;
  trackedQuestId: QuestId | null;
}
