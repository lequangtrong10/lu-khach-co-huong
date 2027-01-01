import {
  ALL_GEAR_IDS,
  ALL_INGREDIENT_IDS,
  ALL_RECIPE_IDS,
  ALL_TRADE_GOOD_IDS,
  ALL_VEHICLE_MODES,
  type CaDaoEntry,
  type CollectibleKind,
  type GameStateSnapshot,
  type GearId,
  type LandmarkDef,
  type NpcId,
  type NpcRuntimeSnapshot,
  type QuestDef,
  type QuestStatus,
  type RecipeId,
  type RegionalMusicStyle,
  type RegionZone,
  type TradeGoodId,
  type VehicleMode,
} from '../types';
import { getSketchImage } from '../systems/SketchCapture';
import { COLLECTIBLES, LANDMARKS } from '../world/TerrainHeight';
import {
  DEFAULT_GEAR_ITEMS,
  DEFAULT_RARE_ITEMS,
  DEFAULT_RECIPES,
  DEFAULT_TRADE_GOODS,
  INGREDIENT_LABELS_VI,
} from './ActivityModal';

export interface JournalModalCallbacks {
  onClose: () => void;
  onEatDish?: (id: RecipeId) => void;
  onSetMusicStyle?: (style: RegionalMusicStyle) => void;
}

type JournalTab = 'quests' | 'landmarks' | 'sketches' | 'rumors' | 'inventory' | 'music';

const STORY_NPC_NAMES: Record<string, string> = {
  bac_nam: 'Bác Năm',
  co_may: 'Cô Mây',
  chu_ba: 'Chú Ba',
  be_lua: 'Bé Lúa',
  ong_hai: 'Ông Hai',
  ba_tu: 'Bà Tư',
  tieu_su: 'Tiểu Sư',
  minh_khoi: 'Minh Khôi',
  co_dao: 'Cô Đào',
  cu_do: 'Cụ Đồ',
  ong_dia: 'Ông Địa',
  ba_chu_tro: 'Bà Chủ Trọ',
  thuong_nhan_ha: 'Thương Nhân Hà',
  tram_truong: 'Trạm Trưởng',
};

const VEHICLE_LABELS_VI: Record<VehicleMode, string> = {
  foot: 'Đi bộ',
  horse: 'Ngựa trạm',
  ox_cart: 'Xe bò',
  sampan: 'Thuyền tam bản',
  sailboat: 'Thuyền buồm gỗ',
};

const REGION_LABEL_VI: Readonly<Record<RegionZone, string>> = {
  north: 'Bắc Bộ',
  central: 'Miền Trung',
  south: 'Nam Bộ',
  mountain: 'Miền Núi',
};

const MUSIC_STYLES: ReadonlyArray<{
  id: RegionalMusicStyle;
  titleVi: string;
  descVi: string;
}> = [
  { id: 'auto', titleVi: 'Tự động theo vùng miền', descVi: 'Âm nhạc tự hòa quyện khi bạn đi qua Bắc – Trung – Nam & non ngàn.' },
  { id: 'dan_tranh_bac', titleVi: 'Đàn Tranh Bắc Bộ', descVi: 'Âm sắc trong trẻo gợi nhớ đồng bằng Bắc Bộ và đình làng cổ.' },
  { id: 'sao_truc_nui', titleVi: 'Sáo Trúc Núi Rừng', descVi: 'Giai điệu réo rắt thanh thoát giữa rừng trúc, thác bạc và đèo mây.' },
  { id: 'dan_nguyet_hue', titleVi: 'Đàn Nguyệt Cố Đô', descVi: 'Nét nhạc trầm ấm sâu lắng bên nhà rường, Sông Hương và phố cổ.' },
  { id: 'don_ca_nam', titleVi: 'Đờn Ca Tài Tử Nam Bộ', descVi: 'Điệu nhạc phóng khoáng, ngọt ngào giữa sông nước chợ nổi miền Tây.' },
];

const QUEST_STATUS_LABEL: Record<QuestStatus, string> = {
  available: 'Chưa nhận',
  active: 'Đang làm',
  ready: 'Sẵn sàng trả',
  completed: 'Hoàn thành',
};

const QUEST_STATUS_ORDER: Record<QuestStatus, number> = {
  ready: 0,
  active: 1,
  completed: 2,
  available: 3,
};

const TRADE_GOOD_LABEL_MAP = new Map<TradeGoodId, string>(
  DEFAULT_TRADE_GOODS.map((g) => [g.id, g.nameVi]),
);
const RARE_ITEM_LABEL_MAP = new Map<string, string>(
  DEFAULT_RARE_ITEMS.map((r) => [r.id, r.nameVi]),
);
const GEAR_LABEL_MAP = new Map<GearId, { name: string; effect: string }>(
  DEFAULT_GEAR_ITEMS.map((g) => [g.id, { name: g.nameVi, effect: g.effectVi }]),
);
const RECIPE_MAP = new Map<RecipeId, { name: string; restore: number; buff?: string }>(
  DEFAULT_RECIPES.map((r) => [r.id, { name: r.nameVi, restore: r.staminaRestore, buff: r.buffLabelVi }]),
);

function parseLandmarkIdFromSketchId(sketchId: string): string {
  // Format: sketch_<landmarkId>_<timestamp>
  const m = /^sketch_(.+)_\d+$/.exec(sketchId);
  return m ? m[1] : sketchId;
}

function formatPlayTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    return `${hrs} giờ ${remM} phút`;
  }
  return `${mins} phút ${rem} giây`;
}

function downloadDataUrlAsPng(dataUrl: string, filename: string): void {
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const pngUrl = c.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = filename.endsWith('.png') ? filename : `${filename}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      }
    } catch {
      // Fall through to direct download
    }
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  img.onerror = () => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  img.src = dataUrl;
}

export class JournalModal {
  readonly root: HTMLElement;
  private readonly callbacks: JournalModalCallbacks;
  private readonly bodyEl: HTMLElement;
  private readonly tabButtons = new Map<JournalTab, HTMLButtonElement>();
  private readonly closeBtn: HTMLButtonElement;

  // Fullscreen watercolor sketch lightbox
  private readonly lightboxEl: HTMLElement;
  private readonly lightboxImg: HTMLImageElement;
  private readonly lightboxTitle: HTMLElement;
  private readonly lightboxSub: HTMLElement;
  private readonly lightboxDownloadBtn: HTMLButtonElement;
  private lightboxDataUrl = '';
  private lightboxFilename = 'ky-hoa.png';
  private lightboxOpen = false;

  // In-session cache of fetched sketch dataURLs
  private readonly sketchCache = new Map<string, string>();
  private renderToken = 0;

  private activeTab: JournalTab = 'quests';
  private questDefs: readonly QuestDef[] = [];
  private caDaoCatalog: readonly CaDaoEntry[] = [];
  private lastSnapshot: GameStateSnapshot | null = null;
  private npcNames = new Map<NpcId, string>();
  private lastNpcs: NpcRuntimeSnapshot[] = [];
  private openState = false;

  constructor(callbacks: JournalModalCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'lk-modal-backdrop lk-hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'lk-journal-title');

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root && !this.lightboxOpen) {
        this.callbacks.onClose();
      }
    });

    const panel = document.createElement('div');
    panel.className = 'lk-modal-panel lk-journal-panel';

    const header = document.createElement('div');
    header.className = 'lk-modal-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'lk-modal-title-group';
    const titleWrap = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'lk-journal-title';
    title.className = 'lk-modal-title';
    title.textContent = 'Sổ Tay Dư Địa Chí';
    const subtitle = document.createElement('div');
    subtitle.className = 'lk-modal-subtitle';
    subtitle.textContent = 'Nhiệm vụ, 24 địa danh, ký họa thủy mặc, tin đồn, hành trang & âm nhạc';
    titleWrap.append(title, subtitle);
    titleGroup.appendChild(titleWrap);

    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.className = 'lk-close-btn';
    this.closeBtn.setAttribute('aria-label', 'Đóng sổ tay');
    this.closeBtn.textContent = '×';
    this.closeBtn.addEventListener('click', () => this.callbacks.onClose());

    header.append(titleGroup, this.closeBtn);

    const tabBar = document.createElement('div');
    tabBar.className = 'lk-tabs';
    tabBar.setAttribute('role', 'tablist');

    const tabs: ReadonlyArray<{ id: JournalTab; label: string }> = [
      { id: 'quests', label: 'Nhiệm vụ' },
      { id: 'landmarks', label: 'Địa danh' },
      { id: 'sketches', label: 'Ký họa & Ca dao' },
      { id: 'rumors', label: 'Tin đồn & Chuyện ẩn' },
      { id: 'inventory', label: 'Hành trang' },
      { id: 'music', label: 'Âm nhạc' },
    ];
    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lk-tab-btn';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(t.id === this.activeTab));
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        this.activeTab = t.id;
        this.syncTabButtons();
        this.renderBody();
      });
      this.tabButtons.set(t.id, btn);
      tabBar.appendChild(btn);
    }

    this.bodyEl = document.createElement('div');
    this.bodyEl.className = 'lk-modal-body';
    this.bodyEl.setAttribute('role', 'tabpanel');

    panel.append(header, tabBar, this.bodyEl);

    // Lightbox overlay for fullscreen watercolor sketch viewing & PNG download
    this.lightboxEl = document.createElement('div');
    this.lightboxEl.className = 'lk-sketch-lightbox lk-hidden';
    this.lightboxEl.setAttribute('role', 'dialog');
    this.lightboxEl.setAttribute('aria-modal', 'true');
    this.lightboxEl.setAttribute('aria-label', 'Xem tranh ký họa phóng lớn');
    this.lightboxEl.addEventListener('click', (e) => {
      if (e.target === this.lightboxEl) this.closeLightbox();
    });

    const lbCard = document.createElement('div');
    lbCard.className = 'lk-sketch-lightbox-card';

    this.lightboxImg = document.createElement('img');
    this.lightboxImg.className = 'lk-sketch-lightbox-img';
    this.lightboxImg.alt = 'Tranh ký họa thủy mặc';

    const lbFooter = document.createElement('div');
    lbFooter.className = 'lk-sketch-lightbox-footer';

    const lbMeta = document.createElement('div');
    this.lightboxTitle = document.createElement('div');
    this.lightboxTitle.className = 'lk-sketch-lightbox-title';
    this.lightboxSub = document.createElement('div');
    this.lightboxSub.className = 'lk-sketch-lightbox-sub';
    lbMeta.append(this.lightboxTitle, this.lightboxSub);

    const lbActions = document.createElement('div');
    lbActions.className = 'lk-sketch-lightbox-actions';

    this.lightboxDownloadBtn = document.createElement('button');
    this.lightboxDownloadBtn.type = 'button';
    this.lightboxDownloadBtn.className = 'lk-btn lk-btn-primary lk-btn-compact';
    this.lightboxDownloadBtn.textContent = 'Tải tranh PNG';
    this.lightboxDownloadBtn.addEventListener('click', () => {
      if (this.lightboxDataUrl) {
        downloadDataUrlAsPng(this.lightboxDataUrl, this.lightboxFilename);
      }
    });

    const lbCloseBtn = document.createElement('button');
    lbCloseBtn.type = 'button';
    lbCloseBtn.className = 'lk-btn lk-btn-compact';
    lbCloseBtn.textContent = 'Đóng';
    lbCloseBtn.addEventListener('click', () => this.closeLightbox());

    lbActions.append(this.lightboxDownloadBtn, lbCloseBtn);
    lbFooter.append(lbMeta, lbActions);
    lbCard.append(this.lightboxImg, lbFooter);
    this.lightboxEl.appendChild(lbCard);

    this.root.append(panel, this.lightboxEl);
  }

  isOpen(): boolean {
    return this.openState;
  }

  hasLightboxOpen(): boolean {
    return this.lightboxOpen;
  }

  closeLightbox(): void {
    this.lightboxOpen = false;
    this.lightboxEl.classList.add('lk-hidden');
    this.lightboxImg.removeAttribute('src');
  }

  private openLightbox(dataUrl: string, titleVi: string, subtitleVi: string, landmarkId: string): void {
    this.lightboxDataUrl = dataUrl;
    this.lightboxFilename = `ky-hoa-${landmarkId}.png`;
    this.lightboxImg.src = dataUrl;
    this.lightboxImg.alt = titleVi;
    this.lightboxTitle.textContent = titleVi;
    this.lightboxSub.textContent = subtitleVi;
    this.lightboxOpen = true;
    this.lightboxEl.classList.remove('lk-hidden');
    requestAnimationFrame(() => this.lightboxDownloadBtn.focus());
  }

  invalidateSketchCache(): void {
    this.sketchCache.clear();
  }

  setQuestDefs(defs: readonly QuestDef[]): void {
    this.questDefs = defs;
    if (this.openState) this.renderBody();
  }

  setCaDaoCatalog(entries: readonly CaDaoEntry[]): void {
    this.caDaoCatalog = entries;
    if (this.openState && this.activeTab === 'sketches') this.renderBody();
  }

  updateNpcs(npcs: NpcRuntimeSnapshot[]): void {
    this.lastNpcs = npcs;
    for (const npc of npcs) {
      if (npc.nameVi) {
        this.npcNames.set(npc.id, npc.nameVi);
      }
    }
  }

  private resolveNpcName(npcId: NpcId): string {
    return this.npcNames.get(npcId) ?? STORY_NPC_NAMES[npcId] ?? npcId;
  }

  open(snapshot: GameStateSnapshot): void {
    this.openState = true;
    this.lastSnapshot = snapshot;
    this.closeLightbox();
    this.root.classList.remove('lk-hidden');
    this.syncTabButtons();
    this.renderBody();
    requestAnimationFrame(() => {
      this.tabButtons.get(this.activeTab)?.focus();
    });
  }

  close(): void {
    this.openState = false;
    this.closeLightbox();
    this.root.classList.add('lk-hidden');
  }

  updateSnapshot(snapshot: GameStateSnapshot): void {
    this.lastSnapshot = snapshot;
    if (this.openState && !this.lightboxOpen) this.renderBody();
  }

  private syncTabButtons(): void {
    for (const [id, btn] of this.tabButtons.entries()) {
      btn.setAttribute('aria-selected', String(id === this.activeTab));
    }
  }

  private renderBody(): void {
    const snapshot = this.lastSnapshot;
    if (!snapshot) return;
    this.renderToken += 1;
    this.bodyEl.innerHTML = '';

    switch (this.activeTab) {
      case 'quests':
        this.renderQuestsTab(snapshot);
        break;
      case 'landmarks':
        this.renderLandmarksTab(snapshot);
        break;
      case 'sketches':
        this.renderSketchesTab(snapshot, this.renderToken);
        break;
      case 'rumors':
        this.renderRumorsTab(snapshot);
        break;
      case 'inventory':
        this.renderInventoryTab(snapshot);
        break;
      case 'music':
        this.renderMusicTab(snapshot);
        break;
    }
  }

  private renderQuestsTab(snapshot: GameStateSnapshot): void {
    if (this.questDefs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'lk-empty-note';
      empty.textContent = 'Hãy trò chuyện với dân làng để ghi nhận những câu chuyện mới.';
      this.bodyEl.appendChild(empty);
      return;
    }

    const sorted = [...this.questDefs].sort((a, b) => {
      const sa = snapshot.quests[a.id]?.status ?? 'available';
      const sb = snapshot.quests[b.id]?.status ?? 'available';
      return QUEST_STATUS_ORDER[sa] - QUEST_STATUS_ORDER[sb];
    });

    const summary = document.createElement('div');
    summary.className = 'lk-activity-banner is-jade';
    const completedCount = this.questDefs.filter(
      (d) => snapshot.quests[d.id]?.status === 'completed',
    ).length;
    summary.textContent = `Tiến độ nhiệm vụ: ${completedCount} / ${this.questDefs.length} hoàn thành`;
    this.bodyEl.appendChild(summary);

    const grid = document.createElement('div');
    grid.className = 'lk-card-grid';

    for (const def of sorted) {
      const prog = snapshot.quests[def.id];
      const status: QuestStatus = prog?.status ?? 'available';

      const card = document.createElement('article');
      card.className = `lk-quest-card is-${status}`;

      const head = document.createElement('div');
      head.className = 'lk-card-head';
      const title = document.createElement('h3');
      title.className = 'lk-card-title';
      title.textContent = def.titleVi;
      const badge = document.createElement('span');
      badge.className = `lk-status-pill is-${status}`;
      badge.textContent = QUEST_STATUS_LABEL[status];
      head.append(title, badge);

      const meta = document.createElement('div');
      meta.className = 'lk-card-meta';
      const giver = this.resolveNpcName(def.giverNpcId);
      const lm = LANDMARKS.find((l) => l.id === def.landmarkId);
      meta.textContent = `Người nhờ: ${giver}${lm ? ` · ${lm.nameVi}` : ''}`;

      const desc = document.createElement('p');
      desc.className = 'lk-card-desc';
      desc.textContent = def.summaryVi;

      card.append(head, meta, desc);

      if (prog && prog.objectives.length > 0 && status !== 'available') {
        const list = document.createElement('div');
        list.className = 'lk-obj-list';
        for (const obj of prog.objectives) {
          const row = document.createElement('div');
          row.className = obj.done ? 'lk-obj-row is-done' : 'lk-obj-row';

          const oh = document.createElement('div');
          oh.className = 'lk-obj-head';
          const ot = document.createElement('span');
          ot.textContent = obj.descriptionVi;
          const oc = document.createElement('strong');
          oc.textContent = `${obj.current}/${obj.target}`;
          oh.append(ot, oc);

          const track = document.createElement('div');
          track.className = 'lk-progress-track';
          const fill = document.createElement('div');
          fill.className = 'lk-progress-fill';
          const pct = obj.target > 0 ? Math.min(100, (obj.current / obj.target) * 100) : 0;
          fill.style.width = `${pct}%`;
          track.appendChild(fill);

          row.append(oh, track);
          list.appendChild(row);
        }
        card.appendChild(list);
      }

      if (status === 'completed' || status === 'ready') {
        const reward = document.createElement('div');
        reward.className = 'lk-reward-note';
        reward.textContent = `Dư âm: ${def.rewardTextVi}`;
        card.appendChild(reward);
      }

      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
  }

  private renderLandmarksTab(snapshot: GameStateSnapshot): void {
    const groups: ReadonlyArray<{ label: string; items: LandmarkDef[] }> = [
      {
        label: 'Miền Bắc & Non Ngàn',
        items: LANDMARKS.filter((l) => l.region === 'north' || (l.region === 'mountain' && l.position.z < 50)),
      },
      {
        label: 'Miền Trung & Đèo Mây',
        items: LANDMARKS.filter((l) => l.region === 'central' || (l.region === 'mountain' && l.position.z >= 50)),
      },
      {
        label: 'Miền Nam & Vịnh Biển Ngọc',
        items: LANDMARKS.filter((l) => l.region === 'south'),
      },
    ];

    const summary = document.createElement('div');
    summary.className = 'lk-activity-banner is-jade';
    summary.textContent = `Đã đặt chân tới ${snapshot.discoveredLandmarks.length} / ${LANDMARKS.length} địa danh khắp dải đất Thiên Lý.`;
    this.bodyEl.appendChild(summary);

    for (const group of groups) {
      const section = document.createElement('section');
      section.className = 'lk-settings-section';
      const title = document.createElement('h3');
      title.className = 'lk-section-title';
      title.textContent = `${group.label} (${group.items.filter((i) => snapshot.discoveredLandmarks.includes(i.id)).length}/${group.items.length})`;
      section.appendChild(title);

      const grid = document.createElement('div');
      grid.className = 'lk-card-grid';
      for (const lm of group.items) {
        const discovered = snapshot.discoveredLandmarks.includes(lm.id);
        const card = document.createElement('article');
        card.className = 'lk-landmark-card';

        const head = document.createElement('div');
        head.className = 'lk-card-head';
        const lTitle = document.createElement('h4');
        lTitle.className = 'lk-card-title';
        lTitle.textContent = discovered ? lm.nameVi : 'Chưa đặt chân đến';
        const badge = document.createElement('span');
        badge.className = discovered ? 'lk-status-pill is-completed' : 'lk-status-pill is-available';
        badge.textContent = discovered ? 'Đã khám phá' : 'Chưa rõ';
        head.append(lTitle, badge);

        const meta = document.createElement('div');
        meta.className = 'lk-card-meta';
        meta.textContent = discovered ? lm.subtitleVi : 'Hãy lắng nghe gió trời để tìm lối';

        const desc = document.createElement('p');
        desc.className = 'lk-card-desc';
        desc.textContent = discovered
          ? lm.descriptionVi
          : 'Trang giấy này vẫn còn bỏ ngỏ, đợi dấu chân lữ khách ghé qua.';

        card.append(head, meta, desc);
        grid.appendChild(card);
      }
      section.appendChild(grid);
      this.bodyEl.appendChild(section);
    }
  }

  private renderSketchesTab(snapshot: GameStateSnapshot, token: number): void {
    // 1. Real Watercolor Sketches Gallery (loaded from IndexedDB via SketchCapture)
    const skSec = document.createElement('section');
    skSec.className = 'lk-settings-section';
    const skTitle = document.createElement('h3');
    skTitle.className = 'lk-section-title';
    skTitle.textContent = `Bức ký họa phong cảnh (${snapshot.sketchedLandmarks.length}/${LANDMARKS.length})`;
    skSec.appendChild(skTitle);

    const sketchIds = snapshot.sketchedIds ?? [];
    const coveredLandmarks = new Set<string>();
    const items: Array<{ sketchId: string | null; landmarkId: string }> = [];

    // Show newest captured sketches first
    for (const sid of [...sketchIds].reverse()) {
      const lmId = parseLandmarkIdFromSketchId(sid);
      coveredLandmarks.add(lmId);
      items.push({ sketchId: sid, landmarkId: lmId });
    }
    for (const lmId of snapshot.sketchedLandmarks) {
      if (!coveredLandmarks.has(lmId)) {
        items.push({ sketchId: null, landmarkId: lmId });
      }
    }

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'lk-empty-note';
      empty.textContent = 'Nhấn [K] tại các điểm ngắm cảnh để vẽ bức tranh ký họa thủy mặc đầu tiên!';
      skSec.appendChild(empty);
    } else {
      const grid = document.createElement('div');
      grid.className = 'lk-sketch-gallery';

      for (const item of items) {
        const lm = LANDMARKS.find((l) => l.id === item.landmarkId);
        const nameVi = lm?.nameVi ?? item.landmarkId;
        const subVi = lm?.subtitleVi ?? 'Đã lưu vào tập tranh ký họa.';

        const card = document.createElement('article');
        card.className = 'lk-sketch-card';

        const frame = document.createElement('button');
        frame.type = 'button';
        frame.className = 'lk-sketch-frame';
        frame.setAttribute('aria-label', `Phóng to ký họa ${nameVi}`);

        const placeholder = document.createElement('div');
        placeholder.className = 'lk-sketch-placeholder';
        placeholder.textContent = item.sketchId ? 'Đang mở cuộn tranh...' : 'Bức phác thảo bút chì';
        frame.appendChild(placeholder);

        const cap = document.createElement('div');
        cap.className = 'lk-sketch-caption';
        const title = document.createElement('h4');
        title.className = 'lk-card-title';
        title.textContent = nameVi;
        const sub = document.createElement('p');
        sub.className = 'lk-card-desc';
        sub.textContent = subVi;
        cap.append(title, sub);

        card.append(frame, cap);
        grid.appendChild(card);

        if (item.sketchId) {
          const sid = item.sketchId;
          const attachImg = (dataUrl: string) => {
            if (token !== this.renderToken) return;
            frame.innerHTML = '';
            const img = document.createElement('img');
            img.className = 'lk-sketch-thumb';
            img.src = dataUrl;
            img.alt = nameVi;
            frame.appendChild(img);
            frame.classList.add('has-image');
            frame.addEventListener('click', () => {
              this.openLightbox(dataUrl, nameVi, subVi, item.landmarkId);
            });
          };

          const cached = this.sketchCache.get(sid);
          if (cached) {
            attachImg(cached);
          } else {
            void getSketchImage(sid).then((url) => {
              if (url) {
                this.sketchCache.set(sid, url);
                attachImg(url);
              } else if (token === this.renderToken) {
                placeholder.textContent = 'Tranh lưu cục bộ (chưa có ảnh)';
              }
            });
          }
        } else {
          frame.disabled = true;
        }
      }

      skSec.appendChild(grid);
    }
    this.bodyEl.appendChild(skSec);

    // 2. Ca dao collection section (out of 16 poems)
    const caSec = document.createElement('section');
    caSec.className = 'lk-settings-section';
    const caTitle = document.createElement('h3');
    caTitle.className = 'lk-section-title';
    const totalPoems = Math.max(16, this.caDaoCatalog.length);
    caTitle.textContent = `Kho tàng Ca dao & Thơ cổ (${snapshot.collectedCaDaoIds.length}/${totalPoems})`;
    caSec.appendChild(caTitle);

    if (snapshot.collectedCaDaoIds.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'lk-empty-note';
      empty.textContent = 'Đọc bia thơ, xin xăm hoặc trò chuyện cùng cư dân để sưu tầm ca dao ba miền.';
      caSec.appendChild(empty);
    } else {
      const grid = document.createElement('div');
      grid.className = 'lk-card-grid';
      const catalogMap = new Map(this.caDaoCatalog.map((c) => [c.id, c]));
      for (const id of snapshot.collectedCaDaoIds) {
        const entry = catalogMap.get(id);
        const card = document.createElement('article');
        card.className = 'lk-quest-card is-ready';
        const title = document.createElement('h4');
        title.className = 'lk-card-title';
        title.textContent = entry?.titleVi ?? `Câu ca dao #${id}`;
        const lines = document.createElement('pre');
        lines.className = 'lk-fortune-verse';
        lines.textContent = entry?.linesVi ?? 'Đã sưu tầm vào sổ tay.';
        card.append(title, lines);
        grid.appendChild(card);
      }
      caSec.appendChild(grid);
    }
    this.bodyEl.appendChild(caSec);
  }

  private renderRumorsTab(snapshot: GameStateSnapshot): void {
    const rumors = snapshot.rumors ?? [];
    const stories = snapshot.unlockedSecretStories ?? [];

    // 1. Price rumors
    const rSec = document.createElement('section');
    rSec.className = 'lk-settings-section';
    const rTitle = document.createElement('h3');
    rTitle.className = 'lk-section-title';
    rTitle.textContent = `Tin đồn thương lái & Mẹo giá cả (${rumors.length})`;
    rSec.appendChild(rTitle);

    if (rumors.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'lk-empty-note';
      empty.textContent = 'Ghé quán trọ, chợ phiên hoặc trò chuyện với khách đường xa để nghe tin đồn giá cả.';
      rSec.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'lk-card-grid';
      for (const r of [...rumors].reverse()) {
        const card = document.createElement('article');
        card.className = 'lk-quest-card is-active';
        const head = document.createElement('div');
        head.className = 'lk-card-head';
        const src = document.createElement('strong');
        src.className = 'lk-card-title';
        src.textContent = r.sourceNpcName;
        const badge = document.createElement('span');
        badge.className = 'lk-status-pill is-ready';
        badge.textContent = REGION_LABEL_VI[r.region] ?? r.region;
        head.append(src, badge);
        const desc = document.createElement('p');
        desc.className = 'lk-card-desc';
        desc.textContent = r.textVi;
        card.append(head, desc);
        list.appendChild(card);
      }
      rSec.appendChild(list);
    }
    this.bodyEl.appendChild(rSec);

    // 2. Secret stories from high-affinity NPCs
    const sSec = document.createElement('section');
    sSec.className = 'lk-settings-section';
    const sTitle = document.createElement('h3');
    sTitle.className = 'lk-section-title';
    sTitle.textContent = `Chuyện ẩn & Ký ức tri kỷ (${stories.length})`;
    sSec.appendChild(sTitle);

    if (stories.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'lk-empty-note';
      empty.textContent = 'Mời món ngon, tặng đặc sản hoặc giúp đỡ dân làng đạt mức Thân thiết để mở chuyện ẩn.';
      sSec.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'lk-card-grid';
      for (const st of [...stories].reverse()) {
        const card = document.createElement('article');
        card.className = 'lk-quest-card is-ready';
        const head = document.createElement('div');
        head.className = 'lk-card-head';
        const title = document.createElement('h4');
        title.className = 'lk-card-title';
        title.textContent = st.titleVi;
        const badge = document.createElement('span');
        badge.className = 'lk-status-pill is-completed';
        badge.textContent = st.npcNameVi;
        head.append(title, badge);
        const text = document.createElement('p');
        text.className = 'lk-card-desc';
        text.textContent = st.textVi;
        card.append(head, text);
        list.appendChild(card);
      }
      sSec.appendChild(list);
    }
    this.bodyEl.appendChild(sSec);
  }

  private countKind(snapshot: GameStateSnapshot, kind: CollectibleKind): { got: number; total: number } {
    let total = 0;
    let got = 0;
    for (const c of COLLECTIBLES) {
      if (c.kind === kind) {
        total += 1;
        if (snapshot.collectedIds.includes(c.id)) got += 1;
      }
    }
    return { got, total };
  }

  private renderInventoryTab(snapshot: GameStateSnapshot): void {
    // 0. Active Stamina Buff banner
    if (snapshot.staminaBuff) {
      const buff = document.createElement('div');
      buff.className = 'lk-activity-banner';
      buff.textContent = `Hiệu ứng món ăn đang hoạt động: ${snapshot.staminaBuff.labelVi} (hồi thể lực ×${snapshot.staminaBuff.regenMultiplier.toFixed(1)}, còn ${Math.ceil(snapshot.staminaBuff.remainingSec)}s)`;
      this.bodyEl.appendChild(buff);
    }

    // 1. Vital tiles
    const sen = this.countKind(snapshot, 'hoa_sen');
    const thao = this.countKind(snapshot, 'thao_duoc');
    const chuong = this.countKind(snapshot, 'chuong_gio');
    const go = this.countKind(snapshot, 'go_khac');

    const tiles: ReadonlyArray<{ label: string; value: string }> = [
      { label: 'Tiền đồng', value: `🪙 ${snapshot.coins}` },
      { label: 'Thể lực', value: `${Math.round(snapshot.stamina)}/100` },
      { label: 'Cá đã câu', value: String(snapshot.fishCaughtCount ?? 0) },
      { label: 'Phương tiện mở khóa', value: `${snapshot.unlockedVehicles.length}/${ALL_VEHICLE_MODES.length}` },
      { label: 'Pháp khí sở hữu', value: `${snapshot.ownedGear.length}/${ALL_GEAR_IDS.length}` },
      { label: 'Kỷ vật cố hương', value: `${snapshot.collectedIds.length}/${COLLECTIBLES.length}` },
      { label: 'Cư dân hiện diện', value: this.lastNpcs.length > 0 ? `${this.lastNpcs.length}` : '105' },
      { label: 'Thời gian dạo bước', value: formatPlayTime(snapshot.playTimeSec) },
    ];
    const grid = document.createElement('div');
    grid.className = 'lk-stats-grid';
    for (const t of tiles) {
      const tile = document.createElement('div');
      tile.className = 'lk-stat-tile';
      const val = document.createElement('div');
      val.className = 'lk-stat-value';
      val.textContent = t.value;
      const lbl = document.createElement('div');
      lbl.className = 'lk-stat-label';
      lbl.textContent = t.label;
      tile.append(val, lbl);
      grid.appendChild(tile);
    }
    this.bodyEl.appendChild(grid);

    // 2. Ingredients section (Expansion 3.5)
    const ingSec = document.createElement('section');
    ingSec.className = 'lk-journal-region-section';
    const ingTitle = document.createElement('h3');
    ingTitle.className = 'lk-section-title';
    ingTitle.textContent = 'Nguyên liệu nấu ăn';
    ingSec.appendChild(ingTitle);

    const ingGrid = document.createElement('div');
    ingGrid.className = 'lk-region-grid';
    for (const ingId of ALL_INGREDIENT_IDS) {
      const qty = snapshot.inventoryIngredients?.[ingId] ?? 0;
      const chip = document.createElement('div');
      chip.className = qty > 0 ? 'lk-region-chip' : 'lk-region-chip is-locked';
      const n = document.createElement('span');
      n.className = 'lk-region-name';
      n.textContent = INGREDIENT_LABELS_VI[ingId] ?? ingId;
      const tag = document.createElement('strong');
      tag.className = 'lk-region-count';
      tag.textContent = `×${qty}`;
      chip.append(n, tag);
      ingGrid.appendChild(chip);
    }
    ingSec.appendChild(ingGrid);
    this.bodyEl.appendChild(ingSec);

    // 3. Dishes with buff tag & quick Eat button
    const dishSec = document.createElement('section');
    dishSec.className = 'lk-journal-region-section';
    const dishTitle = document.createElement('h3');
    dishTitle.className = 'lk-section-title';
    dishTitle.textContent = 'Món ăn mang theo';
    dishSec.appendChild(dishTitle);

    const dishGrid = document.createElement('div');
    dishGrid.className = 'lk-region-grid';
    let hasDishes = false;
    for (const rId of ALL_RECIPE_IDS) {
      const qty = snapshot.inventoryDishes[rId] ?? 0;
      if (qty <= 0) continue;
      hasDishes = true;
      const info = RECIPE_MAP.get(rId);
      const chip = document.createElement('div');
      chip.className = 'lk-inventory-chip';
      const txt = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = `${info?.name ?? rId} ×${qty}`;
      const sub = document.createElement('span');
      sub.textContent = `+${info?.restore ?? 35} thể lực${info?.buff ? ` · ${info.buff}` : ''}`;
      txt.append(name, sub);

      const eatBtn = document.createElement('button');
      eatBtn.type = 'button';
      eatBtn.className = 'lk-btn lk-btn-primary lk-btn-compact';
      eatBtn.textContent = 'Ăn';
      eatBtn.addEventListener('click', () => this.callbacks.onEatDish?.(rId));
      chip.append(txt, eatBtn);
      dishGrid.appendChild(chip);
    }
    if (!hasDishes) {
      const note = document.createElement('div');
      note.className = 'lk-card-meta';
      note.textContent = 'Chưa có món ăn trong túi. Hãy ghé bếp lửa để nấu!';
      dishSec.appendChild(note);
    } else {
      dishSec.appendChild(dishGrid);
    }
    this.bodyEl.appendChild(dishSec);

    // 4. Trade Goods, Rare Items, Gear & Vehicles
    const invSec = document.createElement('section');
    invSec.className = 'lk-journal-region-section';
    const invTitle = document.createElement('h3');
    invTitle.className = 'lk-section-title';
    invTitle.textContent = 'Đặc sản, Vật hiếm, Hành trang & Phương tiện';
    invSec.appendChild(invTitle);

    const chipGrid = document.createElement('div');
    chipGrid.className = 'lk-region-grid';
    for (const v of snapshot.unlockedVehicles) {
      const chip = document.createElement('div');
      chip.className = 'lk-region-chip';
      const n = document.createElement('span');
      n.textContent = VEHICLE_LABELS_VI[v];
      const tag = document.createElement('strong');
      tag.className = 'lk-region-count';
      tag.textContent = snapshot.vehicleMode === v ? 'Đang dùng' : 'Đã mở';
      chip.append(n, tag);
      chipGrid.appendChild(chip);
    }
    for (const gId of snapshot.ownedGear) {
      const info = GEAR_LABEL_MAP.get(gId);
      const chip = document.createElement('div');
      chip.className = 'lk-region-chip';
      const n = document.createElement('span');
      n.textContent = info?.name ?? gId;
      const tag = document.createElement('strong');
      tag.className = 'lk-region-count';
      tag.textContent = 'Pháp khí';
      chip.append(n, tag);
      chipGrid.appendChild(chip);
    }
    for (const rareId of snapshot.rareItemsBought ?? []) {
      const chip = document.createElement('div');
      chip.className = 'lk-region-chip is-rare-chip';
      const n = document.createElement('span');
      n.textContent = RARE_ITEM_LABEL_MAP.get(rareId) ?? rareId;
      const tag = document.createElement('strong');
      tag.className = 'lk-region-count';
      tag.textContent = 'Quý hiếm';
      chip.append(n, tag);
      chipGrid.appendChild(chip);
    }
    for (const goodId of ALL_TRADE_GOOD_IDS) {
      const qty = snapshot.inventoryGoods[goodId] ?? 0;
      if (qty <= 0) continue;
      const chip = document.createElement('div');
      chip.className = 'lk-region-chip';
      const n = document.createElement('span');
      n.textContent = TRADE_GOOD_LABEL_MAP.get(goodId) ?? goodId;
      const tag = document.createElement('strong');
      tag.className = 'lk-region-count';
      tag.textContent = `×${qty}`;
      chip.append(n, tag);
      chipGrid.appendChild(chip);
    }
    invSec.appendChild(chipGrid);

    const collectLine = document.createElement('div');
    collectLine.className = 'lk-card-meta';
    collectLine.style.marginTop = '10px';
    collectLine.textContent = `Kỷ vật: Hoa sen ${sen.got}/${sen.total} · Thảo dược ${thao.got}/${thao.total} · Chuông gió ${chuong.got}/${chuong.total} · Gỗ khắc ${go.got}/${go.total}`;
    invSec.appendChild(collectLine);
    this.bodyEl.appendChild(invSec);
  }

  private renderMusicTab(snapshot: GameStateSnapshot): void {
    const info = document.createElement('div');
    info.className = 'lk-activity-banner is-jade';
    info.textContent = 'Chọn điệu nhạc truyền thống đồng hành cùng chuyến du hành Thiên Lý Việt Nam.';
    this.bodyEl.appendChild(info);

    const list = document.createElement('div');
    list.className = 'lk-music-list';
    for (const style of MUSIC_STYLES) {
      const active = snapshot.musicStyle === style.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = active ? 'lk-music-card is-active' : 'lk-music-card';
      btn.setAttribute('aria-pressed', String(active));
      const head = document.createElement('div');
      head.className = 'lk-card-head';
      const title = document.createElement('strong');
      title.className = 'lk-card-title';
      title.textContent = style.titleVi;
      const pill = document.createElement('span');
      pill.className = active ? 'lk-status-pill is-completed' : 'lk-status-pill is-available';
      pill.textContent = active ? 'Đang phát' : 'Chọn nghe';
      head.append(title, pill);

      const desc = document.createElement('div');
      desc.className = 'lk-card-desc';
      desc.textContent = style.descVi;
      btn.append(head, desc);
      btn.addEventListener('click', () => {
        this.callbacks.onSetMusicStyle?.(style.id);
      });
      list.appendChild(btn);
    }
    this.bodyEl.appendChild(list);
  }

  dispose(): void {
    // No global listeners owned
  }
}
