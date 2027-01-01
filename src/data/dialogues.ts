import type { DialogueGraph, GameStateSnapshot, LandmarkId, NpcId, QuestId, QuestStatus } from '../types';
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

/**
 * Rich branching Vietnamese dialogue graphs for all 8 NPCs.
 * Pure TypeScript predicates and typed `DialogueAction`s — zero `eval()`.
 */
export const DIALOGUE_GRAPHS: Record<NpcId, DialogueGraph> = {
  // =========================================================================
  // 1. BÁC NĂM — Chủ quán trà (Làng An Yên)
  // Quest giver for `q_tea` (Hương Trà Làng Cũ) and grand tracker `q_conquer`
  // =========================================================================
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
          'Chào lữ khách! Ngồi xuống hiên đa làm một chén trà ấm đi nào. Làng An Yên tuy nhỏ mà gió sớm lành lắm.',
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
            id: 'ask_conquer',
            textVi: 'Cháu muốn nghe bác kể về cả thung lũng Cố Hương.',
            nextNodeId: 'conquer_info',
          },
          {
            id: 'rest_tea',
            textVi: 'Cho cháu ngồi nghỉ uống trà tới chiều hoàng hôn.',
            nextNodeId: 'tea_rest_done',
            onSelectAction: { type: 'rest_time', targetHour: 17.5 },
          },
          {
            id: 'lore_village',
            textVi: 'Bác sống ở làng này lâu chưa ạ?',
            nextNodeId: 'village_lore',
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
          'Ấm trà sen sáng đấy! Mà hũ sen khô của bác vừa cạn mất rồi. Nếu cháu rảnh dạo ra ven sông gần Cầu Đá Rêu và Bến Đò Chiều, hái giúp bác 3 đóa hoa sen sớm nhé?',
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
        textVi:
          'Cứ chậm rãi ngắm cảnh dọc đường nhé. Hoa sen hay nở ngay sát mép nước ở ven làng, Cầu Đá Rêu và Bến Đò Chiều.',
        choices: [
          {
            id: 'tea_acc_bye',
            textVi: 'Cháu nhớ rồi, cảm ơn bác!',
            nextNodeId: null,
          },
        ],
      },
      tea_active: {
        id: 'tea_active',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Chẳng cần vội vàng đâu cháu. Dọc bờ sông hướng Đông từ làng lên Cầu Đá Rêu là có hoa sen nở sớm, hái đủ 3 đóa rồi ghé bác thưởng trà nhé.',
        choices: [
          {
            id: 'tea_act_back',
            textVi: 'Dạ, cháu hỏi bác chuyện khác chút nhé.',
            nextNodeId: 'root',
          },
          {
            id: 'tea_act_bye',
            textVi: 'Cháu đi tìm tiếp ngay đây ạ.',
            nextNodeId: null,
          },
        ],
      },
      tea_ready: {
        id: 'tea_ready',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Ôi, 3 đóa hoa sen còn đọng nguyên sương sớm! Bác vừa nhóm sẵn bếp than hồng, mời cháu ngồi đây nhấp chén trà sen nóng cho ấm lòng.',
        choices: [
          {
            id: 'complete_tea',
            textVi: 'Gửi bác 3 đóa sen và thưởng chén trà nóng!',
            nextNodeId: 'tea_completed',
            onSelectAction: { type: 'complete_quest', questId: 'q_tea' },
          },
        ],
      },
      tea_completed: {
        id: 'tea_completed',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Hương sen thoang thoảng quyện với hơi sương thế này mới đúng vị Cố Hương. Sau này đi mỏi chân ở đâu, cứ quay về gốc đa này bác luôn chừa cho cháu một chén.',
        choices: [
          {
            id: 'tea_done_root',
            textVi: 'Nghe ấm lòng quá bác ạ!',
            nextNodeId: 'root',
          },
          {
            id: 'tea_done_bye',
            textVi: 'Cháu cảm ơn bác nhiều lắm.',
            nextNodeId: null,
          },
        ],
      },
      conquer_info: {
        id: 'conquer_info',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Thung lũng Đại Thung Lũng có mười danh thắng gắn với mười bia đá ký ức: Làng An Yên, Cầu Đá Rêu, Bến Đò Chiều, Đồi Lúa Vàng, Rừng Trúc Sương, Chùa Cổ Đỉnh Mây, Đài Vọng Cổ, Chợ Phiên Ven Sông, Thác Bạc Khe Đá và Vườn Đào Thư Các.',
        choices: [
          {
            id: 'conquer_more',
            textVi: 'Trên Đài Vọng Cổ có gì đặc biệt ạ?',
            nextNodeId: 'conquer_beacon_hint',
          },
          {
            id: 'conquer_back',
            textVi: 'Cháu sẽ đi ngắm hết từng nơi một.',
            nextNodeId: 'root',
          },
        ],
      },
      conquer_beacon_hint: {
        id: 'conquer_beacon_hint',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Đài Vọng Cổ nằm phía Nam, đường đi qua Đồi Lúa Vàng hoặc thẳng từ làng leo dốc. Khi cháu đi hết 10 nơi và thắp sáng ngọn đèn trên đỉnh ấy, bầu trời đêm sẽ sáng bừng đèn hoa đăng.',
        choices: [
          {
            id: 'conquer_bye',
            textVi: 'Cháu mong chờ khoảnh khắc ấy lắm!',
            nextNodeId: null,
          },
        ],
      },
      conquer_ready: {
        id: 'conquer_ready',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Cháu đã đặt chân tới cả mười danh thắng và thắp sáng ngọn đèn trên đỉnh Đài Vọng Cổ rồi ư? Cả làng ai nấy đều ngước nhìn ánh sáng ấm áp ấy. Để bác thả một chiếc đèn trời chúc phúc cho hành trình của cháu!',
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
        textVi:
          'Cố Hương mãi mở cửa đón cháu về. Giữa đời nhiều vội vã, nhớ giữ trong lòng chút hương trà và ánh đèn dịu dàng này nhé.',
        choices: [
          {
            id: 'conquer_done_lantern',
            textVi: 'Thả thêm một chiếc đèn trời nữa.',
            nextNodeId: null,
            onSelectAction: { type: 'release_lantern' },
          },
          {
            id: 'conquer_done_bye',
            textVi: 'Cảm ơn bác và cả Làng An Yên.',
            nextNodeId: null,
          },
        ],
      },
      village_lore: {
        id: 'village_lore',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Từ thuở tóc còn xanh đã ngồi đây pha trà cho người qua cầu. Có cô Mây dệt lụa hiền lành, chú Ba khéo tay đóng đèn, và thằng bé Lúa hay chạy ngược xuôi ra đồi lúa. Sống chậm thế mà vui!',
        choices: [
          {
            id: 'lore_back',
            textVi: 'Đúng là một ngôi làng đáng yêu.',
            nextNodeId: 'root',
          },
          {
            id: 'lore_bye',
            textVi: 'Cháu chào bác nhé.',
            nextNodeId: null,
          },
        ],
      },
      tea_rest_done: {
        id: 'tea_rest_done',
        speakerNameVi: 'Bác Năm',
        speakerTitleVi: 'Chủ quán trà',
        textVi:
          'Chiều buông màu hổ phách rồi đấy. Giờ này đi dạo ra Cầu Đá Rêu hay Bến Đò Chiều ngắm hoàng hôn là đẹp nhất trần đời!',
        choices: [
          {
            id: 'rest_bye',
            textVi: 'Cảm ơn bác, cháu đi ngắm chiều đây!',
            nextNodeId: null,
          },
        ],
      },
    },
  },

  // =========================================================================
  // 2. CÔ MÂY — Thợ dệt lụa (Làng An Yên)
  // =========================================================================
  co_may: {
    npcId: 'co_may',
    entryNodeId: 'root',
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Cô Mây',
        speakerTitleVi: 'Thợ dệt lụa',
        textVi:
          'Chào bạn nhé! Nghe tiếng khung cửi lách cách có làm bạn thấy yên bình không? Nắng hôm nay dịu quá, phơi lụa vàng óng cả sân.',
        choices: [
          {
            id: 'ask_silk',
            textVi: 'Cô lấy màu đâu mà nhuộm lụa đẹp thế ạ?',
            nextNodeId: 'silk_colors',
          },
          {
            id: 'ask_neighbors',
            textVi: 'Cô với Bác Năm hay nói chuyện lắm nhỉ?',
            nextNodeId: 'neighbors_chat',
          },
          {
            id: 'ask_rest_dawn',
            textVi: 'Cho cháu ngắm nắng sớm ngày mai được không cô?',
            nextNodeId: 'dawn_rest',
            onSelectAction: { type: 'rest_time', targetHour: 6.2 },
          },
          {
            id: 'bye',
            textVi: 'Cháu chúc cô dệt được nhiều tấm lụa đẹp!',
            nextNodeId: null,
          },
        ],
      },
      silk_colors: {
        id: 'silk_colors',
        speakerNameVi: 'Cô Mây',
        speakerTitleVi: 'Thợ dệt lụa',
        textVi:
          'Toàn màu từ cỏ cây quanh làng thôi: sắc vàng lấy từ rơm lúa chín trên Đồi Lúa Vàng, xanh ngọc nhờ lá chàm của Bà Tư trong Rừng Trúc Sương, còn màu hồng này là ướp từ cánh sen sớm.',
        choices: [
          {
            id: 'silk_batu',
            textVi: 'Rừng Trúc Sương nằm ở hướng nào ạ?',
            nextNodeId: 'bamboo_dir',
          },
          {
            id: 'silk_back',
            textVi: 'Màu sắc tự nhiên bao giờ cũng dịu mắt nhất.',
            nextNodeId: 'root',
          },
        ],
      },
      bamboo_dir: {
        id: 'bamboo_dir',
        speakerNameVi: 'Cô Mây',
        speakerTitleVi: 'Thợ dệt lụa',
        textVi:
          'Bạn cứ đi theo con đường đất hướng Tây Bắc là tới Rừng Trúc Sương. Trong đó mát rượi, tiếng chuông gió với lá trúc xào xạc nghe nhẹ hết cả đầu.',
        choices: [
          {
            id: 'bamboo_bye',
            textVi: 'Cảm ơn cô Mây nhé!',
            nextNodeId: null,
          },
        ],
      },
      neighbors_chat: {
        id: 'neighbors_chat',
        speakerNameVi: 'Cô Mây',
        speakerTitleVi: 'Thợ dệt lụa',
        textVi:
          'Haha, làng bé tẹo nên sáng nào cũng gọi nhau uống trà. Bé Lúa thì hay chạy sang đòi nhìn vải màu cầu vồng, còn Chú Ba thỉnh thoảng xin vụn lụa đỏ để bọc viền đèn lồng.',
        choices: [
          {
            id: 'neighbors_back',
            textVi: 'Ở đây ai cũng thương nhau quá.',
            nextNodeId: 'root',
          },
          {
            id: 'neighbors_bye',
            textVi: 'Cháu đi dạo tiếp nhé cô.',
            nextNodeId: null,
          },
        ],
      },
      dawn_rest: {
        id: 'dawn_rest',
        speakerNameVi: 'Cô Mây',
        speakerTitleVi: 'Thợ dệt lụa',
        textVi:
          'Sương sớm vừa tan rồi kìa! Ánh bình minh trên Cố Hương mềm như dải lụa mới, chúc bạn một ngày thật thong dong.',
        choices: [
          {
            id: 'dawn_bye',
            textVi: 'Chào buổi sáng cô Mây!',
            nextNodeId: null,
          },
        ],
      },
    },
  },

  // =========================================================================
  // 3. CHÚ BA — Thợ mộc & đèn lồng (Làng An Yên)
  // Step 1 of `q_wharf`: gives lantern oil to the player!
  // =========================================================================
  chu_ba: {
    npcId: 'chu_ba',
    entryNodeId: (vars, snap) => {
      if (
        questStatus(snap, 'q_wharf') === 'active' &&
        !boolVar(vars, 'chu_ba_gave_oil')
      ) {
        return 'give_oil';
      }
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi:
          'Chào lữ khách! Chú đang vót mấy nan trúc làm đèn lồng. Mùi gỗ mít mới bào thơm lừng cả góc sân phải không?',
        choices: [
          {
            id: 'ask_oil_hint',
            textVi: 'Bến Đò Chiều có cần dầu thắp đèn không chú?',
            nextNodeId: 'oil_general',
            condition: (vars) => !boolVar(vars, 'chu_ba_gave_oil'),
          },
          {
            id: 'ask_craft',
            textVi: 'Chú làm đèn lồng khó không ạ?',
            nextNodeId: 'lantern_craft',
          },
          {
            id: 'ask_belua',
            textVi: 'Bé Lúa hay ghé chỗ chú lắm ạ?',
            nextNodeId: 'belua_story',
          },
          {
            id: 'bye',
            textVi: 'Cháu chào chú Ba nhé.',
            nextNodeId: null,
          },
        ],
      },
      give_oil: {
        id: 'give_oil',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi:
          'À! Ông Hai dưới Bến Đò Chiều nhờ cháu lên lấy dầu trẩu đúng không? Chú ép sẵn hũ dầu mới đây rồi, lửa cháy đượm mà dịu mắt lắm. Cháu mang xuống thắp sáng 3 chiếc đèn trên cầu gỗ nhé!',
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
        textVi:
          'Đi theo đường hướng Đông Bắc qua Cầu Đá Rêu là tới Bến Đò Chiều. Gửi lời hỏi thăm ông Hai giùm chú nhé!',
        choices: [
          {
            id: 'oil_conf_bye',
            textVi: 'Cháu nhớ rồi, chào chú!',
            nextNodeId: null,
          },
        ],
      },
      oil_general: {
        id: 'oil_general',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi:
          'Ừ, chú luôn dành sẵn dầu đèn cho ông Hai dưới Bến Đò Chiều. Nếu cháu định ghé bến nước ngắm hoàng hôn thì cầm sẵn một hũ mang xuống giúp ông cũng được nhé!',
        choices: [
          {
            id: 'take_oil_early',
            textVi: 'Dạ cho cháu cầm hũ dầu mang giúp ông Hai luôn!',
            nextNodeId: 'oil_given_confirm',
            onSelectAction: { type: 'set_var', key: 'chu_ba_gave_oil', value: true },
          },
          {
            id: 'skip_oil_early',
            textVi: 'Để lúc nào gặp ông Hai rồi cháu quay lại hỏi chú sau.',
            nextNodeId: 'root',
          },
        ],
      },
      lantern_craft: {
        id: 'lantern_craft',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi:
          'Không khó, chỉ cần kiên nhẫn thôi cháu. Nan trúc phải phơi đủ nắng mới dẻo, giấy dó phết nhẹ thì ánh đèn mới tỏa ra vàng ấm chứ không chói mắt.',
        choices: [
          {
            id: 'craft_back',
            textVi: 'Giống như sống chậm vậy chú nhỉ.',
            nextNodeId: 'root',
          },
          {
            id: 'craft_bye',
            textVi: 'Cảm ơn chú chia sẻ!',
            nextNodeId: null,
          },
        ],
      },
      belua_story: {
        id: 'belua_story',
        speakerNameVi: 'Chú Ba',
        speakerTitleVi: 'Thợ mộc & đèn lồng',
        textVi:
          'Ngày nào thằng bé chẳng ghé! Nó thích chạy ra Đồi Lúa Vàng với cái chong chóng trúc chú làm hồi đầu mùa. Cứ nghe tiếng cười giòn tan của nó là biết làng mình lúc nào cũng tươi vui.',
        choices: [
          {
            id: 'belua_back',
            textVi: 'Dễ thương quá chú ơi.',
            nextNodeId: 'root',
          },
          {
            id: 'belua_bye',
            textVi: 'Cháu chào chú nhé.',
            nextNodeId: null,
          },
        ],
      },
    },
  },

  // =========================================================================
  // 4. BÉ LÚA — Đứa trẻ hiếu kỳ (Làng An Yên <-> Đồi Lúa Vàng)
  // =========================================================================
  be_lua: {
    npcId: 'be_lua',
    entryNodeId: 'root',
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Bé Lúa',
        speakerTitleVi: 'Đứa trẻ hiếu kỳ',
        textVi:
          'Ơi ơi chú lữ khách! Cháu đang đếm xem gió thổi chong chóng quay được bao nhiêu vòng nè! Chú đi chơi cùng không?',
        choices: [
          {
            id: 'ask_rice',
            textVi: 'Đồi Lúa Vàng ở đâu thế Bé Lúa?',
            nextNodeId: 'rice_hill',
          },
          {
            id: 'ask_treasure',
            textVi: 'Cháu có biết chỗ nào có đồ lạ lấp lánh không?',
            nextNodeId: 'treasure_hints',
          },
          {
            id: 'ask_temple',
            textVi: 'Cháu đã từng lên Chùa Cổ chưa?',
            nextNodeId: 'temple_chat',
          },
          {
            id: 'bye',
            textVi: 'Cháu chơi vui nhé, nhớ cẩn thận kẻo ngã!',
            nextNodeId: null,
          },
        ],
      },
      rice_hill: {
        id: 'rice_hill',
        speakerNameVi: 'Bé Lúa',
        speakerTitleVi: 'Đứa trẻ hiếu kỳ',
        textVi:
          'Ở hướng Tây Nam ngay sau làng đó ạ! Đường đi êm lắm, tới nơi là thấy mấy bậc ruộng vàng rực như nắng luôn. Ở đó còn có cái chòi gỗ ngồi hóng gió mát cực kỳ!',
        choices: [
          {
            id: 'rice_back',
            textVi: 'Nghe thích quá, lát nữa anh/chú ghé xem.',
            nextNodeId: 'root',
          },
          {
            id: 'rice_bye',
            textVi: 'Cảm ơn Bé Lúa nhé!',
            nextNodeId: null,
          },
        ],
      },
      treasure_hints: {
        id: 'treasure_hints',
        speakerNameVi: 'Bé Lúa',
        speakerTitleVi: 'Đứa trẻ hiếu kỳ',
        textVi:
          'Có nha! Cháu thấy mấy chiếc chuông gió phát sáng ở Rừng Trúc với mái hiên làng, còn ven sông có hoa sen lấp lánh đẹp ơi là đẹp! Chú để ý nhìn ánh sáng vàng nhỏ là thấy liền à.',
        choices: [
          {
            id: 'hint_back',
            textVi: 'Bí mật tuyệt vời đấy, cảm ơn cháu!',
            nextNodeId: 'root',
          },
          {
            id: 'hint_bye',
            textVi: 'Cháu đi tìm thử đây.',
            nextNodeId: null,
          },
        ],
      },
      temple_chat: {
        id: 'temple_chat',
        speakerNameVi: 'Bé Lúa',
        speakerTitleVi: 'Đứa trẻ hiếu kỳ',
        textVi:
          'Cháu chưa leo lên tận đỉnh đâu, nhưng mỗi chiều vẫn nghe tiếng chuông ở Chùa Cổ Đỉnh Mây ngân boong... boong... xa lắm! Nghe xong là hết muốn nghịch luôn á.',
        choices: [
          {
            id: 'temple_back',
            textVi: 'Haha, chuông chùa thật kỳ diệu.',
            nextNodeId: 'root',
          },
          {
            id: 'temple_bye',
            textVi: 'Tạm biệt Bé Lúa nhé!',
            nextNodeId: null,
          },
        ],
      },
    },
  },

  // =========================================================================
  // 5. ÔNG HAI — Người lái đò (Bến Đò Chiều)
  // Quest giver for `q_wharf` (Ánh Đèn Bến Đò)
  // =========================================================================
  ong_hai: {
    npcId: 'ong_hai',
    entryNodeId: (_vars, snap) => {
      if (questStatus(snap, 'q_wharf') === 'ready') return 'wharf_ready';
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Mặt sông chiều nay phẳng lặng như gương soi. Ngồi trên cầu gỗ này nhìn dòng nước trôi, bao nhiêu phiền muộn cũng trôi theo hết.',
        choices: [
          {
            id: 'offer_wharf',
            textVi: 'Sao mấy chiếc đèn trên bến chưa sáng hả ông?',
            nextNodeId: 'wharf_offer',
            condition: (_v, s) => questStatus(s, 'q_wharf') === 'available',
          },
          {
            id: 'check_wharf',
            textVi: 'Về chuyện thắp đèn bến đò ấy ạ...',
            nextNodeId: 'wharf_active',
            condition: (_v, s) => questStatus(s, 'q_wharf') === 'active',
          },
          {
            id: 'ask_river',
            textVi: 'Ông chèo đò ở bến này lâu chưa?',
            nextNodeId: 'river_lore',
          },
          {
            id: 'rest_dusk',
            textVi: 'Ngồi nghe nước vỗ mạn thuyền tới tối nhé ông.',
            nextNodeId: 'wharf_night',
            onSelectAction: { type: 'rest_time', targetHour: 20.0 },
          },
          {
            id: 'bye',
            textVi: 'Cháu chào ông Hai ạ.',
            nextNodeId: null,
          },
        ],
      },
      wharf_offer: {
        id: 'wharf_offer',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Đêm qua sương xuống dày, mấy chiếc đèn lồng trên bến cạn sạch dầu rồi. Cháu giúp ông ghé hỏi Chú Ba ở Làng An Yên xin hũ dầu mới, rồi về thắp sáng 3 chiếc đèn dọc Bến Đò Chiều nhé?',
        choices: [
          {
            id: 'accept_wharf',
            textVi: 'Dạ được ạ, cháu sẽ thắp sáng cả bến đò cho ông!',
            nextNodeId: 'wharf_accepted',
            onSelectAction: { type: 'start_quest', questId: 'q_wharf' },
          },
          {
            id: 'decline_wharf',
            textVi: 'Lát nữa cháu ngắm sông xong sẽ quay lại nhận lời nhé.',
            nextNodeId: 'root',
          },
        ],
      },
      wharf_accepted: {
        id: 'wharf_accepted',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Cảm ơn cháu nhiều lắm. Chú Ba ở ngay Làng An Yên, còn 4 chiếc đèn nằm dọc trên cầu gỗ và đầu bến. Thắp sáng đủ 3 chiếc là cả khúc sông rực ấm rồi.',
        choices: [
          {
            id: 'wharf_acc_bye',
            textVi: 'Cháu đi ngay đây ông!',
            nextNodeId: null,
          },
        ],
      },
      wharf_active: {
        id: 'wharf_active',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Cháu nhớ ghé gặp Chú Ba ở Làng An Yên lấy dầu trẩu rồi quay lại bấm E thắp sáng 3 chiếc đèn lồng dọc cầu gỗ nhé.',
        choices: [
          {
            id: 'wharf_act_oil_ok',
            textVi: 'Cháu đã nhận dầu của Chú Ba rồi, giờ ra thắp đèn thôi!',
            nextNodeId: 'wharf_oil_ready',
            condition: (vars) => boolVar(vars, 'chu_ba_gave_oil'),
          },
          {
            id: 'wharf_act_count',
            textVi: 'Cháu đã thắp được mấy chiếc rồi nhỉ?',
            nextNodeId: 'wharf_progress_note',
          },
          {
            id: 'wharf_act_bye',
            textVi: 'Dạ, để cháu làm ngay đây ạ.',
            nextNodeId: null,
          },
        ],
      },
      wharf_oil_ready: {
        id: 'wharf_oil_ready',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Tốt quá! Hũ dầu của chú Ba thơm mùi gỗ mít lắm. Cháu đi dọc cầu gỗ thắp đủ 3 chiếc đèn là bến đò ấm ngay.',
        choices: [
          { id: 'wharf_oil_bye', textVi: 'Cháu đi thắp đèn ngay ạ.', nextNodeId: null },
        ],
      },
      wharf_progress_note: {
        id: 'wharf_progress_note',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Mấy cột đèn ngay trên cầu gỗ trước mặt ông đấy, cháu cứ đi dọc ra mũi bến sẽ thấy rõ từng chiếc.',
        choices: [
          {
            id: 'wharf_prog_back',
            textVi: 'Cảm ơn ông nhắc cháu.',
            nextNodeId: 'root',
            condition: (vars) => numVar(vars, 'lantern_count') >= 0,
          },
        ],
      },
      wharf_ready: {
        id: 'wharf_ready',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Chà... nhìn kìa lữ khách! Ba ánh đèn vàng ấm soi xuống mặt nước long lanh quá. Lâu rồi Bến Đò Chiều mới đẹp và yên bình đến thế. Ông thả một chiếc đèn trời cảm ơn cháu nhé!',
        choices: [
          {
            id: 'complete_wharf',
            textVi: 'Cùng ông Hai ngắm ánh đèn trên mặt sông.',
            nextNodeId: 'wharf_done',
            onSelectAction: { type: 'complete_quest', questId: 'q_wharf' },
          },
        ],
      },
      wharf_done: {
        id: 'wharf_done',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Có ánh đèn dẫn lối thì dù trời tối thế nào lòng người vẫn thấy gần nhà. Cảm ơn cháu nhiều lắm!',
        choices: [
          {
            id: 'wharf_done_lantern',
            textVi: 'Thả một chiếc đèn trời bên bến sông.',
            nextNodeId: null,
            onSelectAction: { type: 'release_lantern' },
          },
          {
            id: 'wharf_done_bye',
            textVi: 'Cháu chào ông Hai nhé.',
            nextNodeId: null,
          },
        ],
      },
      river_lore: {
        id: 'river_lore',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Hơn bốn chục mùa nước nổi rồi cháu ạ. Con sông này chảy qua Cầu Đá Rêu nối đôi bờ, hiền hòa quanh năm. Chiều nào đom đóm cũng bay dọc bờ lau trông như dải ngân hà rơi xuống mặt nước.',
        choices: [
          {
            id: 'river_back',
            textVi: 'Nghe thơ mộng quá ông ạ.',
            nextNodeId: 'root',
          },
          {
            id: 'river_bye',
            textVi: 'Cháu chào ông đi ngắm sông tiếp.',
            nextNodeId: null,
          },
        ],
      },
      wharf_night: {
        id: 'wharf_night',
        speakerNameVi: 'Ông Hai',
        speakerTitleVi: 'Người lái đò',
        textVi:
          'Màn đêm buông xuống êm quá. Đom đóm bắt đầu sáng lên ngoài bụi lau kia rồi đấy cháu.',
        choices: [
          { id: 'night_bye', textVi: 'Đẹp thật ông ạ!', nextNodeId: null },
        ],
      },
    },
  },

  // =========================================================================
  // 6. BÀ TƯ — Thầy thuốc (Rừng Trúc Sương)
  // Quest giver for `q_herbs` (Thảo Dược Trong Sương)
  // =========================================================================
  ba_tu: {
    npcId: 'ba_tu',
    entryNodeId: (_vars, snap) => {
      if (questStatus(snap, 'q_herbs') === 'ready') return 'herbs_ready';
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi:
          'Vào trong bóng trúc nghỉ chân đi cháu. Sương sớm ở Rừng Trúc Sương thấm vào hơi thở mát và lành lắm.',
        choices: [
          {
            id: 'offer_herbs',
            textVi: 'Bà đang tìm hái loại thảo dược gì thế ạ?',
            nextNodeId: 'herbs_offer',
            condition: (_v, s) => questStatus(s, 'q_herbs') === 'available',
          },
          {
            id: 'check_herbs',
            textVi: 'Cháu đang tìm thảo dược trong sương cho bà đây ạ.',
            nextNodeId: 'herbs_active',
            condition: (_v, s) => questStatus(s, 'q_herbs') === 'active',
          },
          {
            id: 'ask_bamboo',
            textVi: 'Sao Rừng Trúc Sương lại yên ắng đến vậy hả bà?',
            nextNodeId: 'bamboo_lore',
          },
          {
            id: 'bye',
            textVi: 'Cháu chào bà Tư nhé.',
            nextNodeId: null,
          },
        ],
      },
      herbs_offer: {
        id: 'herbs_offer',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi:
          'Lưng bà dạo này hơi mỏi, khó đi xa. Quanh Rừng Trúc Sương, Đồi Lúa Vàng và chân Chùa Cổ có 4 nhánh thảo dược quý — Trà Shan Tuyết, Bạc Hà, Cỏ Mật và Cúc Dại. Cháu nhặt giúp bà được không?',
        choices: [
          {
            id: 'accept_herbs',
            textVi: 'Dạ được ạ, cháu sẽ gom đủ 4 nhánh về cho bà!',
            nextNodeId: 'herbs_accepted',
            onSelectAction: { type: 'start_quest', questId: 'q_herbs' },
          },
          {
            id: 'decline_herbs',
            textVi: 'Để cháu dạo thêm một chút rồi quay lại giúp bà nhé.',
            nextNodeId: 'root',
          },
        ],
      },
      herbs_accepted: {
        id: 'herbs_accepted',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi:
          'Thảo dược thường mọc ngay dưới tán trúc và bên đường đá, tỏa ánh sáng ngọc dịu nhẹ. Nhặt đủ 4 nhánh thì quay về am trúc bà pha trà mời nhé.',
        choices: [
          {
            id: 'herbs_acc_bye',
            textVi: 'Dạ, cháu đi tìm ngay đây ạ!',
            nextNodeId: null,
          },
        ],
      },
      herbs_active: {
        id: 'herbs_active',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi:
          'Hai nhánh nằm ngay trong Rừng Trúc Sương, một nhánh ở Đồi Lúa Vàng và một nhánh gần chân Chùa Cổ Đỉnh Mây. Cứ thong thả tìm thôi cháu.',
        choices: [
          {
            id: 'herbs_act_back',
            textVi: 'Cháu hỏi bà chuyện khác chút nhé.',
            nextNodeId: 'root',
          },
          {
            id: 'herbs_act_bye',
            textVi: 'Cháu đi hái tiếp ngay đây.',
            nextNodeId: null,
          },
        ],
      },
      herbs_ready: {
        id: 'herbs_ready',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi:
          'Ôi thơm quá! Đủ cả bốn vị thảo dược còn tươi nguyên sương sớm. Bà cảm ơn tấm lòng thơm thảo của cháu, mời cháu chén nước lá mát dịu này nhé!',
        choices: [
          {
            id: 'complete_herbs',
            textVi: 'Gửi bà Tư 4 nhánh thảo dược quý.',
            nextNodeId: 'herbs_done',
            onSelectAction: { type: 'complete_quest', questId: 'q_herbs' },
          },
        ],
      },
      herbs_done: {
        id: 'herbs_done',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi:
          'Bà sẽ phơi một phần gửi sang Bác Năm pha trà, phần còn lại cất vào túi thơm tặng làng. Chúc cháu bước chân đi đâu cũng nhẹ nhàng bình an.',
        choices: [
          {
            id: 'herbs_done_back',
            textVi: 'Cảm ơn bà nhiều lắm ạ!',
            nextNodeId: 'root',
          },
          {
            id: 'herbs_done_bye',
            textVi: 'Cháu chào bà Tư đi tiếp nhé.',
            nextNodeId: null,
          },
        ],
      },
      bamboo_lore: {
        id: 'bamboo_lore',
        speakerNameVi: 'Bà Tư',
        speakerTitleVi: 'Thầy thuốc',
        textVi:
          'Trúc mọc dày chắn bớt gió lớn, chỉ chừa lại tiếng lá chạm nhau khe khẽ. Khi lòng thấy ồn ào quá, cứ đứng yên đây nghe gió qua ba hơi thở là thấy lòng trong lại ngay.',
        choices: [
          { id: 'bamboo_back', textVi: 'Lời bà dịu quá.', nextNodeId: 'root' },
          { id: 'bamboo_bye', textVi: 'Cháu cảm ơn bà.', nextNodeId: null },
        ],
      },
    },
  },

  // =========================================================================
  // 7. TIỂU SƯ TỊNH TÂM — Chú tiểu giữ chùa (Chùa Cổ Đỉnh Mây)
  // Quest giver for `q_bell` (Tiếng Chuông Đỉnh Mây)
  // =========================================================================
  tieu_su: {
    npcId: 'tieu_su',
    entryNodeId: (_vars, snap) => {
      if (questStatus(snap, 'q_bell') === 'ready') return 'bell_ready';
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi:
          'A di đà Phật. Thí chủ leo lên tận sân Chùa Cổ Đỉnh Mây chắc hẳn đã mỏi chân. Mời thí chủ hít một hơi hương trầm cho tĩnh tâm.',
        choices: [
          {
            id: 'offer_bell',
            textVi: 'Con có thể thỉnh chiếc chuông lớn kia không ạ?',
            nextNodeId: 'bell_offer',
            condition: (_v, s) => questStatus(s, 'q_bell') === 'available',
          },
          {
            id: 'check_bell',
            textVi: 'Con chuẩn bị ra thỉnh Đại Hồng Chung đây ạ.',
            nextNodeId: 'bell_active',
            condition: (_v, s) => questStatus(s, 'q_bell') === 'active',
          },
          {
            id: 'ask_peace',
            textVi: 'Làm sao để giữ lòng bình yên như ở trên chùa này ạ?',
            nextNodeId: 'peace_lore',
          },
          {
            id: 'bye',
            textVi: 'Con chào Tiểu Sư ạ.',
            nextNodeId: null,
          },
        ],
      },
      bell_offer: {
        id: 'bell_offer',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi:
          'Duyên lành lắm ạ! Sư phụ dặn hôm nay người có lòng tĩnh ghé qua hãy thỉnh một tiếng Đại Hồng Chung cầu bình an cho cả thung lũng. Thí chủ có nguyện thỉnh chuông không?',
        choices: [
          {
            id: 'accept_bell',
            textVi: 'Vâng, con xin nguyện thỉnh một tiếng chuông bình an.',
            nextNodeId: 'bell_accepted',
            onSelectAction: { type: 'start_quest', questId: 'q_bell' },
          },
          {
            id: 'decline_bell',
            textVi: 'Để con ngắm sân chùa thêm một chút rồi quay lại nhé.',
            nextNodeId: 'root',
          },
        ],
      },
      bell_accepted: {
        id: 'bell_accepted',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi:
          'Gác chuông nằm ngay phía phải sân chùa. Thí chủ lại gần và bấm E để thỉnh chuông, rồi quay về trò chuyện cùng tiểu tăng nhé.',
        choices: [
          { id: 'bell_acc_bye', textVi: 'Con xin đi thỉnh chuông.', nextNodeId: null },
        ],
      },
      bell_active: {
        id: 'bell_active',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi:
          'Đại Hồng Chung treo ở gác gỗ bên cạnh chính điện. Lắng lòng lại rồi thỉnh một tiếng thật tròn nhé thí chủ.',
        choices: [
          { id: 'bell_act_bye', textVi: 'Con cảm ơn Tiểu Sư.', nextNodeId: null },
        ],
      },
      bell_ready: {
        id: 'bell_ready',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi:
          'A di đà Phật... tiếng chuông lúc nãy trầm ấm và ngân xa quá, gió đưa khắp cả Làng An Yên dưới chân núi. Cảm ơn thí chủ đã gửi một lời chúc bình an tới Cố Hương.',
        choices: [
          {
            id: 'complete_bell',
            textVi: 'Lắng nghe dư âm tiếng chuông cùng Tiểu Sư.',
            nextNodeId: 'bell_done',
            onSelectAction: { type: 'complete_quest', questId: 'q_bell' },
          },
        ],
      },
      bell_done: {
        id: 'bell_done',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi:
          'Khi nào thí chủ muốn buông bớt muộn phiền, cứ trở lại sân chùa này thỉnh thêm một tiếng chuông nhé.',
        choices: [
          { id: 'bell_done_back', textVi: 'Con sẽ nhớ mãi buổi chiều này.', nextNodeId: 'root' },
          { id: 'bell_done_bye', textVi: 'Con chào Tiểu Sư.', nextNodeId: null },
        ],
      },
      peace_lore: {
        id: 'peace_lore',
        speakerNameVi: 'Tiểu Sư Tịnh Tâm',
        speakerTitleVi: 'Chú tiểu giữ chùa',
        textVi:
          'Như đứng trên đỉnh núi ngắm mây vậy thí chủ ạ: mây trôi qua thì cứ để mây trôi, núi vẫn đứng yên. Không vội giữ, không vội xua, lòng tự khắc an.',
        choices: [
          { id: 'peace_back', textVi: 'Nghe thật nhẹ nhõm.', nextNodeId: 'root' },
          { id: 'peace_bye', textVi: 'Con cảm ơn lời khuyên của Tiểu Sư.', nextNodeId: null },
        ],
      },
    },
  },

  // =========================================================================
  // 8. MINH KHÔI — Họa sĩ lữ hành (roams scenic trails)
  // Quest giver for `q_painter` (Bức Họa Thiên Lý)
  // =========================================================================
  minh_khoi: {
    npcId: 'minh_khoi',
    entryNodeId: (_vars, snap) => {
      if (questStatus(snap, 'q_painter') === 'ready') return 'painter_ready';
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi:
          'Chào người đồng hành! Trùng hợp quá, chúng ta lại gặp nhau giữa đường gió mát. Tôi đang gom cảnh sắc thung lũng vào cuộn giấy dó này.',
        choices: [
          {
            id: 'offer_painter',
            textVi: 'Bức họa của anh còn thiếu những góc nào ạ?',
            nextNodeId: 'painter_offer',
            condition: (_v, s) => questStatus(s, 'q_painter') === 'available',
          },
          {
            id: 'check_painter',
            textVi: 'Tôi đang khám phá thêm các danh thắng đây.',
            nextNodeId: 'painter_active',
            condition: (_v, s) => questStatus(s, 'q_painter') === 'active',
          },
          {
            id: 'ask_fav_view',
            textVi: 'Trong Cố Hương, anh thích vẽ nơi nào nhất?',
            nextNodeId: 'fav_view',
          },
          {
            id: 'bye',
            textVi: 'Chúc anh vẽ được bức tranh ưng ý!',
            nextNodeId: null,
          },
        ],
      },
      painter_offer: {
        id: 'painter_offer',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi:
          'Tôi đang thực hiện bức họa toàn cảnh Cố Hương. Nếu bạn đi qua và kích hoạt bia đá tại ít nhất 4 danh thắng, hãy kể tôi nghe cảm nhận về ánh sáng và gió nơi ấy nhé?',
        choices: [
          {
            id: 'accept_painter',
            textVi: 'Nhất trí! Tôi sẽ đi khám phá 4 danh thắng cho anh.',
            nextNodeId: 'painter_accepted',
            onSelectAction: { type: 'start_quest', questId: 'q_painter' },
          },
          {
            id: 'decline_painter',
            textVi: 'Để tôi thong thả dạo bước thêm rồi quay lại nhận lời nhé.',
            nextNodeId: 'root',
          },
        ],
      },
      painter_accepted: {
        id: 'painter_accepted',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi:
          'Tuyệt vời! Bạn chỉ cần mở bản đồ (phím M) để định hướng tới các danh thắng. Khi tới gần hãy tương tác với bia đá ký ức để đánh dấu hành trình.',
        choices: [
          { id: 'paint_acc_bye', textVi: 'Hẹn gặp lại anh trên đường nhé!', nextNodeId: null },
        ],
      },
      painter_active: {
        id: 'painter_active',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi:
          'Hãy đặt chân tới đủ 4 danh thắng của thung lũng (như Làng An Yên, Cầu Đá Rêu, Bến Đò Chiều, Đồi Lúa Vàng, Rừng Trúc Sương...). Khi nào xong cứ gặp lại tôi dọc đường nhé!',
        choices: [
          { id: 'paint_act_back', textVi: 'Để tôi hỏi chuyện khác chút.', nextNodeId: 'root' },
          { id: 'paint_act_bye', textVi: 'Chào họa sĩ!', nextNodeId: null },
        ],
      },
      painter_ready: {
        id: 'painter_ready',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi:
          'Ánh mắt bạn sáng hẳn lên rồi kìa! Nghe bạn kể lại sắc rêu trên cầu, mùi lúa chín và sương rừng trúc, tôi bỗng thấy bức họa của mình có hồn trọn vẹn. Xin tặng bạn bản phác thảo đầu tiên!',
        choices: [
          {
            id: 'complete_painter',
            textVi: 'Chia sẻ cảm nhận và chiêm ngưỡng bức họa hoàn thành.',
            nextNodeId: 'painter_done',
            onSelectAction: { type: 'complete_quest', questId: 'q_painter' },
          },
        ],
      },
      painter_done: {
        id: 'painter_done',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi:
          'Thung lũng này càng nhìn kỹ càng thương. Nếu có dịp, bạn hãy nhấn phím P chụp lại vài khoảnh khắc đẹp để giữ làm kỷ niệm nhé!',
        choices: [
          { id: 'paint_done_back', textVi: 'Cảm ơn Minh Khôi nhiều lắm!', nextNodeId: 'root' },
          { id: 'paint_done_bye', textVi: 'Hẹn gặp lại họa sĩ!', nextNodeId: null },
        ],
      },
      fav_view: {
        id: 'fav_view',
        speakerNameVi: 'Minh Khôi',
        speakerTitleVi: 'Họa sĩ lữ hành',
        textVi:
          'Khó chọn lắm, nhưng lúc hoàng hôn đứng giữa Cầu Đá Rêu nhìn về Bến Đò Chiều là mê nhất. Mặt sông óng ánh vàng cam, bóng mái chùa ẩn hiện xa xa trên núi.',
        choices: [
          { id: 'fav_back', textVi: 'Tôi nhất định sẽ đứng ở đó chụp một tấm.', nextNodeId: 'root' },
          { id: 'fav_bye', textVi: 'Cảm ơn anh gợi ý!', nextNodeId: null },
        ],
      },
    },
  },

  // =========================================================================
  // 9. CÔ ĐÀO — Chủ sạp gốm cổ (Chợ Phiên Ven Sông)
  // Quest giver for `q_market` (Nhịp Trống Chợ Phiên)
  // =========================================================================
  co_dao: {
    npcId: 'co_dao',
    entryNodeId: (_vars, snap) => {
      if (questStatus(snap, 'q_market') === 'ready') return 'market_ready';
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi:
          'Chào lữ khách ghé Chợ Phiên Ven Sông! Sạp nhà tôi toàn gốm men ngọc nung củi. Nghe tiếng gió sông thổi qua dãy sạp vui tai lắm phải không?',
        choices: [
          {
            id: 'offer_market',
            textVi: 'Sạp cô có cần chuẩn bị gì cho hội chợ chiều nay không ạ?',
            nextNodeId: 'market_offer',
            condition: (_v, s) => questStatus(s, 'q_market') === 'available',
          },
          {
            id: 'check_market',
            textVi: 'Cháu đang gom gỗ khắc và chuẩn bị đánh trống hội đây ạ.',
            nextNodeId: 'market_active',
            condition: (_v, s) => questStatus(s, 'q_market') === 'active',
          },
          {
            id: 'ask_pottery',
            textVi: 'Gốm men ngọc ở đây làm từ đất nào mà dịu mắt thế ạ?',
            nextNodeId: 'pottery_lore',
          },
          {
            id: 'bye',
            textVi: 'Cháu dạo quanh chợ chút nhé cô Đào!',
            nextNodeId: null,
          },
        ],
      },
      market_offer: {
        id: 'market_offer',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi:
          'May quá gặp đúng bạn hiền! Để mở hội Chợ Phiên thật ấm, tôi cần 3 mảnh gỗ khắc cổ làm thẻ trưng bày và một hồi Trống hội vang ngay giữa sân chợ. Bạn giúp tôi một tay nhé?',
        choices: [
          {
            id: 'accept_market',
            textVi: 'Dạ được ạ! Cháu sẽ gom 3 mảnh gỗ khắc và đánh trống hội.',
            nextNodeId: 'market_accepted',
            onSelectAction: { type: 'start_quest', questId: 'q_market' },
          },
          {
            id: 'decline_market',
            textVi: 'Để cháu ngắm chợ thêm chút rồi quay lại giúp cô nhé.',
            nextNodeId: 'root',
          },
        ],
      },
      market_accepted: {
        id: 'market_accepted',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi:
          'Cảm ơn bạn nhiều lắm! Gỗ khắc nằm rải rác ở Cầu Đá Rêu, Chợ Phiên, Đồi Lúa, Chùa Cổ, Thác Bạc và Đài Vọng Cổ. Còn chiếc Trống hội nằm ngay giữa sân chợ, lại gần bấm E đánh vang một tiếng nhé!',
        choices: [
          { id: 'market_acc_bye', textVi: 'Cháu đi ngay đây cô Đào!', nextNodeId: null },
        ],
      },
      market_active: {
        id: 'market_active',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi:
          'Cứ thong thả gom đủ 3 mảnh gỗ khắc cổ quanh thung lũng rồi đánh Trống hội giữa sân Chợ Phiên nhé. Có tiếng trống là cả khúc sông rộn ràng ngay!',
        choices: [
          { id: 'market_act_back', textVi: 'Để cháu hỏi cô chuyện khác chút.', nextNodeId: 'root' },
          { id: 'market_act_bye', textVi: 'Cháu đi tìm tiếp đây ạ.', nextNodeId: null },
        ],
      },
      market_ready: {
        id: 'market_ready',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi:
          'Ôi! Hồi trống vừa rồi vang vọng khắp khúc sông, bà con ai cũng mỉm cười vỗ tay! Ba mảnh gỗ khắc cổ lại tinh xảo quá. Tôi tặng bạn một lời chúc may mắn và bình gốm nhỏ giữ duyên Chợ Phiên!',
        choices: [
          {
            id: 'complete_market',
            textVi: 'Gửi cô Đào 3 mảnh gỗ khắc và mừng hội chợ rộn ràng.',
            nextNodeId: 'market_done',
            onSelectAction: { type: 'complete_quest', questId: 'q_market' },
          },
        ],
      },
      market_done: {
        id: 'market_done',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi:
          'Lúc nào muốn nghe tiếng trống giòn giã vui tai, bạn cứ ghé lại sân Chợ Phiên đánh thêm vài nhịp nhé!',
        choices: [
          { id: 'market_done_back', textVi: 'Chợ mình vui và ấm áp quá!', nextNodeId: 'root' },
          { id: 'market_done_bye', textVi: 'Cháu chào cô Đào nhé.', nextNodeId: null },
        ],
      },
      pottery_lore: {
        id: 'pottery_lore',
        speakerNameVi: 'Cô Đào',
        speakerTitleVi: 'Chủ sạp gốm cổ',
        textVi:
          'Đất sét lọc mịn lấy ở bãi bồi hạ nguồn sông, tráng men tro rơm Đồi Lúa Vàng rồi nung chậm ba đêm liền. Ra lò men có màu xanh ngọc dịu hệt như nước hồ Thác Bạc vậy.',
        choices: [
          { id: 'pottery_back', textVi: 'Nghe thật công phu và tinh tế.', nextNodeId: 'root' },
          { id: 'pottery_bye', textVi: 'Cảm ơn cô chia sẻ.', nextNodeId: null },
        ],
      },
    },
  },

  // =========================================================================
  // 10. CỤ ĐỒ THANH — Học giả vườn đào (Vườn Đào Thư Các)
  // Quest giver for `q_blossom` (Thơ Cổ Vườn Đào)
  // =========================================================================
  cu_do: {
    npcId: 'cu_do',
    entryNodeId: (_vars, snap) => {
      if (questStatus(snap, 'q_blossom') === 'ready') return 'blossom_ready';
      return 'root';
    },
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi:
          'A, có khách quý ghé Thư Các giữa mùa đào nở! Mời bước nhẹ chân kẻo làm giật mình mấy cánh hoa hồng vừa đậu trên thềm đá.',
        choices: [
          {
            id: 'offer_blossom',
            textVi: 'Thưa cụ, ở Vườn Đào có điều gì thú vị nhất ạ?',
            nextNodeId: 'blossom_offer',
            condition: (_v, s) => questStatus(s, 'q_blossom') === 'available',
          },
          {
            id: 'check_blossom',
            textVi: 'Cháu đang đọc Bia Thơ Cổ và tìm chuông gió cho cụ ạ.',
            nextNodeId: 'blossom_active',
            condition: (_v, s) => questStatus(s, 'q_blossom') === 'active',
          },
          {
            id: 'ask_pavilion',
            textVi: 'Cháu có thể bước vào trong Thư Các ngắm sách không ạ?',
            nextNodeId: 'pavilion_lore',
          },
          {
            id: 'bye',
            textVi: 'Cháu chào cụ Đồ Thanh ạ.',
            nextNodeId: null,
          },
        ],
      },
      blossom_offer: {
        id: 'blossom_offer',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi:
          'Cổ nhân có dựng tấm Bia Thơ Cổ ngoài sân đào. Nếu cháu đọc bài thơ ấy cho lắng lòng, rồi nhặt giúp lão 2 chiếc chuông gió treo thêm lên hiên Thư Các, lão xin tặng cháu một lời chúc xuân ngàn năm!',
        choices: [
          {
            id: 'accept_blossom',
            textVi: 'Dạ cháu rất sẵn lòng ạ! Để cháu ra đọc Bia Thơ Cổ ngay.',
            nextNodeId: 'blossom_accepted',
            onSelectAction: { type: 'start_quest', questId: 'q_blossom' },
          },
          {
            id: 'decline_blossom',
            textVi: 'Cháu xin phép dạo ngắm hoa đào thêm chút rồi quay lại nhé.',
            nextNodeId: 'root',
          },
        ],
      },
      blossom_accepted: {
        id: 'blossom_accepted',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi:
          'Tấm Bia Thơ Cổ đứng ngay phía Nam sân Thư Các dưới tán đào. Chuông gió thì hay treo quanh Gác Đào, Rừng Trúc, mái hiên làng hay Chùa Cổ.',
        choices: [
          { id: 'blossom_acc_bye', textVi: 'Cháu nhớ rồi, cảm ơn cụ!', nextNodeId: null },
        ],
      },
      blossom_active: {
        id: 'blossom_active',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi:
          'Hãy lại gần Bia Thơ Cổ bấm E để đọc, và gom đủ 2 chiếc chuông gió nhé. Gió thổi nghe tiếng chuông lẫn hương đào thì tuyệt diệu lắm.',
        choices: [
          { id: 'blossom_act_back', textVi: 'Cháu hỏi cụ thêm chút chuyện nhé.', nextNodeId: 'root' },
          { id: 'blossom_act_bye', textVi: 'Dạ cháu đi ngay đây ạ.', nextNodeId: null },
        ],
      },
      blossom_ready: {
        id: 'blossom_ready',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi:
          'Tâm ý cháu thật thanh tao! Hai chiếc chuông gió ngân lên giữa mưa hoa đào thế này, lão nghe mà nhớ lại thuở thiếu thời đọc sách. Xin chúc cháu bốn mùa an yên, bước chân đi đâu cũng gặp duyên lành.',
        choices: [
          {
            id: 'complete_blossom',
            textVi: 'Gửi cụ 2 chiếc chuông gió và đón nhận lời chúc xuân.',
            nextNodeId: 'blossom_done',
            onSelectAction: { type: 'complete_quest', questId: 'q_blossom' },
          },
        ],
      },
      blossom_done: {
        id: 'blossom_done',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi:
          'Chiếu thư pháp trong Thư Các luôn trải sẵn cho cháu. Khi nào mỏi chân hãy vào ngồi nghe gió xuân thổi qua hiên nhé.',
        choices: [
          { id: 'blossom_done_back', textVi: 'Cảm ơn cụ Đồ rất nhiều ạ.', nextNodeId: 'root' },
          { id: 'blossom_done_bye', textVi: 'Cháu chào cụ đi thưởng ngoạn tiếp.', nextNodeId: null },
        ],
      },
      pavilion_lore: {
        id: 'pavilion_lore',
        speakerNameVi: 'Cụ Đồ Thanh',
        speakerTitleVi: 'Học giả vườn đào',
        textVi:
          'Cửa Thư Các luôn mở rộng đón người yêu tĩnh lặng. Bên trong có bàn thư pháp gỗ trầm và tấm chiếu cói hướng ra biển hoa đào. Cứ tự nhiên bước vào nghỉ chân nhé cháu.',
        choices: [
          { id: 'pav_back', textVi: 'Dạ cháu sẽ ghé vào ngồi thư giãn.', nextNodeId: 'root' },
          { id: 'pav_bye', textVi: 'Cháu cảm ơn cụ.', nextNodeId: null },
        ],
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Dynamic Regional & Role Dialogue Generator for all 40 Ambient Villagers
// Guarantees zero dead clicks and warm, authentic Vietnamese interactions!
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
    landmarkHintVi:
      'Quanh giếng cổ làng mình lúc nào cũng mát lành. Từ đây bạn đi về Đông là qua Cầu Đá Rêu, lên Nam là Đài Vọng Cổ, sang Tây là Đồi Lúa Vàng.',
    storyTipVi: 'Bác Năm quán trà và Chú Ba thợ mộc hay có chuyện thú vị để nhờ lữ khách lắm đấy!',
    restHour: 17.5,
    restTextVi: 'Ngồi nghỉ hóng gió gốc đa tới lúc chiều buông màu hổ phách.',
  },
  cau_da_reu: {
    regionNameVi: 'Cầu Đá Rêu',
    landmarkHintVi:
      'Cây cầu vòm này nối đôi bờ sông đã hơn trăm năm. Qua bên kia bờ Đông rẽ trái là Bến Đò Chiều, rẽ phải là Chợ Phiên Ven Sông.',
    storyTipVi: 'Bạn có thể gặp Họa Sĩ Minh Khôi hay dạo quanh đây vẽ bóng cầu trên mặt nước.',
    restHour: 17.8,
    restTextVi: 'Chờ hoàng hôn nhuộm vàng mặt sông dưới chân cầu.',
  },
  ben_do_chieu: {
    regionNameVi: 'Bến Đò Chiều',
    landmarkHintVi:
      'Mũi cầu gỗ vươn thẳng ra khúc sông lặng sóng. Tối xuống thắp đèn lồng soi bóng xuống nước trông thơ mộng lắm.',
    storyTipVi: 'Ông Hai lái đò đang trông mong có người phụ thắp sáng 3 chiếc đèn lồng trên bến đấy.',
    restHour: 18.8,
    restTextVi: 'Ngồi nghe nước vỗ cầu gỗ tới khi hoàng hôn lên đèn.',
  },
  doi_lua_vang: {
    regionNameVi: 'Đồi Lúa Vàng',
    landmarkHintVi:
      'Những bậc ruộng uốn lượn theo triền đồi quanh năm đầy nắng gió. Đi chếch Tây Nam sẽ tới Vườn Đào Thư Các, còn phía Bắc là đường sang Thác Bạc.',
    storyTipVi: 'Quanh bờ ruộng hay có thảo dược cỏ mật và mảnh gỗ khắc cổ bị bỏ quên đấy.',
    restHour: 16.8,
    restTextVi: 'Ngắm sóng lúa nghiêng mình trong nắng xế chiều.',
  },
  rung_truc_suong: {
    regionNameVi: 'Rừng Trúc Sương',
    landmarkHintVi:
      'Đi sâu qua rặng trúc là tới lối mòn dẫn thẳng sang Thác Bạc Khe Đá. Sương ở đây mát dịu cả ngày.',
    storyTipVi: 'Bà Tư thầy thuốc ở gần am trúc cổ hay nhờ tìm lá bạc hà với trà Shan Tuyết.',
    restHour: 6.5,
    restTextVi: 'Nghỉ ngơi đón làn sương sớm trắng xóa giữa rừng trúc.',
  },
  chua_co_dinh_may: {
    regionNameVi: 'Chùa Cổ Đỉnh Mây',
    landmarkHintVi:
      'Cửa chính điện Chùa Cổ luôn mở rộng! Bạn có thể bước vào bên trong thắp nén hương trầm và ngồi thiền trên bồ đoàn.',
    storyTipVi: 'Tiểu Sư Tịnh Tâm ở sân chùa rất vui nếu bạn thỉnh một tiếng Đại Hồng Chung cầu an.',
    restHour: 6.2,
    restTextVi: 'Chờ bình minh dâng biển mây trắng ngang mái chùa.',
  },
  dai_vong_co: {
    regionNameVi: 'Đài Vọng Cổ',
    landmarkHintVi:
      'Đây là đỉnh núi cao nhất Đại Thung Lũng, nhìn thấy trọn cả dòng sông, ruộng lúa, chùa cổ và vườn đào.',
    storyTipVi: 'Khi khám phá đủ 10 danh thắng và thắp sáng ngọn đèn trên đỉnh này, bầu trời đêm sẽ ngập tràn đèn trời!',
    restHour: 20.5,
    restTextVi: 'Chờ màn đêm buông xuống để ngắm ngàn sao trên đỉnh Vọng Cổ.',
  },
  cho_phien: {
    regionNameVi: 'Chợ Phiên Ven Sông',
    landmarkHintVi:
      'Chợ nằm ngay khúc sông uốn lượn phía Đông. Giữa sân có chiếc Trống hội lớn, lại gần bấm E là đánh vang rộn ràng cả bến!',
    storyTipVi: 'Cô Đào chủ sạp gốm cổ đang cần 3 mảnh gỗ khắc và một hồi trống hội mở phiên đấy.',
    restHour: 17.2,
    restTextVi: 'Dạo chợ chờ lúc đèn lồng chiều bắt đầu thắp sáng.',
  },
  thac_bac: {
    regionNameVi: 'Thác Bạc Khe Đá',
    landmarkHintVi:
      'Ngọn thác nhiều tầng đổ xuống hồ nước xanh ngọc quanh năm mát lạnh. Phiến Đá Nguyện Ước nằm ngay mép bắc hồ ngọc.',
    storyTipVi: 'Lại gần Đá Nguyện Ước bấm E để gửi một lời chúc bình an theo hơi nước thác nhé!',
    restHour: 10.0,
    restTextVi: 'Nghe tiếng thác đổ dưới nắng mai trong veo.',
  },
  vuon_dao: {
    regionNameVi: 'Vườn Đào Thư Các',
    landmarkHintVi:
      'Thư Các gỗ trầm hương mở cửa đón khách vào ngồi đọc sách trên chiếu cói. Ngoài sân có tấm Bia Thơ Cổ dưới gốc đào.',
    storyTipVi: 'Cụ Đồ Thanh sẽ rất mừng nếu bạn đọc Bia Thơ Cổ và gom 2 chiếc chuông gió về treo hiên.',
    restHour: 7.0,
    restTextVi: 'Ngắm nắng sớm rọi qua tán hoa đào hồng.',
  },
};

const generatedDialogueCache = new Map<NpcId, DialogueGraph>();

/**
 * Returns the DialogueGraph for ANY of the 50 NPCs:
 * - Named story NPCs return their hand-authored branching graph from `DIALOGUE_GRAPHS`.
 * - Ambient regional villagers return a cached, region- and role-aware branching graph
 *   with warm Vietnamese dialogue, local lore, helpful quest hints, and optional rest.
 */
export function getDialogueGraphForNpc(npcId: NpcId): DialogueGraph {
  const authored = DIALOGUE_GRAPHS[npcId];
  if (authored) return authored;

  const cached = generatedDialogueCache.get(npcId);
  if (cached) return cached;

  const def = getNpcDefById(npcId);
  const lore = REGION_LORE[def.homeLandmark] ?? REGION_LORE.lang_an_yen;

  const graph: DialogueGraph = {
    npcId: def.id,
    entryNodeId: 'root',
    nodes: {
      root: {
        id: 'root',
        speakerNameVi: def.nameVi,
        speakerTitleVi: def.titleVi,
        textVi: def.greetingVi,
        choices: [
          {
            id: 'ask_region',
            textVi: `Ở ${lore.regionNameVi} có cảnh nào đẹp ạ?`,
            nextNodeId: 'region_info',
          },
          {
            id: 'ask_tip',
            textVi: 'Có ai quanh đây cần giúp đỡ không ạ?',
            nextNodeId: 'local_tip',
          },
          {
            id: 'rest_here',
            textVi: 'Ngồi nghỉ ngắm cảnh một lát cùng bạn nhé.',
            nextNodeId: 'rest_done',
            onSelectAction: { type: 'rest_time', targetHour: lore.restHour },
          },
          {
            id: 'bye',
            textVi: `Chào ${def.nameVi}, cháu đi dạo tiếp nhé!`,
            nextNodeId: null,
          },
        ],
      },
      region_info: {
        id: 'region_info',
        speakerNameVi: def.nameVi,
        speakerTitleVi: def.titleVi,
        textVi: lore.landmarkHintVi,
        choices: [
          {
            id: 'region_tip',
            textVi: 'Thú vị quá, còn chuyện gì quanh đây nữa không?',
            nextNodeId: 'local_tip',
          },
          {
            id: 'region_back',
            textVi: 'Cảm ơn bạn chia sẻ nhé.',
            nextNodeId: 'root',
          },
          {
            id: 'region_bye',
            textVi: 'Cháu đi ngắm cảnh ngay đây!',
            nextNodeId: null,
          },
        ],
      },
      local_tip: {
        id: 'local_tip',
        speakerNameVi: def.nameVi,
        speakerTitleVi: def.titleVi,
        textVi: lore.storyTipVi,
        choices: [
          {
            id: 'tip_back',
            textVi: 'Cảm ơn nhiều nhé, cháu hỏi thêm chút.',
            nextNodeId: 'root',
          },
          {
            id: 'tip_bye',
            textVi: 'Cháu nhớ rồi, tạm biệt nhé!',
            nextNodeId: null,
          },
        ],
      },
      rest_done: {
        id: 'rest_done',
        speakerNameVi: def.nameVi,
        speakerTitleVi: def.titleVi,
        textVi: lore.restTextVi,
        choices: [
          {
            id: 'rest_bye',
            textVi: 'Thật thư thái, cảm ơn bạn nhiều!',
            nextNodeId: null,
          },
        ],
      },
    },
  };

  generatedDialogueCache.set(npcId, graph);
  return graph;
}
