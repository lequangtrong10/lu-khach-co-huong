import * as THREE from 'three';
import { AudioEngine } from './audio/AudioEngine';
import { DIALOGUE_GRAPHS } from './data/dialogues';
import { QUESTS } from './data/quests';
import { CameraRig } from './entities/CameraRig';
import { NpcManager, type ActiveConversationInfo } from './entities/NpcManager';
import { PlayerController, type InteractableCandidate } from './entities/PlayerController';
import { eventBus } from './state/EventBus';
import { gameState, getTimePhase } from './state/GameState';
import { saveSystem } from './state/SaveSystem';
import { DialogueRunner } from './systems/DialogueRunner';
import { QuestSystem } from './systems/QuestSystem';
import type {
  CameraViewMode,
  GameStateSnapshot,
  InteractableTarget,
  LandmarkId,
  NpcBubbleEvent,
  NpcId,
  NpcRuntimeSnapshot,
  QuestGuideMarker,
  TimeOfDayPhase,
  WorldCollisionCircle,
} from './types';
import { UIManager, type QuestTrackerInfo } from './ui/UIManager';
import { AtmosphereManager } from './world/Atmosphere';
import {
  BEACON_POSITION,
  BELL_POSITION,
  COLLECTIBLES,
  DRUM_POSITION,
  INCENSE_POSITION,
  LANDMARKS,
  POEM_STELE_POSITION,
  SEAT_SPOTS,
  WISHING_STONE_POSITION,
  getGroundedPos,
  getLandmarkById,
  getNearestLandmark,
  getWalkableHeight,
} from './world/TerrainHeight';
import { WorldManager } from './world/WorldBuilder';

// ---------------------------------------------------------------------------
// Constants & Helpers
// ---------------------------------------------------------------------------

const DAY_CYCLE_HOURS_PER_SEC = 24 / 600; // 10 minutes per full 24h cycle
const AUTOSAVE_INTERVAL_SEC = 60;
const GUIDE_REFRESH_INTERVAL_SEC = 0.2; // 5 Hz calm cadence for moving NPC markers
const COLLECTIBLE_BY_ID = new Map(COLLECTIBLES.map((c) => [c.id, c]));
const SEAT_BY_ID = new Map(SEAT_SPOTS.map((s) => [s.id, s]));

const POEM_COUPLETS: readonly string[] = [
  '“Đào rơi trước gác hương còn đọng, / Mây trắng lưng đèo gió vẫn ngân.”',
  '“Một tiếng chuông chùa tan sương sớm, / Đôi bờ sông biếc giữ hồn quê.”',
  '“Thác bạc tuôn dài theo vách đá, / Lữ khách dừng chân gửi mộng lành.”',
];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

interface DebugGameBridge {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  getSnapshot: () => GameStateSnapshot;
  getNpcSnapshots: () => NpcRuntimeSnapshot[];
  getNpcCount: () => number;
  getLandmarkCount: () => number;
  getColliderCount: () => number;
  getCameraMode: () => CameraViewMode;
  setCameraMode: (mode: CameraViewMode) => void;
  getActiveGuideMarkers: () => QuestGuideMarker[];
  isPlayerSitting: () => boolean;
  getActiveConversations: () => ActiveConversationInfo[];
  getWorldCounts: () => ReturnType<WorldManager['getDebugCounts']>;
  getAudioEnergy: () => number;
  isAudioUnlocked: () => boolean;
  getInteractables: () => InteractableCandidate[];
  getInteractableAnchors: () => InteractableCandidate[];
  setHour: (h: number) => void;
  teleportTo: (x: number, z: number, yaw?: number) => void;
  teleportToLandmark: (id: LandmarkId) => void;
  triggerBell: () => void;
  triggerBeacon: () => void;
  saveNow: () => boolean;
  getTimePhase: () => TimeOfDayPhase;
}

declare global {
  interface Window {
    __GAME__?: DebugGameBridge;
  }
}

// ---------------------------------------------------------------------------
// Application Bootstrap
// ---------------------------------------------------------------------------

function bootstrap(): void {
  const appRootEl = document.getElementById('app');
  const canvasEl = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!appRootEl || !canvasEl) {
    throw new Error('Không tìm thấy #app hoặc #game-canvas trong index.html.');
  }
  const appRoot: HTMLElement = appRootEl;
  const canvas: HTMLCanvasElement = canvasEl;

  // Renderer (preserveDrawingBuffer: true for Photo Mode PNG capture & Playwright screenshots)
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  // Scene & Camera (far = 820 for 800m Đại Thung Lũng + 580m sky dome)
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    55,
    Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
    0.2,
    820,
  );

  // Core Managers & Unified CollisionWorld
  const atmosphere = new AtmosphereManager(scene, renderer);
  const worldManager = new WorldManager(scene, gameState);
  const collisionWorld = worldManager.getCollisionWorld();

  const player = new PlayerController(scene, gameState);
  player.setCollisionWorld(collisionWorld);

  const cameraRig = new CameraRig(camera, canvas);
  cameraRig.setCollisionWorld(collisionWorld);

  const audio = new AudioEngine(gameState);
  const questSystem = new QuestSystem(gameState);
  const dialogueRunner = new DialogueRunner(gameState, questSystem, DIALOGUE_GRAPHS);
  const npcManager = new NpcManager(scene, gameState, questSystem, collisionWorld);

  let activeDialogueNpcId: NpcId | null = null;
  let lastAutosaveElapsed = 0;
  let lastGuideRefreshElapsed = -1;
  let guideDirty = true;
  let latestGuideMarkers: QuestGuideMarker[] = [];
  let contextLost = false;
  let rafId: number | null = null;

  // Live NPC bubbles tracked via EventBus for smooth viewport projection
  const activeBubbles = new Map<NpcId, NpcBubbleEvent>();

  function applyCameraMode(mode: CameraViewMode): void {
    gameState.setCameraMode(mode);
    if (cameraRig.getViewMode() !== mode) {
      cameraRig.setViewMode(mode);
    }
    player.setFirstPersonHidden(mode === 'first_person');
  }

  cameraRig.setOnViewModeChange((mode) => {
    applyCameraMode(mode);
  });

  function refreshGuideMarkers(npcSnapshots?: NpcRuntimeSnapshot[]): void {
    const snaps = npcSnapshots ?? npcManager.getNpcSnapshots();
    latestGuideMarkers = questSystem.getActiveGuideMarkers(snaps);
    worldManager.setQuestGuideMarkers(latestGuideMarkers);
    guideDirty = false;
  }

  function performSave(silent = false): boolean {
    const res = saveSystem.save(gameState.toSaveData());
    ui.setHasSave(saveSystem.hasSave());
    eventBus.emit('save:status', {
      action: 'save',
      ok: res.ok,
      source: 'primary',
      messageVi: res.ok
        ? 'Đã lưu hành trình cố hương.'
        : res.error ?? 'Không thể lưu hành trình.',
    });
    if (!silent) {
      gameState.showToast({
        titleVi: res.ok ? 'Đã lưu hành trình' : 'Lưu thất bại',
        messageVi: res.ok
          ? 'Tiến trình của bạn đã được lưu an toàn.'
          : res.error,
        kind: 'save',
        durationMs: 2600,
      });
    }
    return res.ok;
  }

  function refreshQuestTracker(): void {
    const items = questSystem.getActiveTrackerSummary();
    if (items.length === 0) {
      ui.setQuestTracker(null);
      return;
    }
    const top = items[0];
    const tracker: QuestTrackerInfo = {
      title: top.titleVi,
      subtitle: top.progressTextVi,
      current: top.doneCount,
      target: Math.max(1, top.totalCount),
    };
    ui.setQuestTracker(tracker);
  }

  function closeActiveDialogue(): void {
    const npcId = activeDialogueNpcId;
    activeDialogueNpcId = null;
    dialogueRunner.close();
    if (npcId) {
      npcManager.endPlayerInteraction(npcId);
    }
  }

  function capturePhotoPng(): void {
    // Render crisp current frame before snapshot
    renderer.render(scene, camera);
    try {
      const dataUrl = renderer.domElement.toDataURL('image/png');
      const link = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      link.download = `lu-khach-co-huong-${stamp}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // Headless or restricted download environment: still count photo & chime
    }
    const total = gameState.incrementPhotosTaken();
    audio.playCue('chime_collect', undefined, 0.7);
    gameState.showToast({
      titleVi: 'Đã lưu bức ảnh kỷ niệm',
      messageVi: `Tổng cộng ${total} bức ảnh cố hương.`,
      kind: 'info',
      durationMs: 2800,
    });
  }

  const ui = new UIManager(appRoot, gameState, {
    onStartNew: () => {
      audio.unlock();
      audio.playCue('ui_click');
      gameState.resetNewGame();
      questSystem.ensureConquerInvited();
      questSystem.syncAllFromState();
      worldManager.syncFromState();
      player.syncFromState();
      npcManager.syncFromState();
      activeBubbles.clear();
      applyCameraMode(gameState.getSnapshot().cameraMode);
      gameState.setStarted(true);
      cameraRig.setTitleMode(false);
      cameraRig.snapBehind(player.getPosition(), player.getYaw());
      refreshQuestTracker();
      refreshGuideMarkers();
      lastAutosaveElapsed = elapsedSec;
      performSave(true);
    },
    onContinue: () => {
      audio.unlock();
      audio.playCue('ui_click');
      const loaded = saveSystem.load();
      if (loaded.ok && loaded.data) {
        gameState.applySaveData(loaded.data);
        if (loaded.usedBackup) {
          gameState.showToast({
            titleVi: 'Khôi phục từ bản sao lưu',
            messageVi: loaded.error ?? 'Đã nạp bản lưu dự phòng gần nhất.',
            kind: 'save',
            durationMs: 4200,
          });
        }
      } else if (loaded.futureVersion !== undefined) {
        gameState.showToast({
          titleVi: 'Không thể nạp bản lưu mới hơn',
          messageVi: loaded.error,
          kind: 'save',
          durationMs: 5000,
        });
        return;
      } else {
        gameState.resetNewGame();
      }
      questSystem.syncAllFromState();
      questSystem.ensureConquerInvited();
      worldManager.syncFromState();
      player.syncFromState();
      npcManager.syncFromState();
      activeBubbles.clear();
      applyCameraMode(gameState.getSnapshot().cameraMode);
      gameState.setStarted(true);
      cameraRig.setTitleMode(false);
      cameraRig.snapBehind(player.getPosition(), player.getYaw());
      refreshQuestTracker();
      refreshGuideMarkers();
      lastAutosaveElapsed = elapsedSec;
    },
    onDialogueAdvance: () => {
      audio.playCue('ui_click');
      const next = dialogueRunner.advance();
      if (!next && activeDialogueNpcId) {
        npcManager.endPlayerInteraction(activeDialogueNpcId);
        activeDialogueNpcId = null;
      }
    },
    onDialogueChoose: (choiceId: string) => {
      audio.playCue('ui_click');
      const next = dialogueRunner.chooseById(choiceId);
      if (!next && activeDialogueNpcId) {
        npcManager.endPlayerInteraction(activeDialogueNpcId);
        activeDialogueNpcId = null;
      }
    },
    onDialogueClose: () => {
      audio.playCue('ui_close');
      closeActiveDialogue();
    },
    onSave: () => {
      audio.playCue('ui_click');
      performSave(false);
    },
    onExportSave: () => {
      audio.playCue('ui_click');
      const json = saveSystem.exportJson(gameState.toSaveData());
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lu-khach-co-huong-save.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      gameState.showToast({
        titleVi: 'Đã xuất tệp lưu JSON',
        messageVi: 'Tệp lu-khach-co-huong-save.json đã được tải xuống.',
        kind: 'save',
        durationMs: 3000,
      });
    },
    onImportSave: (rawJson: string) => {
      audio.playCue('ui_click');
      const res = saveSystem.importJson(rawJson);
      if (!res.ok || !res.data) {
        gameState.showToast({
          titleVi: 'Nhập tệp lưu thất bại',
          messageVi: res.error ?? 'Tệp JSON không hợp lệ.',
          kind: 'save',
          durationMs: 4200,
        });
        return;
      }
      closeActiveDialogue();
      gameState.applySaveData(res.data);
      saveSystem.save(res.data);
      ui.setHasSave(saveSystem.hasSave());
      questSystem.syncAllFromState();
      questSystem.ensureConquerInvited();
      worldManager.syncFromState();
      player.syncFromState();
      npcManager.syncFromState();
      applyCameraMode(gameState.getSnapshot().cameraMode);
      cameraRig.snapBehind(player.getPosition(), player.getYaw());
      refreshQuestTracker();
      refreshGuideMarkers();
      gameState.showToast({
        titleVi: 'Đã nhập hành trình thành công',
        messageVi: 'Thế giới đã được đồng bộ theo tệp lưu.',
        kind: 'save',
        durationMs: 3400,
      });
    },
    onResetGame: () => {
      audio.playCue('ui_click');
      closeActiveDialogue();
      saveSystem.clear();
      ui.setHasSave(false);
      gameState.resetNewGame();
      questSystem.ensureConquerInvited();
      questSystem.syncAllFromState();
      worldManager.syncFromState();
      player.syncFromState();
      npcManager.syncFromState();
      activeBubbles.clear();
      applyCameraMode(gameState.getSnapshot().cameraMode);
      cameraRig.snapBehind(player.getPosition(), player.getYaw());
      refreshQuestTracker();
      refreshGuideMarkers();
      eventBus.emit('save:status', {
        action: 'reset',
        ok: true,
        source: 'none',
        messageVi: 'Đã khởi tạo lại hành trình mới.',
      });
      gameState.showToast({
        titleVi: 'Đã đặt lại hành trình',
        messageVi: 'Chào mừng bạn trở về Làng An Yên.',
        kind: 'info',
        durationMs: 3200,
      });
    },
    onCapturePhoto: () => {
      capturePhotoPng();
    },
    onTogglePause: () => {
      const snap = gameState.getSnapshot();
      if (!snap.started) return;
      if (snap.activeModal === 'pause') {
        audio.playCue('ui_close');
        gameState.setActiveModal('none');
      } else if (snap.activeModal === 'none') {
        audio.playCue('ui_open');
        gameState.setActiveModal('pause');
      }
    },
    onToggleCameraMode: () => {
      const snap = gameState.getSnapshot();
      if (!snap.started || snap.activeModal !== 'none') return;
      const next: CameraViewMode =
        cameraRig.getViewMode() === 'third_person' ? 'first_person' : 'third_person';
      audio.playCue('ui_click', undefined, 0.7);
      applyCameraMode(next);
    },
  });

  ui.setQuestDefs(QUESTS);
  ui.setHasSave(saveSystem.hasSave());
  refreshQuestTracker();
  refreshGuideMarkers();

  // Start in scenic title orbit around Làng An Yên
  cameraRig.setTitleMode(true);

  // -------------------------------------------------------------------------
  // EventBus Subscriptions
  // -------------------------------------------------------------------------

  const unsubs: Array<() => void> = [];

  unsubs.push(
    eventBus.on('npc:bubble:show', (ev) => {
      activeBubbles.set(ev.npcId, { ...ev, worldPos: { ...ev.worldPos } });
    }),
    eventBus.on('npc:bubble:hide', ({ npcId }) => {
      activeBubbles.delete(npcId);
    }),
    eventBus.on('modal:changed', ({ modal, previous }) => {
      cameraRig.setPhotoMode(modal === 'photo');
      cameraRig.setInputEnabled(modal === 'none' || modal === 'photo');
      player.setInputEnabled(modal === 'none');
      if (previous === 'dialogue' && modal !== 'dialogue' && activeDialogueNpcId) {
        npcManager.endPlayerInteraction(activeDialogueNpcId);
        activeDialogueNpcId = null;
      }
    }),
    eventBus.on('player:teleport', ({ landmarkId, position, yaw }) => {
      const lm = getLandmarkById(landmarkId);
      const targetYaw = yaw ?? player.getYaw();
      player.teleportTo(position, targetYaw);
      cameraRig.snapBehind(player.getPosition(), targetYaw);
      if (gameState.getSnapshot().activeModal === 'map') {
        gameState.setActiveModal('none');
      }
      audio.playCue('discovery_fanfare', undefined, 0.75);
      gameState.showToast({
        titleVi: `Di chuyển tới ${lm.nameVi}`,
        messageVi: lm.subtitleVi,
        kind: 'info',
        durationMs: 2600,
      });
    }),
    eventBus.on('landmark:discovered', () => {
      refreshQuestTracker();
      guideDirty = true;
      if (gameState.getSnapshot().started) {
        performSave(true);
        lastAutosaveElapsed = elapsedSec;
      }
    }),
    eventBus.on('quest:updated', ({ status }) => {
      refreshQuestTracker();
      guideDirty = true;
      if (status === 'completed' && gameState.getSnapshot().started) {
        performSave(true);
        lastAutosaveElapsed = elapsedSec;
      }
    }),
    eventBus.on('collectible:picked', () => {
      guideDirty = true;
    }),
    eventBus.on('world:wharf_lantern_lit', () => {
      guideDirty = true;
    }),
    eventBus.on('world:bell_rung', () => {
      guideDirty = true;
    }),
    eventBus.on('world:drum_played', () => {
      guideDirty = true;
    }),
    eventBus.on('world:poem_read', () => {
      guideDirty = true;
    }),
    eventBus.on('world:beacon_lit', () => {
      refreshQuestTracker();
      guideDirty = true;
      if (gameState.getSnapshot().started) {
        performSave(true);
        lastAutosaveElapsed = elapsedSec;
      }
    }),
    eventBus.on('state:changed', () => {
      refreshQuestTracker();
      guideDirty = true;
    }),
  );

  // -------------------------------------------------------------------------
  // Interaction Dispatcher ([E]) & Global Hotkeys
  // -------------------------------------------------------------------------

  function interactWithTarget(target: InteractableTarget): void {
    audio.unlock();
    switch (target.kind) {
      case 'npc': {
        const npcId = target.id as NpcId;
        activeDialogueNpcId = npcId;
        questSystem.notifyNpcTalked(npcId);
        npcManager.beginPlayerInteraction(npcId, player.getPosition());
        const view = dialogueRunner.start(npcId, target.labelVi);
        if (!view) {
          npcManager.endPlayerInteraction(npcId);
          activeDialogueNpcId = null;
        }
        break;
      }
      case 'waystone': {
        const lmId = target.id as LandmarkId;
        const newly = gameState.discoverLandmark(lmId);
        if (!newly) {
          const lm = getLandmarkById(lmId);
          audio.playCue('ui_click');
          gameState.showToast({
            titleVi: lm.nameVi,
            messageVi: lm.descriptionVi,
            kind: 'info',
            durationMs: 3600,
          });
        }
        break;
      }
      case 'collectible': {
        const def = COLLECTIBLE_BY_ID.get(target.id);
        if (def) {
          gameState.collectItem(def.id, def.kind, def.nameVi);
        }
        break;
      }
      case 'wharf_lantern': {
        const lit = gameState.lightWharfLantern(target.id);
        if (lit) {
          const count = gameState.getSnapshot().litLanternIds.length;
          gameState.showToast({
            titleVi: `Thắp sáng ${target.labelVi}`,
            messageVi: `Đã thắp ${count}/4 đèn lồng Bến Đò Chiều.`,
            kind: 'info',
            durationMs: 2800,
          });
        }
        break;
      }
      case 'bell': {
        const count = gameState.ringTempleBell({ ...BELL_POSITION });
        worldManager.triggerBellRing();
        gameState.showToast({
          titleVi: 'Tiếng Đại Hồng Chung ngân vang',
          messageVi: `Âm thanh trầm ấm lan tỏa khắp thung lũng (lần thứ ${count}).`,
          kind: 'discovery',
          durationMs: 3600,
        });
        break;
      }
      case 'beacon': {
        const snap = gameState.getSnapshot();
        if (!snap.beaconLit) {
          gameState.lightSummitBeacon({ ...BEACON_POSITION });
          worldManager.triggerBeaconAndLanterns();
        } else {
          gameState.releaseSkyLantern({ ...BEACON_POSITION });
          worldManager.triggerBeaconAndLanterns();
          gameState.showToast({
            titleVi: 'Thả đèn trời từ Đài Vọng Cổ',
            messageVi: 'Những ánh đèn ấm áp chậm rãi bay lên bầu trời cố hương.',
            kind: 'info',
            durationMs: 3400,
          });
        }
        break;
      }
      case 'seat': {
        const seat = SEAT_BY_ID.get(target.id);
        if (seat) {
          player.sitAt(seat.position, seat.facingYaw, seat.labelVi);
          gameState.restAtSeat(seat.id);
          gameState.showToast({
            titleVi: `Ngồi nghỉ tại ${seat.labelVi}`,
            messageVi:
              seat.subLabelVi ??
              'Tĩnh tâm ngắm cảnh cố hương. Nhấn phím di chuyển để đứng dậy.',
            kind: 'info',
            durationMs: 3400,
          });
        } else {
          player.setResting(true);
          gameState.restAtSeat(target.id);
        }
        break;
      }
      case 'incense': {
        gameState.lightIncense({ ...INCENSE_POSITION });
        worldManager.triggerIncenseLit();
        break;
      }
      case 'drum': {
        const count = gameState.playDrum({ ...DRUM_POSITION });
        worldManager.triggerDrumBeat();
        gameState.showToast({
          titleVi: 'Tiếng Trống Hội vang rền',
          messageVi: `Âm trống giòn giã rộn khắp Chợ Phiên Ven Sông (lần thứ ${count}).`,
          kind: 'info',
          durationMs: 3200,
        });
        break;
      }
      case 'wishing_stone': {
        gameState.makeWish({ ...WISHING_STONE_POSITION });
        worldManager.triggerWishMade();
        break;
      }
      case 'poem_stele': {
        const count = gameState.readPoem({ ...POEM_STELE_POSITION });
        worldManager.triggerPoemRead();
        const couplet = POEM_COUPLETS[(count - 1) % POEM_COUPLETS.length];
        gameState.showToast({
          titleVi: 'Bia Thơ Cổ Vườn Đào',
          messageVi: couplet,
          kind: 'discovery',
          durationMs: 4600,
        });
        break;
      }
      case 'well': {
        worldManager.triggerWellSplash();
        audio.playCue('water_splash');
        gameState.showToast({
          titleVi: 'Gàu nước Giếng Đá Cổ',
          messageVi: 'Làn nước mát trong vắt gợi nhớ những trưa hè Làng An Yên.',
          kind: 'info',
          durationMs: 3200,
        });
        break;
      }
      case 'rest_bench': {
        const snap = gameState.getSnapshot();
        const nextHour = (snap.time.hour + 4) % 24;
        player.setResting(true);
        gameState.restToHour(nextHour, target.id);
        gameState.showToast({
          titleVi: `Nghỉ chân tại ${target.labelVi}`,
          messageVi: 'Lắng nghe gió thung lũng trong giây lát. Nhấn phím di chuyển để đứng dậy.',
          kind: 'info',
          durationMs: 3400,
        });
        break;
      }
    }
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    if (isEditableElement(e.target)) return;
    const snap = gameState.getSnapshot();
    if (!snap.started) return;

    const code = e.code;

    if (code === 'Escape') {
      if (snap.activeModal === 'none' || snap.activeModal === 'pause') {
        e.preventDefault();
        if (snap.activeModal === 'pause') {
          audio.playCue('ui_close');
          gameState.setActiveModal('none');
        } else {
          audio.playCue('ui_open');
          gameState.setActiveModal('pause');
        }
      }
      return;
    }

    if (snap.activeModal === 'dialogue') return;

    if (code === 'KeyE' && snap.activeModal === 'none') {
      if (snap.nearestInteractable) {
        e.preventDefault();
        interactWithTarget(snap.nearestInteractable);
      }
      return;
    }

    if (
      (code === 'ControlLeft' || code === 'ControlRight') &&
      !e.repeat &&
      (snap.activeModal === 'none' || snap.activeModal === 'photo')
    ) {
      e.preventDefault();
      cameraRig.togglePointerLock();
      return;
    }

    if (code === 'KeyV' && snap.activeModal === 'none') {
      e.preventDefault();
      const next: CameraViewMode =
        cameraRig.getViewMode() === 'third_person' ? 'first_person' : 'third_person';
      audio.playCue('ui_click', undefined, 0.7);
      applyCameraMode(next);
      return;
    }

    if (code === 'KeyM') {
      e.preventDefault();
      if (snap.activeModal === 'map') {
        audio.playCue('ui_close');
        gameState.setActiveModal('none');
      } else if (snap.activeModal === 'none' || snap.activeModal === 'journal') {
        audio.playCue('ui_open');
        gameState.setActiveModal('map');
      }
      return;
    }

    if (code === 'KeyJ') {
      e.preventDefault();
      if (snap.activeModal === 'journal') {
        audio.playCue('ui_close');
        gameState.setActiveModal('none');
      } else if (snap.activeModal === 'none' || snap.activeModal === 'map') {
        audio.playCue('ui_open');
        gameState.setActiveModal('journal');
      }
      return;
    }

    if (code === 'KeyP') {
      e.preventDefault();
      if (snap.activeModal === 'photo') {
        audio.playCue('ui_close');
        gameState.setActiveModal('none');
      } else if (snap.activeModal === 'none') {
        audio.playCue('ui_open');
        gameState.setActiveModal('photo');
      }
    }
  }

  window.addEventListener('keydown', onKeyDown);

  // Unlock Web Audio on first user interaction
  const unlockAudioOnce = () => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  // Resize handling
  function onResize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', onResize);

  // WebGL context loss / restoration handling
  function onContextLost(e: Event): void {
    e.preventDefault();
    contextLost = true;
  }
  function onContextRestored(): void {
    contextLost = false;
    onResize();
  }
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  // -------------------------------------------------------------------------
  // Main Animation Loop (THREE.Timer, clamped dt)
  // -------------------------------------------------------------------------

  const timer = new THREE.Timer();
  timer.connect(document);

  let elapsedSec = 0;
  let lastInteractables: InteractableCandidate[] = [];
  let lastInteractId: string | null = null;
  let lastInteractLabel: string | null = null;

  function stepFrame(): void {
    rafId = requestAnimationFrame(stepFrame);

    timer.update();
    const dt = Math.min(Math.max(timer.getDelta(), 0), 0.1);
    elapsedSec += dt;

    const snap = gameState.getSnapshot();
    const activePlay = snap.started && snap.activeModal === 'none';

    if (activePlay) {
      gameState.addPlayTime(dt);
      gameState.advanceTime(dt * DAY_CYCLE_HOURS_PER_SEC);
    }

    const timeState = gameState.getSnapshot().time;
    const nightFactor = atmosphere.getNightFactor();

    // Update world & atmosphere
    const pPosBefore = player.getPosition();
    atmosphere.update(dt, elapsedSec, pPosBefore, timeState);
    worldManager.update(dt, elapsedSec, pPosBefore, timeState);

    // Build light NPC separation colliders so player doesn't walk inside NPCs
    const npcSnapsPre = npcManager.getNpcSnapshots();
    const npcColliders: WorldCollisionCircle[] = npcSnapsPre.map((n) => ({
      id: `npc_${n.id}`,
      x: n.position.x,
      z: n.position.z,
      radius: 0.45,
    }));

    // Update player & NPCs against unified CollisionWorld
    player.update(
      dt,
      elapsedSec,
      cameraRig.getYaw(),
      nightFactor,
      npcColliders,
      collisionWorld,
    );
    const pPos = player.getPosition();
    const pYaw = player.getYaw();

    npcManager.update(dt, elapsedSec, pPos, timeState, collisionWorld);
    const npcSnapshots = npcManager.getNpcSnapshots();

    // Refresh quest guide markers on dirty flag or calm 5 Hz cadence
    if (guideDirty || elapsedSec - lastGuideRefreshElapsed >= GUIDE_REFRESH_INTERVAL_SEC) {
      lastGuideRefreshElapsed = elapsedSec;
      refreshGuideMarkers(npcSnapshots);
    }

    // Auto-discover landmarks & track current landmark region
    if (snap.started) {
      const nearest = getNearestLandmark(pPos.x, pPos.z);
      if (nearest.distance <= nearest.landmark.radius) {
        gameState.setCurrentLandmark(nearest.landmark.id);
        if (nearest.distance <= nearest.landmark.radius * 0.65) {
          gameState.discoverLandmark(nearest.landmark.id);
        }
      } else if (snap.currentLandmark !== null) {
        gameState.setCurrentLandmark(null);
      }
    }

    // Update camera rig
    cameraRig.update(dt, elapsedSec, pPos, player.isResting());

    // Update ambient/music audio
    audio.update(dt, pPos, nightFactor);

    // Scan interactables (NPCs + World anchors)
    if (activePlay) {
      lastInteractables = [
        ...npcManager.getInteractableAnchors(),
        ...worldManager.getInteractableAnchors(),
      ];
      const nearestTarget = player.findNearestInteractable(lastInteractables, 5.0);
      const nextId = nearestTarget?.id ?? null;
      const nextLabel = nearestTarget?.labelVi ?? null;
      if (nextId !== lastInteractId || nextLabel !== lastInteractLabel) {
        lastInteractId = nextId;
        lastInteractLabel = nextLabel;
        gameState.setNearestInteractable(nearestTarget);
      } else if (nearestTarget) {
        gameState.setNearestInteractable(nearestTarget);
      }
    } else if (lastInteractId !== null) {
      lastInteractId = null;
      lastInteractLabel = null;
      gameState.setNearestInteractable(null);
    }

    // Throttled autosave every 60s during active play
    if (activePlay && elapsedSec - lastAutosaveElapsed >= AUTOSAVE_INTERVAL_SEC) {
      lastAutosaveElapsed = elapsedSec;
      performSave(true);
    }

    // Pull capped closest active chats (max 4 within 38m) & keep live EventBus bubble positions crisp
    const nearbyConvs = npcManager.getActiveConversations(pPos);
    const allowedBubbleSpeakers = new Set<NpcId>(nearbyConvs.map((c) => c.speaker));
    const bubblesList: NpcBubbleEvent[] = [];

    for (const [npcId, bubble] of activeBubbles.entries()) {
      bubble.remaining = Math.max(0, bubble.remaining - dt);
      const livePos = npcManager.getNpcPosition(npcId);
      if (livePos) {
        bubble.worldPos.x = livePos.x;
        bubble.worldPos.y = livePos.y + (npcId === 'be_lua' ? 1.85 : 2.25);
        bubble.worldPos.z = livePos.z;
      }
      if (bubble.remaining > 0) {
        if (allowedBubbleSpeakers.has(npcId)) {
          bubblesList.push(bubble);
        }
      } else {
        activeBubbles.delete(npcId);
      }
    }

    // Ensure any newly-in-range nearby conversation also renders immediately
    const renderedIds = new Set<NpcId>(bubblesList.map((b) => b.npcId));
    for (const conv of nearbyConvs) {
      if (!renderedIds.has(conv.speaker) && bubblesList.length < 4) {
        bubblesList.push({
          npcId: conv.speaker,
          speakerName: conv.speakerName,
          text: conv.text,
          worldPos: { ...conv.worldPos },
          duration: Math.max(conv.remaining, 2.5),
          remaining: conv.remaining,
          pairId: conv.pairId,
          turnIndex: conv.turnIndex,
          totalTurns: conv.totalTurns,
        });
        renderedIds.add(conv.speaker);
      }
    }

    // Render 3D scene (skip while WebGL context is lost)
    if (!contextLost) {
      renderer.render(scene, camera);
    }

    // Update HUD, minimap, compass, quest guides, and 3D-projected NPC speech bubbles
    ui.updateFrame(
      camera,
      cameraRig.getYaw(),
      pPos,
      pYaw,
      npcSnapshots,
      bubblesList,
      timeState,
      latestGuideMarkers,
    );
  }

  // Expose verification bridge on window.__GAME__
  window.__GAME__ = {
    renderer,
    scene,
    camera,
    getSnapshot: () => gameState.getSnapshot(),
    getNpcSnapshots: () => npcManager.getNpcSnapshots(),
    getNpcCount: () => npcManager.getNpcSnapshots().length,
    getLandmarkCount: () => LANDMARKS.length,
    getColliderCount: () => collisionWorld.getCount(),
    getCameraMode: () => cameraRig.getViewMode(),
    setCameraMode: (mode: CameraViewMode) => {
      applyCameraMode(mode);
    },
    getActiveGuideMarkers: () => latestGuideMarkers,
    isPlayerSitting: () => player.isSitting(),
    getActiveConversations: () => npcManager.getActiveConversations(player.getPosition()),
    getWorldCounts: () => worldManager.getDebugCounts(),
    getAudioEnergy: () => audio.getAudioEnergy(),
    isAudioUnlocked: () => audio.isUnlocked(),
    getInteractables: () => [
      ...npcManager.getInteractableAnchors(),
      ...worldManager.getInteractableAnchors(),
    ],
    getInteractableAnchors: () => [
      ...npcManager.getInteractableAnchors(),
      ...worldManager.getInteractableAnchors(),
    ],
    setHour: (h: number) => {
      gameState.setTimeHour(h, true);
    },
    teleportTo: (x: number, z: number, yaw?: number) => {
      const y = getWalkableHeight(x, z);
      player.teleportTo({ x, y, z }, yaw);
      cameraRig.snapBehind({ x, y, z }, player.getYaw());
    },
    teleportToLandmark: (id: LandmarkId) => {
      const lm = getLandmarkById(id);
      const dest = getGroundedPos(lm.waystonePos.x + 2.2, lm.waystonePos.z + 2.2);
      gameState.requestTeleport(id, dest, player.getYaw());
    },
    triggerBell: () => {
      gameState.ringTempleBell({ ...BELL_POSITION });
      worldManager.triggerBellRing();
    },
    triggerBeacon: () => {
      const lit = gameState.lightSummitBeacon({ ...BEACON_POSITION });
      if (!lit) {
        gameState.releaseSkyLantern({ ...BEACON_POSITION });
      }
      worldManager.triggerBeaconAndLanterns();
    },
    saveNow: () => performSave(true),
    getTimePhase: () => getTimePhase(gameState.getSnapshot().time.hour),
  };

  // Cleanup on page unload
  function disposeAll(): void {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (gameState.getSnapshot().started) {
      saveSystem.save(gameState.toSaveData());
    }
    timer.dispose();
    for (const u of unsubs) u();
    unsubs.length = 0;
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('pointerdown', unlockAudioOnce);
    window.removeEventListener('keydown', unlockAudioOnce);
    window.removeEventListener('resize', onResize);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    ui.dispose();
    npcManager.dispose();
    questSystem.dispose();
    audio.dispose();
    cameraRig.dispose();
    player.dispose();
    worldManager.dispose();
    atmosphere.dispose();
    renderer.dispose();
  }

  window.addEventListener('beforeunload', disposeAll);

  // Kick off frame loop
  stepFrame();
}

bootstrap();
