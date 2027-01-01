import type {
  CaDaoEntry,
  FortuneSlip,
  GearId,
  LandmarkId,
  RecipeId,
  RegionalMusicStyle,
  RegionZone,
  TradeGoodId,
  VehicleMode,
} from '../types';

export interface TradeGoodDef {
  id: TradeGoodId;
  nameVi: string;
  originRegion: RegionZone;
  originLandmark: LandmarkId;
  basePrice: number;
  sellMultipliers: Record<RegionZone, number>;
  descriptionVi: string;
}

export interface RecipeDef {
  id: RecipeId;
  nameVi: string;
  costCoins: number;
  staminaRestore: number;
  descriptionVi: string;
  shareBonusVi: string;
}

export interface GearItemDef {
  id: GearId;
  nameVi: string;
  price: number;
  descriptionVi: string;
}

export interface MusicTrackInfo {
  id: RegionalMusicStyle;
  nameVi: string;
  regionLabelVi: string;
  descriptionVi: string;
}

export const VEHICLE_PRICES: Readonly<Record<VehicleMode, number>> = {
  foot: 0,
  sampan: 0,
  horse: 120,
  ox_cart: 180,
  sailboat: 220,
};

export const VEHICLE_LABELS_VI: Readonly<Record<VehicleMode, string>> = {
  foot: 'Đi bộ',
  sampan: 'Thuyền tam bản',
  horse: 'Ngựa trạm',
  ox_cart: 'Xe bò kéo',
  sailboat: 'Thuyền buồm gỗ',
};

/**
 * 8 authentic Vietnamese regional specialties for cross-region trading.
 * Buy low at the origin region, sell high in distant regions!
 */
export const TRADE_GOODS: readonly TradeGoodDef[] = [
  {
    id: 'gom_bat_trang',
    nameVi: 'Gốm men lam Bát Tràng',
    originRegion: 'north',
    originLandmark: 'lang_gom_bat_trang',
    basePrice: 36,
    sellMultipliers: { north: 0.9, mountain: 1.25, central: 1.45, south: 1.7 },
    descriptionVi: 'Bình gốm men lam nung củi tinh xảo từ bờ Bắc sông Hồng.',
  },
  {
    id: 'lua_van_phuc',
    nameVi: 'Lụa tơ tằm Vạn Phúc',
    originRegion: 'north',
    originLandmark: 'lang_an_yen',
    basePrice: 48,
    sellMultipliers: { north: 0.9, mountain: 1.2, central: 1.5, south: 1.65 },
    descriptionVi: 'Dải lụa dệt tay óng ánh, mềm mát nổi tiếng kinh kỳ.',
  },
  {
    id: 'tra_thai_nguyen',
    nameVi: 'Trà móc câu Thái Nguyên',
    originRegion: 'north',
    originLandmark: 'cho_phien',
    basePrice: 32,
    sellMultipliers: { north: 0.9, mountain: 1.15, central: 1.4, south: 1.65 },
    descriptionVi: 'Búp trà xanh hái sớm ướp hương cốm non, nước xanh mật ong.',
  },
  {
    id: 'tram_huong',
    nameVi: 'Trầm hương xứ Quảng',
    originRegion: 'central',
    originLandmark: 'thuong_cang_hoi_an',
    basePrice: 64,
    sellMultipliers: { north: 1.65, mountain: 1.45, central: 0.9, south: 1.35 },
    descriptionVi: 'Gỗ trầm quý tỏa hương ấm áp, được khách thương cảng săn đón.',
  },
  {
    id: 'nuoc_mam',
    nameVi: 'Nước mắm nhĩ Phú Quốc',
    originRegion: 'south',
    originLandmark: 'cho_noi_mien_tay',
    basePrice: 28,
    sellMultipliers: { north: 1.7, mountain: 1.55, central: 1.35, south: 0.9 },
    descriptionVi: 'Mắm cá cơm ủ thùng gỗ nâu sánh, thơm đậm vị biển phương Nam.',
  },
  {
    id: 'duong_phen',
    nameVi: 'Đường phèn Quảng Ngãi',
    originRegion: 'central',
    originLandmark: 'thuong_cang_hoi_an',
    basePrice: 24,
    sellMultipliers: { north: 1.55, mountain: 1.4, central: 0.9, south: 1.3 },
    descriptionVi: 'Tinh thể đường phèn trong vắt, nấu chè hạt sen thanh mát tuyệt hảo.',
  },
  {
    id: 'vai_thieu',
    nameVi: 'Vải thiều chín rộ',
    originRegion: 'north',
    originLandmark: 'cho_phien',
    basePrice: 26,
    sellMultipliers: { north: 0.9, mountain: 1.25, central: 1.5, south: 1.75 },
    descriptionVi: 'Chùm vải vỏ đỏ mọng nước ngọt thanh mang theo hương nắng Bắc Bộ.',
  },
  {
    id: 'thao_duoc_quy',
    nameVi: 'Thảo dược núi cao',
    originRegion: 'mountain',
    originLandmark: 'mieu_co_suong_mu',
    basePrice: 54,
    sellMultipliers: { north: 1.35, mountain: 0.9, central: 1.5, south: 1.72 },
    descriptionVi: 'Rễ thuốc quý hái giữa rừng trúc mù sương và đỉnh đèo mây.',
  },
];

/**
 * 5 cozy Vietnamese dishes that restore stamina and can be shared with NPCs.
 */
export const RECIPES: readonly RecipeDef[] = [
  {
    id: 'com_nam',
    nameVi: 'Cơm nắm muối vừng',
    costCoins: 10,
    staminaRestore: 35,
    descriptionVi: 'Gạo nếp nương nắm chặt tay chấm muối vừng rang thơm bùi.',
    shareBonusVi: 'Món quê giản dị khiến dân làng cười ấm áp (+12 xu).',
  },
  {
    id: 'com_lam',
    nameVi: 'Cơm lam ống trúc',
    costCoins: 18,
    staminaRestore: 55,
    descriptionVi: 'Nếp thơm nướng trong ống tre non trên bếp than hồng.',
    shareBonusVi: 'Hương tre núi rừng gợi nhớ tuổi thơ (+20 xu).',
  },
  {
    id: 'ca_kho_to',
    nameVi: 'Cá kho tộ tiêu xanh',
    costCoins: 26,
    staminaRestore: 75,
    descriptionVi: 'Cá sông kho niêu đất đậm đà nước mắm nhĩ, rắc hành lá.',
    shareBonusVi: 'Nồi cá thơm lừng làm quán trọ rộn tiếng khen (+28 xu).',
  },
  {
    id: 'che_hat_sen',
    nameVi: 'Chè hạt sen long nhãn',
    costCoins: 20,
    staminaRestore: 60,
    descriptionVi: 'Hạt sen hầm đường phèn thanh dịu, giải tỏa mệt mỏi đường xa.',
    shareBonusVi: 'Vị ngọt thanh mát mang lại lời chúc bình an (+24 xu).',
  },
  {
    id: 'nuoc_voi',
    nameVi: 'Ấm nước vối đá mát',
    costCoins: 8,
    staminaRestore: 30,
    descriptionVi: 'Lá vối hãm nóng dịu cổ, thơm mùi nắng đồng bằng.',
    shareBonusVi: 'Chén nước nghĩa tình kết nối lữ khách bốn phương (+10 xu).',
  },
];

/**
 * 4 meaningful explorer gear upgrades.
 */
export const GEAR_ITEMS: readonly GearItemDef[] = [
  {
    id: 'ao_toi',
    nameVi: 'Áo tơi lá cọ',
    price: 90,
    descriptionVi: 'Che mưa gió bền bỉ, giữ ấm và giảm hao thể lực khi đi trong mưa bão.',
  },
  {
    id: 'den_long_lon',
    nameVi: 'Đèn lồng giấy dó cỡ lớn',
    price: 110,
    descriptionVi: 'Ánh đèn lồng rộng và ấm hơn, soi sáng lối đi ban đêm và sương mù.',
  },
  {
    id: 'ong_tre',
    nameVi: 'Ống tre đựng nước đi đường',
    price: 80,
    descriptionVi: 'Tiết kiệm thể lực khi chạy bộ, leo đồi và bơi qua sông rộng.',
  },
  {
    id: 'the_bai',
    nameVi: 'Thẻ bài thương nhân Thiên Lý',
    price: 150,
    descriptionVi: 'Giảm giá mua và tăng giá bán đặc sản thêm 12% tại mọi sạp chợ.',
  },
];

/**
 * 12 poetic Vietnamese Xin Xăm fortune slips across 4 tiers.
 */
export const FORTUNE_SLIPS: readonly FortuneSlip[] = [
  {
    id: 'xam_01',
    number: 1,
    titleVi: 'Nhật Xuất Đông Sơn',
    tier: 'dai_cat',
    verseVi: 'Mây quang nắng rạng đỉnh non cao,\nMột bước đường xa vạn lối chào.',
    meaningVi: 'Đại cát! Mọi chuyến đi và giao thương hôm nay đều hanh thông thuận lợi.',
    coinDelta: 45,
    luckBonus: 0.15,
  },
  {
    id: 'xam_02',
    number: 2,
    titleVi: 'Liên Hoa Nở Sớm',
    tier: 'dai_cat',
    verseVi: 'Gió đưa hương ngát khắp đầm sen,\nTâm sáng lòng an phúc tự đến.',
    meaningVi: 'Đại cát! Quý nhân tương trợ, mua may bán đắt vượt mong đợi.',
    coinDelta: 40,
    luckBonus: 0.12,
  },
  {
    id: 'xam_03',
    number: 3,
    titleVi: 'Thuận Buồm Xuôi Gió',
    tier: 'dai_cat',
    verseVi: 'Cánh buồm no gió vượt khơi xa,\nBến cũ đèn treo rộn khúc ca.',
    meaningVi: 'Đại cát! Đường thủy lẫn đường bộ đều suôn sẻ, lộc đến bất ngờ.',
    coinDelta: 35,
    luckBonus: 0.1,
  },
  {
    id: 'xam_04',
    number: 4,
    titleVi: 'Trúc Xanh Đón Gió',
    tier: 'thuong_cat',
    verseVi: 'Rừng trúc nghiêng mình đón sớm mai,\nBền tâm giữ trí chẳng phai phai.',
    meaningVi: 'Thượng cát! Kiên nhẫn sẽ gặp điều lành, lợi nhẹ khi buôn xa.',
    coinDelta: 22,
    luckBonus: 0.08,
  },
  {
    id: 'xam_05',
    number: 5,
    titleVi: 'Trăng Soi Bến Vắng',
    tier: 'thuong_cat',
    verseVi: 'Sông êm in bóng mảnh trăng ngà,\nKhách lạ ghé thuyền ấm tách trà.',
    meaningVi: 'Thượng cát! Duyên lành gặp gỡ bạn hiền phương xa.',
    coinDelta: 18,
    luckBonus: 0.06,
  },
  {
    id: 'xam_06',
    number: 6,
    titleVi: 'Mùa Vàng Trĩu Hạt',
    tier: 'thuong_cat',
    verseVi: 'Đồi lúa nghiêng bông rực nắng chiều,\nCông người gieo hạt chẳng bao nhiêu.',
    meaningVi: 'Thượng cát! Nỗ lực khám phá sẽ được đền đáp xứng đáng.',
    coinDelta: 25,
    luckBonus: 0.08,
  },
  {
    id: 'xam_07',
    number: 7,
    titleVi: 'Bếp Hồng Đêm Mưa',
    tier: 'binh_an',
    verseVi: 'Ngoài hiên mưa rả rích đêm thâu,\nBếp lửa ấm lòng bớt âu sầu.',
    meaningVi: 'Bình an! Hôm nay hợp nghỉ ngơi, nấu ăn và trò chuyện cùng dân làng.',
    coinDelta: 10,
    luckBonus: 0.03,
  },
  {
    id: 'xam_08',
    number: 8,
    titleVi: 'Chuông Chùa Ngân Xa',
    tier: 'binh_an',
    verseVi: 'Một tiếng chuông ngân giữa núi mây,\nBuông lơi phiền muộn nhẹ như bay.',
    meaningVi: 'Bình an! Tâm tĩnh thì cảnh an, chậm rãi mà bước tiếp.',
    coinDelta: 5,
    luckBonus: 0.02,
  },
  {
    id: 'xam_09',
    number: 9,
    titleVi: 'Cầu Đá Rêu Xanh',
    tier: 'binh_an',
    verseVi: 'Trăm năm cầu cũ vẫn bền gan,\nNước chảy dưới vòm đón nắng sang.',
    meaningVi: 'Bình an! Giữ vững nhịp bước quen thuộc, không nên vội vàng.',
    coinDelta: 8,
    luckBonus: 0.02,
  },
  {
    id: 'xam_10',
    number: 10,
    titleVi: 'Sương Dày Lối Núi',
    tier: 'tieu_hung',
    verseVi: 'Sương mù giăng lối trước sườn đèo,\nBước chậm giữ đèn chớ vội leo.',
    meaningVi: 'Tiểu hung! Hôm nay dễ hao chút lộ phí, cẩn trọng khi gieo bầu cua.',
    coinDelta: -10,
    luckBonus: -0.04,
  },
  {
    id: 'xam_11',
    number: 11,
    titleVi: 'Nước Lên Bờ Bãi',
    tier: 'tieu_hung',
    verseVi: 'Con nước dâng cao ngập bến đò,\nLữ khách dừng chân chớ vội lo.',
    meaningVi: 'Tiểu hung! Trời đổi gió, hãy mang áo tơi và chờ thời điểm thuận.',
    coinDelta: -8,
    luckBonus: -0.03,
  },
  {
    id: 'xam_12',
    number: 12,
    titleVi: 'Lá Rụng Cuối Thu',
    tier: 'tieu_hung',
    verseVi: 'Gió lạnh lay cành lá rụng rơi,\nĐợi xuân về lại thắm góc trời.',
    meaningVi: 'Tiểu hung! Thử thách nhỏ thoáng qua, giữ lòng hiền rồi mai sẽ nắng.',
    coinDelta: -5,
    luckBonus: -0.02,
  },
];

/**
 * 16 beloved Vietnamese ca dao / tục ngữ across all 4 regions.
 */
export const CA_DAO_LIST: readonly CaDaoEntry[] = [
  // Miền Bắc (4)
  {
    id: 'cd_bac_1',
    region: 'north',
    titleVi: 'Trúc Xinh Đầu Đình',
    linesVi: 'Trúc xinh trúc mọc đầu đình,\nEm xinh em đứng một mình cũng xinh.',
  },
  {
    id: 'cd_bac_2',
    region: 'north',
    titleVi: 'Gió Đưa Cành Trúc',
    linesVi: 'Gió đưa cành trúc la đà,\nTiếng chuông Trấn Vũ, canh gà Thọ Xương.',
  },
  {
    id: 'cd_bac_3',
    region: 'north',
    titleVi: 'Qua Cầu Ngả Nón',
    linesVi: 'Qua cầu ngả nón trông cầu,\nCầu bao nhiêu nhịp dạ sầu bấy nhiêu.',
  },
  {
    id: 'cd_bac_4',
    region: 'north',
    titleVi: 'Gốm Men Làng Xưa',
    linesVi: 'Ước gì anh lấy được nàng,\nĐể anh mua gạch Bát Tràng về xây.',
  },
  // Miền Trung (4)
  {
    id: 'cd_trung_1',
    region: 'central',
    titleVi: 'Đường Vô Xứ Huế',
    linesVi: 'Đường vô xứ Huế quanh quanh,\nNon xanh nước biếc như tranh họa đồ.',
  },
  {
    id: 'cd_trung_2',
    region: 'central',
    titleVi: 'Đèn Cù Phố Hội',
    linesVi: 'Hội An phố cổ đêm rằm,\nĐèn hoa rọi bóng trăng nằm dưới sông.',
  },
  {
    id: 'cd_trung_3',
    region: 'central',
    titleVi: 'Chiều Đèo Hải Vân',
    linesVi: 'Chiều chiều mây phủ Hải Vân,\nChim kêu ghềnh đá ngẫm thân thêm buồn.',
  },
  {
    id: 'cd_trung_4',
    region: 'central',
    titleVi: 'Tháp Cổ Chăm Pa',
    linesVi: 'Gạch nung trăm tuổi rêu xanh,\nChuông chiều vọng mãi bên thành cổ xưa.',
  },
  // Miền Nam (4)
  {
    id: 'cd_nam_1',
    region: 'south',
    titleVi: 'Chợ Nổi Sông Quê',
    linesVi: 'Cần Thơ gạo trắng nước trong,\nAi đi đến đó lòng không muốn về.',
  },
  {
    id: 'cd_nam_2',
    region: 'south',
    titleVi: 'Gió Đưa Bông Súng',
    linesVi: 'Bông điên điển nở vàng đồng,\nThương người xuôi ngược mênh mông sông dài.',
  },
  {
    id: 'cd_nam_3',
    region: 'south',
    titleVi: 'Rặng Dừa Nhà Lá',
    linesVi: 'Nghe tiếng đờn ca dưới mái dừa,\nSóng vỗ êm đềm buổi nắng trưa.',
  },
  {
    id: 'cd_nam_4',
    region: 'south',
    titleVi: 'Cánh Buồm Biển Ngọc',
    linesVi: 'Thuận buồm vượt sóng khơi xa,\nBiển xanh soi bóng quê nhà thân thương.',
  },
  // Miền Núi (4)
  {
    id: 'cd_nui_1',
    region: 'mountain',
    titleVi: 'Sương Mù Non Cao',
    linesVi: 'Trên trời mây trắng như bông,\nỞ dưới cánh đồng bông trắng như mây.',
  },
  {
    id: 'cd_nui_2',
    region: 'mountain',
    titleVi: 'Tiếng Sáo Bản Xa',
    linesVi: 'Đường lên non thẳm sương bay,\nNghe trong gió thoảng tiếng chày bản xa.',
  },
  {
    id: 'cd_nui_3',
    region: 'mountain',
    titleVi: 'Suối Bạc Khe Đá',
    linesVi: 'Thác reo trắng xóa sườn non,\nĐá mòn nước chảy tấm lòng vẫn trong.',
  },
  {
    id: 'cd_nui_4',
    region: 'mountain',
    titleVi: 'Mùa Vàng Ruộng Bậc',
    linesVi: 'Ai ơi bưng bát cơm đầy,\nDẻo thơm một hạt đắng cay muôn phần.',
  },
];

/**
 * Info labels for the 4 regional music styles + 'auto'.
 */
export const MUSIC_TRACKS: readonly MusicTrackInfo[] = [
  {
    id: 'auto',
    nameVi: 'Tự động theo vùng miền',
    regionLabelVi: 'Toàn quốc',
    descriptionVi: 'Tự chuyển giai điệu khi bạn đặt chân qua Bắc, Trung, Nam và núi cao.',
  },
  {
    id: 'dan_tranh_bac',
    nameVi: 'Đàn tranh Bắc Bộ',
    regionLabelVi: 'Miền Bắc',
    descriptionVi: 'Thanh âm trong trẻo, ngân vang bên giếng làng, cầu đá và chợ phiên.',
  },
  {
    id: 'sao_truc_nui',
    nameVi: 'Sáo trúc non cao',
    regionLabelVi: 'Miền Núi',
    descriptionVi: 'Hơi sáo bảng lảng giữa rừng trúc sương, đỉnh chùa cổ và đèo mây.',
  },
  {
    id: 'dan_nguyet_hue',
    nameVi: 'Đàn nguyệt cố đô',
    regionLabelVi: 'Miền Trung',
    descriptionVi: 'Âm hưởng trầm sâu, tao nhã nơi nhà rường, Sông Hương và phố cổ.',
  },
  {
    id: 'don_ca_nam',
    nameVi: 'Đờn ca sông nước',
    regionLabelVi: 'Miền Nam',
    descriptionVi: 'Giai điệu phóng khoáng, dịu ngọt trên chợ nổi, xóm dừa và vịnh biển.',
  },
];

// Lookup maps and helpers
export const TRADE_GOOD_MAP: Readonly<Record<TradeGoodId, TradeGoodDef>> = TRADE_GOODS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<TradeGoodId, TradeGoodDef>,
);

export const RECIPE_MAP: Readonly<Record<RecipeId, RecipeDef>> = RECIPES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<RecipeId, RecipeDef>,
);

export const GEAR_MAP: Readonly<Record<GearId, GearItemDef>> = GEAR_ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GearId, GearItemDef>,
);

export function getTradeGoodById(id: TradeGoodId): TradeGoodDef {
  return TRADE_GOOD_MAP[id];
}

export function getRecipeById(id: RecipeId): RecipeDef {
  return RECIPE_MAP[id];
}

export function getGearById(id: GearId): GearItemDef {
  return GEAR_MAP[id];
}

export function getFortuneSlipById(id: string): FortuneSlip | undefined {
  return FORTUNE_SLIPS.find((s) => s.id === id);
}

export function getCaDaoById(id: string): CaDaoEntry | undefined {
  return CA_DAO_LIST.find((c) => c.id === id);
}
