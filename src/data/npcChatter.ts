import type { LandmarkId, NpcId, NpcRole, TimeOfDayPhase } from '../types';

export interface ChatterLine {
  speaker: 'a' | 'b';
  text: string;
  duration: number;
}

export interface ChatterScript {
  id: string;
  /** Optional specific NPC pair (order-independent) */
  pair?: readonly [NpcId, NpcId];
  /** Optional time-of-day phases where this script fits best */
  phases?: readonly TimeOfDayPhase[];
  /** Optional landmark region where this banter feels right at home */
  region?: LandmarkId;
  /** Optional roles affinity for regional/ambient villagers */
  roles?: readonly NpcRole[];
  lines: readonly ChatterLine[];
}

export interface SelectedChatter {
  id: string;
  lines: Array<{ speaker: 'a' | 'b'; text: string; duration: number }>;
}

/**
 * 44 warm, poetic, natural Vietnamese multi-turn NPC-to-NPC conversations.
 * Includes the original 24 village/phase scripts plus 20 Expansion 2.0 scripts
 * spanning Chợ Phiên Ven Sông, Thác Bạc Khe Đá, Vườn Đào Thư Các, Chùa Cổ,
 * Đồi Lúa Vàng, Đài Vọng Cổ, fishermen, pilgrims, merchants, musicians, and scholars.
 */
export const CHATTER_SCRIPTS: readonly ChatterScript[] = [
  // ---- Specific Pairs (14 original + 6 Expansion 2.0 = 20 scripts) ----
  {
    id: 'pair_bacnam_comay_tea',
    pair: ['bac_nam', 'co_may'],
    lines: [
      { speaker: 'a', text: 'Sớm nay sương dịu quá cô Mây, ấm trà sen mới hãm thơm nức cả hiên.', duration: 4.4 },
      { speaker: 'b', text: 'Nghe mùi trà của bác là cháu tỉnh hẳn! Dệt thêm vài thước nữa rồi cháu sang xin chén.', duration: 4.6 },
      { speaker: 'a', text: 'Cứ thong thả nhé, ấm trà lúc nào cũng ủ nóng dưới gốc đa.', duration: 3.8 },
    ],
  },
  {
    id: 'pair_bacnam_comay_silk',
    pair: ['bac_nam', 'co_may'],
    lines: [
      { speaker: 'b', text: 'Bác Năm xem tấm lụa màu nắng mai này có hợp treo hiên quán không?', duration: 4.3 },
      { speaker: 'a', text: 'Chà, sắc vàng ấm mắt quá! Gió thổi khẽ là thấy như nắng đậu trên bàn trà.', duration: 4.5 },
      { speaker: 'b', text: 'Chiều cháu mang sang tặng bác một dải làm rèm chắn gió nhé.', duration: 4.1 },
      { speaker: 'a', text: 'Quý hóa quá, cảm ơn cô Mây nhiều lắm.', duration: 3.4 },
    ],
  },
  {
    id: 'pair_chuba_belua_lantern',
    pair: ['chu_ba', 'be_lua'],
    lines: [
      { speaker: 'b', text: 'Chú Ba ơi, bao giờ chú làm cho cháu cái đèn lồng hình con cá chép?', duration: 4.3 },
      { speaker: 'a', text: 'Đợi chú vót xong nan trúc này nhé. Cháu cầm chong chóng đứng yên cho chú đo nào.', duration: 4.6 },
      { speaker: 'b', text: 'Dạ! Cháu hứa không chạy nhảy lung tung đâu... à gió thổi quay tít rồi nè!', duration: 4.3 },
      { speaker: 'a', text: 'Haha, cái thằng nhỏ này đúng là nhanh hơn cả gió đồng.', duration: 3.8 },
    ],
  },
  {
    id: 'pair_chuba_belua_kite',
    pair: ['chu_ba', 'be_lua'],
    lines: [
      { speaker: 'a', text: 'Chạy từ đồi lúa về mà mồ hôi ướt đẫm lưng rồi kia kìa, Bé Lúa.', duration: 4.2 },
      { speaker: 'b', text: 'Ở trên ấy lúa vàng đẹp lắm chú ơi, gió thổi nghe rì rào như hát!', duration: 4.2 },
      { speaker: 'a', text: 'Uống ngụm nước mát đi rồi kể chú nghe có thấy đàn cò trắng không.', duration: 4.2 },
    ],
  },
  {
    id: 'pair_bacnam_chuba_wood',
    pair: ['bac_nam', 'chu_ba'],
    lines: [
      { speaker: 'a', text: 'Mấy chiếc đèn trước hiên quán vẫn cháy đượm lắm chú Ba ạ.', duration: 4.1 },
      { speaker: 'b', text: 'Dầu trẩu ép mới nên ngọn lửa hiền, ít khói mà thơm mùi gỗ xưa.', duration: 4.3 },
      { speaker: 'a', text: 'Ngồi nhấp chén trà, nói chuyện cũ thế này chẳng mong gì hơn.', duration: 4.0 },
    ],
  },
  {
    id: 'pair_comay_belua_clouds',
    pair: ['co_may', 'be_lua'],
    lines: [
      { speaker: 'b', text: 'Cô Mây ơi, đám mây trên đỉnh núi trông giống con rồng đang ngủ!', duration: 4.2 },
      { speaker: 'a', text: 'Ừ nhỉ, cái đuôi nó vắt sang tận Chùa Cổ kia kìa.', duration: 3.9 },
      { speaker: 'b', text: 'Lớn lên cháu sẽ leo tới đó xem mây có mềm như lụa cô dệt không.', duration: 4.4 },
      { speaker: 'a', text: 'Lụa còn giữ được trong tay, chứ mây thì chỉ biết cười với gió thôi Bé Lúa à.', duration: 4.6 },
    ],
  },
  {
    id: 'pair_onghai_chuba_oil',
    pair: ['ong_hai', 'chu_ba'],
    lines: [
      { speaker: 'a', text: 'Dưới bến đêm qua sương xuống dày, mấy chiếc đèn lồng cạn dầu mất rồi.', duration: 4.4 },
      { speaker: 'b', text: 'Để tôi chuẩn bị sẵn mấy hũ dầu mới. Cầu gỗ có cần thay ván nào không ông Hai?', duration: 4.6 },
      { speaker: 'a', text: 'Còn chắc lắm chú Ba. Có ánh đèn soi là lòng người đi bến cũng thấy yên.', duration: 4.3 },
    ],
  },
  {
    id: 'pair_onghai_minhkhoi_river',
    pair: ['ong_hai', 'minh_khoi'],
    lines: [
      { speaker: 'b', text: 'Ông Hai ơi, mặt sông soi bóng cầu đá rêu lúc này đẹp như tranh thủy mặc.', duration: 4.5 },
      { speaker: 'a', text: 'Cậu họa sĩ cứ ngồi mép cầu gỗ mà vẽ, nhưng coi chừng gió tạt bay giấy nhé.', duration: 4.5 },
      { speaker: 'b', text: 'Cháu kẹp kỹ rồi. Vẽ xong cháu gửi ông một bức treo trong lều bến.', duration: 4.1 },
      { speaker: 'a', text: 'Quý lắm! Cả đời chèo đò, chưa ai vẽ cho tôi bức tranh nào bao giờ.', duration: 4.3 },
    ],
  },
  {
    id: 'pair_batu_bacnam_herbs',
    pair: ['ba_tu', 'bac_nam'],
    lines: [
      { speaker: 'a', text: 'Mớ bạc hà với cúc dại sáng nay thơm lắm, tôi mang bớt sang cho quán ông.', duration: 4.5 },
      { speaker: 'b', text: 'Đúng thứ tôi đang tìm! Pha cùng lá trà cổ thụ thì khách uống chỉ có tấm tắc.', duration: 4.5 },
      { speaker: 'a', text: 'Thời tiết giao mùa, uống ấm một chút cho khỏe khoắn cả người.', duration: 4.1 },
    ],
  },
  {
    id: 'pair_tieusu_minhkhoi_bell',
    pair: ['tieu_su', 'minh_khoi'],
    lines: [
      { speaker: 'a', text: 'Họa sĩ lại lên ngắm biển mây trước sân chùa đấy ạ?', duration: 3.9 },
      { speaker: 'b', text: 'Vâng, ở dưới thung lũng nhìn lên đã đẹp, lên đây nghe tiếng chuông càng lắng lòng.', duration: 4.7 },
      { speaker: 'a', text: 'Chiều nay gió hướng Nam, tiếng Đại Hồng Chung chắc vang xa tận Làng An Yên.', duration: 4.5 },
    ],
  },
  {
    id: 'pair_batu_comay_dye',
    pair: ['ba_tu', 'co_may'],
    lines: [
      { speaker: 'b', text: 'Bà Tư ơi, vỏ cây rừng trúc có nhuộm ra được màu xanh ngọc dịu không ạ?', duration: 4.4 },
      { speaker: 'a', text: 'Lấy thêm lá chàm với chút nước suối sớm, màu lên êm mắt lắm cháu.', duration: 4.3 },
      { speaker: 'b', text: 'Chiều rảnh cháu mang nồi nhỏ sang xin bà chỉ cách nhé!', duration: 3.9 },
    ],
  },
  {
    id: 'pair_belua_minhkhoi_sketch',
    pair: ['be_lua', 'minh_khoi'],
    lines: [
      { speaker: 'a', text: 'Chú họa sĩ ơi, chú vẽ cái gì trong quyển giấy dài thế?', duration: 4.0 },
      { speaker: 'b', text: 'Chú vẽ mái ngói làng mình với bóng cây đa buổi sáng đấy.', duration: 4.1 },
      { speaker: 'a', text: 'Chú vẽ thêm cháu đứng thả chong chóng bên đường nữa đi!', duration: 4.0 },
      { speaker: 'b', text: 'Haha, đứng yên ba nhịp thở nhé, để chú chấm một nét vàng tươi.', duration: 4.2 },
    ],
  },
  {
    id: 'pair_bacnam_minhkhoi_valley',
    pair: ['bac_nam', 'minh_khoi'],
    lines: [
      { speaker: 'a', text: 'Cậu đi khắp thung lũng thế, thấy nơi nào dễ vẽ nhất?', duration: 4.0 },
      { speaker: 'b', text: 'Mỗi nơi một vẻ bác ạ. Đồi lúa thì rực nắng, rừng trúc lại tĩnh mịch sương bay.', duration: 4.6 },
      { speaker: 'a', text: 'Cứ giữ trong lòng cái tĩnh ấy, nét cọ tự khắc có hồn thôi.', duration: 4.1 },
    ],
  },
  {
    id: 'pair_batu_minhkhoi_bamboo',
    pair: ['ba_tu', 'minh_khoi'],
    lines: [
      { speaker: 'b', text: 'Rừng trúc sáng nay yên ắng quá, chỉ nghe tiếng lá xào xạc trên đầu.', duration: 4.3 },
      { speaker: 'a', text: 'Người vội thì nghe ra gió, người thong thả mới nghe ra nhịp thở của rừng.', duration: 4.6 },
      { speaker: 'b', text: 'Câu nói của bà hay quá, cháu xin ghi lại góc tranh.', duration: 3.9 },
    ],
  },
  // Expansion 2.0 Story Pairs
  {
    id: 'pair_codao_chuminh_pottery',
    pair: ['co_dao', 'v_cho_minh'],
    region: 'cho_phien',
    lines: [
      { speaker: 'a', text: 'Mẻ bình gốm men ngọc vừa ra lò sáng nay đẹp lắm chú Minh ạ!', duration: 4.3 },
      { speaker: 'b', text: 'Sắc men dịu như nước sông buổi sớm. Đặt cạnh tấm lụa vàng nhà tôi chắc nổi lắm.', duration: 4.5 },
      { speaker: 'a', text: 'Để tôi bày thử lên góc sạp cho khách dạo chợ ngắm nhé.', duration: 4.0 },
    ],
  },
  {
    id: 'pair_codao_cuong_drum',
    pair: ['co_dao', 'v_cho_cuong'],
    region: 'cho_phien',
    lines: [
      { speaker: 'b', text: 'Cô Đào ơi, lát nữa tôi dạo một hồi trống hội mở phiên chiều nhé?', duration: 4.3 },
      { speaker: 'a', text: 'Hay quá! Nghe tiếng trống rộn rã là ai đi ngang cầu đá cũng ghé chợ xem gốm.', duration: 4.5 },
      { speaker: 'b', text: 'Thế cô chuẩn bị sẵn chén trà gừng cho tôi lấy hơi nha!', duration: 3.9 },
    ],
  },
  {
    id: 'pair_codao_minhkhoi_market',
    pair: ['co_dao', 'minh_khoi'],
    region: 'cho_phien',
    lines: [
      { speaker: 'b', text: 'Màu mái tranh với đèn lồng Chợ Phiên soi xuống sông rực rỡ thật cô Đào ạ.', duration: 4.5 },
      { speaker: 'a', text: 'Anh họa sĩ cứ vẽ cả tiếng trống hội lẫn nụ cười bà con nhé!', duration: 4.3 },
      { speaker: 'b', text: 'Vâng, bức này tôi giữ mãi để nhớ một chiều phiên quê ấm áp.', duration: 4.1 },
    ],
  },
  {
    id: 'pair_cudo_nhi_calligraphy',
    pair: ['cu_do', 'v_dao_nhi'],
    region: 'vuon_dao',
    lines: [
      { speaker: 'a', text: 'Con mài mực chậm thôi Nhi, tay êm thì nét chữ mới có khí vận thanh thoát.', duration: 4.5 },
      { speaker: 'b', text: 'Dạ thưa cụ, gió mang cánh đào bay vào cửa sổ Thư Các thơm quá ạ!', duration: 4.3 },
      { speaker: 'a', text: 'Thiên nhiên đã viết sẵn câu thơ hay nhất rồi, ta chỉ chép lại mà thôi.', duration: 4.5 },
    ],
  },
  {
    id: 'pair_cudo_khang_music',
    pair: ['cu_do', 'v_dao_khang'],
    region: 'vuon_dao',
    lines: [
      { speaker: 'b', text: 'Thưa cụ Đồ, khúc đàn nguyệt mới này cháu lấy ý từ bia thơ ngoài vườn đào đấy ạ.', duration: 4.5 },
      { speaker: 'a', text: 'Tiếng tơ buông nhẹ mà vang sâu, nghe như cánh hoa đáp khẽ trên mặt đá.', duration: 4.5 },
      { speaker: 'b', text: 'Được cụ khen thế là cháu ấm lòng cả mùa xuân này rồi.', duration: 4.0 },
    ],
  },
  {
    id: 'pair_tieusu_suhuynh_incense',
    pair: ['tieu_su', 'v_chua_an'],
    region: 'chua_co_dinh_may',
    lines: [
      { speaker: 'a', text: 'Sư huynh ơi, con vừa quét sạch bậc thềm đá trước chính điện rồi ạ.', duration: 4.2 },
      { speaker: 'b', text: 'Tốt lắm Tịnh Tâm. Khói hương trầm vừa bén, chuẩn bị mở cửa đón khách hành hương nhé.', duration: 4.6 },
      { speaker: 'a', text: 'Dạ, mong ai bước vào đây cũng nghe lòng nhẹ bẫng.', duration: 3.9 },
    ],
  },

  // ---- Time-of-Day Pools (8 original scripts: 2 per phase) ----
  {
    id: 'phase_dawn_mist',
    phases: ['dawn'],
    lines: [
      { speaker: 'a', text: 'Trời vừa hửng hồng, sương còn vương trắng trên mái ngói.', duration: 4.1 },
      { speaker: 'b', text: 'Bình minh ở cố hương bao giờ cũng hiền hòa thế nhỉ.', duration: 4.0 },
      { speaker: 'a', text: 'Hít một hơi thật sâu, thấy ngày mới nhẹ tênh.', duration: 3.8 },
    ],
  },
  {
    id: 'phase_dawn_rooster',
    phases: ['dawn'],
    lines: [
      { speaker: 'b', text: 'Sáng sớm mát rượi thế này, ra đầu ngõ nghe chim hót thật thích.', duration: 4.3 },
      { speaker: 'a', text: 'Ừ, chẳng cần vội vàng gì đâu. Chúc một ngày thật êm ả nhé.', duration: 4.1 },
      { speaker: 'b', text: 'Cảm ơn, lát nữa rảnh ta lại ngồi hóng gió.', duration: 3.7 },
    ],
  },
  {
    id: 'phase_day_breeze',
    phases: ['day'],
    lines: [
      { speaker: 'a', text: 'Nắng trưa nay trong vắt, bóng cây đa đổ mát rượi cả khoảng sân.', duration: 4.3 },
      { speaker: 'b', text: 'Ngồi nghe tiếng gió lướt qua hiên nhà thấy quên hết nhọc nhằn.', duration: 4.2 },
      { speaker: 'a', text: 'Cứ thong dong thế này thì ngày dài cũng thành vui.', duration: 3.8 },
    ],
  },
  {
    id: 'phase_day_flowers',
    phases: ['day'],
    lines: [
      { speaker: 'b', text: 'Mùa này dọc bờ sông hoa sen nở thơm thoang thoảng tới tận đầu làng.', duration: 4.4 },
      { speaker: 'a', text: 'Gió thổi hương đi khắp nơi, ai ngang qua cũng ngoái nhìn.', duration: 4.0 },
      { speaker: 'b', text: 'Đợi chiều mát đi dạo quanh cầu đá một vòng thì tuyệt lắm.', duration: 4.1 },
    ],
  },
  {
    id: 'phase_dusk_amber',
    phases: ['dusk'],
    lines: [
      { speaker: 'a', text: 'Chiều buông màu hổ phách rồi, đèn lồng quanh làng sắp lên sáng.', duration: 4.3 },
      { speaker: 'b', text: 'Hoàng hôn nhuộm vàng cả dãy núi xa, nhìn mãi không chán mắt.', duration: 4.3 },
      { speaker: 'a', text: 'Khoảnh khắc này yên bình đến lạ, chỉ muốn giữ thật lâu.', duration: 4.0 },
    ],
  },
  {
    id: 'phase_dusk_smoke',
    phases: ['dusk'],
    lines: [
      { speaker: 'b', text: 'Khói bếp nhà ai bay lên thơm mùi rơm mới.', duration: 3.9 },
      { speaker: 'a', text: 'Giờ này mà về bên hiên nhà nghe gió chiều thì ấm lòng lắm.', duration: 4.2 },
      { speaker: 'b', text: 'Ừ, tối nay trời quang, thế nào cũng thấy đom đóm bên sông.', duration: 4.2 },
    ],
  },
  {
    id: 'phase_night_fireflies',
    phases: ['night'],
    lines: [
      { speaker: 'a', text: 'Đom đóm bay lập lòe ngoài bụi tre trông như ngàn ngôi sao nhỏ.', duration: 4.3 },
      { speaker: 'b', text: 'Đêm nay gió khẽ, ngồi ngắm đèn lồng soi bóng thật dễ chịu.', duration: 4.1 },
      { speaker: 'a', text: 'Chúc đêm nay an lành và ngủ thật ngon nhé.', duration: 3.8 },
    ],
  },
  {
    id: 'phase_night_stars',
    phases: ['night'],
    lines: [
      { speaker: 'b', text: 'Nhìn lên Đài Vọng Cổ kìa, bầu trời đêm trong veo thấy cả ánh sao.', duration: 4.4 },
      { speaker: 'a', text: 'Mọi ồn ã đều lắng xuống hết, chỉ còn tiếng dế rả rích bên thềm.', duration: 4.3 },
      { speaker: 'b', text: 'Chậm rãi tận hưởng đêm thanh bình này nhé.', duration: 3.7 },
    ],
  },

  // ---- Expansion 2.0 Regional & Role Banter (14 new scripts) ----
  {
    id: 'region_market_fruit',
    region: 'cho_phien',
    roles: ['merchant', 'villager'],
    lines: [
      { speaker: 'a', text: 'Cam vườn hôm nay mọng nước lắm, ăn thử một múi là nhớ mãi!', duration: 4.2 },
      { speaker: 'b', text: 'Ngọt thanh thật! Để gói cho tôi một ít mang về biếu ông bà ở làng.', duration: 4.3 },
      { speaker: 'a', text: 'Tôi chọn mấy quả vàng ươm nhất cho nhé, phiên sau lại ghé chơi.', duration: 4.0 },
    ],
  },
  {
    id: 'region_market_river_breeze',
    region: 'cho_phien',
    roles: ['merchant', 'musician', 'villager'],
    lines: [
      { speaker: 'b', text: 'Chợ mình nằm ngay khúc sông uốn, chiều nào gió cũng thổi lồng lộng.', duration: 4.3 },
      { speaker: 'a', text: 'Ngồi bán hàng mà nghe tiếng nước vỗ bờ với tiếng sáo xa xa, vui cả ngày.', duration: 4.5 },
      { speaker: 'b', text: 'Đúng là phiên chợ hiền hòa nhất cả Đại Thung Lũng.', duration: 3.9 },
    ],
  },
  {
    id: 'region_market_woodcraft',
    region: 'cho_phien',
    roles: ['merchant', 'artisan'],
    lines: [
      { speaker: 'a', text: 'Mấy mảnh gỗ khắc hoa văn cổ dạo này nhiều lữ khách tìm hỏi lắm.', duration: 4.3 },
      { speaker: 'b', text: 'Của người xưa gửi lại quanh thung lũng đấy, mỗi mảnh mang một nét chạm riêng.', duration: 4.5 },
      { speaker: 'a', text: 'Ai gom đủ tặng cô Đào chắc chợ mở thêm hội trống vui lắm.', duration: 4.1 },
    ],
  },
  {
    id: 'region_waterfall_mist',
    region: 'thac_bac',
    roles: ['pilgrim', 'scholar', 'herbalist'],
    lines: [
      { speaker: 'a', text: 'Đứng xa chục bước vẫn thấy hơi nước Thác Bạc phả mát rượi lên mặt.', duration: 4.3 },
      { speaker: 'b', text: 'Hồ nước ngọc bên dưới trong đến nỗi soi thấy cả từng viên cuội tròn.', duration: 4.4 },
      { speaker: 'a', text: 'Thật chẳng muốn rời chân khỏi góc non nước này chút nào.', duration: 3.9 },
    ],
  },
  {
    id: 'region_waterfall_wish',
    region: 'thac_bac',
    roles: ['elder', 'pilgrim', 'scholar'],
    lines: [
      { speaker: 'a', text: 'Nghe nói ai đặt tay lên Đá Nguyện Ước đều giữ được một điều bình an.', duration: 4.4 },
      { speaker: 'b', text: 'Tôi chẳng mong gì lớn lao, chỉ mong mùa nào thung lũng cũng xanh tươi.', duration: 4.4 },
      { speaker: 'a', text: 'Lời ước hiền thế, hẳn dòng thác bạc cũng mỉm cười nghe thấy.', duration: 4.1 },
    ],
  },
  {
    id: 'region_waterfall_poem',
    region: 'thac_bac',
    roles: ['scholar', 'pilgrim'],
    lines: [
      { speaker: 'b', text: 'Nghe tiếng thác đổ đều đều như một bản đàn cổ giữa núi rừng.', duration: 4.2 },
      { speaker: 'a', text: 'Viết được câu thơ nào tặng khe đá này chưa cô bạn?', duration: 3.9 },
      { speaker: 'b', text: '“Bạch luyện phi thiên lạc ngọc trì” — dải lụa trắng rơi vào hồ ngọc!', duration: 4.5 },
    ],
  },
  {
    id: 'region_peach_petals',
    region: 'vuon_dao',
    roles: ['villager', 'scholar', 'musician', 'artisan'],
    lines: [
      { speaker: 'a', text: 'Cơn gió vừa rồi làm cả vườn đào như mưa hoa hồng luôn!', duration: 4.2 },
      { speaker: 'b', text: 'Cánh hoa đậu cả lên bậc đá Thư Các, chẳng nỡ quét đi chút nào.', duration: 4.3 },
      { speaker: 'a', text: 'Chậm rãi ngồi dưới gốc đào nghe gió xuân là sướng nhất trần đời.', duration: 4.1 },
    ],
  },
  {
    id: 'region_peach_stele',
    region: 'vuon_dao',
    roles: ['scholar', 'villager', 'pilgrim'],
    lines: [
      { speaker: 'b', text: 'Tấm Bia Thơ Cổ ngoài sân khắc nét chữ mềm mại mà vững chãi quá.', duration: 4.3 },
      { speaker: 'a', text: 'Cụ Đồ Thanh bảo bài thơ ấy viết từ hơn trăm năm trước khi trồng gốc đào cổ.', duration: 4.6 },
      { speaker: 'b', text: 'Lát nữa tôi cũng ra đọc thật kỹ xem người xưa gửi gắm gì.', duration: 4.1 },
    ],
  },
  {
    id: 'region_temple_serenity',
    region: 'chua_co_dinh_may',
    roles: ['monk', 'monk_novice', 'pilgrim', 'elder'],
    lines: [
      { speaker: 'a', text: 'Ngồi trên bồ đoàn trong chính điện nghe gió luồn qua mái ngói, lòng yên hẳn.', duration: 4.5 },
      { speaker: 'b', text: 'Ngoài kia mây trôi bồng bềnh ngang tầm mắt, tưởng như chạm tay tới được.', duration: 4.4 },
      { speaker: 'a', text: 'A di đà Phật, chúc người hữu duyên một ngày an lành.', duration: 4.0 },
    ],
  },
  {
    id: 'region_temple_sweeping',
    region: 'chua_co_dinh_may',
    roles: ['elder', 'monk_novice', 'pilgrim'],
    lines: [
      { speaker: 'a', text: 'Quét sân chùa buổi sớm cũng giống như quét bớt bụi trong lòng mình vậy.', duration: 4.5 },
      { speaker: 'b', text: 'Nghe bác nói nhẹ nhõm quá. Bao giờ rảnh cháu lại xin lên phụ bác.', duration: 4.2 },
      { speaker: 'a', text: 'Cửa chùa rộng mở, lúc nào cũng chào đón bước chân chậm rãi.', duration: 4.1 },
    ],
  },
  {
    id: 'region_rice_harvest',
    region: 'doi_lua_vang',
    roles: ['farmer', 'elder', 'child'],
    lines: [
      { speaker: 'a', text: 'Năm nay mưa thuận gió hòa, từng bậc ruộng đều trĩu bông vàng ươm.', duration: 4.3 },
      { speaker: 'b', text: 'Đứng từ trên cao nhìn xuống giống hệt những dải lụa nắng xếp tầng.', duration: 4.4 },
      { speaker: 'a', text: 'Gặt xong đợt này lại nấu nồi cơm gạo mới mời cả xóm cùng vui!', duration: 4.2 },
    ],
  },
  {
    id: 'region_summit_stars',
    region: 'dai_vong_co',
    roles: ['scholar', 'pilgrim', 'elder'],
    lines: [
      { speaker: 'a', text: 'Leo lên tới Đài Vọng Cổ mới thấy Đại Thung Lũng rộng lớn đến nhường nào.', duration: 4.4 },
      { speaker: 'b', text: 'Kia là dòng sông uốn lượn, kia là mái chùa ẩn hiện trong mây, đẹp quá!', duration: 4.5 },
      { speaker: 'a', text: 'Đợi đêm xuống ngọn đèn đỉnh núi cháy sáng, cảnh còn huyền diệu hơn.', duration: 4.3 },
    ],
  },
  {
    id: 'region_river_fisher',
    region: 'ben_do_chieu',
    roles: ['fisher', 'artisan', 'musician'],
    lines: [
      { speaker: 'a', text: 'Sông chiều nay êm lắm, buông mái chèo nghe tiếng nước gõ vào mạn thuyền.', duration: 4.4 },
      { speaker: 'b', text: 'Cứ thong dong thế này thì có cá hay không vẫn thấy trọn một buổi chiều vui.', duration: 4.5 },
      { speaker: 'a', text: 'Đúng rồi, quý nhất là cái nắng dịu với gió sông thơm mùi cỏ lau.', duration: 4.2 },
    ],
  },
  {
    id: 'region_bamboo_wind',
    region: 'rung_truc_suong',
    roles: ['artisan', 'herbalist', 'pilgrim', 'villager'],
    lines: [
      { speaker: 'a', text: 'Tiếng lá trúc cọ vào nhau xào xạc nghe như suối chảy trên cao.', duration: 4.2 },
      { speaker: 'b', text: 'Trong rừng này sương giữ ẩm lâu, đi dạo trưa hè vẫn mát như sáng sớm.', duration: 4.4 },
      { speaker: 'a', text: 'Hít một hơi hương trúc tươi, bao mỏi mệt đường xa tan biến ngay.', duration: 4.1 },
    ],
  },

  // ---- General Neighbor Fallbacks (2 original scripts) ----
  {
    id: 'general_neighbor_greeting',
    lines: [
      { speaker: 'a', text: 'Hôm nay thong thả quá nhỉ, đi dạo quanh làng có gì mới không?', duration: 4.1 },
      { speaker: 'b', text: 'Lúc nào cũng yên bình như thế thôi. Gió mát, lòng nhẹ là quý nhất rồi.', duration: 4.4 },
      { speaker: 'a', text: 'Phải đấy, cứ chậm rãi mà sống giữa đất trời này.', duration: 3.8 },
    ],
  },
  {
    id: 'general_neighbor_traveler',
    lines: [
      { speaker: 'b', text: 'Nghe nói có vị lữ khách mới ghé thăm Đại Thung Lũng, trông hiền lành lắm.', duration: 4.3 },
      { speaker: 'a', text: 'Ai tìm về đây cũng là mong chút yên tĩnh. Mình cứ tiếp đón thật ấm áp nhé.', duration: 4.5 },
      { speaker: 'b', text: 'Nhất định rồi, quê mình chẳng có gì nhiều ngoài trà ngon và tình người.', duration: 4.3 },
    ],
  },
];

function pairMatches(script: ChatterScript, a: NpcId, b: NpcId): boolean {
  if (!script.pair) return false;
  const [p0, p1] = script.pair;
  return (p0 === a && p1 === b) || (p0 === b && p1 === a);
}

export interface ChatterContext {
  region?: LandmarkId;
  roleA?: NpcRole;
  roleB?: NpcRole;
}

/**
 * Picks a natural Vietnamese multi-turn chatter script for two NPCs meeting
 * at a given time-of-day phase. Prioritizes specific pair scripts (avoiding
 * recently played IDs when alternatives exist), then regional/role banter,
 * then phase-themed scripts, and finally general neighbor fallbacks.
 */
export function pickChatterScript(
  a: NpcId,
  b: NpcId,
  phase: TimeOfDayPhase,
  rng: () => number = Math.random,
  recentIds?: Set<string>,
  context?: ChatterContext,
): SelectedChatter {
  const filterRecent = (list: readonly ChatterScript[]): readonly ChatterScript[] => {
    if (!recentIds || recentIds.size === 0) return list;
    const fresh = list.filter((s) => !recentIds.has(s.id));
    return fresh.length > 0 ? fresh : list;
  };

  const pairPool = CHATTER_SCRIPTS.filter(
    (s) => pairMatches(s, a, b) && (!s.phases || s.phases.includes(phase)),
  );
  const regionPool =
    context?.region !== undefined
      ? CHATTER_SCRIPTS.filter(
          (s) =>
            !s.pair &&
            s.region === context.region &&
            (!s.roles ||
              (context.roleA !== undefined && s.roles.includes(context.roleA)) ||
              (context.roleB !== undefined && s.roles.includes(context.roleB))),
        )
      : [];
  const phasePool = CHATTER_SCRIPTS.filter(
    (s) => !s.pair && !s.region && s.phases && s.phases.includes(phase),
  );
  const fallbackPool = CHATTER_SCRIPTS.filter(
    (s) => !s.pair && !s.region && !s.phases,
  );

  let chosenPool: readonly ChatterScript[];
  const roll = rng();
  if (pairPool.length > 0 && roll < 0.72) {
    chosenPool = filterRecent(pairPool);
  } else if (regionPool.length > 0 && roll < 0.78) {
    chosenPool = filterRecent(regionPool);
  } else if (phasePool.length > 0 && roll < 0.94) {
    chosenPool = filterRecent(phasePool);
  } else if (pairPool.length > 0) {
    chosenPool = filterRecent(pairPool);
  } else if (regionPool.length > 0) {
    chosenPool = filterRecent(regionPool);
  } else if (phasePool.length > 0) {
    chosenPool = filterRecent(phasePool);
  } else {
    chosenPool = filterRecent(fallbackPool);
  }

  const idx = Math.min(
    chosenPool.length - 1,
    Math.max(0, Math.floor(rng() * chosenPool.length)),
  );
  const picked = chosenPool[idx] ?? CHATTER_SCRIPTS[0];

  const flip =
    picked.pair !== undefined && picked.pair[0] === b && picked.pair[1] === a;

  return {
    id: picked.id,
    lines: picked.lines.map((line) => ({
      speaker: flip ? (line.speaker === 'a' ? 'b' : 'a') : line.speaker,
      text: line.text,
      duration: line.duration,
    })),
  };
}
