import type {
  BauCuaFace,
  CaDaoEntry,
  FortuneSlip,
  GearId,
  IngredientId,
  LandmarkId,
  RecipeId,
  RegionalMusicStyle,
  RegionZone,
  StoryNpcId,
  TradeGoodId,
  VehicleMode,
} from '../types';

export interface BauCuaFaceMeta {
  id: BauCuaFace;
  labelVi: string;
  emoji: string;
}

export const BAU_CUA_FACES: readonly BauCuaFaceMeta[] = [
  { id: 'bau', labelVi: 'Bầu', emoji: '🍐' },
  { id: 'cua', labelVi: 'Cua', emoji: '🦀' },
  { id: 'tom', labelVi: 'Tôm', emoji: '🦐' },
  { id: 'ca', labelVi: 'Cá', emoji: '🐟' },
  { id: 'ga', labelVi: 'Gà', emoji: '🐓' },
  { id: 'nai', labelVi: 'Nai', emoji: '🦌' },
];

export const INGREDIENT_LABELS_VI: Readonly<Record<IngredientId, string>> = {
  hoa_sen: 'Hoa sen',
  thao_duoc: 'Thảo dược',
  chuong_gio: 'Chuông gió',
  go_khac: 'Gỗ khắc',
  ca: 'Cá sông tươi',
  duong_phen: 'Đường phèn',
  nuoc_mam: 'Nước mắm nhĩ',
  tra_thai_nguyen: 'Trà Thái Nguyên',
};

export interface RareMarketItemDef {
  id: string;
  nameVi: string;
  price: number;
  descriptionVi: string;
}

export const RARE_MARKET_ITEMS: readonly RareMarketItemDef[] = [
  {
    id: 'cong_thuc_bi_truyen',
    nameVi: 'Bí kíp nấu Chè Sen Cung Đình',
    price: 140,
    descriptionVi:
      'Cuốn sổ tay cũ chép bí quyết hầm hạt sen thanh ngọt của ngự thiện cố đô. Tặng kèm nguyên liệu quý & mở thêm lời đồn buôn xa.',
  },
  {
    id: 'den_long_ngoc',
    nameVi: 'Đèn Lồng Ngọc Cố Đô',
    price: 180,
    descriptionVi:
      'Chiếc đèn lồng khảm men ngọc bích tỏa ánh sáng dịu ấm, chỉ xuất hiện vào ngày Chợ Phiên hoặc đêm Rằm.',
  },
];

export const RARE_MARKET_ITEM_MAP: Readonly<Record<string, RareMarketItemDef>> =
  RARE_MARKET_ITEMS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<string, RareMarketItemDef>,
  );

export function getRareMarketItemById(id: string): RareMarketItemDef | undefined {
  return RARE_MARKET_ITEM_MAP[id];
}

export interface NpcSecretStoryDef {
  titleVi: string;
  textVi: string;
  caDaoId: string;
}

/**
 * 14 distinct, warm, heartfelt Vietnamese secret stories unlocked when reaching
 * Affinity Tier 3 ("Thân thiết", >= 66) with each named story NPC.
 */
export const NPC_SECRET_STORIES: Readonly<Record<StoryNpcId, NpcSecretStoryDef>> = {
  bac_nam: {
    titleVi: 'Chiếc ấm sành năm nào',
    textVi:
      'Bác Năm từng là người lái đò vượt sông mùa lũ hồi trẻ. Chiếc ấm trà đất sành nứt nhẹ trên bàn là của người bạn cũ tặng trước khi vào Nam lập nghiệp — ngày nào bác cũng giữ ấm một chén trà sen, lặng lẽ mong có người mang tin xưa quay về.',
    caDaoId: 'cd_bac_2',
  },
  co_may: {
    titleVi: 'Dải lụa màu nắng cuối thu',
    textVi:
      'Mỗi mùa thu Cô Mây đều dệt riêng một dải lụa màu vàng nhạt cất vào hòm gỗ mít. Đó là màu áo mẹ cô mặc trong chiều tiễn con học nghề dệt. Cô bảo: "Có những màu chẳng bao giờ phai, chỉ cần mình còn nghe tiếng khung cửi."',
    caDaoId: 'cd_bac_1',
  },
  chu_ba: {
    titleVi: 'Chiếc đèn cá chép đầu tiên',
    textVi:
      'Hồi mới lên nghề mộc, Chú Ba từng mất suốt ba đêm để vót nan trúc làm chiếc đèn cá chép đầu tiên cho em gái nhỏ. Sau này em lấy chồng xa, chú vẫn giữ khuôn trúc cũ treo nơi xà nhà để mỗi mùa Trung Thu lại thắp lên một ngọn nến nhớ thương.',
    caDaoId: 'cd_bac_3',
  },
  be_lua: {
    titleVi: 'Điều ước giấu trong chong chóng',
    textVi:
      'Bé Lúa thì thầm rằng em luôn đếm đủ một trăm vòng chong chóng mỗi chiều trước khi về nhà. Em tin gió từ Đồi Lúa Vàng sẽ mang điều ước "bà nội hết đau chân và cả làng lúc nào cũng vui" bay thật cao qua đỉnh mây.',
    caDaoId: 'cd_nui_4',
  },
  ong_hai: {
    titleVi: 'Bức thư chưa gửi bên mũi đò',
    textVi:
      'Dưới ván sàn Bến Đò Chiều, Ông Hai giấu một mảnh gỗ khắc tên con tàu cũ của cha mình. Bao năm qua ông vẫn thắp đèn muộn hơn mọi người nửa canh giờ — không chỉ dẫn lối khách lạ, mà vì sợ nếu có chiếc đò lạc đường thì vẫn thấy quê nhà còn sáng.',
    caDaoId: 'cd_bac_3',
  },
  ba_tu: {
    titleVi: 'Gốc trúc bên am cũ',
    textVi:
      'Bà Tư chưa bao giờ kể rằng gốc trúc lớn nhất sau am thuốc được trồng từ ngày thầy thuốc cũ của bà qua đời. Mỗi khi trời trở gió, bà lại hái một nắm lá non nấu ấm nước ấm cho cả xóm, như cách ông từng sưởi ấm đôi bàn tay lạnh của cô học trò năm xưa.',
    caDaoId: 'cd_nui_1',
  },
  tieu_su: {
    titleVi: 'Tiếng chuông nhớ mẹ',
    textVi:
      'Tiểu Sư Tịnh Tâm mồ côi từ bé và lớn lên dưới tiếng Đại Hồng Chung của Chùa Cổ Đỉnh Mây. Chú tiểu thú nhận mỗi chiều thỉnh chuông, ngoài lời cầu bình an cho non sông, chú luôn ngân thêm một nhịp thật nhẹ để gửi theo mây lời chào mẹ.',
    caDaoId: 'cd_nui_2',
  },
  minh_khoi: {
    titleVi: 'Trang giấy trắng cuối cuộn họa',
    textVi:
      'Trong cuộn giấy dó của Minh Khôi có hàng chục bức tranh danh thắng, nhưng trang cuối cùng vẫn bỏ trống. Anh cười hiền bảo trang ấy dành để vẽ ánh đèn hiên nhà nơi anh dừng chân mãi mãi — vì người vẽ đường xa đôi khi cũng nhớ một mái ngói quen.',
    caDaoId: 'cd_trung_3',
  },
  co_dao: {
    titleVi: 'Chiếc bình men lam lỗi nhịp',
    textVi:
      'Sau quầy gốm có một chiếc bình men lam hơi méo và loang màu mà Cô Đào không bao giờ chịu bán. Đó là chiếc bình đầu tay của cha cô trước khi rời lò gốm. Cô nói: "Đồ hoàn hảo thì ai cũng chuộng, nhưng vết méo ấy mới giữ trọn hơi ấm bàn tay cha."',
    caDaoId: 'cd_bac_4',
  },
  cu_do: {
    titleVi: 'Câu thơ bị mưa nhòe',
    textVi:
      'Trên trang đầu tập thơ riêng, Cụ Đồ Thanh chép dở một bài thơ tặng người tri kỷ năm đôi mươi. Hơn năm mươi năm trôi qua, chữ mực đã nhòe đi vì những mùa mưa xuân, nhưng cụ vẫn ngồi dưới gốc đào mỉm cười vì nhớ từng dấu phẩy như vừa mới viết.',
    caDaoId: 'cd_trung_1',
  },
  ong_dia: {
    titleVi: 'Nguồn gốc đàn đom đóm miếu cổ',
    textVi:
      'Ông Địa hạ giọng kể rằng xưa kia có một người tiều phu lạc giữa rừng sương đúng đêm ba mươi. Ngọn đèn dầu cạn dần nhưng hàng trăm chú đom đóm đã tụ lại thành vệt sáng dẫn ông về tới miếu. Từ đó, Ông Địa luôn dặn người qua đường giữ một ngọn lửa hiền trong tim.',
    caDaoId: 'cd_nui_3',
  },
  ba_chu_tro: {
    titleVi: 'Ngọn đèn hiên không bao giờ tắt',
    textVi:
      'Bà Chủ Trọ mở Quán Trọ Đêm Mưa sau một lần chồng bà đi buôn gặp cơn bão lớn và được một mái hiên xa lạ cưu mang qua đêm. Bà thề suốt đời không bao giờ tắt đèn trước khi dứt hạt mưa — để bất kỳ lữ khách nào lỡ bước cũng thấy còn một nơi chờ mình.',
    caDaoId: 'cd_trung_2',
  },
  thuong_nhan_ha: {
    titleVi: 'Tấm bản đồ vẽ bằng trí nhớ',
    textVi:
      'Bên trong hòm gỗ trầm, Thương Nhân Hạ cất tấm bản đồ vẽ nét run run từ ba mươi năm trước — đánh dấu không phải mỏ bạc hay kho hàng, mà là những giếng nước ngọt, quán trà miễn phí và mái đình từng che nắng cho ông thời tay trắng.',
    caDaoId: 'cd_trung_4',
  },
  tram_truong: {
    titleVi: 'Bức thư gửi muộn mười năm',
    textVi:
      'Trạm Trưởng Minh vẫn giữ trong tủ khóa một bức thư chưa có người nhận, tìm thấy bên bờ sông mùa nước nổi nhiều năm trước. Ông chọn làm người giữ Trạm Dịch Nam Bộ suốt đời vì tin rằng mỗi bức thư được trao tận tay là một nỗi nhớ được trở về nhà.',
    caDaoId: 'cd_nam_1',
  },
};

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
  ingredients: Partial<Record<IngredientId, number>>;
  staminaRestore: number;
  buffDurationSec: number;
  buffLabelVi: string;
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
 * 5 cozy Vietnamese dishes crafted from real gathered/traded ingredients (plus rice coin cost).
 * Sharing with NPCs builds heartfelt Affinity across 3 tiers (no flat coin selling).
 */
export const RECIPES: readonly RecipeDef[] = [
  {
    id: 'com_nam',
    nameVi: 'Cơm nắm muối vừng',
    costCoins: 8,
    ingredients: {},
    staminaRestore: 35,
    buffDurationSec: 75,
    buffLabelVi: 'Bền sức cơm nắm',
    descriptionVi: 'Gạo nếp nương nắm chặt tay chấm muối vừng rang thơm bùi (món khởi đầu dễ nấu).',
    shareBonusVi: 'Món quê giản dị tăng tình cảm với dân làng (+12 / +25 hảo cảm nếu hợp khẩu vị).',
  },
  {
    id: 'com_lam',
    nameVi: 'Cơm lam ống trúc',
    costCoins: 10,
    ingredients: { thao_duoc: 1 },
    staminaRestore: 55,
    buffDurationSec: 105,
    buffLabelVi: 'Dẻo bền sơn cước',
    descriptionVi: 'Nếp thơm nướng trong ống tre non ướp lá thảo dược trên bếp than hồng.',
    shareBonusVi: 'Hương tre núi rừng gợi nhớ tuổi thơ (+12 / +25 hảo cảm nếu hợp khẩu vị).',
  },
  {
    id: 'ca_kho_to',
    nameVi: 'Cá kho tộ tiêu xanh',
    costCoins: 0,
    ingredients: { ca: 1, nuoc_mam: 1 },
    staminaRestore: 75,
    buffDurationSec: 150,
    buffLabelVi: 'No ấm đường xa',
    descriptionVi: 'Cá sông tươi kho niêu đất đậm đà nước mắm nhĩ, rắc hành lá tiêu xanh.',
    shareBonusVi: 'Nồi cá thơm lừng kết nối tình làng nghĩa xóm (+12 / +25 hảo cảm nếu hợp khẩu vị).',
  },
  {
    id: 'che_hat_sen',
    nameVi: 'Chè hạt sen long nhãn',
    costCoins: 0,
    ingredients: { hoa_sen: 2, duong_phen: 1 },
    staminaRestore: 60,
    buffDurationSec: 120,
    buffLabelVi: 'Hương sen thanh mát',
    descriptionVi: 'Hạt sen hầm đường phèn thanh dịu, giải tỏa mệt mỏi đường xa.',
    shareBonusVi: 'Vị ngọt thanh mát sưởi ấm lòng người (+12 / +25 hảo cảm nếu hợp khẩu vị).',
  },
  {
    id: 'nuoc_voi',
    nameVi: 'Nước vối trà sen',
    costCoins: 0,
    ingredients: { hoa_sen: 1, tra_thai_nguyen: 1 },
    staminaRestore: 38,
    buffDurationSec: 90,
    buffLabelVi: 'Thanh nhiệt tỉnh táo',
    descriptionVi: 'Lá vối hãm cùng trà Thái Nguyên và hương sen dịu cổ, thơm mùi nắng đồng bằng.',
    shareBonusVi: 'Chén nước nghĩa tình kết nối lữ khách bốn phương (+12 / +25 hảo cảm nếu hợp khẩu vị).',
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
