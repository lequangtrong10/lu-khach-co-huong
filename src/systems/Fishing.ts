import { CA_DAO_LIST } from '../data/culture';
import type { GameStateStore } from '../state/GameState';
import type { CaDaoEntry, FishingState } from '../types';

export const FISHING_CAST_SEC = 0.55;
export const FISHING_WAIT_MIN_SEC = 3.0;
export const FISHING_WAIT_MAX_SEC = 9.0;
export const FISHING_BITE_WINDOW_SEC = 1.15;
export const FISHING_RESULT_COOLDOWN_SEC = 1.1;
export const FISHING_CA_DAO_CHANCE = 0.2;

export interface FishingActionResult {
  ok: boolean;
  state: FishingState;
  caughtFish?: boolean;
  caDaoUnlocked?: CaDaoEntry;
  messageVi: string;
}

const RIVER_CA_DAO_IDS: ReadonlySet<string> = new Set([
  'cd_bac_3',
  'cd_trung_2',
  'cd_nam_1',
  'cd_nam_2',
  'cd_nam_3',
  'cd_nam_4',
  'cd_nui_3',
]);

/**
 * Pure TypeScript fishing state machine (zero Three.js imports).
 * Flow: 'idle' -> 'casting' -> 'waiting' (3..9s) -> 'bite' (1.15s) -> 'caught' | 'missed' -> 'idle'
 */
export class FishingController {
  private readonly store: GameStateStore;
  private readonly rng: () => number;
  private state: FishingState = 'idle';
  private timer = 0;
  private activeSpotId: string | null = null;

  constructor(store: GameStateStore, rng: () => number = Math.random) {
    this.store = store;
    this.rng = rng;
  }

  getState(): FishingState {
    return this.state;
  }

  getActiveSpotId(): string | null {
    return this.activeSpotId;
  }

  getRemainingTimer(): number {
    return Math.max(0, this.timer);
  }

  private transition(next: FishingState, messageVi?: string): void {
    this.state = next;
    this.store.setFishingState(next, messageVi);
  }

  cast(spotId?: string): FishingActionResult {
    if (this.state !== 'idle') {
      return {
        ok: false,
        state: this.state,
        messageVi: 'Bạn đang thả câu rồi, hãy kiên nhẫn chờ cá cắn câu nhé!',
      };
    }

    this.activeSpotId = spotId ?? null;
    this.timer = FISHING_CAST_SEC;
    this.transition('casting', 'Đang quăng cần ra mặt nước...');
    this.store.setActiveActionAnim('fish_cast', FISHING_CAST_SEC);
    this.store.getEventBus().emit('audio:cue', { cue: 'fish_cast' });

    return {
      ok: true,
      state: this.state,
      messageVi: 'Đã thả cần xuống mặt nước êm đềm.',
    };
  }

  reel(): FishingActionResult {
    if (this.state === 'idle' || this.state === 'caught' || this.state === 'missed') {
      return {
        ok: false,
        state: this.state,
        messageVi: 'Chưa thả câu xuống nước.',
      };
    }

    this.store.setActiveActionAnim('fish_reel', 0.65);

    if (this.state === 'bite') {
      this.timer = FISHING_RESULT_COOLDOWN_SEC;
      this.store.recordFishCaught(true);
      this.store.getEventBus().emit('audio:cue', { cue: 'fish_catch' });

      let caDaoUnlocked: CaDaoEntry | undefined;
      if (this.rng() < FISHING_CA_DAO_CHANCE) {
        const collected = new Set(this.store.getSnapshot().collectedCaDaoIds);
        const pool = CA_DAO_LIST.filter(
          (c) => RIVER_CA_DAO_IDS.has(c.id) && !collected.has(c.id),
        );
        const pick =
          pool.length > 0
            ? pool[Math.min(pool.length - 1, Math.floor(this.rng() * pool.length))]
            : undefined;
        if (pick && this.store.collectCaDao(pick.id)) {
          caDaoUnlocked = pick;
        }
      }

      const msg = caDaoUnlocked
        ? `Câu được 1 Cá sông tươi & chợt nhớ câu ca dao "${caDaoUnlocked.titleVi}"!`
        : 'Câu được 1 Cá sông tươi! Có thể đem kho tộ thơm lừng.';
      this.transition('caught', msg);
      this.store.showToast({
        titleVi: 'Cá cắn câu!',
        messageVi: msg,
        kind: caDaoUnlocked ? 'discovery' : 'collectible',
        durationMs: 3600,
      });

      return {
        ok: true,
        state: this.state,
        caughtFish: true,
        caDaoUnlocked,
        messageVi: msg,
      };
    }

    // Pulled too early during casting or waiting
    this.timer = 0.85;
    const msg = 'Kéo cần hơi sớm, cá giật mình bơi mất rồi!';
    this.transition('missed', msg);
    return {
      ok: true,
      state: this.state,
      caughtFish: false,
      messageVi: msg,
    };
  }

  cancel(): void {
    this.timer = 0;
    this.activeSpotId = null;
    if (this.state !== 'idle') {
      this.transition('idle');
    }
  }

  /**
   * Test/QA helper: immediately transitions straight to `'bite'` with the full 1.15s window.
   */
  forceBite(): void {
    this.timer = FISHING_BITE_WINDOW_SEC;
    this.transition('bite', 'Phao chìm rồi! Bấm [E] kéo cần ngay!');
    this.store.getEventBus().emit('audio:cue', { cue: 'fish_bite' });
  }

  update(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.5, Number.isFinite(dt) ? dt : 0));
    if (safeDt <= 0 || this.state === 'idle') return;

    this.timer -= safeDt;
    if (this.timer > 0) return;

    switch (this.state) {
      case 'casting': {
        this.timer =
          FISHING_WAIT_MIN_SEC +
          this.rng() * (FISHING_WAIT_MAX_SEC - FISHING_WAIT_MIN_SEC);
        this.transition('waiting', 'Đang lắng nghe tiếng nước chờ cá cắn câu...');
        break;
      }
      case 'waiting': {
        this.timer = FISHING_BITE_WINDOW_SEC;
        this.transition('bite', 'Phao rung mạnh rồi! Kéo cần ngay!');
        this.store.getEventBus().emit('audio:cue', { cue: 'fish_bite' });
        break;
      }
      case 'bite': {
        this.timer = 0.9;
        this.transition('missed', 'Cá nhả mồi bơi mất rồi, thử thả cần lại nhé!');
        break;
      }
      case 'caught':
      case 'missed': {
        this.timer = 0;
        this.activeSpotId = null;
        this.transition('idle');
        break;
      }
    }
  }
}
