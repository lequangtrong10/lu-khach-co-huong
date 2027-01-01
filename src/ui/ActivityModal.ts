import type {
  ActivityModalKind,
  FortuneSlip,
  GameStateSnapshot,
  GearId,
  RecipeId,
  TradeGoodId,
  VehicleMode,
} from '../types';

// Self-contained catalog interfaces so ui/ compiles independently of culture.ts
export interface TradeGoodInfo {
  id: TradeGoodId;
  nameVi: string;
  originVi: string;
  buyPrice: number;
  sellPrice: number;
  unitVi?: string;
}

export interface GearInfo {
  id: GearId;
  nameVi: string;
  effectVi: string;
  price: number;
}

export interface VehicleUnlockInfo {
  mode: VehicleMode;
  nameVi: string;
  effectVi: string;
  price: number;
}

export interface RecipeInfo {
  id: RecipeId;
  nameVi: string;
  staminaRestore: number;
  cost: number;
  descVi: string;
}

export interface DiceRollResult {
  dice: [number, number, number];
  total: number;
  win: boolean;
  delta: number;
  messageVi: string;
}

export interface SwingGameResult {
  score: number;
  reward: number;
  messageVi: string;
}

export interface ActivityModalData {
  tradeGoods: TradeGoodInfo[];
  gearItems: GearInfo[];
  vehicleUnlocks: VehicleUnlockInfo[];
  recipes: RecipeInfo[];
  fortuneSlip?: FortuneSlip | null;
}

export interface ActivityModalCallbacks {
  onClose: () => void;
  onBuyGood?: (id: TradeGoodId) => void;
  onSellGood?: (id: TradeGoodId) => void;
  onBuyGear?: (id: GearId) => void;
  onBuyVehicle?: (mode: VehicleMode) => void;
  onCookRecipe?: (id: RecipeId) => void;
  onEatDish?: (id: RecipeId) => void;
  onDrawFortune?: () => FortuneSlip | null;
  onPlayDice?: (bet: number) => DiceRollResult;
  onFinishSwing?: (meterPos: number) => SwingGameResult;
  onLaunchLanternWish?: (text: string) => void;
}

export const DEFAULT_TRADE_GOODS: TradeGoodInfo[] = [
  { id: 'gom_bat_trang', nameVi: 'Gốm Bát Tràng', originVi: 'Bắc Bộ', buyPrice: 28, sellPrice: 24, unitVi: 'bình' },
  { id: 'lua_van_phuc', nameVi: 'Lụa Vạn Phúc', originVi: 'Bắc Bộ', buyPrice: 36, sellPrice: 31, unitVi: 'xấp' },
  { id: 'tra_thai_nguyen', nameVi: 'Trà Thái Nguyên', originVi: 'Miền Núi', buyPrice: 24, sellPrice: 21, unitVi: 'gói' },
  { id: 'tram_huong', nameVi: 'Trầm Hương', originVi: 'Miền Trung', buyPrice: 52, sellPrice: 46, unitVi: 'hộp' },
  { id: 'nuoc_mam', nameVi: 'Nước Mắm Nhỉ', originVi: 'Duyên Hải', buyPrice: 22, sellPrice: 19, unitVi: 'vò' },
  { id: 'duong_phen', nameVi: 'Đường Phèn', originVi: 'Miền Trung', buyPrice: 18, sellPrice: 15, unitVi: 'túi' },
  { id: 'vai_thieu', nameVi: 'Vải Thiều Sấy', originVi: 'Bắc Bộ', buyPrice: 20, sellPrice: 17, unitVi: 'giỏ' },
  { id: 'thao_duoc_quy', nameVi: 'Thảo Dược Quý', originVi: 'Đỉnh Non', buyPrice: 42, sellPrice: 38, unitVi: 'bó' },
];

export const DEFAULT_GEAR_ITEMS: GearInfo[] = [
  { id: 'ao_toi', nameVi: 'Áo Tơi Lá Cọ', effectVi: 'Giảm hao thể lực khi trời mưa gió', price: 45 },
  { id: 'den_long_lon', nameVi: 'Đèn Lồng Lớn', effectVi: 'Soi sáng rõ hơn về đêm & sương mù', price: 60 },
  { id: 'ong_tre', nameVi: 'Ống Tre Đựng Nước', effectVi: 'Chạy bền & phục hồi thể lực nhanh hơn', price: 50 },
  { id: 'the_bai', nameVi: 'Thẻ Bài Thương Lữ', effectVi: 'Ưu đãi giá giao thương tại chợ phiên', price: 80 },
];

export const DEFAULT_VEHICLE_UNLOCKS: VehicleUnlockInfo[] = [
  { mode: 'horse', nameVi: 'Ngựa Trạm', effectVi: 'Phi nhanh dọc đường thiên lý Bắc – Nam', price: 90 },
  { mode: 'ox_cart', nameVi: 'Xe Bò Làng Quê', effectVi: 'Chở hàng êm ái, tiết kiệm thể lực đường xa', price: 140 },
  { mode: 'sailboat', nameVi: 'Thuyền Buồm Gỗ', effectVi: 'Lướt sóng sông lớn & ra Vịnh Biển Ngọc', price: 180 },
];

export const DEFAULT_RECIPES: RecipeInfo[] = [
  { id: 'com_nam', nameVi: 'Cơm Nắm Muối Vừng', staminaRestore: 30, cost: 8, descVi: 'Món quê gọn nhẹ, thơm bùi mè rang.' },
  { id: 'com_lam', nameVi: 'Cơm Lam Ống Nứa', staminaRestore: 42, cost: 14, descVi: 'Nếp nương nướng than, dẻo thơm hương rừng.' },
  { id: 'ca_kho_to', nameVi: 'Cá Kho Tộ', staminaRestore: 60, cost: 22, descVi: 'Đậm đà tiêu ớt, ấm bụng ngày mưa.' },
  { id: 'che_hat_sen', nameVi: 'Chè Hạt Sen', staminaRestore: 45, cost: 16, descVi: 'Thanh mát dịu ngọt hương sen mùa hạ.' },
  { id: 'nuoc_voi', nameVi: 'Nước Vối Ấm', staminaRestore: 22, cost: 5, descVi: 'Giải khát đường xa, thư thái tinh thần.' },
];

const ACTIVITY_TITLES: Record<ActivityModalKind, { title: string; subtitle: string }> = {
  trade: {
    title: 'Chợ Phiên Giao Thương',
    subtitle: 'Mua bán đặc sản ba miền, sắm hành trang và mở khóa phương tiện',
  },
  cook: {
    title: 'Bếp Lửa Nấu Ăn',
    subtitle: 'Nấu món quê ấm áp để hồi phục thể lực trên đường thiên lý',
  },
  fortune: {
    title: 'Xin Xăm Đầu Ngày',
    subtitle: 'Lắc ống tre trước án thờ, đón lời thơ nhắn nhủ cho hành trình',
  },
  dice: {
    title: 'Đổ Xí Ngầu Quán Trọ',
    subtitle: 'Đổ ba viên xí ngầu cầu may — tổng từ 11 trở lên thắng cược',
  },
  swing: {
    title: 'Đánh Đu Hội Làng',
    subtitle: 'Nhấn Space hoặc nút Dừng khi kim chạm vùng vàng ở giữa',
  },
  lantern_wish: {
    title: 'Thả Đèn Hoa Đăng',
    subtitle: 'Gửi gắm lời chúc bình an theo dòng nước lung linh',
  },
};

const FORTUNE_TIER_META: Record<FortuneSlip['tier'], { label: string; cls: string }> = {
  dai_cat: { label: 'Đại Cát', cls: 'is-dai-cat' },
  thuong_cat: { label: 'Thượng Cát', cls: 'is-thuong-cat' },
  binh_an: { label: 'Bình An', cls: 'is-binh-an' },
  tieu_hung: { label: 'Tiểu Hung', cls: 'is-tieu-hung' },
};

const DICE_PIPS = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

function createDefaultFortune(): FortuneSlip {
  return {
    id: 'local_preview',
    number: 8,
    titleVi: 'Gió Thuận Buồm Xuôi',
    tier: 'thuong_cat',
    verseVi: 'Đường xa vạn dặm nắng vàng rơi,\nMột thoáng bình yên giữa đất trời.',
    meaningVi: 'Hôm nay thích hợp giao du, khám phá địa danh mới và trò chuyện cùng dân làng.',
    coinDelta: 15,
    luckBonus: 0.15,
  };
}

export class ActivityModal {
  readonly root: HTMLElement;
  private readonly callbacks: ActivityModalCallbacks;
  private readonly titleEl: HTMLElement;
  private readonly subtitleEl: HTMLElement;
  private readonly coinsEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;

  private openState = false;
  private activeKind: ActivityModalKind | null = null;
  private lastSnapshot: GameStateSnapshot | null = null;
  private data: ActivityModalData = {
    tradeGoods: DEFAULT_TRADE_GOODS,
    gearItems: DEFAULT_GEAR_ITEMS,
    vehicleUnlocks: DEFAULT_VEHICLE_UNLOCKS,
    recipes: DEFAULT_RECIPES,
    fortuneSlip: null,
  };

  // Fortune state
  private fortuneSlip: FortuneSlip | null = null;
  private fortuneShaking = false;
  private fortuneTimer = 0;

  // Dice state
  private diceBet = 10;
  private diceValues: [number, number, number] = [3, 4, 5];
  private diceRolling = false;
  private diceResult: DiceRollResult | null = null;
  private diceTimer = 0;

  // Swing minigame state
  private swingRunning = false;
  private swingPos = 0.5;
  private swingDir = 1;
  private swingRaf = 0;
  private swingLastTs = 0;
  private swingNeedleEl: HTMLElement | null = null;
  private swingResult: SwingGameResult | null = null;

  // Lantern wish draft
  private wishDraft = '';
  private wishJustSent = false;

  constructor(callbacks: ActivityModalCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'lk-modal-backdrop lk-hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'lk-activity-title');
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) {
        this.callbacks.onClose();
      }
    });

    const panel = document.createElement('div');
    panel.className = 'lk-modal-panel lk-activity-panel';

    const header = document.createElement('div');
    header.className = 'lk-modal-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'lk-modal-title-group';
    const titleWrap = document.createElement('div');
    this.titleEl = document.createElement('h2');
    this.titleEl.id = 'lk-activity-title';
    this.titleEl.className = 'lk-modal-title';
    this.subtitleEl = document.createElement('div');
    this.subtitleEl.className = 'lk-modal-subtitle';
    titleWrap.append(this.titleEl, this.subtitleEl);
    titleGroup.appendChild(titleWrap);

    const headerRight = document.createElement('div');
    headerRight.className = 'lk-activity-header-right';
    this.coinsEl = document.createElement('span');
    this.coinsEl.className = 'lk-activity-coins-pill';
    this.coinsEl.textContent = '150 đồng';

    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.className = 'lk-close-btn';
    this.closeBtn.setAttribute('aria-label', 'Đóng hoạt động');
    this.closeBtn.textContent = '×';
    this.closeBtn.addEventListener('click', () => this.callbacks.onClose());

    headerRight.append(this.coinsEl, this.closeBtn);
    header.append(titleGroup, headerRight);

    this.bodyEl = document.createElement('div');
    this.bodyEl.className = 'lk-modal-body';

    panel.append(header, this.bodyEl);
    this.root.appendChild(panel);
    this.root.addEventListener('keydown', this.handleKeyDown);
  }

  setData(partial: Partial<ActivityModalData>): void {
    this.data = {
      tradeGoods: partial.tradeGoods ?? this.data.tradeGoods,
      gearItems: partial.gearItems ?? this.data.gearItems,
      vehicleUnlocks: partial.vehicleUnlocks ?? this.data.vehicleUnlocks,
      recipes: partial.recipes ?? this.data.recipes,
      fortuneSlip: partial.fortuneSlip !== undefined ? partial.fortuneSlip : this.data.fortuneSlip,
    };
    if (partial.fortuneSlip !== undefined && partial.fortuneSlip !== null) {
      this.fortuneSlip = partial.fortuneSlip;
    }
    if (this.openState) this.render();
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(kind: ActivityModalKind, snapshot: GameStateSnapshot): void {
    this.stopTimers();
    this.openState = true;
    this.activeKind = kind;
    this.lastSnapshot = snapshot;
    this.wishJustSent = false;
    this.diceResult = null;
    this.swingResult = null;
    this.swingRunning = kind === 'swing';
    this.swingPos = 0.5;
    this.swingDir = 1;
    this.swingLastTs = performance.now();

    this.root.classList.remove('lk-hidden');
    this.render();
    if (kind === 'swing') {
      this.startSwingLoop();
    }
    requestAnimationFrame(() => {
      const target =
        this.bodyEl.querySelector<HTMLElement>('input, button:not([disabled])') ?? this.closeBtn;
      target.focus();
    });
  }

  close(): void {
    this.stopTimers();
    this.openState = false;
    this.activeKind = null;
    this.swingNeedleEl = null;
    this.root.classList.add('lk-hidden');
  }

  updateSnapshot(snapshot: GameStateSnapshot): void {
    this.lastSnapshot = snapshot;
    this.coinsEl.textContent = `🪙 ${snapshot.coins} đồng`;
    // Avoid re-rendering DOM during active swing animation or typing wish
    if (!this.openState) return;
    if (this.activeKind === 'swing' && this.swingRunning) return;
    if (this.activeKind === 'lantern_wish') return;
    this.render();
  }

  private stopTimers(): void {
    if (this.fortuneTimer) {
      window.clearTimeout(this.fortuneTimer);
      this.fortuneTimer = 0;
    }
    if (this.diceTimer) {
      window.clearTimeout(this.diceTimer);
      this.diceTimer = 0;
    }
    if (this.swingRaf) {
      cancelAnimationFrame(this.swingRaf);
      this.swingRaf = 0;
    }
    this.fortuneShaking = false;
    this.diceRolling = false;
    this.swingRunning = false;
  }

  private render(): void {
    const kind = this.activeKind;
    const snap = this.lastSnapshot;
    if (!kind || !snap) return;

    const meta = ACTIVITY_TITLES[kind];
    this.titleEl.textContent = meta.title;
    this.subtitleEl.textContent = meta.subtitle;
    this.coinsEl.textContent = `🪙 ${snap.coins} đồng`;

    this.bodyEl.innerHTML = '';
    this.swingNeedleEl = null;

    switch (kind) {
      case 'trade':
        this.renderTrade(snap);
        break;
      case 'cook':
        this.renderCook(snap);
        break;
      case 'fortune':
        this.renderFortune(snap);
        break;
      case 'dice':
        this.renderDice(snap);
        break;
      case 'swing':
        this.renderSwing();
        break;
      case 'lantern_wish':
        this.renderLanternWish(snap);
        break;
    }
  }

  private renderTrade(snap: GameStateSnapshot): void {
    const isMarketDay = snap.calendarWeather.isMarketDay;
    const hasCard = snap.ownedGear.includes('the_bai');

    if (isMarketDay || hasCard) {
      const banner = document.createElement('div');
      banner.className = 'lk-activity-banner';
      const parts: string[] = [];
      if (isMarketDay) parts.push('Ngày chợ phiên hôm nay: ưu đãi giá mua bán đặc sản!');
      if (hasCard) parts.push('Thẻ Bài Thương Lữ đang có hiệu lực.');
      banner.textContent = parts.join(' · ');
      this.bodyEl.appendChild(banner);
    }

    // 1. Goods Table
    const goodsSec = document.createElement('section');
    goodsSec.className = 'lk-settings-section';
    const gTitle = document.createElement('h3');
    gTitle.className = 'lk-section-title';
    gTitle.textContent = 'Đặc sản ba miền';
    goodsSec.appendChild(gTitle);

    const table = document.createElement('div');
    table.className = 'lk-trade-table';

    const head = document.createElement('div');
    head.className = 'lk-trade-row is-head';
    head.innerHTML =
      '<span>Mặt hàng</span><span>Mua</span><span>Bán</span><span>Có</span><span>Giao dịch</span>';
    table.appendChild(head);

    for (const good of this.data.tradeGoods) {
      const owned = snap.inventoryGoods[good.id] ?? 0;
      const buyMult = (isMarketDay ? 0.9 : 1) * (hasCard ? 0.9 : 1);
      const sellMult = (isMarketDay ? 1.15 : 1) * (hasCard ? 1.08 : 1);
      const displayBuy = Math.max(1, Math.round(good.buyPrice * buyMult));
      const displaySell = Math.max(1, Math.round(good.sellPrice * sellMult));

      const row = document.createElement('div');
      row.className = 'lk-trade-row';

      const nameCol = document.createElement('div');
      nameCol.className = 'lk-trade-name';
      const nameStrong = document.createElement('strong');
      nameStrong.textContent = good.nameVi;
      const origin = document.createElement('span');
      origin.textContent = good.originVi;
      nameCol.append(nameStrong, origin);

      const buyCol = document.createElement('span');
      buyCol.className = 'lk-trade-price';
      buyCol.textContent = `${displayBuy}đ`;

      const sellCol = document.createElement('span');
      sellCol.className = 'lk-trade-price is-sell';
      sellCol.textContent = `${displaySell}đ`;

      const ownedCol = document.createElement('span');
      ownedCol.className = 'lk-trade-qty';
      ownedCol.textContent = String(owned);

      const actCol = document.createElement('div');
      actCol.className = 'lk-trade-actions';

      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'lk-btn lk-btn-primary lk-btn-compact';
      buyBtn.textContent = 'Mua';
      buyBtn.disabled = snap.coins < displayBuy;
      buyBtn.addEventListener('click', () => this.callbacks.onBuyGood?.(good.id));

      const sellBtn = document.createElement('button');
      sellBtn.type = 'button';
      sellBtn.className = 'lk-btn lk-btn-compact';
      sellBtn.textContent = 'Bán';
      sellBtn.disabled = owned <= 0;
      sellBtn.addEventListener('click', () => this.callbacks.onSellGood?.(good.id));

      actCol.append(buyBtn, sellBtn);
      row.append(nameCol, buyCol, sellCol, ownedCol, actCol);
      table.appendChild(row);
    }

    goodsSec.appendChild(table);
    this.bodyEl.appendChild(goodsSec);

    // 2. Gear Upgrades
    const gearSec = document.createElement('section');
    gearSec.className = 'lk-settings-section';
    const gearTitle = document.createElement('h3');
    gearTitle.className = 'lk-section-title';
    gearTitle.textContent = 'Hành trang & Pháp khí đường xa';
    const gearGrid = document.createElement('div');
    gearGrid.className = 'lk-activity-grid';

    for (const g of this.data.gearItems) {
      const owned = snap.ownedGear.includes(g.id);
      const card = document.createElement('div');
      card.className = owned ? 'lk-activity-card is-owned' : 'lk-activity-card';
      const title = document.createElement('div');
      title.className = 'lk-activity-card-title';
      title.textContent = g.nameVi;
      const desc = document.createElement('div');
      desc.className = 'lk-activity-card-desc';
      desc.textContent = g.effectVi;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = owned
        ? 'lk-btn lk-btn-compact'
        : 'lk-btn lk-btn-gold lk-btn-compact';
      btn.textContent = owned ? 'Đã sở hữu' : `Mua · ${g.price} đồng`;
      btn.disabled = owned || snap.coins < g.price;
      btn.addEventListener('click', () => this.callbacks.onBuyGear?.(g.id));
      card.append(title, desc, btn);
      gearGrid.appendChild(card);
    }
    gearSec.append(gearTitle, gearGrid);
    this.bodyEl.appendChild(gearSec);

    // 3. Vehicle Unlocks
    const vehSec = document.createElement('section');
    vehSec.className = 'lk-settings-section';
    const vehTitle = document.createElement('h3');
    vehTitle.className = 'lk-section-title';
    vehTitle.textContent = 'Phương tiện Thiên Lý';
    const vehGrid = document.createElement('div');
    vehGrid.className = 'lk-activity-grid';

    for (const v of this.data.vehicleUnlocks) {
      const unlocked = snap.unlockedVehicles.includes(v.mode);
      const card = document.createElement('div');
      card.className = unlocked ? 'lk-activity-card is-owned' : 'lk-activity-card';
      const title = document.createElement('div');
      title.className = 'lk-activity-card-title';
      title.textContent = v.nameVi;
      const desc = document.createElement('div');
      desc.className = 'lk-activity-card-desc';
      desc.textContent = v.effectVi;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = unlocked
        ? 'lk-btn lk-btn-compact'
        : 'lk-btn lk-btn-primary lk-btn-compact';
      btn.textContent = unlocked ? 'Đã mở khóa' : `Mở khóa · ${v.price} đồng`;
      btn.disabled = unlocked || snap.coins < v.price;
      btn.addEventListener('click', () => this.callbacks.onBuyVehicle?.(v.mode));
      card.append(title, desc, btn);
      vehGrid.appendChild(card);
    }
    vehSec.append(vehTitle, vehGrid);
    this.bodyEl.appendChild(vehSec);
  }

  private renderCook(snap: GameStateSnapshot): void {
    const staminaRow = document.createElement('div');
    staminaRow.className = 'lk-activity-banner is-jade';
    staminaRow.textContent = `Thể lực hiện tại: ${Math.round(snap.stamina)} / 100 · Hãy nấu món nóng hổi để nạp năng lượng.`;
    this.bodyEl.appendChild(staminaRow);

    const grid = document.createElement('div');
    grid.className = 'lk-activity-grid';

    for (const r of this.data.recipes) {
      const qty = snap.inventoryDishes[r.id] ?? 0;
      const card = document.createElement('div');
      card.className = 'lk-activity-card';

      const head = document.createElement('div');
      head.className = 'lk-card-head';
      const title = document.createElement('div');
      title.className = 'lk-activity-card-title';
      title.textContent = r.nameVi;
      const badge = document.createElement('span');
      badge.className = 'lk-status-pill is-active';
      badge.textContent = `+${r.staminaRestore} thể lực`;
      head.append(title, badge);

      const desc = document.createElement('div');
      desc.className = 'lk-activity-card-desc';
      desc.textContent = `${r.descVi} (Đang có: ${qty} phần)`;

      const actions = document.createElement('div');
      actions.className = 'lk-trade-actions';

      const cookBtn = document.createElement('button');
      cookBtn.type = 'button';
      cookBtn.className = 'lk-btn lk-btn-primary lk-btn-compact';
      cookBtn.textContent = `Nấu · ${r.cost}đ`;
      cookBtn.disabled = snap.coins < r.cost;
      cookBtn.addEventListener('click', () => this.callbacks.onCookRecipe?.(r.id));

      const eatBtn = document.createElement('button');
      eatBtn.type = 'button';
      eatBtn.className = 'lk-btn lk-btn-gold lk-btn-compact';
      eatBtn.textContent = 'Ăn ngay';
      eatBtn.disabled = qty <= 0;
      eatBtn.addEventListener('click', () => this.callbacks.onEatDish?.(r.id));

      actions.append(cookBtn, eatBtn);
      card.append(head, desc, actions);
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
  }

  private renderFortune(snap: GameStateSnapshot): void {
    const wrap = document.createElement('div');
    wrap.className = 'lk-fortune-wrap';

    const cylinder = document.createElement('div');
    cylinder.className = this.fortuneShaking
      ? 'lk-fortune-cylinder is-shaking'
      : 'lk-fortune-cylinder';
    cylinder.setAttribute('aria-hidden', 'true');
    cylinder.innerHTML =
      '<div class="lk-fortune-sticks"><span></span><span></span><span></span><span></span></div><div class="lk-fortune-cup">XĂM</div>';

    const actionRow = document.createElement('div');
    actionRow.className = 'lk-fortune-actions';

    const drawBtn = document.createElement('button');
    drawBtn.type = 'button';
    drawBtn.className = 'lk-btn lk-btn-primary';
    const alreadyDrawn =
      snap.lastFortuneDay !== null && snap.lastFortuneDay === snap.lunarDay && this.fortuneSlip !== null;
    drawBtn.textContent = this.fortuneShaking
      ? 'Đang lắc ống xăm...'
      : alreadyDrawn
        ? 'Xin lại quẻ khác'
        : 'Lắc ống tre xin xăm';
    drawBtn.disabled = this.fortuneShaking;
    drawBtn.addEventListener('click', () => {
      if (this.fortuneShaking) return;
      this.fortuneShaking = true;
      this.render();
      this.fortuneTimer = window.setTimeout(() => {
        this.fortuneTimer = 0;
        this.fortuneShaking = false;
        const slip = this.callbacks.onDrawFortune?.() ?? createDefaultFortune();
        this.fortuneSlip = slip;
        this.render();
      }, 650);
    });
    actionRow.appendChild(drawBtn);
    wrap.append(cylinder, actionRow);

    if (this.fortuneSlip) {
      const s = this.fortuneSlip;
      const tierMeta = FORTUNE_TIER_META[s.tier];
      const slipEl = document.createElement('article');
      slipEl.className = 'lk-fortune-slip';

      const head = document.createElement('div');
      head.className = 'lk-fortune-slip-head';
      const num = document.createElement('span');
      num.className = 'lk-fortune-num';
      num.textContent = `Quẻ số ${s.number}`;
      const tier = document.createElement('span');
      tier.className = `lk-fortune-tier ${tierMeta.cls}`;
      tier.textContent = tierMeta.label;
      head.append(num, tier);

      const title = document.createElement('h3');
      title.className = 'lk-fortune-title';
      title.textContent = s.titleVi;

      const verse = document.createElement('pre');
      verse.className = 'lk-fortune-verse';
      verse.textContent = s.verseVi;

      const meaning = document.createElement('p');
      meaning.className = 'lk-fortune-meaning';
      meaning.textContent = s.meaningVi;

      const effect = document.createElement('div');
      effect.className = 'lk-fortune-effect';
      const coinPart =
        s.coinDelta > 0
          ? `Lộc đầu ngày: +${s.coinDelta} đồng`
          : s.coinDelta < 0
            ? `Cúng dường cầu an: ${s.coinDelta} đồng`
            : 'Tâm an lành, giữ nguyên túi tiền';
      const luckPart =
        s.luckBonus > 0
          ? ` · Vận may +${Math.round(s.luckBonus * 100)}%`
          : s.luckBonus < 0
            ? ` · Cẩn trọng ${Math.round(s.luckBonus * 100)}%`
            : '';
      effect.textContent = `${coinPart}${luckPart}`;

      slipEl.append(head, title, verse, meaning, effect);
      wrap.appendChild(slipEl);
    }

    this.bodyEl.appendChild(wrap);
  }

  private renderDice(snap: GameStateSnapshot): void {
    const wrap = document.createElement('div');
    wrap.className = 'lk-dice-wrap';

    const betRow = document.createElement('div');
    betRow.className = 'lk-bet-row';
    const betLabel = document.createElement('span');
    betLabel.textContent = 'Mức cược:';
    betRow.appendChild(betLabel);
    for (const amount of [10, 20, 30]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        this.diceBet === amount ? 'lk-btn lk-btn-gold lk-btn-compact is-selected' : 'lk-btn lk-btn-compact';
      btn.textContent = `${amount} đồng`;
      btn.disabled = this.diceRolling || snap.coins < amount;
      btn.addEventListener('click', () => {
        this.diceBet = amount;
        this.render();
      });
      betRow.appendChild(btn);
    }

    const diceTray = document.createElement('div');
    diceTray.className = this.diceRolling ? 'lk-dice-tray is-rolling' : 'lk-dice-tray';
    for (const val of this.diceValues) {
      const die = document.createElement('div');
      die.className = 'lk-die-face';
      die.textContent = DICE_PIPS[Math.max(0, Math.min(5, val - 1))];
      die.setAttribute('aria-label', `Xí ngầu ${val}`);
      diceTray.appendChild(die);
    }

    const rollBtn = document.createElement('button');
    rollBtn.type = 'button';
    rollBtn.className = 'lk-btn lk-btn-primary';
    rollBtn.textContent = this.diceRolling ? 'Đang lắc xí ngầu...' : `Gieo xí ngầu (${this.diceBet}đ)`;
    rollBtn.disabled = this.diceRolling || snap.coins < this.diceBet;
    rollBtn.addEventListener('click', () => {
      if (this.diceRolling || snap.coins < this.diceBet) return;
      this.diceRolling = true;
      this.diceResult = null;
      this.render();
      this.diceTimer = window.setTimeout(() => {
        this.diceTimer = 0;
        this.diceRolling = false;
        const result = this.callbacks.onPlayDice?.(this.diceBet) ?? this.localDiceRoll(this.diceBet);
        this.diceValues = result.dice;
        this.diceResult = result;
        this.render();
      }, 620);
    });

    wrap.append(betRow, diceTray, rollBtn);

    if (this.diceResult) {
      const resBox = document.createElement('div');
      resBox.className = this.diceResult.win
        ? 'lk-activity-result is-win'
        : 'lk-activity-result';
      const deltaStr = this.diceResult.delta >= 0 ? `+${this.diceResult.delta}đ` : `${this.diceResult.delta}đ`;
      resBox.textContent = `Tổng ${this.diceResult.total} · ${this.diceResult.messageVi} (${deltaStr})`;
      wrap.appendChild(resBox);
    }

    this.bodyEl.appendChild(wrap);
  }

  private localDiceRoll(bet: number): DiceRollResult {
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const d3 = 1 + Math.floor(Math.random() * 6);
    const total = d1 + d2 + d3;
    const win = total >= 11;
    return {
      dice: [d1, d2, d3],
      total,
      win,
      delta: win ? bet : -bet,
      messageVi: win ? 'Trúng lớn! Quán trọ chúc mừng lữ khách.' : 'Chưa may lần này, thử lại nhé!',
    };
  }

  private renderSwing(): void {
    const wrap = document.createElement('div');
    wrap.className = 'lk-swing-wrap';

    const desc = document.createElement('p');
    desc.className = 'lk-card-desc';
    desc.style.textAlign = 'center';
    desc.textContent = 'Canh nhịp đu bay qua đỉnh vàng ở giữa để nhận thưởng ngày hội!';

    const track = document.createElement('div');
    track.className = 'lk-swing-track';

    const zone = document.createElement('div');
    zone.className = 'lk-swing-gold-zone';
    const needle = document.createElement('div');
    needle.className = 'lk-swing-needle';
    needle.style.left = `${this.swingPos * 100}%`;
    this.swingNeedleEl = needle;
    track.append(zone, needle);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lk-btn lk-btn-primary';
    btn.textContent = this.swingRunning ? 'Dừng nhịp! (Space)' : 'Đánh đu lượt mới';
    btn.addEventListener('click', () => {
      if (this.swingRunning) {
        this.finishSwingAttempt();
      } else {
        this.swingResult = null;
        this.swingRunning = true;
        this.swingLastTs = performance.now();
        this.render();
        this.startSwingLoop();
      }
    });

    wrap.append(desc, track, btn);

    if (this.swingResult) {
      const resBox = document.createElement('div');
      resBox.className =
        this.swingResult.reward > 0 ? 'lk-activity-result is-win' : 'lk-activity-result';
      resBox.textContent = `Điểm ${this.swingResult.score}/100 · ${this.swingResult.messageVi} (+${this.swingResult.reward}đ)`;
      wrap.appendChild(resBox);
    }

    this.bodyEl.appendChild(wrap);
  }

  private startSwingLoop(): void {
    if (this.swingRaf) cancelAnimationFrame(this.swingRaf);
    const tick = (now: number) => {
      if (!this.openState || !this.swingRunning || this.activeKind !== 'swing') return;
      const dt = Math.min(0.05, Math.max(0, (now - this.swingLastTs) * 0.001));
      this.swingLastTs = now;
      this.swingPos += this.swingDir * dt * 1.15;
      if (this.swingPos >= 1) {
        this.swingPos = 1;
        this.swingDir = -1;
      } else if (this.swingPos <= 0) {
        this.swingPos = 0;
        this.swingDir = 1;
      }
      if (this.swingNeedleEl) {
        this.swingNeedleEl.style.left = `${this.swingPos * 100}%`;
      }
      this.swingRaf = requestAnimationFrame(tick);
    };
    this.swingRaf = requestAnimationFrame(tick);
  }

  private finishSwingAttempt(): void {
    if (!this.swingRunning) return;
    this.swingRunning = false;
    if (this.swingRaf) {
      cancelAnimationFrame(this.swingRaf);
      this.swingRaf = 0;
    }
    const dist = Math.abs(this.swingPos - 0.5);
    const fallbackScore = Math.max(0, Math.round((1 - dist * 2) * 100));
    const fallbackReward = fallbackScore >= 85 ? 25 : fallbackScore >= 60 ? 12 : 5;
    this.swingResult = this.callbacks.onFinishSwing?.(this.swingPos) ?? {
      score: fallbackScore,
      reward: fallbackReward,
      messageVi:
        fallbackScore >= 85
          ? 'Tuyệt đỉnh! Cả hội làng reo hò khen ngợi!'
          : fallbackScore >= 60
            ? 'Nhịp đu đẹp mắt!'
            : 'Khởi động nhẹ nhàng, thử lại để chạm đỉnh vàng.',
    };
    this.render();
  }

  private renderLanternWish(snap: GameStateSnapshot): void {
    const wrap = document.createElement('div');
    wrap.className = 'lk-wish-wrap';

    const form = document.createElement('form');
    form.className = 'lk-wish-form';

    const label = document.createElement('label');
    label.htmlFor = 'lk-wish-input';
    label.className = 'lk-wish-label';
    label.textContent = 'Lời ước nguyện gửi theo dòng sông:';

    const input = document.createElement('input');
    input.id = 'lk-wish-input';
    input.type = 'text';
    input.className = 'lk-wish-input';
    input.maxLength = 60;
    input.placeholder = 'Ví dụ: Chúc gia đình luôn bình an, mùa màng tươi tốt...';
    input.value = this.wishDraft;
    input.addEventListener('input', () => {
      this.wishDraft = input.value;
    });

    const btn = document.createElement('button');
    btn.type = 'submit';
    btn.className = 'lk-btn lk-btn-primary';
    btn.textContent = 'Thả đèn hoa đăng';

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.wishDraft.trim() || 'Cầu bình an trên dải đất Thiên Lý';
      this.callbacks.onLaunchLanternWish?.(text);
      this.wishDraft = '';
      this.wishJustSent = true;
      input.value = '';
      this.render();
    });

    form.append(label, input, btn);
    wrap.appendChild(form);

    if (this.wishJustSent) {
      const banner = document.createElement('div');
      banner.className = 'lk-activity-result is-win';
      banner.textContent = 'Chiếc đèn hoa đăng mang lời chúc của bạn đã trôi dịu dàng trên mặt nước!';
      wrap.appendChild(banner);
    }

    if (snap.wishesLaunched.length > 0) {
      const hist = document.createElement('div');
      hist.className = 'lk-wish-history';
      const hTitle = document.createElement('h3');
      hTitle.className = 'lk-section-title';
      hTitle.textContent = `Đèn đã thả (${snap.wishesLaunched.length})`;
      hist.appendChild(hTitle);
      const list = document.createElement('div');
      list.className = 'lk-wish-list';
      for (const w of [...snap.wishesLaunched].reverse().slice(0, 5)) {
        const chip = document.createElement('div');
        chip.className = 'lk-wish-chip';
        chip.textContent = `“${w.text}”`;
        list.appendChild(chip);
      }
      hist.appendChild(list);
      wrap.appendChild(hist);
    }

    this.bodyEl.appendChild(wrap);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.openState) return;
    if (this.activeKind === 'swing' && (e.key === ' ' || e.code === 'Space')) {
      const active = document.activeElement;
      if (active instanceof HTMLButtonElement) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.swingRunning) {
        this.finishSwingAttempt();
      }
    }
  };

  dispose(): void {
    this.stopTimers();
    this.root.removeEventListener('keydown', this.handleKeyDown);
  }
}
