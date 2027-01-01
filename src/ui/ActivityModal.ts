import {
  ALL_BAU_CUA_FACES,
  type ActivityModalKind,
  type BauCuaFace,
  type FortuneSlip,
  type GameStateSnapshot,
  type GearId,
  type IngredientId,
  type PricedTradeGood,
  type RecipeId,
  type RegionZone,
  type TradeGoodId,
  type VehicleMode,
} from '../types';

// Self-contained catalog interfaces so ui/ compiles cleanly with either culture.ts or PricedTradeGood
export interface TradeGoodInfo {
  id: TradeGoodId;
  nameVi: string;
  originVi?: string;
  originRegion?: RegionZone;
  buyPrice: number;
  sellPrice: number;
  unitVi?: string;
  isRare?: boolean;
  descriptionVi?: string;
}

export interface RareMarketItem {
  id: string;
  nameVi: string;
  effectVi: string;
  price: number;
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
  ingredients?: Partial<Record<IngredientId, number>>;
  buffLabelVi?: string;
}

export interface DiceRollResult {
  dice: [number, number, number];
  total: number;
  win: boolean;
  delta: number;
  messageVi: string;
}

export interface BauCuaResult {
  dice: [BauCuaFace, BauCuaFace, BauCuaFace];
  totalBet: number;
  netDelta: number;
  payoutBreakdown: Array<{ face: BauCuaFace; bet: number; matches: number; delta: number }>;
  messageVi: string;
}

export interface SwingGameResult {
  score: number;
  reward: number;
  messageVi: string;
}

export interface ActivityModalData {
  tradeGoods: Array<TradeGoodInfo | PricedTradeGood>;
  rareItems?: RareMarketItem[];
  gearItems: GearInfo[];
  vehicleUnlocks: VehicleUnlockInfo[];
  recipes: RecipeInfo[];
  fortuneSlip?: FortuneSlip | null;
}

export interface ActivityModalCallbacks {
  onClose: () => void;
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
}

export const INGREDIENT_LABELS_VI: Readonly<Record<IngredientId, string>> = {
  hoa_sen: 'Hoa sen',
  thao_duoc: 'Thảo dược',
  chuong_gio: 'Chuông gió',
  go_khac: 'Gỗ khắc',
  ca: 'Cá sông',
  duong_phen: 'Đường phèn',
  nuoc_mam: 'Nước mắm',
  tra_thai_nguyen: 'Trà Thái Nguyên',
};

export const BAU_CUA_META: ReadonlyArray<{ id: BauCuaFace; labelVi: string; emoji: string }> = [
  { id: 'bau', labelVi: 'Bầu', emoji: '🍐' },
  { id: 'cua', labelVi: 'Cua', emoji: '🦀' },
  { id: 'tom', labelVi: 'Tôm', emoji: '🦐' },
  { id: 'ca', labelVi: 'Cá', emoji: '🐟' },
  { id: 'ga', labelVi: 'Gà', emoji: '🐓' },
  { id: 'nai', labelVi: 'Nai', emoji: '🦌' },
];

const BAU_CUA_MAP = new Map(BAU_CUA_META.map((m) => [m.id, m]));

const REGION_ORIGIN_LABELS: Readonly<Record<RegionZone, string>> = {
  north: 'Bắc Bộ',
  central: 'Miền Trung',
  south: 'Nam Bộ',
  mountain: 'Miền Núi',
};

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

export const DEFAULT_RARE_ITEMS: RareMarketItem[] = [
  {
    id: 'tranh_dong_ho_hiem',
    nameVi: 'Tranh Đông Hồ Cổ Bản',
    effectVi: 'Kỷ vật quý ngày phiên chợ Rằm, tô điểm hành trang du hành',
    price: 75,
  },
  {
    id: 'quat_tram_huong',
    nameVi: 'Quạt Trầm Hương Thủ Công',
    effectVi: 'Thoảng hương gỗ ấm áp, xua tan mỏi mệt nơi đường xa',
    price: 95,
  },
  {
    id: 'chuong_ngoc_co',
    nameVi: 'Chuông Ngọc Bích Sưu Tầm',
    effectVi: 'Âm vang thanh thoát chỉ xuất hiện tại Gian Hàng Hiếm ngày Chợ Phiên',
    price: 120,
  },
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

const DEFAULT_RECIPE_INGREDIENTS: Readonly<Record<RecipeId, Partial<Record<IngredientId, number>>>> = {
  com_nam: {},
  nuoc_voi: {},
  che_hat_sen: { hoa_sen: 2, duong_phen: 1 },
  com_lam: { thao_duoc: 1 },
  ca_kho_to: { ca: 1, nuoc_mam: 1 },
};

export const DEFAULT_RECIPES: RecipeInfo[] = [
  {
    id: 'com_nam',
    nameVi: 'Cơm Nắm Muối Vừng',
    staminaRestore: 30,
    cost: 8,
    descVi: 'Món quê gọn nhẹ, thơm bùi mè rang.',
    ingredients: {},
    buffLabelVi: 'Hồi sức nhanh',
  },
  {
    id: 'nuoc_voi',
    nameVi: 'Nước Vối Ấm',
    staminaRestore: 22,
    cost: 5,
    descVi: 'Giải khát đường xa, thư thái tinh thần.',
    ingredients: {},
    buffLabelVi: 'Dịu cổ đường xa',
  },
  {
    id: 'che_hat_sen',
    nameVi: 'Chè Hạt Sen',
    staminaRestore: 45,
    cost: 16,
    descVi: 'Thanh mát dịu ngọt hương sen mùa hạ.',
    ingredients: { hoa_sen: 2, duong_phen: 1 },
    buffLabelVi: 'Thanh nhiệt bền sức',
  },
  {
    id: 'com_lam',
    nameVi: 'Cơm Lam Ống Nứa',
    staminaRestore: 42,
    cost: 14,
    descVi: 'Nếp nương nướng than, dẻo thơm hương rừng.',
    ingredients: { thao_duoc: 1 },
    buffLabelVi: 'Bền bỉ leo đèo',
  },
  {
    id: 'ca_kho_to',
    nameVi: 'Cá Kho Tộ',
    staminaRestore: 60,
    cost: 22,
    descVi: 'Đậm đà tiêu ớt, ấm bụng ngày mưa.',
    ingredients: { ca: 1, nuoc_mam: 1 },
    buffLabelVi: 'Ấm lòng ngày mưa',
  },
];

const BAU_CUA_TITLE = {
  title: 'Bầu Cua Tôm Cá',
  subtitle: 'Chọn linh vật đặt cược — Thắng = tiền đặt × số mặt trúng trên 3 xúc xắc',
};

const ACTIVITY_TITLES: Record<ActivityModalKind, { title: string; subtitle: string }> = {
  trade: {
    title: 'Chợ Phiên Giao Thương',
    subtitle: 'Mua bán đặc sản ba miền, sắm hành trang và mở khóa phương tiện',
  },
  cook: {
    title: 'Bếp Lửa Nấu Ăn',
    subtitle: 'Nhóm bếp giữ lửa đều tay để nấu món quê thật ngon & hồi phục thể lực',
  },
  fortune: {
    title: 'Xin Xăm Đầu Ngày',
    subtitle: 'Lắc ống tre trước án thờ, đón lời thơ nhắn nhủ cho hành trình',
  },
  dice: BAU_CUA_TITLE,
  bau_cua: BAU_CUA_TITLE,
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

const FIRE_DURATION_SEC = 4.0;
const FIRE_SWEET_MIN = 0.36;
const FIRE_SWEET_MAX = 0.68;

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
    rareItems: DEFAULT_RARE_ITEMS,
    gearItems: DEFAULT_GEAR_ITEMS,
    vehicleUnlocks: DEFAULT_VEHICLE_UNLOCKS,
    recipes: DEFAULT_RECIPES,
    fortuneSlip: null,
  };

  // Fortune state
  private fortuneSlip: FortuneSlip | null = null;
  private fortuneShaking = false;
  private fortuneTimer = 0;

  // Bầu Cua Tôm Cá state
  private chipValue = 10;
  private bauCuaBets: Partial<Record<BauCuaFace, number>> = {};
  private bauCuaDice: [BauCuaFace, BauCuaFace, BauCuaFace] = ['bau', 'cua', 'tom'];
  private bauCuaRolling = false;
  private bauCuaResult: BauCuaResult | null = null;
  private bauCuaTimer = 0;
  private bauCuaAnimInterval = 0;

  // Cooking fire-control minigame state
  private cookingRecipe: RecipeInfo | null = null;
  private fireRunning = false;
  private fireHolding = false;
  private firePos = 0.24;
  private fireElapsed = 0;
  private fireInSweetSec = 0;
  private fireRaf = 0;
  private fireLastTs = 0;
  private fireCursorEl: HTMLElement | null = null;
  private fireTimerFillEl: HTMLElement | null = null;
  private fireStatusEl: HTMLElement | null = null;
  private fireQualityFillEl: HTMLElement | null = null;
  private fireLastResult: { recipeName: string; quality: number; labelVi: string } | null = null;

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
    window.addEventListener('keyup', this.handleGlobalKeyUp);
    window.addEventListener('pointerup', this.handleGlobalPointerUp);
  }

  setData(partial: Partial<ActivityModalData>): void {
    this.data = {
      tradeGoods: partial.tradeGoods ?? this.data.tradeGoods,
      rareItems: partial.rareItems ?? this.data.rareItems ?? DEFAULT_RARE_ITEMS,
      gearItems: partial.gearItems ?? this.data.gearItems,
      vehicleUnlocks: partial.vehicleUnlocks ?? this.data.vehicleUnlocks,
      recipes: partial.recipes ?? this.data.recipes,
      fortuneSlip: partial.fortuneSlip !== undefined ? partial.fortuneSlip : this.data.fortuneSlip,
    };
    if (partial.fortuneSlip !== undefined && partial.fortuneSlip !== null) {
      this.fortuneSlip = partial.fortuneSlip;
    }
    if (this.openState && !this.fireRunning && !this.bauCuaRolling) {
      this.render();
    }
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
    this.bauCuaResult = null;
    this.cookingRecipe = null;
    this.fireLastResult = null;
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
    this.cookingRecipe = null;
    this.swingNeedleEl = null;
    this.fireCursorEl = null;
    this.fireTimerFillEl = null;
    this.fireStatusEl = null;
    this.fireQualityFillEl = null;
    this.root.classList.add('lk-hidden');
  }

  updateSnapshot(snapshot: GameStateSnapshot): void {
    this.lastSnapshot = snapshot;
    this.coinsEl.textContent = `🪙 ${snapshot.coins} đồng`;
    // Avoid clobbering active animations or typing inputs
    if (!this.openState) return;
    if (this.activeKind === 'swing' && this.swingRunning) return;
    if (this.activeKind === 'cook' && this.fireRunning) return;
    if ((this.activeKind === 'dice' || this.activeKind === 'bau_cua') && this.bauCuaRolling) return;
    if (this.activeKind === 'lantern_wish') return;
    this.render();
  }

  private stopTimers(): void {
    if (this.fortuneTimer) {
      window.clearTimeout(this.fortuneTimer);
      this.fortuneTimer = 0;
    }
    if (this.bauCuaTimer) {
      window.clearTimeout(this.bauCuaTimer);
      this.bauCuaTimer = 0;
    }
    if (this.bauCuaAnimInterval) {
      window.clearInterval(this.bauCuaAnimInterval);
      this.bauCuaAnimInterval = 0;
    }
    if (this.fireRaf) {
      cancelAnimationFrame(this.fireRaf);
      this.fireRaf = 0;
    }
    if (this.swingRaf) {
      cancelAnimationFrame(this.swingRaf);
      this.swingRaf = 0;
    }
    this.fortuneShaking = false;
    this.bauCuaRolling = false;
    this.fireRunning = false;
    this.fireHolding = false;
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
    this.fireCursorEl = null;
    this.fireTimerFillEl = null;
    this.fireStatusEl = null;
    this.fireQualityFillEl = null;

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
      case 'bau_cua':
        this.renderBauCua(snap);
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
      if (isMarketDay) parts.push('Ngày chợ phiên hôm nay: giá mua bán đã bao gồm ưu đãi chợ phiên!');
      if (hasCard) parts.push('Thẻ Bài Thương Lữ đang có hiệu lực.');
      banner.textContent = parts.join(' · ');
      this.bodyEl.appendChild(banner);
    }

    // 1. Goods Table — ALWAYS display buyPrice and sellPrice VERBATIM (zero double-multiply!)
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
      const owned =
        'owned' in good && typeof good.owned === 'number'
          ? good.owned
          : (snap.inventoryGoods[good.id] ?? 0);
      const displayBuy = Math.max(1, Math.round(good.buyPrice));
      const displaySell = Math.max(1, Math.round(good.sellPrice));
      const originLabel =
        'originVi' in good && good.originVi
          ? good.originVi
          : good.originRegion
            ? REGION_ORIGIN_LABELS[good.originRegion]
            : '';

      const row = document.createElement('div');
      row.className = good.isRare ? 'lk-trade-row is-rare' : 'lk-trade-row';

      const nameCol = document.createElement('div');
      nameCol.className = 'lk-trade-name';
      const nameStrong = document.createElement('strong');
      nameStrong.textContent = good.nameVi;
      const origin = document.createElement('span');
      origin.textContent = originLabel;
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

    // 1b. Rare Market Day Stall (only shown when merchant is active on market day)
    if (snap.isMarketMerchantActive) {
      const rareSec = document.createElement('section');
      rareSec.className = 'lk-settings-section lk-rare-stall';
      const rTitle = document.createElement('h3');
      rTitle.className = 'lk-section-title';
      const rText = document.createElement('span');
      rText.textContent = 'Gian hàng hiếm (Ngày Chợ Phiên)';
      const rBadge = document.createElement('span');
      rBadge.className = 'lk-status-pill is-ready';
      rBadge.textContent = 'Chỉ mở phiên chợ';
      rTitle.append(rText, rBadge);

      const rGrid = document.createElement('div');
      rGrid.className = 'lk-activity-grid';
      const rareList = this.data.rareItems ?? DEFAULT_RARE_ITEMS;

      for (const item of rareList) {
        const owned = snap.rareItemsBought.includes(item.id);
        const card = document.createElement('div');
        card.className = owned
          ? 'lk-activity-card is-rare-card is-owned'
          : 'lk-activity-card is-rare-card';

        const title = document.createElement('div');
        title.className = 'lk-activity-card-title';
        title.textContent = item.nameVi;

        const desc = document.createElement('div');
        desc.className = 'lk-activity-card-desc';
        desc.textContent = item.effectVi;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = owned
          ? 'lk-btn lk-btn-compact'
          : 'lk-btn lk-btn-gold lk-btn-compact';
        btn.textContent = owned ? 'Đã sưu tầm' : `Mua hiếm · ${item.price}đ`;
        btn.disabled = owned || snap.coins < item.price;
        btn.addEventListener('click', () => {
          this.callbacks.onBuyRareItem?.(item.id, item.price);
        });

        card.append(title, desc, btn);
        rGrid.appendChild(card);
      }

      rareSec.append(rTitle, rGrid);
      this.bodyEl.appendChild(rareSec);
    }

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

  private getRecipeIngredients(r: RecipeInfo): Array<[IngredientId, number]> {
    const map = r.ingredients ?? DEFAULT_RECIPE_INGREDIENTS[r.id] ?? {};
    return (Object.entries(map) as Array<[IngredientId, number | undefined]>).filter(
      (entry): entry is [IngredientId, number] => typeof entry[1] === 'number' && entry[1] > 0,
    );
  }

  private renderCook(snap: GameStateSnapshot): void {
    // Active Fire-Control Minigame View
    if (this.cookingRecipe && this.fireRunning) {
      this.renderFireControlPanel(this.cookingRecipe);
      return;
    }

    const staminaRow = document.createElement('div');
    staminaRow.className = 'lk-activity-banner is-jade';
    const buffNote = snap.staminaBuff
      ? ` · Đang có hiệu ứng: ${snap.staminaBuff.labelVi} (${Math.ceil(snap.staminaBuff.remainingSec)}s)`
      : '';
    staminaRow.textContent = `Thể lực hiện tại: ${Math.round(snap.stamina)} / 100${buffNote}`;
    this.bodyEl.appendChild(staminaRow);

    if (this.fireLastResult) {
      const resBanner = document.createElement('div');
      resBanner.className =
        this.fireLastResult.quality >= 0.95
          ? 'lk-activity-result is-win'
          : 'lk-activity-result';
      resBanner.style.marginBottom = '12px';
      resBanner.textContent = `${this.fireLastResult.recipeName}: ${this.fireLastResult.labelVi} (Chất lượng lửa: ${this.fireLastResult.quality.toFixed(2)}×)`;
      this.bodyEl.appendChild(resBanner);
    }

    const grid = document.createElement('div');
    grid.className = 'lk-activity-grid';

    for (const r of this.data.recipes) {
      const qty = snap.inventoryDishes[r.id] ?? 0;
      const reqs = this.getRecipeIngredients(r);
      const missingIngredients = reqs.filter(
        ([ingId, need]) => (snap.inventoryIngredients[ingId] ?? 0) < need,
      );
      const canAfford = snap.coins >= r.cost;
      const hasIngredients = missingIngredients.length === 0;
      const canCook = canAfford && hasIngredients;

      const card = document.createElement('div');
      card.className = canCook ? 'lk-activity-card' : 'lk-activity-card is-missing-req';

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

      // Ingredient requirements vs owned pills
      const ingWrap = document.createElement('div');
      ingWrap.className = 'lk-ing-req-list';
      if (reqs.length === 0) {
        const chip = document.createElement('span');
        chip.className = 'lk-ing-pill is-ok';
        chip.textContent = 'Nguyên liệu cơ bản (đủ)';
        ingWrap.appendChild(chip);
      } else {
        for (const [ingId, need] of reqs) {
          const owned = snap.inventoryIngredients[ingId] ?? 0;
          const ok = owned >= need;
          const chip = document.createElement('span');
          chip.className = ok ? 'lk-ing-pill is-ok' : 'lk-ing-pill is-missing';
          chip.textContent = `${owned}/${need} ${INGREDIENT_LABELS_VI[ingId] ?? ingId}`;
          ingWrap.appendChild(chip);
        }
      }

      const actions = document.createElement('div');
      actions.className = 'lk-trade-actions';

      const cookBtn = document.createElement('button');
      cookBtn.type = 'button';
      cookBtn.className = 'lk-btn lk-btn-primary lk-btn-compact';
      cookBtn.textContent = !hasIngredients
        ? 'Thiếu nguyên liệu'
        : `Nhóm bếp · ${r.cost}đ`;
      cookBtn.disabled = !canCook;
      if (!hasIngredients) {
        cookBtn.title = `Thiếu: ${missingIngredients
          .map(([id, need]) => `${snap.inventoryIngredients[id] ?? 0}/${need} ${INGREDIENT_LABELS_VI[id]}`)
          .join(', ')}`;
      } else if (!canAfford) {
        cookBtn.title = `Cần ${r.cost} đồng để nhóm bếp`;
      }
      cookBtn.addEventListener('click', () => this.startFireMinigame(r));

      const eatBtn = document.createElement('button');
      eatBtn.type = 'button';
      eatBtn.className = 'lk-btn lk-btn-gold lk-btn-compact';
      eatBtn.textContent = 'Ăn ngay';
      eatBtn.disabled = qty <= 0;
      eatBtn.addEventListener('click', () => this.callbacks.onEatDish?.(r.id));

      actions.append(cookBtn, eatBtn);
      card.append(head, desc, ingWrap, actions);
      grid.appendChild(card);
    }

    this.bodyEl.appendChild(grid);
  }

  private renderFireControlPanel(recipe: RecipeInfo): void {
    const wrap = document.createElement('div');
    wrap.className = 'lk-fire-wrap';

    const heading = document.createElement('h3');
    heading.className = 'lk-fortune-title';
    heading.textContent = `Đang nhóm bếp nấu: ${recipe.nameVi}`;

    const hint = document.createElement('p');
    hint.className = 'lk-card-desc';
    hint.style.textAlign = 'center';
    hint.textContent =
      'Giữ phím Space hoặc nhấn giữ nút "Quạt lửa" để giữ ngọn lửa trong vùng hổ phách ấm (4 giây)!';

    const timerTrack = document.createElement('div');
    timerTrack.className = 'lk-fire-timer-track';
    const timerFill = document.createElement('div');
    timerFill.className = 'lk-fire-timer-fill';
    timerFill.style.width = '100%';
    this.fireTimerFillEl = timerFill;
    timerTrack.appendChild(timerFill);

    const bar = document.createElement('div');
    bar.className = 'lk-fire-track';
    bar.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.fireHolding = true;
    });

    const sweet = document.createElement('div');
    sweet.className = 'lk-fire-sweet-zone';
    sweet.style.left = `${FIRE_SWEET_MIN * 100}%`;
    sweet.style.width = `${(FIRE_SWEET_MAX - FIRE_SWEET_MIN) * 100}%`;

    const cursor = document.createElement('div');
    cursor.className = 'lk-fire-cursor';
    cursor.style.left = `${this.firePos * 100}%`;
    cursor.textContent = '🔥';
    this.fireCursorEl = cursor;

    bar.append(sweet, cursor);

    const qRow = document.createElement('div');
    qRow.className = 'lk-fire-quality-row';
    const qLbl = document.createElement('span');
    qLbl.textContent = 'Độ chín đều:';
    const qTrack = document.createElement('div');
    qTrack.className = 'lk-progress-track';
    const qFill = document.createElement('div');
    qFill.className = 'lk-progress-fill';
    qFill.style.width = '0%';
    this.fireQualityFillEl = qFill;
    qTrack.appendChild(qFill);
    qRow.append(qLbl, qTrack);

    const status = document.createElement('div');
    status.className = 'lk-fire-status';
    status.textContent = 'Lửa nhỏ — giữ nút để thổi bùng!';
    this.fireStatusEl = status;

    const btnRow = document.createElement('div');
    btnRow.className = 'lk-fire-actions';

    const fanBtn = document.createElement('button');
    fanBtn.type = 'button';
    fanBtn.className = 'lk-btn lk-btn-primary lk-fire-hold-btn';
    fanBtn.textContent = '🔥 Giữ để quạt lửa (Space)';
    fanBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.fireHolding = true;
      fanBtn.classList.add('is-holding');
    });
    fanBtn.addEventListener('pointerup', () => {
      this.fireHolding = false;
      fanBtn.classList.remove('is-holding');
    });
    fanBtn.addEventListener('pointerleave', () => {
      this.fireHolding = false;
      fanBtn.classList.remove('is-holding');
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'lk-btn lk-btn-compact';
    cancelBtn.textContent = 'Hủy';
    cancelBtn.addEventListener('click', () => {
      this.fireRunning = false;
      this.fireHolding = false;
      if (this.fireRaf) {
        cancelAnimationFrame(this.fireRaf);
        this.fireRaf = 0;
      }
      this.cookingRecipe = null;
      this.render();
    });

    btnRow.append(fanBtn, cancelBtn);
    wrap.append(heading, hint, timerTrack, bar, qRow, status, btnRow);
    this.bodyEl.appendChild(wrap);
  }

  private startFireMinigame(recipe: RecipeInfo): void {
    if (this.fireRunning) return;
    this.cookingRecipe = recipe;
    this.fireRunning = true;
    this.fireHolding = false;
    this.firePos = 0.28;
    this.fireElapsed = 0;
    this.fireInSweetSec = 0;
    this.fireLastTs = performance.now();
    this.render();

    const tick = (now: number) => {
      if (!this.openState || !this.fireRunning || this.activeKind !== 'cook') return;
      const dt = Math.min(0.05, Math.max(0, (now - this.fireLastTs) * 0.001));
      this.fireLastTs = now;
      this.fireElapsed += dt;

      // Gentle breathing drift + player hold lift
      const flicker = Math.sin(this.fireElapsed * 7.2) * 0.08;
      const vel = this.fireHolding ? 0.62 : -0.44;
      this.firePos = Math.max(0.04, Math.min(0.96, this.firePos + (vel + flicker) * dt));

      const inSweet = this.firePos >= FIRE_SWEET_MIN && this.firePos <= FIRE_SWEET_MAX;
      if (inSweet) this.fireInSweetSec += dt;

      if (this.fireCursorEl) {
        this.fireCursorEl.style.left = `${this.firePos * 100}%`;
        this.fireCursorEl.classList.toggle('is-sweet', inSweet);
        this.fireCursorEl.classList.toggle('is-hot', this.firePos > FIRE_SWEET_MAX);
      }
      if (this.fireTimerFillEl) {
        const remPct = Math.max(0, (1 - this.fireElapsed / FIRE_DURATION_SEC) * 100);
        this.fireTimerFillEl.style.width = `${remPct.toFixed(1)}%`;
      }
      if (this.fireQualityFillEl) {
        const ratio = Math.min(1, this.fireInSweetSec / Math.max(0.1, this.fireElapsed));
        this.fireQualityFillEl.style.width = `${(ratio * 100).toFixed(0)}%`;
      }
      if (this.fireStatusEl) {
        if (inSweet) {
          this.fireStatusEl.textContent = 'Lửa ấm vừa đẹp — giữ vững nhịp này!';
          this.fireStatusEl.className = 'lk-fire-status is-sweet';
        } else if (this.firePos > FIRE_SWEET_MAX) {
          this.fireStatusEl.textContent = 'Lửa hơi bùng — thả tay ra một chút!';
          this.fireStatusEl.className = 'lk-fire-status is-hot';
        } else {
          this.fireStatusEl.textContent = 'Lửa nhỏ dần — nhấn giữ quạt lửa!';
          this.fireStatusEl.className = 'lk-fire-status';
        }
      }

      if (this.fireElapsed >= FIRE_DURATION_SEC) {
        this.finishFireMinigame();
        return;
      }
      this.fireRaf = requestAnimationFrame(tick);
    };
    this.fireRaf = requestAnimationFrame(tick);
  }

  private finishFireMinigame(): void {
    const recipe = this.cookingRecipe;
    this.fireRunning = false;
    this.fireHolding = false;
    if (this.fireRaf) {
      cancelAnimationFrame(this.fireRaf);
      this.fireRaf = 0;
    }
    this.cookingRecipe = null;
    if (!recipe) {
      this.render();
      return;
    }

    const ratio = Math.max(0, Math.min(1, this.fireInSweetSec / FIRE_DURATION_SEC));
    // Map ratio [0..1] -> fireQuality [0.4..1.25]
    const fireQuality = Number((0.4 + ratio * 0.85).toFixed(2));
    const labelVi =
      fireQuality >= 1.05
        ? 'Tuyệt hảo! Thơm lừng nức mũi!'
        : fireQuality >= 0.8
          ? 'Chín vừa vặn, ấm lòng!'
          : 'Hơi thiếu đều lửa, vẫn ngon lành!';

    this.fireLastResult = { recipeName: recipe.nameVi, quality: fireQuality, labelVi };
    this.callbacks.onCookRecipe?.(recipe.id, fireQuality);
    this.render();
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

  private getTotalBauCuaBet(): number {
    let total = 0;
    for (const face of ALL_BAU_CUA_FACES) {
      total += this.bauCuaBets[face] ?? 0;
    }
    return total;
  }

  private renderBauCua(snap: GameStateSnapshot): void {
    const wrap = document.createElement('div');
    wrap.className = 'lk-baucua-wrap';

    // Chip selector + clear row
    const topRow = document.createElement('div');
    topRow.className = 'lk-bet-row';
    const betLabel = document.createElement('span');
    betLabel.textContent = 'Mức phỉnh:';
    topRow.appendChild(betLabel);

    for (const amount of [10, 20, 50]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        this.chipValue === amount
          ? 'lk-btn lk-btn-gold lk-btn-compact is-selected'
          : 'lk-btn lk-btn-compact';
      btn.textContent = `+${amount}đ`;
      btn.disabled = this.bauCuaRolling;
      btn.addEventListener('click', () => {
        this.chipValue = amount;
        this.render();
      });
      topRow.appendChild(btn);
    }

    const totalBet = this.getTotalBauCuaBet();
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'lk-btn lk-btn-compact';
    clearBtn.textContent = 'Xóa cược';
    clearBtn.disabled = this.bauCuaRolling || totalBet === 0;
    clearBtn.addEventListener('click', () => {
      this.bauCuaBets = {};
      this.bauCuaResult = null;
      this.render();
    });
    topRow.appendChild(clearBtn);

    // 6-face Bầu Cua betting board
    const board = document.createElement('div');
    board.className = 'lk-baucua-board';

    for (const face of BAU_CUA_META) {
      const placed = this.bauCuaBets[face.id] ?? 0;
      const canAdd = !this.bauCuaRolling && totalBet + this.chipValue <= snap.coins;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.face = face.id;
      btn.className = placed > 0 ? 'lk-baucua-cell is-bet' : 'lk-baucua-cell';
      btn.disabled = this.bauCuaRolling;

      const emoji = document.createElement('span');
      emoji.className = 'lk-baucua-emoji';
      emoji.textContent = face.emoji;

      const lbl = document.createElement('strong');
      lbl.className = 'lk-baucua-label';
      lbl.textContent = face.labelVi;

      const chip = document.createElement('span');
      chip.className = placed > 0 ? 'lk-baucua-chip is-active' : 'lk-baucua-chip';
      chip.textContent = placed > 0 ? `Cược ${placed}đ` : `+${this.chipValue}đ`;

      btn.append(emoji, lbl, chip);
      btn.addEventListener('click', () => {
        if (this.bauCuaRolling) return;
        if (!canAdd) return;
        this.bauCuaBets[face.id] = placed + this.chipValue;
        this.render();
      });
      board.appendChild(btn);
    }

    // 3 rolling linh vật dice tray
    const diceTray = document.createElement('div');
    diceTray.className = this.bauCuaRolling ? 'lk-dice-tray is-rolling' : 'lk-dice-tray';
    for (const faceId of this.bauCuaDice) {
      const meta = BAU_CUA_MAP.get(faceId) ?? BAU_CUA_META[0];
      const die = document.createElement('div');
      die.className = 'lk-die-face is-baucua';
      die.setAttribute('aria-label', meta.labelVi);
      const em = document.createElement('span');
      em.className = 'lk-die-emoji';
      em.textContent = meta.emoji;
      const lb = document.createElement('span');
      lb.className = 'lk-die-label';
      lb.textContent = meta.labelVi;
      die.append(em, lb);
      diceTray.appendChild(die);
    }

    const rollBtn = document.createElement('button');
    rollBtn.type = 'button';
    rollBtn.className = 'lk-btn lk-btn-primary';
    rollBtn.textContent = this.bauCuaRolling
      ? 'Đang xóc đĩa bầu cua...'
      : totalBet > 0
        ? `Xóc Bầu Cua (Tổng cược ${totalBet}đ)`
        : 'Chọn ít nhất 1 mặt linh vật để xóc';
    rollBtn.disabled = this.bauCuaRolling || totalBet <= 0 || totalBet > snap.coins;
    rollBtn.addEventListener('click', () => {
      if (this.bauCuaRolling || totalBet <= 0 || totalBet > snap.coins) return;
      this.startBauCuaRoll();
    });

    wrap.append(topRow, board, diceTray, rollBtn);

    if (this.bauCuaResult) {
      const res = this.bauCuaResult;
      const resBox = document.createElement('div');
      resBox.className = res.netDelta > 0 ? 'lk-activity-result is-win' : 'lk-activity-result';
      const deltaStr = res.netDelta >= 0 ? `+${res.netDelta}đ` : `${res.netDelta}đ`;

      const summary = document.createElement('div');
      summary.textContent = `${res.messageVi} (${deltaStr})`;
      resBox.appendChild(summary);

      if (res.payoutBreakdown.length > 0) {
        const list = document.createElement('div');
        list.className = 'lk-baucua-breakdown';
        for (const row of res.payoutBreakdown) {
          const meta = BAU_CUA_MAP.get(row.face);
          const item = document.createElement('span');
          item.className = row.matches > 0 ? 'is-hit' : 'is-miss';
          item.textContent = `${meta?.emoji ?? ''} ${meta?.labelVi ?? row.face} (${row.bet}đ): ${
            row.matches > 0 ? `×${row.matches} (+${row.delta}đ)` : `trượt (${row.delta}đ)`
          }`;
          list.appendChild(item);
        }
        resBox.appendChild(list);
      }

      wrap.appendChild(resBox);
    }

    this.bodyEl.appendChild(wrap);
  }

  private startBauCuaRoll(): void {
    const betsSnapshot: Partial<Record<BauCuaFace, number>> = {};
    for (const face of ALL_BAU_CUA_FACES) {
      const amt = this.bauCuaBets[face] ?? 0;
      if (amt > 0) betsSnapshot[face] = amt;
    }

    this.bauCuaRolling = true;
    this.bauCuaResult = null;
    this.render();

    this.bauCuaAnimInterval = window.setInterval(() => {
      const pick = () => ALL_BAU_CUA_FACES[Math.floor(Math.random() * ALL_BAU_CUA_FACES.length)];
      this.bauCuaDice = [pick(), pick(), pick()];
      const faces = this.bodyEl.querySelectorAll('.lk-die-face.is-baucua');
      faces.forEach((el, idx) => {
        const meta = BAU_CUA_MAP.get(this.bauCuaDice[idx]) ?? BAU_CUA_META[0];
        const em = el.querySelector('.lk-die-emoji');
        const lb = el.querySelector('.lk-die-label');
        if (em) em.textContent = meta.emoji;
        if (lb) lb.textContent = meta.labelVi;
      });
    }, 90);

    this.bauCuaTimer = window.setTimeout(() => {
      if (this.bauCuaAnimInterval) {
        window.clearInterval(this.bauCuaAnimInterval);
        this.bauCuaAnimInterval = 0;
      }
      this.bauCuaTimer = 0;
      this.bauCuaRolling = false;

      const result = this.callbacks.onPlayBauCua
        ? this.callbacks.onPlayBauCua(betsSnapshot)
        : this.evaluateLocalBauCua(betsSnapshot);
      this.bauCuaDice = result.dice;
      this.bauCuaResult = result;
      this.render();
    }, 680);
  }

  private evaluateLocalBauCua(bets: Partial<Record<BauCuaFace, number>>): BauCuaResult {
    const rollOne = () => ALL_BAU_CUA_FACES[Math.floor(Math.random() * ALL_BAU_CUA_FACES.length)];
    const dice: [BauCuaFace, BauCuaFace, BauCuaFace] = [rollOne(), rollOne(), rollOne()];

    let totalBet = 0;
    let netDelta = 0;
    const payoutBreakdown: BauCuaResult['payoutBreakdown'] = [];

    for (const face of ALL_BAU_CUA_FACES) {
      const bet = bets[face] ?? 0;
      if (bet <= 0) continue;
      totalBet += bet;
      const matches = dice.filter((d) => d === face).length;
      const delta = matches > 0 ? bet * matches : -bet;
      netDelta += delta;
      payoutBreakdown.push({ face, bet, matches, delta });
    }

    const diceLabels = dice.map((d) => BAU_CUA_MAP.get(d)?.labelVi ?? d).join(' · ');
    const messageVi =
      netDelta > 0
        ? `Kết quả: [${diceLabels}] — Phát tài hội làng!`
        : netDelta === 0
          ? `Kết quả: [${diceLabels}] — Hòa vốn, thử ván nữa nhé!`
          : `Kết quả: [${diceLabels}] — Chưa may lần này, chọn lại linh vật nhé!`;

    return {
      dice,
      totalBet,
      netDelta,
      payoutBreakdown,
      messageVi,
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
    if (this.activeKind === 'cook' && this.fireRunning && (e.key === ' ' || e.code === 'Space')) {
      e.preventDefault();
      e.stopPropagation();
      this.fireHolding = true;
      return;
    }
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

  private handleGlobalKeyUp = (e: KeyboardEvent): void => {
    if (this.fireRunning && (e.key === ' ' || e.code === 'Space')) {
      this.fireHolding = false;
    }
  };

  private handleGlobalPointerUp = (): void => {
    if (this.fireHolding) {
      this.fireHolding = false;
    }
  };

  dispose(): void {
    this.stopTimers();
    this.root.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleGlobalKeyUp);
    window.removeEventListener('pointerup', this.handleGlobalPointerUp);
  }
}
