import type * as THREE from 'three';
import type { GameStateStore } from '../state/GameState';
import type {
  ActivityModalKind,
  BauCuaFace,
  CaDaoEntry,
  CalendarWeatherState,
  FortuneSlip,
  GameStateSnapshot,
  GearId,
  ModalKind,
  NpcBubbleEvent,
  NpcRuntimeSnapshot,
  QuestDef,
  QuestGuideMarker,
  QuestMarkerMode,
  RecipeId,
  RegionalMusicStyle,
  TimeOfDayState,
  TradeGoodId,
  Vec3,
  VehicleMode,
} from '../types';
import {
  ActivityModal,
  type ActivityModalData,
  type BauCuaResult,
  type DiceRollResult,
  type RareMarketItem,
  type SwingGameResult,
} from './ActivityModal';
import { DialogueModal } from './DialogueModal';
import { HudOverlay, type QuestTrackerInfo } from './HudOverlay';
import { JournalModal } from './JournalModal';
import { PauseSettingsModal } from './PauseSettingsModal';
import { WorldMapModal } from './WorldMapModal';
import './styles.css';

export type {
  QuestTrackerInfo,
  ActivityModalData,
  BauCuaResult,
  DiceRollResult,
  RareMarketItem,
  SwingGameResult,
};

export interface UICallbacks {
  onStartNew: () => void;
  onContinue: () => void;
  onDialogueAdvance: () => void;
  onDialogueChoose: (choiceId: string) => void;
  onDialogueClose: () => void;
  onSave: () => void;
  onExportSave: () => void;
  onImportSave: (rawJson: string) => void;
  onResetGame: () => void;
  onCapturePhoto: () => void;
  onTogglePause: () => void;
  onToggleCameraMode?: () => void;
  // Expansion 3.0 & 3.5 optional callbacks
  onSelectVehicle?: (mode: VehicleMode) => void;
  onBuyGood?: (id: TradeGoodId) => void;
  onSellGood?: (id: TradeGoodId) => void;
  onBuyRareItem?: (id: string, price: number) => void;
  onBuyGear?: (id: GearId) => void;
  onBuyVehicle?: (mode: VehicleMode) => void;
  onCookRecipe?: (id: RecipeId, fireQuality?: number) => void;
  onEatDish?: (id: RecipeId) => void;
  onDrawFortune?: () => FortuneSlip | null;
  onPlayDice?: (bet: number, pickedFace?: BauCuaFace) => DiceRollResult;
  onPlayBauCua?: (bets: Partial<Record<BauCuaFace, number>>) => BauCuaResult;
  onFinishSwing?: (meterPos: number) => SwingGameResult;
  onLaunchLanternWish?: (text: string) => void;
  onCloseActivity?: () => void;
  onSetWeatherMood?: (partial: Partial<CalendarWeatherState>) => void;
  onSetMusicStyle?: (style: RegionalMusicStyle) => void;
  onSetQuestMarkerMode?: (mode: QuestMarkerMode) => void;
  onResolveRoadEvent?: (eventId: string, choiceId: string) => void;
  onToggleHudHidden?: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]):not(.lk-hidden), input:not([disabled]):not(.lk-hidden), [tabindex]:not([tabindex="-1"]):not(.lk-hidden)';

export class UIManager {
  private readonly store: GameStateStore;
  private readonly callbacks: UICallbacks;
  private readonly root: HTMLElement;
  private readonly hud: HudOverlay;
  private readonly dialogueModal: DialogueModal;
  private readonly mapModal: WorldMapModal;
  private readonly journalModal: JournalModal;
  private readonly pauseModal: PauseSettingsModal;
  private readonly activityModal: ActivityModal;

  private readonly unsubscribers: Array<() => void> = [];
  private activeModal: ModalKind = 'none';
  private lastFocusedBeforeModal: HTMLElement | null = null;
  private questDefs: readonly QuestDef[] = [];

  private lastPlayerPos: Vec3 = { x: 0, y: 0, z: 0 };
  private lastPlayerYaw = Math.PI;
  private lastNpcs: NpcRuntimeSnapshot[] = [];
  private lastGuideMarkers: QuestGuideMarker[] = [];

  constructor(container: HTMLElement, store: GameStateStore, callbacks: UICallbacks) {
    this.store = store;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'lk-ui-root';

    const closeTopModal = () => {
      this.store.setActiveModal('none');
    };

    this.hud = new HudOverlay({
      onStartNew: () => this.callbacks.onStartNew(),
      onContinue: () => this.callbacks.onContinue(),
      onOpenMap: () => this.toggleModal('map'),
      onOpenJournal: () => this.toggleModal('journal'),
      onOpenPhoto: () => this.toggleModal('photo'),
      onOpenPause: () => this.callbacks.onTogglePause(),
      onToggleCameraMode: () => this.callbacks.onToggleCameraMode?.(),
      onSelectVehicle: (mode) => this.callbacks.onSelectVehicle?.(mode),
      onResolveRoadEvent: (eventId, choiceId) => {
        if (this.callbacks.onResolveRoadEvent) {
          this.callbacks.onResolveRoadEvent(eventId, choiceId);
        } else {
          this.store.resolveRoadEvent(choiceId);
        }
      },
      onToggleHudHidden: () => {
        if (this.callbacks.onToggleHudHidden) {
          this.callbacks.onToggleHudHidden();
        } else {
          this.store.toggleHudHidden();
        }
      },
    });

    this.dialogueModal = new DialogueModal({
      onAdvance: () => this.callbacks.onDialogueAdvance(),
      onChoose: (choiceId) => this.callbacks.onDialogueChoose(choiceId),
      onClose: () => this.callbacks.onDialogueClose(),
    });

    this.mapModal = new WorldMapModal(store, {
      onClose: closeTopModal,
    });

    this.journalModal = new JournalModal({
      onClose: closeTopModal,
      onEatDish: (id) => this.callbacks.onEatDish?.(id),
      onSetMusicStyle: (style) => {
        if (this.callbacks.onSetMusicStyle) {
          this.callbacks.onSetMusicStyle(style);
        } else {
          this.store.setMusicStyle(style);
        }
      },
    });

    this.pauseModal = new PauseSettingsModal(store, {
      onResume: () => this.callbacks.onTogglePause(),
      onSave: () => this.callbacks.onSave(),
      onExportSave: () => this.callbacks.onExportSave(),
      onImportSave: (rawJson) => this.callbacks.onImportSave(rawJson),
      onResetGame: () => this.callbacks.onResetGame(),
      onSetWeatherMood: (partial) => this.callbacks.onSetWeatherMood?.(partial),
      onSetQuestMarkerMode: (mode) => {
        if (this.callbacks.onSetQuestMarkerMode) {
          this.callbacks.onSetQuestMarkerMode(mode);
        } else {
          this.store.setQuestMarkerMode(mode);
        }
      },
    });

    this.activityModal = new ActivityModal({
      onClose: () => {
        if (this.callbacks.onCloseActivity) {
          this.callbacks.onCloseActivity();
        } else {
          this.store.closeActivity();
        }
      },
      onBuyGood: (id) => this.callbacks.onBuyGood?.(id),
      onSellGood: (id) => this.callbacks.onSellGood?.(id),
      onBuyRareItem: (id, price) => {
        if (this.callbacks.onBuyRareItem) {
          this.callbacks.onBuyRareItem(id, price);
        } else if (this.store.spendCoins(price, `rare_${id}`)) {
          this.store.buyRareItem(id);
        }
      },
      onBuyGear: (id) => this.callbacks.onBuyGear?.(id),
      onBuyVehicle: (mode) => this.callbacks.onBuyVehicle?.(mode),
      onCookRecipe: (id, fireQuality) => this.callbacks.onCookRecipe?.(id, fireQuality),
      onEatDish: (id) => this.callbacks.onEatDish?.(id),
      onDrawFortune: () => this.callbacks.onDrawFortune?.() ?? null,
      onPlayBauCua: this.callbacks.onPlayBauCua,
      onPlayDice: (bet, pickedFace) =>
        this.callbacks.onPlayDice?.(bet, pickedFace) ?? {
          dice: [3, 4, 5],
          total: 12,
          win: true,
          delta: bet,
          messageVi: 'Trúng lớn!',
        },
      onFinishSwing: (meterPos) =>
        this.callbacks.onFinishSwing?.(meterPos) ?? {
          score: 80,
          reward: 15,
          messageVi: 'Nhịp đu đẹp mắt!',
        },
      onLaunchLanternWish: (text) => this.callbacks.onLaunchLanternWish?.(text),
    });

    this.root.append(
      this.hud.root,
      this.dialogueModal.root,
      this.mapModal.root,
      this.journalModal.root,
      this.pauseModal.root,
      this.activityModal.root,
    );
    container.appendChild(this.root);

    this.bindEvents();
    this.syncAll(this.store.getSnapshot());
  }

  private bindEvents(): void {
    const bus = this.store.getEventBus();

    this.unsubscribers.push(
      bus.on('state:changed', ({ snapshot }) => {
        this.syncAll(snapshot);
      }),
      bus.on('modal:changed', ({ modal, previous }) => {
        this.handleModalChanged(modal, previous);
      }),
      bus.on('activity:changed', ({ activity }) => {
        const snap = this.store.getSnapshot();
        if (activity) {
          this.activityModal.open(activity, snap);
        } else {
          this.activityModal.close();
        }
      }),
      bus.on('dialogue:open', (view) => {
        this.dialogueModal.open(view, this.store.getNpcAffinity(view.npcId));
      }),
      bus.on('dialogue:update', (view) => {
        this.dialogueModal.update(view, this.store.getNpcAffinity(view.npcId));
      }),
      bus.on('dialogue:close', () => {
        this.dialogueModal.close();
      }),
      bus.on('npc:affinity_changed', ({ npcId, score }) => {
        const snap = this.store.getSnapshot();
        if (snap.activeDialogue?.npcId === npcId) {
          this.dialogueModal.setAffinity(score);
        }
      }),
      bus.on('hud:visibility_changed', () => {
        this.hud.syncState(this.store.getSnapshot());
      }),
      bus.on('fishing:state_changed', () => {
        this.hud.syncState(this.store.getSnapshot());
      }),
      bus.on('road_event:shown', () => {
        this.hud.syncState(this.store.getSnapshot());
      }),
      bus.on('road_event:cleared', () => {
        this.hud.syncState(this.store.getSnapshot());
      }),
      bus.on('sketch:captured', () => {
        this.journalModal.invalidateSketchCache();
        if (this.journalModal.isOpen()) {
          this.journalModal.updateSnapshot(this.store.getSnapshot());
        }
      }),
      bus.on('toast:show', (toast) => {
        this.hud.showToast(toast);
      }),
      bus.on('npc:bubble:hide', ({ npcId }) => {
        this.hud.hideBubble(npcId);
      }),
      bus.on('save:status', ({ messageVi, ok }) => {
        this.pauseModal.setSaveStatus(messageVi, ok);
      }),
      bus.on('photo:taken', () => {
        this.hud.triggerPhotoFlash();
      }),
      bus.on('time:changed', () => {
        this.hud.syncState(this.store.getSnapshot());
      }),
      bus.on('camera:mode_changed', ({ mode }) => {
        this.hud.setCameraMode(mode);
      }),
    );

    window.addEventListener('keydown', this.handleGlobalKeyDown);
  }

  private toggleModal(target: ModalKind): void {
    const snap = this.store.getSnapshot();
    if (!snap.started) return;
    if (snap.activeModal === target) {
      this.store.setActiveModal('none');
    } else if (snap.activeModal === 'none' || snap.activeModal !== 'dialogue') {
      this.store.setActiveModal(target);
    }
  }

  private getActiveModalRoot(): HTMLElement | null {
    switch (this.activeModal) {
      case 'dialogue':
        return this.dialogueModal.root;
      case 'map':
        return this.mapModal.root;
      case 'journal':
        return this.journalModal.root;
      case 'pause':
        return this.pauseModal.root;
      case 'activity':
        return this.activityModal.root;
      default:
        return null;
    }
  }

  private handleModalChanged(modal: ModalKind, previous: ModalKind): void {
    if (previous === 'none' && modal !== 'none' && modal !== 'photo') {
      this.lastFocusedBeforeModal =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }

    this.activeModal = modal;
    const snap = this.store.getSnapshot();

    if (modal !== 'dialogue') this.dialogueModal.close();
    if (modal === 'map') {
      this.mapModal.open(
        snap,
        this.lastPlayerPos,
        this.lastPlayerYaw,
        this.lastNpcs,
        this.lastGuideMarkers,
      );
    } else {
      this.mapModal.close();
    }

    if (modal === 'journal') {
      this.journalModal.open(snap);
    } else {
      this.journalModal.close();
    }

    if (modal === 'pause') {
      this.pauseModal.open(snap);
    } else {
      this.pauseModal.close();
    }

    if (modal === 'activity' && snap.activeActivity) {
      this.activityModal.open(snap.activeActivity, snap);
    } else {
      this.activityModal.close();
    }

    if (modal === 'none' && previous !== 'none' && previous !== 'photo') {
      const prevEl = this.lastFocusedBeforeModal;
      this.lastFocusedBeforeModal = null;
      if (prevEl && prevEl.isConnected) {
        requestAnimationFrame(() => prevEl.focus());
      } else {
        const canvas = document.getElementById('game-canvas');
        if (canvas instanceof HTMLElement) canvas.focus();
      }
    }

    this.hud.syncState(snap);
  }

  private syncAll(snapshot: GameStateSnapshot): void {
    this.hud.syncState(snapshot);
    this.hud.setActiveQuestLandmark(this.findActiveQuestLandmark(snapshot));
    if (this.mapModal.isOpen()) {
      this.mapModal.updateSnapshot(snapshot);
    }
    if (this.journalModal.isOpen()) {
      this.journalModal.updateSnapshot(snapshot);
    }
    if (this.pauseModal.isOpen()) {
      this.pauseModal.syncFromSnapshot(snapshot);
    }
    if (this.activityModal.isOpen()) {
      this.activityModal.updateSnapshot(snapshot);
    }
  }

  private findActiveQuestLandmark(snapshot: GameStateSnapshot) {
    for (const def of this.questDefs) {
      const status = snapshot.quests[def.id]?.status;
      if (status === 'ready' || status === 'active') {
        return def.landmarkId;
      }
    }
    return null;
  }

  private handleGlobalKeyDown = (e: KeyboardEvent): void => {
    const snap = this.store.getSnapshot();
    if (!snap.started) return;

    // Trap Tab focus strictly inside the open modal
    if (e.key === 'Tab') {
      const modalRoot = this.getActiveModalRoot();
      if (modalRoot) {
        const focusables = Array.from(
          modalRoot.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length > 0) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement as HTMLElement | null;
          if (e.shiftKey) {
            if (!active || !modalRoot.contains(active) || active === first) {
              e.preventDefault();
              last.focus();
            }
          } else {
            if (!active || !modalRoot.contains(active) || active === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }
      }
      return;
    }

    // Handle Escape to pop top modal cleanly
    if (e.key === 'Escape') {
      if (this.activeModal === 'dialogue') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.callbacks.onDialogueClose();
      } else if (this.activeModal === 'activity') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.callbacks.onCloseActivity) {
          this.callbacks.onCloseActivity();
        } else {
          this.store.closeActivity();
        }
      } else if (this.activeModal === 'journal' && this.journalModal.hasLightboxOpen()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.journalModal.closeLightbox();
      } else if (this.activeModal === 'map' || this.activeModal === 'journal' || this.activeModal === 'photo') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.store.setActiveModal('none');
      }
      // Note: pause toggle on Esc when none/pause is owned by main.ts / onTogglePause
      return;
    }

    // Toggle Hide HUD on [H] during free exploration
    if (
      (e.key === 'h' || e.key === 'H') &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      this.activeModal === 'none'
    ) {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (!isEditable) {
        e.preventDefault();
        if (this.callbacks.onToggleHudHidden) {
          this.callbacks.onToggleHudHidden();
        } else {
          this.store.toggleHudHidden();
        }
      }
      return;
    }

    // Capture photo on Enter / Space inside Photo Mode
    if (this.activeModal === 'photo' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onCapturePhoto();
    }
  };

  setHasSave(hasSave: boolean): void {
    this.hud.setHasSave(hasSave);
  }

  setQuestTracker(tracker: QuestTrackerInfo | null): void {
    this.hud.setQuestTracker(tracker);
  }

  setQuestDefs(defs: readonly QuestDef[]): void {
    this.questDefs = defs;
    this.journalModal.setQuestDefs(defs);
    this.hud.setActiveQuestLandmark(this.findActiveQuestLandmark(this.store.getSnapshot()));
  }

  setLifestyleData(
    data: Partial<ActivityModalData> & { caDaoCatalog?: readonly CaDaoEntry[] },
  ): void {
    this.activityModal.setData(data);
    if (data.caDaoCatalog) {
      this.journalModal.setCaDaoCatalog(data.caDaoCatalog);
    }
  }

  openActivity(activity: ActivityModalKind): void {
    this.store.openActivity(activity);
  }

  updateFrame(
    camera: THREE.Camera,
    cameraYaw: number,
    playerPos: Vec3,
    playerYaw: number,
    npcs: NpcRuntimeSnapshot[],
    bubbles: NpcBubbleEvent[],
    timeState: TimeOfDayState,
    guideMarkers: QuestGuideMarker[] = [],
  ): void {
    this.lastPlayerPos = playerPos;
    this.lastPlayerYaw = playerYaw;
    this.lastNpcs = npcs;
    this.lastGuideMarkers = guideMarkers;

    this.journalModal.updateNpcs(npcs);

    const showBubbles = this.activeModal === 'none';
    this.hud.updateFrame(
      camera,
      cameraYaw,
      playerPos,
      playerYaw,
      npcs,
      bubbles,
      timeState,
      showBubbles,
      guideMarkers,
    );

    if (this.mapModal.isOpen()) {
      this.mapModal.updateLive(playerPos, playerYaw, npcs, guideMarkers);
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleGlobalKeyDown);
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;
    this.hud.dispose();
    this.dialogueModal.dispose();
    this.mapModal.dispose();
    this.journalModal.dispose();
    this.pauseModal.dispose();
    this.activityModal.dispose();
    this.root.remove();
  }
}
