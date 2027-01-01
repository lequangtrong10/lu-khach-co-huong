import {
  ALL_RECIPE_IDS,
  type DialogueChoice,
  type DialogueGraph,
  type GameStateSnapshot,
  type LandmarkId,
  type NpcId,
  type QuestId,
  type QuestStatus,
} from '../types';
import { getNpcDefById } from './npcs';

function questStatus(snapshot: GameStateSnapshot, id: QuestId): QuestStatus {
  return snapshot.quests[id]?.status ?? 'available';
}

function numVar(vars: Record<string, string | number | boolean>, key: string): number {
  const v = vars[key];
  return typeof v === 'number' ? v : 0;
}

function boolVar(vars: Record<string, string | number | boolean>, key: string): boolean {
  return vars[key] === true;
}

function hasAnyDish(snapshot: GameStateSnapshot): boolean {
  for (const rId of ALL_RECIPE_IDS) {
    if ((snapshot.inventoryDishes[rId] ?? 0) > 0) return true;
  }
  return false;
}

function makeShareDishChoice(npcName: string, nextNodeId: string): DialogueChoice {
  return {
    id: 'share_dish_offer',
    textVi: `Mời ${npcName} một phần ăn nóng bạn tự nấu.`,
    nextNodeId,
    condition: (_v, s) => hasAnyDish(s),
    onSelectAction: { type: 'set_var', key: '__share_dish__', value: true },
  };
}

/**
 * Rich branching Vietnamese dialogue graphs for ALL 14 named story NPCs.
 * Pure TypeScript predicates and typed `DialogueAction`s — zero `eval()`.
 */
export const DIALOGUE_GRAPHS: Record<NpcId, DialogueGraph> = {
  // 1. BÁC NĂM — Chủ quán trà (Làng An Yên)
  bac_nam: {
    npcId: 'bac_nam',
    entryNodeId: (_vars, snap) => {
      if (questStatus(snap, 'q_conquer') === 'ready') return 'conquer_ready';
      if (questStatus(snap, 'q_tea') === 'ready') return 'tea_ready';
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Chào lữ khách! Ngồi xuống hiên đa làm một chén trà ấm đi nào. Từ Làng An Yên đi xuôi về Nam là cả dải đất Thiên Lý Việt Nam trải dài tới tận biển xanh.',
        choices: [
          {
            id: 'offer_tea',
            textVi: 'Bác đang ủ trà gì mà thơm thế ạ?',
            nextNodeId: 'tea_offer',
            condition: (_v, s) => questStatus(s, 'q_tea') === 'available',
          },
          {
            id: 'check_tea',
            textVi: 'Cháu vẫn đang đi tìm hoa sen cho bác đây ạ.',
            nextNodeId: 'tea_active',
            condition: (_v, s) => questStatus(s, 'q_tea') === 'active',
          },
          {
            id: 'offer_courier',
            textVi: 'Bác có cần gửi thư gì vào phương Nam không ạ?',
            nextNodeId: 'courier_offer',
            condition: (_v, s) => questStatus(s, 'q_courier_letter') === 'available',
          },
          {
            id: 'check_courier',
            textVi: 'Cháu đang mang bức thư Thiên Lý vào Trạm Dịch Nam Bộ đây ạ.',
            nextNodeId: 'courier_active',
            condition: (_v, s) => questStatus(s, 'q_courier_letter') === 'active',
          },
          makeShareDishChoice('Bác Năm', 'dish_thanks'),
          {
            id: 'open_cook',
            textVi: 'Cho cháu mượn bếp trà nấu một món nóng nhé.',
            nextNodeId: null,
            onSelectAction: { type: 'open_activity', activity: 'cook' },
          },
          {
            id: 'ask_conquer',
            textVi: 'Cháu muốn nghe bác kể về cả 24 danh thắng.',
            nextNodeId: 'conquer_info',
          },
          {
            id: 'rest_tea',
            textVi: 'Cho cháu ngồi nghỉ uống trà tới chiều hoàng hôn.',
            nextNodeId: 'tea_rest_done',
            onSelectAction: { type: 'rest_time', targetHour: 17.5 },
          },
          {
            id: 'bye',
            textVi: 'Cháu chào bác, cháu đi dạo quanh làng chút.',
            nextNodeId: null,
          },
        ],
      },
      tea_offer: {
        id: 'tea_offer',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Ấm trà sen sáng đấy! Nếu cháu rảnh dạo ra ven sông gần Cầu Đá Rêu và Bến Đò Chiều, hái giúp bác 3 đóa hoa sen sớm nhé?',
        choices: [
          {
            id: 'accept_tea',
            textVi: 'Dạ được ạ, để cháu ra bờ sông hái sen về cho bác!',
            nextNodeId: 'tea_accepted',
            onSelectAction: { type: 'start_quest', questId: 'q_tea' },
          },
          {
            id: 'later_tea',
            textVi: 'Cháu thong thả dạo quanh rồi quay lại giúp bác sau nhé.',
            nextNodeId: 'root',
          },
        ],
      },
      tea_accepted: {
        id: 'tea_accepted',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi: 'Cứ chậm rãi ngắm cảnh dọc đường nhé. Hoa sen hay nở ngay sát mép nước ở Cầu Đá Rêu, Bến Đò Chiều và Chợ Phiên.',
        choices: [{ id: 'tea_acc_bye', textVi: 'Cháu nhớ rồi, cảm ơn bác!', nextNodeId: null }],
      },
      tea_active: {
        id: 'tea_active',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi: 'Dọc bờ sông hướng Đông từ làng lên Cầu Đá Rêu là có hoa sen nở sớm, hái đủ 3 đóa rồi ghé bác thưởng trà nhé.',
        choices: [
          { id: 'tea_act_back', textVi: 'Dạ, cháu hỏi bác chuyện khác chút nhé.', nextNodeId: 'root' },
          { id: 'tea_act_bye', textVi: 'Cháu đi tìm tiếp ngay đây ạ.', nextNodeId: null },
        ],
      },
      tea_ready: {
        id: 'tea_ready',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi: 'Ôi, 3 đóa hoa sen còn đọng nguyên sương sớm! Bác vừa nhóm sẵn bếp than hồng, mời cháu ngồi đây nhấp chén trà sen nóng cho ấm lòng.',
        choices: [
          {
            id: 'complete_tea',
            textVi: 'Gửi bác 3 đóa sen và thưởng chén trà nóng (+40 xu)!',
            nextNodeId: 'tea_completed',
            onSelectAction: { type: 'complete_quest', questId: 'q_tea' },
          },
        ],
      },
      tea_completed: {
        id: 'tea_completed',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi: 'Hương sen thoang thoảng quyện với hơi sương thế này mới đúng vị quê nhà. Sau này đi mỏi chân ở đâu, cứ quay về gốc đa này nhé.',
        choices: [
          { id: 'tea_done_root', textVi: 'Nghe ấm lòng quá bác ạ!', nextNodeId: 'root' },
          { id: 'tea_done_bye', textVi: 'Cháu cảm ơn bác nhiều lắm.', nextNodeId: null },
        ],
      },
      courier_offer: {
        id: 'courier_offer',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Bác có bức thư gia đình muốn gửi vào Trạm Dịch Nam Bộ tận phương Nam. Cháu cầm giúp bác ghé Quán Trọ Đêm Mưa đóng dấu với Bà Chủ Trọ, rồi giao tận tay Trạm Trưởng Minh nhé? Bác gửi cháu 120 xu thù lao!',
        choices: [
          {
            id: 'accept_courier',
            textVi: 'Cháu nhận bức thư Thiên Lý này! Nhất định giao tận nơi.',
            nextNodeId: 'courier_accepted',
            onSelectAction: { type: 'start_quest', questId: 'q_courier_letter' },
          },
          { id: 'later_courier', textVi: 'Để cháu chuẩn bị thêm hành trang rồi quay lại nhận nhé.', nextNodeId: 'root' },
        ],
      },
      courier_accepted: {
        id: 'courier_accepted',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi: 'Chân cứng đá mềm nhé cháu! Đi qua Đài Vọng Cổ và Nhà Rường Cố Đô là tới Quán Trọ Đêm Mưa, sau đó xuôi Nam tới Trạm Dịch.',
        choices: [{ id: 'courier_acc_bye', textVi: 'Cháu lên đường ngay đây!', nextNodeId: null }],
      },
      courier_active: {
        id: 'courier_active',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi: 'Nhớ ghé Bà Chủ Trọ tại Quán Trọ Đêm Mưa để đóng dấu thư trước khi tới Trạm Trưởng Minh ở Trạm Dịch Nam Bộ nhé!',
        choices: [
          { id: 'courier_act_back', textVi: 'Cháu nhớ rồi, cảm ơn bác.', nextNodeId: 'root' },
          { id: 'courier_act_bye', textVi: 'Cháu đi tiếp đây ạ.', nextNodeId: null },
        ],
      },
      conquer_info: {
        id: 'conquer_info',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Thiên Lý Việt Nam trải rộng 24 danh thắng qua Bắc – Trung – Nam và non cao: từ Làng An Yên, Đình Làng Cổ, Làng Gốm Bát Tràng, Miếu Cổ Sương Mù tới phố Hội đèn lồng, Tháp Cổ Chăm Pa, Chợ Nổi Miền Tây và Vịnh Biển Ngọc.',
        choices: [
          { id: 'conquer_back', textVi: 'Cháu sẽ đi ngắm hết từng nơi một.', nextNodeId: 'root' },
          { id: 'conquer_bye', textVi: 'Hành trình thật đáng mong chờ!', nextNodeId: null },
        ],
      },
      conquer_ready: {
        id: 'conquer_ready',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Cháu đã đặt chân tới cả 24 danh thắng và thắp sáng ngọn đèn Đài Vọng Cổ rồi ư? Để bác thả một chiếc đèn trời chúc phúc cho hành trình Thiên Lý vĩ đại này!',
        choices: [
          {
            id: 'complete_conquer',
            textVi: 'Cùng Bác Năm thả đèn hoa đăng lên trời!',
            nextNodeId: 'conquer_done',
            onSelectAction: { type: 'complete_quest', questId: 'q_conquer' },
          },
        ],
      },
      conquer_done: {
        id: 'conquer_done',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi: 'Non sông gấm vóc mãi mở cửa đón cháu về. Giữa đời vội vã, nhớ giữ trong lòng hương trà và ánh đèn dịu dàng này nhé.',
        choices: [
          { id: 'conquer_done_lantern', textVi: 'Thả thêm một chiếc đèn trời nữa.', nextNodeId: null, onSelectAction: { type: 'release_lantern' } },
          { id: 'conquer_done_bye', textVi: 'Cảm ơn bác và cả Làng An Yên.', nextNodeId: null },
        ],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi: 'Chà, món cháu nấu thơm ngon ấm bụng quá! Quê mình quý nhất là tấm lòng sẻ chia như thế này đấy.',
        choices: [{ id: 'dish_back', textVi: 'Cháu vui lắm ạ!', nextNodeId: 'root' }],
      },
      tea_rest_done: {
        id: 'tea_rest_done',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi: 'Chiều buông màu hổ phách rồi đấy. Giờ này đi dạo ra Cầu Đá Rêu hay Bến Đò Chiều ngắm hoàng hôn là đẹp nhất!',
        choices: [{ id: 'rest_bye', textVi: 'Cảm ơn bác, cháu đi ngắm chiều đây!', nextNodeId: null }],
      },
    },
  },

  // 2. CÔ MÂY — Thợ dệt lụa (Làng An Yên)
  co_may: {
    npcId: 'co_may',
    entryNodeId: 'root',
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Cô Mây',
        speakerTitleVi: 'Thợ dệt lụa',
        textVi: 'Chào bạn nhé! Nghe tiếng khung cửi lách cách có làm bạn thấy yên bình không? Nắng hôm nay dịu quá, phơi lụa vàng óng cả sân.',
        choices: [
          { id: 'ask_silk', textVi: 'Cô lấy màu đâu mà nhuộm lụa đẹp thế ạ?', nextNodeId: 'silk_colors' },
          makeShareDishChoice('Cô Mây', 'dish_thanks'),
          { id: 'ask_rest_dawn', textVi: 'Cho cháu ngắm nắng sớm ngày mai được không cô?', nextNodeId: 'dawn_rest', onSelectAction: { type: 'rest_time', targetHour: 6.2 } },
          { id: 'bye', textVi: 'Cháu chúc cô dệt được nhiều tấm lụa đẹp!', nextNodeId: null },
        ],
      },
      silk_colors: {
        id: 'silk_colors',
        speakerNameVi: 'Cô Mây',
        speakerTitleVi: 'Thợ dệt lụa',
        textVi: 'Toàn màu từ cỏ cây thôi: sắc vàng lấy từ rơm lúa chín, xanh ngọc nhờ lá chàm của Bà Tư trong Rừng Trúc Sương, còn hồng phấn ướp từ cánh sen sớm.',
        choices: [
          { id: 'silk_back', textVi: 'Màu sắc tự nhiên bao giờ cũng dịu mắt nhất.', nextNodeId: 'root' },
          { id: 'silk_bye', textVi: 'Cảm ơn cô Mây nhé!', nextNodeId: null },
        ],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Cô Mây',
        speakerTitleVi: 'Thợ dệt lụa',
        textVi: 'Ôi cảm ơn bạn hiền! Ngồi dệt lụa cả buổi được mời món ngon thế này ấm lòng quá đi mất.',
        choices: [{ id: 'dish_back', textVi: 'Chúc cô luôn vui khỏe!', nextNodeId: 'root' }],
      },
      dawn_rest: {
        id: 'dawn_rest',
        speakerNameVi: 'Cô Mây',
        speakerTitleVi: 'Thợ dệt lụa',
        textVi: 'Sương sớm vừa tan rồi kìa! Chúc bạn một ngày mới thật thong dong.',
        choices: [{ id: 'dawn_bye', textVi: 'Chào buổi sáng cô Mây!', nextNodeId: null }],
      },
    },
  },

  // 3. CHÚ BA — Thợ mộc & đèn lồng (Làng An Yên)
  chu_ba: {
    npcId: 'chu_ba',
    entryNodeId: (vars, snap) => {
      if (questStatus(snap, 'q_wharf') === 'active' && !boolVar(vars, 'chu_ba_gave_oil')) {
        return 'give_oil';
      }
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi: 'Chào lữ khách! Chú đang vót mấy nan trúc làm đèn lồng. Mùi gỗ mít mới bào thơm lừng cả góc sân phải không?',
        choices: [
          {
            id: 'ask_oil_hint',
            textVi: 'Bến Đò Chiều có cần dầu thắp đèn không chú?',
            nextNodeId: 'oil_general',
            condition: (vars) => !boolVar(vars, 'chu_ba_gave_oil'),
          },
          makeShareDishChoice('Chú Ba', 'dish_thanks'),
          { id: 'ask_craft', textVi: 'Chú làm đèn lồng khó không ạ?', nextNodeId: 'lantern_craft' },
          { id: 'bye', textVi: 'Cháu chào chú Ba nhé.', nextNodeId: null },
        ],
      },
      give_oil: {
        id: 'give_oil',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi: 'À! Ông Hai dưới Bến Đò Chiều nhờ cháu lên lấy dầu trẩu đúng không? Chú ép sẵn hũ dầu mới đây rồi. Cháu mang xuống thắp sáng 3 chiếc đèn trên cầu gỗ nhé!',
        choices: [
          {
            id: 'take_oil',
            textVi: 'Dạ cháu cảm ơn chú Ba, cháu mang xuống bến ngay!',
            nextNodeId: 'oil_given_confirm',
            onSelectAction: { type: 'set_var', key: 'chu_ba_gave_oil', value: true },
          },
        ],
      },
      oil_given_confirm: {
        id: 'oil_given_confirm',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi: 'Đi theo đường hướng Đông Bắc qua Cầu Đá Rêu là tới Bến Đò Chiều. Gửi lời hỏi thăm ông Hai giùm chú nhé!',
        choices: [{ id: 'oil_conf_bye', textVi: 'Cháu nhớ rồi, chào chú!', nextNodeId: null }],
      },
      oil_general: {
        id: 'oil_general',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi: 'Chú luôn dành sẵn dầu đèn cho ông Hai dưới Bến Đò Chiều. Nếu cháu định ghé bến thì cầm sẵn một hũ mang xuống giúp ông nhé!',
        choices: [
          {
            id: 'take_oil_early',
            textVi: 'Dạ cho cháu cầm hũ dầu mang giúp ông Hai luôn!',
            nextNodeId: 'oil_given_confirm',
            onSelectAction: { type: 'set_var', key: 'chu_ba_gave_oil', value: true },
          },
          { id: 'skip_oil_early', textVi: 'Để lát gặp ông Hai rồi cháu quay lại hỏi chú.', nextNodeId: 'root' },
        ],
      },
      lantern_craft: {
        id: 'lantern_craft',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi: 'Nan trúc phơi đủ nắng mới dẻo, giấy dó phết nhẹ thì ánh đèn tỏa ra vàng ấm chứ không chói mắt.',
        choices: [{ id: 'craft_back', textVi: 'Cảm ơn chú chia sẻ!', nextNodeId: 'root' }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi: 'Ngon quá cháu ơi! Chú quý nhất là tấm lòng sẻ chia giữa lữ khách với dân làng thế này đấy.',
        choices: [{ id: 'dish_back', textVi: 'Cháu cảm ơn chú Ba!', nextNodeId: 'root' }],
      },
    },
  },

  // 4. BÉ LÚA — Đứa trẻ hiếu kỳ (Làng An Yên)
  be_lua: {
    npcId: 'be_lua',
    entryNodeId: 'root',
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Bé Lúa',
        speakerTitleVi: 'Đứa trẻ hiếu kỳ',
        textVi: 'Ơi ơi chú lữ khách! Cháu đang đếm xem gió thổi chong chóng quay được bao nhiêu vòng nè! Chú đi chơi cùng không?',
        choices: [
          { id: 'ask_rice', textVi: 'Đồi Lúa Vàng với Đình Làng ở đâu thế Bé Lúa?', nextNodeId: 'rice_hill' },
          makeShareDishChoice('Bé Lúa', 'dish_thanks'),
          { id: 'bye', textVi: 'Cháu chơi vui nhé, nhớ cẩn thận kẻo ngã!', nextNodeId: null },
        ],
      },
      rice_hill: {
        id: 'rice_hill',
        speakerNameVi: 'Bé Lúa',
        speakerTitleVi: 'Đứa trẻ hiếu kỳ',
        textVi: 'Đình Làng Cổ ở ngay phía Tây Bắc có cây đu cao ơi là cao! Còn Đồi Lúa Vàng đi theo đường đất sang Tây Nam là thấy sóng lúa vàng rực luôn ạ!',
        choices: [{ id: 'rice_back', textVi: 'Cảm ơn Bé Lúa nhiều nhé!', nextNodeId: 'root' }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Bé Lúa',
        speakerTitleVi: 'Đứa trẻ hiếu kỳ',
        textVi: 'Oa, ngon tuyệt cú mèo luôn! Em cảm ơn anh/chị nhiều lắm ạ!',
        choices: [{ id: 'dish_back', textVi: 'Ăn chậm thôi kẻo nghẹn nhé!', nextNodeId: 'root' }],
      },
    },
  },

  // 5. ÔNG HAI — Người lái đò (Bến Đò Chiều)
  ong_hai: {
    npcId: 'ong_hai',
    entryNodeId: (_vars, snap) => (questStatus(snap, 'q_wharf') === 'ready' ? 'wharf_ready' : 'root'),
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi: 'Mặt sông chiều nay phẳng lặng như gương soi. Ngồi trên cầu gỗ này nhìn dòng nước trôi, bao phiền muộn cũng trôi theo hết.',
        choices: [
          { id: 'offer_wharf', textVi: 'Sao mấy chiếc đèn trên bến chưa sáng hả ông?', nextNodeId: 'wharf_offer', condition: (_v, s) => questStatus(s, 'q_wharf') === 'available' },
          { id: 'check_wharf', textVi: 'Về chuyện thắp đèn bến đò ấy ạ...', nextNodeId: 'wharf_active', condition: (_v, s) => questStatus(s, 'q_wharf') === 'active' },
          makeShareDishChoice('Ông Hai', 'dish_thanks'),
          { id: 'open_wish', textVi: 'Cháu muốn thả đèn hoa đăng viết điều ước.', nextNodeId: null, onSelectAction: { type: 'open_activity', activity: 'lantern_wish' } },
          { id: 'rest_dusk', textVi: 'Ngồi nghe nước vỗ mạn thuyền tới tối nhé ông.', nextNodeId: 'wharf_night', onSelectAction: { type: 'rest_time', targetHour: 20.0 } },
          { id: 'bye', textVi: 'Cháu chào ông Hai ạ.', nextNodeId: null },
        ],
      },
      wharf_offer: {
        id: 'wharf_offer',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi: 'Đêm qua sương xuống dày, mấy chiếc đèn trên bến cạn sạch dầu rồi. Cháu ghé hỏi Chú Ba ở Làng An Yên xin hũ dầu mới rồi về thắp sáng 3 chiếc đèn dọc Bến Đò Chiều nhé?',
        choices: [
          { id: 'accept_wharf', textVi: 'Dạ được ạ, cháu sẽ thắp sáng cả bến đò cho ông!', nextNodeId: 'wharf_accepted', onSelectAction: { type: 'start_quest', questId: 'q_wharf' } },
          { id: 'decline_wharf', textVi: 'Lát nữa cháu ngắm sông xong sẽ quay lại nhận lời nhé.', nextNodeId: 'root' },
        ],
      },
      wharf_accepted: {
        id: 'wharf_accepted',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi: 'Chú Ba ở ngay Làng An Yên, còn 4 chiếc đèn nằm dọc trên cầu gỗ và đầu bến. Thắp sáng đủ 3 chiếc là cả khúc sông rực ấm rồi.',
        choices: [{ id: 'wharf_acc_bye', textVi: 'Cháu đi ngay đây ông!', nextNodeId: null }],
      },
      wharf_active: {
        id: 'wharf_active',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi: 'Cháu nhớ ghé gặp Chú Ba ở Làng An Yên lấy dầu trẩu rồi bấm E thắp sáng 3 chiếc đèn lồng dọc cầu gỗ nhé.',
        choices: [
          { id: 'wharf_act_oil_ok', textVi: 'Cháu nhận dầu của Chú Ba rồi, giờ ra thắp đèn thôi!', nextNodeId: 'wharf_oil_ready', condition: (vars) => boolVar(vars, 'chu_ba_gave_oil') },
          { id: 'wharf_act_count', textVi: 'Cháu để ý mấy cột đèn dọc bến nhé.', nextNodeId: 'root', condition: (vars) => numVar(vars, 'lantern_count') >= 0 },
          { id: 'wharf_act_bye', textVi: 'Dạ, để cháu làm ngay đây ạ.', nextNodeId: null },
        ],
      },
      wharf_oil_ready: {
        id: 'wharf_oil_ready',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi: 'Tốt quá! Hũ dầu của chú Ba thơm mùi gỗ mít lắm. Cháu đi dọc cầu gỗ thắp đủ 3 chiếc đèn là bến đò ấm ngay.',
        choices: [{ id: 'wharf_oil_bye', textVi: 'Cháu đi thắp đèn ngay ạ.', nextNodeId: null }],
      },
      wharf_ready: {
        id: 'wharf_ready',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi: 'Nhìn kìa lữ khách! Ba ánh đèn vàng ấm soi xuống mặt nước long lanh quá. Ông thả một chiếc đèn trời cảm ơn cháu nhé!',
        choices: [
          { id: 'complete_wharf', textVi: 'Cùng ông Hai ngắm ánh đèn trên mặt sông (+50 xu).', nextNodeId: 'wharf_done', onSelectAction: { type: 'complete_quest', questId: 'q_wharf' } },
        ],
      },
      wharf_done: {
        id: 'wharf_done',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi: 'Có ánh đèn dẫn lối thì dù trời tối thế nào lòng người vẫn thấy gần nhà. Cảm ơn cháu nhiều lắm!',
        choices: [
          { id: 'wharf_done_lantern', textVi: 'Thả một chiếc đèn trời bên bến sông.', nextNodeId: null, onSelectAction: { type: 'release_lantern' } },
          { id: 'wharf_done_bye', textVi: 'Cháu chào ông Hai nhé.', nextNodeId: null },
        ],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi: 'Ngồi bến sông gió lạnh được bát ăn nóng của cháu ấm cả người!',
        choices: [{ id: 'dish_back', textVi: 'Ông ăn ngon miệng ạ!', nextNodeId: 'root' }],
      },
      wharf_night: {
        id: 'wharf_night',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi: 'Màn đêm buông xuống êm quá. Đom đóm bắt đầu sáng lên ngoài bụi lau kia rồi đấy cháu.',
        choices: [{ id: 'night_bye', textVi: 'Đẹp thật ông ạ!', nextNodeId: null }],
      },
    },
  },

  // 6. BÀ TƯ — Thầy thuốc (Rừng Trúc Sương)
  ba_tu: {
    npcId: 'ba_tu',
    entryNodeId: (_vars, snap) => (questStatus(snap, 'q_herbs') === 'ready' ? 'herbs_ready' : 'root'),
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi: 'Vào trong bóng trúc nghỉ chân đi cháu. Sương sớm ở Rừng Trúc Sương thấm vào hơi thở mát và lành lắm.',
        choices: [
          { id: 'offer_herbs', textVi: 'Bà đang tìm hái loại thảo dược gì thế ạ?', nextNodeId: 'herbs_offer', condition: (_v, s) => questStatus(s, 'q_herbs') === 'available' },
          { id: 'check_herbs', textVi: 'Cháu đang tìm thảo dược trong sương cho bà đây ạ.', nextNodeId: 'herbs_active', condition: (_v, s) => questStatus(s, 'q_herbs') === 'active' },
          makeShareDishChoice('Bà Tư', 'dish_thanks'),
          { id: 'bye', textVi: 'Cháu chào bà Tư nhé.', nextNodeId: null },
        ],
      },
      herbs_offer: {
        id: 'herbs_offer',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi: 'Quanh Rừng Trúc Sương, Đồi Lúa Vàng và chân Chùa Cổ có nhiều nhánh thảo dược quý. Cháu nhặt giúp bà 4 nhánh được không?',
        choices: [
          { id: 'accept_herbs', textVi: 'Dạ được ạ, cháu sẽ gom đủ 4 nhánh về cho bà!', nextNodeId: 'herbs_accepted', onSelectAction: { type: 'start_quest', questId: 'q_herbs' } },
          { id: 'decline_herbs', textVi: 'Để cháu dạo thêm một chút rồi quay lại giúp bà nhé.', nextNodeId: 'root' },
        ],
      },
      herbs_accepted: {
        id: 'herbs_accepted',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi: 'Thảo dược tỏa ánh sáng ngọc dịu nhẹ dưới tán trúc và ven đường đá. Nhặt đủ 4 nhánh thì quay về am trúc bà mời trà nhé.',
        choices: [{ id: 'herbs_acc_bye', textVi: 'Dạ, cháu đi tìm ngay đây ạ!', nextNodeId: null }],
      },
      herbs_active: {
        id: 'herbs_active',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi: 'Cháu cứ thong thả tìm quanh Rừng Trúc, Miếu Cổ, Đồi Lúa và chân Chùa Cổ nhé.',
        choices: [{ id: 'herbs_act_bye', textVi: 'Cháu đi hái tiếp ngay đây.', nextNodeId: null }],
      },
      herbs_ready: {
        id: 'herbs_ready',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi: 'Ôi thơm quá! Đủ cả bốn vị thảo dược tươi nguyên sương sớm. Bà cảm ơn cháu nhiều lắm!',
        choices: [
          { id: 'complete_herbs', textVi: 'Gửi bà Tư 4 nhánh thảo dược quý (+50 xu).', nextNodeId: 'herbs_done', onSelectAction: { type: 'complete_quest', questId: 'q_herbs' } },
        ],
      },
      herbs_done: {
        id: 'herbs_done',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi: 'Chúc cháu bước chân đi đâu cũng nhẹ nhàng bình an.',
        choices: [{ id: 'herbs_done_bye', textVi: 'Cháu chào bà Tư đi tiếp nhé.', nextNodeId: null }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi: 'Chà, món này vừa ngon vừa bổ dưỡng! Bà cảm ơn tấm lòng hiếu khách của cháu nhé.',
        choices: [{ id: 'dish_back', textVi: 'Cháu mừng bà thích ạ!', nextNodeId: 'root' }],
      },
    },
  },

  // 7. TIỂU SƯ TỊNH TÂM — Chú tiểu giữ chùa (Chùa Cổ Đỉnh Mây)
  tieu_su: {
    npcId: 'tieu_su',
    entryNodeId: (_vars, snap) => (questStatus(snap, 'q_bell') === 'ready' ? 'bell_ready' : 'root'),
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi: 'A di đà Phật. Thí chủ leo lên tận sân Chùa Cổ Đỉnh Mây chắc hẳn đã mỏi chân. Mời thí chủ vào chính điện thắp hương hoặc xin quẻ bình an.',
        choices: [
          { id: 'offer_bell', textVi: 'Con có thể thỉnh chiếc chuông lớn kia không ạ?', nextNodeId: 'bell_offer', condition: (_v, s) => questStatus(s, 'q_bell') === 'available' },
          { id: 'check_bell', textVi: 'Con chuẩn bị ra thỉnh Đại Hồng Chung đây ạ.', nextNodeId: 'bell_active', condition: (_v, s) => questStatus(s, 'q_bell') === 'active' },
          { id: 'open_fortune', textVi: 'Con xin gieo một quẻ xăm cầu bình an.', nextNodeId: null, onSelectAction: { type: 'open_activity', activity: 'fortune' } },
          makeShareDishChoice('Tiểu Sư', 'dish_thanks'),
          { id: 'bye', textVi: 'Con chào Tiểu Sư ạ.', nextNodeId: null },
        ],
      },
      bell_offer: {
        id: 'bell_offer',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi: 'Duyên lành lắm ạ! Thí chủ hãy thỉnh một tiếng Đại Hồng Chung cầu bình an cho khắp non sông nhé.',
        choices: [
          { id: 'accept_bell', textVi: 'Vâng, con xin nguyện thỉnh một tiếng chuông bình an.', nextNodeId: 'bell_accepted', onSelectAction: { type: 'start_quest', questId: 'q_bell' } },
          { id: 'decline_bell', textVi: 'Để con ngắm sân chùa thêm một chút rồi quay lại nhé.', nextNodeId: 'root' },
        ],
      },
      bell_accepted: {
        id: 'bell_accepted',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi: 'Gác chuông nằm ngay phía phải sân chùa. Thí chủ lại gần bấm E thỉnh chuông, rồi quay về trò chuyện nhé.',
        choices: [{ id: 'bell_acc_bye', textVi: 'Con xin đi thỉnh chuông.', nextNodeId: null }],
      },
      bell_active: {
        id: 'bell_active',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi: 'Đại Hồng Chung treo ở gác gỗ bên cạnh chính điện. Lắng lòng lại rồi thỉnh một tiếng thật tròn nhé.',
        choices: [{ id: 'bell_act_bye', textVi: 'Con cảm ơn Tiểu Sư.', nextNodeId: null }],
      },
      bell_ready: {
        id: 'bell_ready',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi: 'A di đà Phật... tiếng chuông lúc nãy trầm ấm và ngân xa quá. Cảm ơn thí chủ đã gửi lời chúc bình an tới non sông.',
        choices: [
          { id: 'complete_bell', textVi: 'Lắng nghe dư âm tiếng chuông cùng Tiểu Sư (+45 xu).', nextNodeId: 'bell_done', onSelectAction: { type: 'complete_quest', questId: 'q_bell' } },
        ],
      },
      bell_done: {
        id: 'bell_done',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi: 'Khi nào muốn buông bớt muộn phiền, cứ trở lại sân chùa này nhé.',
        choices: [{ id: 'bell_done_bye', textVi: 'Con chào Tiểu Sư.', nextNodeId: null }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi: 'A di đà Phật, công đức thí chủ thật đáng quý!',
        choices: [{ id: 'dish_back', textVi: 'Con cảm ơn Tiểu Sư.', nextNodeId: 'root' }],
      },
    },
  },

  // 8. MINH KHÔI — Họa sĩ lữ hành (Cầu Đá Rêu)
  minh_khoi: {
    npcId: 'minh_khoi',
    entryNodeId: (_vars, snap) => (questStatus(snap, 'q_painter') === 'ready' ? 'painter_ready' : 'root'),
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi: 'Chào người đồng hành! Tôi đang gom cảnh sắc Thiên Lý vào cuộn giấy dó. Trên mỗi danh thắng đều có góc ký họa đẹp lắm đấy!',
        choices: [
          { id: 'offer_painter', textVi: 'Bức họa của anh còn thiếu những góc nào ạ?', nextNodeId: 'painter_offer', condition: (_v, s) => questStatus(s, 'q_painter') === 'available' },
          { id: 'check_painter', textVi: 'Tôi đang khám phá thêm các danh thắng đây.', nextNodeId: 'painter_active', condition: (_v, s) => questStatus(s, 'q_painter') === 'active' },
          makeShareDishChoice('Minh Khôi', 'dish_thanks'),
          { id: 'bye', textVi: 'Chúc anh vẽ được bức tranh ưng ý!', nextNodeId: null },
        ],
      },
      painter_offer: {
        id: 'painter_offer',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi: 'Nếu bạn đi qua và kích hoạt bia đá tại ít nhất 4 danh thắng, hãy kể tôi nghe cảm nhận về ánh sáng và gió nơi ấy nhé?',
        choices: [
          { id: 'accept_painter', textVi: 'Nhất trí! Tôi sẽ đi khám phá 4 danh thắng cho anh.', nextNodeId: 'painter_accepted', onSelectAction: { type: 'start_quest', questId: 'q_painter' } },
          { id: 'decline_painter', textVi: 'Để tôi thong thả dạo bước thêm rồi quay lại nhé.', nextNodeId: 'root' },
        ],
      },
      painter_accepted: {
        id: 'painter_accepted',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi: 'Mở bản đồ (phím M) để định hướng tới các danh thắng nhé!',
        choices: [{ id: 'paint_acc_bye', textVi: 'Hẹn gặp lại anh!', nextNodeId: null }],
      },
      painter_active: {
        id: 'painter_active',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi: 'Hãy đặt chân tới đủ 4 danh thắng của Thiên Lý Việt Nam rồi quay lại gặp tôi nhé!',
        choices: [{ id: 'paint_act_bye', textVi: 'Chào họa sĩ!', nextNodeId: null }],
      },
      painter_ready: {
        id: 'painter_ready',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi: 'Ánh mắt bạn sáng hẳn lên rồi kìa! Nghe bạn kể lại sắc rêu trên cầu, mùi lúa chín và phố đèn lồng, bức họa của tôi có hồn trọn vẹn.',
        choices: [
          { id: 'complete_painter', textVi: 'Chiêm ngưỡng bức họa hoàn thành (+55 xu).', nextNodeId: 'painter_done', onSelectAction: { type: 'complete_quest', questId: 'q_painter' } },
        ],
      },
      painter_done: {
        id: 'painter_done',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi: 'Nhớ dừng chân ký họa để sưu tầm trọn bộ ca dao ba miền nhé!',
        choices: [{ id: 'paint_done_bye', textVi: 'Hẹn gặp lại họa sĩ!', nextNodeId: null }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi: 'Ôi tuyệt quá, có năng lượng lại thêm cảm hứng vẽ cả ngày!',
        choices: [{ id: 'dish_back', textVi: 'Chúc anh nhiều tranh đẹp!', nextNodeId: 'root' }],
      },
    },
  },

  // 9. CÔ ĐÀO — Chủ sạp gốm cổ (Chợ Phiên Ven Sông)
  co_dao: {
    npcId: 'co_dao',
    entryNodeId: (_vars, snap) => (questStatus(snap, 'q_market') === 'ready' ? 'market_ready' : 'root'),
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi: 'Chào lữ khách ghé Chợ Phiên Ven Sông! Mua gốm Bát Tràng hay vải lụa ở Bắc mang vô Trung – Nam bán lời lắm đấy!',
        choices: [
          { id: 'open_trade', textVi: 'Cho cháu xem sạp hàng & trang bị đi đường.', nextNodeId: null, onSelectAction: { type: 'open_activity', activity: 'trade' } },
          { id: 'offer_market', textVi: 'Sạp cô có cần chuẩn bị gì cho hội chợ chiều nay không ạ?', nextNodeId: 'market_offer', condition: (_v, s) => questStatus(s, 'q_market') === 'available' },
          { id: 'check_market', textVi: 'Cháu đang gom gỗ khắc và chuẩn bị đánh trống hội đây ạ.', nextNodeId: 'market_active', condition: (_v, s) => questStatus(s, 'q_market') === 'active' },
          makeShareDishChoice('Cô Đào', 'dish_thanks'),
          { id: 'bye', textVi: 'Cháu dạo quanh chợ chút nhé cô Đào!', nextNodeId: null },
        ],
      },
      market_offer: {
        id: 'market_offer',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi: 'Để mở hội Chợ Phiên thật ấm, tôi cần 3 mảnh gỗ khắc cổ làm thẻ trưng bày và một hồi Trống hội vang giữa sân chợ. Bạn giúp tôi một tay nhé?',
        choices: [
          { id: 'accept_market', textVi: 'Dạ được ạ! Cháu sẽ gom 3 mảnh gỗ khắc và đánh trống hội.', nextNodeId: 'market_accepted', onSelectAction: { type: 'start_quest', questId: 'q_market' } },
          { id: 'decline_market', textVi: 'Để cháu ngắm chợ thêm chút rồi quay lại nhé.', nextNodeId: 'root' },
        ],
      },
      market_accepted: {
        id: 'market_accepted',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi: 'Chiếc Trống hội nằm ngay giữa sân chợ, lại gần bấm E đánh vang một tiếng nhé!',
        choices: [{ id: 'market_acc_bye', textVi: 'Cháu đi ngay đây cô Đào!', nextNodeId: null }],
      },
      market_active: {
        id: 'market_active',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi: 'Cứ thong thả gom đủ 3 mảnh gỗ khắc cổ rồi đánh Trống hội giữa sân Chợ Phiên nhé.',
        choices: [{ id: 'market_act_bye', textVi: 'Cháu đi tìm tiếp đây ạ.', nextNodeId: null }],
      },
      market_ready: {
        id: 'market_ready',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi: 'Ôi! Hồi trống vừa rồi vang vọng khắp khúc sông! Ba mảnh gỗ khắc cổ lại tinh xảo quá. Tôi gửi bạn phần thưởng giữ duyên Chợ Phiên!',
        choices: [
          { id: 'complete_market', textVi: 'Gửi cô Đào 3 mảnh gỗ khắc (+60 xu).', nextNodeId: 'market_done', onSelectAction: { type: 'complete_quest', questId: 'q_market' } },
        ],
      },
      market_done: {
        id: 'market_done',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi: 'Lúc nào muốn buôn đặc sản hay đánh trống hội, bạn cứ ghé lại sân Chợ Phiên nhé!',
        choices: [{ id: 'market_done_bye', textVi: 'Cháu chào cô Đào nhé.', nextNodeId: null }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi: 'Ôi thơm ngon quá! Chúc bạn buôn may bán đắt khắp ba miền!',
        choices: [{ id: 'dish_back', textVi: 'Cảm ơn cô Đào!', nextNodeId: 'root' }],
      },
    },
  },

  // 10. CỤ ĐỒ THANH — Học giả vườn đào (Vườn Đào Thư Các)
  cu_do: {
    npcId: 'cu_do',
    entryNodeId: (_vars, snap) => (questStatus(snap, 'q_blossom') === 'ready' ? 'blossom_ready' : 'root'),
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi: 'A, có khách quý ghé Thư Các giữa mùa đào nở! Mời bước nhẹ chân kẻo làm giật mình mấy cánh hoa hồng vừa đậu trên thềm đá.',
        choices: [
          { id: 'offer_blossom', textVi: 'Thưa cụ, ở Vườn Đào có điều gì thú vị nhất ạ?', nextNodeId: 'blossom_offer', condition: (_v, s) => questStatus(s, 'q_blossom') === 'available' },
          { id: 'check_blossom', textVi: 'Cháu đang đọc Bia Thơ Cổ và tìm chuông gió cho cụ ạ.', nextNodeId: 'blossom_active', condition: (_v, s) => questStatus(s, 'q_blossom') === 'active' },
          makeShareDishChoice('Cụ Đồ', 'dish_thanks'),
          { id: 'bye', textVi: 'Cháu chào cụ Đồ Thanh ạ.', nextNodeId: null },
        ],
      },
      blossom_offer: {
        id: 'blossom_offer',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi: 'Cổ nhân có dựng tấm Bia Thơ Cổ ngoài sân đào. Nếu cháu đọc bài thơ ấy rồi nhặt giúp lão 2 chiếc chuông gió, lão xin tặng cháu lời chúc xuân ngàn năm!',
        choices: [
          { id: 'accept_blossom', textVi: 'Dạ cháu rất sẵn lòng ạ!', nextNodeId: 'blossom_accepted', onSelectAction: { type: 'start_quest', questId: 'q_blossom' } },
          { id: 'decline_blossom', textVi: 'Cháu xin phép dạo ngắm hoa đào thêm chút nhé.', nextNodeId: 'root' },
        ],
      },
      blossom_accepted: {
        id: 'blossom_accepted',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi: 'Tấm Bia Thơ Cổ đứng ngay phía Nam sân Thư Các dưới tán đào. Chuông gió hay treo quanh Gác Đào, Rừng Trúc và Chùa Cổ.',
        choices: [{ id: 'blossom_acc_bye', textVi: 'Cháu nhớ rồi, cảm ơn cụ!', nextNodeId: null }],
      },
      blossom_active: {
        id: 'blossom_active',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi: 'Lại gần Bia Thơ Cổ bấm E để đọc và gom đủ 2 chiếc chuông gió nhé.',
        choices: [{ id: 'blossom_act_bye', textVi: 'Dạ cháu đi ngay đây ạ.', nextNodeId: null }],
      },
      blossom_ready: {
        id: 'blossom_ready',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi: 'Tâm ý cháu thật thanh tao! Xin chúc cháu bốn mùa an yên, bước chân đi đâu cũng gặp duyên lành.',
        choices: [
          { id: 'complete_blossom', textVi: 'Gửi cụ 2 chiếc chuông gió (+50 xu).', nextNodeId: 'blossom_done', onSelectAction: { type: 'complete_quest', questId: 'q_blossom' } },
        ],
      },
      blossom_done: {
        id: 'blossom_done',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi: 'Chiếu thư pháp trong Thư Các luôn trải sẵn cho cháu nghỉ chân.',
        choices: [{ id: 'blossom_done_bye', textVi: 'Cháu chào cụ đi thưởng ngoạn tiếp.', nextNodeId: null }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi: 'Món ngon giữa vườn hoa đào rơi, thật đúng phong vị thanh tao!',
        choices: [{ id: 'dish_back', textVi: 'Cháu cảm ơn cụ Đồ!', nextNodeId: 'root' }],
      },
    },
  },

  // 11. ÔNG ĐỊA — Thần giữ miếu cổ (Miếu Cổ Sương Mù) — q_mieu_co
  ong_dia: {
    npcId: 'ong_dia',
    entryNodeId: (_vars, snap) => (questStatus(snap, 'q_mieu_co') === 'ready' ? 'mieu_ready' : 'root'),
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Ông Địa',
        speakerTitleVi: 'Thần giữ miếu cổ',
        textVi: 'Khà khà! Chào cháu hiền ghé Miếu Cổ Sương Mù. Giữa màn sương rừng trúc này có chiếc ống xăm linh thiêng lắm đấy!',
        choices: [
          { id: 'offer_mieu', textVi: 'Ông Địa có chuyện gì muốn nhờ cháu không ạ?', nextNodeId: 'mieu_offer', condition: (_v, s) => questStatus(s, 'q_mieu_co') === 'available' },
          { id: 'check_mieu', textVi: 'Cháu đang chuẩn bị thảo dược và thắp hương cầu phúc đây ạ.', nextNodeId: 'mieu_active', condition: (_v, s) => questStatus(s, 'q_mieu_co') === 'active' },
          { id: 'open_fortune', textVi: 'Cho cháu xin một quẻ xăm lấy may đầu đường.', nextNodeId: null, onSelectAction: { type: 'open_activity', activity: 'fortune' } },
          makeShareDishChoice('Ông Địa', 'dish_thanks'),
          { id: 'bye', textVi: 'Cháu chào Ông Địa ạ!', nextNodeId: null },
        ],
      },
      mieu_offer: {
        id: 'mieu_offer',
        speakerNameVi: 'Ông Địa',
        speakerTitleVi: 'Thần giữ miếu cổ',
        textVi: 'Đêm nay sương dày quá, cháu gom giúp ta 3 nhánh thảo dược quý và thắp một nén hương hoặc thả chiếc đèn hoa đăng chúc phúc nhé. Ta sẽ ban lộc 70 xu!',
        choices: [
          { id: 'accept_mieu', textVi: 'Dạ cháu nhận lời ngay ạ!', nextNodeId: 'mieu_accepted', onSelectAction: { type: 'start_quest', questId: 'q_mieu_co' } },
          { id: 'later_mieu', textVi: 'Để cháu dạo ngắm miếu cổ chút rồi quay lại nhé.', nextNodeId: 'root' },
        ],
      },
      mieu_accepted: {
        id: 'mieu_accepted',
        speakerNameVi: 'Ông Địa',
        speakerTitleVi: 'Thần giữ miếu cổ',
        textVi: 'Vào trong miếu thắp hương hoặc ra bến sông thả một chiếc đèn trời cũng được cả. Khà khà, đi chậm thôi cháu!',
        choices: [{ id: 'mieu_acc_bye', textVi: 'Dạ cháu đi ngay ạ!', nextNodeId: null }],
      },
      mieu_active: {
        id: 'mieu_active',
        speakerNameVi: 'Ông Địa',
        speakerTitleVi: 'Thần giữ miếu cổ',
        textVi: 'Cần đủ 3 nhánh thảo dược và một nén hương hoặc hoa đăng chúc phúc nhé cháu.',
        choices: [{ id: 'mieu_act_bye', textVi: 'Cháu nhớ rồi ạ.', nextNodeId: null }],
      },
      mieu_ready: {
        id: 'mieu_ready',
        speakerNameVi: 'Ông Địa',
        speakerTitleVi: 'Thần giữ miếu cổ',
        textVi: 'Khà khà! Đom đóm quanh miếu sáng bừng lên đón phúc lành rồi kìa! Ta ban cho cháu lộc đường xa bình an vạn dặm!',
        choices: [
          { id: 'complete_mieu', textVi: 'Đón nhận lộc bình an của Ông Địa (+70 xu)!', nextNodeId: 'mieu_done', onSelectAction: { type: 'complete_quest', questId: 'q_mieu_co' } },
        ],
      },
      mieu_done: {
        id: 'mieu_done',
        speakerNameVi: 'Ông Địa',
        speakerTitleVi: 'Thần giữ miếu cổ',
        textVi: 'Đi đường gặp mưa gặp gió cứ nhớ ghé vào miếu trú chân nhé cháu!',
        choices: [{ id: 'mieu_done_bye', textVi: 'Cháu cảm ơn Ông Địa nhiều lắm!', nextNodeId: null }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Ông Địa',
        speakerTitleVi: 'Thần giữ miếu cổ',
        textVi: 'Khà khà, thơm lừng! Ta thích nhất là món nóng của người có lòng thành.',
        choices: [{ id: 'dish_back', textVi: 'Cháu vui lắm ạ!', nextNodeId: 'root' }],
      },
    },
  },

  // 12. BÀ CHỦ TRỌ — Chủ Quán Trọ Đêm Mưa — q_courier_letter relay + q_tho_co_cham
  ba_chu_tro: {
    npcId: 'ba_chu_tro',
    entryNodeId: (_vars, snap) => {
      if (questStatus(snap, 'q_tho_co_cham') === 'ready') return 'cham_ready';
      if (questStatus(snap, 'q_courier_letter') === 'active' && !boolVar(snap.dialogueVars, 'courier_inn_stamped')) {
        return 'stamp_letter';
      }
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'Mời lữ khách bước vào trong bếp lửa! Quán Trọ Đêm Mưa luôn có cơm lam nóng, bàn bầu cua vui vẻ và mái ngói ấm áp che mưa gió.',
        choices: [
          { id: 'offer_cham', textVi: 'Quanh đây có truyền thuyết gì về Tháp Cổ Chăm Pa không cô?', nextNodeId: 'cham_offer', condition: (_v, s) => questStatus(s, 'q_tho_co_cham') === 'available' },
          { id: 'check_cham', textVi: 'Cháu đang tới Tháp Cổ Chăm Pa tìm cổ vật đây ạ.', nextNodeId: 'cham_active', condition: (_v, s) => questStatus(s, 'q_tho_co_cham') === 'active' },
          { id: 'open_cook', textVi: 'Cho cháu nấu vài món ăn nóng bên bếp lửa.', nextNodeId: null, onSelectAction: { type: 'open_activity', activity: 'cook' } },
          { id: 'open_dice', textVi: 'Cháu muốn chơi vài ván Bầu Cua giải trí!', nextNodeId: null, onSelectAction: { type: 'open_activity', activity: 'dice' } },
          makeShareDishChoice('Bà Chủ Trọ', 'dish_thanks'),
          { id: 'rest_morning', textVi: 'Cho cháu nghỉ qua đêm tới bình minh nhé.', nextNodeId: 'rest_done', onSelectAction: { type: 'rest_time', targetHour: 6.5 } },
          { id: 'bye', textVi: 'Cháu cảm ơn Bà Chủ Trọ!', nextNodeId: null },
        ],
      },
      stamp_letter: {
        id: 'stamp_letter',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'À, cháu cầm Bức Thư Thiên Lý của Bác Năm từ tận Làng An Yên đúng không? Để cô đóng dấu trạm trung chuyển nhé! Giờ cháu mang thẳng vào Trạm Dịch Nam Bộ trao cho Trạm Trưởng Minh.',
        choices: [
          {
            id: 'do_stamp_letter',
            textVi: 'Dạ cháu cảm ơn cô, cháu đi giao ngay cho Trạm Trưởng!',
            nextNodeId: 'stamped_ok',
            onSelectAction: { type: 'set_var', key: 'courier_inn_stamped', value: true },
          },
        ],
      },
      stamped_ok: {
        id: 'stamped_ok',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'Dấu son đỏ chót rồi nhé! Đi về hướng Tây Nam qua Làng Nhà Lá là tới Trạm Dịch Nam Bộ.',
        choices: [
          { id: 'stamp_root', textVi: 'Cháu hỏi cô thêm chuyện khác chút nhé.', nextNodeId: 'root' },
          { id: 'stamp_bye', textVi: 'Cháu lên đường ngay đây!', nextNodeId: null },
        ],
      },
      cham_offer: {
        id: 'cham_offer',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'Bên kia sông phía Đông Nam có Tháp Cổ Chăm Pa gạch đỏ ngàn năm. Nghe nói trong lòng tháp có cổ vật linh thiêng đang chờ người hữu duyên. Cháu đi xem giúp cô rồi kể lại nhé (thưởng 95 xu)!',
        choices: [
          { id: 'accept_cham', textVi: 'Dạ cháu sẽ vào bên trong Tháp Cổ Chăm Pa tìm hiểu!', nextNodeId: 'cham_accepted', onSelectAction: { type: 'start_quest', questId: 'q_tho_co_cham' } },
          { id: 'later_cham', textVi: 'Để cháu nghỉ bên bếp lửa chút đã nhé.', nextNodeId: 'root' },
        ],
      },
      cham_accepted: {
        id: 'cham_accepted',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'Bạn có thể lội qua bãi đá bước Trung – Nam hoặc đi vòng qua Chùa Cầu Hội An xuống Tháp Cổ. Cửa tháp mở rộng đấy!',
        choices: [{ id: 'cham_acc_bye', textVi: 'Cháu đi ngay đây cô!', nextNodeId: null }],
      },
      cham_active: {
        id: 'cham_active',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'Bước thẳng vào giữa gian chính Tháp Cổ Chăm Pa, cổ vật nằm ngay trên bệ đá thờ phía Bắc.',
        choices: [{ id: 'cham_act_bye', textVi: 'Cháu nhớ rồi ạ!', nextNodeId: null }],
      },
      cham_ready: {
        id: 'cham_ready',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'Ôi kỳ diệu quá! Cháu đã tận mắt thấy cổ vật ngàn năm trong lòng Tháp Cổ Chăm Pa rồi ư? Cô gửi cháu 95 xu thưởng chuyến phiêu lưu nhớ đời!',
        choices: [
          { id: 'complete_cham', textVi: 'Kể lại câu chuyện Tháp Cổ và nhận thưởng (+95 xu).', nextNodeId: 'cham_done', onSelectAction: { type: 'complete_quest', questId: 'q_tho_co_cham' } },
        ],
      },
      cham_done: {
        id: 'cham_done',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'Mỗi khi trời đổ mưa, nhớ quay về Quán Trọ Đêm Mưa sưởi ấm nhé cháu!',
        choices: [{ id: 'cham_done_bye', textVi: 'Cháu cảm ơn cô nhiều lắm!', nextNodeId: null }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'Chà, tay nghề nấu nướng của cháu khéo chẳng kém đầu bếp quán cô đâu nhé!',
        choices: [{ id: 'dish_back', textVi: 'Cô khen làm cháu ngại quá!', nextNodeId: 'root' }],
      },
      rest_done: {
        id: 'rest_done',
        speakerNameVi: 'Bà Chủ Trọ',
        speakerTitleVi: 'Chủ Quán Trọ Đêm Mưa',
        textVi: 'Bình minh lên rồi, thể lực đã hồi đầy đủ. Chúc cháu thượng lộ bình an!',
        choices: [{ id: 'rest_bye', textVi: 'Cháu chào cô lên đường tiếp!', nextNodeId: null }],
      },
    },
  },

  // 13. THƯƠNG NHÂN HẠ — Thương Cảng Hội An — q_cho_noi
  thuong_nhan_ha: {
    npcId: 'thuong_nhan_ha',
    entryNodeId: (_vars, snap) => (questStatus(snap, 'q_cho_noi') === 'ready' ? 'cho_noi_ready' : 'root'),
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Thương Nhân Hạ',
        speakerTitleVi: 'Chủ thương quán phố Hội',
        textVi: 'Đèn lồng Hội An soi sáng bến thương cảng! Bạn muốn mua trầm hương, đường phèn hay sắm thêm trang bị, phương tiện đường dài?',
        choices: [
          { id: 'open_trade', textVi: 'Mở sạp giao thương & trang bị Thiên Lý.', nextNodeId: null, onSelectAction: { type: 'open_activity', activity: 'trade' } },
          { id: 'offer_cho_noi', textVi: 'Bác có chuyến hàng nào đi phương Nam không ạ?', nextNodeId: 'cho_noi_offer', condition: (_v, s) => questStatus(s, 'q_cho_noi') === 'available' },
          { id: 'check_cho_noi', textVi: 'Cháu đang xuôi Chợ Nổi Miền Tây làm chuyến giao thương đây ạ.', nextNodeId: 'cho_noi_active', condition: (_v, s) => questStatus(s, 'q_cho_noi') === 'active' },
          { id: 'open_wish', textVi: 'Cháu muốn thả hoa đăng phố cổ Hội An.', nextNodeId: null, onSelectAction: { type: 'open_activity', activity: 'lantern_wish' } },
          makeShareDishChoice('Thương Nhân Hạ', 'dish_thanks'),
          { id: 'bye', textVi: 'Cháu chào bác Hạ nhé!', nextNodeId: null },
        ],
      },
      cho_noi_offer: {
        id: 'cho_noi_offer',
        speakerNameVi: 'Thương Nhân Hạ',
        speakerTitleVi: 'Chủ thương quán phố Hội',
        textVi: 'Đúng lúc lắm! Nếu bạn xuôi Nam ghé Chợ Nổi Miền Tây và hoàn tất 1 giao dịch mua hoặc bán đặc sản, quay về tôi tặng ngay 85 xu vốn buôn đường dài!',
        choices: [
          { id: 'accept_cho_noi', textVi: 'Tuyệt quá! Cháu nhận chuyến hàng sông nước này.', nextNodeId: 'cho_noi_accepted', onSelectAction: { type: 'start_quest', questId: 'q_cho_noi' } },
          { id: 'later_cho_noi', textVi: 'Để cháu dạo phố Hội thêm chút rồi quay lại nhé.', nextNodeId: 'root' },
        ],
      },
      cho_noi_accepted: {
        id: 'cho_noi_accepted',
        speakerNameVi: 'Thương Nhân Hạ',
        speakerTitleVi: 'Chủ thương quán phố Hội',
        textVi: 'Mẹo nhỏ: mua trầm hương hoặc đường phèn ở Hội An mang vô Chợ Nổi bán luôn có lãi đấy!',
        choices: [{ id: 'cho_noi_acc_bye', textVi: 'Cháu nhớ rồi, cảm ơn bác!', nextNodeId: null }],
      },
      cho_noi_active: {
        id: 'cho_noi_active',
        speakerNameVi: 'Thương Nhân Hạ',
        speakerTitleVi: 'Chủ thương quán phố Hội',
        textVi: 'Hãy đặt chân tới Chợ Nổi Miền Tây và hoàn tất 1 lượt mua bán đặc sản nhé!',
        choices: [{ id: 'cho_noi_act_bye', textVi: 'Cháu đi ngay đây ạ.', nextNodeId: null }],
      },
      cho_noi_ready: {
        id: 'cho_noi_ready',
        speakerNameVi: 'Thương Nhân Hạ',
        speakerTitleVi: 'Chủ thương quán phố Hội',
        textVi: 'Chà, đúng là dáng dấp thương nhân Thiên Lý tài ba! Tôi xin gửi bạn 85 xu thưởng chuyến buôn sông nước đầu tiên!',
        choices: [
          { id: 'complete_cho_noi', textVi: 'Nhận vốn buôn từ Thương Nhân Hạ (+85 xu).', nextNodeId: 'cho_noi_done', onSelectAction: { type: 'complete_quest', questId: 'q_cho_noi' } },
        ],
      },
      cho_noi_done: {
        id: 'cho_noi_done',
        speakerNameVi: 'Thương Nhân Hạ',
        speakerTitleVi: 'Chủ thương quán phố Hội',
        textVi: 'Đừng quên sắm chiếc Thẻ bài thương nhân Thiên Lý để được ưu đãi giá tại mọi sạp chợ!',
        choices: [{ id: 'cho_noi_done_bye', textVi: 'Cháu cảm ơn bác nhiều!', nextNodeId: null }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Thương Nhân Hạ',
        speakerTitleVi: 'Chủ thương quán phố Hội',
        textVi: 'Cảm ơn bạn hiền! Phố Hội luôn mở rộng cửa đón những lữ khách chân tình.',
        choices: [{ id: 'dish_back', textVi: 'Cháu vui lắm ạ!', nextNodeId: 'root' }],
      },
    },
  },

  // 14. TRẠM TRƯỞNG MINH — Trạm Dịch Nam Bộ — q_courier_letter turn-in
  tram_truong: {
    npcId: 'tram_truong',
    entryNodeId: (_vars, snap) => (questStatus(snap, 'q_courier_letter') === 'ready' ? 'courier_ready' : 'root'),
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Trạm Trưởng Minh',
        speakerTitleVi: 'Người giữ Trạm Dịch Nam Bộ',
        textVi: 'Chào người bạn từ đường xa! Trạm Dịch Nam Bộ sẵn sàng tiếp nước, đổi hàng hóa và cung cấp ngựa trạm, xe bò kéo cho chặng đường Thiên Lý.',
        choices: [
          { id: 'open_trade', textVi: 'Xem kho thương mại & sắm phương tiện.', nextNodeId: null, onSelectAction: { type: 'open_activity', activity: 'trade' } },
          makeShareDishChoice('Trạm Trưởng', 'dish_thanks'),
          { id: 'bye', textVi: 'Cháu chào Trạm Trưởng ạ!', nextNodeId: null },
        ],
      },
      courier_ready: {
        id: 'courier_ready',
        speakerNameVi: 'Trạm Trưởng Minh',
        speakerTitleVi: 'Người giữ Trạm Dịch Nam Bộ',
        textVi: 'Thật không thể tin nổi! Bức thư có dấu son của Bác Năm ở tận Làng An Yên và dấu Quán Trọ Đêm Mưa đã tới tay tôi nguyên vẹn! Xin gửi bạn 120 xu thù lao xứng đáng!',
        choices: [
          { id: 'complete_courier', textVi: 'Trao Bức Thư Thiên Lý và nhận thưởng (+120 xu)!', nextNodeId: 'courier_done', onSelectAction: { type: 'complete_quest', questId: 'q_courier_letter' } },
        ],
      },
      courier_done: {
        id: 'courier_done',
        speakerNameVi: 'Trạm Trưởng Minh',
        speakerTitleVi: 'Người giữ Trạm Dịch Nam Bộ',
        textVi: 'Đường Thiên Lý từ Bắc chí Nam nhờ có bạn mà gần lại biết bao nhiêu. Có tiền rồi bạn có thể sắm Ngựa trạm, Xe bò hoặc Thuyền buồm gỗ ra khơi Vịnh Biển Ngọc nhé!',
        choices: [{ id: 'courier_done_bye', textVi: 'Cháu cảm ơn Trạm Trưởng nhiều lắm!', nextNodeId: null }],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: 'Trạm Trưởng Minh',
        speakerTitleVi: 'Người giữ Trạm Dịch Nam Bộ',
        textVi: 'Ngon quá! Có bạn ghé qua làm Trạm Dịch ấm áp hẳn lên.',
        choices: [{ id: 'dish_back', textVi: 'Chúc bác luôn khỏe mạnh!', nextNodeId: 'root' }],
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Dynamic Regional & Role Dialogue Generator for ALL 91 Villagers & Travelers
// Covers ALL 24 Landmarks cleanly!
// ---------------------------------------------------------------------------

interface RegionLoreSnippet {
  regionNameVi: string;
  landmarkHintVi: string;
  storyTipVi: string;
  restHour: number;
  restTextVi: string;
}

const REGION_LORE: Record<LandmarkId, RegionLoreSnippet> = {
  lang_an_yen: {
    regionNameVi: 'Làng An Yên',
    landmarkHintVi: 'Từ Làng An Yên đi Đông qua Cầu Đá Rêu, sang Tây Bắc là Đình Làng Cổ, đi xuôi Nam là cả hành trình xuyên Việt.',
    storyTipVi: 'Bác Năm quán trà đang có hai việc hay lắm: hái hoa sen và chuyển Bức Thư Thiên Lý!',
    restHour: 17.5,
    restTextVi: 'Ngồi nghỉ hóng gió gốc đa tới lúc chiều buông màu hổ phách.',
  },
  dinh_lang_co: {
    regionNameVi: 'Đình Làng Cổ',
    landmarkHintVi: 'Ngôi đình gỗ lim mái đao cong vút là nơi dân làng tụ hội đánh đu và xin xăm cầu an.',
    storyTipVi: 'Bạn có thể bước thẳng vào gian trong xin quẻ xăm hoặc ra sân đình chơi Đánh Đu!',
    restHour: 16.5,
    restTextVi: 'Ngắm sân đình rợp bóng đa và cờ hội bay trong gió chiều.',
  },
  cau_da_reu: {
    regionNameVi: 'Cầu Đá Rêu',
    landmarkHintVi: 'Cây cầu vòm cổ nối đôi bờ sông Bắc. Thành đá thấp hai bên có thể nhảy qua gọn gàng.',
    storyTipVi: 'Họa Sĩ Minh Khôi hay đứng quanh cầu vẽ bóng rêu soi mặt nước.',
    restHour: 17.8,
    restTextVi: 'Chờ hoàng hôn nhuộm vàng mặt sông dưới chân cầu.',
  },
  ben_do_chieu: {
    regionNameVi: 'Bến Đò Chiều',
    landmarkHintVi: 'Mũi cầu gỗ vươn thẳng ra khúc sông lặng sóng, có bến hạ thủy thuyền tam bản.',
    storyTipVi: 'Ông Hai lái đò đang mong có người phụ thắp sáng 3 chiếc đèn lồng trên bến.',
    restHour: 18.8,
    restTextVi: 'Ngồi nghe nước vỗ cầu gỗ tới khi hoàng hôn lên đèn.',
  },
  cho_phien: {
    regionNameVi: 'Chợ Phiên Ven Sông',
    landmarkHintVi: 'Chợ nhộn nhịp nhất vào ngày mùng 1, 6, 11, 15, 21, 26 âm lịch với giá mua ưu đãi!',
    storyTipVi: 'Cô Đào chủ sạp gốm đang cần 3 mảnh gỗ khắc và một hồi Trống hội mở phiên.',
    restHour: 17.2,
    restTextVi: 'Dạo chợ chờ lúc đèn lồng chiều bắt đầu thắp sáng.',
  },
  doi_lua_vang: {
    regionNameVi: 'Đồi Lúa Vàng',
    landmarkHintVi: 'Ruộng bậc thang uốn lượn vàng rực giữa nắng gió miền Bắc.',
    storyTipVi: 'Đi tiếp về Nam sẽ tới Đài Vọng Cổ cao nhất vùng.',
    restHour: 16.8,
    restTextVi: 'Ngắm sóng lúa nghiêng mình trong nắng xế chiều.',
  },
  rung_truc_suong: {
    regionNameVi: 'Rừng Trúc Sương',
    landmarkHintVi: 'Đi sâu về Tây là gặp Miếu Cổ Sương Mù, xuống Nam là Thác Bạc Khe Đá.',
    storyTipVi: 'Bà Tư thầy thuốc hay nhờ hái 4 nhánh thảo dược sớm.',
    restHour: 6.5,
    restTextVi: 'Nghỉ ngơi đón làn sương sớm trắng xóa giữa rừng trúc.',
  },
  mieu_co_suong_mu: {
    regionNameVi: 'Miếu Cổ Sương Mù',
    landmarkHintVi: 'Ngôi miếu đá cổ kính ẩn giữa sương rừng, cửa luôn mở rộng cho khách vào thắp hương.',
    storyTipVi: 'Ông Địa có ống xăm cầu may và nhờ bạn tìm thảo dược thắp hương chúc phúc.',
    restHour: 19.2,
    restTextVi: 'Chờ đom đóm thắp sáng quanh mái ngói miếu cổ.',
  },
  thac_bac: {
    regionNameVi: 'Thác Bạc Khe Đá',
    landmarkHintVi: 'Ngọn thác nhiều tầng đổ xuống hồ nước xanh ngọc, cạnh phiến Đá Nguyện Ước.',
    storyTipVi: 'Lại gần Đá Nguyện Ước bấm E để gửi điều ước theo làn hơi nước thác.',
    restHour: 10.0,
    restTextVi: 'Nghe tiếng thác đổ dưới nắng mai trong veo.',
  },
  chua_co_dinh_may: {
    regionNameVi: 'Chùa Cổ Đỉnh Mây',
    landmarkHintVi: 'Chính điện mở rộng cửa đón khách vào thắp hương trầm, ngồi bồ đoàn và xin xăm.',
    storyTipVi: 'Tiểu Sư Tịnh Tâm rất vui nếu bạn thỉnh một tiếng Đại Hồng Chung cầu an.',
    restHour: 6.2,
    restTextVi: 'Chờ bình minh dâng biển mây trắng ngang mái chùa.',
  },
  dai_vong_co: {
    regionNameVi: 'Đài Vọng Cổ',
    landmarkHintVi: 'Đỉnh núi cao nhất nhìn trọn cả núi sông miền Bắc lẫn đường sang miền Trung.',
    storyTipVi: 'Thắp sáng ngọn đèn trên đỉnh này là một phần của hành trình Chinh Phục Thiên Lý!',
    restHour: 20.5,
    restTextVi: 'Chờ màn đêm buông xuống để ngắm ngàn sao trên đỉnh Vọng Cổ.',
  },
  lang_gom_bat_trang: {
    regionNameVi: 'Làng Gốm Bát Tràng',
    landmarkHintVi: 'Lò gốm bầu đỏ lửa nung ra những bình men lam tuyệt đẹp.',
    storyTipVi: 'Mua gốm Bát Tràng ngay tại lò rẻ nhất, đem vô Nam bán kiếm lời rất tốt!',
    restHour: 16.0,
    restTextVi: 'Ngắm khói lò gốm bay lên giữa nắng chiều yên ả.',
  },
  vuon_dao: {
    regionNameVi: 'Vườn Đào Thư Các',
    landmarkHintVi: 'Thư Các gỗ trầm hương mở cửa đón khách vào ngồi đọc sách trên chiếu cói.',
    storyTipVi: 'Cụ Đồ Thanh mong bạn đọc Bia Thơ Cổ và gom 2 chiếc chuông gió về treo hiên.',
    restHour: 7.0,
    restTextVi: 'Ngắm nắng sớm rọi qua tán hoa đào hồng.',
  },
  nha_ruong_co: {
    regionNameVi: 'Nhà Rường Cố Đô',
    landmarkHintVi: 'Ngôi nhà rường gỗ lim chạm trổ tinh xảo mang đậm nét cố đô xứ Huế.',
    storyTipVi: 'Bước vào gian trong nghỉ trên phản gỗ nghe tiếng đàn nguyệt trầm bổng.',
    restHour: 17.5,
    restTextVi: 'Lắng nghe gió chiều thổi qua vườn chè xanh cố đô.',
  },
  song_huong_ben_thuyen: {
    regionNameVi: 'Bến Thuyền Sông Hương',
    landmarkHintVi: 'Bến nước thơ mộng với hàng liễu rủ và những chiếc đèn hoa đăng trôi êm đềm.',
    storyTipVi: 'Bạn có thể thả thuyền tam bản hoặc thả hoa đăng viết điều ước ngay tại bến!',
    restHour: 19.0,
    restTextVi: 'Chờ ánh trăng soi xuống mặt Sông Hương lấp lánh.',
  },
  chua_cau_hoi_an: {
    regionNameVi: 'Chùa Cầu Hội An',
    landmarkHintVi: 'Cây cầu mái ngói âm dương nối đôi bờ Thương Cảng Hội An sầm uất.',
    storyTipVi: 'Đêm Rằm Tháng Bảy đèn lồng treo kín phố cổ đẹp không thể rời mắt!',
    restHour: 18.5,
    restTextVi: 'Ngắm ánh đèn lồng soi bóng xuống dòng nước bên cầu.',
  },
  thuong_cang_hoi_an: {
    regionNameVi: 'Thương Cảng Hội An',
    landmarkHintVi: 'Trung tâm giao thương sầm uất nơi hội tụ trầm hương, đường phèn và lụa tốt.',
    storyTipVi: 'Thương Nhân Hạ đang nhờ một chuyến buôn xuống Chợ Nổi Miền Tây.',
    restHour: 19.0,
    restTextVi: 'Dạo phố đèn lồng rực sáng khi màn đêm buông xuống.',
  },
  quan_tro_dem_mua: {
    regionNameVi: 'Quán Trọ Đêm Mưa',
    landmarkHintVi: 'Nơi trú mưa lý tưởng với bếp than nấu cơm lam và sới Bầu Cua vui vẻ.',
    storyTipVi: 'Bà Chủ Trọ giúp đóng dấu Bức Thư Thiên Lý và kể chuyện cổ vật Tháp Chăm!',
    restHour: 20.0,
    restTextVi: 'Ngồi bên bếp lửa nghe tiếng mưa tí tách ngoài mái hiên.',
  },
  deo_may_hai_van: {
    regionNameVi: 'Đèo Mây Hải Vân',
    landmarkHintVi: 'Con đèo mây phủ hùng vĩ nhìn xuống vịnh biển xanh ngút ngàn phía Nam.',
    storyTipVi: 'Đừng quên ký họa góc trời Đèo Mây để mở khóa câu ca dao miền núi!',
    restHour: 8.5,
    restTextVi: 'Đón luồng gió mát thổi qua cổng đèo giữa biển mây.',
  },
  thap_co_cham_pa: {
    regionNameVi: 'Tháp Cổ Chăm Pa',
    landmarkHintVi: 'Ngọn tháp gạch đỏ rêu phong mở cửa dẫn thẳng vào bệ thờ cổ vật bên trong.',
    storyTipVi: 'Khám phá cổ vật trong lòng tháp rồi báo tin cho Bà Chủ Trọ nhận thưởng nhé!',
    restHour: 17.0,
    restTextVi: 'Ngắm nắng hoàng hôn nhuộm đỏ rực bức tường gạch cổ.',
  },
  cho_noi_mien_tay: {
    regionNameVi: 'Chợ Nổi Miền Tây',
    landmarkHintVi: 'Khúc sông rộng tấp nập ghe xuồng bán trái cây, nước mắm nhĩ và chè hạt sen.',
    storyTipVi: 'Mua nước mắm nhĩ ở đây đem ra miền Bắc bán sẽ lãi gần gấp đôi!',
    restHour: 7.0,
    restTextVi: 'Chờ phiên sáng rộn ràng tiếng rao ngọt lịm trên sông nước.',
  },
  lang_nha_la: {
    regionNameVi: 'Làng Nhà Lá',
    landmarkHintVi: 'Xóm dừa nước mát rượi phương Nam, có bếp nấu chè hạt sen thơm ngát.',
    storyTipVi: 'Nằm nghỉ trên chõng tre nghe đờn ca tài tử thật thanh bình.',
    restHour: 15.5,
    restTextVi: 'Hóng gió mát rượi dưới rặng dừa nghiêng bóng.',
  },
  tram_dich_nam_bo: {
    regionNameVi: 'Trạm Dịch Nam Bộ',
    landmarkHintVi: 'Điểm cuối tuyến thư Thiên Lý Bắc – Nam, nơi sắm ngựa trạm và xe bò kéo.',
    storyTipVi: 'Trạm Trưởng Minh luôn chào đón người giao Bức Thư Thiên Lý từ Làng An Yên.',
    restHour: 17.0,
    restTextVi: 'Nghỉ chân uống ấm nước vối mát bên chuồng ngựa trạm.',
  },
  vinh_bien_ngoc: {
    regionNameVi: 'Vịnh Biển Ngọc',
    landmarkHintVi: 'Bãi cát trắng mịn và cầu tàu dài vươn ra vịnh biển xanh mở rộng chân trời.',
    storyTipVi: 'Sắm thuyền buồm gỗ (220 xu) rồi hạ thủy tại cầu tàu để căng buồm ra khơi!',
    restHour: 17.6,
    restTextVi: 'Ngắm hoàng hôn buông xuống mặt biển xanh ngọc.',
  },
};

const generatedDialogueCache = new Map<NpcId, DialogueGraph>();

/**
 * Returns the DialogueGraph for ANY of the 105 NPCs:
 * - 14 Named story NPCs return their hand-authored branching graph from `DIALOGUE_GRAPHS`.
 * - 91 Villagers & Inter-Village Travelers return a cached, region- and role-aware graph!
 */
export function getDialogueGraphForNpc(npcId: NpcId): DialogueGraph {
  const authored = DIALOGUE_GRAPHS[npcId];
  if (authored) return authored;

  const cached = generatedDialogueCache.get(npcId);
  if (cached) return cached;

  const def = getNpcDefById(npcId);
  const lore = REGION_LORE[def.homeLandmark] ?? REGION_LORE.lang_an_yen;

  const rootChoices: DialogueChoice[] = [
    ...(def.isSick
      ? [
          {
            id: 'give_remedy_offer',
            textVi: 'Bốc thuốc ấm giải cảm (1 thảo dược).',
            nextNodeId: 'remedy_thanks',
            condition: (v: Record<string, string | number | boolean>, s: GameStateSnapshot) =>
              v[`healed_${def.id}`] !== true && (s.inventoryIngredients.thao_duoc ?? 0) >= 1,
            onSelectAction: { type: 'set_var' as const, key: '__give_remedy__', value: true },
          },
        ]
      : []),
    { id: 'ask_region', textVi: `Ở ${lore.regionNameVi} có cảnh nào đẹp ạ?`, nextNodeId: 'region_info' },
    { id: 'ask_tip', textVi: 'Có ai quanh đây cần giúp đỡ hoặc buôn bán gì không ạ?', nextNodeId: 'local_tip' },
    makeShareDishChoice(def.nameVi, 'dish_thanks'),
    { id: 'rest_here', textVi: 'Ngồi nghỉ ngắm cảnh một lát cùng bạn nhé.', nextNodeId: 'rest_done', onSelectAction: { type: 'rest_time', targetHour: lore.restHour } },
    { id: 'bye', textVi: `Chào ${def.nameVi}, cháu đi dạo tiếp nhé!`, nextNodeId: null },
  ];

  const graph: DialogueGraph = {
    npcId: def.id,
    entryNodeId: 'root',
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: def.nameVi,
        speakerTitleVi: def.titleVi,
        textVi: def.isSick
          ? `${def.greetingVi} (Khụ khụ... mấy hôm nay trở trời người hơi mệt nhẹ.)`
          : def.greetingVi,
        choices: rootChoices,
      },
      ...(def.isSick
        ? {
            remedy_thanks: {
              id: 'remedy_thanks',
              speakerNameVi: def.nameVi,
              speakerTitleVi: def.titleVi,
              textVi:
                'Ôi chén thuốc thảo dược ấm nóng dịu cổ quá! Người tôi nhẹ hẳn đi rồi, cảm ơn tấm lòng thầy thuốc hiền của bạn nhé!',
              choices: [{ id: 'remedy_back', textVi: 'Bạn giữ gìn sức khỏe nhé!', nextNodeId: 'root' }],
            },
          }
        : {}),
      region_info: {
        id: 'region_info',
        speakerNameVi: def.nameVi,
        speakerTitleVi: def.titleVi,
        textVi: lore.landmarkHintVi,
        choices: [
          { id: 'region_tip', textVi: 'Thú vị quá, còn chuyện gì quanh đây nữa không?', nextNodeId: 'local_tip' },
          { id: 'region_back', textVi: 'Cảm ơn bạn chia sẻ nhé.', nextNodeId: 'root' },
          { id: 'region_bye', textVi: 'Cháu đi ngắm cảnh ngay đây!', nextNodeId: null },
        ],
      },
      local_tip: {
        id: 'local_tip',
        speakerNameVi: def.nameVi,
        speakerTitleVi: def.titleVi,
        textVi: lore.storyTipVi,
        choices: [
          { id: 'tip_back', textVi: 'Cảm ơn nhiều nhé, cháu hỏi thêm chút.', nextNodeId: 'root' },
          { id: 'tip_bye', textVi: 'Cháu nhớ rồi, tạm biệt nhé!', nextNodeId: null },
        ],
      },
      dish_thanks: {
        id: 'dish_thanks',
        speakerNameVi: def.nameVi,
        speakerTitleVi: def.titleVi,
        textVi: 'Ôi cảm ơn bạn hiền! Đi đường xa vẫn nghĩ tới mời bà con món ngon thế này thật ấm lòng.',
        choices: [{ id: 'dish_back', textVi: 'Chúc bạn luôn vui vẻ!', nextNodeId: 'root' }],
      },
      rest_done: {
        id: 'rest_done',
        speakerNameVi: def.nameVi,
        speakerTitleVi: def.titleVi,
        textVi: lore.restTextVi,
        choices: [{ id: 'rest_bye', textVi: 'Thật thư thái, cảm ơn bạn nhiều!', nextNodeId: null }],
      },
    },
  };

  generatedDialogueCache.set(npcId, graph);
  return graph;
}
