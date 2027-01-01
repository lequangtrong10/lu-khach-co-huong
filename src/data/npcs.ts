import type { LandmarkId, NpcDef, NpcId, NpcRole, RecipeId, TradeGoodId } from '../types';
import { getGroundedPos } from '../world/TerrainHeight';

/**
 * 105 living Vietnamese NPCs inhabiting Thiên Lý Việt Nam across ALL 24 landmarks:
 * - 14 Named Story / Folklore NPCs (`isStoryNpc: true`)
 * - 76 Regional Villagers (`isStoryNpc: false`, 3–4 per landmark across all 24 regions)
 * - 15 Inter-Village Travelers (`isTraveler: true`, actively walking ROAD_SPLINES)
 *
 * Opening scene note:
 * `bac_nam` (4.0, -238.5) and `co_may` (-3.0, -237.5) stand ~7.1m apart directly
 * ahead of INITIAL_PLAYER_SPAWN (0, y, -229) facing -Z so players immediately
 * witness a warm autonomous village conversation right after clicking Start.
 */

function pt(x: number, z: number) {
  return getGroundedPos(x, z);
}

const STORY_NPCS: readonly NpcDef[] = [
  // 1. Làng An Yên — Bác Năm (q_tea, q_courier_letter start, q_conquer)
  {
    id: 'bac_nam',
    nameVi: 'Bác Năm',
    titleVi: 'Chủ quán trà',
    role: 'tea_master',
    homeLandmark: 'lang_an_yen',
    regionIndex: 0,
    isStoryNpc: true,
    patrolRadius: 6,
    homePos: pt(4.0, -238.5),
    patrolPoints: [pt(4.0, -238.5), pt(5.5, -242.0), pt(1.5, -241.5), pt(4.5, -236.0)],
    primaryColor: '#5c7c64',
    secondaryColor: '#d9c49e',
    hatStyle: 'khan_dong',
    greetingVi: 'Uống chén trà nóng cho ấm lòng nhé, lữ khách.',
    walkSpeed: 1.05,
    socialAffinity: ['co_may', 'chu_ba', 'ba_tu', 'minh_khoi', 'be_lua', 'co_dao'],
  },
  // 2. Làng An Yên — Cô Mây
  {
    id: 'co_may',
    nameVi: 'Cô Mây',
    titleVi: 'Thợ dệt lụa',
    role: 'weaver',
    homeLandmark: 'lang_an_yen',
    regionIndex: 0,
    isStoryNpc: true,
    patrolRadius: 6,
    homePos: pt(-3.0, -237.5),
    patrolPoints: [pt(-3.0, -237.5), pt(-5.5, -234.5), pt(-2.0, -241.0), pt(-6.5, -238.5)],
    primaryColor: '#c97b84',
    secondaryColor: '#e8c07d',
    hatStyle: 'none',
    greetingVi: 'Nắng hôm nay đẹp lắm, lụa phơi vừa óng sắc.',
    walkSpeed: 1.15,
    socialAffinity: ['bac_nam', 'be_lua', 'ba_tu', 'chu_ba', 'co_dao'],
  },
  // 3. Làng An Yên — Chú Ba (step 1 of q_wharf)
  {
    id: 'chu_ba',
    nameVi: 'Chú Ba',
    titleVi: 'Thợ mộc & đèn lồng',
    role: 'elder',
    homeLandmark: 'lang_an_yen',
    regionIndex: 0,
    isStoryNpc: true,
    patrolRadius: 7,
    homePos: pt(-10.5, -240.5),
    patrolPoints: [pt(-10.5, -240.5), pt(-8.0, -242.5), pt(-12.5, -237.5), pt(-9.0, -236.0)],
    primaryColor: '#7c5339',
    secondaryColor: '#f2b866',
    hatStyle: 'khan_dong',
    greetingVi: 'Gỗ mít khô rồi, đóng thêm mấy chiếc đèn lồng đón chiều.',
    walkSpeed: 1.0,
    socialAffinity: ['be_lua', 'bac_nam', 'ong_hai', 'co_may'],
  },
  // 4. Làng An Yên — Bé Lúa
  {
    id: 'be_lua',
    nameVi: 'Bé Lúa',
    titleVi: 'Đứa trẻ hiếu kỳ',
    role: 'child',
    homeLandmark: 'lang_an_yen',
    regionIndex: 0,
    isStoryNpc: true,
    patrolRadius: 12,
    homePos: pt(-5.0, -225.5),
    patrolPoints: [
      pt(-5.0, -225.5),
      pt(-8.5, -223.5),
      pt(-1.0, -222.0),
      pt(4.5, -224.0),
      pt(-3.5, -228.0),
    ],
    primaryColor: '#e5b94c',
    secondaryColor: '#5fa365',
    hatStyle: 'none',
    greetingVi: 'Chú ơi, gió đồi lúa hôm nay thổi mạnh thích lắm!',
    walkSpeed: 1.6,
    socialAffinity: ['chu_ba', 'co_may', 'minh_khoi', 'bac_nam'],
  },
  // 5. Bến Đò Chiều — Ông Hai (q_wharf)
  {
    id: 'ong_hai',
    nameVi: 'Ông Hai',
    titleVi: 'Người lái đò',
    role: 'boatman',
    homeLandmark: 'ben_do_chieu',
    regionIndex: 3,
    isStoryNpc: true,
    patrolRadius: 10,
    homePos: pt(110.0, -315.0),
    patrolPoints: [
      pt(110.0, -315.0),
      pt(101.0, -315.3),
      pt(92.0, -315.6),
      pt(103.0, -315.2),
      pt(114.5, -314.0),
      pt(115.0, -310.5),
    ],
    primaryColor: '#2d3f5e',
    secondaryColor: '#c9a66b',
    hatStyle: 'non_la',
    greetingVi: 'Nước chiều êm lắm, lữ khách ngồi nghỉ ngắm sông một chút.',
    walkSpeed: 0.95,
    socialAffinity: ['chu_ba', 'minh_khoi', 'bac_nam', 'co_dao'],
  },
  // 6. Rừng Trúc Sương — Bà Tư (q_herbs)
  {
    id: 'ba_tu',
    nameVi: 'Bà Tư',
    titleVi: 'Thầy thuốc',
    role: 'herbalist',
    homeLandmark: 'rung_truc_suong',
    regionIndex: 6,
    isStoryNpc: true,
    patrolRadius: 9,
    homePos: pt(-177.0, -304.0),
    patrolPoints: [
      pt(-177.0, -304.0),
      pt(-173.0, -307.0),
      pt(-181.0, -308.0),
      pt(-182.5, -301.0),
      pt(-174.5, -300.0),
    ],
    primaryColor: '#486b4f',
    secondaryColor: '#b9936c',
    hatStyle: 'non_la',
    greetingVi: 'Sương rừng trúc còn đọng trên lá, hái thuốc lúc này là thơm nhất.',
    walkSpeed: 0.95,
    socialAffinity: ['bac_nam', 'co_may', 'minh_khoi', 'tieu_su', 'ong_dia'],
  },
  // 7. Chùa Cổ Đỉnh Mây — Tiểu Sư Tịnh Tâm (q_bell)
  {
    id: 'tieu_su',
    nameVi: 'Tiểu Sư Tịnh Tâm',
    titleVi: 'Chú tiểu giữ chùa',
    role: 'monk',
    homeLandmark: 'chua_co_dinh_may',
    regionIndex: 9,
    isStoryNpc: true,
    patrolRadius: 8,
    homePos: pt(191.5, -98.0),
    patrolPoints: [
      pt(191.5, -98.0),
      pt(195.5, -95.5),
      pt(186.5, -96.5),
      pt(189.0, -101.0),
    ],
    primaryColor: '#cf7d2b',
    secondaryColor: '#7a4924',
    hatStyle: 'monk_shaved',
    greetingVi: 'A di đà Phật, thí chủ lên núi có mỏi chân không?',
    walkSpeed: 1.0,
    socialAffinity: ['minh_khoi', 'ba_tu', 'bac_nam', 'cu_do'],
  },
  // 8. Cầu Đá Rêu — Họa Sĩ Minh Khôi (q_painter)
  {
    id: 'minh_khoi',
    nameVi: 'Minh Khôi',
    titleVi: 'Họa sĩ lữ hành',
    role: 'painter',
    homeLandmark: 'cau_da_reu',
    regionIndex: 2,
    isStoryNpc: true,
    patrolRadius: 12,
    homePos: pt(38.0, -254.0),
    patrolPoints: [
      pt(38.0, -254.0),
      pt(44.0, -255.0),
      pt(62.0, -255.0),
      pt(80.0, -255.0),
      pt(86.0, -253.0),
      pt(62.0, -255.0),
      pt(44.0, -255.0),
    ],
    primaryColor: '#dfd3bc',
    secondaryColor: '#3e5c76',
    hatStyle: 'beret',
    greetingVi: 'Góc trời này ánh sáng dịu quá, tôi vừa phác được một nét ưng ý.',
    walkSpeed: 1.25,
    socialAffinity: ['ong_hai', 'tieu_su', 'be_lua', 'bac_nam', 'co_dao', 'cu_do'],
  },
  // 9. Chợ Phiên Ven Sông — Cô Đào (q_market)
  {
    id: 'co_dao',
    nameVi: 'Cô Đào',
    titleVi: 'Chủ sạp gốm cổ',
    role: 'merchant',
    homeLandmark: 'cho_phien',
    regionIndex: 4,
    isStoryNpc: true,
    patrolRadius: 8,
    homePos: pt(154.0, -193.0),
    patrolPoints: [
      pt(154.0, -193.0),
      pt(152.5, -186.5),
      pt(146.5, -187.5),
      pt(148.5, -195.0),
    ],
    primaryColor: '#b85042',
    secondaryColor: '#f1c27d',
    hatStyle: 'non_la',
    greetingVi: 'Ghé sạp gốm xem chơi đi lữ khách! Chiều nay chợ mở hội trống rộn ràng lắm.',
    walkSpeed: 1.05,
    socialAffinity: ['bac_nam', 'co_may', 'ong_hai', 'minh_khoi', 'thuong_nhan_ha'],
  },
  // 10. Vườn Đào Thư Các — Cụ Đồ Thanh (q_blossom)
  {
    id: 'cu_do',
    nameVi: 'Cụ Đồ Thanh',
    titleVi: 'Học giả vườn đào',
    role: 'scholar',
    homeLandmark: 'vuon_dao',
    regionIndex: 12,
    isStoryNpc: true,
    patrolRadius: 8,
    homePos: pt(-198.0, -14.0),
    patrolPoints: [
      pt(-198.0, -14.0),
      pt(-195.0, -10.5),
      pt(-203.0, -12.0),
      pt(-201.0, -17.0),
    ],
    primaryColor: '#3d4f5f',
    secondaryColor: '#d9cbb3',
    hatStyle: 'khan_dong',
    greetingVi: 'Cánh đào rơi nhẹ bên bia thơ, người có duyên ghé đọc vài câu nhé.',
    walkSpeed: 0.9,
    socialAffinity: ['tieu_su', 'ba_tu', 'minh_khoi', 'co_dao', 'bac_nam'],
  },
  // 11. Miếu Cổ Sương Mù — Ông Địa (NEW! q_mieu_co)
  {
    id: 'ong_dia',
    nameVi: 'Ông Địa',
    titleVi: 'Thần giữ miếu cổ',
    role: 'spirit',
    homeLandmark: 'mieu_co_suong_mu',
    regionIndex: 7,
    isStoryNpc: true,
    patrolRadius: 6,
    homePos: pt(-255.0, -280.5),
    patrolPoints: [
      pt(-255.0, -280.5),
      pt(-255.0, -286.2),
      pt(-252.5, -281.0),
      pt(-257.5, -279.0),
    ],
    primaryColor: '#c74c32',
    secondaryColor: '#f5d061',
    hatStyle: 'khan_dong',
    greetingVi: 'Khà khà! Có khách hiền ghé miếu cổ sương mù. Lại đây hóng gió uống ngụm trà đi cháu!',
    walkSpeed: 0.85,
    socialAffinity: ['ba_tu', 'tieu_su', 'bac_nam'],
  },
  // 12. Quán Trọ Đêm Mưa — Bà Chủ Trọ (NEW! q_courier_letter relay + q_tho_co_cham)
  {
    id: 'ba_chu_tro',
    nameVi: 'Bà Chủ Trọ',
    titleVi: 'Chủ Quán Trọ Đêm Mưa',
    role: 'innkeeper',
    homeLandmark: 'quan_tro_dem_mua',
    regionIndex: 17,
    isStoryNpc: true,
    patrolRadius: 6,
    homePos: pt(-25.0, 155.0),
    patrolPoints: [
      pt(-25.0, 155.0),
      pt(-25.0, 148.5),
      pt(-22.5, 156.5),
      pt(-28.0, 154.0),
    ],
    primaryColor: '#8d5b4c',
    secondaryColor: '#f4c27a',
    hatStyle: 'none',
    greetingVi: 'Ngoài trời sắp đổ mưa rồi, vào Quán Trọ ngồi bên bếp than ăn bát cơm nóng đi lữ khách!',
    walkSpeed: 0.95,
    socialAffinity: ['bac_nam', 'thuong_nhan_ha', 'tram_truong'],
  },
  // 13. Thương Cảng Hội An — Thương Nhân Hạ (NEW! q_cho_noi)
  {
    id: 'thuong_nhan_ha',
    nameVi: 'Thương Nhân Hạ',
    titleVi: 'Chủ thương quán phố Hội',
    role: 'trader',
    homeLandmark: 'thuong_cang_hoi_an',
    regionIndex: 16,
    isStoryNpc: true,
    patrolRadius: 9,
    homePos: pt(204.0, 120.5),
    patrolPoints: [
      pt(204.0, 120.5),
      pt(199.5, 124.0),
      pt(206.0, 126.5),
      pt(207.5, 117.5),
    ],
    primaryColor: '#3a6073',
    secondaryColor: '#f0b86e',
    hatStyle: 'khan_dong',
    greetingVi: 'Đèn lồng phố Hội soi bến thương cảng, ghe từ Nam lên Bắc qua đây lúc nào cũng tấp nập!',
    walkSpeed: 1.05,
    socialAffinity: ['co_dao', 'ba_chu_tro', 'tram_truong'],
  },
  // 14. Trạm Dịch Nam Bộ — Trạm Trưởng Minh (NEW! q_courier_letter end)
  {
    id: 'tram_truong',
    nameVi: 'Trạm Trưởng Minh',
    titleVi: 'Người giữ Trạm Dịch Nam Bộ',
    role: 'courier',
    homeLandmark: 'tram_dich_nam_bo',
    regionIndex: 22,
    isStoryNpc: true,
    patrolRadius: 8,
    homePos: pt(-179.5, 325.5),
    patrolPoints: [
      pt(-179.5, 325.5),
      pt(-175.0, 327.0),
      pt(-183.5, 324.0),
      pt(-179.0, 329.5),
    ],
    primaryColor: '#4c5f41',
    secondaryColor: '#e8c170',
    hatStyle: 'non_la',
    greetingVi: 'Đường thiên lý từ Bắc vào Nam xa lắm, ghé Trạm Dịch nghỉ chân uống nước vối mát nhé!',
    walkSpeed: 1.1,
    socialAffinity: ['ba_chu_tro', 'thuong_nhan_ha', 'bac_nam'],
  },
];

function makeVillager(
  id: string,
  nameVi: string,
  titleVi: string,
  role: NpcRole,
  homeLandmark: LandmarkId,
  regionIndex: number,
  home: [number, number],
  patrolOffsets: Array<[number, number]>,
  primaryColor: string,
  secondaryColor: string,
  hatStyle: NpcDef['hatStyle'],
  greetingVi: string,
  socialAffinity: string[] = [],
  walkSpeed = 0.98,
): NpcDef {
  return {
    id,
    nameVi,
    titleVi,
    role,
    homeLandmark,
    regionIndex,
    isStoryNpc: false,
    patrolRadius: 7,
    homePos: pt(home[0], home[1]),
    patrolPoints: patrolOffsets.map(([x, z]) => pt(x, z)),
    primaryColor,
    secondaryColor,
    hatStyle,
    greetingVi,
    walkSpeed,
    socialAffinity,
  };
}

// ---------------------------------------------------------------------------
// 76 Regional Villagers across ALL 24 Landmarks
// (24 × 3 = 72, plus 4 extra at bustling hubs: lang_an_yen, cho_phien,
//  thuong_cang_hoi_an, cho_noi_mien_tay)
// ---------------------------------------------------------------------------
const REGIONAL_VILLAGERS: readonly NpcDef[] = [
  // 0. Làng An Yên (4 villagers)
  makeVillager('v_lang_tuan', 'Anh Tuấn', 'Người gánh nước', 'villager', 'lang_an_yen', 0,
    [-1.5, -249.0], [[-1.5, -249.0], [2.5, -249.5], [1.5, -245.5]],
    '#4f6d7a', '#d9c5a0', 'khan_dong', 'Nước giếng cổ làng mình ngọt và mát quanh năm.', ['bac_nam', 'v_lang_hoa'], 1.0),
  makeVillager('v_lang_hoa', 'Bà Hoa', 'Người phơi thóc', 'villager', 'lang_an_yen', 0,
    [7.5, -246.5], [[7.5, -246.5], [9.5, -249.0], [6.0, -244.0]],
    '#8c5a4f', '#e3cfa3', 'non_la', 'Nắng sớm trong vắt, phơi một mẻ thóc vàng thơm lừng.', ['bac_nam', 'v_lang_tuan'], 0.88),
  makeVillager('v_lang_bi', 'Em Bi', 'Cậu bé thả diều', 'child', 'lang_an_yen', 0,
    [2.5, -220.0], [[2.5, -220.0], [6.0, -218.5], [-1.0, -218.0]],
    '#4b9466', '#f2c94c', 'none', 'Em đang chờ gió đồng lên để chạy thả diều giấy nè!', ['be_lua', 'v_lang_lan'], 1.38),
  makeVillager('v_lang_lan', 'Chị Lan', 'Người bán bánh', 'artisan', 'lang_an_yen', 0,
    [15.8, -247.5], [[15.8, -247.5], [17.5, -246.8], [14.8, -246.5]],
    '#9e6b78', '#f0d9b5', 'non_la', 'Vào Quán Trà Bác Năm ngồi nghỉ làm miếng bánh quê ấm bụng đi bạn!', ['co_may', 'bac_nam'], 0.82),

  // 1. Đình Làng Cổ (3 villagers)
  makeVillager('v_dinh_thinh', 'Cụ Thịnh', 'Cụ từ giữ đình', 'elder', 'dinh_lang_co', 1,
    [-55.0, -264.5], [[-55.0, -264.5], [-52.0, -265.0], [-58.0, -265.5]],
    '#5e4b3c', '#d9c49e', 'khan_dong', 'Trong đình có ống xăm cầu an, rảnh ghé xin một quẻ đầu năm nhé.', ['v_dinh_cuc'], 0.84),
  makeVillager('v_dinh_cuc', 'Chị Cúc', 'Người chơi đánh đu', 'villager', 'dinh_lang_co', 1,
    [-47.5, -263.5], [[-47.5, -263.5], [-49.5, -261.0], [-45.5, -265.0]],
    '#c76b74', '#f2d492', 'non_la', 'Lại cây đu sân đình thử nhịp canh đúng giữa là vút cao thích lắm!', ['v_dinh_thinh', 'v_dinh_bao'], 1.05),
  makeVillager('v_dinh_bao', 'Bé Bảo', 'Cháu nhỏ xem hội', 'child', 'dinh_lang_co', 1,
    [-60.5, -266.0], [[-60.5, -266.0], [-58.5, -263.0], [-63.0, -263.5]],
    '#4d908e', '#f9c74f', 'none', 'Hôm nào có hội Tết sân đình đông vui rộn ràng lắm ạ!', ['v_dinh_cuc'], 1.32),

  // 2. Cầu Đá Rêu (3 villagers)
  makeVillager('v_cau_phong', 'Chú Phong', 'Người câu cá sông', 'fisher', 'cau_da_reu', 2,
    [39.0, -246.5], [[39.0, -246.5], [36.0, -247.5], [41.0, -243.5]],
    '#3e5c6b', '#c7a872', 'non_la', 'Ngồi dưới bóng cầu đá rêu thả câu nghe nước chảy êm lắm.', ['minh_khoi', 'v_cau_hanh'], 0.9),
  makeVillager('v_cau_hanh', 'Cô Hạnh', 'Người hái sen', 'villager', 'cau_da_reu', 2,
    [82.5, -249.5], [[82.5, -249.5], [85.0, -252.0], [80.0, -247.0]],
    '#6b8f71', '#f2b6b6', 'non_la', 'Sen sớm ven cầu nở hồng nhạt, hương thoảng cả đoạn đường.', ['v_cau_tam'], 0.96),
  makeVillager('v_cau_tam', 'Bác Tâm', 'Người qua cầu', 'pilgrim', 'cau_da_reu', 2,
    [81.5, -258.5], [[81.5, -258.5], [84.5, -257.0], [79.0, -260.0]],
    '#6e6256', '#d4be98', 'khan_dong', 'Cây cầu đá này nối đôi bờ Bắc, nhảy qua bờ đá thấp hai bên cũng gọn lắm!', ['v_cau_hanh'], 0.94),

  // 3. Bến Đò Chiều (3 villagers)
  makeVillager('v_ben_sau', 'Chú Sáu', 'Phụ đò bến chiều', 'fisher', 'ben_do_chieu', 3,
    [114.5, -310.5], [[114.5, -310.5], [116.5, -312.0], [112.5, -308.0]],
    '#2f4858', '#d4a373', 'non_la', 'Chiều xuống nước ròng, chèo thuyền tam bản một vòng ngắm hoàng hôn thật êm.', ['ong_hai', 'v_ben_yen'], 1.0),
  makeVillager('v_ben_yen', 'Cô Yến', 'Người đan lưới', 'artisan', 'ben_do_chieu', 3,
    [117.5, -318.0], [[117.5, -318.0], [115.0, -320.0], [119.0, -316.0]],
    '#5e8b7e', '#e9d8a6', 'non_la', 'Vá xong tấm lưới này là vừa kịp bữa cơm chiều bên bến.', ['v_ben_sau', 'v_ben_khoa'], 0.95),
  makeVillager('v_ben_khoa', 'Anh Khoa', 'Người chơi sáo trúc', 'musician', 'ben_do_chieu', 3,
    [113.5, -321.5], [[113.5, -321.5], [110.5, -322.5], [115.5, -322.5]],
    '#6d597a', '#e8d5b7', 'none', 'Thổi khúc sáo chiều trên bến nước, lòng bỗng thấy nhẹ bẫng.', ['v_ben_yen', 'ong_hai'], 0.92),

  // 4. Chợ Phiên Ven Sông (4 villagers)
  makeVillager('v_cho_minh', 'Chú Minh', 'Chủ sạp vải lụa', 'merchant', 'cho_phien', 4,
    [157.0, -187.5], [[157.0, -187.5], [156.5, -182.0], [152.0, -183.5]],
    '#3b6e8c', '#f2cc8f', 'khan_dong', 'Ngày phiên mùng 1, 6, 11, 15, 21, 26 giá mua giảm hẳn đấy!', ['co_dao', 'v_cho_ha'], 0.98),
  makeVillager('v_cho_ha', 'Cô Hà', 'Người bán vải thiều', 'merchant', 'cho_phien', 4,
    [144.5, -193.0], [[144.5, -193.0], [142.5, -190.0], [146.5, -195.5]],
    '#d97757', '#f4e285', 'non_la', 'Vải thiều chín rộ Bắc Bộ mang xuống Nam bán được giá cao lắm!', ['v_cho_minh', 'v_cho_cuong'], 1.02),
  makeVillager('v_cho_cuong', 'Anh Cường', 'Người đánh trống hội', 'musician', 'cho_phien', 4,
    [152.0, -197.0], [[152.0, -197.0], [149.0, -196.0], [154.0, -199.0]],
    '#a44a3f', '#e9c46a', 'khan_dong', 'Lại gần giữa sân chợ đánh thử một tiếng trống hội cho rộn ràng đi bạn!', ['co_dao', 'v_cho_linh'], 1.0),
  makeVillager('v_cho_linh', 'Chị Linh', 'Khách dạo chợ phiên', 'villager', 'cho_phien', 4,
    [143.0, -185.0], [[143.0, -185.0], [146.0, -183.0], [140.0, -187.0]],
    '#527d70', '#f6bd60', 'none', 'Chợ phiên ven sông vui quá mà chẳng hề ồn ào chút nào.', ['v_cho_ha', 'v_cho_cuong'], 1.05),

  // 5. Đồi Lúa Vàng (3 villagers)
  makeVillager('v_lua_hung', 'Anh Hùng', 'Nông dân đồi lúa', 'farmer', 'doi_lua_vang', 5,
    [-139.0, -184.0], [[-139.0, -184.0], [-135.5, -186.5], [-142.0, -182.0]],
    '#6b5b45', '#e5c158', 'non_la', 'Lúa mùa này chắc hạt, đứng trên đồi nhìn sóng lúa mà mê.', ['v_lua_hue', 'v_lua_son'], 0.96),
  makeVillager('v_lua_hue', 'Chị Huệ', 'Người gặt lúa', 'farmer', 'doi_lua_vang', 5,
    [-145.5, -188.5], [[-145.5, -188.5], [-142.0, -191.0], [-148.0, -185.5]],
    '#8e6e53', '#f2d388', 'non_la', 'Gió đồi thổi mát rượi, gặt lúa cả sáng vẫn thấy vui.', ['v_lua_hung'], 0.98),
  makeVillager('v_lua_son', 'Bác Sơn', 'Người giữ chòi lúa', 'elder', 'doi_lua_vang', 5,
    [-136.0, -177.5], [[-136.0, -177.5], [-139.5, -175.0], [-133.5, -175.5]],
    '#5c5248', '#d9b97e', 'khan_dong', 'Ngồi trên đồi nhìn về hướng Nam thấy cả ngọn Đài Vọng Cổ cao vút.', ['v_lua_hung', 'v_lua_hue'], 0.86),

  // 6. Rừng Trúc Sương (3 villagers)
  makeVillager('v_truc_lam', 'Chú Lâm', 'Người đốn trúc', 'artisan', 'rung_truc_suong', 6,
    [-184.0, -301.0], [[-184.0, -301.0], [-180.5, -298.5], [-187.0, -303.0]],
    '#3d5a45', '#c4a876', 'non_la', 'Trúc già trên đồi này dẻo bền, chẻ nan làm ống cơm lam tuyệt lắm.', ['ba_tu', 'v_truc_thao'], 0.95),
  makeVillager('v_truc_thao', 'Cô Thảo', 'Người hái măng rừng', 'herbalist', 'rung_truc_suong', 6,
    [-176.5, -310.5], [[-176.5, -310.5], [-173.5, -312.5], [-179.5, -313.5]],
    '#52796f', '#cad2c5', 'non_la', 'Mưa đêm qua làm măng non đội đất lên nhiều lắm đó.', ['ba_tu', 'v_truc_lam'], 1.0),
  makeVillager('v_truc_tri', 'Anh Trí', 'Lữ khách tìm tĩnh', 'pilgrim', 'rung_truc_suong', 6,
    [-171.5, -303.5], [[-171.5, -303.5], [-169.0, -300.5], [-174.0, -299.5]],
    '#5c6b73', '#dcd2be', 'none', 'Đi sâu về hướng Tây là gặp Miếu Cổ Sương Mù của Ông Địa.', ['v_truc_lam'], 0.92),

  // 7. Miếu Cổ Sương Mù (3 villagers)
  makeVillager('v_mieu_van', 'Bà Vân', 'Người giữ hương đèn', 'elder', 'mieu_co_suong_mu', 7,
    [-251.0, -277.0], [[-251.0, -277.0], [-253.5, -274.5], [-248.5, -279.0]],
    '#5a6d6b', '#d9cbb3', 'non_la', 'Miếu Cổ tuy nhỏ nhưng linh thiêng, bước vào nhớ thắp nén hương cầu an.', ['ong_dia', 'v_mieu_duy'], 0.85),
  makeVillager('v_mieu_duy', 'Anh Duy', 'Người hái thuốc sương', 'herbalist', 'mieu_co_suong_mu', 7,
    [-260.0, -275.5], [[-260.0, -275.5], [-263.0, -278.5], [-257.5, -273.5]],
    '#436154', '#b8c9a9', 'non_la', 'Thảo dược vùng núi này đem xuống Hội An hay miền Nam bán rất được giá!', ['v_mieu_van', 'ba_tu'], 0.98),
  makeVillager('v_mieu_nha', 'Cô Nhã', 'Phật tử vãn cảnh', 'pilgrim', 'mieu_co_suong_mu', 7,
    [-255.0, -287.0], [[-255.0, -287.0], [-253.5, -285.8], [-256.5, -285.8]],
    '#7c8d94', '#efe5d1', 'none', 'Trong miếu có làn khói trầm dịu nhẹ giữa sương mù thật huyền ảo.', ['ong_dia'], 0.78),

  // 8. Thác Bạc Khe Đá (3 villagers)
  makeVillager('v_thac_hai', 'Anh Hải', 'Lữ khách ngắm thác', 'pilgrim', 'thac_bac', 8,
    [-276.0, -172.0], [[-276.0, -172.0], [-273.0, -170.0], [-277.5, -175.5]],
    '#2b6cb0', '#bee3f8', 'beret', 'Hơi nước từ Thác Bạc phả ra mát rượi cả buổi trưa nắng.', ['v_thac_thu', 'v_thac_toan'], 1.0),
  makeVillager('v_thac_thu', 'Chị Thu', 'Thi sĩ khe đá', 'scholar', 'thac_bac', 8,
    [-279.0, -178.0], [[-279.0, -178.0], [-275.5, -179.5], [-281.0, -175.0]],
    '#6b8e9b', '#f7ede2', 'none', 'Dải nước trắng xóa như lụa trời thả xuống mặt hồ xanh ngọc.', ['v_thac_hai', 'cu_do'], 0.9),
  makeVillager('v_thac_toan', 'Bác Toàn', 'Người kể chuyện suối', 'elder', 'thac_bac', 8,
    [-271.5, -162.0], [[-271.5, -162.0], [-269.0, -164.5], [-274.5, -164.0]],
    '#4f5d57', '#c8d5b9', 'khan_dong', 'Phiến Đá Nguyện Ước ngay mép hồ ngọc nghe được cả lời thì thầm.', ['v_thac_hai'], 0.85),

  // 9. Chùa Cổ Đỉnh Mây (3 villagers)
  makeVillager('v_chua_an', 'Sư Huynh An', 'Tăng nhân tụng kinh', 'monk_novice', 'chua_co_dinh_may', 9,
    [190.0, -108.5], [[190.0, -108.5], [188.0, -107.0], [192.0, -107.0]],
    '#b86f2c', '#6b4226', 'monk_shaved', 'Mời thí chủ bước vào chính điện thắp hương trầm và xin quẻ bình an.', ['tieu_su'], 0.72),
  makeVillager('v_chua_binh', 'Cô Bình', 'Phật tử hành hương', 'pilgrim', 'chua_co_dinh_may', 9,
    [184.5, -92.0], [[184.5, -92.0], [181.5, -95.0], [187.0, -90.5]],
    '#7a7d8a', '#e2d9c8', 'none', 'Leo tới sân chùa thấy biển mây trôi ngang mắt, bao mệt mỏi tan hết.', ['v_chua_duc'], 0.9),
  makeVillager('v_chua_duc', 'Bác Đức', 'Người quét sân chùa', 'elder', 'chua_co_dinh_may', 9,
    [197.0, -92.0], [[197.0, -92.0], [199.5, -94.0], [195.0, -90.0]],
    '#5e5347', '#c9b79c', 'khan_dong', 'Lá rụng rơi xuống sân đá lại quét sạch, lòng cũng nhẹ đi từng chút.', ['tieu_su', 'v_chua_binh'], 0.84),

  // 10. Đài Vọng Cổ (3 villagers)
  makeVillager('v_dai_kinh', 'Thầy Kính', 'Người ngắm sao', 'scholar', 'dai_vong_co', 10,
    [-61.5, -51.5], [[-61.5, -51.5], [-59.0, -49.0], [-64.5, -52.5]],
    '#344966', '#e4d5b7', 'khan_dong', 'Đứng trên Đài Vọng Cổ nhìn suốt từ Bắc chí Trung hùng vĩ quá!', ['v_dai_vy'], 0.86),
  makeVillager('v_dai_vy', 'Cô Vy', 'Người viết nhật ký', 'pilgrim', 'dai_vong_co', 10,
    [-69.5, -49.5], [[-69.5, -49.5], [-67.5, -53.0], [-71.5, -46.0]],
    '#8d6a9f', '#f0e6ef', 'none', 'Thắp sáng ngọn đèn trên đỉnh này rồi về báo Bác Năm ở Làng An Yên nhé!', ['v_dai_kinh', 'v_dai_quang'], 0.94),
  makeVillager('v_dai_quang', 'Anh Quang', 'Phượt thủ mê mây', 'pilgrim', 'dai_vong_co', 10,
    [-64.5, -36.5], [[-64.5, -36.5], [-62.0, -39.0], [-67.5, -39.0]],
    '#4a6f6b', '#e8c170', 'beret', 'Từ đây đi về Nam là gặp Vườn Đào Thư Các rồi xuống Nhà Rường Cố Đô.', ['v_dai_vy'], 1.05),

  // 11. Làng Gốm Bát Tràng (3 villagers)
  makeVillager('v_gom_khoa', 'Bác Khóa', 'Nghệ nhân bàn xoay', 'potter', 'lang_gom_bat_trang', 11,
    [241.5, -249.0], [[241.5, -249.0], [238.5, -252.0], [244.0, -252.0]],
    '#3c6e8f', '#e8dfd1', 'khan_dong', 'Đất sét lọc mịn rồi vuốt trên bàn xoay, nung ra men lam bóng ngời.', ['v_gom_diem', 'v_gom_hien'], 0.9),
  makeVillager('v_gom_diem', 'Cô Diễm', 'Thợ vẽ men lam', 'artisan', 'lang_gom_bat_trang', 11,
    [237.5, -243.5], [[237.5, -243.5], [240.0, -241.0], [234.5, -244.5]],
    '#467b99', '#f2e8cf', 'non_la', 'Mua bình gốm Bát Tràng ngay tại lò rẻ lắm, mang vào Hội An hay Nam Bộ bán lời to!', ['v_gom_khoa'], 0.96),
  makeVillager('v_gom_hien', 'Anh Hiển', 'Người trông lò bầu', 'potter', 'lang_gom_bat_trang', 11,
    [245.5, -242.5], [[245.5, -242.5], [243.0, -240.0], [247.5, -240.5]],
    '#7c5841', '#e0cfa9', 'khan_dong', 'Lò gốm đỏ lửa ba đêm liền mới được một mẻ bình ưng ý.', ['v_gom_khoa', 'v_gom_diem'], 0.95),

  // 12. Vườn Đào Thư Các (3 villagers)
  makeVillager('v_dao_nhi', 'Cô Nhi', 'Học trò chép thơ', 'scholar', 'vuon_dao', 12,
    [-200.0, -22.2], [[-200.0, -22.2], [-201.5, -21.8], [-198.5, -21.8]],
    '#c07a8a', '#f5e6ca', 'none', 'Mùi giấy dó và mực tàu trong Thư Các dễ chịu quá phải không?', ['cu_do'], 0.72),
  makeVillager('v_dao_khang', 'Anh Khang', 'Nhạc sĩ đàn nguyệt', 'musician', 'vuon_dao', 12,
    [-196.0, -8.5], [[-196.0, -8.5], [-193.5, -7.0], [-198.5, -7.5]],
    '#5c4d7d', '#e8c4c4', 'khan_dong', 'Gảy một khúc đàn dưới tán hoa đào rơi thấy lòng an nhiên lắm.', ['v_dao_trang'], 0.92),
  makeVillager('v_dao_trang', 'Chị Trang', 'Người ngắm hoa đào', 'villager', 'vuon_dao', 12,
    [-204.0, -10.5], [[-204.0, -10.5], [-206.5, -13.0], [-203.0, -15.5]],
    '#d98c9a', '#fff1e6', 'non_la', 'Mỗi cơn gió thoảng qua lại có hàng trăm cánh đào hồng bay lượn.', ['v_dao_khang', 'cu_do'], 0.98),

  // 13. Nhà Rường Cố Đô (3 villagers)
  makeVillager('v_ruong_nghi', 'Ông Nghị', 'Nghệ nhân gỗ mít', 'artisan', 'nha_ruong_co', 13,
    [-95.0, 62.0], [[-95.0, 62.0], [-93.5, 61.5], [-96.5, 61.5]],
    '#5c4033', '#e2c99d', 'khan_dong', 'Nhà rường dựng hoàn toàn bằng mộng gỗ lim, chẳng cần tới một chiếc đinh sắt.', ['v_ruong_huong'], 0.76),
  makeVillager('v_ruong_huong', 'Cô Hương', 'Người ướp trà cung đình', 'tea_master', 'nha_ruong_co', 13,
    [-93.0, 71.0], [[-93.0, 71.0], [-90.5, 73.5], [-96.5, 72.5]],
    '#7b5e8f', '#f0e1c6', 'none', 'Mời bạn thưởng chén trà ướp hoa sen và nghe tiếng đàn nguyệt cố đô.', ['v_ruong_nghi', 'v_ruong_phong'], 0.92),
  makeVillager('v_ruong_phong', 'Anh Phong', 'Nhạc công nhã nhạc', 'musician', 'nha_ruong_co', 13,
    [-101.0, 73.0], [[-101.0, 73.0], [-103.5, 70.0], [-99.0, 69.5]],
    '#4a4e69', '#f2e9e4', 'khan_dong', 'Đi xuôi về phía Đông là tới Bến Thuyền Sông Hương thơ mộng.', ['v_ruong_huong'], 0.94),

  // 14. Bến Thuyền Sông Hương (3 villagers)
  makeVillager('v_huong_thuy', 'Chị Thủy', 'Cô lái đò Sông Hương', 'boatman', 'song_huong_ben_thuyen', 14,
    [54.0, 84.5], [[54.0, 84.5], [58.0, 85.0], [50.0, 82.0]],
    '#6a4c93', '#f2d0a9', 'non_la', 'Tối xuống thả hoa đăng trên dòng Sông Hương lung linh như ngàn vì sao!', ['v_huong_tam'], 0.94),
  makeVillager('v_huong_tam', 'Anh Tâm', 'Người bán hoa đăng', 'merchant', 'song_huong_ben_thuyen', 14,
    [47.5, 89.5], [[47.5, 89.5], [44.5, 92.0], [50.0, 92.5]],
    '#5e6472', '#ffd166', 'none', 'Lại bến thả một chiếc đèn viết lời chúc bình an nhé bạn hiền!', ['v_huong_thuy', 'v_huong_quynh'], 0.96),
  makeVillager('v_huong_quynh', 'Bé Quỳnh', 'Cô bé gấp đèn giấy', 'child', 'song_huong_ben_thuyen', 14,
    [42.0, 84.5], [[42.0, 84.5], [45.0, 82.0], [40.0, 87.0]],
    '#f28482', '#f7ede2', 'none', 'Em gấp cánh sen hồng để tối thả trôi theo dòng sông.', ['v_huong_tam'], 1.32),

  // 15. Chùa Cầu Hội An (3 villagers)
  makeVillager('v_hoi_cau_ly', 'Cô Lý', 'Hướng dẫn phố cổ', 'villager', 'chua_cau_hoi_an', 15,
    [93.0, 110.0], [[93.0, 110.0], [97.5, 110.0], [115.0, 110.0], [97.5, 110.0]],
    '#c85a32', '#f4d35e', 'non_la', 'Chùa Cầu bắc ngang dòng nước nối liền phố cổ và thương cảng sầm uất.', ['v_hoi_cau_loc'], 1.0),
  makeVillager('v_hoi_cau_loc', 'Bác Lộc', 'Nghệ nhân đèn lồng', 'artisan', 'chua_cau_hoi_an', 15,
    [136.5, 111.5], [[136.5, 111.5], [139.5, 113.5], [134.5, 108.0]],
    '#b56576', '#ffcb77', 'khan_dong', 'Cứ đêm Rằm Tháng Bảy, cả phố cổ treo đèn rực rỡ soi mặt nước.', ['v_hoi_cau_ly', 'thuong_nhan_ha'], 0.92),
  makeVillager('v_hoi_cau_son', 'Anh Sơn', 'Khách chụp ảnh', 'pilgrim', 'chua_cau_hoi_an', 15,
    [138.0, 106.5], [[138.0, 106.5], [141.0, 108.5], [136.0, 104.5]],
    '#3d5a80', '#e0fbfc', 'beret', 'Mái ngói âm dương soi xuống dòng nước lúc hoàng hôn đẹp mê mẩn!', ['v_hoi_cau_loc'], 1.02),

  // 16. Thương Cảng Hội An (4 villagers)
  makeVillager('v_port_hai', 'Chú Hải', 'Người bán trầm hương', 'trader', 'thuong_cang_hoi_an', 16,
    [201.0, 117.0], [[201.0, 117.0], [198.0, 119.0], [204.0, 115.5]],
    '#7f5539', '#e6ccb2', 'khan_dong', 'Trầm hương xứ Quảng ở đây giá gốc, đem ra Bắc hay vô Nam lời lớn!', ['thuong_nhan_ha', 'v_port_lien'], 0.95),
  makeVillager('v_port_lien', 'Cô Liên', 'Người bán đường phèn', 'merchant', 'thuong_cang_hoi_an', 16,
    [207.0, 124.5], [[207.0, 124.5], [209.0, 121.5], [204.5, 127.0]],
    '#d4a373', '#fefae0', 'non_la', 'Đường phèn trong vắt dùng nấu chè hạt sen thì ngọt thanh tuyệt vời.', ['v_port_hai', 'thuong_nhan_ha'], 0.98),
  makeVillager('v_port_triet', 'Anh Triết', 'Thủy thủ tàu buôn', 'fisher', 'thuong_cang_hoi_an', 16,
    [194.0, 122.0], [[194.0, 122.0], [191.5, 125.0], [197.0, 126.0]],
    '#2a6f97', '#a9d6e5', 'none', 'Bến thương cảng lúc nào cũng đón gió từ vịnh biển thổi vào mát rượi.', ['v_port_my'], 1.05),
  makeVillager('v_port_my', 'Chị Mỹ', 'Thợ may áo dài', 'weaver', 'thuong_cang_hoi_an', 16,
    [208.5, 116.5], [[208.5, 116.5], [206.0, 114.0], [209.5, 119.5]],
    '#b5179e', '#f7e1d7', 'none', 'Lụa Vạn Phúc từ Bắc mang vào đây khách mua thích lắm!', ['v_port_triet', 'thuong_nhan_ha'], 0.96),

  // 17. Quán Trọ Đêm Mưa (3 villagers)
  makeVillager('v_inn_tam', 'Bác Tám', 'Đầu bếp quán trọ', 'innkeeper', 'quan_tro_dem_mua', 17,
    [-25.5, 146.2], [[-25.5, 146.2], [-27.0, 146.8], [-24.0, 146.8]],
    '#9c6644', '#ede0d4', 'khan_dong', 'Ngoài kia mưa tới thì vào đây ngồi bên bếp lửa nấu nồi cá kho tộ nhé!', ['ba_chu_tro'], 0.78),
  makeVillager('v_inn_phu', 'Anh Phú', 'Khách trọ vui tính', 'villager', 'quan_tro_dem_mua', 17,
    [-21.8, 148.0], [[-21.8, 148.0], [-23.2, 148.5], [-21.2, 145.2]],
    '#52796f', '#e9c46a', 'beret', 'Lại bàn bầu cua làm vài ván giải trí trong lúc chờ tạnh mưa nào!', ['ba_chu_tro', 'v_inn_tam'], 0.8),
  makeVillager('v_inn_mai', 'Chị Mai', 'Thương khách nghỉ chân', 'trader', 'quan_tro_dem_mua', 17,
    [-21.0, 158.0], [[-21.0, 158.0], [-18.5, 155.5], [-23.5, 160.0]],
    '#6d597a', '#f2cc8f', 'non_la', 'Từ quán trọ đi Đông Nam là tới cầu gỗ sang Chợ Nổi Miền Tây rồi.', ['ba_chu_tro'], 0.98),

  // 18. Đèo Mây Hải Vân (3 villagers)
  makeVillager('v_deo_thang', 'Chú Thắng', 'Người giữ cửa đèo', 'elder', 'deo_may_hai_van', 18,
    [-228.0, 144.0], [[-228.0, 144.0], [-225.5, 146.5], [-231.0, 146.5]],
    '#3d405b', '#e07a5f', 'khan_dong', 'Gió đỉnh đèo mạnh lắm, nhìn sang Nam thấy tận làn biển xanh ngút ngàn.', ['v_deo_hien'], 0.88),
  makeVillager('v_deo_hien', 'Cô Hiền', 'Lữ khách ngắm mây', 'pilgrim', 'deo_may_hai_van', 18,
    [-233.5, 148.0], [[-233.5, 148.0], [-231.0, 150.5], [-235.5, 144.5]],
    '#457b9d', '#f1faee', 'beret', 'Một bên mây phủ núi xanh, một bên nắng gió đại dương đẹp khó quên!', ['v_deo_thang', 'v_deo_dat'], 0.95),
  makeVillager('v_deo_dat', 'Anh Đạt', 'Người hái quế rừng', 'herbalist', 'deo_may_hai_van', 18,
    [-226.0, 150.0], [[-226.0, 150.0], [-223.5, 148.0], [-228.5, 152.5]],
    '#588157', '#dad7cd', 'non_la', 'Vỏ quế rừng trên sườn Hải Vân thơm nồng ấm bụng lắm.', ['v_deo_hien'], 0.98),

  // 19. Tháp Cổ Chăm Pa (3 villagers)
  makeVillager('v_cham_po', 'Thầy Pô', 'Nhà khảo cổ Chăm', 'scholar', 'thap_co_cham_pa', 19,
    [247.5, 221.0], [[247.5, 221.0], [252.0, 222.0], [250.0, 217.5]],
    '#bc4749', '#f2e8cf', 'khan_dong', 'Cửa tháp gạch đỏ mở rộng đấy! Bước vào bên trong có bệ thờ cổ vật ngàn năm.', ['v_cham_my'], 0.9),
  makeVillager('v_cham_my', 'Cô My', 'Họa sĩ ký họa', 'painter', 'thap_co_cham_pa', 19,
    [255.0, 218.5], [[255.0, 218.5], [257.5, 220.5], [253.5, 221.0]],
    '#dda15e', '#fefae0', 'beret', 'Sắc gạch nung đỏ dưới nắng chiều rực rỡ đến ngỡ ngàng.', ['v_cham_po', 'v_cham_kiet'], 0.95),
  makeVillager('v_cham_kiet', 'Anh Kiệt', 'Du khách phương xa', 'pilgrim', 'thap_co_cham_pa', 19,
    [244.5, 224.5], [[244.5, 224.5], [242.5, 222.0], [247.0, 226.5]],
    '#606c38', '#faedcd', 'none', 'Bà Chủ Trọ đang tìm hiểu về cổ vật cất trong lòng ngọn tháp này.', ['v_cham_my'], 1.0),

  // 20. Chợ Nổi Miền Tây (4 villagers)
  makeVillager('v_noi_ut', 'Cô Út', 'Bán trái cây ghe', 'trader', 'cho_noi_mien_tay', 20,
    [76.0, 287.5], [[76.0, 287.5], [79.0, 290.0], [74.0, 292.0]],
    '#386641', '#f2cc8f', 'non_la', 'Ghe nhà Út có nước mắm nhĩ Phú Quốc thơm lừng, mua mang ra Bắc lời lắm!', ['v_noi_ba', 'v_noi_nho'], 0.98),
  makeVillager('v_noi_ba', 'Chú Ba Ghe', 'Chủ ghe chở hàng', 'boatman', 'cho_noi_mien_tay', 20,
    [68.5, 292.0], [[68.5, 292.0], [71.5, 289.5], [67.0, 294.5]],
    '#284b63', '#e0b87a', 'non_la', 'Ở bến chợ nổi có thể hạ thủy cả thuyền tam bản lẫn thuyền buồm ra biển!', ['v_noi_ut', 'v_noi_nho'], 0.95),
  makeVillager('v_noi_nho', 'Anh Nhỏ', 'Nhạc công đờn ca', 'musician', 'cho_noi_mien_tay', 20,
    [80.5, 294.5], [[80.5, 294.5], [83.0, 291.5], [78.0, 296.0]],
    '#6a994e', '#fefae0', 'none', 'Mời bà con nghe điệu đờn ca tài tử rộn ràng trên sông nước phương Nam!', ['v_noi_ut', 'v_noi_ba'], 0.94),
  makeVillager('v_noi_lam', 'Chị Lam', 'Người nấu chè sen', 'innkeeper', 'cho_noi_mien_tay', 20,
    [73.5, 283.5], [[73.5, 283.5], [71.0, 281.5], [76.0, 282.0]],
    '#a7c957', '#386641', 'non_la', 'Ghé bếp ghe làm chén chè hạt sen mát lạnh lấy sức chèo thuyền đi bạn!', ['v_noi_ut'], 0.96),

  // 21. Làng Nhà Lá (3 villagers)
  makeVillager('v_la_tu', 'Bác Tư Dừa', 'Người hái dừa nước', 'farmer', 'lang_nha_la', 21,
    [-95.0, 286.0], [[-95.0, 286.0], [-92.0, 288.5], [-98.5, 288.0]],
    '#52796f', '#d9ed92', 'non_la', 'Dưới rặng dừa nước này gió thổi suốt ngày chẳng bao giờ biết nóng!', ['v_la_nhi'], 0.92),
  makeVillager('v_la_nhi', 'Chị Nhiên', 'Người lợp nhà lá', 'artisan', 'lang_nha_la', 21,
    [-98.5, 280.0], [[-98.5, 280.0], [-101.0, 282.5], [-96.0, 277.5]],
    '#76a87a', '#f4f1de', 'non_la', 'Mái lá dừa nước vừa nhẹ vừa mát, nghe tiếng mưa rào tí tách êm tai lắm.', ['v_la_tu', 'v_la_ti'], 0.96),
  makeVillager('v_la_ti', 'Bé Tí', 'Cậu bé bơi xuồng', 'child', 'lang_nha_la', 21,
    [-91.5, 290.5], [[-91.5, 290.5], [-89.0, 287.5], [-94.0, 293.0]],
    '#34a0a4', '#ffe66d', 'none', 'Mùa nước nổi tới là xóm em bơi xuồng đi học vui ơi là vui!', ['v_la_nhi'], 1.35),

  // 22. Trạm Dịch Nam Bộ (3 villagers)
  makeVillager('v_tram_hiep', 'Anh Hiệp', 'Phu trạm chăm ngựa', 'courier', 'tram_dich_nam_bo', 22,
    [-182.0, 322.5], [[-182.0, 322.5], [-179.5, 320.0], [-185.0, 320.5]],
    '#6c584c', '#dde5b6', 'non_la', 'Ngựa trạm được nghỉ ăn cỏ non rồi, sẵn sàng cùng bạn rong ruổi Thiên Lý!', ['tram_truong', 'v_tram_suong'], 1.05),
  makeVillager('v_tram_suong', 'Cô Sương', 'Thư ký trạm dịch', 'scholar', 'tram_dich_nam_bo', 22,
    [-174.5, 323.5], [[-174.5, 323.5], [-172.0, 326.0], [-176.0, 328.5]],
    '#5c6b73', '#f2e8cf', 'none', 'Thư từ từ Làng An Yên gửi qua Quán Trọ rồi vào đây ai cũng mong nhận.', ['tram_truong', 'v_tram_hiep'], 0.96),
  makeVillager('v_tram_bay', 'Chú Bảy Xe Bò', 'Người đánh xe bò', 'trader', 'tram_dich_nam_bo', 22,
    [-178.0, 331.0], [[-178.0, 331.0], [-174.5, 333.0], [-181.5, 333.0]],
    '#8b5a2b', '#e6ccb2', 'khan_dong', 'Xe bò chở được khối hàng hóa, đi chậm mà ngắm trọn cảnh sắc quê hương.', ['tram_truong'], 0.9),

  // 23. Vịnh Biển Ngọc (3 villagers)
  makeVillager('v_bien_tung', 'Chú Tùng', 'Thuyền trưởng buồm gỗ', 'boatman', 'vinh_bien_ngoc', 23,
    [40.0, 412.0], [[40.0, 412.0], [40.0, 422.0], [40.0, 428.0], [40.0, 418.0]],
    '#0077b6', '#caf0f8', 'none', 'Cầu tàu vươn thẳng ra Vịnh Biển Ngọc, sắm thuyền buồm gỗ là giăng buồm ra khơi!', ['v_bien_hoa'], 1.02),
  makeVillager('v_bien_hoa', 'Chị Hoa Biển', 'Người phơi lưới cá', 'fisher', 'vinh_bien_ngoc', 23,
    [40.0, 396.0], [[40.0, 396.0], [40.0, 404.0], [40.0, 392.0]],
    '#0096c7', '#fde4cf', 'non_la', 'Gió biển lồng lộng, nước trong xanh thấy cả đáy cát mịn.', ['v_bien_tung', 'v_bien_khanh'], 0.96),
  makeVillager('v_bien_khanh', 'Anh Khánh', 'Người canh hải đăng', 'elder', 'vinh_bien_ngoc', 23,
    [40.0, 387.5], [[40.0, 387.5], [40.0, 391.5], [40.0, 386.0]],
    '#023e8a', '#f2e8cf', 'khan_dong', 'Đứng trên cầu tàu nhìn mặt trời lặn xuống vịnh biển không gì sánh bằng.', ['v_bien_hoa'], 0.88),
];

// ---------------------------------------------------------------------------
// 15 Inter-Village Travelers actively walking ROAD_SPLINES between landmarks
// ---------------------------------------------------------------------------

function makeTraveler(
  id: string,
  nameVi: string,
  titleVi: string,
  role: NpcRole,
  route: LandmarkId[],
  startOffset: [number, number],
  primaryColor: string,
  secondaryColor: string,
  hatStyle: NpcDef['hatStyle'],
  greetingVi: string,
  walkSpeed = 1.45,
): NpcDef {
  return {
    id,
    nameVi,
    titleVi,
    role,
    homeLandmark: route[0],
    homePos: pt(startOffset[0], startOffset[1]),
    patrolPoints: [pt(startOffset[0], startOffset[1])],
    primaryColor,
    secondaryColor,
    hatStyle,
    greetingVi,
    walkSpeed,
    socialAffinity: [],
    isStoryNpc: false,
    isTraveler: true,
    travelRoute: route,
  };
}

const INTER_VILLAGE_TRAVELERS: readonly NpcDef[] = [
  // North Loop Couriers & Peddlers
  makeTraveler('tr_courier_bac_1', 'Anh Giao Liên', 'Người đưa thư miền Bắc', 'courier',
    ['lang_an_yen', 'cau_da_reu', 'cho_phien', 'lang_gom_bat_trang', 'cho_phien', 'cau_da_reu'],
    [16, -244], '#3a5a40', '#e9c46a', 'non_la',
    'Tôi chạy thư từ Làng An Yên sang Làng Gốm Bát Tràng, nghe bảo giá gốm tại lò đang rẻ lắm!', 1.55),
  makeTraveler('tr_peddler_bac_2', 'Cô Gánh Lụa', 'Thương lái vải lụa', 'trader',
    ['dinh_lang_co', 'lang_an_yen', 'cau_da_reu', 'ben_do_chieu', 'cau_da_reu', 'lang_an_yen'],
    [-22, -248], '#b56576', '#f2cc8f', 'non_la',
    'Tôi gánh lụa Vạn Phúc từ đình làng qua Bến Đò Chiều giao cho ghe xuôi Nam.', 1.4),
  makeTraveler('tr_pilgrim_bac_3', 'Thầy Hành Hương', 'Khách hành hương', 'pilgrim',
    ['mieu_co_suong_mu', 'rung_truc_suong', 'dinh_lang_co', 'rung_truc_suong'],
    [-212, -296], '#6d597a', '#e5e5e5', 'khan_dong',
    'Từ Miếu Cổ Sương Mù đi ngang Rừng Trúc Sương tới Đình Làng Cổ lòng thấy nhẹ tênh!', 1.32),
  makeTraveler('tr_herbalist_bac_4', 'Chú Hái Thuốc', 'Thầy lang đường xa', 'herbalist',
    ['thac_bac', 'doi_lua_vang', 'lang_an_yen', 'doi_lua_vang'],
    [-218, -178], '#486b4f', '#dcd2be', 'non_la',
    'Thảo dược hái gần Thác Bạc đem về Làng An Yên phơi khô thơm ngát.', 1.38),
  makeTraveler('tr_potter_bac_5', 'Anh Buôn Gốm', 'Người giao gốm', 'trader',
    ['lang_gom_bat_trang', 'cho_phien', 'chua_co_dinh_may', 'cho_phien'],
    [192, -216], '#2a6f97', '#f4d35e', 'khan_dong',
    'Mẻ gốm men lam này vừa xuất lò, tôi mang lên Chợ Phiên và Chùa Cổ giao cho khách.', 1.42),

  // North <-> Central Crossing Travelers
  makeTraveler('tr_scholar_bt_1', 'Tú Tài Lâm', 'Học trò du ngoạn', 'scholar',
    ['doi_lua_vang', 'dai_vong_co', 'vuon_dao', 'nha_ruong_co', 'vuon_dao', 'dai_vong_co'],
    [-98, -112], '#3d4f5f', '#e8d5b7', 'khan_dong',
    'Đi dọc thiên lý từ Đồi Lúa Vàng qua Đài Vọng Cổ tới Vườn Đào cảnh đẹp như tranh!', 1.35),
  makeTraveler('tr_monk_bt_2', 'Sư Cô Tịnh Liên', 'Khách khất thực', 'monk_novice',
    ['chua_co_dinh_may', 'thuong_cang_hoi_an', 'chua_cau_hoi_an', 'song_huong_ben_thuyen'],
    [196, -10], '#b86f2c', '#6b4226', 'monk_shaved',
    'A di đà Phật, đường từ Chùa Cổ xuống phố Hội hôm nay gió mát lành lắm.', 1.28),
  makeTraveler('tr_courier_bt_3', 'Bưu Tá Thần Tốc', 'Trạm thư Thiên Lý', 'courier',
    ['lang_an_yen', 'chua_co_dinh_may', 'thuong_cang_hoi_an', 'chua_cau_hoi_an', 'song_huong_ben_thuyen'],
    [64, -158], '#4c5f41', '#f4a261', 'non_la',
    'Đoạn bãi đá bước Bắc – Trung nước nông, lội bộ qua rất tiện đấy!', 1.6),

  // Central Corridor Travelers
  makeTraveler('tr_merchant_trung_1', 'Bà Buôn Trầm', 'Thương lái xứ Quảng', 'trader',
    ['thuong_cang_hoi_an', 'chua_cau_hoi_an', 'song_huong_ben_thuyen', 'nha_ruong_co', 'quan_tro_dem_mua'],
    [164, 114], '#7f5539', '#f2cc8f', 'non_la',
    'Trầm hương và đường phèn ở Hội An mua rẻ, mang ra Bắc hay vô Nam bán lời gấp rưỡi!', 1.44),
  makeTraveler('tr_musician_trung_2', 'Chàng Nhạc Sĩ', 'Người hát rong', 'musician',
    ['vuon_dao', 'deo_may_hai_van', 'quan_tro_dem_mua', 'nha_ruong_co'],
    [-216, 48], '#5c4d7d', '#f7ede2', 'beret',
    'Tôi mang cây sáo trúc đi qua Đèo Mây Hải Vân rồi ghé Quán Trọ Đêm Mưa dạo vài khúc.', 1.38),
  makeTraveler('tr_archeo_trung_3', 'Cô Khảo Cổ', 'Nhà nghiên cứu cổ', 'scholar',
    ['thap_co_cham_pa', 'thuong_cang_hoi_an', 'thap_co_cham_pa', 'cho_noi_mien_tay'],
    [224, 160], '#bc4749', '#faedcd', 'beret',
    'Mỗi lần ghé Tháp Cổ Chăm Pa tôi lại khám phá thêm những nét chạm khắc thật kỳ bí.', 1.36),
  makeTraveler('tr_inn_trung_4', 'Chú Tiếp Tế', 'Người giao lương thực', 'farmer',
    ['quan_tro_dem_mua', 'thap_co_cham_pa', 'quan_tro_dem_mua', 'song_huong_ben_thuyen'],
    [42, 164], '#6b5b45', '#e5c158', 'non_la',
    'Bãi đá bước Trung – Nam đi tắt sang Tháp Cổ nhanh lắm, nhớ coi chừng mùa nước nổi nhé!', 1.42),

  // Central <-> South & Coast Travelers
  makeTraveler('tr_trader_nam_1', 'Chú Buôn Mắm', 'Thương lái miền Tây', 'trader',
    ['cho_noi_mien_tay', 'quan_tro_dem_mua', 'song_huong_ben_thuyen', 'quan_tro_dem_mua'],
    [52, 239], '#284b63', '#ffd166', 'non_la',
    'Nước mắm nhĩ từ Chợ Nổi Miền Tây chở ra miền Bắc bán lãi cao lắm bà con ơi!', 1.48),
  makeTraveler('tr_courier_nam_2', 'Cô Giao Thư Nam', 'Người đưa thư Nam Bộ', 'courier',
    ['tram_dich_nam_bo', 'lang_nha_la', 'quan_tro_dem_mua', 'lang_nha_la'],
    [-126, 300], '#386641', '#f4d35e', 'non_la',
    'Thư công văn từ Trạm Dịch Nam Bộ gửi ngang Làng Nhà Lá rồi thẳng lên Quán Trọ Đêm Mưa.', 1.56),
  makeTraveler('tr_sailor_nam_3', 'Anh Thủy Thủ', 'Bạn thuyền Biển Ngọc', 'fisher',
    ['vinh_bien_ngoc', 'cho_noi_mien_tay', 'thap_co_cham_pa', 'cho_noi_mien_tay'],
    [62, 344], '#0077b6', '#caf0f8', 'none',
    'Gió Nam thổi mạnh rồi, từ Chợ Nổi xuôi xuống Vịnh Biển Ngọc giăng buồm ra khơi thật đã!', 1.46),
];

const STORY_FAVORITES: Readonly<
  Record<
    string,
    {
      favoriteDishes: RecipeId[];
      likedGoods: TradeGoodId[];
      workPose?: NpcDef['workPose'];
    }
  >
> = {
  bac_nam: { favoriteDishes: ['nuoc_voi', 'che_hat_sen'], likedGoods: ['tra_thai_nguyen', 'duong_phen'], workPose: 'tea' },
  co_may: { favoriteDishes: ['che_hat_sen', 'com_nam'], likedGoods: ['lua_van_phuc', 'vai_thieu'], workPose: 'sell' },
  chu_ba: { favoriteDishes: ['com_nam', 'ca_kho_to'], likedGoods: ['gom_bat_trang', 'tram_huong'], workPose: 'pound' },
  be_lua: { favoriteDishes: ['che_hat_sen', 'com_lam'], likedGoods: ['vai_thieu', 'duong_phen'] },
  ong_hai: { favoriteDishes: ['ca_kho_to', 'nuoc_voi'], likedGoods: ['nuoc_mam', 'tra_thai_nguyen'], workPose: 'row' },
  ba_tu: { favoriteDishes: ['com_lam', 'nuoc_voi'], likedGoods: ['thao_duoc_quy', 'duong_phen'], workPose: 'pound' },
  tieu_su: { favoriteDishes: ['che_hat_sen', 'com_nam'], likedGoods: ['tram_huong', 'tra_thai_nguyen'], workPose: 'pray' },
  minh_khoi: { favoriteDishes: ['nuoc_voi', 'com_lam'], likedGoods: ['gom_bat_trang', 'lua_van_phuc'], workPose: 'tea' },
  co_dao: { favoriteDishes: ['che_hat_sen', 'ca_kho_to'], likedGoods: ['gom_bat_trang', 'lua_van_phuc'], workPose: 'sell' },
  cu_do: { favoriteDishes: ['nuoc_voi', 'che_hat_sen'], likedGoods: ['tra_thai_nguyen', 'tram_huong'], workPose: 'tea' },
  ong_dia: { favoriteDishes: ['ca_kho_to', 'com_lam'], likedGoods: ['tram_huong', 'vai_thieu'], workPose: 'pray' },
  ba_chu_tro: { favoriteDishes: ['ca_kho_to', 'com_lam'], likedGoods: ['nuoc_mam', 'duong_phen'], workPose: 'sell' },
  thuong_nhan_ha: { favoriteDishes: ['che_hat_sen', 'ca_kho_to'], likedGoods: ['tram_huong', 'duong_phen'], workPose: 'sell' },
  tram_truong: { favoriteDishes: ['com_nam', 'nuoc_voi'], likedGoods: ['nuoc_mam', 'tra_thai_nguyen'], workPose: 'tea' },
};

const SICK_VILLAGER_IDS: ReadonlySet<string> = new Set([
  'v_lang_hoa',
  'v_dinh_thinh',
  'v_ben_yen',
  'v_lua_son',
  'v_mieu_van',
  'v_dao_trang',
  'v_inn_phu',
  'v_la_tu',
]);

function roleDefaultFavorites(role: NpcRole): {
  favoriteDishes: RecipeId[];
  likedGoods: TradeGoodId[];
  workPose?: NpcDef['workPose'];
} {
  switch (role) {
    case 'tea_master':
      return { favoriteDishes: ['nuoc_voi', 'che_hat_sen'], likedGoods: ['tra_thai_nguyen'], workPose: 'tea' };
    case 'boatman':
    case 'fisher':
      return { favoriteDishes: ['ca_kho_to', 'nuoc_voi'], likedGoods: ['nuoc_mam'], workPose: 'row' };
    case 'merchant':
    case 'trader':
    case 'weaver':
      return { favoriteDishes: ['che_hat_sen', 'com_nam'], likedGoods: ['lua_van_phuc', 'vai_thieu'], workPose: 'sell' };
    case 'monk':
    case 'monk_novice':
    case 'pilgrim':
      return { favoriteDishes: ['che_hat_sen', 'com_nam'], likedGoods: ['tram_huong'], workPose: 'pray' };
    case 'herbalist':
      return { favoriteDishes: ['com_lam', 'nuoc_voi'], likedGoods: ['thao_duoc_quy'], workPose: 'pound' };
    case 'farmer':
    case 'potter':
    case 'artisan':
      return { favoriteDishes: ['com_lam', 'com_nam'], likedGoods: ['gom_bat_trang'], workPose: 'pound' };
    case 'elder':
    case 'scholar':
      return { favoriteDishes: ['nuoc_voi', 'che_hat_sen'], likedGoods: ['tra_thai_nguyen'], workPose: 'sweep' };
    case 'innkeeper':
      return { favoriteDishes: ['ca_kho_to', 'com_lam'], likedGoods: ['duong_phen', 'nuoc_mam'], workPose: 'sell' };
    case 'child':
      return { favoriteDishes: ['che_hat_sen', 'com_nam'], likedGoods: ['vai_thieu'] };
    default:
      return { favoriteDishes: ['com_nam', 'nuoc_voi'], likedGoods: ['duong_phen'] };
  }
}

function decorateNpc(npc: NpcDef): NpcDef {
  const storyMeta = npc.isStoryNpc ? STORY_FAVORITES[npc.id] : undefined;
  const defaults = storyMeta ?? roleDefaultFavorites(npc.role);
  return {
    ...npc,
    favoriteDishes: npc.favoriteDishes ?? defaults.favoriteDishes,
    likedGoods: npc.likedGoods ?? defaults.likedGoods,
    workPose: npc.workPose ?? defaults.workPose,
    isSick: SICK_VILLAGER_IDS.has(npc.id) ? true : npc.isSick,
  };
}

export const NPCS: readonly NpcDef[] = [
  ...STORY_NPCS,
  ...REGIONAL_VILLAGERS,
  ...INTER_VILLAGE_TRAVELERS,
].map(decorateNpc);

export const STORY_NPCS_LIST: readonly NpcDef[] = NPCS.filter((n) => n.isStoryNpc);
export const TRAVELER_NPCS_LIST: readonly NpcDef[] = NPCS.filter((n) => n.isTraveler);
export const SICK_NPCS_LIST: readonly NpcDef[] = NPCS.filter((n) => n.isSick);

export const NPC_MAP: Readonly<Record<NpcId, NpcDef>> = NPCS.reduce(
  (acc, npc) => {
    acc[npc.id] = npc;
    return acc;
  },
  {} as Record<NpcId, NpcDef>,
);

export function getNpcDefById(id: NpcId): NpcDef {
  return NPC_MAP[id] ?? NPCS[0];
}
