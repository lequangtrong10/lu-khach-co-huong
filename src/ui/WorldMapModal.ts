import type { GameStateStore } from '../state/GameState';
import {
  STORY_NPC_IDS,
  type GameStateSnapshot,
  type LandmarkDef,
  type NpcRuntimeSnapshot,
  type QuestGuideMarker,
  type Vec3,
} from '../types';
import {
  BRIDGES,
  COAST_START_Z,
  COLLECTIBLES,
  FORDS,
  LANDMARKS,
  ROADS,
  WATERFALL_SPEC,
  WATER_LEVEL,
  WHARVES,
  WORLD_HALF_SIZE,
  getGroundedPos,
  getRiverDistance,
  getRiverWidth,
  getTerrainHeight,
} from '../world/TerrainHeight';

const STORY_NPC_SET = new Set<string>(STORY_NPC_IDS);

// Radial offsets for dense landmark clusters so plates never touch on the 512px map
const LANDMARK_LABEL_OFFSETS: Readonly<Record<string, { dx: number; dy: number }>> = {
  dinh_lang_co: { dx: -30, dy: -22 },
  lang_an_yen: { dx: -4, dy: 9 },
  cau_da_reu: { dx: 36, dy: -6 },
  chua_cau_hoi_an: { dx: -26, dy: -20 },
  thuong_cang_hoi_an: { dx: 24, dy: 8 },
};

export interface WorldMapCallbacks {
  onClose: () => void;
}

const WORLD_SPAN = WORLD_HALF_SIZE * 2;

export function worldToCanvas(
  wx: number,
  wz: number,
  size: number,
): { cx: number; cy: number } {
  return {
    cx: ((wx + WORLD_HALF_SIZE) / WORLD_SPAN) * size,
    cy: ((wz + WORLD_HALF_SIZE) / WORLD_SPAN) * size,
  };
}

function canvasToWorld(
  cx: number,
  cy: number,
  size: number,
): { wx: number; wz: number } {
  return {
    wx: (cx / size) * WORLD_SPAN - WORLD_HALF_SIZE,
    wz: (cy / size) * WORLD_SPAN - WORLD_HALF_SIZE,
  };
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Renders an offline painted-parchment / jade topographic base canvas of the
 * 1200m×1200m Thiên Lý Việt Nam world (North emerald -> Central amber -> South delta -> coastal bay)
 * once for reuse in both the mini-map and full world map.
 */
export function renderTerrainBaseCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(size, size);
  const data = img.data;

  const poolX = WATERFALL_SPEC.poolCenter.x;
  const poolZ = WATERFALL_SPEC.poolCenter.z;
  const poolR = WATERFALL_SPEC.poolRadius;

  for (let py = 0; py < size; py++) {
    const wz = ((py + 0.5) / size) * WORLD_SPAN - WORLD_HALF_SIZE;
    const isCoastZone = smoothstep(COAST_START_Z - 32, COAST_START_Z + 12, wz);
    const northToCentral = smoothstep(-160, 20, wz);
    const centralToSouth = smoothstep(140, 260, wz);

    for (let px = 0; px < size; px++) {
      const wx = ((px + 0.5) / size) * WORLD_SPAN - WORLD_HALF_SIZE;
      const h = getTerrainHeight(wx, wz);
      const riverDist = getRiverDistance(wx, wz);
      const riverHalfW = getRiverWidth(wz) * 0.5;
      const idx = (py * size + px) * 4;

      // Turquoise waterfall plunge pool (Thác Bạc Khe Đá)
      const poolDist = Math.hypot(wx - poolX, wz - poolZ);
      if (poolDist <= poolR + 1.5) {
        const poolCore = 1 - smoothstep(poolR * 0.45, poolR + 1.5, poolDist);
        data[idx] = clampByte(lerp(116, 56, poolCore));
        data[idx + 1] = clampByte(lerp(156, 178, poolCore));
        data[idx + 2] = clampByte(lerp(144, 192, poolCore));
        data[idx + 3] = 255;
        continue;
      }

      // Open turquoise southern coastal bay (z > COAST_START_Z) and winding river
      const isWater = h <= WATER_LEVEL || riverDist < riverHalfW - 0.5;
      if (isWater) {
        const depthT = Math.min(1, Math.max(0, (WATER_LEVEL - h) / 3.2));
        const bayMix = smoothstep(COAST_START_Z - 14, COAST_START_Z + 45, wz);
        const rWater = lerp(70 - depthT * 20, 44 - depthT * 14, bayMix);
        const gWater = lerp(132 - depthT * 24, 162 - depthT * 22, bayMix);
        const bWater = lerp(130 - depthT * 12, 178 - depthT * 10, bayMix);
        data[idx] = clampByte(rWater);
        data[idx + 1] = clampByte(gWater);
        data[idx + 2] = clampByte(bWater);
        data[idx + 3] = 255;
        continue;
      }

      // Regional palette progression: North lush emerald -> Central golden/amber -> South river delta
      let r = lerp(lerp(104, 174, northToCentral), 116, centralToSouth);
      let g = lerp(lerp(142, 154, northToCentral), 156, centralToSouth);
      let b = lerp(lerp(96, 102, northToCentral), 98, centralToSouth);

      const organicWarp =
        Math.sin(wx * 0.028 + wz * 0.021) * 11 + Math.cos(wx * 0.018 - wz * 0.032) * 8;

      // Sandy southern beach shoreline
      const beachW = isCoastZone * (1 - smoothstep(WATER_LEVEL + 0.1, WATER_LEVEL + 4.2, h));
      r = lerp(r, 224, beachW * 0.85);
      g = lerp(g, 204, beachW * 0.85);
      b = lerp(b, 152, beachW * 0.85);

      // Riverbank sandy reed blend
      const bankW = 1 - smoothstep(riverHalfW - 0.5, riverHalfW + 14, riverDist);
      r = lerp(r, 176, bankW * 0.68);
      g = lerp(g, 164, bankW * 0.68);
      b = lerp(b, 122, bankW * 0.68);

      // Highlight key biomes softly around their real 1200m landmark coords
      const riceW = 1 - smoothstep(26, 76, Math.hypot(wx + 140, wz + 185) + organicWarp);
      r = lerp(r, 204, riceW * 0.85);
      g = lerp(g, 176, riceW * 0.85);
      b = lerp(b, 88, riceW * 0.85);

      const bambooW = 1 - smoothstep(30, 82, Math.hypot(wx + 180, wz + 305) + organicWarp);
      r = lerp(r, 70, bambooW * 0.9);
      g = lerp(g, 114, bambooW * 0.9);
      b = lerp(b, 82, bambooW * 0.9);

      const peachW = 1 - smoothstep(24, 64, Math.hypot(wx + 200, wz + 15) + organicWarp * 0.85);
      r = lerp(r, 214, peachW * 0.82);
      g = lerp(g, 158, peachW * 0.82);
      b = lerp(b, 166, peachW * 0.82);

      const hoiAnW = 1 - smoothstep(22, 58, Math.hypot(wx - 205, wz - 120) + organicWarp * 0.7);
      r = lerp(r, 204, hoiAnW * 0.82);
      g = lerp(g, 154, hoiAnW * 0.82);
      b = lerp(b, 88, hoiAnW * 0.82);

      const chamW = 1 - smoothstep(20, 52, Math.hypot(wx - 250, wz - 220) + organicWarp * 0.7);
      r = lerp(r, 176, chamW * 0.75);
      g = lerp(g, 116, chamW * 0.75);
      b = lerp(b, 82, chamW * 0.75);

      const marketW = 1 - smoothstep(18, 52, Math.hypot(wx - 150, wz + 190) + organicWarp * 0.7);
      r = lerp(r, 192, marketW * 0.8);
      g = lerp(g, 148, marketW * 0.8);
      b = lerp(b, 108, marketW * 0.8);

      const kilnW = 1 - smoothstep(18, 48, Math.hypot(wx - 240, wz + 250) + organicWarp * 0.7);
      r = lerp(r, 168, kilnW * 0.72);
      g = lerp(g, 134, kilnW * 0.72);
      b = lerp(b, 108, kilnW * 0.72);

      const deltaW = 1 - smoothstep(32, 95, Math.hypot(wx + 95, wz - 285) + organicWarp);
      r = lerp(r, 108, deltaW * 0.55);
      g = lerp(g, 152, deltaW * 0.55);
      b = lerp(b, 88, deltaW * 0.55);

      // Soft organic mountain rim blend (open along southern bay!)
      const rimMetric =
        Math.max(Math.max(Math.abs(wx), Math.max(0, -wz)) * 0.96, Math.hypot(wx, Math.min(0, wz)) * 0.9) +
        organicWarp * 1.4;
      const mountainW = smoothstep(465, 575, rimMetric) * (1 - isCoastZone * 0.85);
      r = lerp(r, 90, mountainW);
      g = lerp(g, 96, mountainW);
      b = lerp(b, 86, mountainW);

      // Elevation tint, contour ink lines & NW hillshade
      const elevTint = Math.min(30, Math.max(-18, (h - 6) * 0.72));
      const contourFrac = (((h * 0.28) % 1) + 1) % 1;
      const contourDark = h > 2 && h < 66 && contourFrac < 0.05 ? -12 : 0;

      const hx = getTerrainHeight(wx + 3.5, wz);
      const hz = getTerrainHeight(wx, wz + 3.5);
      const shade = Math.max(-22, Math.min(22, (h - hx) * 3.8 + (h - hz) * 3.2));

      data[idx] = clampByte(r + elevTint + shade + contourDark);
      data[idx + 1] = clampByte(g + elevTint + shade + contourDark);
      data[idx + 2] = clampByte(b + elevTint * 0.8 + shade + contourDark);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  // Subtle parchment warm glaze
  ctx.fillStyle = 'rgba(246, 234, 200, 0.08)';
  ctx.fillRect(0, 0, size, size);

  // Soft wave ripples in the southern turquoise bay
  ctx.save();
  ctx.strokeStyle = 'rgba(224, 248, 250, 0.34)';
  ctx.lineWidth = Math.max(0.8, size * 0.0022);
  for (let row = 0; row < 6; row++) {
    const wy = COAST_START_Z + 38 + row * 28;
    const p = worldToCanvas(-280 + (row % 2) * 35, wy, size);
    for (let k = 0; k < 5; k++) {
      const rx = p.cx + k * size * 0.11;
      ctx.beginPath();
      ctx.arc(rx, p.cy, size * 0.025, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Feathered parchment edge vignette
  const vigGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.36,
    size * 0.5,
    size * 0.5,
    size * 0.72,
  );
  vigGrad.addColorStop(0, 'rgba(38, 30, 20, 0)');
  vigGrad.addColorStop(1, 'rgba(38, 30, 20, 0.3)');
  ctx.fillStyle = vigGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle region divider dashed ink lines (North / Central / South)
  ctx.save();
  ctx.strokeStyle = 'rgba(66, 52, 34, 0.2)';
  ctx.setLineDash([4, 5]);
  ctx.lineWidth = 1;
  for (const divZ of [-60, 225]) {
    const y = worldToCanvas(0, divZ, size).cy;
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(size - 10, y);
    ctx.stroke();
  }
  ctx.restore();

  // Draw all 32 roads
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const road of ROADS) {
    if (road.points.length < 2) continue;
    ctx.beginPath();
    const p0 = worldToCanvas(road.points[0].x, road.points[0].z, size);
    ctx.moveTo(p0.cx, p0.cy);
    for (let i = 1; i < road.points.length; i++) {
      const p = worldToCanvas(road.points[i].x, road.points[i].z, size);
      ctx.lineTo(p.cx, p.cy);
    }
    ctx.strokeStyle = 'rgba(232, 212, 166, 0.74)';
    ctx.lineWidth = Math.max(1.25, (road.width / WORLD_SPAN) * size * 1.45);
    ctx.stroke();
  }
  ctx.restore();

  // Draw shallow stepping-stone fords
  ctx.save();
  for (const ford of FORDS) {
    const fp = worldToCanvas(ford.x, ford.z, size);
    ctx.fillStyle = 'rgba(220, 214, 194, 0.72)';
    ctx.strokeStyle = 'rgba(68, 72, 62, 0.55)';
    ctx.lineWidth = 0.8;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.arc(fp.cx + i * 2.2, fp.cy, Math.max(1.1, size * 0.003), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();

  // Draw waterfall turquoise cascade ribbon & rim glow
  {
    const top = worldToCanvas(WATERFALL_SPEC.cascadeTop.x, WATERFALL_SPEC.cascadeTop.z, size);
    const pool = worldToCanvas(poolX, poolZ, size);
    const pr = Math.max(2.6, (poolR / WORLD_SPAN) * size);
    ctx.save();
    ctx.fillStyle = 'rgba(72, 200, 212, 0.48)';
    ctx.strokeStyle = 'rgba(220, 248, 250, 0.76)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(pool.cx, pool.cy, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(236, 250, 255, 0.85)';
    ctx.lineWidth = Math.max(1.4, size * 0.005);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(top.cx, top.cy);
    ctx.lineTo(pool.cx, pool.cy);
    ctx.stroke();
    ctx.restore();
  }

  // Draw all 3 walkable bridges
  ctx.save();
  for (const bridge of BRIDGES) {
    const bStart = worldToCanvas(bridge.center.x - bridge.length * 0.5, bridge.center.z, size);
    const bEnd = worldToCanvas(bridge.center.x + bridge.length * 0.5, bridge.center.z, size);
    ctx.beginPath();
    ctx.moveTo(bStart.cx, bStart.cy);
    ctx.lineTo(bEnd.cx, bEnd.cy);
    ctx.strokeStyle = bridge.id === 'bridge_chua_cau_hoi_an' ? '#f3c6a0' : '#efe5cf';
    ctx.lineWidth = Math.max(2.4, (bridge.width / WORLD_SPAN) * size * 1.5);
    ctx.lineCap = 'butt';
    ctx.stroke();
    ctx.strokeStyle = '#5c5342';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  ctx.restore();

  // Draw all 3 wooden wharf piers (North, Sông Hương, Vịnh Biển Ngọc)
  ctx.save();
  for (const wharf of WHARVES) {
    const wStart = worldToCanvas(wharf.basePos.x, wharf.basePos.z, size);
    const wEnd = worldToCanvas(wharf.tipPos.x, wharf.tipPos.z, size);
    ctx.beginPath();
    ctx.moveTo(wStart.cx, wStart.cy);
    ctx.lineTo(wEnd.cx, wEnd.cy);
    ctx.strokeStyle = '#8d5b34';
    ctx.lineWidth = Math.max(2.0, (wharf.width / WORLD_SPAN) * size * 1.35);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // Subtle ink frame border
  ctx.strokeStyle = 'rgba(42, 34, 24, 0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  return canvas;
}

function getFastTravelPos(lm: LandmarkDef): Vec3 {
  // Spawn right beside the waystone, nudged 2.5m toward the landmark center so player never overlaps stone mesh
  const dx = lm.position.x - lm.waystonePos.x;
  const dz = lm.position.z - lm.waystonePos.z;
  const len = Math.hypot(dx, dz) || 1;
  const tx = lm.waystonePos.x + (dx / len) * 2.6;
  const tz = lm.waystonePos.z + (dz / len) * 2.6;
  return getGroundedPos(tx, tz);
}

const NPC_STATE_LABEL_VI: Record<NpcRuntimeSnapshot['state'], string> = {
  idle: 'Đang nghỉ chân',
  patrol: 'Đang dạo bước',
  seek_chat: 'Đang tìm bạn trò chuyện',
  talking: 'Đang trò chuyện',
  talking_player: 'Đang nói chuyện cùng bạn',
  wave: 'Đang vẫy tay chào',
};

export class WorldMapModal {
  readonly root: HTMLElement;
  private readonly store: GameStateStore;
  private readonly callbacks: WorldMapCallbacks;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly baseCanvas: HTMLCanvasElement;
  private readonly tooltipEl: HTMLElement;
  private readonly summaryDiscoveryEl: HTMLElement;
  private readonly summaryCollectEl: HTMLElement;
  private readonly landmarkListEl: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;

  private openState = false;
  private hoveredLandmarkId: string | null = null;
  private hoveredMarkerId: string | null = null;
  private lastSnapshot: GameStateSnapshot | null = null;
  private lastNpcs: NpcRuntimeSnapshot[] = [];
  private lastGuideMarkers: QuestGuideMarker[] = [];
  private lastPlayerPos: Vec3 = { x: 0, y: 0, z: 0 };
  private lastPlayerYaw = Math.PI;
  private pulseTime = 0;
  private lastPulseMs = performance.now();
  private readonly canvasSize = 512;

  constructor(store: GameStateStore, callbacks: WorldMapCallbacks) {
    this.store = store;
    this.callbacks = callbacks;

    this.baseCanvas = renderTerrainBaseCanvas(this.canvasSize);

    this.root = document.createElement('div');
    this.root.className = 'lk-modal-backdrop lk-hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'lk-map-title');

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) {
        this.callbacks.onClose();
      }
    });

    const panel = document.createElement('div');
    panel.className = 'lk-modal-panel lk-map-panel';

    // Header
    const header = document.createElement('div');
    header.className = 'lk-modal-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'lk-modal-title-group';
    const titleWrap = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'lk-map-title';
    title.className = 'lk-modal-title';
    title.textContent = 'Bản đồ Thiên Lý Việt Nam';
    const subtitle = document.createElement('div');
    subtitle.className = 'lk-modal-subtitle';
    subtitle.textContent = '24 địa danh Bắc – Trung – Nam · Nhấn điểm đã khám phá để di chuyển nhanh';
    titleWrap.append(title, subtitle);
    titleGroup.appendChild(titleWrap);

    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.className = 'lk-close-btn';
    this.closeBtn.setAttribute('aria-label', 'Đóng bản đồ');
    this.closeBtn.textContent = '×';
    this.closeBtn.addEventListener('click', () => this.callbacks.onClose());
    header.append(titleGroup, this.closeBtn);

    // Body
    const body = document.createElement('div');
    body.className = 'lk-modal-body';

    const layout = document.createElement('div');
    layout.className = 'lk-map-layout';

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'lk-map-canvas-wrap';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'lk-map-canvas';
    this.canvas.width = this.canvasSize;
    this.canvas.height = this.canvasSize;
    this.canvas.addEventListener('mousemove', this.handleCanvasMove);
    this.canvas.addEventListener('mouseleave', this.handleCanvasLeave);
    this.canvas.addEventListener('click', this.handleCanvasClick);
    this.ctx = this.canvas.getContext('2d');

    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'lk-map-tooltip lk-hidden';

    canvasWrap.append(this.canvas, this.tooltipEl);

    // Sidebar
    const sidebar = document.createElement('aside');
    sidebar.className = 'lk-map-sidebar';

    const summary = document.createElement('div');
    summary.className = 'lk-map-summary';
    this.summaryDiscoveryEl = document.createElement('div');
    this.summaryCollectEl = document.createElement('div');
    summary.append(this.summaryDiscoveryEl, this.summaryCollectEl);

    this.landmarkListEl = document.createElement('div');
    this.landmarkListEl.className = 'lk-landmark-list';

    sidebar.append(summary, this.landmarkListEl);
    layout.append(canvasWrap, sidebar);
    body.appendChild(layout);
    panel.append(header, body);
    this.root.appendChild(panel);
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(
    snapshot: GameStateSnapshot,
    playerPos: Vec3,
    playerYaw: number,
    npcs: NpcRuntimeSnapshot[],
    guideMarkers: QuestGuideMarker[] = [],
  ): void {
    this.openState = true;
    this.lastSnapshot = snapshot;
    this.lastPlayerPos = { ...playerPos };
    this.lastPlayerYaw = playerYaw;
    this.lastNpcs = npcs;
    this.lastGuideMarkers = guideMarkers;
    this.hoveredLandmarkId = null;
    this.hoveredMarkerId = null;
    this.tooltipEl.classList.add('lk-hidden');
    this.root.classList.remove('lk-hidden');
    this.renderSidebar(snapshot);
    this.renderCanvas();
    requestAnimationFrame(() => this.closeBtn.focus());
  }

  close(): void {
    this.openState = false;
    this.hoveredMarkerId = null;
    this.tooltipEl.classList.add('lk-hidden');
    this.root.classList.add('lk-hidden');
  }

  updateSnapshot(snapshot: GameStateSnapshot): void {
    this.lastSnapshot = snapshot;
    if (this.openState) {
      this.renderSidebar(snapshot);
      this.renderCanvas();
    }
  }

  updateLive(
    playerPos: Vec3,
    playerYaw: number,
    npcs: NpcRuntimeSnapshot[],
    guideMarkers: QuestGuideMarker[] = [],
  ): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastPulseMs) * 0.001);
    this.lastPulseMs = now;
    this.pulseTime += dt;

    this.lastPlayerPos = playerPos;
    this.lastPlayerYaw = playerYaw;
    this.lastNpcs = npcs;
    this.lastGuideMarkers = guideMarkers;
    if (this.openState) {
      this.renderCanvas();
    }
  }

  private fastTravelTo(lm: LandmarkDef): void {
    if (!this.lastSnapshot?.discoveredLandmarks.includes(lm.id)) return;
    const pos = getFastTravelPos(lm);
    const yaw = Math.atan2(lm.position.x - pos.x, lm.position.z - pos.z);
    this.store.requestTeleport(lm.id, pos, yaw);
    this.store.showToast({
      titleVi: `Di chuyển đến ${lm.nameVi}`,
      messageVi: lm.subtitleVi,
      kind: 'info',
      durationMs: 2600,
    });
    this.callbacks.onClose();
  }

  private renderSidebar(snapshot: GameStateSnapshot): void {
    const discCount = snapshot.discoveredLandmarks.length;
    this.summaryDiscoveryEl.innerHTML = '';
    const discStrong = document.createElement('strong');
    discStrong.textContent = `${discCount} / ${LANDMARKS.length} địa danh`;
    this.summaryDiscoveryEl.append(document.createTextNode('Khám phá: '), discStrong);

    const colStrong = document.createElement('strong');
    colStrong.textContent = `${snapshot.collectedIds.length} / ${COLLECTIBLES.length} kỷ vật`;
    this.summaryCollectEl.innerHTML = '';
    this.summaryCollectEl.append(document.createTextNode('Kỷ vật cố hương: '), colStrong);

    this.landmarkListEl.innerHTML = '';
    const groups: ReadonlyArray<{ label: string; items: LandmarkDef[] }> = [
      { label: 'Miền Bắc & Non Ngàn', items: LANDMARKS.filter((l) => l.region === 'north' || (l.region === 'mountain' && l.position.z < 50)) },
      { label: 'Miền Trung & Đèo Mây', items: LANDMARKS.filter((l) => l.region === 'central' || (l.region === 'mountain' && l.position.z >= 50)) },
      { label: 'Miền Nam & Vịnh Biển', items: LANDMARKS.filter((l) => l.region === 'south') },
    ];
    for (const group of groups) {
      if (group.items.length === 0) continue;
      const gHead = document.createElement('div');
      gHead.className = 'lk-map-region-head';
      gHead.textContent = group.label;
      this.landmarkListEl.appendChild(gHead);
      for (const lm of group.items) {
        const discovered = snapshot.discoveredLandmarks.includes(lm.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lk-lm-card';
        btn.disabled = !discovered;
        btn.dataset.landmarkId = lm.id;

        const top = document.createElement('div');
        top.className = 'lk-lm-card-top';
        const name = document.createElement('span');
        name.className = 'lk-lm-name';
        name.textContent = discovered ? lm.nameVi : 'Địa danh chưa rõ';
        const badge = document.createElement('span');
        badge.className = discovered ? 'lk-lm-badge' : 'lk-lm-badge is-locked';
        badge.textContent = discovered ? 'Đi nhanh' : 'Chưa tới';
        top.append(name, badge);

        const sub = document.createElement('span');
        sub.className = 'lk-lm-sub';
        sub.textContent = discovered ? lm.subtitleVi : 'Tiếp tục khám phá để mở khóa';
        btn.append(top, sub);

        if (discovered) {
          btn.addEventListener('click', () => this.fastTravelTo(lm));
          btn.addEventListener('mouseenter', () => {
            this.hoveredLandmarkId = lm.id;
            this.renderCanvas();
          });
          btn.addEventListener('mouseleave', () => {
            this.hoveredLandmarkId = null;
            this.renderCanvas();
          });
        }
        this.landmarkListEl.appendChild(btn);
      }
    }
  }

  private renderCanvas(): void {
    const ctx = this.ctx;
    const snapshot = this.lastSnapshot;
    if (!ctx || !snapshot) return;
    const size = this.canvasSize;

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.baseCanvas, 0, 0, size, size);

    // Subtle compass rose & region labels on map
    ctx.save();
    ctx.font = '700 12.5px "Palatino Linotype", Georgia, serif';
    ctx.fillStyle = 'rgba(246, 238, 220, 0.9)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('B', size * 0.5, 16);
    ctx.fillText('N', size * 0.5, size - 16);
    ctx.fillText('T', 16, size * 0.5);
    ctx.fillText('Đ', size - 16, size * 0.5);

    ctx.font = '700 10px "Palatino Linotype", Georgia, serif';
    ctx.fillStyle = 'rgba(248, 238, 210, 0.55)';
    ctx.textAlign = 'left';
    ctx.fillText('MIỀN BẮC', 14, 28);
    ctx.fillText('MIỀN TRUNG', 14, worldToCanvas(0, 75, size).cy);
    ctx.fillText('MIỀN NAM', 14, worldToCanvas(0, 295, size).cy);
    ctx.fillStyle = 'rgba(232, 250, 255, 0.78)';
    ctx.textAlign = 'center';
    ctx.fillText('VỊNH BIỂN NGỌC', size * 0.5, worldToCanvas(0, 495, size).cy);
    ctx.restore();

    // Draw subtle dots for uncollected items only when nearby landmark is discovered
    for (const c of COLLECTIBLES) {
      if (snapshot.collectedIds.includes(c.id)) continue;
      if (!snapshot.discoveredLandmarks.includes(c.landmarkId)) continue;
      const p = worldToCanvas(c.position.x, c.position.z, size);
      ctx.save();
      ctx.fillStyle = 'rgba(255, 232, 164, 0.7)';
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw 105 NPC dots cleanly: villagers tiny warm, travelers amber ring, story larger jade/gold
    const pulse = (Math.sin(this.pulseTime * 5.2) + 1) * 0.5;
    for (let pass = 0; pass < 3; pass++) {
      for (const npc of this.lastNpcs) {
        const isStory = STORY_NPC_SET.has(npc.id);
        const isChatting = npc.state === 'talking' || npc.state === 'seek_chat';
        const isTraveler = !isStory && (npc.id.startsWith('traveler_') || npc.titleVi.toLowerCase().includes('lữ') || npc.titleVi.toLowerCase().includes('thương'));
        const layer = isStory || isChatting ? 2 : isTraveler ? 1 : 0;
        if (layer !== pass) continue;

        const p = worldToCanvas(npc.position.x, npc.position.z, size);
        ctx.save();
        if (isChatting) {
          ctx.strokeStyle = `rgba(230, 188, 98, ${(0.5 + pulse * 0.45).toFixed(2)})`;
          ctx.lineWidth = isStory ? 1.8 : 1.2;
          ctx.beginPath();
          ctx.arc(p.cx, p.cy, (isStory ? 4.8 : 3.6) + pulse * 2.0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = isChatting ? '#f3ca64' : isStory ? '#79d6b3' : isTraveler ? '#f0b85c' : '#e6cf98';
        ctx.strokeStyle = layer === 2 ? '#18221c' : 'rgba(24, 34, 28, 0.72)';
        ctx.lineWidth = layer === 2 ? 1.2 : 0.75;
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, isStory ? 3.2 : isTraveler ? 2.1 : 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw all 24 Landmarks with compact uncluttered plates (hovered drawn last)
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const sortedLandmarks = [...LANDMARKS].sort((a, b) =>
      a.id === this.hoveredLandmarkId ? 1 : b.id === this.hoveredLandmarkId ? -1 : 0,
    );
    for (const lm of sortedLandmarks) {
      const p = worldToCanvas(lm.position.x, lm.position.z, size);
      const discovered = snapshot.discoveredLandmarks.includes(lm.id);
      const hovered = this.hoveredLandmarkId === lm.id;
      const r = hovered ? 7.8 : 5.4;

      ctx.save();
      ctx.translate(p.cx, p.cy);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = discovered ? '#286652' : 'rgba(62, 66, 62, 0.72)';
      ctx.strokeStyle = discovered ? '#e6bc62' : 'rgba(220, 214, 200, 0.7)';
      ctx.lineWidth = hovered ? 2.3 : 1.4;
      ctx.fillRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
      ctx.strokeRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
      ctx.restore();

      // Compact label plates so 24 landmarks remain legible (with radial offsets on dense clusters)
      const showLabel = hovered || discovered;
      if (showLabel) {
        const raw = lm.nameVi;
        const shortName = !hovered && raw.length > 15 ? `${raw.slice(0, 14)}…` : raw;
        const offset = LANDMARK_LABEL_OFFSETS[lm.id] ?? { dx: 0, dy: 7 };
        ctx.font = hovered
          ? '700 10.5px "Segoe UI", Arial, sans-serif'
          : '600 8.5px "Segoe UI", Arial, sans-serif';
        const w = ctx.measureText(shortName).width + 6;
        const lx = Math.max(w * 0.5 + 4, Math.min(size - w * 0.5 - 4, p.cx + offset.dx));
        const ly = Math.max(12, Math.min(size - 16, p.cy + offset.dy));
        ctx.fillStyle = hovered ? 'rgba(18, 24, 21, 0.94)' : 'rgba(20, 26, 22, 0.72)';
        ctx.beginPath();
        ctx.roundRect(lx - w * 0.5, ly - 1, w, hovered ? 14 : 11.5, 3);
        ctx.fill();
        ctx.fillStyle = hovered ? '#ffe394' : '#f6eedc';
        ctx.fillText(shortName, lx, ly + (hovered ? 1.5 : 0.8));
      }
    }
    ctx.restore();

    // Draw pulsing bright gold-amber Quest Objective Markers on top (hidden when mode is 'off')
    const markersToDraw = snapshot.questMarkerMode === 'off' ? [] : this.lastGuideMarkers;
    for (const marker of markersToDraw) {
      const p = worldToCanvas(marker.position.x, marker.position.z, size);
      const hovered = this.hoveredMarkerId === marker.id;
      const turnIn = Boolean(marker.isTurnIn);
      const haloR = (hovered ? 12 : 9) + pulse * 5.0;

      ctx.save();
      ctx.translate(p.cx, p.cy);

      // Soft pulsing radial halo
      ctx.strokeStyle = turnIn
        ? `rgba(255, 216, 102, ${(0.55 + pulse * 0.45).toFixed(2)})`
        : `rgba(245, 184, 65, ${(0.45 + pulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.stroke();

      // Diamond pin
      ctx.rotate(Math.PI * 0.25);
      const pr = hovered ? 6.8 : 5.4;
      ctx.fillStyle = turnIn ? '#ffdf6b' : '#f5a623';
      ctx.strokeStyle = '#3b2106';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-pr, -pr, pr * 2, pr * 2);
      ctx.strokeRect(-pr, -pr, pr * 2, pr * 2);
      ctx.restore();

      // Crisp small ? or ! center symbol
      ctx.save();
      ctx.font = '700 9.5px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#2d1904';
      ctx.fillText(turnIn ? '?' : '•', p.cx, p.cy + 0.5);
      ctx.restore();
    }

    // Draw player chevron (yaw = Math.PI faces -Z / North = UP on map)
    {
      const p = worldToCanvas(this.lastPlayerPos.x, this.lastPlayerPos.z, size);
      const fx = Math.sin(this.lastPlayerYaw);
      const fz = Math.cos(this.lastPlayerYaw);
      const angle = Math.atan2(fz, fx);

      ctx.save();
      ctx.translate(p.cx, p.cy);
      ctx.rotate(angle);
      ctx.fillStyle = '#e85d3d';
      ctx.strokeStyle = '#fff8e8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, -6);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-7, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private getCanvasPointerCoords(e: MouseEvent): { cx: number; cy: number; rect: DOMRect } {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvasSize / Math.max(1, rect.width);
    const scaleY = this.canvasSize / Math.max(1, rect.height);
    return {
      cx: (e.clientX - rect.left) * scaleX,
      cy: (e.clientY - rect.top) * scaleY,
      rect,
    };
  }

  private handleCanvasMove = (e: MouseEvent): void => {
    const snapshot = this.lastSnapshot;
    if (!snapshot) return;
    const { cx, cy, rect } = this.getCanvasPointerCoords(e);
    const { wx, wz } = canvasToWorld(cx, cy, this.canvasSize);

    // Check active Quest Objective marker hit first
    let hitMarker: QuestGuideMarker | null = null;
    let bestMarkerDist = 18;
    for (const marker of this.lastGuideMarkers) {
      const d = Math.hypot(wx - marker.position.x, wz - marker.position.z);
      if (d < bestMarkerDist) {
        bestMarkerDist = d;
        hitMarker = marker;
      }
    }

    if (hitMarker) {
      this.hoveredMarkerId = hitMarker.id;
      this.hoveredLandmarkId = null;
      this.canvas.style.cursor = 'help';
      this.tooltipEl.innerHTML = '';
      const strong = document.createElement('strong');
      strong.style.color = '#f5ca60';
      strong.textContent = hitMarker.labelVi;
      const line = document.createElement('div');
      line.textContent = hitMarker.subLabelVi
        ?? (hitMarker.isTurnIn ? 'Trả nhiệm vụ tại đây' : 'Mục tiêu nhiệm vụ đang theo dõi');
      this.tooltipEl.append(strong, line);
      this.positionTooltip(e.clientX - rect.left, e.clientY - rect.top, rect);
      this.renderCanvas();
      return;
    }

    // Check landmark hit
    let hitLm: LandmarkDef | null = null;
    for (const lm of LANDMARKS) {
      if (Math.hypot(wx - lm.position.x, wz - lm.position.z) < 24) {
        hitLm = lm;
        break;
      }
    }

    if (hitLm) {
      const discovered = snapshot.discoveredLandmarks.includes(hitLm.id);
      this.hoveredMarkerId = null;
      this.hoveredLandmarkId = discovered ? hitLm.id : null;
      this.canvas.style.cursor = discovered ? 'pointer' : 'default';
      this.tooltipEl.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = discovered ? hitLm.nameVi : 'Địa danh chưa khám phá';
      const line = document.createElement('div');
      line.textContent = discovered
        ? `${hitLm.subtitleVi} — Nhấn để di chuyển nhanh`
        : 'Hãy đi theo con đường để khám phá nơi này';
      this.tooltipEl.append(strong, line);
      this.positionTooltip(e.clientX - rect.left, e.clientY - rect.top, rect);
      this.renderCanvas();
      return;
    }

    // Check NPC hit (prioritize story NPCs over ambient villagers if overlapping)
    let hitNpc: NpcRuntimeSnapshot | null = null;
    let hitScore = Infinity;
    for (const npc of this.lastNpcs) {
      const d = Math.hypot(wx - npc.position.x, wz - npc.position.z);
      if (d < 14) {
        const score = STORY_NPC_SET.has(npc.id) ? d - 6 : d;
        if (score < hitScore) {
          hitScore = score;
          hitNpc = npc;
        }
      }
    }

    if (hitNpc) {
      this.hoveredMarkerId = null;
      this.hoveredLandmarkId = null;
      this.canvas.style.cursor = 'default';
      this.tooltipEl.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = `${hitNpc.nameVi} (${hitNpc.titleVi})`;
      const line = document.createElement('div');
      line.textContent = NPC_STATE_LABEL_VI[hitNpc.state] ?? 'Đang dạo bước';
      this.tooltipEl.append(strong, line);
      this.positionTooltip(e.clientX - rect.left, e.clientY - rect.top, rect);
      return;
    }

    if (this.hoveredLandmarkId !== null || this.hoveredMarkerId !== null) {
      this.hoveredLandmarkId = null;
      this.hoveredMarkerId = null;
      this.renderCanvas();
    }
    this.canvas.style.cursor = 'crosshair';
    this.tooltipEl.classList.add('lk-hidden');
  };

  private positionTooltip(localX: number, localY: number, rect: DOMRect): void {
    this.tooltipEl.classList.remove('lk-hidden');
    const flipX = localX > rect.width * 0.62;
    this.tooltipEl.style.left = `${flipX ? localX - 180 : localX}px`;
    this.tooltipEl.style.top = `${Math.max(24, Math.min(rect.height - 28, localY))}px`;
  }

  private handleCanvasLeave = (): void => {
    this.hoveredLandmarkId = null;
    this.hoveredMarkerId = null;
    this.tooltipEl.classList.add('lk-hidden');
    if (this.openState) this.renderCanvas();
  };

  private handleCanvasClick = (e: MouseEvent): void => {
    const snapshot = this.lastSnapshot;
    if (!snapshot) return;
    const { cx, cy } = this.getCanvasPointerCoords(e);
    const { wx, wz } = canvasToWorld(cx, cy, this.canvasSize);

    for (const lm of LANDMARKS) {
      if (
        snapshot.discoveredLandmarks.includes(lm.id) &&
        Math.hypot(wx - lm.position.x, wz - lm.position.z) < 24
      ) {
        this.fastTravelTo(lm);
        return;
      }
    }
  };

  dispose(): void {
    this.canvas.removeEventListener('mousemove', this.handleCanvasMove);
    this.canvas.removeEventListener('mouseleave', this.handleCanvasLeave);
    this.canvas.removeEventListener('click', this.handleCanvasClick);
  }
}
