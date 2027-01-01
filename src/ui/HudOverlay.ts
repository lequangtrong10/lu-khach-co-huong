import * as THREE from 'three';
import {
  ALL_VEHICLE_MODES,
  STORY_NPC_IDS,
  type CalendarWeatherState,
  type CameraViewMode,
  type FestivalKind,
  type FishingState,
  type GameStateSnapshot,
  type LandmarkId,
  type NpcBubbleEvent,
  type NpcRuntimeSnapshot,
  type QuestGuideMarker,
  type QuestMarkerMode,
  type RoadEventState,
  type SeasonId,
  type TimeOfDayPhase,
  type TimeOfDayState,
  type ToastEvent,
  type Vec3,
  type VehicleMode,
  type WeatherKind,
} from '../types';
import { LANDMARKS, getLandmarkById } from '../world/TerrainHeight';
import { renderTerrainBaseCanvas, worldToCanvas } from './WorldMapModal';

const STORY_NPC_SET = new Set<string>(STORY_NPC_IDS);
const MAX_SCREEN_GUIDES = 4;
const ON_SCREEN_GUIDE_MAX_DIST = 95;

const SEASON_LABEL_VI: Record<SeasonId, string> = {
  spring: 'Xuân',
  summer: 'Hạ',
  autumn: 'Thu',
  winter: 'Đông',
};

const WEATHER_LABEL_VI: Record<WeatherKind, string> = {
  sunny: 'Nắng ấm',
  rain: 'Mưa rào',
  flood: 'Nước nổi',
  harvest: 'Mùa gặt',
};

const FESTIVAL_LABEL_VI: Record<FestivalKind, string> = {
  none: '',
  tet: 'Tết',
  ram_thang_bay: 'Rằm T.7',
};

const VEHICLE_ITEMS: ReadonlyArray<{ mode: VehicleMode; key: string; label: string }> = [
  { mode: 'foot', key: '1', label: 'Bộ' },
  { mode: 'horse', key: '2', label: 'Ngựa' },
  { mode: 'ox_cart', key: '3', label: 'Xe' },
  { mode: 'sampan', key: '4', label: 'Đò' },
  { mode: 'sailboat', key: '5', label: 'Thuyền' },
];

function formatLunarWeatherChip(cal: CalendarWeatherState): string {
  const dayLabel = cal.lunarDay <= 10 ? `Mùng ${cal.lunarDay}` : `${cal.lunarDay}/${cal.lunarMonth}`;
  const season = SEASON_LABEL_VI[cal.season];
  const fest = FESTIVAL_LABEL_VI[cal.festival];
  const weather = fest || WEATHER_LABEL_VI[cal.weather];
  return `${dayLabel} · ${season} · ${weather}`;
}

export interface QuestTrackerInfo {
  title: string;
  subtitle: string;
  current: number;
  target: number;
}

export interface HudOverlayCallbacks {
  onStartNew: () => void;
  onContinue: () => void;
  onOpenMap: () => void;
  onOpenJournal: () => void;
  onOpenPhoto: () => void;
  onOpenPause: () => void;
  onToggleCameraMode?: () => void;
  onSelectVehicle?: (mode: VehicleMode) => void;
  onResolveRoadEvent?: (eventId: string, choiceId: string) => void;
  onToggleHudHidden?: () => void;
}

interface CompassTickEntry {
  el: HTMLElement;
  dotEl?: HTMLElement;
  angleRad?: number;
  landmarkId?: LandmarkId;
  pos?: Vec3;
}

interface BubbleDomEntry {
  npcId: string;
  el: HTMLElement;
  speakerEl: HTMLElement;
  textEl: HTMLElement;
  lastSpeaker: string;
  lastText: string;
}

interface ProjectedBubbleLayout {
  entry: BubbleDomEntry;
  screenX: number;
  screenY: number;
  width: number;
  height: number;
  scale: number;
  opacity: number;
}

interface GuideDomEntry {
  el: HTMLElement;
  arrowEl: HTMLElement;
  textEl: HTMLElement;
  lastArrow: string;
  lastText: string;
  lastTurnIn: boolean;
}

interface OnScreenGuideLayout {
  entry: GuideDomEntry;
  sx: number;
  sy: number;
  dist: number;
  turnIn: boolean;
  arrow: string;
  text: string;
}

const CARDINAL_TICKS: ReadonlyArray<{ label: string; angleRad: number; north?: boolean; sub?: boolean }> = [
  { label: 'B', angleRad: 0, north: true },
  { label: 'ĐB', angleRad: Math.PI * 0.25, sub: true },
  { label: 'Đ', angleRad: Math.PI * 0.5 },
  { label: 'ĐN', angleRad: Math.PI * 0.75, sub: true },
  { label: 'N', angleRad: Math.PI },
  { label: 'TN', angleRad: -Math.PI * 0.75, sub: true },
  { label: 'T', angleRad: -Math.PI * 0.5 },
  { label: 'TB', angleRad: -Math.PI * 0.25, sub: true },
];

function getVietnameseClockPeriod(hour: number): { label: string; iconKey: TimeOfDayPhase } {
  const norm = ((hour % 24) + 24) % 24;
  if (norm >= 5 && norm < 11) {
    return { label: 'Sáng', iconKey: norm < 7.5 ? 'dawn' : 'day' };
  }
  if (norm >= 11 && norm < 14) {
    return { label: 'Trưa', iconKey: 'day' };
  }
  if (norm >= 14 && norm < 17) {
    return { label: 'Chiều', iconKey: 'day' };
  }
  if (norm >= 17 && norm < 20) {
    return { label: 'Hoàng hôn', iconKey: 'dusk' };
  }
  return { label: 'Đêm', iconKey: 'night' };
}

const PHASE_ICON_SVG: Record<TimeOfDayPhase, string> = {
  dawn: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v3M5 17h14M4 17a8 8 0 0 1 16 0M4.9 9.9l2.1 2.1M19.1 9.9l-2.1 2.1"/></svg>',
  day: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  dusk: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 17h18M6 17a6 6 0 0 1 12 0M12 5v3M6.3 8.3l1.8 1.8M17.7 8.3l-1.8 1.8M5 20h14"/></svg>',
  night: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
};

function wrapAnglePi(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function formatClockHHMM(hour: number): string {
  const norm = ((hour % 24) + 24) % 24;
  const h = Math.floor(norm);
  const m = Math.floor((norm - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export class HudOverlay {
  readonly root: HTMLElement;
  private readonly callbacks: HudOverlayCallbacks;

  // Title screen
  private readonly titleOverlay: HTMLElement;
  private readonly startNewBtn: HTMLButtonElement;
  private readonly continueBtn: HTMLButtonElement;

  // HUD chrome wrapper
  private readonly hudChrome: HTMLElement;
  private readonly cameraModeBtn: HTMLButtonElement;
  private readonly cameraModeLabelEl: HTMLElement;
  private readonly fpReticleEl: HTMLElement;
  private readonly compassViewport: HTMLElement;
  private readonly compassTrack: HTMLElement;
  private readonly compassTicks: CompassTickEntry[] = [];
  private readonly clockIconEl: HTMLElement;
  private readonly clockTimeEl: HTMLElement;
  private readonly clockPhaseEl: HTMLElement;
  private readonly lunarChipEl: HTMLElement;
  private lastClockText = '';
  private lastClockLabel = '';
  private lastLunarChipText = '';
  private lastIconKey: TimeOfDayPhase | null = null;

  // Mini-map
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D | null;
  private readonly minimapBase: HTMLCanvasElement;
  private readonly minimapSize = 160;
  private readonly locationBadgeEl: HTMLElement;

  // Coins & Stamina compact badge
  private readonly coinsBadgeEl: HTMLElement;
  private readonly staminaFillEl: HTMLElement;

  // Vehicle switcher strip
  private readonly vehicleButtons = new Map<VehicleMode, HTMLButtonElement>();

  // Sitting calm corner overlay
  private readonly sittingPillEl: HTMLElement;
  private readonly sittingClockEl: HTMLElement;

  // Hide-HUD subtle restore badge
  private readonly hudHiddenBadgeEl: HTMLButtonElement;

  // Diegetic Fishing Bobber Ring / Bite Pulse
  private readonly fishingHudEl: HTMLElement;
  private readonly fishingLabelEl: HTMLElement;
  private lastFishingState: FishingState = 'idle';

  // Non-blocking Road Event Banner
  private readonly roadEventEl: HTMLElement;
  private readonly roadEventTitleEl: HTMLElement;
  private readonly roadEventTextEl: HTMLElement;
  private readonly roadEventChoicesEl: HTMLElement;
  private lastRoadEventId: string | null = null;

  // Quest tracker
  private readonly questTrackerBtn: HTMLButtonElement;
  private readonly qtTitleEl: HTMLElement;
  private readonly qtSubEl: HTMLElement;
  private readonly qtCountEl: HTMLElement;
  private readonly qtFillEl: HTMLElement;
  private currentQuestTracker: QuestTrackerInfo | null = null;

  // Interaction prompt
  private readonly interactPromptEl: HTMLElement;
  private readonly interactLabelEl: HTMLElement;
  private readonly interactSubEl: HTMLElement;

  // Toasts
  private readonly toastStackEl: HTMLElement;
  private readonly activeToasts: Array<{ el: HTMLElement; timer: number }> = [];

  // Speech bubbles
  private readonly bubblesLayer: HTMLElement;
  private readonly bubblePool = new Map<string, BubbleDomEntry>();
  private readonly projVec = new THREE.Vector3();
  private readonly camDir = new THREE.Vector3();

  // Proximity quest guide arrows
  private readonly questGuidesLayer: HTMLElement;
  private readonly guidePinPool: GuideDomEntry[] = [];
  private readonly guideEdgeEntry: GuideDomEntry;

  // Photo overlay
  private readonly photoOverlay: HTMLElement;
  private readonly photoFlash: HTMLElement;

  // State flags
  private started = false;
  private hasSave = false;
  private activeModalOpen = false;
  private hudHidden = false;
  private questMarkerMode: QuestMarkerMode = 'tracked_only';
  private hasInteractable = false;
  private cameraMode: CameraViewMode = 'third_person';
  private activeQuestLandmarkId: LandmarkId | null = null;
  private discoveredSet = new Set<LandmarkId>(['lang_an_yen']);
  private pulseTime = 0;
  private lastPulseMs = performance.now();

  constructor(callbacks: HudOverlayCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'lk-hud-layer';

    // ---------------------------------------------------------------
    // 1. Floating 3D NPC Speech Bubbles & Quest Guide Layers
    // ---------------------------------------------------------------
    this.bubblesLayer = document.createElement('div');
    this.bubblesLayer.id = 'npc-bubbles-layer';
    this.bubblesLayer.className = 'lk-npc-bubbles-layer';

    this.questGuidesLayer = document.createElement('div');
    this.questGuidesLayer.id = 'quest-guides-layer';
    this.questGuidesLayer.className = 'lk-quest-guides-layer';

    for (let i = 0; i < MAX_SCREEN_GUIDES; i++) {
      const el = document.createElement('div');
      el.className = 'lk-quest-guide-pin';
      el.style.display = 'none';
      const arrowEl = document.createElement('span');
      arrowEl.className = 'lk-qg-arrow';
      const textEl = document.createElement('span');
      textEl.className = 'lk-qg-text';
      el.append(textEl, arrowEl);
      this.questGuidesLayer.appendChild(el);
      this.guidePinPool.push({
        el,
        arrowEl,
        textEl,
        lastArrow: '',
        lastText: '',
        lastTurnIn: false,
      });
    }

    const edgeEl = document.createElement('div');
    edgeEl.className = 'lk-quest-guide-edge';
    edgeEl.style.display = 'none';
    const edgeArrow = document.createElement('span');
    edgeArrow.className = 'lk-qg-edge-arrow';
    const edgeText = document.createElement('span');
    edgeText.className = 'lk-qg-text';
    edgeEl.append(edgeArrow, edgeText);
    this.questGuidesLayer.appendChild(edgeEl);
    this.guideEdgeEntry = {
      el: edgeEl,
      arrowEl: edgeArrow,
      textEl: edgeText,
      lastArrow: '',
      lastText: '',
      lastTurnIn: false,
    };

    // ---------------------------------------------------------------
    // 2. HUD Chrome Container (fades cleanly in Photo Mode)
    // ---------------------------------------------------------------
    this.hudChrome = document.createElement('div');
    this.hudChrome.className = 'lk-hud-chrome lk-hidden';

    // Top-Left: Mini-map + Location Badge + Compact Quest Tracker
    const topLeft = document.createElement('div');
    topLeft.className = 'lk-top-left';

    const minimapFrame = document.createElement('button');
    minimapFrame.type = 'button';
    minimapFrame.className = 'lk-minimap-frame';
    minimapFrame.title = 'Mở bản đồ thế giới (M)';
    minimapFrame.setAttribute('aria-label', 'Mở bản đồ thế giới');
    minimapFrame.addEventListener('click', () => this.callbacks.onOpenMap());

    this.minimapBase = renderTerrainBaseCanvas(this.minimapSize);
    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.className = 'lk-minimap-canvas';
    this.minimapCanvas.width = this.minimapSize;
    this.minimapCanvas.height = this.minimapSize;
    this.minimapCtx = this.minimapCanvas.getContext('2d');

    const northTag = document.createElement('span');
    northTag.className = 'lk-minimap-north';
    northTag.textContent = 'B';

    minimapFrame.append(this.minimapCanvas, northTag);

    this.locationBadgeEl = document.createElement('div');
    this.locationBadgeEl.className = 'lk-location-badge';
    this.locationBadgeEl.textContent = 'Làng An Yên';

    const vitalRow = document.createElement('div');
    vitalRow.className = 'lk-vital-row';
    this.coinsBadgeEl = document.createElement('span');
    this.coinsBadgeEl.id = 'hud-coins';
    this.coinsBadgeEl.className = 'lk-coins-badge';
    this.coinsBadgeEl.textContent = '🪙 150';

    const staminaWrap = document.createElement('div');
    staminaWrap.className = 'lk-stamina-wrap';
    staminaWrap.title = 'Thể lực';
    staminaWrap.setAttribute('aria-label', 'Thanh thể lực');
    const staminaTrack = document.createElement('div');
    staminaTrack.className = 'lk-stamina-track';
    this.staminaFillEl = document.createElement('div');
    this.staminaFillEl.className = 'lk-stamina-fill';
    this.staminaFillEl.style.width = '100%';
    staminaTrack.appendChild(this.staminaFillEl);
    staminaWrap.appendChild(staminaTrack);
    vitalRow.append(this.coinsBadgeEl, staminaWrap);

    this.questTrackerBtn = document.createElement('button');
    this.questTrackerBtn.type = 'button';
    this.questTrackerBtn.className = 'lk-quest-tracker lk-hidden';
    this.questTrackerBtn.title = 'Mở nhật ký nhiệm vụ (J)';
    this.questTrackerBtn.addEventListener('click', () => this.callbacks.onOpenJournal());

    const qtLabel = document.createElement('div');
    qtLabel.className = 'lk-qt-label';
    const qtTag = document.createElement('span');
    qtTag.textContent = 'Nhiệm vụ';
    this.qtCountEl = document.createElement('span');
    qtLabel.append(qtTag, this.qtCountEl);

    this.qtTitleEl = document.createElement('div');
    this.qtTitleEl.className = 'lk-qt-title';

    this.qtSubEl = document.createElement('div');
    this.qtSubEl.className = 'lk-qt-sub';

    const qtTrack = document.createElement('div');
    qtTrack.className = 'lk-progress-track';
    this.qtFillEl = document.createElement('div');
    this.qtFillEl.className = 'lk-progress-fill';
    qtTrack.appendChild(this.qtFillEl);

    this.questTrackerBtn.append(qtLabel, this.qtTitleEl, this.qtSubEl, qtTrack);
    topLeft.append(minimapFrame, this.locationBadgeEl, vitalRow, this.questTrackerBtn);

    // Top-Center: Compass Bar + Time-of-Day Clock
    const topCenter = document.createElement('div');
    topCenter.className = 'lk-top-center';

    const compassBar = document.createElement('div');
    compassBar.className = 'lk-compass-bar';

    this.compassViewport = document.createElement('div');
    this.compassViewport.className = 'lk-compass-viewport';

    const pointer = document.createElement('div');
    pointer.className = 'lk-compass-pointer';

    this.compassTrack = document.createElement('div');
    this.compassTrack.className = 'lk-compass-track';

    // Build cardinal ticks
    for (const c of CARDINAL_TICKS) {
      const el = document.createElement('div');
      el.className = 'lk-compass-tick';
      const span = document.createElement('span');
      span.className = c.sub
        ? 'lk-compass-sub'
        : c.north
          ? 'lk-compass-cardinal is-north'
          : 'lk-compass-cardinal';
      span.textContent = c.label;
      el.appendChild(span);
      this.compassTrack.appendChild(el);
      this.compassTicks.push({ el, angleRad: c.angleRad });
    }

    // Build landmark ticks
    for (const lm of LANDMARKS) {
      const el = document.createElement('div');
      el.className = 'lk-compass-tick';
      el.title = lm.nameVi;
      const dot = document.createElement('span');
      dot.className = 'lk-compass-landmark-dot';
      el.appendChild(dot);
      this.compassTrack.appendChild(el);
      this.compassTicks.push({
        el,
        dotEl: dot,
        landmarkId: lm.id,
        pos: lm.position,
      });
    }

    this.compassViewport.append(pointer, this.compassTrack);

    const clockPill = document.createElement('div');
    clockPill.className = 'lk-clock-pill';
    this.clockIconEl = document.createElement('span');
    this.clockIconEl.className = 'lk-clock-icon';
    this.clockIconEl.innerHTML = PHASE_ICON_SVG.day;
    this.clockTimeEl = document.createElement('span');
    this.clockTimeEl.textContent = '09:00';
    this.clockPhaseEl = document.createElement('span');
    this.clockPhaseEl.className = 'lk-clock-phase';
    this.clockPhaseEl.textContent = 'Sáng';
    clockPill.append(this.clockIconEl, this.clockTimeEl, this.clockPhaseEl);

    compassBar.append(this.compassViewport, clockPill);

    this.lunarChipEl = document.createElement('div');
    this.lunarChipEl.id = 'hud-lunar-chip';
    this.lunarChipEl.className = 'lk-lunar-chip';
    this.lunarChipEl.textContent = 'Mùng 1 · Xuân · Nắng ấm';

    topCenter.append(compassBar, this.lunarChipEl);

    // Top-Right: Toolbar Pills (includes dual camera mode toggle)
    const topRight = document.createElement('div');
    topRight.className = 'lk-top-right';

    this.cameraModeBtn = document.createElement('button');
    this.cameraModeBtn.id = 'btn-camera-mode';
    this.cameraModeBtn.type = 'button';
    this.cameraModeBtn.className = 'lk-pill-btn lk-pill-camera';
    this.cameraModeBtn.setAttribute('aria-label', 'Chuyển sang góc nhìn thứ 1 (V)');
    this.cameraModeBtn.title = 'Đổi góc nhìn thứ 1 / thứ 3 (V)';
    const camCap = document.createElement('span');
    camCap.className = 'lk-keycap';
    camCap.textContent = 'V';
    this.cameraModeLabelEl = document.createElement('span');
    this.cameraModeLabelEl.className = 'lk-pill-label lk-pill-label-keep';
    this.cameraModeLabelEl.textContent = 'Góc 3';
    this.cameraModeBtn.append(camCap, this.cameraModeLabelEl);
    this.cameraModeBtn.addEventListener('click', () => this.callbacks.onToggleCameraMode?.());
    topRight.appendChild(this.cameraModeBtn);

    const toolDefs: ReadonlyArray<{
      id: string;
      key: string;
      label: string;
      onClick: () => void;
    }> = [
      { id: 'btn-hud-map', key: 'M', label: 'Bản đồ', onClick: () => this.callbacks.onOpenMap() },
      { id: 'btn-hud-journal', key: 'J', label: 'Nhật ký', onClick: () => this.callbacks.onOpenJournal() },
      { id: 'btn-hud-photo', key: 'P', label: 'Chụp ảnh', onClick: () => this.callbacks.onOpenPhoto() },
      { id: 'btn-hud-pause', key: 'Esc', label: 'Cài đặt', onClick: () => this.callbacks.onOpenPause() },
    ];
    for (const def of toolDefs) {
      const btn = document.createElement('button');
      btn.id = def.id;
      btn.type = 'button';
      btn.className = 'lk-pill-btn';
      btn.setAttribute('aria-label', `${def.label} (${def.key})`);
      const cap = document.createElement('span');
      cap.className = 'lk-keycap';
      cap.textContent = def.key;
      const lbl = document.createElement('span');
      lbl.className = 'lk-pill-label';
      lbl.textContent = def.label;
      btn.append(cap, lbl);
      btn.addEventListener('click', def.onClick);
      topRight.appendChild(btn);
    }

    // Minimalist First-Person Center Reticle Dot
    this.fpReticleEl = document.createElement('div');
    this.fpReticleEl.id = 'fp-reticle';
    this.fpReticleEl.className = 'lk-fp-reticle lk-hidden';
    this.fpReticleEl.setAttribute('aria-hidden', 'true');

    // Bottom-Center: Interaction Prompt
    this.interactPromptEl = document.createElement('div');
    this.interactPromptEl.id = 'interaction-prompt';
    this.interactPromptEl.className = 'lk-interact-prompt lk-hidden';
    const keyBadge = document.createElement('span');
    keyBadge.className = 'lk-interact-key';
    keyBadge.textContent = 'E';
    const textCol = document.createElement('div');
    textCol.className = 'lk-interact-text';
    this.interactLabelEl = document.createElement('span');
    this.interactLabelEl.className = 'lk-interact-label';
    this.interactSubEl = document.createElement('span');
    this.interactSubEl.className = 'lk-interact-sub';
    textCol.append(this.interactLabelEl, this.interactSubEl);
    this.interactPromptEl.append(keyBadge, textCol);

    // Cozy "Dừng chân" Corner Strip (replaces repeat [E] seat prompt while sitting!)
    this.sittingPillEl = document.createElement('div');
    this.sittingPillEl.id = 'sitting-pill';
    this.sittingPillEl.className = 'lk-sitting-strip lk-hidden';

    const sitHead = document.createElement('div');
    sitHead.className = 'lk-sitting-head';
    const sitTitle = document.createElement('strong');
    sitTitle.textContent = 'Dừng chân';
    this.sittingClockEl = document.createElement('span');
    this.sittingClockEl.className = 'lk-sitting-clock';
    this.sittingClockEl.textContent = '09:00 · Sáng';
    sitHead.append(sitTitle, this.sittingClockEl);

    const sitNote = document.createElement('div');
    sitNote.className = 'lk-sitting-note';
    sitNote.textContent = 'Thể lực hồi phục êm ái · ';
    const sitKey = document.createElement('span');
    sitKey.className = 'lk-keycap';
    sitKey.textContent = 'WASD';
    sitNote.append(sitKey, document.createTextNode(' để đứng dậy'));

    this.sittingPillEl.append(sitHead, sitNote);

    // Diegetic Fishing Bobber Ring / Bite Pulse (zero fullscreen modal!)
    this.fishingHudEl = document.createElement('div');
    this.fishingHudEl.id = 'fishing-hud';
    this.fishingHudEl.className = 'lk-fishing-hud lk-hidden';
    const fishRing = document.createElement('div');
    fishRing.className = 'lk-fishing-ring';
    const fishDot = document.createElement('div');
    fishDot.className = 'lk-fishing-dot';
    fishRing.appendChild(fishDot);
    this.fishingLabelEl = document.createElement('div');
    this.fishingLabelEl.className = 'lk-fishing-label';
    this.fishingHudEl.append(fishRing, this.fishingLabelEl);

    // Non-blocking Bottom-Side Road Event Banner
    this.roadEventEl = document.createElement('div');
    this.roadEventEl.id = 'road-event-banner';
    this.roadEventEl.className = 'lk-road-event lk-hidden';
    this.roadEventEl.setAttribute('role', 'region');
    this.roadEventEl.setAttribute('aria-label', 'Sự kiện đường thiên lý');
    this.roadEventTitleEl = document.createElement('div');
    this.roadEventTitleEl.className = 'lk-road-event-title';
    this.roadEventTextEl = document.createElement('div');
    this.roadEventTextEl.className = 'lk-road-event-text';
    this.roadEventChoicesEl = document.createElement('div');
    this.roadEventChoicesEl.className = 'lk-road-event-choices';
    this.roadEventEl.append(this.roadEventTitleEl, this.roadEventTextEl, this.roadEventChoicesEl);

    // Whisper-subtle restore badge when HUD is hidden via [H]
    this.hudHiddenBadgeEl = document.createElement('button');
    this.hudHiddenBadgeEl.id = 'hud-hidden-badge';
    this.hudHiddenBadgeEl.type = 'button';
    this.hudHiddenBadgeEl.className = 'lk-hud-hidden-badge lk-hidden';
    this.hudHiddenBadgeEl.title = 'Nhấn H để hiện lại giao diện';
    this.hudHiddenBadgeEl.textContent = 'H · Hiện HUD';
    this.hudHiddenBadgeEl.addEventListener('click', () => {
      this.callbacks.onToggleHudHidden?.();
    });

    // Bottom-Center-Above-Hints Vehicle Switcher Strip
    const vehicleStrip = document.createElement('div');
    vehicleStrip.id = 'vehicle-strip';
    vehicleStrip.className = 'lk-vehicle-strip';
    vehicleStrip.setAttribute('aria-label', 'Chọn phương tiện');
    for (const item of VEHICLE_ITEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lk-vehicle-btn';
      btn.dataset.vehicle = item.mode;
      btn.title = `${item.label} (${item.key})`;
      const k = document.createElement('span');
      k.className = 'lk-keycap';
      k.textContent = item.key;
      const lbl = document.createElement('span');
      lbl.textContent = item.label;
      btn.append(k, lbl);
      btn.addEventListener('click', () => {
        this.callbacks.onSelectVehicle?.(item.mode);
      });
      this.vehicleButtons.set(item.mode, btn);
      vehicleStrip.appendChild(btn);
    }

    // Bottom-Right: Subtle Control Hints
    const hints = document.createElement('div');
    hints.className = 'lk-bottom-right-hints';
    const hintPairs: ReadonlyArray<{ k: string; l: string }> = [
      { k: 'WASD', l: 'Di chuyển' },
      { k: 'Ctrl', l: 'Khóa chuột' },
      { k: 'V', l: 'Góc nhìn' },
      { k: 'R', l: 'Nghỉ' },
      { k: 'M', l: 'Bản đồ' },
    ];
    hintPairs.forEach((h, i) => {
      if (i > 0) {
        const sep = document.createElement('span');
        sep.textContent = '·';
        sep.style.opacity = '0.5';
        hints.appendChild(sep);
      }
      const item = document.createElement('span');
      item.className = 'lk-hint-item';
      const cap = document.createElement('strong');
      cap.style.color = '#e6bc62';
      cap.textContent = h.k;
      item.append(cap, document.createTextNode(` ${h.l}`));
      hints.appendChild(item);
    });

    this.hudChrome.append(
      this.fpReticleEl,
      topLeft,
      topCenter,
      topRight,
      this.fishingHudEl,
      this.interactPromptEl,
      this.sittingPillEl,
      this.roadEventEl,
      vehicleStrip,
      hints,
    );

    // ---------------------------------------------------------------
    // 3. Toast Stack
    // ---------------------------------------------------------------
    this.toastStackEl = document.createElement('div');
    this.toastStackEl.className = 'lk-toast-stack';
    this.toastStackEl.setAttribute('aria-live', 'polite');

    // ---------------------------------------------------------------
    // 4. Photo Mode Frame & Shutter Flash
    // ---------------------------------------------------------------
    this.photoOverlay = document.createElement('div');
    this.photoOverlay.className = 'lk-photo-overlay lk-hidden';
    for (const c of ['tl', 'tr', 'bl', 'br']) {
      const corner = document.createElement('div');
      corner.className = `lk-photo-corner ${c}`;
      this.photoOverlay.appendChild(corner);
    }
    const strip = document.createElement('div');
    strip.className = 'lk-photo-strip';
    strip.textContent = '[P / Esc] Thoát · [Enter / Space] Lưu ảnh PNG';
    this.photoOverlay.appendChild(strip);

    this.photoFlash = document.createElement('div');
    this.photoFlash.className = 'lk-photo-flash';

    // ---------------------------------------------------------------
    // 5. Title / Welcome Screen
    // ---------------------------------------------------------------
    this.titleOverlay = document.createElement('div');
    this.titleOverlay.id = 'title-overlay';
    this.titleOverlay.className = 'lk-title-overlay';

    const card = document.createElement('div');
    card.className = 'lk-title-card';

    const sealRow = document.createElement('div');
    sealRow.className = 'lk-title-seal-row';
    const seal = document.createElement('span');
    seal.className = 'lk-seal-stamp';
    seal.textContent = 'Lữ';
    seal.setAttribute('aria-hidden', 'true');
    const kicker = document.createElement('span');
    kicker.className = 'lk-title-kicker';
    kicker.textContent = 'Miền Ký Ức Việt Nam';
    sealRow.append(seal, kicker);

    const heading = document.createElement('h1');
    heading.className = 'lk-title-heading';
    heading.textContent = 'Lữ Khách Cố Hương';

    const subtitle = document.createElement('p');
    subtitle.className = 'lk-title-subtitle';
    subtitle.textContent = 'Một chuyến du hành nhẹ nhàng về miền ký ức';

    const actions = document.createElement('div');
    actions.className = 'lk-title-actions';

    this.startNewBtn = document.createElement('button');
    this.startNewBtn.id = 'btn-start-new';
    this.startNewBtn.type = 'button';
    this.startNewBtn.className = 'lk-btn lk-btn-primary';
    this.startNewBtn.textContent = 'Bắt đầu du hành';
    this.startNewBtn.addEventListener('click', () => this.callbacks.onStartNew());

    this.continueBtn = document.createElement('button');
    this.continueBtn.id = 'btn-continue';
    this.continueBtn.type = 'button';
    this.continueBtn.className = 'lk-btn lk-btn-gold lk-hidden';
    this.continueBtn.disabled = true;
    this.continueBtn.textContent = 'Tiếp tục hành trình';
    this.continueBtn.addEventListener('click', () => this.callbacks.onContinue());

    actions.append(this.startNewBtn, this.continueBtn);

    const footer = document.createElement('div');
    footer.className = 'lk-title-footer';
    const fLeft = document.createElement('span');
    fLeft.textContent = 'WASD · Chuột · E · M · J · P';
    const fRight = document.createElement('span');
    fRight.textContent = '24 địa danh · 105 cư dân · Ngoại tuyến';
    footer.append(fLeft, fRight);

    card.append(sealRow, heading, subtitle, actions, footer);
    this.titleOverlay.appendChild(card);

    this.root.append(
      this.questGuidesLayer,
      this.bubblesLayer,
      this.hudChrome,
      this.hudHiddenBadgeEl,
      this.toastStackEl,
      this.photoOverlay,
      this.photoFlash,
      this.titleOverlay,
    );
  }

  setHasSave(hasSave: boolean): void {
    this.hasSave = hasSave;
    this.continueBtn.disabled = !hasSave;
    this.continueBtn.classList.toggle('lk-hidden', !hasSave);
  }

  setQuestTracker(tracker: QuestTrackerInfo | null): void {
    this.currentQuestTracker = tracker;
    if (!tracker) {
      this.questTrackerBtn.classList.add('lk-hidden');
      return;
    }
    // Pass 3 P2 fix: Keep Chinh Phục Thiên Lý tracker badge consistent with "(X/24)" subtitle
    let displayCurrent = tracker.current;
    let displayTarget = tracker.target;
    if (tracker.target === 25) {
      const m = /\((\d+)\/(\d+)\)/.exec(tracker.subtitle);
      if (m) {
        displayCurrent = Number(m[1]);
        displayTarget = Number(m[2]);
      }
    }
    this.qtTitleEl.textContent = tracker.title;
    this.qtSubEl.textContent = tracker.subtitle;
    this.qtCountEl.textContent = `${displayCurrent}/${displayTarget}`;
    const pct = displayTarget > 0 ? Math.min(100, (displayCurrent / displayTarget) * 100) : 0;
    this.qtFillEl.style.width = `${pct}%`;
    this.questTrackerBtn.classList.toggle('lk-hidden', !this.started);
  }

  setActiveQuestLandmark(landmarkId: LandmarkId | null): void {
    this.activeQuestLandmarkId = landmarkId;
  }

  setCameraMode(mode: CameraViewMode): void {
    this.cameraMode = mode;
    const isFp = mode === 'first_person';
    this.cameraModeLabelEl.textContent = isFp ? 'Góc 1' : 'Góc 3';
    this.cameraModeBtn.setAttribute(
      'aria-label',
      isFp ? 'Chuyển sang góc nhìn thứ 3 (V)' : 'Chuyển sang góc nhìn thứ 1 (V)',
    );
    this.cameraModeBtn.classList.toggle('is-first-person', isFp);
    this.syncReticleVisibility();
  }

  private syncReticleVisibility(): void {
    const show =
      this.started &&
      !this.activeModalOpen &&
      !this.hudHidden &&
      this.cameraMode === 'first_person';
    this.fpReticleEl.classList.toggle('lk-hidden', !show);
    this.fpReticleEl.classList.toggle('is-active', show && this.hasInteractable);
  }

  private syncFishingHud(state: FishingState, show: boolean): void {
    if (!show || state === 'idle') {
      this.fishingHudEl.classList.add('lk-hidden');
      this.lastFishingState = state;
      return;
    }
    this.fishingHudEl.classList.remove('lk-hidden');
    if (this.lastFishingState !== state) {
      this.lastFishingState = state;
      this.fishingHudEl.className = `lk-fishing-hud is-${state}`;
      switch (state) {
        case 'casting':
          this.fishingLabelEl.textContent = 'Đang quăng cần...';
          break;
        case 'waiting':
          this.fishingLabelEl.textContent = 'Chờ cá cắn câu... [F] Thu cần';
          break;
        case 'bite':
          this.fishingLabelEl.textContent = '[F] Kéo cần!';
          break;
        case 'caught':
          this.fishingLabelEl.textContent = 'Câu được cá tươi!';
          break;
        case 'missed':
          this.fishingLabelEl.textContent = 'Cá tuột mất rồi...';
          break;
      }
    }
  }

  private syncRoadEventBanner(event: RoadEventState | null, show: boolean): void {
    if (!show || !event) {
      this.roadEventEl.classList.add('lk-hidden');
      this.lastRoadEventId = null;
      return;
    }
    this.roadEventEl.classList.remove('lk-hidden');
    if (this.lastRoadEventId === event.id) return;
    this.lastRoadEventId = event.id;

    this.roadEventTitleEl.textContent = event.speakerNameVi
      ? `${event.titleVi} · ${event.speakerNameVi}`
      : event.titleVi;
    this.roadEventTextEl.textContent = event.textVi;
    this.roadEventChoicesEl.innerHTML = '';

    for (const ch of event.choices.slice(0, 2)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lk-btn lk-btn-primary lk-btn-compact';
      btn.textContent = ch.labelVi;
      btn.addEventListener('click', () => {
        this.callbacks.onResolveRoadEvent?.(event.id, ch.id);
      });
      this.roadEventChoicesEl.appendChild(btn);
    }
  }

  syncState(snapshot: GameStateSnapshot): void {
    this.started = snapshot.started;
    this.activeModalOpen = snapshot.activeModal !== 'none';
    this.hudHidden = Boolean(snapshot.hudHidden);
    this.questMarkerMode = snapshot.questMarkerMode ?? 'tracked_only';
    this.discoveredSet = new Set(snapshot.discoveredLandmarks);

    this.titleOverlay.classList.toggle('lk-hidden', snapshot.started);
    this.hudChrome.classList.toggle('lk-hidden', !snapshot.started);
    this.root.classList.toggle('lk-hud-hidden', snapshot.started && this.hudHidden);
    this.root.classList.toggle('lk-photo-mode', snapshot.activeModal === 'photo');
    this.root.classList.toggle('lk-modal-open', this.activeModalOpen);
    this.photoOverlay.classList.toggle('lk-hidden', snapshot.activeModal !== 'photo');
    this.hudHiddenBadgeEl.classList.toggle(
      'lk-hidden',
      !(snapshot.started && this.hudHidden && snapshot.activeModal === 'none'),
    );

    this.questTrackerBtn.classList.toggle(
      'lk-hidden',
      !snapshot.started || this.currentQuestTracker === null,
    );

    // Location badge
    if (snapshot.currentLandmark) {
      const lm = getLandmarkById(snapshot.currentLandmark);
      this.locationBadgeEl.textContent = lm.nameVi;
      this.locationBadgeEl.classList.remove('lk-hidden');
    } else {
      this.locationBadgeEl.textContent = 'Đường mòn cố hương';
    }

    // Clock & Lunar/Weather chip sync
    this.syncClock(snapshot.time);
    const lunarText = formatLunarWeatherChip(snapshot.calendarWeather);
    if (lunarText !== this.lastLunarChipText) {
      this.lastLunarChipText = lunarText;
      this.lunarChipEl.textContent = lunarText;
      this.lunarChipEl.classList.toggle('is-festival', snapshot.festival !== 'none');
      this.lunarChipEl.classList.toggle('is-flood', snapshot.calendarWeather.floodActive);
    }

    // Coins & Stamina bar sync
    this.coinsBadgeEl.textContent = `🪙 ${snapshot.coins}`;
    const staminaPct = Math.max(0, Math.min(100, snapshot.stamina));
    this.staminaFillEl.style.width = `${staminaPct.toFixed(0)}%`;
    this.staminaFillEl.classList.toggle('is-low', staminaPct < 25);
    this.staminaFillEl.classList.toggle('is-buffed', snapshot.staminaBuff !== null);
    this.staminaFillEl.parentElement?.setAttribute(
      'title',
      snapshot.staminaBuff
        ? `Thể lực · ${snapshot.staminaBuff.labelVi} (${Math.ceil(snapshot.staminaBuff.remainingSec)}s)`
        : 'Thể lực',
    );

    // Vehicle switcher strip sync
    for (const mode of ALL_VEHICLE_MODES) {
      const btn = this.vehicleButtons.get(mode);
      if (!btn) continue;
      const unlocked = snapshot.unlockedVehicles.includes(mode);
      const active = snapshot.vehicleMode === mode;
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-locked', !unlocked);
      btn.disabled = !unlocked;
      btn.setAttribute('aria-pressed', String(active));
    }

    // Interaction prompt (hide repeat [E] seat prompt when sitting!)
    const inExploration = snapshot.started && snapshot.activeModal === 'none' && !this.hudHidden;
    const showSittingPill = inExploration && snapshot.isSitting;
    this.sittingPillEl.classList.toggle('lk-hidden', !showSittingPill);

    // Diegetic fishing HUD & non-blocking road event banner
    this.syncFishingHud(snapshot.fishingState ?? 'idle', inExploration);
    this.syncRoadEventBanner(snapshot.activeRoadEvent ?? null, inExploration);

    const target = inExploration && !snapshot.isSitting ? snapshot.nearestInteractable : null;
    this.hasInteractable = target !== null;
    if (target) {
      this.interactLabelEl.textContent = target.labelVi;
      this.interactSubEl.textContent = target.subLabelVi;
      this.interactSubEl.classList.toggle('lk-hidden', !target.subLabelVi);
      this.interactPromptEl.classList.remove('lk-hidden');
    } else {
      this.interactPromptEl.classList.add('lk-hidden');
    }

    // Camera mode pill & reticle
    this.setCameraMode(snapshot.cameraMode);

    // Hide guides immediately when title/modal/photo/hudHidden/off is active
    if (!this.started || this.activeModalOpen || this.hudHidden || this.questMarkerMode === 'off') {
      this.hideAllQuestGuides();
    }

    // Keep compass landmark dot classes up to date
    for (const tick of this.compassTicks) {
      if (!tick.dotEl || !tick.landmarkId) continue;
      tick.dotEl.classList.toggle('is-discovered', this.discoveredSet.has(tick.landmarkId));
      tick.dotEl.classList.toggle('is-quest', this.activeQuestLandmarkId === tick.landmarkId);
    }

    // Re-sync continue button visibility
    if (!snapshot.started) {
      this.continueBtn.disabled = !this.hasSave;
      this.continueBtn.classList.toggle('lk-hidden', !this.hasSave);
    }
  }

  private syncClock(timeState: TimeOfDayState): void {
    const formatted = formatClockHHMM(timeState.hour);
    if (formatted !== this.lastClockText) {
      this.lastClockText = formatted;
      this.clockTimeEl.textContent = formatted;
    }
    const period = getVietnameseClockPeriod(timeState.hour);
    if (period.label !== this.lastClockLabel) {
      this.lastClockLabel = period.label;
      this.clockPhaseEl.textContent = period.label;
    }
    this.sittingClockEl.textContent = `${formatted} · ${period.label}`;
    if (period.iconKey !== this.lastIconKey) {
      this.lastIconKey = period.iconKey;
      this.clockIconEl.innerHTML = PHASE_ICON_SVG[period.iconKey];
    }
  }

  showToast(toast: ToastEvent): void {
    // Cap at 3 simultaneous toasts so screen stays serene
    while (this.activeToasts.length >= 3) {
      const oldest = this.activeToasts.shift();
      if (oldest) {
        window.clearTimeout(oldest.timer);
        oldest.el.remove();
      }
    }

    const el = document.createElement('div');
    el.className = `lk-toast kind-${toast.kind}`;

    const dot = document.createElement('span');
    dot.className = 'lk-toast-dot';
    dot.setAttribute('aria-hidden', 'true');

    const body = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'lk-toast-title';
    title.textContent = toast.titleVi;
    body.appendChild(title);

    if (toast.messageVi) {
      const msg = document.createElement('div');
      msg.className = 'lk-toast-msg';
      msg.textContent = toast.messageVi;
      body.appendChild(msg);
    }

    el.append(dot, body);
    this.toastStackEl.appendChild(el);

    const duration = toast.durationMs ?? 3400;
    const entry = { el, timer: 0 };
    entry.timer = window.setTimeout(() => {
      el.classList.add('is-leaving');
      window.setTimeout(() => {
        el.remove();
        const idx = this.activeToasts.indexOf(entry);
        if (idx >= 0) this.activeToasts.splice(idx, 1);
      }, 280);
    }, duration);
    this.activeToasts.push(entry);
  }

  triggerPhotoFlash(): void {
    this.photoFlash.classList.remove('is-flashing');
    // Force reflow to restart flash animation cleanly
    void this.photoFlash.offsetWidth;
    this.photoFlash.classList.add('is-flashing');
  }

  hideBubble(npcId: string): void {
    const entry = this.bubblePool.get(npcId);
    if (!entry) return;
    entry.el.style.display = 'none';
  }

  updateFrame(
    camera: THREE.Camera,
    cameraYaw: number,
    playerPos: Vec3,
    playerYaw: number,
    npcs: NpcRuntimeSnapshot[],
    bubbles: NpcBubbleEvent[],
    timeState: TimeOfDayState,
    showBubbles: boolean,
    guideMarkers: QuestGuideMarker[] = [],
  ): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastPulseMs) * 0.001);
    this.lastPulseMs = now;
    this.pulseTime += dt;

    if (!this.started) {
      this.hideAllQuestGuides();
      return;
    }

    this.syncClock(timeState);

    // Derive heading directly from camera forward so compass is immune to yaw-sign differences
    camera.getWorldDirection(this.camDir);
    const heading =
      Math.hypot(this.camDir.x, this.camDir.z) > 0.01
        ? Math.atan2(this.camDir.x, -this.camDir.z)
        : cameraYaw;

    this.updateCompass(heading, playerPos);
    this.updateMiniMap(playerPos, playerYaw, heading, npcs, guideMarkers);

    if (showBubbles && !this.activeModalOpen && !this.hudHidden && this.questMarkerMode !== 'off' && guideMarkers.length > 0) {
      this.updateQuestGuides(camera, playerPos, guideMarkers);
    } else {
      this.hideAllQuestGuides();
    }

    if (showBubbles && !this.hudHidden && bubbles.length > 0) {
      this.updateSpeechBubbles(camera, bubbles);
    } else {
      for (const entry of this.bubblePool.values()) {
        entry.el.style.display = 'none';
      }
    }
  }

  private hideAllQuestGuides(): void {
    for (const entry of this.guidePinPool) {
      entry.el.style.display = 'none';
    }
    this.guideEdgeEntry.el.style.display = 'none';
  }

  private updateQuestGuides(
    camera: THREE.Camera,
    playerPos: Vec3,
    guideMarkers: QuestGuideMarker[],
  ): void {
    const viewW = this.questGuidesLayer.clientWidth || window.innerWidth;
    const viewH = this.questGuidesLayer.clientHeight || window.innerHeight;
    if (viewW <= 0 || viewH <= 0) return;

    // Sort active markers by distance from player
    const ranked = guideMarkers
      .map((marker) => ({
        marker,
        dist: Math.hypot(
          marker.position.x - playerPos.x,
          marker.position.z - playerPos.z,
        ),
      }))
      .sort((a, b) => a.dist - b.dist);

    const closestCandidates = ranked.slice(0, MAX_SCREEN_GUIDES);
    const onScreenLayouts: OnScreenGuideLayout[] = [];
    let closestWasOnScreen = false;

    const safeMinX = 76;
    const safeMaxX = viewW - 76;
    // Pass 3 P2 fix: Keep projected guide pins clear of top-center #hud-lunar-chip
    const safeMinY = 104;
    const safeMaxY = viewH - 118;

    for (let i = 0; i < closestCandidates.length; i++) {
      const { marker, dist } = closestCandidates[i];
      if (dist > ON_SCREEN_GUIDE_MAX_DIST) continue;
      // Diegetic arrival: hide proximity guide arrows inside 25m when in tracked_only mode
      if (this.questMarkerMode === 'tracked_only' && dist < 25) {
        if (i === 0) closestWasOnScreen = true;
        continue;
      }

      this.projVec.set(marker.position.x, marker.position.y + 1.8, marker.position.z);
      this.projVec.project(camera);

      if (this.projVec.z < -1 || this.projVec.z > 1) continue;

      const sx = (this.projVec.x * 0.5 + 0.5) * viewW;
      const sy = (-this.projVec.y * 0.5 + 0.5) * viewH;

      if (sx < safeMinX || sx > safeMaxX || sy < safeMinY || sy > safeMaxY) {
        continue;
      }

      if (i === 0) closestWasOnScreen = true;

      const distInt = Math.max(1, Math.round(dist));
      const entry = this.guidePinPool[onScreenLayouts.length];
      onScreenLayouts.push({
        entry,
        sx,
        sy,
        dist,
        turnIn: Boolean(marker.isTurnIn),
        arrow: '▼',
        text: `${marker.labelVi} · ${distInt}m`,
      });
    }

    // Simple vertical separation for overlapping on-screen pins
    onScreenLayouts.sort((a, b) => b.sy - a.sy);
    for (let i = 1; i < onScreenLayouts.length; i++) {
      const curr = onScreenLayouts[i];
      for (let j = 0; j < i; j++) {
        const other = onScreenLayouts[j];
        if (Math.abs(curr.sx - other.sx) < 126 && Math.abs(curr.sy - other.sy) < 34) {
          curr.sy = Math.max(safeMinY, other.sy - 36);
        }
      }
    }

    const bob = Math.sin(this.pulseTime * 3.6) * 4.5;
    for (let i = 0; i < this.guidePinPool.length; i++) {
      const entry = this.guidePinPool[i];
      const layout = onScreenLayouts[i];
      if (!layout) {
        entry.el.style.display = 'none';
        continue;
      }
      if (entry.lastText !== layout.text) {
        entry.lastText = layout.text;
        entry.textEl.textContent = layout.text;
      }
      if (entry.lastArrow !== layout.arrow) {
        entry.lastArrow = layout.arrow;
        entry.arrowEl.textContent = layout.arrow;
      }
      if (entry.lastTurnIn !== layout.turnIn) {
        entry.lastTurnIn = layout.turnIn;
        entry.el.classList.toggle('is-turnin', layout.turnIn);
      }
      const scale = layout.dist < 12 ? 1.0 : layout.dist < 40 ? 0.94 : 0.88;
      entry.el.style.display = 'inline-flex';
      entry.el.style.transform = `translate3d(${layout.sx.toFixed(1)}px, ${(layout.sy + bob).toFixed(1)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
    }

    // Edge/compass-anchored calm indicator for SINGLE closest active objective when off-screen or >95m
    const primary = ranked[0];
    if (primary && !closestWasOnScreen) {
      const dx = primary.marker.position.x - playerPos.x;
      const dz = primary.marker.position.z - playerPos.z;
      const distInt = Math.max(1, Math.round(primary.dist));

      // Project onto camera XZ forward / right plane
      let fwdX = this.camDir.x;
      let fwdZ = this.camDir.z;
      const fLen = Math.hypot(fwdX, fwdZ);
      if (fLen > 0.001) {
        fwdX /= fLen;
        fwdZ /= fLen;
      } else {
        fwdX = 0;
        fwdZ = -1;
      }
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const dotFwd = dx * fwdX + dz * fwdZ;
      const dotRight = dx * rightX + dz * rightZ;
      const bearing = Math.atan2(dotRight, dotFwd);

      let dirArrow = '▲';
      let ex = viewW * 0.5;
      let ey = 104;
      let sideClass = 'is-top';

      if (bearing < -0.35) {
        dirArrow = '←';
        ex = 18;
        ey = Math.max(290, Math.min(viewH - 110, viewH * 0.58));
        sideClass = 'is-left';
      } else if (bearing > 0.35) {
        dirArrow = '→';
        ex = viewW - 18;
        ey = Math.max(110, Math.min(viewH - 110, viewH * 0.52));
        sideClass = 'is-right';
      }

      const edgeText = `${primary.marker.labelVi} · ${distInt}m`;
      const edge = this.guideEdgeEntry;
      if (edge.lastText !== edgeText) {
        edge.lastText = edgeText;
        edge.textEl.textContent = edgeText;
      }
      if (edge.lastArrow !== dirArrow) {
        edge.lastArrow = dirArrow;
        edge.arrowEl.textContent = dirArrow;
      }
      const isTurnIn = Boolean(primary.marker.isTurnIn);
      if (edge.lastTurnIn !== isTurnIn) {
        edge.lastTurnIn = isTurnIn;
        edge.el.classList.toggle('is-turnin', isTurnIn);
      }

      edge.el.classList.remove('is-top', 'is-left', 'is-right');
      edge.el.classList.add(sideClass);
      edge.el.style.display = 'inline-flex';
      if (sideClass === 'is-left') {
        edge.el.style.transform = `translate3d(${ex.toFixed(1)}px, ${ey.toFixed(1)}px, 0) translate(0, -50%)`;
      } else if (sideClass === 'is-right') {
        edge.el.style.transform = `translate3d(${ex.toFixed(1)}px, ${ey.toFixed(1)}px, 0) translate(-100%, -50%)`;
      } else {
        edge.el.style.transform = `translate3d(${ex.toFixed(1)}px, ${ey.toFixed(1)}px, 0) translate(-50%, 0)`;
      }
    } else {
      this.guideEdgeEntry.el.style.display = 'none';
    }
  }

  private updateCompass(headingRad: number, playerPos: Vec3): void {
    const width = this.compassViewport.clientWidth || 220;
    const halfW = width * 0.5;
    const fovSpanRad = Math.PI * 0.65; // ~117° visible span across compass bar

    for (const tick of this.compassTicks) {
      let targetAngle = tick.angleRad ?? 0;
      let distFactor = 1;

      if (tick.pos) {
        const dx = tick.pos.x - playerPos.x;
        const dz = tick.pos.z - playerPos.z;
        const dist = Math.hypot(dx, dz);
        targetAngle = Math.atan2(dx, -dz);
        if (dist < 10) distFactor = 0.4;
      }

      const delta = wrapAnglePi(targetAngle - headingRad);
      if (Math.abs(delta) > fovSpanRad * 0.6) {
        tick.el.style.opacity = '0';
        continue;
      }

      const xOffset = (delta / (fovSpanRad * 0.5)) * halfW;
      const edgeFade = Math.max(0, 1 - Math.abs(delta) / (fovSpanRad * 0.56));
      tick.el.style.transform = `translate(calc(-50% + ${xOffset.toFixed(1)}px), -50%)`;
      tick.el.style.opacity = (edgeFade * distFactor).toFixed(2);
    }
  }

  private updateMiniMap(
    playerPos: Vec3,
    playerYaw: number,
    camHeadingRad: number,
    npcs: NpcRuntimeSnapshot[],
    guideMarkers: QuestGuideMarker[],
  ): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const size = this.minimapSize;
    const halfSize = size * 0.5;

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.minimapBase, 0, 0, size, size);

    // Draw all 24 landmarks
    for (const lm of LANDMARKS) {
      const p = worldToCanvas(lm.position.x, lm.position.z, size);
      const discovered = this.discoveredSet.has(lm.id);
      const isQuest = this.activeQuestLandmarkId === lm.id;

      ctx.save();
      ctx.translate(p.cx, p.cy);
      ctx.rotate(Math.PI * 0.25);
      const r = isQuest ? 3.8 : 2.5;
      ctx.fillStyle = isQuest ? '#f3ca64' : discovered ? '#4fa888' : '#7b807a';
      ctx.strokeStyle = discovered || isQuest ? '#f6eedc' : '#252924';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }

    // Draw live 105 NPC dots cleanly: villagers tiny warm dots, story/chatting larger jade/gold
    const pulse = (Math.sin(this.pulseTime * 5.2) + 1) * 0.5;
    for (let pass = 0; pass < 2; pass++) {
      for (const npc of npcs) {
        const isStory = STORY_NPC_SET.has(npc.id);
        const chatting = npc.state === 'talking' || npc.state === 'seek_chat';
        const prominent = isStory || chatting;
        if ((pass === 0 && prominent) || (pass === 1 && !prominent)) continue;

        const p = worldToCanvas(npc.position.x, npc.position.z, size);
        ctx.save();
        if (isStory && chatting) {
          ctx.strokeStyle = `rgba(243, 202, 100, ${(0.45 + pulse * 0.5).toFixed(2)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(p.cx, p.cy, 3.4 + pulse * 2.0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = chatting ? '#f3ca64' : isStory ? '#80dec0' : '#e6cf98';
        ctx.strokeStyle = prominent ? '#18221c' : 'rgba(24, 34, 28, 0.65)';
        ctx.lineWidth = prominent ? 0.9 : 0.6;
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, isStory ? 2.2 : 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw pulsing bright gold Quest Objective dots + directional edge chevron (respects questMarkerMode)
    if (this.questMarkerMode !== 'off' && guideMarkers.length > 0) {
      let nearestMarker: QuestGuideMarker | null = null;
      let nearestDist = Infinity;
      for (const marker of guideMarkers) {
        const d = Math.hypot(
          marker.position.x - playerPos.x,
          marker.position.z - playerPos.z,
        );
        if (d < nearestDist) {
          nearestDist = d;
          nearestMarker = marker;
        }
        const p = worldToCanvas(marker.position.x, marker.position.z, size);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 214, 96, ${(0.45 + pulse * 0.5).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, 4.0 + pulse * 2.8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = marker.isTurnIn ? '#ffe16e' : '#f5a623';
        ctx.strokeStyle = '#3b2106';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      if (nearestMarker) {
        const np = worldToCanvas(nearestMarker.position.x, nearestMarker.position.z, size);
        const dx = np.cx - halfSize;
        const dy = np.cy - halfSize;
        const rad = Math.hypot(dx, dy);
        const edgeRadius = halfSize - 9;
        if (rad > edgeRadius) {
          const angle = Math.atan2(dy, dx);
          const cx = halfSize + Math.cos(angle) * edgeRadius;
          const cy = halfSize + Math.sin(angle) * edgeRadius;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angle);
          ctx.fillStyle = '#ffdf6b';
          ctx.strokeStyle = '#2d1904';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(5.5, 0);
          ctx.lineTo(-3.8, -3.5);
          ctx.lineTo(-1.8, 0);
          ctx.lineTo(-3.8, 3.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Player marker & subtle camera sight cone
    const pl = worldToCanvas(playerPos.x, playerPos.z, size);

    // Camera view cone
    const camMapAngle = Math.atan2(-Math.cos(camHeadingRad), Math.sin(camHeadingRad));
    ctx.save();
    ctx.translate(pl.cx, pl.cy);
    ctx.rotate(camMapAngle);
    ctx.fillStyle = 'rgba(246, 238, 220, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 20, -0.45, 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Player chevron (INITIAL_PLAYER_YAW = Math.PI faces -Z)
    const fx = Math.sin(playerYaw);
    const fz = Math.cos(playerYaw);
    const pAngle = Math.atan2(fz, fx);
    ctx.save();
    ctx.translate(pl.cx, pl.cy);
    ctx.rotate(pAngle);
    ctx.fillStyle = '#e85d3d';
    ctx.strokeStyle = '#fff8e8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private getOrCreateBubbleEntry(npcId: string): BubbleDomEntry {
    let entry = this.bubblePool.get(npcId);
    if (entry) return entry;

    const el = document.createElement('div');
    el.className = 'lk-npc-bubble';
    el.style.display = 'none';

    const speakerEl = document.createElement('div');
    speakerEl.className = 'lk-bubble-speaker';

    const textEl = document.createElement('div');
    textEl.className = 'lk-bubble-text';

    el.append(speakerEl, textEl);
    this.bubblesLayer.appendChild(el);

    entry = {
      npcId,
      el,
      speakerEl,
      textEl,
      lastSpeaker: '',
      lastText: '',
    };
    this.bubblePool.set(npcId, entry);
    return entry;
  }

  private updateSpeechBubbles(
    camera: THREE.Camera,
    bubbles: NpcBubbleEvent[],
  ): void {
    const viewW = this.bubblesLayer.clientWidth || window.innerWidth;
    const viewH = this.bubblesLayer.clientHeight || window.innerHeight;
    const activeIds = new Set<string>();
    const layouts: ProjectedBubbleLayout[] = [];

    for (const b of bubbles) {
      activeIds.add(b.npcId);
      const entry = this.getOrCreateBubbleEntry(b.npcId);

      // Update text only when it actually changes (zero DOM thrashing)
      if (entry.lastSpeaker !== b.speakerName) {
        entry.lastSpeaker = b.speakerName;
        entry.speakerEl.textContent = b.speakerName;
      }
      if (entry.lastText !== b.text) {
        entry.lastText = b.text;
        entry.textEl.textContent = b.text;
      }

      const dist = camera.position.distanceTo(
        this.projVec.set(b.worldPos.x, b.worldPos.y, b.worldPos.z),
      );
      if (dist > 38) {
        entry.el.style.display = 'none';
        continue;
      }

      this.projVec.project(camera);
      // Hide bubbles behind camera or outside clip depth
      if (this.projVec.z < -1 || this.projVec.z > 1) {
        entry.el.style.display = 'none';
        continue;
      }

      let sx = (this.projVec.x * 0.5 + 0.5) * viewW;
      let sy = (-this.projVec.y * 0.5 + 0.5) * viewH;

      // Distance fade & subtle scale
      const distAlpha = dist <= 18 ? 1 : Math.max(0, 1 - (dist - 18) / 20);
      const lifeFadeIn = b.duration > 0 ? Math.min(1, (b.duration - b.remaining) / 0.25) : 1;
      const lifeFadeOut = Math.min(1, Math.max(0, b.remaining / 0.45));
      const opacity = distAlpha * Math.min(lifeFadeIn, lifeFadeOut);
      if (opacity < 0.04) {
        entry.el.style.display = 'none';
        continue;
      }

      const scale = Math.max(0.76, Math.min(1.0, 1.0 - Math.max(0, dist - 8) * 0.008));

      entry.el.style.display = 'block';
      const w = Math.max(120, (entry.el.offsetWidth || 200) * scale);
      const h = Math.max(44, (entry.el.offsetHeight || 56) * scale);

      // Clamp cleanly inside viewport safe area (avoid compass/lunar chip at top & hints at bottom)
      sx = Math.max(w * 0.5 + 14, Math.min(viewW - w * 0.5 - 14, sx));
      sy = Math.max(h + 104, Math.min(viewH - 118, sy));

      layouts.push({
        entry,
        screenX: sx,
        screenY: sy,
        width: w,
        height: h,
        scale,
        opacity,
      });
    }

    // Hide stale pooled bubbles no longer in active list
    for (const [id, entry] of this.bubblePool.entries()) {
      if (!activeIds.has(id)) {
        entry.el.style.display = 'none';
      }
    }

    // Separate overlapping visible bubbles vertically (bottom-most stays anchored, upper lifts)
    layouts.sort((a, b) => b.screenY - a.screenY);
    const padY = 12;
    for (let i = 1; i < layouts.length; i++) {
      const curr = layouts[i];
      for (let j = 0; j < i; j++) {
        const other = layouts[j];
        const overlapX = Math.abs(curr.screenX - other.screenX) < (curr.width + other.width) * 0.48;
        if (!overlapX) continue;
        const currBottom = curr.screenY;
        const otherTop = other.screenY - other.height - padY;
        if (currBottom > otherTop) {
          curr.screenY = Math.max(curr.height + 68, otherTop);
        }
      }
    }

    // Apply GPU-composited transforms
    for (const l of layouts) {
      l.entry.el.style.opacity = l.opacity.toFixed(2);
      l.entry.el.style.transform = `translate3d(${l.screenX.toFixed(1)}px, ${l.screenY.toFixed(1)}px, 0) translate(-50%, -100%) scale(${l.scale.toFixed(3)})`;
    }
  }

  dispose(): void {
    for (const t of this.activeToasts) {
      window.clearTimeout(t.timer);
    }
    this.activeToasts.length = 0;
    this.bubblePool.clear();
  }
}
