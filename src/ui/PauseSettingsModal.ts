import type { GameStateStore } from '../state/GameState';
import type {
  AudioSettings,
  CalendarWeatherState,
  GameStateSnapshot,
  QuestMarkerMode,
} from '../types';

export interface PauseSettingsCallbacks {
  onResume: () => void;
  onSave: () => void;
  onExportSave: () => void;
  onImportSave: (rawJson: string) => void;
  onResetGame: () => void;
  onSetWeatherMood?: (partial: Partial<CalendarWeatherState>) => void;
  onSetQuestMarkerMode?: (mode: QuestMarkerMode) => void;
}

const QUEST_MARKER_OPTIONS: ReadonlyArray<{
  mode: QuestMarkerMode;
  label: string;
  sub: string;
}> = [
  { mode: 'tracked_only', label: 'Chỉ đang theo dõi', sub: 'Gọn gàng, gần 25m tự ẩn' },
  { mode: 'all', label: 'Tất cả nhiệm vụ', sub: 'Hiện đủ mọi điểm dẫn đường' },
  { mode: 'off', label: 'Tắt chỉ đường', sub: 'Thuần khám phá ngắm cảnh' },
];

const WEATHER_MOOD_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  sub: string;
  patch: Partial<CalendarWeatherState>;
}> = [
  { id: 'sunny', label: 'Nắng ấm', sub: 'Xuân quang', patch: { season: 'spring', weather: 'sunny', festival: 'none' } },
  { id: 'rain', label: 'Mưa rào', sub: 'Hạ mát', patch: { season: 'summer', weather: 'rain', festival: 'none' } },
  { id: 'flood', label: 'Nước nổi', sub: 'Mùa sông dâng', patch: { season: 'autumn', weather: 'flood', festival: 'none' } },
  { id: 'harvest', label: 'Mùa gặt', sub: 'Lúa chín vàng', patch: { season: 'autumn', weather: 'harvest', festival: 'none' } },
  { id: 'tet', label: 'Tết', sub: 'Mùng 1 tháng Giêng', patch: { lunarDay: 1, lunarMonth: 1, season: 'spring', weather: 'sunny', festival: 'tet' } },
  { id: 'ram', label: 'Rằm T.7', sub: 'Đêm hoa đăng', patch: { lunarDay: 15, lunarMonth: 7, season: 'autumn', weather: 'sunny', festival: 'ram_thang_bay' } },
];

const TIME_PRESETS = [
  { label: 'Bình minh', timeText: '06:00', hour: 6.0 },
  { label: 'Buổi trưa', timeText: '12:00', hour: 12.0 },
  { label: 'Hoàng hôn', timeText: '17:45', hour: 17.75 },
  { label: 'Đêm trăng', timeText: '21:00', hour: 21.0 },
] as const;

type SliderKey = 'master' | 'music' | 'ambience' | 'sfx' | 'ui';

const AUDIO_SLIDERS: ReadonlyArray<{ key: SliderKey; labelVi: string }> = [
  { key: 'master', labelVi: 'Tổng âm lượng' },
  { key: 'music', labelVi: 'Nhạc nền' },
  { key: 'ambience', labelVi: 'Âm thiên nhiên' },
  { key: 'sfx', labelVi: 'Hiệu ứng' },
  { key: 'ui', labelVi: 'Giao diện' },
];

const CONTROL_ITEMS: ReadonlyArray<{ key: string; label: string; wide?: boolean }> = [
  { key: 'WASD', label: 'Di chuyển' },
  { key: 'Shift', label: 'Chạy nhẹ' },
  { key: 'Space', label: 'Nhảy' },
  { key: '1–5', label: 'Đổi phương tiện (Bộ/Ngựa/Xe/Đò/Thuyền)' },
  { key: 'B', label: 'Lên / xuống thuyền nhanh' },
  { key: 'F', label: 'Câu cá (thả cần / kéo cá)' },
  { key: 'K', label: 'Ký họa phong cảnh' },
  { key: 'H', label: 'Ẩn / hiện giao diện HUD' },
  { key: 'Ctrl', label: 'Khóa / mở chuột xoay tự do' },
  { key: 'V', label: 'Đổi góc nhìn thứ 1 / thứ 3' },
  { key: 'Q / Z', label: 'Xoay góc nhìn' },
  { key: 'R', label: 'Nghỉ ngơi' },
  { key: 'M', label: 'Bản đồ' },
  { key: 'J', label: 'Sổ tay Dư Địa Chí' },
  { key: 'P', label: 'Chụp ảnh' },
  { key: 'Esc', label: 'Tạm nghỉ / Đóng' },
  {
    key: 'E',
    label: 'Tương tác: trò chuyện, chợ phiên, nấu ăn, xin xăm, đánh đu, thả đèn, ngồi nghỉ, thỉnh chuông',
    wide: true,
  },
];

export class PauseSettingsModal {
  readonly root: HTMLElement;
  private readonly store: GameStateStore;
  private readonly callbacks: PauseSettingsCallbacks;

  private readonly pauseTimeCheckbox: HTMLInputElement;
  private readonly weatherAutoCheckbox: HTMLInputElement;
  private readonly moodButtons = new Map<string, HTMLButtonElement>();
  private readonly markerModeButtons = new Map<QuestMarkerMode, HTMLButtonElement>();
  private readonly muteCheckbox: HTMLInputElement;
  private readonly sliderInputs = new Map<SliderKey, HTMLInputElement>();
  private readonly sliderValues = new Map<SliderKey, HTMLElement>();
  private readonly statusEl: HTMLElement;
  private readonly confirmBox: HTMLElement;
  private readonly fileInput: HTMLInputElement;
  private readonly resumeBtn: HTMLButtonElement;

  private openState = false;

  constructor(store: GameStateStore, callbacks: PauseSettingsCallbacks) {
    this.store = store;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'lk-modal-backdrop lk-hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'lk-pause-title');

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) {
        this.callbacks.onResume();
      }
    });

    const panel = document.createElement('div');
    panel.className = 'lk-modal-panel lk-pause-panel';

    // Header
    const header = document.createElement('div');
    header.className = 'lk-modal-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'lk-modal-title-group';
    const titleWrap = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'lk-pause-title';
    title.className = 'lk-modal-title';
    title.textContent = 'Tạm nghỉ & Cài đặt';
    const subtitle = document.createElement('div');
    subtitle.className = 'lk-modal-subtitle';
    subtitle.textContent = 'Dừng chân thưởng trà, chỉnh ánh sáng và âm thanh cố hương';
    titleWrap.append(title, subtitle);
    titleGroup.appendChild(titleWrap);

    const headerRight = document.createElement('div');
    headerRight.style.display = 'flex';
    headerRight.style.alignItems = 'center';
    headerRight.style.gap = '8px';

    this.resumeBtn = document.createElement('button');
    this.resumeBtn.id = 'btn-resume';
    this.resumeBtn.type = 'button';
    this.resumeBtn.className = 'lk-btn lk-btn-primary lk-btn-compact';
    this.resumeBtn.textContent = 'Tiếp tục dạo bước';
    this.resumeBtn.addEventListener('click', () => this.callbacks.onResume());

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'lk-close-btn';
    closeBtn.setAttribute('aria-label', 'Đóng cài đặt');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.callbacks.onResume());

    headerRight.append(this.resumeBtn, closeBtn);
    header.append(titleGroup, headerRight);

    // Body
    const body = document.createElement('div');
    body.className = 'lk-modal-body';

    // 1. Time of Day Section
    const timeSec = document.createElement('section');
    timeSec.className = 'lk-settings-section';
    const timeTitle = document.createElement('h3');
    timeTitle.className = 'lk-section-title';
    const timeTitleText = document.createElement('span');
    timeTitleText.textContent = 'Thời gian trong ngày';

    const pauseTimeLabel = document.createElement('label');
    pauseTimeLabel.className = 'lk-checkbox-label';
    this.pauseTimeCheckbox = document.createElement('input');
    this.pauseTimeCheckbox.type = 'checkbox';
    this.pauseTimeCheckbox.id = 'chk-pause-time';
    this.pauseTimeCheckbox.addEventListener('change', () => {
      this.store.setTimePaused(this.pauseTimeCheckbox.checked);
    });
    pauseTimeLabel.append(this.pauseTimeCheckbox, document.createTextNode('Dừng thời gian'));
    timeTitle.append(timeTitleText, pauseTimeLabel);

    const presetsGrid = document.createElement('div');
    presetsGrid.className = 'lk-time-presets';
    for (const preset of TIME_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lk-time-btn';
      btn.dataset.hour = String(preset.hour);
      const lbl = document.createElement('strong');
      lbl.textContent = preset.label;
      const t = document.createElement('span');
      t.textContent = preset.timeText;
      btn.append(lbl, t);
      btn.addEventListener('click', () => {
        this.store.restToHour(preset.hour);
      });
      presetsGrid.appendChild(btn);
    }
    timeSec.append(timeTitle, presetsGrid);

    // 1b. Season / Weather / Festival Mood Section
    const moodSec = document.createElement('section');
    moodSec.className = 'lk-settings-section';
    const moodTitle = document.createElement('h3');
    moodTitle.className = 'lk-section-title';
    const moodTitleText = document.createElement('span');
    moodTitleText.textContent = 'Mùa, Thời tiết & Lễ hội';

    const autoWeatherLabel = document.createElement('label');
    autoWeatherLabel.className = 'lk-checkbox-label';
    this.weatherAutoCheckbox = document.createElement('input');
    this.weatherAutoCheckbox.type = 'checkbox';
    this.weatherAutoCheckbox.id = 'chk-weather-auto';
    this.weatherAutoCheckbox.addEventListener('change', () => {
      const patch = { autoCycle: this.weatherAutoCheckbox.checked };
      if (this.callbacks.onSetWeatherMood) {
        this.callbacks.onSetWeatherMood(patch);
      } else {
        this.store.setCalendarState(patch);
      }
    });
    autoWeatherLabel.append(this.weatherAutoCheckbox, document.createTextNode('Tự chuyển mùa'));
    moodTitle.append(moodTitleText, autoWeatherLabel);

    const moodGrid = document.createElement('div');
    moodGrid.className = 'lk-mood-presets';
    for (const preset of WEATHER_MOOD_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lk-time-btn lk-mood-btn';
      btn.dataset.mood = preset.id;
      const lbl = document.createElement('strong');
      lbl.textContent = preset.label;
      const sub = document.createElement('span');
      sub.textContent = preset.sub;
      btn.append(lbl, sub);
      btn.addEventListener('click', () => {
        const patch: Partial<CalendarWeatherState> = { ...preset.patch, autoCycle: false };
        if (this.callbacks.onSetWeatherMood) {
          this.callbacks.onSetWeatherMood(patch);
        } else {
          this.store.setCalendarState(patch);
        }
      });
      this.moodButtons.set(preset.id, btn);
      moodGrid.appendChild(btn);
    }
    moodSec.append(moodTitle, moodGrid);

    // 2. Quest Marker Mode Section
    const markerSec = document.createElement('section');
    markerSec.className = 'lk-settings-section';
    const markerTitle = document.createElement('h3');
    markerTitle.className = 'lk-section-title';
    markerTitle.textContent = 'Chỉ đường nhiệm vụ';
    const markerGrid = document.createElement('div');
    markerGrid.className = 'lk-marker-mode-grid';
    for (const opt of QUEST_MARKER_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lk-time-btn lk-mood-btn';
      btn.dataset.markerMode = opt.mode;
      const lbl = document.createElement('strong');
      lbl.textContent = opt.label;
      const sub = document.createElement('span');
      sub.textContent = opt.sub;
      btn.append(lbl, sub);
      btn.addEventListener('click', () => {
        if (this.callbacks.onSetQuestMarkerMode) {
          this.callbacks.onSetQuestMarkerMode(opt.mode);
        } else {
          this.store.setQuestMarkerMode(opt.mode);
        }
      });
      this.markerModeButtons.set(opt.mode, btn);
      markerGrid.appendChild(btn);
    }
    markerSec.append(markerTitle, markerGrid);

    // 3. Audio Section
    const audioSec = document.createElement('section');
    audioSec.className = 'lk-settings-section';
    const audioTitle = document.createElement('h3');
    audioTitle.className = 'lk-section-title';
    const audioTitleText = document.createElement('span');
    audioTitleText.textContent = 'Âm thanh';

    const muteLabel = document.createElement('label');
    muteLabel.className = 'lk-checkbox-label';
    this.muteCheckbox = document.createElement('input');
    this.muteCheckbox.type = 'checkbox';
    this.muteCheckbox.id = 'chk-mute-audio';
    this.muteCheckbox.addEventListener('change', () => {
      this.store.updateAudioSettings({ muted: this.muteCheckbox.checked });
    });
    muteLabel.append(this.muteCheckbox, document.createTextNode('Tắt toàn bộ âm thanh'));
    audioTitle.append(audioTitleText, muteLabel);

    const slidersGrid = document.createElement('div');
    slidersGrid.className = 'lk-sliders-grid';
    for (const item of AUDIO_SLIDERS) {
      const row = document.createElement('div');
      row.className = 'lk-slider-row';

      const head = document.createElement('div');
      head.className = 'lk-slider-head';
      const label = document.createElement('label');
      label.htmlFor = `lk-audio-${item.key}`;
      label.textContent = item.labelVi;
      const val = document.createElement('strong');
      val.textContent = '80%';
      head.append(label, val);

      const input = document.createElement('input');
      input.id = `lk-audio-${item.key}`;
      input.type = 'range';
      input.className = 'lk-slider';
      input.min = '0';
      input.max = '100';
      input.step = '1';
      input.addEventListener('input', () => {
        const pct = Number(input.value);
        val.textContent = `${pct}%`;
        const patch: Partial<AudioSettings> = { [item.key]: pct / 100 };
        this.store.updateAudioSettings(patch);
      });

      this.sliderInputs.set(item.key, input);
      this.sliderValues.set(item.key, val);
      row.append(head, input);
      slidersGrid.appendChild(row);
    }
    audioSec.append(audioTitle, slidersGrid);

    // 3. Save Controls Section
    const saveSec = document.createElement('section');
    saveSec.className = 'lk-settings-section';
    const saveTitle = document.createElement('h3');
    saveTitle.className = 'lk-section-title';
    saveTitle.textContent = 'Lưu trữ hành trình';

    const saveActions = document.createElement('div');
    saveActions.className = 'lk-save-actions';

    const saveBtn = document.createElement('button');
    saveBtn.id = 'btn-save';
    saveBtn.type = 'button';
    saveBtn.className = 'lk-btn lk-btn-primary lk-btn-compact';
    saveBtn.textContent = 'Lưu hành trình';
    saveBtn.addEventListener('click', () => this.callbacks.onSave());

    const exportBtn = document.createElement('button');
    exportBtn.id = 'btn-export-save';
    exportBtn.type = 'button';
    exportBtn.className = 'lk-btn lk-btn-compact';
    exportBtn.textContent = 'Xuất file JSON';
    exportBtn.addEventListener('click', () => this.callbacks.onExportSave());

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.json,application/json';
    this.fileInput.className = 'lk-hidden';
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          this.callbacks.onImportSave(reader.result);
        }
      };
      reader.readAsText(file);
      this.fileInput.value = '';
    });

    const importBtn = document.createElement('button');
    importBtn.id = 'btn-import-save';
    importBtn.type = 'button';
    importBtn.className = 'lk-btn lk-btn-compact';
    importBtn.textContent = 'Nhập file JSON';
    importBtn.addEventListener('click', () => this.fileInput.click());

    const resetBtn = document.createElement('button');
    resetBtn.id = 'btn-reset-game';
    resetBtn.type = 'button';
    resetBtn.className = 'lk-btn lk-btn-compact';
    resetBtn.textContent = 'Bắt đầu lại từ đầu';
    resetBtn.addEventListener('click', () => {
      this.confirmBox.classList.remove('lk-hidden');
    });

    saveActions.append(saveBtn, exportBtn, importBtn, resetBtn, this.fileInput);

    this.statusEl = document.createElement('div');
    this.statusEl.className = 'lk-save-status lk-hidden';

    // Gentle in-modal confirmation for reset
    this.confirmBox = document.createElement('div');
    this.confirmBox.className = 'lk-confirm-box lk-hidden';
    const confirmText = document.createElement('span');
    confirmText.textContent = 'Bạn muốn khởi hành lại từ đầu? Tiến trình hiện tại sẽ bị đặt lại.';
    const confirmActions = document.createElement('div');
    confirmActions.style.display = 'flex';
    confirmActions.style.gap = '6px';
    confirmActions.style.flexShrink = '0';

    const confirmYes = document.createElement('button');
    confirmYes.type = 'button';
    confirmYes.className = 'lk-btn lk-btn-danger lk-btn-compact';
    confirmYes.textContent = 'Xác nhận';
    confirmYes.addEventListener('click', () => {
      this.confirmBox.classList.add('lk-hidden');
      this.callbacks.onResetGame();
    });

    const confirmCancel = document.createElement('button');
    confirmCancel.type = 'button';
    confirmCancel.className = 'lk-btn lk-btn-compact';
    confirmCancel.textContent = 'Huỷ';
    confirmCancel.addEventListener('click', () => {
      this.confirmBox.classList.add('lk-hidden');
    });

    confirmActions.append(confirmCancel, confirmYes);
    this.confirmBox.append(confirmText, confirmActions);

    saveSec.append(saveTitle, saveActions, this.statusEl, this.confirmBox);

    // 4. Compact Controls Guide
    const ctrlSec = document.createElement('section');
    ctrlSec.className = 'lk-settings-section';
    const ctrlTitle = document.createElement('h3');
    ctrlTitle.className = 'lk-section-title';
    ctrlTitle.textContent = 'Phím điều khiển';

    const ctrlGrid = document.createElement('div');
    ctrlGrid.className = 'lk-controls-grid';
    for (const c of CONTROL_ITEMS) {
      const item = document.createElement('div');
      item.className = c.wide ? 'lk-control-item is-wide' : 'lk-control-item';
      const cap = document.createElement('span');
      cap.className = 'lk-keycap';
      cap.textContent = c.key;
      const lbl = document.createElement('span');
      lbl.textContent = c.label;
      item.append(cap, lbl);
      ctrlGrid.appendChild(item);
    }
    ctrlSec.append(ctrlTitle, ctrlGrid);

    body.append(timeSec, moodSec, markerSec, audioSec, saveSec, ctrlSec);
    panel.append(header, body);
    this.root.appendChild(panel);
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(snapshot: GameStateSnapshot): void {
    this.openState = true;
    this.confirmBox.classList.add('lk-hidden');
    this.root.classList.remove('lk-hidden');
    this.syncFromSnapshot(snapshot);
    requestAnimationFrame(() => this.resumeBtn.focus());
  }

  close(): void {
    this.openState = false;
    this.confirmBox.classList.add('lk-hidden');
    this.root.classList.add('lk-hidden');
  }

  syncFromSnapshot(snapshot: GameStateSnapshot): void {
    this.pauseTimeCheckbox.checked = snapshot.time.paused;
    this.weatherAutoCheckbox.checked = snapshot.calendarWeather.autoCycle;
    const activeMood =
      snapshot.festival === 'tet'
        ? 'tet'
        : snapshot.festival === 'ram_thang_bay'
          ? 'ram'
          : snapshot.weather;
    for (const [id, btn] of this.moodButtons.entries()) {
      btn.classList.toggle('is-active', id === activeMood);
    }
    for (const [mode, btn] of this.markerModeButtons.entries()) {
      btn.classList.toggle('is-active', mode === snapshot.questMarkerMode);
      btn.setAttribute('aria-pressed', String(mode === snapshot.questMarkerMode));
    }
    this.muteCheckbox.checked = snapshot.audio.muted;
    for (const item of AUDIO_SLIDERS) {
      const pct = Math.round(snapshot.audio[item.key] * 100);
      const input = this.sliderInputs.get(item.key);
      const val = this.sliderValues.get(item.key);
      if (input) input.value = String(pct);
      if (val) val.textContent = `${pct}%`;
    }
  }

  setSaveStatus(messageVi: string, ok: boolean): void {
    this.statusEl.textContent = messageVi;
    this.statusEl.classList.remove('lk-hidden');
    this.statusEl.classList.toggle('is-error', !ok);
  }

  dispose(): void {
    // No global listeners owned
  }
}
