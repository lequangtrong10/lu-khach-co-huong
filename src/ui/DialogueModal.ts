import {
  getAffinityTier,
  getAffinityTierLabelVi,
  type DialogueViewState,
  type NpcId,
} from '../types';

export interface DialogueModalCallbacks {
  onAdvance: () => void;
  onChoose: (choiceId: string) => void;
  onClose: () => void;
}

const NPC_CREST_COLORS: Record<NpcId, string> = {
  bac_nam: '#7a5228',
  co_may: '#9e3828',
  chu_ba: '#2e6574',
  be_lua: '#c27a24',
  ong_hai: '#4c5749',
  ba_tu: '#286652',
  tieu_su: '#a36b2c',
  minh_khoi: '#5d4a78',
  co_dao: '#b8546e',
  cu_do: '#6d5440',
  ong_dia: '#b47b2b',
  ba_chu_tro: '#8f4432',
  thuong_nhan_ha: '#2f6d7e',
  tram_truong: '#3b6a46',
};

function getSpeakerInitial(name: string): string {
  const parts = name.trim().split(/\s+/);
  const last = parts[parts.length - 1] ?? name;
  return last.charAt(0).toUpperCase();
}

export class DialogueModal {
  readonly root: HTMLElement;
  private readonly crestEl: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly affinityEl: HTMLElement;
  private readonly roleEl: HTMLElement;
  private readonly textEl: HTMLElement;
  private readonly choicesEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly callbacks: DialogueModalCallbacks;

  private current: DialogueViewState | null = null;
  private openState = false;

  constructor(callbacks: DialogueModalCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'lk-dialogue-dock lk-hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'lk-dialogue-speaker-name');

    const box = document.createElement('div');
    box.className = 'lk-dialogue-box';

    const header = document.createElement('div');
    header.className = 'lk-dialogue-header';

    this.crestEl = document.createElement('div');
    this.crestEl.className = 'lk-dialogue-crest';
    this.crestEl.setAttribute('aria-hidden', 'true');

    const meta = document.createElement('div');
    meta.className = 'lk-dialogue-speaker-meta';

    const nameRow = document.createElement('div');
    nameRow.className = 'lk-dialogue-name-row';

    this.nameEl = document.createElement('div');
    this.nameEl.id = 'lk-dialogue-speaker-name';
    this.nameEl.className = 'lk-dialogue-name';

    this.affinityEl = document.createElement('div');
    this.affinityEl.className = 'lk-affinity-badge';
    this.affinityEl.setAttribute('aria-label', 'Mức độ thân thiết');

    nameRow.append(this.nameEl, this.affinityEl);

    this.roleEl = document.createElement('div');
    this.roleEl.className = 'lk-dialogue-role';

    meta.append(nameRow, this.roleEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'lk-close-btn';
    closeBtn.setAttribute('aria-label', 'Đóng hội thoại');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      this.callbacks.onClose();
    });

    header.append(this.crestEl, meta, closeBtn);

    this.textEl = document.createElement('p');
    this.textEl.className = 'lk-dialogue-text';

    this.choicesEl = document.createElement('div');
    this.choicesEl.className = 'lk-dialogue-choices';

    this.hintEl = document.createElement('div');
    this.hintEl.className = 'lk-dialogue-footer-hint';

    box.append(header, this.textEl, this.choicesEl, this.hintEl);
    this.root.appendChild(box);

    this.root.addEventListener('keydown', this.handleKeyDown);
  }

  isOpen(): boolean {
    return this.openState;
  }

  private lastAffinityScore = 0;

  open(view: DialogueViewState, affinityScore?: number): void {
    this.openState = true;
    if (typeof affinityScore === 'number') this.lastAffinityScore = affinityScore;
    this.root.classList.remove('lk-hidden');
    this.render(view);
  }

  update(view: DialogueViewState, affinityScore?: number): void {
    if (typeof affinityScore === 'number') this.lastAffinityScore = affinityScore;
    if (!this.openState) {
      this.open(view, affinityScore);
      return;
    }
    this.render(view);
  }

  setAffinity(score: number): void {
    this.lastAffinityScore = score;
    if (this.openState && this.current) {
      this.renderAffinityBadge(score);
    }
  }

  private renderAffinityBadge(score: number): void {
    const tier = getAffinityTier(score);
    const label = getAffinityTierLabelVi(tier);
    this.affinityEl.dataset.tier = String(tier);
    this.affinityEl.className = `lk-affinity-badge is-tier-${tier}`;
    this.affinityEl.title = `Tình cảm: ${label} (${Math.round(score)}/100)`;
    this.affinityEl.innerHTML = '';

    const pipsWrap = document.createElement('span');
    pipsWrap.className = 'lk-affinity-pips';
    pipsWrap.setAttribute('aria-hidden', 'true');
    for (let i = 1; i <= 3; i++) {
      const pip = document.createElement('span');
      pip.className = i <= tier ? 'lk-affinity-pip is-filled' : 'lk-affinity-pip';
      pip.textContent = i <= tier ? '♥' : '♡';
      pipsWrap.appendChild(pip);
    }

    const txt = document.createElement('span');
    txt.className = 'lk-affinity-label';
    txt.textContent = label;
    this.affinityEl.append(pipsWrap, txt);
  }

  close(): void {
    this.openState = false;
    this.current = null;
    this.root.classList.add('lk-hidden');
  }

  private render(view: DialogueViewState): void {
    this.current = view;
    this.crestEl.textContent = getSpeakerInitial(view.speakerNameVi);
    this.crestEl.style.backgroundColor = NPC_CREST_COLORS[view.npcId] ?? '#286652';
    this.nameEl.textContent = view.speakerNameVi;
    this.renderAffinityBadge(this.lastAffinityScore);
    this.roleEl.textContent = view.speakerTitleVi;
    this.roleEl.classList.toggle('lk-hidden', !view.speakerTitleVi);
    this.textEl.textContent = view.textVi;

    this.choicesEl.innerHTML = '';

    if (view.choices.length === 0) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lk-choice-btn';
      btn.dataset.action = 'advance';
      const num = document.createElement('span');
      num.className = 'lk-choice-num';
      num.textContent = '↵';
      const label = document.createElement('span');
      label.textContent = 'Tiếp tục';
      btn.append(num, label);
      btn.addEventListener('click', () => this.callbacks.onAdvance());
      this.choicesEl.appendChild(btn);
      this.hintEl.textContent = 'Enter / Space để tiếp tục · Esc để đóng';
    } else {
      view.choices.forEach((choice, index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lk-choice-btn';
        btn.dataset.choiceId = choice.id;
        btn.dataset.index = String(index);

        const num = document.createElement('span');
        num.className = 'lk-choice-num';
        num.textContent = String(index + 1);

        const label = document.createElement('span');
        label.textContent = choice.textVi;

        btn.append(num, label);
        btn.addEventListener('click', () => this.callbacks.onChoose(choice.id));
        this.choicesEl.appendChild(btn);
      });
      const maxKey = Math.min(9, view.choices.length);
      this.hintEl.textContent =
        view.choices.length === 1
          ? 'Enter / 1 để chọn · Esc để đóng'
          : `Phím 1–${maxKey} hoặc ↑↓ để chọn · Esc để đóng`;
    }

    requestAnimationFrame(() => {
      const first = this.choicesEl.querySelector<HTMLButtonElement>('button');
      first?.focus();
    });
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.openState || !this.current) return;

    if (e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      const choice = this.current.choices[idx];
      if (choice) {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onChoose(choice.id);
      }
      return;
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const buttons = Array.from(
        this.choicesEl.querySelectorAll<HTMLButtonElement>('button'),
      );
      if (buttons.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const activeIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const nextIdx =
        e.key === 'ArrowDown'
          ? (activeIdx + 1 + buttons.length) % buttons.length
          : (activeIdx - 1 + buttons.length) % buttons.length;
      buttons[nextIdx].focus();
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'BUTTON') {
        // Allow native button click on Enter/Space, just prevent game scroll/handlers
        e.stopPropagation();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (this.current.choices.length === 0) {
        this.callbacks.onAdvance();
      } else {
        this.callbacks.onChoose(this.current.choices[0].id);
      }
    }
  };

  dispose(): void {
    this.root.removeEventListener('keydown', this.handleKeyDown);
  }
}
