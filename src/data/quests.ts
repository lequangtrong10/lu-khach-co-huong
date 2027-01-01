import type { QuestDef, QuestId } from '../types';
import { LANDMARKS } from '../world/TerrainHeight';

export const TOTAL_LANDMARKS_COUNT = LANDMARKS.length; // 24
export const Q_TEA_LOTUS_TARGET = 3;
export const Q_WHARF_LANTERN_TARGET = 3;
export const Q_PAINTER_LANDMARK_TARGET = 4;
export const Q_HERBS_TARGET = 4;
export const Q_MARKET_WOOD_TARGET = 3;
export const Q_BLOSSOM_CHIMES_TARGET = 2;
export const Q_MIEU_CO_HERBS_TARGET = 3;

/**
 * All 12 serene Vietnamese exploration & folklore quests grounded strictly to
 * world data in `src/world/TerrainHeight.ts`:
 * - Original 8 (`q_conquer` updated to all 24 landmarks!)
 * - 4 New Thiên Lý quests: `q_courier_letter`, `q_mieu_co`, `q_cho_noi`, `q_tho_co_cham`
 */
export const QUESTS: readonly QuestDef[] = [
  {
    id: 'q_tea',
    titleVi: 'Hương Trà Làng Cũ',
    giverNpcId: 'bac_nam',
    landmarkId: 'lang_an_yen',
    summaryVi: 'Hái 3 đóa hoa sen ven sông mang về cho Bác Năm ủ ấm trà sen sớm.',
    rewardTextVi: 'Thưởng trà sen thơm nóng dưới gốc đa Làng An Yên (+40 xu).',
    objectives: [
      {
        id: 'collect_lotus',
        descriptionVi: 'Thu thập hoa sen ven sông',
        target: Q_TEA_LOTUS_TARGET,
      },
    ],
  },
  {
    id: 'q_wharf',
    titleVi: 'Ánh Đèn Bến Đò',
    giverNpcId: 'ong_hai',
    landmarkId: 'ben_do_chieu',
    summaryVi: 'Hỏi Chú Ba xin dầu thắp rồi thắp sáng 3 chiếc đèn lồng tại Bến Đò Chiều.',
    rewardTextVi: 'Bến Đò Chiều rực ấm ánh đèn, soi bóng xuống dòng sông lặng (+50 xu).',
    objectives: [
      {
        id: 'talk_chu_ba',
        descriptionVi: 'Gặp Chú Ba ở Làng An Yên để nhận dầu đèn',
        target: 1,
      },
      {
        id: 'light_lanterns',
        descriptionVi: 'Thắp sáng đèn lồng tại Bến Đò Chiều',
        target: Q_WHARF_LANTERN_TARGET,
      },
    ],
  },
  {
    id: 'q_bell',
    titleVi: 'Tiếng Chuông Đỉnh Mây',
    giverNpcId: 'tieu_su',
    landmarkId: 'chua_co_dinh_may',
    summaryVi: 'Thỉnh Đại Hồng Chung nơi sân Chùa Cổ Đỉnh Mây rồi trò chuyện cùng Tiểu Sư.',
    rewardTextVi: 'Tiếng chuông trầm ngân vang khắp núi non bình yên (+45 xu).',
    objectives: [
      {
        id: 'ring_bell',
        descriptionVi: 'Thỉnh Đại Hồng Chung ở Chùa Cổ Đỉnh Mây',
        target: 1,
      },
    ],
  },
  {
    id: 'q_painter',
    titleVi: 'Bức Họa Thiên Lý',
    giverNpcId: 'minh_khoi',
    landmarkId: 'cau_da_reu',
    summaryVi: 'Khám phá 4 danh thắng của Thiên Lý Việt Nam để chia sẻ cảnh sắc cùng Họa Sĩ Minh Khôi.',
    rewardTextVi: 'Bức họa toàn cảnh quê hương hoàn thành (+55 xu).',
    objectives: [
      {
        id: 'discover_landmarks',
        descriptionVi: 'Khám phá danh thắng của Thiên Lý Việt Nam',
        target: Q_PAINTER_LANDMARK_TARGET,
      },
    ],
  },
  {
    id: 'q_herbs',
    titleVi: 'Thảo Dược Trong Sương',
    giverNpcId: 'ba_tu',
    landmarkId: 'rung_truc_suong',
    summaryVi: 'Tìm 4 nhánh thảo dược sớm quanh Rừng Trúc Sương và triền đồi mang về cho Bà Tư.',
    rewardTextVi: 'Tách trà thảo mộc ấm lòng thơm hương sương sớm (+50 xu).',
    objectives: [
      {
        id: 'collect_herbs',
        descriptionVi: 'Thu thập thảo dược trong sương',
        target: Q_HERBS_TARGET,
      },
    ],
  },
  {
    id: 'q_market',
    titleVi: 'Nhịp Trống Chợ Phiên',
    giverNpcId: 'co_dao',
    landmarkId: 'cho_phien',
    summaryVi: 'Gom 3 mảnh gỗ khắc cổ và đánh Trống hội Chợ Phiên cùng Cô Đào.',
    rewardTextVi: 'Hồi trống rộn rã ngân vang bên khúc sông Chợ Phiên (+60 xu).',
    objectives: [
      {
        id: 'collect_wood',
        descriptionVi: 'Thu thập mảnh gỗ khắc cổ',
        target: Q_MARKET_WOOD_TARGET,
      },
      {
        id: 'play_drum',
        descriptionVi: 'Đánh Trống hội Chợ Phiên',
        target: 1,
      },
    ],
  },
  {
    id: 'q_blossom',
    titleVi: 'Thơ Cổ Vườn Đào',
    giverNpcId: 'cu_do',
    landmarkId: 'vuon_dao',
    summaryVi: 'Đọc Bia Thơ Cổ tại Vườn Đào Thư Các và gom 2 chuông gió về cho Cụ Đồ Thanh.',
    rewardTextVi: 'Cụ Đồ tặng bạn lời chúc xuân an lành dưới tán đào cổ (+50 xu).',
    objectives: [
      {
        id: 'read_poem',
        descriptionVi: 'Đọc Bia Thơ Cổ ở Vườn Đào',
        target: 1,
      },
      {
        id: 'collect_chimes',
        descriptionVi: 'Thu thập chuông gió quanh non sông',
        target: Q_BLOSSOM_CHIMES_TARGET,
      },
    ],
  },
  {
    id: 'q_conquer',
    titleVi: 'Chinh Phục Thiên Lý',
    giverNpcId: 'bac_nam',
    landmarkId: 'dai_vong_co',
    summaryVi: `Đặt chân tới đủ ${TOTAL_LANDMARKS_COUNT} danh thắng Bắc – Trung – Nam và thắp sáng ngọn đèn Đài Vọng Cổ.`,
    rewardTextVi: 'Thả đèn hoa đăng bay lên bầu trời đêm Thiên Lý Việt Nam!',
    objectives: [
      {
        id: 'discover_all',
        descriptionVi: `Khám phá tất cả ${TOTAL_LANDMARKS_COUNT} danh thắng`,
        target: TOTAL_LANDMARKS_COUNT,
      },
      {
        id: 'light_beacon',
        descriptionVi: 'Thắp sáng ngọn đèn Đài Vọng Cổ',
        target: 1,
      },
    ],
  },
  // ---- Expansion 3.0 New Quests (4) ----
  {
    id: 'q_courier_letter',
    titleVi: 'Bức Thư Thiên Lý',
    giverNpcId: 'bac_nam',
    landmarkId: 'tram_dich_nam_bo',
    summaryVi:
      'Mang bức thư gia đình của Bác Năm từ Làng An Yên xuyên Việt: ghé Quán Trọ Đêm Mưa đóng dấu với Bà Chủ Trọ rồi giao cho Trạm Trưởng Minh ở Trạm Dịch Nam Bộ.',
    rewardTextVi: 'Nhận 120 xu thù lao chuyển thư xuyên dải đất Thiên Lý!',
    objectives: [
      {
        id: 'visit_inn',
        descriptionVi: 'Gặp Bà Chủ Trọ tại Quán Trọ Đêm Mưa để đóng dấu',
        target: 1,
      },
      {
        id: 'deliver_tram_dich',
        descriptionVi: 'Giao bức thư tới Trạm Trưởng Minh (Trạm Dịch Nam Bộ)',
        target: 1,
      },
    ],
  },
  {
    id: 'q_mieu_co',
    titleVi: 'Ánh Đom Đóm Miếu Cổ',
    giverNpcId: 'ong_dia',
    landmarkId: 'mieu_co_suong_mu',
    summaryVi:
      'Thu thập 3 nhánh thảo dược núi sương và ghé Miếu Cổ Sương Mù thắp hương hoặc thả đèn chúc phúc cùng Ông Địa.',
    rewardTextVi: 'Ông Địa ban lộc bình an (+70 xu).',
    objectives: [
      {
        id: 'collect_herbs_mieu',
        descriptionVi: 'Thu thập 3 nhánh thảo dược quý',
        target: Q_MIEU_CO_HERBS_TARGET,
      },
      {
        id: 'light_shrine',
        descriptionVi: 'Thắp hương hoặc thả hoa đăng chúc phúc',
        target: 1,
      },
    ],
  },
  {
    id: 'q_cho_noi',
    titleVi: 'Chuyến Hàng Sông Nước',
    giverNpcId: 'thuong_nhan_ha',
    landmarkId: 'cho_noi_mien_tay',
    summaryVi:
      'Từ Thương Cảng Hội An xuôi phương Nam ghé Chợ Nổi Miền Tây và hoàn tất 1 chuyến giao thương đặc sản.',
    rewardTextVi: 'Thương Nhân Hạ gửi tặng 85 xu vốn buôn đường dài!',
    objectives: [
      {
        id: 'visit_cho_noi',
        descriptionVi: 'Đặt chân tới Chợ Nổi Miền Tây',
        target: 1,
      },
      {
        id: 'complete_trade',
        descriptionVi: 'Hoàn tất 1 giao dịch mua hoặc bán đặc sản',
        target: 1,
      },
    ],
  },
  {
    id: 'q_tho_co_cham',
    titleVi: 'Cổ Vật Tháp Chăm',
    giverNpcId: 'ba_chu_tro',
    landmarkId: 'thap_co_cham_pa',
    summaryVi:
      'Bước vào lòng Tháp Cổ Chăm Pa phía Đông Nam để tìm lại cổ vật gạch đỏ linh thiêng rồi báo tin cho Bà Chủ Trọ.',
    rewardTextVi: 'Nhận 95 xu và lời cảm tạ ấm áp bên bếp lửa quán trọ!',
    objectives: [
      {
        id: 'find_relic',
        descriptionVi: 'Tìm cổ vật bên trong Tháp Cổ Chăm Pa',
        target: 1,
      },
    ],
  },
];

export const QUEST_MAP: Readonly<Record<QuestId, QuestDef>> = QUESTS.reduce(
  (acc, q) => {
    acc[q.id] = q;
    return acc;
  },
  {} as Record<QuestId, QuestDef>,
);

export function getQuestDefById(id: QuestId): QuestDef {
  return QUEST_MAP[id];
}
