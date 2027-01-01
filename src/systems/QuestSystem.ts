import { getNpcDefById } from '../data/npcs';
import { QUESTS, QUEST_MAP } from '../data/quests';
import type { GameStateStore } from '../state/GameState';
import {
  ALL_QUEST_IDS,
  type NpcId,
  type NpcRuntimeSnapshot,
  type QuestGuideMarker,
  type QuestId,
  type QuestProgress,
  type Vec3,
} from '../types';
import {
  BEACON_POSITION,
  BELL_POSITION,
  COLLECTIBLES,
  DRUM_POSITION,
  LANDMARKS,
  POEM_STELE_POSITION,
  WHARF_LANTERN_POSITIONS,
} from '../world/TerrainHeight';

export interface ActiveQuestTrackerItem {
  id: QuestId;
  titleVi: string;
  status: QuestProgress['status'];
  giverNpcId: NpcId;
  progressTextVi: string;
  doneCount: number;
  totalCount: number;
}

/**
 * Pure-logic quest progression controller (zero Three.js imports).
 * Subscribes to EventBus world events, updates objectives cleanly across
 * all 8 quests, keeps `dialogueVars` synchronized for branching dialogue
 * conditions, and computes live `QuestGuideMarker[]` for map & proximity hints.
 */
export class QuestSystem {
  private readonly store: GameStateStore;
  private readonly unsubs: Array<() => void> = [];
  private disposed = false;

  constructor(store: GameStateStore) {
    this.store = store;
    this.store.registerQuestDefs(QUESTS);
    this.ensureConquerInvited();
    this.subscribe();
    this.syncAllFromState();
  }

  private subscribe(): void {
    const bus = this.store.getEventBus();
    this.unsubs.push(
      bus.on('collectible:picked', () => this.syncAllFromState()),
      bus.on('landmark:discovered', () => this.syncAllFromState()),
      bus.on('world:wharf_lantern_lit', () => this.syncAllFromState()),
      bus.on('world:bell_rung', () => this.syncAllFromState()),
      bus.on('world:drum_played', () => this.syncAllFromState()),
      bus.on('world:poem_read', () => this.syncAllFromState()),
      bus.on('world:incense_lit', () => this.syncAllFromState()),
      bus.on('world:wish_made', () => this.syncAllFromState()),
      bus.on('world:beacon_lit', () => {
        this.syncAllFromState();
        // If player lit the summit beacon with all 10 landmarks discovered,
        // celebrate gently with a sky-lantern toast.
        const snap = this.store.getSnapshot();
        if (snap.quests.q_conquer?.status === 'ready') {
          this.store.releaseSkyLantern({ ...BEACON_POSITION });
        }
      }),
    );
  }

  /** Gently invites the player into the grand exploration quest without overwriting completed state. */
  ensureConquerInvited(): void {
    const q = this.store.getQuest('q_conquer');
    if (q.status === 'available') {
      // Quietly activate without spamming a toast on boot screen
      this.store.setQuestStatus('q_conquer', 'active');
    }
  }

  /** Records meaningful NPC conversations (e.g., meeting Chú Ba for lantern oil in `q_wharf`). */
  notifyNpcTalked(npcId: NpcId): void {
    if (npcId === 'chu_ba') {
      const q = this.store.getQuest('q_wharf');
      if (q.status === 'active' || q.status === 'ready') {
        this.store.setDialogueVar('chu_ba_gave_oil', true);
      }
      this.syncAllFromState();
    }
  }

  /** Recomputes all quest objectives and synchronized dialogue vars from current state. */
  syncAllFromState(): void {
    if (this.disposed) return;

    this.ensureConquerInvited();
    const snap = this.store.getSnapshot();

    // Count collectibles by kind cleanly using TerrainHeight definitions
    const kindById = new Map(COLLECTIBLES.map((c) => [c.id, c.kind]));
    let lotusCount = 0;
    let herbCount = 0;
    let chimeCount = 0;
    let woodCount = 0;

    for (const id of snap.collectedIds) {
      const kind = kindById.get(id);
      if (kind === 'hoa_sen') lotusCount++;
      else if (kind === 'thao_duoc') herbCount++;
      else if (kind === 'chuong_gio') chimeCount++;
      else if (kind === 'go_khac') woodCount++;
    }

    const discoveredCount = snap.discoveredLandmarks.length;
    const lanternCount = snap.litLanternIds.length;
    const bellRungCount = snap.bellRungCount;
    const drumPlayedCount = snap.drumsPlayedCount ?? 0;
    const poemReadCount = snap.poemsReadCount ?? 0;
    const incenseLitCount = snap.incenseLitCount ?? 0;
    const wishMadeCount = snap.wishesMadeCount ?? 0;
    const beaconLit = snap.beaconLit;
    const chuBaGaveOil = snap.dialogueVars['chu_ba_gave_oil'] === true;

    // Update objectives for active/ready quests (track transition to 'ready' for toast)
    this.updateObjectiveWithReadyToast('q_tea', 'collect_lotus', lotusCount, 'Bác Năm');
    this.updateObjectiveWithReadyToast(
      'q_wharf',
      'talk_chu_ba',
      chuBaGaveOil ? 1 : 0,
      'Ông Hai',
    );
    this.updateObjectiveWithReadyToast(
      'q_wharf',
      'light_lanterns',
      lanternCount,
      'Ông Hai',
    );
    this.updateObjectiveWithReadyToast(
      'q_bell',
      'ring_bell',
      bellRungCount >= 1 ? 1 : 0,
      'Tiểu Sư Tịnh Tâm',
    );
    this.updateObjectiveWithReadyToast(
      'q_painter',
      'discover_landmarks',
      discoveredCount,
      'Họa Sĩ Minh Khôi',
    );
    this.updateObjectiveWithReadyToast('q_herbs', 'collect_herbs', herbCount, 'Bà Tư');
    this.updateObjectiveWithReadyToast('q_market', 'collect_wood', woodCount, 'Cô Đào');
    this.updateObjectiveWithReadyToast(
      'q_market',
      'play_drum',
      drumPlayedCount >= 1 ? 1 : 0,
      'Cô Đào',
    );
    this.updateObjectiveWithReadyToast(
      'q_blossom',
      'read_poem',
      poemReadCount >= 1 ? 1 : 0,
      'Cụ Đồ Thanh',
    );
    this.updateObjectiveWithReadyToast(
      'q_blossom',
      'collect_chimes',
      chimeCount,
      'Cụ Đồ Thanh',
    );
    this.updateObjectiveWithReadyToast(
      'q_conquer',
      'discover_all',
      discoveredCount,
      'Bác Năm',
    );
    this.updateObjectiveWithReadyToast(
      'q_conquer',
      'light_beacon',
      beaconLit ? 1 : 0,
      'Bác Năm',
    );

    // Sync concise variables for DialogueRunner expressions
    const refreshed = this.store.getSnapshot();
    for (const qId of ALL_QUEST_IDS) {
      this.store.setDialogueVar(`${qId}_status`, refreshed.quests[qId]?.status ?? 'available');
    }
    this.store.setDialogueVar('discovered_count', discoveredCount);
    this.store.setDialogueVar('lotus_count', lotusCount);
    this.store.setDialogueVar('herb_count', herbCount);
    this.store.setDialogueVar('chime_count', chimeCount);
    this.store.setDialogueVar('wood_count', woodCount);
    this.store.setDialogueVar('lantern_count', lanternCount);
    this.store.setDialogueVar('bell_rung_count', bellRungCount);
    this.store.setDialogueVar('drum_played_count', drumPlayedCount);
    this.store.setDialogueVar('poem_read_count', poemReadCount);
    this.store.setDialogueVar('incense_lit_count', incenseLitCount);
    this.store.setDialogueVar('wish_made_count', wishMadeCount);
    this.store.setDialogueVar('beacon_lit', beaconLit);
  }

  private updateObjectiveWithReadyToast(
    questId: QuestId,
    objectiveId: string,
    current: number,
    turnInNpcNameVi: string,
  ): void {
    const before = this.store.getQuest(questId);
    if (before.status !== 'active' && before.status !== 'ready') return;
    const changed = this.store.updateQuestObjective(questId, objectiveId, current);
    if (!changed) return;
    const after = this.store.getQuest(questId);
    if (before.status === 'active' && after.status === 'ready') {
      const def = QUEST_MAP[questId];
      this.store.showToast({
        titleVi: `Sẵn sàng trả nhiệm vụ: ${def.titleVi}`,
        messageVi: `Hãy về trò chuyện với ${turnInNpcNameVi}.`,
        kind: 'quest',
        durationMs: 4200,
      });
    }
  }

  /**
   * Computes live world-space guide markers for every remaining objective
   * of active/ready quests so maps, compass bars, and proximity HUD stay exact.
   */
  getActiveGuideMarkers(
    npcSnapshots: readonly NpcRuntimeSnapshot[],
  ): QuestGuideMarker[] {
    const snap = this.store.getSnapshot();
    const collected = new Set(snap.collectedIds);
    const discovered = new Set(snap.discoveredLandmarks);
    const litLanterns = new Set(snap.litLanternIds);
    const playerPos = snap.playerPos;

    const npcPosById = new Map<NpcId, Vec3>();
    for (const s of npcSnapshots) {
      npcPosById.set(s.id, s.position);
    }

    const resolveNpcPos = (npcId: NpcId): Vec3 => {
      const live = npcPosById.get(npcId);
      if (live) return { ...live };
      return { ...getNpcDefById(npcId).homePos };
    };

    const distSqXZ = (a: Vec3, b: Vec3): number => {
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      return dx * dx + dz * dz;
    };

    const nearestUndiscoveredLandmarks = (limit: number) =>
      LANDMARKS.filter((lm) => !discovered.has(lm.id))
        .sort((a, b) => distSqXZ(playerPos, a.waystonePos) - distSqXZ(playerPos, b.waystonePos))
        .slice(0, limit);

    const isObjDone = (questId: QuestId, objId: string): boolean => {
      const obj = snap.quests[questId]?.objectives.find((o) => o.id === objId);
      return obj?.done ?? false;
    };

    const markers: QuestGuideMarker[] = [];

    const addTurnIn = (questId: QuestId, npcId: NpcId, color = '#38a87e'): void => {
      const npcDef = getNpcDefById(npcId);
      markers.push({
        id: `guide_${questId}_turnin_${npcId}`,
        questId,
        labelVi: `Trả nhiệm vụ: ${npcDef.nameVi}`,
        subLabelVi: QUEST_MAP[questId].titleVi,
        kind: 'npc',
        position: resolveNpcPos(npcId),
        isTurnIn: true,
        color,
      });
    };

    // 1. q_tea — Hương Trà Làng Cũ
    const qTea = snap.quests.q_tea?.status;
    if (qTea === 'ready') {
      addTurnIn('q_tea', 'bac_nam');
    } else if (qTea === 'active') {
      for (const c of COLLECTIBLES) {
        if (c.kind === 'hoa_sen' && !collected.has(c.id)) {
          markers.push({
            id: `guide_q_tea_${c.id}`,
            questId: 'q_tea',
            labelVi: c.nameVi,
            subLabelVi: 'Hương Trà Làng Cũ',
            kind: 'collectible',
            position: { ...c.position },
            color: '#f472b6',
          });
        }
      }
    }

    // 2. q_wharf — Ánh Đèn Bến Đò
    const qWharf = snap.quests.q_wharf?.status;
    if (qWharf === 'ready') {
      addTurnIn('q_wharf', 'ong_hai');
    } else if (qWharf === 'active') {
      if (!isObjDone('q_wharf', 'talk_chu_ba') && snap.dialogueVars['chu_ba_gave_oil'] !== true) {
        markers.push({
          id: 'guide_q_wharf_chu_ba',
          questId: 'q_wharf',
          labelVi: 'Gặp Chú Ba lấy dầu đèn',
          subLabelVi: 'Ánh Đèn Bến Đò',
          kind: 'npc',
          position: resolveNpcPos('chu_ba'),
          color: '#f59e0b',
        });
      }
      if (!isObjDone('q_wharf', 'light_lanterns')) {
        for (const l of WHARF_LANTERN_POSITIONS) {
          if (!litLanterns.has(l.id)) {
            markers.push({
              id: `guide_q_wharf_${l.id}`,
              questId: 'q_wharf',
              labelVi: l.labelVi,
              subLabelVi: 'Ánh Đèn Bến Đò',
              kind: 'wharf_lantern',
              position: { ...l.position },
              color: '#fb923c',
            });
          }
        }
      }
    }

    // 3. q_bell — Tiếng Chuông Đỉnh Mây
    const qBell = snap.quests.q_bell?.status;
    if (qBell === 'ready') {
      addTurnIn('q_bell', 'tieu_su');
    } else if (qBell === 'active' && !isObjDone('q_bell', 'ring_bell')) {
      markers.push({
        id: 'guide_q_bell_bell',
        questId: 'q_bell',
        labelVi: 'Đại Hồng Chung',
        subLabelVi: 'Chùa Cổ Đỉnh Mây',
        kind: 'bell',
        position: { ...BELL_POSITION },
        color: '#f59e0b',
      });
    }

    // 4. q_painter — Bức Họa Thiên Lý
    const qPainter = snap.quests.q_painter?.status;
    if (qPainter === 'ready') {
      addTurnIn('q_painter', 'minh_khoi');
    } else if (qPainter === 'active' && !isObjDone('q_painter', 'discover_landmarks')) {
      for (const lm of nearestUndiscoveredLandmarks(3)) {
        markers.push({
          id: `guide_q_painter_${lm.id}`,
          questId: 'q_painter',
          labelVi: lm.nameVi,
          subLabelVi: 'Bức Họa Thiên Lý',
          kind: 'landmark',
          position: { ...lm.waystonePos },
          color: lm.accentColor,
        });
      }
    }

    // 5. q_herbs — Thảo Dược Trong Sương
    const qHerbs = snap.quests.q_herbs?.status;
    if (qHerbs === 'ready') {
      addTurnIn('q_herbs', 'ba_tu');
    } else if (qHerbs === 'active') {
      for (const c of COLLECTIBLES) {
        if (c.kind === 'thao_duoc' && !collected.has(c.id)) {
          markers.push({
            id: `guide_q_herbs_${c.id}`,
            questId: 'q_herbs',
            labelVi: c.nameVi,
            subLabelVi: 'Thảo Dược Trong Sương',
            kind: 'collectible',
            position: { ...c.position },
            color: '#4ade80',
          });
        }
      }
    }

    // 6. q_market — Nhịp Trống Chợ Phiên
    const qMarket = snap.quests.q_market?.status;
    if (qMarket === 'ready') {
      addTurnIn('q_market', 'co_dao');
    } else if (qMarket === 'active') {
      if (!isObjDone('q_market', 'collect_wood')) {
        for (const c of COLLECTIBLES) {
          if (c.kind === 'go_khac' && !collected.has(c.id)) {
            markers.push({
              id: `guide_q_market_${c.id}`,
              questId: 'q_market',
              labelVi: c.nameVi,
              subLabelVi: 'Nhịp Trống Chợ Phiên',
              kind: 'collectible',
              position: { ...c.position },
              color: '#f97316',
            });
          }
        }
      }
      if (!isObjDone('q_market', 'play_drum') && (snap.drumsPlayedCount ?? 0) < 1) {
        markers.push({
          id: 'guide_q_market_drum',
          questId: 'q_market',
          labelVi: 'Trống hội Chợ Phiên',
          subLabelVi: 'Nhịp Trống Chợ Phiên',
          kind: 'drum',
          position: { ...DRUM_POSITION },
          color: '#ef4444',
        });
      }
    }

    // 7. q_blossom — Thơ Cổ Vườn Đào
    const qBlossom = snap.quests.q_blossom?.status;
    if (qBlossom === 'ready') {
      addTurnIn('q_blossom', 'cu_do');
    } else if (qBlossom === 'active') {
      if (!isObjDone('q_blossom', 'read_poem') && (snap.poemsReadCount ?? 0) < 1) {
        markers.push({
          id: 'guide_q_blossom_stele',
          questId: 'q_blossom',
          labelVi: 'Bia Thơ Cổ',
          subLabelVi: 'Vườn Đào Thư Các',
          kind: 'poem_stele',
          position: { ...POEM_STELE_POSITION },
          color: '#f472b6',
        });
      }
      if (!isObjDone('q_blossom', 'collect_chimes')) {
        for (const c of COLLECTIBLES) {
          if (c.kind === 'chuong_gio' && !collected.has(c.id)) {
            markers.push({
              id: `guide_q_blossom_${c.id}`,
              questId: 'q_blossom',
              labelVi: c.nameVi,
              subLabelVi: 'Thơ Cổ Vườn Đào',
              kind: 'collectible',
              position: { ...c.position },
              color: '#38bdf8',
            });
          }
        }
      }
    }

    // 8. q_conquer — Chinh Phục Cố Hương
    const qConquer = snap.quests.q_conquer?.status;
    if (qConquer === 'ready') {
      addTurnIn('q_conquer', 'bac_nam', '#e5a94c');
    } else if (qConquer === 'active') {
      if (!snap.beaconLit) {
        markers.push({
          id: 'guide_q_conquer_beacon',
          questId: 'q_conquer',
          labelVi: 'Ngọn đèn Đài Vọng Cổ',
          subLabelVi: 'Chinh Phục Cố Hương',
          kind: 'beacon',
          position: { ...BEACON_POSITION },
          color: '#a78bfa',
        });
      }
      for (const lm of nearestUndiscoveredLandmarks(3)) {
        markers.push({
          id: `guide_q_conquer_${lm.id}`,
          questId: 'q_conquer',
          labelVi: lm.nameVi,
          subLabelVi: 'Chinh Phục Cố Hương',
          kind: 'landmark',
          position: { ...lm.waystonePos },
          color: lm.accentColor,
        });
      }
    }

    return markers;
  }

  /** Returns compact summaries of active & ready quests for the HUD tracker. */
  getActiveTrackerSummary(): ActiveQuestTrackerItem[] {
    const snap = this.store.getSnapshot();
    const out: ActiveQuestTrackerItem[] = [];

    for (const def of QUESTS) {
      const prog = snap.quests[def.id];
      if (!prog || (prog.status !== 'active' && prog.status !== 'ready')) continue;

      const totalCount = prog.objectives.reduce((s, o) => s + o.target, 0);
      const doneCount = prog.objectives.reduce((s, o) => s + o.current, 0);

      let progressTextVi: string;
      if (prog.status === 'ready') {
        progressTextVi = 'Quay về báo tin hoàn thành';
      } else {
        const nextObj = prog.objectives.find((o) => !o.done) ?? prog.objectives[0];
        progressTextVi = nextObj
          ? `${nextObj.descriptionVi} (${nextObj.current}/${nextObj.target})`
          : def.summaryVi;
      }

      out.push({
        id: def.id,
        titleVi: def.titleVi,
        status: prog.status,
        giverNpcId: def.giverNpcId,
        progressTextVi,
        doneCount,
        totalCount,
      });
    }

    // Show 'ready' quests first, then active side quests, then grand quest q_conquer
    out.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'ready' ? -1 : 1;
      if (a.id === 'q_conquer') return 1;
      if (b.id === 'q_conquer') return -1;
      return 0;
    });

    return out;
  }

  dispose(): void {
    this.disposed = true;
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;
  }
}
