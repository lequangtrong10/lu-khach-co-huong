import type {
  CollectibleKind,
  GameStateSnapshot,
  LandmarkId,
  NpcId,
  NpcRuntimeSnapshot,
  QuestDef,
  QuestStatus,
} from '../types';
import { COLLECTIBLES, LANDMARKS, getNearestLandmark } from '../world/TerrainHeight';

export interface JournalModalCallbacks {
  onClose: () => void;
}

type JournalTab = 'quests' | 'landmarks' | 'stats';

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
};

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

export class JournalModal {
  readonly root: HTMLElement;
  private readonly callbacks: JournalModalCallbacks;
  private readonly bodyEl: HTMLElement;
  private readonly tabButtons = new Map<JournalTab, HTMLButtonElement>();
  private readonly closeBtn: HTMLButtonElement;

  private activeTab: JournalTab = 'quests';
  private questDefs: readonly QuestDef[] = [];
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
      if (e.target === this.root) {
        this.callbacks.onClose();
      }
    });

    const panel = document.createElement('div');
    panel.className = 'lk-modal-panel lk-journal-panel';

    // Header
    const header = document.createElement('div');
    header.className = 'lk-modal-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'lk-modal-title-group';
    const titleWrap = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'lk-journal-title';
    title.className = 'lk-modal-title';
    title.textContent = 'Nhật ký Lữ Khách';
    const subtitle = document.createElement('div');
    subtitle.className = 'lk-modal-subtitle';
    subtitle.textContent = 'Ghi chép những cuộc gặp gỡ, miền đất và kỷ niệm cố hương';
    titleWrap.append(title, subtitle);
    titleGroup.appendChild(titleWrap);

    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.className = 'lk-close-btn';
    this.closeBtn.setAttribute('aria-label', 'Đóng nhật ký');
    this.closeBtn.textContent = '×';
    this.closeBtn.addEventListener('click', () => this.callbacks.onClose());

    header.append(titleGroup, this.closeBtn);

    // Tabs
    const tabBar = document.createElement('div');
    tabBar.className = 'lk-tabs';
    tabBar.setAttribute('role', 'tablist');

    const tabs: ReadonlyArray<{ id: JournalTab; label: string }> = [
      { id: 'quests', label: 'Nhiệm vụ' },
      { id: 'landmarks', label: 'Địa danh' },
      { id: 'stats', label: 'Hành trình' },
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
    this.root.appendChild(panel);
  }

  isOpen(): boolean {
    return this.openState;
  }

  setQuestDefs(defs: readonly QuestDef[]): void {
    this.questDefs = defs;
    if (this.openState) this.renderBody();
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
    this.root.classList.remove('lk-hidden');
    this.syncTabButtons();
    this.renderBody();
    requestAnimationFrame(() => {
      this.tabButtons.get(this.activeTab)?.focus();
    });
  }

  close(): void {
    this.openState = false;
    this.root.classList.add('lk-hidden');
  }

  updateSnapshot(snapshot: GameStateSnapshot): void {
    this.lastSnapshot = snapshot;
    if (this.openState) this.renderBody();
  }

  private syncTabButtons(): void {
    for (const [id, btn] of this.tabButtons.entries()) {
      btn.setAttribute('aria-selected', String(id === this.activeTab));
    }
  }

  private renderBody(): void {
    const snapshot = this.lastSnapshot;
    if (!snapshot) return;
    this.bodyEl.innerHTML = '';

    if (this.activeTab === 'quests') {
      this.renderQuestsTab(snapshot);
    } else if (this.activeTab === 'landmarks') {
      this.renderLandmarksTab(snapshot);
    } else {
      this.renderStatsTab(snapshot);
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
    const grid = document.createElement('div');
    grid.className = 'lk-card-grid';

    for (const lm of LANDMARKS) {
      const discovered = snapshot.discoveredLandmarks.includes(lm.id);
      const card = document.createElement('article');
      card.className = 'lk-landmark-card';

      const head = document.createElement('div');
      head.className = 'lk-card-head';
      const title = document.createElement('h3');
      title.className = 'lk-card-title';
      title.textContent = discovered ? lm.nameVi : 'Chưa đặt chân đến';
      const badge = document.createElement('span');
      badge.className = discovered
        ? 'lk-status-pill is-completed'
        : 'lk-status-pill is-available';
      badge.textContent = discovered ? 'Đã khám phá' : 'Chưa rõ';
      head.append(title, badge);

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

    this.bodyEl.appendChild(grid);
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

  private renderStatsTab(snapshot: GameStateSnapshot): void {
    const sen = this.countKind(snapshot, 'hoa_sen');
    const thao = this.countKind(snapshot, 'thao_duoc');
    const chuong = this.countKind(snapshot, 'chuong_gio');
    const go = this.countKind(snapshot, 'go_khac');

    const tiles: ReadonlyArray<{ label: string; value: string }> = [
      { label: 'Địa danh đã khám phá', value: `${snapshot.discoveredLandmarks.length}/${LANDMARKS.length}` },
      { label: 'Hoa sen', value: `${sen.got}/${sen.total}` },
      { label: 'Thảo dược', value: `${thao.got}/${thao.total}` },
      { label: 'Chuông gió', value: `${chuong.got}/${chuong.total}` },
      { label: 'Gỗ khắc', value: `${go.got}/${go.total}` },
      { label: 'Hương đã thắp', value: String(snapshot.incenseLitCount) },
      { label: 'Lần đánh trống', value: String(snapshot.drumsPlayedCount) },
      { label: 'Điều ước thác bạc', value: String(snapshot.wishesMadeCount) },
      { label: 'Bài thơ đã đọc', value: String(snapshot.poemsReadCount) },
      { label: 'Lần nghỉ ngồi', value: String(snapshot.seatsRestedCount) },
      { label: 'Lần thỉnh Đại Hồng Chung', value: String(snapshot.bellRungCount) },
      { label: 'Trò chuyện NPC đã nghe', value: String(snapshot.npcChatsWitnessed) },
      { label: 'Ảnh đã chụp', value: String(snapshot.photosTaken) },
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

    // Regional NPC summary across Đại Thung Lũng
    const regionSection = document.createElement('section');
    regionSection.className = 'lk-journal-region-section';

    const regionTitle = document.createElement('h3');
    regionTitle.className = 'lk-section-title';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = 'Cư dân Đại Thung Lũng';
    const totalSpan = document.createElement('span');
    totalSpan.className = 'lk-region-total';
    const npcCount = this.lastNpcs.length;
    totalSpan.textContent = npcCount > 0 ? `${npcCount} người` : '50 cư dân / 10 vùng';
    regionTitle.append(titleSpan, totalSpan);
    regionSection.appendChild(regionTitle);

    const regionCounts = new Map<LandmarkId, number>();
    for (const lm of LANDMARKS) {
      regionCounts.set(lm.id, 0);
    }
    for (const npc of this.lastNpcs) {
      const { landmark } = getNearestLandmark(npc.position.x, npc.position.z);
      regionCounts.set(landmark.id, (regionCounts.get(landmark.id) ?? 0) + 1);
    }

    const regionGrid = document.createElement('div');
    regionGrid.className = 'lk-region-grid';
    for (const lm of LANDMARKS) {
      const discovered = snapshot.discoveredLandmarks.includes(lm.id);
      const chip = document.createElement('div');
      chip.className = discovered ? 'lk-region-chip' : 'lk-region-chip is-locked';
      const name = document.createElement('span');
      name.className = 'lk-region-name';
      name.textContent = discovered ? lm.nameVi : 'Chưa đặt chân đến';
      const count = document.createElement('strong');
      count.className = 'lk-region-count';
      const c = regionCounts.get(lm.id) ?? 0;
      count.textContent = npcCount > 0 ? `${c}` : '—';
      chip.append(name, count);
      regionGrid.appendChild(chip);
    }
    regionSection.appendChild(regionGrid);
    this.bodyEl.appendChild(regionSection);
  }

  dispose(): void {
    // No global listeners owned
  }
}
