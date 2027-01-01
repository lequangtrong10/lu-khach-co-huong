import type { QuestDef, QuestId } from '../types';
import { LANDMARKS } from '../world/TerrainHeight';

export const TOTAL_LANDMARKS_COUNT = LANDMARKS.length; // 10
export const Q_TEA_LOTUS_TARGET = 3;
export const Q_WHARF_LANTERN_TARGET = 3;
export const Q_PAINTER_LANDMARK_TARGET = 4;
export const Q_HERBS_TARGET = 4;
export const Q_MARKET_WOOD_TARGET = 3;
export const Q_BLOSSOM_CHIMES_TARGET = 2;

/**
 * All 8 serene Vietnamese exploration quests grounded strictly to world data
 * in `src/world/TerrainHeight.ts`:
 * - `hoa_sen` (6 total in world; `q_tea` asks for 3)
 * - `thao_duoc` (6 total in world; `q_herbs` asks for 4)
 * - `go_khac` (6 total in world; `q_market` asks for 3 + beating Trống hội Chợ Phiên)
 * - `chuong_gio` (6 total in world; `q_blossom` asks for 2 + reading Bia Thơ Cổ)
 * - `WHARF_LANTERN_POSITIONS` (4 lanterns; `q_wharf` asks for 3 + talking to Chú Ba)
 * - `BELL_POSITION` (`q_bell` rings the Ancient Bronze Bell)
 * - `LANDMARKS` (10 total; `q_painter` asks for 4, `q_conquer` asks for all 10 + Beacon)
 */
export const QUESTS: readonly QuestDef[] = [
  {
    id: 'q_tea',
    titleVi: 'Hương Trà Làng Cũ',
    giverNpcId: 'bac_nam',
    landmarkId: 'lang_an_yen',
    summaryVi: 'Hái 3 đóa hoa sen ven sông mang về cho Bác Năm ủ ấm trà sen sớm.',
    rewardTextVi: 'Thưởng trà sen thơm nóng dưới gốc đa Làng An Yên.',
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
    rewardTextVi: 'Bến Đò Chiều rực ấm ánh đèn, soi bóng xuống dòng sông lặng.',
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
    rewardTextVi: 'Tiếng chuông trầm ngân vang khắp thung lũng bình yên.',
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
    summaryVi: 'Khám phá 4 danh thắng của Đại Thung Lũng để chia sẻ cảnh sắc cùng Họa Sĩ Minh Khôi.',
    rewardTextVi: 'Bức họa toàn cảnh thung lũng Cố Hương hoàn thành.',
    objectives: [
      {
        id: 'discover_landmarks',
        descriptionVi: 'Khám phá danh thắng của Đại Thung Lũng',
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
    rewardTextVi: 'Tách trà thảo mộc ấm lòng thơm hương sương sớm.',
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
    rewardTextVi: 'Hồi trống rộn rã ngân vang bên khúc sông Chợ Phiên.',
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
    rewardTextVi: 'Cụ Đồ tặng bạn lời chúc xuân an lành dưới tán đào cổ.',
    objectives: [
      {
        id: 'read_poem',
        descriptionVi: 'Đọc Bia Thơ Cổ ở Vườn Đào',
        target: 1,
      },
      {
        id: 'collect_chimes',
        descriptionVi: 'Thu thập chuông gió quanh thung lũng',
        target: Q_BLOSSOM_CHIMES_TARGET,
      },
    ],
  },
  {
    id: 'q_conquer',
    titleVi: 'Chinh Phục Cố Hương',
    giverNpcId: 'bac_nam',
    landmarkId: 'dai_vong_co',
    summaryVi: 'Đặt chân tới đủ 10 danh thắng và thắp sáng ngọn đèn trên đỉnh Đài Vọng Cổ.',
    rewardTextVi: 'Thả đèn hoa đăng bay lên bầu trời đêm Đại Thung Lũng!',
    objectives: [
      {
        id: 'discover_all',
        descriptionVi: 'Khám phá tất cả 10 danh thắng',
        target: TOTAL_LANDMARKS_COUNT,
      },
      {
        id: 'light_beacon',
        descriptionVi: 'Thắp sáng ngọn đèn Đài Vọng Cổ',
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
