import { describe, expect, it } from 'vitest';
import {
  BAU_CUA_FACES,
  CA_DAO_LIST,
  FORTUNE_SLIPS,
  GEAR_ITEMS,
  MUSIC_TRACKS,
  NPC_SECRET_STORIES,
  RARE_MARKET_ITEMS,
  RECIPES,
  TRADE_GOODS,
} from '../src/data/culture';
import { DIALOGUE_GRAPHS, getDialogueGraphForNpc } from '../src/data/dialogues';
import { CHATTER_SCRIPTS } from '../src/data/npcChatter';
import { NPCS, STORY_NPCS_LIST, TRAVELER_NPCS_LIST } from '../src/data/npcs';
import { QUESTS } from '../src/data/quests';
import { NpcSocialBrain } from '../src/entities/NpcManager';
import { EventBus, type GameEventMap } from '../src/state/EventBus';
import {
  GameStateStore,
  INITIAL_PLAYER_SPAWN,
  STARTER_COINS,
  STARTER_INGREDIENTS,
} from '../src/state/GameState';
import {
  CURRENT_SAVE_VERSION,
  SAVE_BACKUP_KEY,
  SAVE_STORAGE_KEY,
  SaveSystem,
  validateAndMigrateSave,
  type KeyValueStorage,
} from '../src/state/SaveSystem';
import {
  advanceCalendarDay,
  createInitialCalendarState,
  isLunarMarketDay,
  setManualWeather,
} from '../src/systems/CalendarWeather';
import {
  DialogueRunner,
  evaluateConditionExpression,
  validateDialogueGraphs,
} from '../src/systems/DialogueRunner';
import { FishingController } from '../src/systems/Fishing';
import {
  buyGear,
  buyGood,
  buyRareMarketItem,
  buyVehicle,
  canCookRecipe,
  cookRecipe,
  drawFortuneSlip,
  eatDish,
  evaluateSwingTiming,
  getBuyPrice,
  getSellPrice,
  giveRemedyToNpc,
  isNpcHealed,
  launchLanternWish,
  performSketch,
  rollBauCua,
  rollDiceGame,
  sellGood,
  shareDishWithNpc,
} from '../src/systems/LifestyleSystems';
import { QuestSystem } from '../src/systems/QuestSystem';
import { RoadEventsSystem } from '../src/systems/RoadEvents';
import {
  ALL_LANDMARK_IDS,
  ALL_QUEST_IDS,
  STORY_NPC_IDS,
  getAffinityTier,
  getAffinityTierLabelVi,
  type DialogueGraph,
  type NpcBubbleEvent,
  type PricedTradeGood,
  type RoadEventKind,
  type SaveDataV1,
  type SaveDataV2,
  type SaveDataV3,
} from '../src/types';
import { CollisionWorld } from '../src/world/CollisionWorld';
import {
  BEACON_POSITION,
  BELL_POSITION,
  BRIDGES,
  BRIDGE_SPEC,
  COAST_PIER_SPEC,
  COAST_START_Z,
  COLLECTIBLES,
  DRUM_POSITION,
  FISHING_SPOTS,
  FLOOD_WATER_RISE,
  FORDS,
  HIDDEN_SHRINE_TRAIL_TARGETS,
  INCENSE_POSITION,
  INTERIOR_BUILDINGS,
  LANDMARKS,
  MARKET_MERCHANT_POS,
  NIGHT_HOME_POINTS,
  PERFORMANCE_STAGES,
  PLAYABLE_HALF_SIZE,
  POEM_STELE_POSITION,
  RELIC_POSITION,
  ROADS,
  SEAT_SPOTS,
  SHELTER_POINTS,
  SKETCH_SPOTS,
  STATIC_BOX_COLLIDERS,
  STATIC_COLLIDERS,
  WATERFALL_SPEC,
  WATER_LEVEL,
  WHARF_LANTERN_POSITIONS,
  WHARF_SPEC,
  WISHING_STONE_POSITION,
  WORLD_HALF_SIZE,
  buildStaticBaseColliders,
  getBridgeDeckHeight,
  getEffectiveWaterLevel,
  getInteriorAt,
  getNightHomeForLandmark,
  getRegionZone,
  getRiverCenterX,
  getRiverDistance,
  getRoadDistance,
  getShelterForLandmark,
  getSurfaceType,
  getTerrainHeight,
  getWalkableHeight,
  isInWaterfallPool,
} from '../src/world/TerrainHeight';

function createMemoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => (data.has(key) ? (data.get(key) ?? null) : null),
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('CollisionWorld spatial hash, OBB pushout, raycast & jumpable low_parapet skip', () => {
  it('pushes circles out of circles/OBBs, skips low_parapet when ignoreTags passed, and keeps solid walls blocking', () => {
    const world = new CollisionWorld(8);
    world.addCircle('tree_a', 10, 10, 2.0, 'tree');
    world.addBox('wall_rot', 25, 0, 3.0, 0.5, Math.PI / 4, 'wall');
    world.addBox('corner_h', -10, 0, 4.0, 0.5, 0, 'wall');
    world.addBox('corner_v', -14, -4, 0.5, 4.0, 0, 'wall');
    world.addBox('bridge_curb', 40, 0, 6.0, 0.22, 0, 'low_parapet', {
      jumpable: true,
      maxY: 4.5,
    });
    expect(world.getCount()).toBe(5);

    // Circle pushout
    const cRes = world.resolveCircleMove(11.4, 10, 0.48);
    expect(cRes.collided).toBe(true);
    expect(cRes.hitIds).toContain('tree_a');
    expect(Math.hypot(cRes.x - 10, cRes.z - 10)).toBeGreaterThanOrEqual(2.479);

    // Rotated OBB pushout
    const bRes = world.resolveCircleMove(25.1, 0.1, 0.48);
    expect(bRes.collided).toBe(true);
    expect(bRes.hitIds).toContain('wall_rot');
    expect(world.isPointBlocked(bRes.x, bRes.z, 0.47)).toBe(false);

    // Corner sliding never traps player inside either wall
    const cornerRes = world.resolveCircleMove(-13.4, -0.4, 0.48, 6);
    expect(cornerRes.collided).toBe(true);
    expect(world.isPointBlocked(cornerRes.x, cornerRes.z, 0.47)).toBe(false);

    // Normal walk hits low_parapet curb; jumping with ignoreTags skips it cleanly!
    const curbNormal = world.resolveCircleMove(40, 0.2, 0.48);
    expect(curbNormal.collided).toBe(true);
    expect(curbNormal.hitIds).toContain('bridge_curb');

    const curbJump = world.resolveCircleMove(40, 0.2, 0.48, 4, new Set(['low_parapet']));
    expect(curbJump.collided).toBe(false);
    expect(curbJump.hitIds).toEqual([]);

    // Solid OBB wall still blocks even when ignoring low_parapet!
    const solidStillBlocks = world.resolveCircleMove(
      25.1,
      0.1,
      0.48,
      4,
      new Set(['low_parapet']),
    );
    expect(solidStillBlocks.collided).toBe(true);
    expect(solidStillBlocks.hitIds).toContain('wall_rot');
  });

  it('raycastSegment hits circles and rotated OBBs accurately and honors ignoreTags', () => {
    const world = new CollisionWorld(8);
    world.addCircle('pillar', 10, 0, 1.5, 'prop');
    world.addBox('screen_wall', 20, 0, 0.5, 3.0, Math.PI / 6, 'wall');

    const hitCircle = world.raycastSegment(0, 0, 25, 0);
    expect(hitCircle.hit).toBe(true);
    expect(hitCircle.id).toBe('pillar');
    expect(hitCircle.x).toBeCloseTo(8.5, 3);

    const hitWall = world.raycastSegment(0, 0, 25, 0, new Set(['prop']));
    expect(hitWall.hit).toBe(true);
    expect(hitWall.id).toBe('screen_wall');
    expect(hitWall.t).toBeGreaterThan(0.5);
    expect(hitWall.t).toBeLessThan(1.0);

    const clear = world.raycastSegment(0, 0, 25, 0, new Set(['prop', 'wall']));
    expect(clear.hit).toBe(false);
    expect(clear.t).toBe(1);
  });
});

describe('TerrainHeight Thiên Lý Việt Nam (1200m, 24 landmarks, 8 interiors, 3 bridges, 2 fords)', () => {
  it('spans 1200m with 24 dry landmarks, coastal bay z > 390, flood water rise, and 3 bridges over river', () => {
    expect(WORLD_HALF_SIZE).toBe(600);
    expect(PLAYABLE_HALF_SIZE).toBe(540);
    expect(COAST_START_Z).toBe(390);
    expect(LANDMARKS.length).toBe(24);
    expect(ALL_LANDMARK_IDS.length).toBe(24);
    expect(SKETCH_SPOTS.length).toBe(24);
    expect(BRIDGES.length).toBe(3);
    expect(BRIDGE_SPEC).toBe(BRIDGES[0]);
    expect(FORDS.length).toBe(2);
    expect(getEffectiveWaterLevel(false)).toBe(WATER_LEVEL);
    expect(getEffectiveWaterLevel(true)).toBeCloseTo(WATER_LEVEL + FLOOD_WATER_RISE, 4);

    // Deterministic terrain sampling
    expect(getTerrainHeight(42.5, -184.2)).toBe(getTerrainHeight(42.5, -184.2));

    // All 24 landmarks grounded & dry
    for (const lm of LANDMARKS) {
      const wy = getWalkableHeight(lm.position.x, lm.position.z);
      expect(lm.position.y).toBeCloseTo(wy, 3);
      expect(wy).toBeGreaterThan(WATER_LEVEL + 1.0);
    }

    // All 3 bridges span the river cleanly with wide flared aprons & jumpable low_parapet curbs
    const world = new CollisionWorld(8);
    buildStaticBaseColliders(world);

    for (const b of BRIDGES) {
      expect(getRiverCenterX(b.center.z)).toBeCloseTo(b.center.x, 0);
      expect(getRiverDistance(b.center.x, b.center.z)).toBeLessThan(0.6);

      const deckY = getBridgeDeckHeight(b.center.x, b.center.z);
      const bedY = getTerrainHeight(b.center.x, b.center.z);
      expect(deckY).not.toBeNull();
      expect(deckY!).toBeGreaterThan(WATER_LEVEL + 3.5);
      expect(bedY).toBeLessThan(WATER_LEVEL - 1.5);
      expect(getWalkableHeight(b.center.x, b.center.z)).toBeCloseTo(deckY!, 4);
      expect(getSurfaceType(b.center.x, b.center.z)).toBe('stone');

      // Flared approach aprons on both ends
      expect(getBridgeDeckHeight(b.center.x - b.length * 0.5 - 2.0, b.center.z)).not.toBeNull();
      expect(getBridgeDeckHeight(b.center.x + b.length * 0.5 + 2.0, b.center.z)).not.toBeNull();

      // Jumpable low_parapet curbs
      const curbN = STATIC_BOX_COLLIDERS.find((c) => c.id === `col_${b.id}_parapet_n`);
      const curbS = STATIC_BOX_COLLIDERS.find((c) => c.id === `col_${b.id}_parapet_s`);
      expect(curbN?.tag).toBe('low_parapet');
      expect(curbN?.jumpable).toBe(true);
      expect(curbS?.tag).toBe('low_parapet');
      expect(curbS?.jumpable).toBe(true);

      const jumpRes = world.resolveCircleMove(
        b.center.x,
        b.center.z - b.width * 0.5,
        0.48,
        4,
        new Set(['low_parapet']),
      );
      expect(jumpRes.collided).toBe(false);
    }

    // 2 shallow stepping-stone fords raise riverbed near WATER_LEVEL - 0.15
    for (const ford of FORDS) {
      const bedY = getTerrainHeight(ford.x, ford.z);
      expect(bedY).toBeGreaterThanOrEqual(WATER_LEVEL - 0.35);
      expect(bedY).toBeLessThanOrEqual(WATER_LEVEL + 0.1);
    }

    // Wharf pier & coastal pier over deep water
    expect(getTerrainHeight(WHARF_SPEC.tipPos.x, WHARF_SPEC.tipPos.z)).toBeLessThan(WATER_LEVEL - 1.0);
    expect(getWalkableHeight(WHARF_SPEC.tipPos.x, WHARF_SPEC.tipPos.z)).toBeCloseTo(WHARF_SPEC.deckY, 3);
    expect(getTerrainHeight(40, 445)).toBeLessThan(WATER_LEVEL - 2.0);
    expect(getWalkableHeight(40, 425)).toBeCloseTo(COAST_PIER_SPEC.deckY, 3);

    // Waterfall pool & cliff
    expect(getTerrainHeight(WATERFALL_SPEC.poolCenter.x, WATERFALL_SPEC.poolCenter.z)).toBeLessThan(
      WATERFALL_SPEC.poolLevel - 1.0,
    );
    expect(getTerrainHeight(WATERFALL_SPEC.cliffCenter.x, WATERFALL_SPEC.cliffCenter.z)).toBeGreaterThan(22);

    // Regional zones
    expect(getRegionZone(0, -240)).toBe('north');
    expect(getRegionZone(-95, 70)).toBe('central');
    expect(getRegionZone(75, 290)).toBe('south');
    expect(getRegionZone(-230, 145)).toBe('mountain');
  });

  it('keeps ALL 8 walk-in interior doorways unblocked & ramps ascending smoothly while walls block', () => {
    expect(INTERIOR_BUILDINGS.length).toBe(8);
    const world = new CollisionWorld(8);
    buildStaticBaseColliders(world);

    for (const spec of INTERIOR_BUILDINGS) {
      expect(spec.doorWidth).toBeGreaterThanOrEqual(3.2);

      const outsideY = getWalkableHeight(
        spec.center.x,
        spec.center.z + spec.halfD + spec.rampLength + 0.5,
      );
      const midRampY = getWalkableHeight(
        spec.center.x,
        spec.center.z + spec.halfD + spec.rampLength * 0.5,
      );
      const insideY = getWalkableHeight(spec.center.x, spec.center.z);
      expect(outsideY).toBeCloseTo(spec.baseGroundY, 1);
      expect(midRampY).toBeGreaterThan(outsideY);
      expect(midRampY).toBeLessThan(insideY);
      expect(insideY).toBeCloseTo(spec.floorY, 3);
      expect(getSurfaceType(spec.center.x, spec.center.z)).toBe(spec.floorSurface);
      expect(getInteriorAt(spec.center.x, spec.center.z)?.id).toBe(spec.id);

      // Doorway center path completely clear for player radius 0.48
      for (let z = spec.center.z + spec.halfD + 2.5; z >= spec.center.z - 0.5; z -= 0.4) {
        const move = world.resolveCircleMove(spec.center.x, z, 0.48);
        expect(move.collided).toBe(false);
      }

      // Solid front wall segments left/right of doorway & other 3 walls MUST block
      const leftX = spec.center.x - spec.doorWidth * 0.5 - 0.9;
      const rightX = spec.center.x + spec.doorWidth * 0.5 + 0.9;
      expect(world.isPointBlocked(leftX, spec.center.z + spec.halfD, 0.4)).toBe(true);
      expect(world.isPointBlocked(rightX, spec.center.z + spec.halfD, 0.4)).toBe(true);
      expect(world.isPointBlocked(spec.center.x - spec.halfW, spec.center.z, 0.4)).toBe(true);
      expect(world.isPointBlocked(spec.center.x + spec.halfW, spec.center.z, 0.4)).toBe(true);
      expect(world.isPointBlocked(spec.center.x, spec.center.z - spec.halfD, 0.4)).toBe(true);
    }
  });

  it('grounds all 36 collectibles and 26 seats (9 interior across all 8 interiors) cleanly & unblocked', () => {
    const world = new CollisionWorld(8);
    buildStaticBaseColliders(world);

    expect(COLLECTIBLES.length).toBe(36);
    for (const col of COLLECTIBLES) {
      const groundY = getWalkableHeight(col.position.x, col.position.z);
      expect(col.position.y).toBeGreaterThan(WATER_LEVEL + 0.1);
      expect(isInWaterfallPool(col.position.x, col.position.z)).toBe(false);
      expect(col.position.y - groundY).toBeGreaterThanOrEqual(0.25);
      expect(col.position.y - groundY).toBeLessThanOrEqual(0.6);
      expect(world.isPointBlocked(col.position.x, col.position.z, 0.4)).toBe(false);
    }

    expect(SEAT_SPOTS.length).toBe(26);
    const interiorSeats = SEAT_SPOTS.filter((s) => s.interior);
    expect(interiorSeats.length).toBe(9);
    const coveredInteriors = new Set<string>();
    for (const seat of SEAT_SPOTS) {
      expect(seat.position.y).toBeCloseTo(getWalkableHeight(seat.position.x, seat.position.z), 3);
      expect(world.isPointBlocked(seat.position.x, seat.position.z, 0.35)).toBe(false);
      if (seat.interior) {
        const inside = getInteriorAt(seat.position.x, seat.position.z);
        expect(inside).not.toBeNull();
        expect(seat.position.y).toBeCloseTo(inside!.floorY, 3);
        coveredInteriors.add(inside!.id);
      }
    }
    expect(coveredInteriors.size).toBe(8);

    expect(ROADS.length).toBeGreaterThanOrEqual(30);
    for (const c of STATIC_COLLIDERS) {
      expect(getRoadDistance(c.x, c.z)).toBeGreaterThan(c.radius + 1.0);
      expect(
        Math.hypot(c.x - INITIAL_PLAYER_SPAWN.x, c.z - INITIAL_PLAYER_SPAWN.z),
      ).toBeGreaterThan(c.radius + 2.0);
    }
  });
});

describe('105 NPCs (14 story + 76 villagers + 15 travelers), 68 chatter scripts, 12 quests & dialogues', () => {
  it('defines 105 NPCs, 68 chatter scripts, 12 quests, and complete cultural catalogs', () => {
    expect(NPCS.length).toBe(105);
    expect(STORY_NPCS_LIST.length).toBe(14);
    expect(STORY_NPC_IDS.length).toBe(14);
    expect(TRAVELER_NPCS_LIST.length).toBe(15);
    expect(NPCS.filter((n) => !n.isStoryNpc && !n.isTraveler).length).toBe(76);
    expect(CHATTER_SCRIPTS.length).toBeGreaterThanOrEqual(68);
    expect(QUESTS.length).toBe(12);
    expect(ALL_QUEST_IDS.length).toBe(12);
    expect(TRADE_GOODS.length).toBe(8);
    expect(RECIPES.length).toBe(5);
    expect(GEAR_ITEMS.length).toBe(4);
    expect(FORTUNE_SLIPS.length).toBe(12);
    expect(CA_DAO_LIST.length).toBe(16);
    expect(MUSIC_TRACKS.length).toBe(5);
  });

  it('validates all 14 story dialogue graphs AND all 105 NPC graphs with zero errors', () => {
    const storyResult = validateDialogueGraphs(DIALOGUE_GRAPHS);
    expect(storyResult.valid).toBe(true);
    expect(storyResult.errors).toEqual([]);

    const allGraphs: Record<string, DialogueGraph> = {};
    for (const npc of NPCS) {
      allGraphs[npc.id] = getDialogueGraphForNpc(npc.id);
    }
    const allResult = validateDialogueGraphs(allGraphs);
    expect(allResult.valid).toBe(true);
    expect(allResult.errors).toEqual([]);
  });

  it('evaluates whitelisted expressions & runs DialogueRunner across story, villager, and traveler NPCs', () => {
    const vars = { lotus: 3, hasOil: true, name: 'chu_ba', visited: false };
    expect(evaluateConditionExpression('lotus >= 3 && hasOil', vars)).toBe(true);
    expect(evaluateConditionExpression("name == 'chu_ba' && !visited", vars)).toBe(true);
    expect(evaluateConditionExpression('lotus < 2 || visited', vars)).toBe(false);

    const bus = new EventBus<GameEventMap>();
    const store = new GameStateStore(bus);
    const quests = new QuestSystem(store);
    const runner = new DialogueRunner(store, quests, DIALOGUE_GRAPHS);

    const ongDiaView = runner.start('ong_dia');
    expect(ongDiaView).not.toBeNull();
    expect(runner.isOpen()).toBe(true);
    runner.close();

    const traveler = TRAVELER_NPCS_LIST[0];
    const travelerView = runner.start(traveler.id);
    expect(travelerView).not.toBeNull();
    expect(travelerView?.choices.length).toBeGreaterThan(0);
    runner.close();

    quests.dispose();
  });
});

describe('CalendarWeather & LifestyleSystems (trade, cook, gear, vehicles, fortune, sketch, minigames)', () => {
  it('advances lunar days across seasons, festivals, market days, and manual weather overrides', () => {
    const cal = createInitialCalendarState({ lunarDay: 30, lunarMonth: 6, autoCycle: true });
    expect(cal.season).toBe('summer');
    expect(isLunarMarketDay(1)).toBe(true);
    expect(isLunarMarketDay(15)).toBe(true);

    const next = advanceCalendarDay(cal, () => 0.1);
    expect(next.lunarMonth).toBe(7);
    expect(next.lunarDay).toBe(1);
    expect(next.season).toBe('autumn');
    expect(next.isMarketDay).toBe(true);

    const ram = setManualWeather(next, { lunarDay: 15, lunarMonth: 7, weather: 'flood' });
    expect(ram.festival).toBe('ram_thang_bay');
    expect(ram.floodActive).toBe(true);
    expect(ram.rainIntensity).toBeGreaterThan(0.8);
    expect(getEffectiveWaterLevel(ram.floodActive)).toBeCloseTo(1.45, 3);
  });

  it('supports cross-region arbitrage trading, gear/vehicle purchases, cooking/sharing, Xin Xăm, sketch & minigames', () => {
    const store = new GameStateStore(new EventBus<GameEventMap>());
    expect(store.getSnapshot().coins).toBe(STARTER_COINS);

    // Buy low at Bát Tràng (origin), sell high at Chợ Nổi Miền Tây (south)
    const buyOrigin = getBuyPrice('gom_bat_trang', 'lang_gom_bat_trang', true, false, 0);
    const sellSouth = getSellPrice('gom_bat_trang', 'cho_noi_mien_tay', true, false, 0);
    expect(sellSouth).toBeGreaterThan(buyOrigin * 1.5);

    const buyRes = buyGood(store, 'gom_bat_trang', 'lang_gom_bat_trang', 2);
    expect(buyRes.ok).toBe(true);
    expect(store.getTradeGoodCount('gom_bat_trang')).toBe(2);

    const sellRes = sellGood(store, 'gom_bat_trang', 'cho_noi_mien_tay', 2);
    expect(sellRes.ok).toBe(true);
    expect(store.getTradeGoodCount('gom_bat_trang')).toBe(0);
    expect(store.getSnapshot().coins).toBeGreaterThan(STARTER_COINS);

    // Gear & Vehicle unlock
    store.addCoins(300);
    expect(buyGear(store, 'the_bai').ok).toBe(true);
    expect(store.hasGear('the_bai')).toBe(true);
    expect(buyVehicle(store, 'horse').ok).toBe(true);
    expect(store.hasVehicle('horse')).toBe(true);
    expect(store.setVehicleMode('horse')).toBe(true);

    // Cook, eat & share dishes (Expansion 3.5: ingredient-based cooking!)
    store.setStamina(50);
    store.addIngredient('ca', 1);
    store.addIngredient('nuoc_mam', 1);
    expect(cookRecipe(store, 'ca_kho_to').ok).toBe(true);
    expect(cookRecipe(store, 'che_hat_sen').ok).toBe(true);
    expect(eatDish(store, 'ca_kho_to').ok).toBe(true);
    expect(store.getSnapshot().stamina).toBe(100);
    expect(shareDishWithNpc(store, 'che_hat_sen', 'Bác Năm').ok).toBe(true);
    expect(store.getSnapshot().dishesSharedCount).toBe(1);

    // Xin Xăm fortune slip
    const fortune = drawFortuneSlip(store, () => 0.0);
    expect(fortune.ok).toBe(true);
    expect(store.getSnapshot().lastFortuneSlipId).toBe(fortune.slip.id);

    // Sketch unlocks regional Ca Dao
    const sketch = performSketch(store, 'lang_an_yen');
    expect(sketch.ok).toBe(true);
    expect(sketch.alreadySketched).toBe(false);
    expect(sketch.caDaoUnlocked).toBeDefined();
    expect(store.hasSketched('lang_an_yen')).toBe(true);
    expect(store.getSnapshot().collectedCaDaoIds.length).toBeGreaterThanOrEqual(1);

    // Folk minigames & lantern wish
    const diceWin = rollDiceGame(20, () => 0.0, 'bau');
    expect(diceWin.won).toBe(true);
    expect(diceWin.matches).toBe(3);
    expect(diceWin.coinDelta).toBe(60);

    const swingPerf = evaluateSwingTiming(0.5);
    expect(swingPerf.tier).toBe('perfect');
    expect(swingPerf.coins).toBe(30);

    const wish = launchLanternWish(store, 'Bình an Thiên Lý');
    expect(wish.ok).toBe(true);
    expect(store.getSnapshot().wishesLaunched.length).toBe(1);
  });
});

describe('QuestSystem 12 quests progression & getActiveGuideMarkers()', () => {
  it('tracks original 8 + 4 new Expansion 3.0 quests and q_conquer across all 24 landmarks', () => {
    const bus = new EventBus<GameEventMap>();
    const store = new GameStateStore(bus);
    const quests = new QuestSystem(store);
    const brain = new NpcSocialBrain(NPCS, {
      onBubbleShow: () => {},
      onBubbleHide: () => {},
      onChatWitnessed: () => {},
    });
    const npcSnaps = brain.getSnapshots();

    // q_conquer starts active with landmark + beacon guide markers
    expect(store.getQuest('q_conquer').status).toBe('active');
    const conquerMarkers = quests
      .getActiveGuideMarkers(npcSnaps)
      .filter((m) => m.questId === 'q_conquer');
    expect(conquerMarkers.some((m) => m.kind === 'landmark')).toBe(true);
    expect(conquerMarkers.some((m) => m.kind === 'beacon')).toBe(true);

    // q_tea
    expect(store.startQuest('q_tea')).toBe(true);
    for (const item of COLLECTIBLES.filter((c) => c.kind === 'hoa_sen').slice(0, 3)) {
      store.collectItem(item.id, item.kind, item.nameVi);
    }
    expect(store.getQuest('q_tea').status).toBe('ready');
    expect(store.completeQuest('q_tea')).toBe(true);

    // q_courier_letter (talk to ba_chu_tro & tram_truong)
    expect(store.startQuest('q_courier_letter')).toBe(true);
    quests.notifyNpcTalked('ba_chu_tro');
    quests.notifyNpcTalked('tram_truong');
    expect(store.getQuest('q_courier_letter').status).toBe('ready');
    expect(store.completeQuest('q_courier_letter')).toBe(true);

    // q_cho_noi (discover cho_noi_mien_tay + complete 2 trades)
    expect(store.startQuest('q_cho_noi')).toBe(true);
    store.discoverLandmark('cho_noi_mien_tay');
    store.recordTrade('gom_bat_trang', 'buy', 1, 30);
    store.recordTrade('gom_bat_trang', 'sell', 1, 50);
    expect(store.getQuest('q_cho_noi').status).toBe('ready');
    expect(store.completeQuest('q_cho_noi')).toBe(true);

    // q_tho_co_cham (discover thap_co_cham_pa + inspect relic)
    expect(store.startQuest('q_tho_co_cham')).toBe(true);
    store.discoverLandmark('thap_co_cham_pa');
    store.findRelic({ ...RELIC_POSITION });
    expect(store.getQuest('q_tho_co_cham').status).toBe('ready');
    expect(store.completeQuest('q_tho_co_cham')).toBe(true);

    // q_market, q_blossom, q_wharf, q_bell
    expect(store.startQuest('q_market')).toBe(true);
    store.playDrum({ ...DRUM_POSITION });
    for (const item of COLLECTIBLES.filter((c) => c.kind === 'go_khac').slice(0, 3)) {
      store.collectItem(item.id, item.kind, item.nameVi);
    }
    expect(store.getQuest('q_market').status).toBe('ready');
    expect(store.completeQuest('q_market')).toBe(true);

    expect(store.startQuest('q_blossom')).toBe(true);
    store.readPoem({ ...POEM_STELE_POSITION });
    for (const item of COLLECTIBLES.filter((c) => c.kind === 'chuong_gio').slice(0, 2)) {
      store.collectItem(item.id, item.kind, item.nameVi);
    }
    expect(store.getQuest('q_blossom').status).toBe('ready');
    expect(store.completeQuest('q_blossom')).toBe(true);

    expect(store.startQuest('q_wharf')).toBe(true);
    quests.notifyNpcTalked('chu_ba');
    for (const l of WHARF_LANTERN_POSITIONS.slice(0, 3)) {
      store.lightWharfLantern(l.id);
    }
    expect(store.getQuest('q_wharf').status).toBe('ready');
    expect(store.completeQuest('q_wharf')).toBe(true);

    expect(store.startQuest('q_bell')).toBe(true);
    store.ringTempleBell({ ...BELL_POSITION });
    expect(store.getQuest('q_bell').status).toBe('ready');
    expect(store.completeQuest('q_bell')).toBe(true);

    // q_conquer requires all 24 landmarks + beacon
    for (const lm of LANDMARKS) {
      store.discoverLandmark(lm.id);
    }
    store.lightSummitBeacon({ ...BEACON_POSITION });
    expect(store.getQuest('q_conquer').status).toBe('ready');
    expect(store.completeQuest('q_conquer')).toBe(true);

    quests.dispose();
  });
});

describe('SaveSystem v3 persistence, v1 -> v3 & v2 -> v3 migration, and recovery', () => {
  it('migrates legacy v1 and v2 saves cleanly to v3 preserving progress and initializing Expansion 3.0 fields', () => {
    const legacyV1: SaveDataV1 = {
      version: 1,
      savedAt: '2026-06-01T10:00:00.000Z',
      playerPos: { x: 8, y: 4.2, z: -5 },
      playerYaw: 1.2,
      hour: 18.0,
      discoveredLandmarks: ['lang_an_yen', 'cau_da_reu', 'chua_co_dinh_may'],
      collectedIds: ['col_sen_1', 'col_thao_1'],
      litLanternIds: ['lantern_wharf_1'],
      bellRungCount: 2,
      beaconLit: true,
      quests: {
        q_tea: {
          id: 'q_tea',
          status: 'completed',
          objectives: [{ id: 'lotus', descriptionVi: 'Hoa sen', current: 3, target: 3, done: true }],
        },
        q_wharf: { id: 'q_wharf', status: 'active', objectives: [] },
      },
      dialogueVars: { met_bac_nam: true },
      audio: { master: 0.7, music: 0.5, ambience: 0.6, sfx: 0.8, ui: 0.75, muted: false },
      photosTaken: 4,
      playTimeSec: 360,
      npcChatsWitnessed: 6,
    };

    const m1 = validateAndMigrateSave(legacyV1);
    expect(m1.ok).toBe(true);
    expect(m1.data?.version).toBe(CURRENT_SAVE_VERSION);
    expect(m1.data?.coins).toBe(STARTER_COINS);
    expect(m1.data?.stamina).toBe(100);
    expect(m1.data?.unlockedVehicles).toEqual(expect.arrayContaining(['foot', 'sampan']));
    expect(Object.keys(m1.data?.quests ?? {}).length).toBe(12);
    expect(m1.data?.quests.q_tea.status).toBe('completed');
    expect(m1.data?.quests.q_courier_letter.status).toBe('available');
    expect(m1.data?.playerPos.z).toBeLessThan(-200);
    expect(m1.data?.playerPos.y).toBeGreaterThan(WATER_LEVEL + 1.0);

    const legacyV2: SaveDataV2 = {
      ...legacyV1,
      version: 2,
      cameraMode: 'first_person',
      incenseLitCount: 2,
      drumsPlayedCount: 3,
      wishesMadeCount: 1,
      poemsReadCount: 2,
      seatsRestedCount: 4,
    };

    const m2 = validateAndMigrateSave(legacyV2);
    expect(m2.ok).toBe(true);
    expect(m2.data?.version).toBe(CURRENT_SAVE_VERSION);
    expect(m2.data?.cameraMode).toBe('first_person');
    expect(m2.data?.incenseLitCount).toBe(2);
    expect(m2.data?.drumsPlayedCount).toBe(3);
    expect(m2.data?.coins).toBe(STARTER_COINS);
    expect(Object.keys(m2.data?.quests ?? {}).length).toBe(12);
  });

  it('round-trips v4 save data including vehicles, economy, culture, calendar & activity counters', () => {
    const storage = createMemoryStorage();
    const saver = new SaveSystem(storage);
    const store = new GameStateStore(new EventBus<GameEventMap>());

    store.discoverLandmark('thuong_cang_hoi_an');
    store.setCameraMode('first_person');
    store.lightIncense({ ...INCENSE_POSITION });
    store.playDrum({ ...DRUM_POSITION });
    store.makeWish({ ...WISHING_STONE_POSITION });
    store.readPoem({ ...POEM_STELE_POSITION });
    store.restAtSeat('seat_temple_cushion_left');
    store.unlockVehicle('sailboat');
    store.setVehicleMode('sailboat');
    store.addCoins(220);
    store.addGear('ao_toi');
    store.recordTrade('tram_huong', 'buy', 1, 50);
    store.cookMeal('ca_kho_to');
    store.recordSketch('vinh_bien_ngoc');
    store.collectCaDao('cd_nam_1');
    store.setCalendarState({ lunarDay: 15, lunarMonth: 7, weather: 'flood' });
    store.setMusicStyle('don_ca_nam');
    store.launchLanternWish('Bình an vạn dặm');
    store.findRelic({ ...RELIC_POSITION });

    expect(saver.save(store.toSaveData()).ok).toBe(true);
    const loaded = saver.load();
    expect(loaded.ok).toBe(true);
    expect(loaded.source).toBe('primary');
    expect(loaded.data?.version).toBe(4);
    expect(loaded.data?.discoveredLandmarks).toContain('thuong_cang_hoi_an');
    expect(loaded.data?.cameraMode).toBe('first_person');
    expect(loaded.data?.vehicleMode).toBe('sailboat');
    expect(loaded.data?.unlockedVehicles).toContain('sailboat');
    expect(loaded.data?.ownedGear).toContain('ao_toi');
    expect(loaded.data?.inventoryGoods.tram_huong).toBe(1);
    expect(loaded.data?.inventoryDishes.ca_kho_to).toBe(1);
    expect(loaded.data?.sketchedLandmarks).toContain('vinh_bien_ngoc');
    expect(loaded.data?.collectedCaDaoIds).toContain('cd_nam_1');
    expect(loaded.data?.weather).toBe('flood');
    expect(loaded.data?.festival).toBe('ram_thang_bay');
    expect(loaded.data?.musicStyle).toBe('don_ca_nam');
    expect(loaded.data?.wishesLaunched.length).toBe(1);
    expect(loaded.data?.relicsFoundCount).toBe(1);
  });

  it('falls back to .bak when primary save is corrupted and refuses v > 3', () => {
    const storage = createMemoryStorage();
    const saver = new SaveSystem(storage);
    const store = new GameStateStore(new EventBus<GameEventMap>());

    store.discoverLandmark('cau_da_reu');
    expect(saver.save(store.toSaveData()).ok).toBe(true);
    store.discoverLandmark('vuon_dao');
    expect(saver.save(store.toSaveData()).ok).toBe(true);
    expect(storage.getItem(SAVE_BACKUP_KEY)).not.toBeNull();

    // Corrupt primary slot
    storage.setItem(SAVE_STORAGE_KEY, '{"version": 3, "broken');
    const loaded = saver.load();
    expect(loaded.ok).toBe(true);
    expect(loaded.source).toBe('backup');
    expect(loaded.usedBackup).toBe(true);
    expect(loaded.data?.discoveredLandmarks).toContain('cau_da_reu');
    expect(loaded.data?.discoveredLandmarks).not.toContain('vuon_dao');

    // Future version (> 3) refused without silent downgrade
    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({ version: CURRENT_SAVE_VERSION + 1, playerPos: { x: 0, y: 4, z: -240 } }),
    );
    const future = saver.load();
    expect(future.ok).toBe(false);
    expect(future.futureVersion).toBe(CURRENT_SAVE_VERSION + 1);
  });
});

describe('NpcSocialBrain spatial-hash pairing across 105 NPCs, travelers & bubble cap', () => {
  it('pairs neighbors across 105 NPCs, moves travelers along roads, caps <= 4 bubbles within 38m, and handles interrupt/resume', () => {
    const shownBubbles: NpcBubbleEvent[] = [];
    let witnessedCount = 0;
    const world = new CollisionWorld(8);
    buildStaticBaseColliders(world);

    const brain = new NpcSocialBrain(
      NPCS,
      {
        onBubbleShow: (ev) => shownBubbles.push(ev),
        onBubbleHide: () => {},
        onChatWitnessed: () => {
          witnessedCount += 1;
        },
      },
      Math.random,
      world,
    );

    const firstTravelerId = TRAVELER_NPCS_LIST[0].id;
    const startTravelerPos = {
      ...brain.getSnapshots().find((s) => s.id === firstTravelerId)!.position,
    };

    const playerNearVillage = { ...INITIAL_PLAYER_SPAWN };
    const dt = 0.05;
    let elapsed = 0;

    for (let i = 0; i < 320; i++) {
      elapsed += dt;
      brain.step(dt, elapsed, playerNearVillage, 'day', world);
    }

    expect(shownBubbles.length).toBeGreaterThanOrEqual(2);
    expect(witnessedCount).toBeGreaterThanOrEqual(1);

    // Traveler actually progressed along its inter-village road route
    const endTravelerPos = brain.getSnapshots().find((s) => s.id === firstTravelerId)!.position;
    expect(
      Math.hypot(endTravelerPos.x - startTravelerPos.x, endTravelerPos.z - startTravelerPos.z),
    ).toBeGreaterThan(2.0);

    // Bubble cap: <= 4 active chats returned within 38m of player
    const capped = brain.getActiveConversations(playerNearVillage);
    expect(capped.length).toBeLessThanOrEqual(4);
    for (const conv of capped) {
      const d = Math.hypot(
        conv.worldPos.x - playerNearVillage.x,
        conv.worldPos.z - playerNearVillage.z,
      );
      expect(d).toBeLessThanOrEqual(38.5);
    }

    // Player interrupts bac_nam mid-world and resumes cleanly
    brain.beginPlayerInteraction('bac_nam', playerNearVillage);
    expect(brain.getNpcState('bac_nam')).toBe('talking_player');

    brain.endPlayerInteraction('bac_nam');
    brain.step(0.1, elapsed + 0.1, playerNearVillage, 'day', world);
    expect(brain.getNpcState('bac_nam')).not.toBe('talking_player');
  });
});

// ===========================================================================
// Expansion 3.5 ("Thổi Hồn") Comprehensive Verification Suites
// ===========================================================================

describe('Expansion 3.5: Solid Waystone, Prop & Dynamic Buffalo Colliders + World Points', () => {
  it('blocks walking through all 24 waystones, key props, and moving buffalo colliders with zero bucket leaks', () => {
    const world = new CollisionWorld(8);
    buildStaticBaseColliders(world);

    // Register all 24 waystone colliders + key prop colliders just like WorldBuilder
    for (const lm of LANDMARKS) {
      const wx = lm.id === 'vinh_bien_ngoc' ? lm.waystonePos.x + 2.15 : lm.waystonePos.x;
      const wz = lm.waystonePos.z;
      world.addCircle(`col_waystone_${lm.id}`, wx, wz, 0.82, 'waystone');
    }
    world.addCircle('col_bell_center', BELL_POSITION.x, BELL_POSITION.z, 0.92, 'prop');
    world.addCircle('col_beacon_plinth', BEACON_POSITION.x, BEACON_POSITION.z, 1.55, 'prop');

    // Every one of the 24 waystones blocks player circle pushout cleanly
    for (const lm of LANDMARKS) {
      const wx = lm.id === 'vinh_bien_ngoc' ? lm.waystonePos.x + 2.15 : lm.waystonePos.x;
      const wz = lm.waystonePos.z;
      const push = world.resolveCircleMove(wx + 0.25, wz, 0.48);
      expect(push.collided).toBe(true);
      expect(push.hitIds).toContain(`col_waystone_${lm.id}`);
      expect(Math.hypot(push.x - wx, push.z - wz)).toBeGreaterThanOrEqual(0.82 + 0.48 - 0.01);
    }

    // Bell & beacon plinth block walking through
    expect(world.resolveCircleMove(BELL_POSITION.x + 0.2, BELL_POSITION.z, 0.48).collided).toBe(
      true,
    );
    expect(world.resolveCircleMove(BEACON_POSITION.x + 0.3, BEACON_POSITION.z, 0.48).collided).toBe(
      true,
    );

    // Dynamic buffalo collider updates cleanly across cells and frees buckets on remove
    const dynWorld = new CollisionWorld(8);
    dynWorld.updateCircle('buffalo_0', 10, 10, 1.35, 'buffalo');
    const bHit = dynWorld.resolveCircleMove(10.8, 10, 0.48);
    expect(bHit.collided).toBe(true);
    expect(bHit.hitIds).toContain('buffalo_0');
    expect(Math.hypot(bHit.x - 10, bHit.z - 10)).toBeGreaterThanOrEqual(1.35 + 0.48 - 0.01);

    dynWorld.updateCircle('buffalo_0', 48, -32, 1.35, 'buffalo');
    expect(dynWorld.isPointBlocked(10.8, 10, 0.48)).toBe(false);
    expect(dynWorld.isPointBlocked(48.5, -32, 0.48)).toBe(true);
    dynWorld.removeById('buffalo_0');
    expect(dynWorld.getCount()).toBe(0);
    expect(dynWorld.getGridBucketCount()).toBe(0);

    // All new Expansion 3.5 grounded world points are dry & unblocked
    expect(FISHING_SPOTS.length).toBe(6);
    for (const spot of FISHING_SPOTS) {
      expect(spot.position.y).toBeCloseTo(getWalkableHeight(spot.position.x, spot.position.z), 2);
      expect(spot.position.y).toBeGreaterThan(WATER_LEVEL + 0.5);
      expect(getTerrainHeight(spot.waterTargetPos.x, spot.waterTargetPos.z)).toBeLessThan(
        WATER_LEVEL - 0.5,
      );
      expect(world.isPointBlocked(spot.position.x, spot.position.z, 0.45)).toBe(false);
    }

    expect(PERFORMANCE_STAGES.length).toBe(3);
    for (const st of PERFORMANCE_STAGES) {
      expect(st.position.y).toBeGreaterThan(WATER_LEVEL + 0.8);
      expect(world.isPointBlocked(st.position.x, st.position.z, 0.45)).toBe(false);
    }

    expect(SHELTER_POINTS.length).toBe(24);
    expect(NIGHT_HOME_POINTS.length).toBe(24);
    for (const lmId of ALL_LANDMARK_IDS) {
      const sh = getShelterForLandmark(lmId);
      const nh = getNightHomeForLandmark(lmId);
      expect(sh.landmarkId).toBe(lmId);
      expect(nh.landmarkId).toBe(lmId);
      expect(sh.position.y).toBeGreaterThan(WATER_LEVEL + 1.0);
      expect(nh.position.y).toBeGreaterThan(WATER_LEVEL + 1.0);
      expect(world.isPointBlocked(sh.position.x, sh.position.z, 0.45)).toBe(false);
      expect(world.isPointBlocked(nh.position.x, nh.position.z, 0.45)).toBe(false);
    }

    expect(MARKET_MERCHANT_POS.y).toBeGreaterThan(WATER_LEVEL + 1.0);
    expect(world.isPointBlocked(MARKET_MERCHANT_POS.x, MARKET_MERCHANT_POS.z, 0.45)).toBe(false);
    expect(HIDDEN_SHRINE_TRAIL_TARGETS.length).toBe(3);
  });
});

describe('Expansion 3.5: Bầu Cua Tôm Cá payouts & Ingredient-Based Cooking', () => {
  it('computes exact Bầu Cua Tôm Cá payouts for 0, 1, 2, and 3 matches plus multi-face bets', () => {
    expect(BAU_CUA_FACES.length).toBe(6);

    // 0 matches -> lose bet (-20)
    const seqMiss = [0.2, 0.4, 0.6]; // cua, tom, ca
    let iMiss = 0;
    const miss = rollBauCua({ bau: 20 }, () => seqMiss[iMiss++]);
    expect(miss.totalBet).toBe(20);
    expect(miss.totalPayout).toBe(0);
    expect(miss.netDelta).toBe(-20);
    expect(miss.matchesByFace.bau).toBe(0);

    // 1 match -> profit +bet (+20, totalPayout 40)
    const seqOne = [0.0, 0.2, 0.4]; // bau, cua, tom
    let iOne = 0;
    const one = rollBauCua({ bau: 20 }, () => seqOne[iOne++]);
    expect(one.matchesByFace.bau).toBe(1);
    expect(one.totalPayout).toBe(40);
    expect(one.netDelta).toBe(20);

    // 2 matches -> profit +2*bet (+40, totalPayout 60)
    const seqTwo = [0.0, 0.0, 0.55]; // bau, bau, ca
    let iTwo = 0;
    const two = rollBauCua({ bau: 20 }, () => seqTwo[iTwo++]);
    expect(two.matchesByFace.bau).toBe(2);
    expect(two.totalPayout).toBe(60);
    expect(two.netDelta).toBe(40);

    // 3 matches -> profit +3*bet (+60, totalPayout 80)
    const three = rollBauCua({ bau: 20 }, () => 0.0);
    expect(three.matchesByFace.bau).toBe(3);
    expect(three.totalPayout).toBe(80);
    expect(three.netDelta).toBe(60);

    // Multi-face split bet: bau=10 (2 matches -> payout 30), nai=10 (0 matches -> payout 0) => net +10
    const seqSplit = [0.0, 0.0, 0.2];
    let iSplit = 0;
    const split = rollBauCua({ bau: 10, nai: 10 }, () => seqSplit[iSplit++]);
    expect(split.totalBet).toBe(20);
    expect(split.totalPayout).toBe(30);
    expect(split.netDelta).toBe(10);
  });

  it('enforces ingredient requirements in canCookRecipe/cookRecipe and scales stamina & buff by fireQuality', () => {
    const store = new GameStateStore(new EventBus<GameEventMap>());

    // Initially missing ca & nuoc_mam for ca_kho_to
    const preCheck = canCookRecipe(store, 'ca_kho_to');
    expect(preCheck.ok).toBe(false);
    expect(preCheck.missingVi.length).toBeGreaterThanOrEqual(2);
    expect(cookRecipe(store, 'ca_kho_to').ok).toBe(false);

    // Gather/catch ingredients & cook with high fireQuality (1.25) vs low (0.4)
    store.recordFishCaught(true); // +1 ca
    store.recordFishCaught(true); // +1 ca
    store.recordTrade('nuoc_mam', 'buy', 2, 20); // +2 nuoc_mam synced to ingredients
    expect(canCookRecipe(store, 'ca_kho_to').ok).toBe(true);

    const perfectCook = cookRecipe(store, 'ca_kho_to', 1.25);
    const burntCook = cookRecipe(store, 'ca_kho_to', 0.4);
    expect(perfectCook.ok).toBe(true);
    expect(burntCook.ok).toBe(true);
    expect(perfectCook.staminaRestore!).toBeGreaterThan(burntCook.staminaRestore!);
    expect(perfectCook.buffDurationSec!).toBeGreaterThan(burntCook.buffDurationSec!);

    // Eating dish applies staminaBuff & restores scaled stamina
    store.setStamina(20);
    expect(eatDish(store, 'ca_kho_to').ok).toBe(true);
    const snap = store.getSnapshot();
    expect(snap.stamina).toBeGreaterThan(60);
    expect(snap.staminaBuff).not.toBeNull();
    expect(snap.staminaBuff!.remainingSec).toBeCloseTo(perfectCook.buffDurationSec!, 0);
  });
});

describe('Expansion 3.5: NPC Affinity (3 Tiers), Secret Stories, Rumors & Remedy Healing', () => {
  it('grants zero flat coins on dish share, awards +25 fav / +12 other, unlocks Tier 2 rumor & Tier 3 secret story + Ca Dao', () => {
    expect(getAffinityTier(0)).toBe(1);
    expect(getAffinityTier(32)).toBe(1);
    expect(getAffinityTier(33)).toBe(2);
    expect(getAffinityTier(65)).toBe(2);
    expect(getAffinityTier(66)).toBe(3);
    expect(getAffinityTierLabelVi(1)).toBe('Xa lạ');
    expect(getAffinityTierLabelVi(2)).toBe('Quen biết');
    expect(getAffinityTierLabelVi(3)).toBe('Thân thiết');
    expect(Object.keys(NPC_SECRET_STORIES).length).toBe(14);

    const store = new GameStateStore(new EventBus<GameEventMap>());
    const coinsBefore = store.getSnapshot().coins;

    // Give Bác Năm a non-favorite dish (+12) then favorite dishes (che_hat_sen / nuoc_voi: +25 each)
    store.addDish('com_nam', 1);
    store.addDish('che_hat_sen', 3);

    const r1 = shareDishWithNpc(store, 'com_nam', 'Bác Năm', 'bac_nam', () => 0.1);
    expect(r1.ok).toBe(true);
    expect(r1.coinDelta).toBe(0);
    expect(r1.isFavorite).toBe(false);
    expect(r1.affinityDelta).toBe(12);
    expect(store.getSnapshot().coins).toBe(coinsBefore);

    // 2nd share (+25 -> 37, crosses Tier 2 >= 33 -> unlocks Rumor)
    const r2 = shareDishWithNpc(store, 'che_hat_sen', 'Bác Năm', 'bac_nam', () => 0.1);
    expect(r2.ok).toBe(true);
    expect(r2.isFavorite).toBe(true);
    expect(r2.affinityDelta).toBe(25);
    expect(r2.tier).toBe(2);
    expect(r2.unlockedRumor).toBeDefined();
    expect(store.getSnapshot().rumors.length).toBeGreaterThanOrEqual(1);

    // 3rd (+25 -> 62) & 4th (+25 -> 87, crosses Tier 3 >= 66 -> unlocks Secret Story + rare Ca Dao)
    shareDishWithNpc(store, 'che_hat_sen', 'Bác Năm', 'bac_nam', () => 0.1);
    const r4 = shareDishWithNpc(store, 'che_hat_sen', 'Bác Năm', 'bac_nam', () => 0.1);
    expect(r4.ok).toBe(true);
    expect(r4.tier).toBe(3);
    expect(r4.unlockedStory).toBeDefined();
    expect(r4.caDaoUnlocked).toBeDefined();
    expect(store.getSnapshot().unlockedSecretStories.length).toBe(1);
    expect(store.getSnapshot().coins).toBe(coinsBefore); // strictly zero flat coin selling!
  });

  it('heals a sick villager with giveRemedyToNpc consuming 1 thao_duoc and marking healed', () => {
    const store = new GameStateStore(new EventBus<GameEventMap>());
    const sickNpc = NPCS.find((n) => n.isSick);
    expect(sickNpc).toBeDefined();
    expect(isNpcHealed(store, sickNpc!.id)).toBe(false);

    const herbsBefore = store.getIngredientCount('thao_duoc');
    expect(herbsBefore).toBeGreaterThanOrEqual(1);

    const res = giveRemedyToNpc(store, sickNpc!.id, () => 0.2);
    expect(res.ok).toBe(true);
    expect(store.getIngredientCount('thao_duoc')).toBe(herbsBefore - 1);
    expect(store.getSnapshot().remediesGivenCount).toBe(1);
    expect(isNpcHealed(store, sickNpc!.id)).toBe(true);
    expect(store.getNpcAffinity(sickNpc!.id)).toBeGreaterThanOrEqual(25);

    // Already healed villager refuses duplicate remedy
    expect(giveRemedyToNpc(store, sickNpc!.id).ok).toBe(false);
  });
});

describe('Expansion 3.5: RoadEventsSystem & FishingController', () => {
  it('triggers and resolves all 5 road event kinds cleanly', () => {
    const store = new GameStateStore(new EventBus<GameEventMap>());
    store.setStarted(true);
    const roadEvents = new RoadEventsSystem(store, () => 0.25);

    const kinds: readonly RoadEventKind[] = [
      'firefly_shrine',
      'rain_shelter',
      'traveler_swap',
      'peddler_rumor',
      'lost_item',
    ];
    const choiceByKind: Record<RoadEventKind, string> = {
      firefly_shrine: 'follow',
      rain_shelter: 'accept',
      traveler_swap: 'swap_ingredient',
      peddler_rumor: 'listen',
      lost_item: 'return',
    };

    for (const kind of kinds) {
      const evt = roadEvents.forceTrigger(kind);
      expect(evt.kind).toBe(kind);
      expect(store.getSnapshot().activeRoadEvent?.id).toBe(evt.id);

      const resolved = roadEvents.resolveChoice(choiceByKind[kind]);
      expect(resolved).not.toBeNull();
      expect(resolved!.ok).toBe(true);
      expect(store.getSnapshot().activeRoadEvent).toBeNull();
    }
    expect(store.getSnapshot().roadEventsCompletedCount).toBe(5);
    expect(store.getSnapshot().rumors.length).toBeGreaterThanOrEqual(1);
  });

  it('runs FishingController full catch cycle (adds ca) and missed timeout back to idle', () => {
    const store = new GameStateStore(new EventBus<GameEventMap>());
    const fishing = new FishingController(store, () => 0.05); // low rng -> short wait & ca dao hit

    expect(fishing.getState()).toBe('idle');
    expect(fishing.cast('fish_ben_do_chieu').ok).toBe(true);
    expect(fishing.getState()).toBe('casting');

    // Advance past cast (0.55s; FishingController clamps single dt to 0.5s) -> waiting
    fishing.update(0.3);
    fishing.update(0.3);
    expect(fishing.getState()).toBe('waiting');

    // Advance past wait -> bite
    for (let i = 0; i < 12 && fishing.getState() === 'waiting'; i++) {
      fishing.update(0.5);
    }
    expect(fishing.getState()).toBe('bite');

    // Reel during bite -> caught (+1 ca ingredient & fishCaughtCount)
    const caught = fishing.reel();
    expect(caught.ok).toBe(true);
    expect(caught.caughtFish).toBe(true);
    expect(fishing.getState()).toBe('caught');
    expect(store.getSnapshot().fishCaughtCount).toBe(1);
    expect(store.getIngredientCount('ca')).toBe(1);

    // Cooldown returns cleanly to idle
    for (let i = 0; i < 4; i++) fishing.update(0.5);
    expect(fishing.getState()).toBe('idle');

    // Missed bite timeout (1.15s -> missed, then 0.9s -> idle)
    fishing.cast('fish_cho_noi');
    fishing.forceBite();
    expect(fishing.getState()).toBe('bite');
    for (let i = 0; i < 3; i++) fishing.update(0.5); // 1.5s expires 1.15s bite window -> missed
    expect(fishing.getState()).toBe('missed');
    for (let i = 0; i < 3; i++) fishing.update(0.5); // 1.5s expires 0.9s missed window -> idle
    expect(fishing.getState()).toBe('idle');
  });
});

describe('Expansion 3.5: Trade Price Consistency, Market-Day Rare Items & SaveSystem v4', () => {
  it('charges/pays verbatim getBuyPrice & getSellPrice with Market Day + Thẻ Bài (zero double-multiply) and gates rare items', () => {
    const store = new GameStateStore(new EventBus<GameEventMap>());
    store.addCoins(500);
    store.addGear('the_bai');
    store.setCalendarState({ lunarDay: 15, lunarMonth: 7 }); // Rằm -> isMarketDay + isMarketMerchantActive

    const snap = store.getSnapshot();
    expect(snap.isMarketMerchantActive).toBe(true);

    const buyDisplayed = getBuyPrice('gom_bat_trang', 'lang_gom_bat_trang', true, true, 0);
    const sellDisplayed = getSellPrice('gom_bat_trang', 'cho_noi_mien_tay', true, true, 0);
    const pricedGood: PricedTradeGood = {
      id: 'gom_bat_trang',
      nameVi: 'Gốm men lam Bát Tràng',
      originRegion: 'north',
      buyPrice: buyDisplayed,
      sellPrice: sellDisplayed,
      owned: 0,
      descriptionVi: 'test',
    };

    const coinsBeforeBuy = store.getSnapshot().coins;
    expect(buyGood(store, 'gom_bat_trang', 'lang_gom_bat_trang', 1).ok).toBe(true);
    expect(coinsBeforeBuy - store.getSnapshot().coins).toBe(pricedGood.buyPrice);

    const coinsBeforeSell = store.getSnapshot().coins;
    expect(sellGood(store, 'gom_bat_trang', 'cho_noi_mien_tay', 1).ok).toBe(true);
    expect(store.getSnapshot().coins - coinsBeforeSell).toBe(pricedGood.sellPrice);

    // Rare market item allowed on Market Day, blocked on non-market day
    expect(RARE_MARKET_ITEMS.length).toBeGreaterThanOrEqual(2);
    expect(buyRareMarketItem(store, 'den_long_ngoc').ok).toBe(true);
    expect(store.hasRareItem('den_long_ngoc')).toBe(true);

    store.setCalendarState({ lunarDay: 4, lunarMonth: 3 }); // Not market day
    expect(store.getSnapshot().isMarketMerchantActive).toBe(false);
    expect(buyRareMarketItem(store, 'cong_thuc_bi_truyen').ok).toBe(false);
  });

  it('migrates v3 -> v4 seeding ingredients, strips base64 dataURLs, round-trips v4 & rejects v5', () => {
    const v3: SaveDataV3 = {
      version: 3,
      savedAt: '2026-10-01T00:00:00.000Z',
      playerPos: { x: 0, y: 4.2, z: -240 },
      playerYaw: 0,
      hour: 10,
      discoveredLandmarks: ['lang_an_yen', 'cho_phien'],
      collectedIds: ['col_sen_1', 'col_thao_1'],
      litLanternIds: [],
      bellRungCount: 1,
      beaconLit: false,
      quests: new GameStateStore(new EventBus<GameEventMap>()).toSaveData().quests,
      dialogueVars: {
        cleanKey: 'ok',
        badBlob: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      },
      audio: { master: 0.8, music: 0.6, ambience: 0.7, sfx: 0.8, ui: 0.8, muted: false },
      photosTaken: 2,
      playTimeSec: 200,
      npcChatsWitnessed: 3,
      cameraMode: 'third_person',
      incenseLitCount: 1,
      drumsPlayedCount: 1,
      wishesMadeCount: 0,
      poemsReadCount: 0,
      seatsRestedCount: 1,
      coins: 220,
      stamina: 85,
      vehicleMode: 'foot',
      unlockedVehicles: ['foot', 'sampan'],
      ownedGear: [],
      inventoryGoods: { nuoc_mam: 2 },
      inventoryDishes: {},
      sketchedLandmarks: ['lang_an_yen'],
      collectedCaDaoIds: [],
      lastFortuneSlipId: null,
      lastFortuneDay: null,
      lunarDay: 1,
      lunarMonth: 1,
      season: 'spring',
      weather: 'sunny',
      festival: 'tet',
      weatherAutoCycle: true,
      musicStyle: 'auto',
      wishesLaunched: [],
      minigamesPlayedCount: 0,
      mealsCookedCount: 0,
      tradesCompletedCount: 0,
      dishesSharedCount: 0,
      relicsFoundCount: 0,
    };

    const migrated = validateAndMigrateSave(v3);
    expect(migrated.ok).toBe(true);
    expect(migrated.data?.version).toBe(4);
    expect(migrated.data?.questMarkerMode).toBe('tracked_only');
    expect(migrated.data?.inventoryIngredients.hoa_sen).toBe(
      (STARTER_INGREDIENTS.hoa_sen ?? 0) + 1,
    );
    expect(migrated.data?.inventoryIngredients.nuoc_mam).toBe(2);
    expect('badBlob' in (migrated.data?.dialogueVars ?? {})).toBe(false);

    // Ensure base64 image dataURLs NEVER slip into sketchedIds
    const store = new GameStateStore(new EventBus<GameEventMap>());
    store.addNpcAffinity('bac_nam', 72);
    store.recordFishCaught(true);
    store.recordPetGiven();
    store.recordRemedyGiven();
    store.recordRoadEventCompleted();
    store.buyRareItem('den_long_ngoc');
    store.recordSketchCapture('sketch_lang_an_yen_1', 'lang_an_yen', 'Làng An Yên');

    const polluted = {
      ...store.toSaveData(),
      sketchedIds: ['sketch_lang_an_yen_1', 'data:image/png;base64,iVBORw0KGgo='],
    };
    const cleaned = validateAndMigrateSave(polluted);
    expect(cleaned.ok).toBe(true);
    expect(cleaned.data?.sketchedIds).toEqual(['sketch_lang_an_yen_1']);
    expect(cleaned.data?.npcAffinity.bac_nam).toBe(72);
    expect(cleaned.data?.fishCaughtCount).toBe(1);
    expect(cleaned.data?.petsGivenCount).toBe(1);
    expect(cleaned.data?.remediesGivenCount).toBe(1);
    expect(cleaned.data?.roadEventsCompletedCount).toBe(1);
    expect(cleaned.data?.rareItemsBought).toContain('den_long_ngoc');

    // Reject v5
    const future = validateAndMigrateSave({
      version: 5,
      playerPos: { x: 0, y: 4.2, z: -240 },
    });
    expect(future.ok).toBe(false);
    expect(future.futureVersion).toBe(5);
  });
});
