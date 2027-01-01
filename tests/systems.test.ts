import { describe, expect, it } from 'vitest';
import { DIALOGUE_GRAPHS, getDialogueGraphForNpc } from '../src/data/dialogues';
import { CHATTER_SCRIPTS } from '../src/data/npcChatter';
import { NPCS, STORY_NPCS_LIST } from '../src/data/npcs';
import { QUESTS } from '../src/data/quests';
import { NpcSocialBrain } from '../src/entities/NpcManager';
import { EventBus, type GameEventMap } from '../src/state/EventBus';
import { GameStateStore, INITIAL_PLAYER_SPAWN } from '../src/state/GameState';
import {
  CURRENT_SAVE_VERSION,
  SAVE_BACKUP_KEY,
  SAVE_STORAGE_KEY,
  SaveSystem,
  validateAndMigrateSave,
  type KeyValueStorage,
} from '../src/state/SaveSystem';
import {
  DialogueRunner,
  evaluateConditionExpression,
  validateDialogueGraphs,
} from '../src/systems/DialogueRunner';
import { QuestSystem } from '../src/systems/QuestSystem';
import {
  ALL_LANDMARK_IDS,
  ALL_QUEST_IDS,
  type DialogueGraph,
  type NpcBubbleEvent,
  type SaveDataV1,
} from '../src/types';
import { CollisionWorld } from '../src/world/CollisionWorld';
import {
  BEACON_POSITION,
  BELL_POSITION,
  BRIDGE_SPEC,
  COLLECTIBLES,
  DRUM_POSITION,
  INCENSE_POSITION,
  LANDMARKS,
  PLAYABLE_HALF_SIZE,
  POEM_STELE_POSITION,
  ROADS,
  SCHOLAR_PAVILION_SPEC,
  SEAT_SPOTS,
  STATIC_COLLIDERS,
  TEMPLE_INTERIOR_SPEC,
  WATER_LEVEL,
  WATERFALL_SPEC,
  WHARF_LANTERN_POSITIONS,
  WHARF_SPEC,
  WISHING_STONE_POSITION,
  WORLD_HALF_SIZE,
  buildStaticBaseColliders,
  getBridgeDeckHeight,
  getInteriorAt,
  getRiverCenterX,
  getRiverDistance,
  getRoadDistance,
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

describe('CollisionWorld spatial hash, circle + OBB pushout & raycast', () => {
  it('pushes circles smoothly out of circle & rotated OBB colliders and corners', () => {
    const world = new CollisionWorld(8);
    world.addCircle('tree_a', 10, 10, 2.0, 'tree');
    world.addBox('wall_rot', 25, 0, 3.0, 0.5, Math.PI / 4, 'wall');
    world.addBox('corner_h', -10, 0, 4.0, 0.5, 0, 'wall');
    world.addBox('corner_v', -14, -4, 0.5, 4.0, 0, 'wall');
    expect(world.getCount()).toBe(4);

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
  });

  it('raycastSegment hits circles and rotated OBBs accurately and honors ignoreTags', () => {
    const world = new CollisionWorld(8);
    world.addCircle('pillar', 10, 0, 1.5, 'prop');
    world.addBox('screen_wall', 20, 0, 0.5, 3.0, Math.PI / 6, 'wall');

    const hitCircle = world.raycastSegment(0, 0, 25, 0);
    expect(hitCircle.hit).toBe(true);
    expect(hitCircle.id).toBe('pillar');
    expect(hitCircle.x).toBeCloseTo(8.5, 3);

    // Ignore 'prop' -> passes through pillar and hits rotated OBB wall
    const hitWall = world.raycastSegment(0, 0, 25, 0, new Set(['prop']));
    expect(hitWall.hit).toBe(true);
    expect(hitWall.id).toBe('screen_wall');
    expect(hitWall.t).toBeGreaterThan(0.5);
    expect(hitWall.t).toBeLessThan(1.0);

    // Ignore both -> clear ray
    const clear = world.raycastSegment(0, 0, 25, 0, new Set(['prop', 'wall']));
    expect(clear.hit).toBe(false);
    expect(clear.t).toBe(1);
  });
});

describe('TerrainHeight Đại Thung Lũng (800m, 10 landmarks, walk-in interiors)', () => {
  it('is deterministic, spans 800m, and routes river under cau_da_reu bridge & wharf over water', () => {
    expect(WORLD_HALF_SIZE).toBe(400);
    expect(PLAYABLE_HALF_SIZE).toBe(340);
    expect(LANDMARKS.length).toBe(10);
    expect(ALL_LANDMARK_IDS.length).toBe(10);

    const h1 = getTerrainHeight(12.5, -34.2);
    const h2 = getTerrainHeight(12.5, -34.2);
    expect(h1).toBe(h2);

    // River passes directly under bridge center (52, -62)
    expect(getRiverCenterX(BRIDGE_SPEC.center.z)).toBeCloseTo(BRIDGE_SPEC.center.x, 1);
    expect(getRiverDistance(BRIDGE_SPEC.center.x, BRIDGE_SPEC.center.z)).toBeLessThan(0.5);

    const deckY = getBridgeDeckHeight(BRIDGE_SPEC.center.x, BRIDGE_SPEC.center.z);
    const riverBedY = getTerrainHeight(BRIDGE_SPEC.center.x, BRIDGE_SPEC.center.z);
    expect(deckY).not.toBeNull();
    expect(deckY!).toBeGreaterThan(WATER_LEVEL + 3.5);
    expect(riverBedY).toBeLessThan(WATER_LEVEL - 1.5);
    expect(getWalkableHeight(BRIDGE_SPEC.center.x, BRIDGE_SPEC.center.z)).toBeCloseTo(deckY!, 4);
    expect(getSurfaceType(BRIDGE_SPEC.center.x, BRIDGE_SPEC.center.z)).toBe('stone');

    // Wharf pier extends over river water cleanly
    const tipX = WHARF_SPEC.tipPos.x;
    const tipZ = WHARF_SPEC.tipPos.z;
    expect(getTerrainHeight(tipX, tipZ)).toBeLessThan(WATER_LEVEL - 1.0);
    expect(getWalkableHeight(tipX, tipZ)).toBeCloseTo(WHARF_SPEC.deckY, 3);
    expect(getSurfaceType(tipX, tipZ)).toBe('wood');

    // Waterfall pool carved below poolLevel & cliff wall behind it
    expect(
      getTerrainHeight(WATERFALL_SPEC.poolCenter.x, WATERFALL_SPEC.poolCenter.z),
    ).toBeLessThan(WATERFALL_SPEC.poolLevel - 1.0);
    expect(
      getTerrainHeight(WATERFALL_SPEC.cliffCenter.x, WATERFALL_SPEC.cliffCenter.z),
    ).toBeGreaterThan(22);
  });

  it('keeps walk-in temple & scholar pavilion doorways unblocked while side/front walls block', () => {
    const world = new CollisionWorld(8);
    buildStaticBaseColliders(world);

    for (const spec of [TEMPLE_INTERIOR_SPEC, SCHOLAR_PAVILION_SPEC]) {
      // Smooth walkable approach up the ramp and onto interior floor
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
      expect(getSurfaceType(spec.center.x, spec.center.z)).toBe('wood');
      expect(getInteriorAt(spec.center.x, spec.center.z)?.id).toBe(spec.id);

      // Doorway center path completely clear for player radius 0.48
      for (let z = spec.center.z + spec.halfD + 2.5; z >= spec.center.z - 0.5; z -= 0.4) {
        const move = world.resolveCircleMove(spec.center.x, z, 0.48);
        expect(move.collided).toBe(false);
      }

      // Solid front wall segments left/right of doorway & side walls MUST block
      const frontWallLeftX = spec.center.x - spec.doorWidth * 0.5 - 1.2;
      const frontWallRightX = spec.center.x + spec.doorWidth * 0.5 + 1.2;
      expect(world.isPointBlocked(frontWallLeftX, spec.center.z + spec.halfD, 0.4)).toBe(true);
      expect(world.isPointBlocked(frontWallRightX, spec.center.z + spec.halfD, 0.4)).toBe(true);
      expect(world.isPointBlocked(spec.center.x - spec.halfW, spec.center.z, 0.4)).toBe(true);
      expect(world.isPointBlocked(spec.center.x + spec.halfW, spec.center.z, 0.4)).toBe(true);
      expect(world.isPointBlocked(spec.center.x, spec.center.z - spec.halfD, 0.4)).toBe(true);
    }
  });

  it('grounds all 24 collectibles and 14 seats (3 interior) cleanly & unblocked', () => {
    const world = new CollisionWorld(8);
    buildStaticBaseColliders(world);

    expect(COLLECTIBLES.length).toBe(24);
    for (const col of COLLECTIBLES) {
      const groundY = getWalkableHeight(col.position.x, col.position.z);
      expect(col.position.y).toBeGreaterThan(WATER_LEVEL + 0.1);
      expect(isInWaterfallPool(col.position.x, col.position.z)).toBe(false);
      expect(col.position.y - groundY).toBeGreaterThanOrEqual(0.25);
      expect(col.position.y - groundY).toBeLessThanOrEqual(0.6);
      expect(world.isPointBlocked(col.position.x, col.position.z, 0.4)).toBe(false);
    }

    expect(SEAT_SPOTS.length).toBe(14);
    const interiorSeats = SEAT_SPOTS.filter((s) => s.interior);
    expect(interiorSeats.length).toBe(3);
    for (const seat of SEAT_SPOTS) {
      expect(seat.position.y).toBeCloseTo(getWalkableHeight(seat.position.x, seat.position.z), 3);
      expect(world.isPointBlocked(seat.position.x, seat.position.z, 0.35)).toBe(false);
      if (seat.interior) {
        const inside = getInteriorAt(seat.position.x, seat.position.z);
        expect(inside).not.toBeNull();
        expect(seat.position.y).toBeCloseTo(inside!.floorY, 3);
      }
    }

    // Road splines & static circles stay cleanly separated
    expect(ROADS.length).toBeGreaterThanOrEqual(10);
    for (const c of STATIC_COLLIDERS) {
      expect(getRoadDistance(c.x, c.z)).toBeGreaterThan(c.radius + 1.0);
      expect(
        Math.hypot(c.x - INITIAL_PLAYER_SPAWN.x, c.z - INITIAL_PLAYER_SPAWN.z),
      ).toBeGreaterThan(c.radius + 2.0);
    }
  });
});

describe('50 NPCs, 44+ chatter scripts, 8 quests & dialogue validation', () => {
  it('defines 50 NPCs (10 story + 40 villagers), 44+ chatter scripts, and 8 quests', () => {
    expect(NPCS.length).toBe(50);
    expect(STORY_NPCS_LIST.length).toBe(10);
    expect(NPCS.filter((n) => !n.isStoryNpc).length).toBe(40);
    expect(CHATTER_SCRIPTS.length).toBeGreaterThanOrEqual(44);
    expect(QUESTS.length).toBe(8);
    expect(ALL_QUEST_IDS.length).toBe(8);
  });

  it('validates all 10 story dialogue graphs AND all 50 NPC graphs with zero errors', () => {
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

  it('evaluates whitelisted boolean/comparison expressions safely & runs DialogueRunner', () => {
    const vars = { lotus: 3, hasOil: true, name: 'chu_ba', visited: false };
    expect(evaluateConditionExpression('lotus >= 3 && hasOil', vars)).toBe(true);
    expect(evaluateConditionExpression("name == 'chu_ba' && !visited", vars)).toBe(true);
    expect(evaluateConditionExpression('lotus < 2 || visited', vars)).toBe(false);

    const bus = new EventBus<GameEventMap>();
    const store = new GameStateStore(bus);
    const quests = new QuestSystem(store);
    const runner = new DialogueRunner(store, quests, DIALOGUE_GRAPHS);

    // Works for both story NPC and ambient villager
    const storyView = runner.start('co_dao');
    expect(storyView).not.toBeNull();
    expect(runner.isOpen()).toBe(true);
    runner.close();

    const villager = NPCS.find((n) => !n.isStoryNpc)!;
    const villagerView = runner.start(villager.id);
    expect(villagerView).not.toBeNull();
    expect(villagerView?.choices.length).toBeGreaterThan(0);
    runner.close();
    quests.dispose();
  });
});

describe('QuestSystem progression & getActiveGuideMarkers()', () => {
  it('tracks q_tea, q_market, q_blossom, q_wharf, q_bell & q_conquer (10 landmarks)', () => {
    const bus = new EventBus<GameEventMap>();
    const store = new GameStateStore(bus);
    const quests = new QuestSystem(store);
    const brain = new NpcSocialBrain(NPCS, {
      onBubbleShow: () => {},
      onBubbleHide: () => {},
      onChatWitnessed: () => {},
    });
    const npcSnaps = brain.getSnapshots();

    // q_conquer starts active and produces landmark + beacon guide markers
    expect(store.getQuest('q_conquer').status).toBe('active');
    const conquerMarkers = quests
      .getActiveGuideMarkers(npcSnaps)
      .filter((m) => m.questId === 'q_conquer');
    expect(conquerMarkers.some((m) => m.kind === 'landmark')).toBe(true);
    expect(conquerMarkers.some((m) => m.kind === 'beacon')).toBe(true);

    // q_tea -> guide markers show lotus collectibles, then turn-in to bac_nam
    expect(store.startQuest('q_tea')).toBe(true);
    const teaActiveMarkers = quests
      .getActiveGuideMarkers(npcSnaps)
      .filter((m) => m.questId === 'q_tea');
    expect(teaActiveMarkers.some((m) => m.kind === 'collectible')).toBe(true);
    for (const item of COLLECTIBLES.filter((c) => c.kind === 'hoa_sen').slice(0, 3)) {
      store.collectItem(item.id, item.kind, item.nameVi);
    }
    expect(store.getQuest('q_tea').status).toBe('ready');
    const teaTurnIn = quests
      .getActiveGuideMarkers(npcSnaps)
      .filter((m) => m.questId === 'q_tea');
    expect(teaTurnIn.some((m) => m.isTurnIn && m.kind === 'npc')).toBe(true);
    expect(store.completeQuest('q_tea')).toBe(true);

    // q_market -> drum + 3 go_khac -> turn-in to co_dao
    expect(store.startQuest('q_market')).toBe(true);
    const marketMarkers = quests
      .getActiveGuideMarkers(npcSnaps)
      .filter((m) => m.questId === 'q_market');
    expect(marketMarkers.some((m) => m.kind === 'drum')).toBe(true);
    expect(marketMarkers.some((m) => m.kind === 'collectible')).toBe(true);
    store.playDrum({ ...DRUM_POSITION });
    for (const item of COLLECTIBLES.filter((c) => c.kind === 'go_khac').slice(0, 3)) {
      store.collectItem(item.id, item.kind, item.nameVi);
    }
    expect(store.getQuest('q_market').status).toBe('ready');
    expect(
      quests.getActiveGuideMarkers(npcSnaps).some((m) => m.questId === 'q_market' && m.isTurnIn),
    ).toBe(true);
    expect(store.completeQuest('q_market')).toBe(true);

    // q_blossom -> poem_stele + 2 chuong_gio -> turn-in to cu_do
    expect(store.startQuest('q_blossom')).toBe(true);
    const blossomMarkers = quests
      .getActiveGuideMarkers(npcSnaps)
      .filter((m) => m.questId === 'q_blossom');
    expect(blossomMarkers.some((m) => m.kind === 'poem_stele')).toBe(true);
    expect(blossomMarkers.some((m) => m.kind === 'collectible')).toBe(true);
    store.readPoem({ ...POEM_STELE_POSITION });
    for (const item of COLLECTIBLES.filter((c) => c.kind === 'chuong_gio').slice(0, 2)) {
      store.collectItem(item.id, item.kind, item.nameVi);
    }
    expect(store.getQuest('q_blossom').status).toBe('ready');
    expect(
      quests.getActiveGuideMarkers(npcSnaps).some((m) => m.questId === 'q_blossom' && m.isTurnIn),
    ).toBe(true);
    expect(store.completeQuest('q_blossom')).toBe(true);

    // q_wharf & q_bell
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

    // q_conquer requires all 10 landmarks + beacon
    for (const lm of LANDMARKS) {
      store.discoverLandmark(lm.id);
    }
    store.lightSummitBeacon({ ...BEACON_POSITION });
    expect(store.getQuest('q_conquer').status).toBe('ready');
    expect(store.completeQuest('q_conquer')).toBe(true);

    quests.dispose();
  });
});

describe('SaveSystem v2 persistence, v1 -> v2 migration & recovery', () => {
  it('migrates legacy v1 saves cleanly to v2 preserving progress and initializing new fields', () => {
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

    const outcome = validateAndMigrateSave(legacyV1);
    expect(outcome.ok).toBe(true);
    expect(outcome.data?.version).toBe(CURRENT_SAVE_VERSION);
    expect(outcome.data?.discoveredLandmarks).toEqual([
      'lang_an_yen',
      'cau_da_reu',
      'chua_co_dinh_may',
    ]);
    expect(outcome.data?.collectedIds).toEqual(['col_sen_1', 'col_thao_1']);
    expect(outcome.data?.quests.q_tea.status).toBe('completed');
    expect(outcome.data?.quests.q_wharf.status).toBe('active');
    expect(outcome.data?.quests.q_market.status).toBe('available');
    expect(outcome.data?.quests.q_blossom.status).toBe('available');
    expect(outcome.data?.cameraMode).toBe('third_person');
    expect(outcome.data?.incenseLitCount).toBe(0);
    expect(outcome.data?.drumsPlayedCount).toBe(0);
    expect(outcome.data?.wishesMadeCount).toBe(0);
    expect(outcome.data?.poemsReadCount).toBe(0);
    expect(outcome.data?.seatsRestedCount).toBe(0);
  });

  it('round-trips v2 save data including cameraMode and Expansion 2.0 activity counters', () => {
    const storage = createMemoryStorage();
    const saver = new SaveSystem(storage);
    const store = new GameStateStore(new EventBus<GameEventMap>());

    store.discoverLandmark('cho_phien');
    store.setCameraMode('first_person');
    store.lightIncense({ ...INCENSE_POSITION });
    store.playDrum({ ...DRUM_POSITION });
    store.makeWish({ ...WISHING_STONE_POSITION });
    store.readPoem({ ...POEM_STELE_POSITION });
    store.restAtSeat('seat_temple_cushion_left');

    expect(saver.save(store.toSaveData()).ok).toBe(true);
    const loaded = saver.load();
    expect(loaded.ok).toBe(true);
    expect(loaded.source).toBe('primary');
    expect(loaded.data?.version).toBe(2);
    expect(loaded.data?.discoveredLandmarks).toContain('cho_phien');
    expect(loaded.data?.cameraMode).toBe('first_person');
    expect(loaded.data?.incenseLitCount).toBe(1);
    expect(loaded.data?.drumsPlayedCount).toBe(1);
    expect(loaded.data?.wishesMadeCount).toBe(1);
    expect(loaded.data?.poemsReadCount).toBe(1);
    expect(loaded.data?.seatsRestedCount).toBe(1);
  });

  it('falls back to .bak when primary save is corrupted and refuses v > 2', () => {
    const storage = createMemoryStorage();
    const saver = new SaveSystem(storage);
    const store = new GameStateStore(new EventBus<GameEventMap>());

    store.discoverLandmark('cau_da_reu');
    expect(saver.save(store.toSaveData()).ok).toBe(true);
    store.discoverLandmark('vuon_dao');
    expect(saver.save(store.toSaveData()).ok).toBe(true);
    expect(storage.getItem(SAVE_BACKUP_KEY)).not.toBeNull();

    // Corrupt primary slot
    storage.setItem(SAVE_STORAGE_KEY, '{"version": 2, "broken');
    const loaded = saver.load();
    expect(loaded.ok).toBe(true);
    expect(loaded.source).toBe('backup');
    expect(loaded.usedBackup).toBe(true);
    expect(loaded.data?.discoveredLandmarks).toContain('cau_da_reu');
    expect(loaded.data?.discoveredLandmarks).not.toContain('vuon_dao');

    // Future version (> 2) refused without silent downgrade
    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({ version: CURRENT_SAVE_VERSION + 1, playerPos: { x: 0, y: 4, z: 0 } }),
    );
    const future = saver.load();
    expect(future.ok).toBe(false);
    expect(future.futureVersion).toBe(CURRENT_SAVE_VERSION + 1);
  });
});

describe('NpcSocialBrain spatial-hash pairing, bubble cap & interrupt/resume', () => {
  it('pairs neighbors across 50 NPCs, enforces <= 4 bubbles within 38m, and handles player interrupt/resume', () => {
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

    const playerNearVillage = { ...INITIAL_PLAYER_SPAWN };
    const dt = 0.05;
    let elapsed = 0;

    for (let i = 0; i < 320; i++) {
      elapsed += dt;
      brain.step(dt, elapsed, playerNearVillage, 'day', world);
    }

    expect(shownBubbles.length).toBeGreaterThanOrEqual(2);
    expect(witnessedCount).toBeGreaterThanOrEqual(1);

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
