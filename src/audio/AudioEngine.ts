import type { GameStateStore } from '../state/GameState';
import type {
  AudioCueName,
  AudioSettings,
  RegionalMusicStyle,
  RegionZone,
  SurfaceType,
  Vec3,
} from '../types';
import {
  COAST_START_Z,
  WATERFALL_SPEC,
  getRegionZone,
  getRiverDistance,
  getRiverWidth,
} from '../world/TerrainHeight';

type ActiveMusicStyle = Exclude<RegionalMusicStyle, 'auto'>;

// 4 authentic regional Vietnamese pentatonic scales
const SCALES_HZ: Record<ActiveMusicStyle, readonly number[]> = {
  // Đàn Tranh Bắc Bộ — bright D major pentatonic (D, E, F#, A, B)
  dan_tranh_bac: [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0],
  // Sáo Trúc Núi Rừng — airy highland A minor pentatonic (A, C, D, E, G)
  sao_truc_nui: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99],
  // Đàn Nguyệt Cố Đô — reflective Huế moon lute (D, F, G, A, C)
  dan_nguyet_hue: [220.0, 261.63, 293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46],
  // Đờn Ca Tài Tử Nam Bộ — soulful warm G pentatonic (G, A, B, D, E)
  don_ca_nam: [196.0, 220.0, 246.94, 293.66, 329.63, 392.0, 440.0, 493.88, 587.33],
};

function zoneToMusicStyle(zone: RegionZone): ActiveMusicStyle {
  switch (zone) {
    case 'mountain':
      return 'sao_truc_nui';
    case 'central':
      return 'dan_nguyet_hue';
    case 'south':
      return 'don_ca_nam';
    case 'north':
    default:
      return 'dan_tranh_bac';
  }
}

const DUCK_LINEAR_GAIN = Math.pow(10, -10 / 20); // ~ -10 dB under dialogue
const MUSIC_MOMENT_COOLDOWN_SEC = 110;
const MUSIC_MOMENT_MIN_DUR_SEC = 45;
const MUSIC_MOMENT_MAX_DUR_SEC = 80;
const MUSIC_MOMENT_FADE_IN_SEC = 3.0;
const MUSIC_MOMENT_FADE_OUT_SEC = 6.5;
const MUSIC_BUS_BASE_SCALE = 0.55;
const IMMEDIATE_MOMENT_REASONS: ReadonlySet<string> = new Set([
  'discovery',
  'performance',
  'sketch',
]);

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sliderToGain(slider01: number): number {
  const c = clamp01(slider01);
  return c <= 0 ? 0 : c * c;
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function mapSurfaceToCue(surface: SurfaceType): AudioCueName {
  switch (surface) {
    case 'stone':
      return 'footstep_stone';
    case 'dirt':
      return 'footstep_dirt';
    case 'wood':
      return 'footstep_wood';
    case 'shallow_water':
      return 'footstep_water';
    case 'grass':
    default:
      return 'footstep_grass';
  }
}

export class AudioEngine {
  private readonly store: GameStateStore;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private musicEchoSend: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(512 * 4));

  // Ambient continuous nodes
  private noiseBuffer: AudioBuffer | null = null;
  private breezeGain: GainNode | null = null;
  private riverGain: GainNode | null = null;
  private waterfallGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private surfGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];

  private currentSettings: AudioSettings;
  private unlocked = false;
  private disposed = false;
  private dialogueDucking = false;

  // Generative regional music scheduler state (ambient-first: silence by default in 'auto')
  private currentResolvedStyle: ActiveMusicStyle = 'dan_tranh_bac';
  private nextPhraseTimer = 1.2;
  private nextBirdTimer = 4.5;
  private cricketPulseTimer = 0;
  private lastNoteIdx = 2;

  // Music Moment envelope state
  private musicMomentActive = false;
  private musicMomentElapsed = 0;
  private musicMomentDuration = 0;
  private musicMomentCooldown = 0;
  private musicMomentStyleOverride: ActiveMusicStyle | null = null;
  private musicMomentEnv = 0;
  private effectiveMusicGain = 0;

  private readonly unsubs: Array<() => void> = [];
  private readonly boundUnlock = (): void => {
    this.unlock();
  };
  private readonly boundVisibility = (): void => {
    if (!this.ctx || this.disposed) return;
    if (document.hidden) {
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.unlocked && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  };

  constructor(store: GameStateStore) {
    this.store = store;
    this.currentSettings = { ...store.getSnapshot().audio };

    window.addEventListener('pointerdown', this.boundUnlock, { passive: true });
    window.addEventListener('keydown', this.boundUnlock, { passive: true });
    document.addEventListener('visibilitychange', this.boundVisibility);

    const bus = this.store.getEventBus();
    this.unsubs.push(
      bus.on('audio:settings_changed', ({ settings }) => {
        this.applySettings(settings);
      }),
      bus.on('audio:cue', ({ cue, volume }) => {
        this.playCue(cue, undefined, volume);
      }),
      bus.on('dialogue:open', () => {
        this.setDialogueDucking(true);
      }),
      bus.on('dialogue:close', () => {
        this.setDialogueDucking(false);
      }),
      bus.on('music:style_changed', ({ style }) => {
        if (style !== 'auto') {
          this.currentResolvedStyle = style;
          this.nextPhraseTimer = Math.min(this.nextPhraseTimer, 0.9);
        } else {
          this.musicMomentStyleOverride = null;
        }
      }),
      bus.on('music:moment', ({ reason, style }) => {
        this.triggerMusicMoment(reason, style);
      }),
    );
  }

  isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null && this.ctx.state === 'running';
  }

  getActiveMusicStyle(): ActiveMusicStyle {
    return this.musicMomentStyleOverride ?? this.currentResolvedStyle;
  }

  isMusicMomentActive(): boolean {
    return this.musicMomentActive;
  }

  getMusicGain(): number {
    if (this.currentSettings.muted) return 0;
    return this.effectiveMusicGain;
  }

  triggerMusicMoment(
    reason: 'discovery' | 'sit' | 'dusk_dawn' | 'elevation' | 'performance' | 'sketch',
    style?: RegionalMusicStyle,
  ): boolean {
    const snap = this.store.getSnapshot();
    if (!snap.musicMomentsEnabled) return false;
    const isImmediate = IMMEDIATE_MOMENT_REASONS.has(reason);
    if (!isImmediate && (this.musicMomentActive || this.musicMomentCooldown > 0)) {
      return false;
    }

    this.musicMomentActive = true;
    this.musicMomentElapsed = 0;
    this.musicMomentDuration = randomRange(MUSIC_MOMENT_MIN_DUR_SEC, MUSIC_MOMENT_MAX_DUR_SEC);
    this.musicMomentCooldown = MUSIC_MOMENT_COOLDOWN_SEC;
    this.musicMomentStyleOverride = style && style !== 'auto' ? style : null;
    if (this.musicMomentStyleOverride) {
      this.currentResolvedStyle = this.musicMomentStyleOverride;
    }
    this.nextPhraseTimer = Math.min(this.nextPhraseTimer, 0.35);
    this.musicMomentEnv = Math.max(this.musicMomentEnv, 0.08);
    this.effectiveMusicGain = Math.max(
      this.effectiveMusicGain,
      sliderToGain(this.currentSettings.music) * MUSIC_BUS_BASE_SCALE * this.musicMomentEnv,
    );
    return true;
  }

  unlock(): void {
    if (this.disposed) return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.buildBusGraph(this.ctx);
        this.buildAmbienceBeds(this.ctx);
        this.applySettings(this.currentSettings);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    } catch {
      // Gracefully ignore in environments without audio hardware
    }
  }

  private buildBusGraph(ctx: AudioContext): void {
    // Bus layout: Master <- MusicDuck <- Music, Ambience, SFX, UI
    this.masterGain = ctx.createGain();
    this.musicDuckGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.ambienceGain = ctx.createGain();
    this.sfxGain = ctx.createGain();
    this.uiGain = ctx.createGain();

    this.musicDuckGain.gain.value = this.dialogueDucking ? DUCK_LINEAR_GAIN : 1.0;

    // Gentle safety limiter so overlapping bells/chimes never clip
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2.0;
    this.limiter.knee.value = 6.0;
    this.limiter.ratio.value = 12.0;
    this.limiter.attack.value = 0.004;
    this.limiter.release.value = 0.14;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyserBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

    // Pastoral echo send on Music bus
    this.musicEchoSend = ctx.createGain();
    this.musicEchoSend.gain.value = 0.3;
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.42;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1800;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.34;

    this.musicEchoSend.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(this.musicGain);

    this.musicGain.connect(this.musicDuckGain);
    this.musicDuckGain.connect(this.masterGain);
    this.ambienceGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.uiGain.connect(this.masterGain);

    this.masterGain.connect(this.limiter);
    this.limiter.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // Precompute reusable filtered pink-ish noise buffer (3 seconds)
    const sr = ctx.sampleRate;
    const length = sr * 3;
    const buf = ctx.createBuffer(1, length, sr);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.09) * 1.4;
    }
    this.noiseBuffer = buf;
  }

  private buildAmbienceBeds(ctx: AudioContext): void {
    if (!this.noiseBuffer || !this.ambienceGain) return;

    // 1. Soft valley breeze
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = this.noiseBuffer;
    breezeSrc.loop = true;
    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'lowpass';
    breezeFilter.frequency.value = 420;
    const breezeLfo = ctx.createOscillator();
    breezeLfo.frequency.value = 0.14;
    const breezeLfoGain = ctx.createGain();
    breezeLfoGain.gain.value = 180;
    breezeLfo.connect(breezeLfoGain);
    breezeLfoGain.connect(breezeFilter.frequency);
    this.breezeGain = ctx.createGain();
    this.breezeGain.gain.value = 0.14;

    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(this.breezeGain);
    this.breezeGain.connect(this.ambienceGain);
    breezeSrc.start();
    breezeLfo.start();

    // 2. River water murmur
    const riverSrc = ctx.createBufferSource();
    riverSrc.buffer = this.noiseBuffer;
    riverSrc.loop = true;
    const riverFilter = ctx.createBiquadFilter();
    riverFilter.type = 'bandpass';
    riverFilter.frequency.value = 620;
    riverFilter.Q.value = 0.8;
    const riverLfo = ctx.createOscillator();
    riverLfo.frequency.value = 0.27;
    const riverLfoGain = ctx.createGain();
    riverLfoGain.gain.value = 140;
    riverLfo.connect(riverLfoGain);
    riverLfoGain.connect(riverFilter.frequency);
    this.riverGain = ctx.createGain();
    this.riverGain.gain.value = 0.0;

    riverSrc.connect(riverFilter);
    riverFilter.connect(this.riverGain);
    this.riverGain.connect(this.ambienceGain);
    riverSrc.start();
    riverLfo.start();

    // 3. Waterfall ambient murmur (Thác Bạc)
    const wfSrc = ctx.createBufferSource();
    wfSrc.buffer = this.noiseBuffer;
    wfSrc.loop = true;
    wfSrc.playbackRate.value = 1.07;
    const wfLowpass = ctx.createBiquadFilter();
    wfLowpass.type = 'lowpass';
    wfLowpass.frequency.value = 1220;
    const wfHighpass = ctx.createBiquadFilter();
    wfHighpass.type = 'highpass';
    wfHighpass.frequency.value = 150;
    const wfLfo = ctx.createOscillator();
    wfLfo.frequency.value = 0.19;
    const wfLfoGain = ctx.createGain();
    wfLfoGain.gain.value = 160;
    wfLfo.connect(wfLfoGain);
    wfLfoGain.connect(wfLowpass.frequency);
    this.waterfallGain = ctx.createGain();
    this.waterfallGain.gain.value = 0.0;

    wfSrc.connect(wfHighpass);
    wfHighpass.connect(wfLowpass);
    wfLowpass.connect(this.waterfallGain);
    this.waterfallGain.connect(this.ambienceGain);
    wfSrc.start();
    wfLfo.start();

    // 4. Soft rain patter (tied to rainIntensity, gently muffled indoors)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    rainSrc.playbackRate.value = 1.32;
    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 1950;
    this.rainFilter.Q.value = 0.65;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.0;

    rainSrc.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.ambienceGain);
    rainSrc.start();

    // 5. Coastal sea surf / waves (rising smoothly near Vinh Biển Ngọc z -> 390+)
    const surfSrc = ctx.createBufferSource();
    surfSrc.buffer = this.noiseBuffer;
    surfSrc.loop = true;
    surfSrc.playbackRate.value = 0.84;
    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 520;
    const surfLfo = ctx.createOscillator();
    surfLfo.frequency.value = 0.11;
    const surfLfoGain = ctx.createGain();
    surfLfoGain.gain.value = 260;
    surfLfo.connect(surfLfoGain);
    surfLfoGain.connect(surfFilter.frequency);
    this.surfGain = ctx.createGain();
    this.surfGain.gain.value = 0.0;

    surfSrc.connect(surfFilter);
    surfFilter.connect(this.surfGain);
    this.surfGain.connect(this.ambienceGain);
    surfSrc.start();
    surfLfo.start();

    // 6. Dusk/night soft crickets bed
    const cricketOsc = ctx.createOscillator();
    cricketOsc.type = 'sine';
    cricketOsc.frequency.value = 4280;
    const cricketBand = ctx.createBiquadFilter();
    cricketBand.type = 'bandpass';
    cricketBand.frequency.value = 4280;
    cricketBand.Q.value = 8;
    this.cricketGain = ctx.createGain();
    this.cricketGain.gain.value = 0.0;

    cricketOsc.connect(cricketBand);
    cricketBand.connect(this.cricketGain);
    this.cricketGain.connect(this.ambienceGain);
    cricketOsc.start();

    this.ambientNodes.push(
      breezeSrc,
      breezeLfo,
      riverSrc,
      riverLfo,
      wfSrc,
      wfLfo,
      rainSrc,
      surfSrc,
      surfLfo,
      cricketOsc,
    );
  }

  applySettings(settings: AudioSettings): void {
    this.currentSettings = {
      master: clamp01(settings.master),
      music: clamp01(settings.music),
      ambience: clamp01(settings.ambience),
      sfx: clamp01(settings.sfx),
      ui: clamp01(settings.ui),
      muted: Boolean(settings.muted),
    };

    if (
      !this.ctx ||
      !this.masterGain ||
      !this.musicGain ||
      !this.ambienceGain ||
      !this.sfxGain ||
      !this.uiGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const masterVal = this.currentSettings.muted ? 0 : sliderToGain(this.currentSettings.master);
    const tau = 0.02;

    this.masterGain.gain.setTargetAtTime(masterVal, now, tau);
    const isAuto = this.store.getSnapshot().musicStyle === 'auto';
    const envScale = isAuto ? this.musicMomentEnv : 1.0;
    this.effectiveMusicGain = this.currentSettings.muted
      ? 0
      : sliderToGain(this.currentSettings.music) * MUSIC_BUS_BASE_SCALE * envScale;
    this.musicGain.gain.setTargetAtTime(this.effectiveMusicGain, now, tau);
    this.ambienceGain.gain.setTargetAtTime(sliderToGain(this.currentSettings.ambience) * 0.72, now, tau);
    this.sfxGain.gain.setTargetAtTime(sliderToGain(this.currentSettings.sfx) * 0.9, now, tau);
    this.uiGain.gain.setTargetAtTime(sliderToGain(this.currentSettings.ui) * 0.72, now, tau);
  }

  setDialogueDucking(active: boolean): void {
    this.dialogueDucking = active;
    if (!this.ctx || !this.musicDuckGain) return;
    const now = this.ctx.currentTime;
    const target = active ? DUCK_LINEAR_GAIN : 1.0;
    const timeConstant = active ? 0.08 : 0.15;
    this.musicDuckGain.gain.setTargetAtTime(target, now, timeConstant);
  }

  update(dt: number, playerPos: Vec3, nightFactor: number): void {
    if (this.disposed) return;
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    const snap = this.store.getSnapshot();
    const isAutoMusic = !snap.musicStyle || snap.musicStyle === 'auto';

    // Update music moment envelope & cooldown even before AudioContext resumes
    if (this.musicMomentCooldown > 0 && !this.musicMomentActive) {
      this.musicMomentCooldown = Math.max(0, this.musicMomentCooldown - clampedDt);
    }
    if (this.musicMomentActive) {
      this.musicMomentElapsed += clampedDt;
      const t = this.musicMomentElapsed;
      const dur = Math.max(10, this.musicMomentDuration);
      if (t >= dur) {
        this.musicMomentActive = false;
        this.musicMomentEnv = 0;
        this.musicMomentStyleOverride = null;
      } else if (t < MUSIC_MOMENT_FADE_IN_SEC) {
        this.musicMomentEnv = t / MUSIC_MOMENT_FADE_IN_SEC;
      } else if (t > dur - MUSIC_MOMENT_FADE_OUT_SEC) {
        this.musicMomentEnv = Math.max(0, (dur - t) / MUSIC_MOMENT_FADE_OUT_SEC);
      } else {
        this.musicMomentEnv = 1.0;
      }
    } else {
      this.musicMomentEnv += (0 - this.musicMomentEnv) * (1 - Math.exp(-2.2 * clampedDt));
      if (this.musicMomentEnv < 0.002) this.musicMomentEnv = 0;
    }

    const desiredMusicEnv = isAutoMusic ? this.musicMomentEnv : 1.0;
    this.effectiveMusicGain = this.currentSettings.muted
      ? 0
      : sliderToGain(this.currentSettings.music) * MUSIC_BUS_BASE_SCALE * desiredMusicEnv;

    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const nf = clamp01(nightFactor);
    const rain = clamp01(snap.calendarWeather?.rainIntensity ?? 0);
    const sheltered = snap.isSheltered;

    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.effectiveMusicGain, now, 0.25);
    }

    // Resolve regional music style (auto by zone OR explicit Jukebox selection OR stage moment override)
    const desiredStyle: ActiveMusicStyle =
      snap.musicStyle && snap.musicStyle !== 'auto'
        ? snap.musicStyle
        : this.musicMomentStyleOverride ?? zoneToMusicStyle(getRegionZone(playerPos.x, playerPos.z));
    if (desiredStyle !== this.currentResolvedStyle) {
      this.currentResolvedStyle = desiredStyle;
      this.lastNoteIdx = 3;
      this.nextPhraseTimer = Math.min(this.nextPhraseTimer, 1.4);
    }

    // River water murmur (raised slightly for tactile clarity)
    if (this.riverGain) {
      const dist = getRiverDistance(playerPos.x, playerPos.z);
      const halfW = getRiverWidth(playerPos.z) * 0.5;
      const bankDist = Math.max(0, dist - halfW);
      const riverProx = Math.max(0, 1 - bankDist / 36);
      const targetRiver = 0.024 + riverProx * riverProx * 0.3;
      this.riverGain.gain.setTargetAtTime(targetRiver, now, 0.25);
    }

    // Waterfall roar
    if (this.waterfallGain) {
      const distWf = Math.hypot(
        playerPos.x - WATERFALL_SPEC.poolCenter.x,
        playerPos.z - WATERFALL_SPEC.poolCenter.z,
      );
      const wfEdgeDist = Math.max(0, distWf - WATERFALL_SPEC.poolRadius * 0.5);
      const wfProx = Math.max(0, 1 - wfEdgeDist / 58);
      const targetWf = wfProx * wfProx * 0.38;
      this.waterfallGain.gain.setTargetAtTime(targetWf, now, 0.25);
    }

    // Soft rain patter (gently low-passed and softer inside sheltered buildings)
    if (this.rainGain && this.rainFilter) {
      const shelterScale = sheltered ? 0.38 : 1.0;
      this.rainGain.gain.setTargetAtTime(rain * 0.31 * shelterScale, now, 0.35);
      this.rainFilter.frequency.setTargetAtTime(sheltered ? 760 : 1950, now, 0.35);
    }

    // Coastal sea surf rising smoothly as z approaches COAST_START_Z (390+)
    if (this.surfGain) {
      const coastProx = Math.max(0, Math.min(1, (playerPos.z - (COAST_START_Z - 75)) / 105));
      const surfVol = coastProx * coastProx * 0.38;
      this.surfGain.gain.setTargetAtTime(surfVol, now, 0.4);
    }

    // Valley breeze
    if (this.breezeGain) {
      const targetBreeze = (0.18 - nf * 0.045) * (sheltered ? 0.45 : 1.0);
      this.breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.4);
    }

    // Night crickets
    if (this.cricketGain) {
      const nightBed = nf > 0.35 ? Math.min(1, (nf - 0.35) / 0.45) : 0;
      if (nightBed > 0.01 && rain < 0.55) {
        this.cricketPulseTimer += clampedDt * 2.9;
        const wave = Math.sin(this.cricketPulseTimer * Math.PI * 2);
        const burst = Math.sin(this.cricketPulseTimer * 0.42);
        const chirp = wave > 0.3 && burst > -0.1 ? 1.0 : 0.08;
        this.cricketGain.gain.setTargetAtTime(nightBed * chirp * 0.026, now, 0.02);
      } else {
        this.cricketGain.gain.setTargetAtTime(0, now, 0.25);
      }
    }

    // Distant daytime bird chirps
    if (nf < 0.35 && rain < 0.45 && !sheltered) {
      this.nextBirdTimer -= clampedDt;
      if (this.nextBirdTimer <= 0) {
        this.playDistantBirdChirp(now);
        this.nextBirdTimer = randomRange(5.2, 11.5);
      }
    }

    // Regional generative pentatonic soundtrack:
    // Plays continuously when user explicitly picked a Jukebox style,
    // OR during an active Music Moment when in 'auto' ambient-first mode!
    const shouldPlayMusic = !isAutoMusic || (this.musicMomentActive && this.musicMomentEnv > 0.03);
    if (shouldPlayMusic) {
      this.nextPhraseTimer -= clampedDt;
      if (this.nextPhraseTimer <= 0) {
        this.scheduleAmbientPhrase(this.currentResolvedStyle, nf);
        this.nextPhraseTimer = nf > 0.5 ? randomRange(6.2, 10.5) : randomRange(4.4, 8.6);
      }
    } else {
      this.nextPhraseTimer = Math.min(this.nextPhraseTimer, 0.6);
    }
  }

  private playDistantBirdChirp(now: number): void {
    if (!this.ctx || !this.ambienceGain) return;
    const base = randomRange(2150, 3250);
    const t0 = now + 0.04;
    this.playTone(t0, base, base * 1.24, 0.11, 0.032, 'sine', this.ambienceGain);
    this.playTone(t0 + 0.14, base * 1.18, base * 0.94, 0.14, 0.028, 'sine', this.ambienceGain);
    if (Math.random() < 0.45) {
      this.playTone(t0 + 0.34, base * 1.06, base * 1.32, 0.1, 0.024, 'sine', this.ambienceGain);
    }
  }

  private scheduleAmbientPhrase(style: ActiveMusicStyle, nightFactor: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const scale = SCALES_HZ[style];
    const oct = nightFactor > 0.65 ? 0.5 : 1.0;

    if (style === 'dan_tranh_bac') {
      // Bright flowing plucked zither phrase (Đàn Tranh Bắc Bộ)
      const count = 3 + Math.floor(Math.random() * 2);
      let cursor = now + 0.05;
      for (let i = 0; i < count; i++) {
        const step = Math.floor(randomRange(-2, 3));
        this.lastNoteIdx = Math.max(0, Math.min(scale.length - 1, this.lastNoteIdx + step));
        this.playDanTranhNote(scale[this.lastNoteIdx] * oct, cursor, randomRange(1.9, 2.8), randomRange(0.15, 0.23));
        cursor += randomRange(0.42, 0.88);
      }
    } else if (style === 'sao_truc_nui') {
      // Airy breathy highland bamboo flute (Sáo Trúc Núi Rừng)
      const idxA = Math.floor(randomRange(2, 7));
      const idxB = Math.max(0, Math.min(scale.length - 1, idxA + (Math.random() < 0.5 ? -1 : 1)));
      this.playSaoTrucNote(scale[idxA] * oct, now + 0.08, randomRange(2.3, 3.2), 0.13);
      if (Math.random() < 0.78) {
        this.playSaoTrucNote(scale[idxB] * oct, now + randomRange(1.9, 2.7), randomRange(2.0, 2.9), 0.105);
      }
    } else if (style === 'dan_nguyet_hue') {
      // Mellow rounded moon lute (Đàn Nguyệt Cố Đô)
      const count = 2 + Math.floor(Math.random() * 3);
      let cursor = now + 0.06;
      for (let i = 0; i < count; i++) {
        const step = Math.floor(randomRange(-2, 2));
        this.lastNoteIdx = Math.max(0, Math.min(scale.length - 1, this.lastNoteIdx + step));
        this.playDanNguyetNote(scale[this.lastNoteIdx] * oct, cursor, randomRange(2.2, 3.3), randomRange(0.16, 0.24));
        cursor += randomRange(0.75, 1.25);
      }
    } else {
      // Soulful bent-note southern phrasing (Đờn Ca Tài Tử Nam Bộ)
      const count = 2 + Math.floor(Math.random() * 2);
      let cursor = now + 0.08;
      for (let i = 0; i < count; i++) {
        const idx = Math.max(1, Math.min(scale.length - 2, Math.floor(randomRange(1, scale.length - 2))));
        const fromHz = scale[idx - (Math.random() < 0.5 ? 1 : 0)] * oct;
        const toHz = scale[idx] * oct;
        this.playDonCaBentNote(fromHz, toHz, cursor, randomRange(2.4, 3.4), randomRange(0.14, 0.21));
        cursor += randomRange(0.95, 1.55);
      }
    }
  }

  private playDanTranhNote(freq: number, startTime: number, dur: number, peakGain: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3100, freq * 5.6), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(540, freq * 1.4), startTime + dur * 0.72);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    const h2Gain = ctx.createGain();
    h2Gain.gain.value = 0.28;

    osc1.connect(filter);
    osc2.connect(h2Gain);
    h2Gain.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);
    if (this.musicEchoSend) env.connect(this.musicEchoSend);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + dur + 0.05);
    osc2.stop(startTime + dur + 0.05);
  }

  private playSaoTrucNote(freq: number, startTime: number, dur: number, peakGain: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.99, startTime);
    osc.frequency.linearRampToValueAtTime(freq, startTime + 0.16);

    const vib = ctx.createOscillator();
    vib.frequency.value = 5.1;
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(0, startTime);
    vibGain.gain.linearRampToValueAtTime(freq * 0.01, startTime + 0.55);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(2500, freq * 3.1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.28);
    env.gain.setValueAtTime(peakGain * 0.88, startTime + dur * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);
    if (this.musicEchoSend) env.connect(this.musicEchoSend);

    // Subtle breathy bamboo air puff
    this.playFilteredNoise(startTime, 0.26, Math.min(2200, freq * 2.2), 2.5, 0.025, 'bandpass', this.musicGain);

    osc.start(startTime);
    vib.start(startTime);
    osc.stop(startTime + dur + 0.06);
    vib.stop(startTime + dur + 0.06);
  }

  private playDanNguyetNote(freq: number, startTime: number, dur: number, peakGain: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    const oscBody = ctx.createOscillator();
    oscBody.type = 'triangle';
    oscBody.frequency.setValueAtTime(freq * 1.003, startTime);

    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.22;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(1800, freq * 3.4), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(380, freq * 1.15), startTime + dur * 0.8);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.022);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(filter);
    oscBody.connect(bodyGain);
    bodyGain.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);
    if (this.musicEchoSend) env.connect(this.musicEchoSend);

    osc.start(startTime);
    oscBody.start(startTime);
    osc.stop(startTime + dur + 0.05);
    oscBody.stop(startTime + dur + 0.05);
  }

  private playDonCaBentNote(
    fromFreq: number,
    toFreq: number,
    startTime: number,
    dur: number,
    peakGain: number,
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(fromFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, toFreq), startTime + 0.34);

    // Expressive southern vibrato ("nhấn nhá")
    const vib = ctx.createOscillator();
    vib.frequency.value = 4.2;
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(0, startTime);
    vibGain.gain.linearRampToValueAtTime(toFreq * 0.012, startTime + 0.65);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2000, toFreq * 3.8), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, toFreq * 1.25), startTime + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);
    if (this.musicEchoSend) env.connect(this.musicEchoSend);

    osc.start(startTime);
    vib.start(startTime);
    osc.stop(startTime + dur + 0.06);
    vib.stop(startTime + dur + 0.06);
  }

  playCue(cue: AudioCueName, surface?: SurfaceType, volumeScale = 1.0): void {
    if (this.disposed) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const resolvedCue: AudioCueName =
      surface && cue.startsWith('footstep_') ? mapSurfaceToCue(surface) : cue;

    const now = this.ctx.currentTime;
    const vol = clamp01(volumeScale);

    switch (resolvedCue) {
      case 'footstep_grass':
        this.playFilteredNoise(now, 0.09, 680 * randomRange(0.88, 1.16), 0.7, 0.18 * vol, 'bandpass', this.sfxGain);
        break;
      case 'footstep_stone':
        this.playTone(now, 240 * randomRange(0.9, 1.14), 110, 0.055, 0.155 * vol, 'triangle', this.sfxGain);
        this.playFilteredNoise(now, 0.045, 2200 * randomRange(0.9, 1.15), 1.4, 0.115 * vol, 'highpass', this.sfxGain);
        break;
      case 'footstep_dirt':
        this.playFilteredNoise(now, 0.085, 420 * randomRange(0.88, 1.16), 0.9, 0.2 * vol, 'bandpass', this.sfxGain);
        break;
      case 'footstep_wood':
        this.playTone(now, 165 * randomRange(0.92, 1.1), 78, 0.095, 0.23 * vol, 'sine', this.sfxGain);
        this.playFilteredNoise(now, 0.05, 920 * randomRange(0.9, 1.1), 1.2, 0.105 * vol, 'bandpass', this.sfxGain);
        break;
      case 'footstep_water':
        this.playFilteredNoise(now, 0.2, 1150 * randomRange(0.85, 1.2), 1.1, 0.22 * vol, 'bandpass', this.sfxGain);
        this.playTone(now, 520 * randomRange(0.9, 1.15), 320, 0.09, 0.068 * vol, 'sine', this.sfxGain);
        break;
      case 'rain_step':
        this.playFilteredNoise(now, 0.12, 1650 * randomRange(0.9, 1.15), 1.3, 0.19 * vol, 'bandpass', this.sfxGain);
        this.playTone(now, 320 * randomRange(0.92, 1.1), 180, 0.05, 0.065 * vol, 'sine', this.sfxGain);
        break;
      case 'horse_hoof':
        this.playTone(now, 210 * randomRange(0.92, 1.1), 95, 0.055, 0.22 * vol, 'triangle', this.sfxGain);
        this.playFilteredNoise(now, 0.04, 620, 1.3, 0.135 * vol, 'bandpass', this.sfxGain);
        this.playTone(now + 0.085, 255 * randomRange(0.92, 1.08), 115, 0.05, 0.16 * vol, 'triangle', this.sfxGain);
        break;
      case 'oar_splash':
        this.playFilteredNoise(now, 0.3, 920 * randomRange(0.88, 1.14), 0.75, 0.22 * vol, 'bandpass', this.sfxGain);
        this.playFilteredNoise(now + 0.07, 0.24, 1550 * randomRange(0.9, 1.15), 1.1, 0.125 * vol, 'bandpass', this.sfxGain);
        break;
      case 'sail_wind':
        this.playFilteredNoise(now, 0.82, 560 * randomRange(0.88, 1.12), 0.55, 0.22 * vol, 'lowpass', this.sfxGain);
        break;
      case 'swim_splash':
        this.playFilteredNoise(now, 0.32, 1080 * randomRange(0.9, 1.12), 0.85, 0.22 * vol, 'bandpass', this.sfxGain);
        this.playTone(now + 0.04, 380 * randomRange(0.9, 1.1), 260, 0.12, 0.05 * vol, 'sine', this.sfxGain);
        break;
      case 'coin_clink':
        this.playTone(now, 1568 * randomRange(0.98, 1.02), 1568, 0.22, 0.13 * vol, 'sine', this.sfxGain);
        this.playTone(now + 0.055, 2349 * randomRange(0.98, 1.02), 2349, 0.32, 0.11 * vol, 'triangle', this.sfxGain);
        break;
      case 'cook_sizzle':
        this.playFilteredNoise(now, 0.65, 3100, 0.7, 0.14 * vol, 'highpass', this.sfxGain);
        this.playTone(now + 0.15, 480, 620, 0.08, 0.06 * vol, 'sine', this.sfxGain);
        break;
      case 'dice_roll':
        for (let i = 0; i < 4; i++) {
          const t = now + i * randomRange(0.055, 0.095);
          this.playTone(t, randomRange(780, 1280), 420, 0.038, (0.14 - i * 0.02) * vol, 'square', this.sfxGain);
        }
        break;
      case 'fortune_shake':
        for (let i = 0; i < 5; i++) {
          const t = now + i * 0.085;
          this.playFilteredNoise(t, 0.055, randomRange(1100, 1650), 2.2, 0.13 * vol, 'bandpass', this.sfxGain);
        }
        this.playTone(now + 0.48, 880, 880, 0.5, 0.11 * vol, 'sine', this.sfxGain);
        break;
      case 'swing_whoosh':
        this.playFilteredNoise(now, 0.42, 620, 0.6, 0.15 * vol, 'bandpass', this.sfxGain);
        this.playTone(now, 240, 420, 0.22, 0.04 * vol, 'sine', this.sfxGain);
        break;
      case 'sketch_pencil':
        this.playFilteredNoise(now, 0.14, 3400, 1.5, 0.1 * vol, 'bandpass', this.sfxGain);
        this.playFilteredNoise(now + 0.18, 0.18, 3100, 1.5, 0.09 * vol, 'bandpass', this.sfxGain);
        break;
      case 'bell_toll':
        this.playBronzeBell(now, vol);
        break;
      case 'chime_collect':
        this.playTone(now, 880 * randomRange(0.98, 1.02), 880, 0.55, 0.18 * vol, 'sine', this.sfxGain);
        this.playTone(now + 0.09, 1318.5, 1318.5, 0.65, 0.14 * vol, 'triangle', this.sfxGain);
        break;
      case 'lantern_light':
        this.playFilteredNoise(now, 0.35, 900, 0.8, 0.12 * vol, 'bandpass', this.sfxGain);
        this.playTone(now + 0.05, 739.99, 739.99, 0.75, 0.12 * vol, 'sine', this.sfxGain);
        this.playTone(now + 0.16, 1108.7, 1108.7, 0.85, 0.1 * vol, 'sine', this.sfxGain);
        break;
      case 'beacon_ignite':
        this.playFilteredNoise(now, 0.7, 650, 0.6, 0.2 * vol, 'lowpass', this.sfxGain);
        this.playArpeggio(now + 0.06, [293.66, 440, 587.33, 739.99, 880], 0.11, 1.8, 0.16 * vol, this.sfxGain);
        break;
      case 'discovery_fanfare':
        this.playArpeggio(now, [369.99, 440, 587.33, 739.99], 0.12, 1.5, 0.17 * vol, this.sfxGain);
        break;
      case 'quest_accept':
        this.playArpeggio(now, [440, 587.33, 659.25], 0.1, 0.9, 0.16 * vol, this.sfxGain);
        break;
      case 'quest_complete':
        this.playArpeggio(now, [440, 587.33, 739.99, 880], 0.1, 1.35, 0.19 * vol, this.sfxGain);
        break;
      case 'npc_greet':
        this.playTone(now, 587.33 * randomRange(0.95, 1.05), 587.33, 0.28, 0.11 * vol, 'triangle', this.sfxGain);
        this.playTone(now + 0.08, 739.99, 739.99, 0.34, 0.09 * vol, 'sine', this.sfxGain);
        break;
      case 'rest_chime':
        this.playArpeggio(now, [739.99, 587.33, 440], 0.22, 1.4, 0.13 * vol, this.sfxGain);
        break;
      case 'ui_click':
        this.playTone(now, 640 * randomRange(0.97, 1.03), 520, 0.055, 0.11 * vol, 'sine', this.uiGain);
        break;
      case 'ui_open':
        this.playTone(now, 493.88, 659.25, 0.14, 0.1 * vol, 'triangle', this.uiGain);
        break;
      case 'ui_close':
        this.playTone(now, 587.33, 440, 0.13, 0.09 * vol, 'triangle', this.uiGain);
        break;
      case 'camera_shutter':
        this.playFilteredNoise(now, 0.06, 2600, 1.2, 0.18 * vol, 'bandpass', this.uiGain);
        this.playTone(now + 0.02, 1100, 420, 0.05, 0.1 * vol, 'square', this.uiGain);
        break;
      case 'drum_beat':
        this.playFestivalDrum(now, vol);
        break;
      case 'water_splash':
        this.playFilteredNoise(now, 0.22, 1080 * randomRange(0.9, 1.15), 0.9, 0.16 * vol, 'bandpass', this.sfxGain);
        this.playFilteredNoise(now + 0.06, 0.18, 1720 * randomRange(0.88, 1.16), 1.2, 0.11 * vol, 'bandpass', this.sfxGain);
        this.playTone(now + 0.03, 470 * randomRange(0.94, 1.08), 790, 0.08, 0.06 * vol, 'sine', this.sfxGain);
        this.playTone(now + 0.11, 610 * randomRange(0.94, 1.08), 380, 0.09, 0.045 * vol, 'sine', this.sfxGain);
        break;
      case 'wish_chime':
        this.playArpeggio(now, [587.33, 739.99, 880, 1174.66, 1479.98], 0.095, 1.7, 0.12 * vol, this.sfxGain);
        this.playTone(now + 0.18, 1174.66 * 2, 1174.66 * 2, 1.4, 0.045 * vol, 'sine', this.sfxGain);
        break;
      case 'incense_chime':
        this.playSingingBowl(now, vol);
        break;
      case 'seat_rest':
        this.playTone(now, 180 * randomRange(0.94, 1.06), 92, 0.11, 0.12 * vol, 'triangle', this.sfxGain);
        this.playFilteredNoise(now + 0.015, 0.14, 380, 0.8, 0.09 * vol, 'lowpass', this.sfxGain);
        break;
      case 'fish_cast':
        // Crisp slender bamboo rod whoosh + gentle line whistle
        this.playFilteredNoise(now, 0.24, 1280 * randomRange(0.92, 1.08), 1.1, 0.16 * vol, 'bandpass', this.sfxGain);
        this.playTone(now + 0.03, 980, 480, 0.18, 0.06 * vol, 'sine', this.sfxGain);
        this.playTone(now + 0.34, 420, 260, 0.09, 0.08 * vol, 'sine', this.sfxGain);
        this.playFilteredNoise(now + 0.34, 0.12, 1450, 1.5, 0.07 * vol, 'bandpass', this.sfxGain);
        break;
      case 'fish_bite':
        // Soft distinctive water plop + bubble blip
        this.playTone(now, 340 * randomRange(0.95, 1.06), 690, 0.095, 0.16 * vol, 'sine', this.sfxGain);
        this.playTone(now + 0.1, 480, 280, 0.11, 0.1 * vol, 'sine', this.sfxGain);
        this.playFilteredNoise(now + 0.02, 0.11, 1320, 1.6, 0.09 * vol, 'bandpass', this.sfxGain);
        break;
      case 'fish_catch':
        // Happy water splash + bright pentatonic chime
        this.playFilteredNoise(now, 0.28, 1250 * randomRange(0.9, 1.12), 0.9, 0.19 * vol, 'bandpass', this.sfxGain);
        this.playFilteredNoise(now + 0.06, 0.22, 1980, 1.2, 0.11 * vol, 'bandpass', this.sfxGain);
        this.playArpeggio(now + 0.05, [587.33, 739.99, 880, 1174.66], 0.075, 0.85, 0.14 * vol, this.sfxGain);
        break;
      case 'buffalo_moo':
        // Warm low resonant hum
        this.playBuffaloMoo(now, vol);
        break;
      case 'chicken_cluck':
        // Quick playful double-cluck
        this.playTone(now, 520 * randomRange(0.92, 1.1), 760, 0.055, 0.1 * vol, 'triangle', this.sfxGain);
        this.playTone(now + 0.075, 640 * randomRange(0.92, 1.1), 460, 0.065, 0.085 * vol, 'triangle', this.sfxGain);
        this.playFilteredNoise(now + 0.01, 0.04, 1480, 2.2, 0.05 * vol, 'bandpass', this.sfxGain);
        break;
      case 'stork_flap':
        // Soft airy wingbeat puffs
        this.playFilteredNoise(now, 0.14, 380 * randomRange(0.9, 1.1), 0.7, 0.13 * vol, 'lowpass', this.sfxGain);
        this.playFilteredNoise(now + 0.18, 0.15, 340 * randomRange(0.9, 1.1), 0.7, 0.11 * vol, 'lowpass', this.sfxGain);
        this.playFilteredNoise(now + 0.37, 0.14, 320 * randomRange(0.9, 1.1), 0.7, 0.08 * vol, 'lowpass', this.sfxGain);
        break;
      case 'fire_crackle':
        // Cozy hearth pops + gentle ember sizzle
        this.playFilteredNoise(now, 0.035, 2900 * randomRange(0.85, 1.2), 2.4, 0.14 * vol, 'bandpass', this.sfxGain);
        this.playFilteredNoise(now + 0.09, 0.025, 3800 * randomRange(0.85, 1.2), 2.8, 0.11 * vol, 'highpass', this.sfxGain);
        this.playFilteredNoise(now + 0.21, 0.04, 2400 * randomRange(0.85, 1.2), 2.0, 0.09 * vol, 'bandpass', this.sfxGain);
        break;
      case 'sketch_done':
        // Crisp final pencil flourish + warm parchment chime
        this.playFilteredNoise(now, 0.18, 3200, 1.6, 0.11 * vol, 'bandpass', this.sfxGain);
        this.playArpeggio(now + 0.14, [440, 587.33, 880], 0.09, 1.1, 0.11 * vol, this.sfxGain);
        break;
    }
  }

  private playBuffaloMoo(now: number, vol: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const base = randomRange(102, 118);
    const dur = 1.05;
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(base * 0.92, now);
    osc1.frequency.linearRampToValueAtTime(base * 1.12, now + 0.24);
    osc1.frequency.exponentialRampToValueAtTime(base * 0.84, now + dur);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(base * 0.5, now);
    osc2.frequency.exponentialRampToValueAtTime(base * 0.42, now + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.linearRampToValueAtTime(420, now + 0.26);
    filter.frequency.exponentialRampToValueAtTime(190, now + dur);
    filter.Q.value = 3.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.22 * vol, now + 0.14);
    env.gain.setValueAtTime(0.18 * vol, now + 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.55;

    osc1.connect(filter);
    osc2.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.06);
    osc2.stop(now + dur + 0.06);
  }

  private playFestivalDrum(now: number, vol: number): void {
    if (!this.ctx || !this.sfxGain) return;
    this.playTone(now, 118 * randomRange(0.97, 1.03), 56, 0.58, 0.34 * vol, 'sine', this.sfxGain);
    this.playTone(now, 182 * randomRange(0.96, 1.04), 96, 0.28, 0.16 * vol, 'triangle', this.sfxGain);
    this.playFilteredNoise(now, 0.065, 340, 0.9, 0.19 * vol, 'lowpass', this.sfxGain);
  }

  private playSingingBowl(now: number, vol: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const base = 329.63;
    const partials: Array<{ ratio: number; gain: number; decay: number }> = [
      { ratio: 1.0, gain: 0.2, decay: 3.6 },
      { ratio: 2.71, gain: 0.085, decay: 2.4 },
      { ratio: 4.92, gain: 0.04, decay: 1.5 },
    ];
    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * p.ratio, now);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.gain * vol, now + 0.085);
      env.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + p.decay + 0.08);
    }
  }

  private playBronzeBell(now: number, vol: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const base = 174.61;
    const partials: Array<{ ratio: number; gain: number; decay: number }> = [
      { ratio: 1.0, gain: 0.36, decay: 5.5 },
      { ratio: 2.0, gain: 0.18, decay: 4.2 },
      { ratio: 2.756, gain: 0.14, decay: 3.1 },
      { ratio: 3.0, gain: 0.09, decay: 2.8 },
      { ratio: 4.07, gain: 0.07, decay: 2.0 },
    ];
    this.playTone(now, 145, 58, 0.14, 0.25 * vol, 'sine', this.sfxGain);

    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * p.ratio, now);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.gain * vol, now + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + p.decay + 0.1);
    }
  }

  private playArpeggio(
    startTime: number,
    freqs: readonly number[],
    spacing: number,
    noteDur: number,
    peakGain: number,
    bus: GainNode | null,
  ): void {
    if (!bus) return;
    for (let i = 0; i < freqs.length; i++) {
      const t = startTime + i * spacing;
      this.playTone(t, freqs[i], freqs[i], noteDur, peakGain * (1 - i * 0.07), 'triangle', bus);
    }
  }

  private playTone(
    startTime: number,
    freqStart: number,
    freqEnd: number,
    dur: number,
    peakGain: number,
    type: OscillatorType,
    bus: GainNode | null,
  ): void {
    if (!this.ctx || !bus) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + dur);
    }
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), startTime + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(env);
    env.connect(bus);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.04);
  }

  private playFilteredNoise(
    startTime: number,
    dur: number,
    freq: number,
    q: number,
    peakGain: number,
    filterType: BiquadFilterType,
    bus: GainNode | null,
  ): void {
    if (!this.ctx || !this.noiseBuffer || !bus) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const offset = Math.random() * Math.max(0.2, this.noiseBuffer.duration - dur - 0.1);

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.value = q;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(bus);
    src.start(startTime, offset, dur + 0.03);
  }

  getAudioEnergy(): number {
    if (!this.analyser || !this.ctx || this.ctx.state !== 'running') return 0;
    this.analyser.getFloatTimeDomainData(this.analyserBuf);
    let sumSq = 0;
    for (let i = 0; i < this.analyserBuf.length; i++) {
      const s = this.analyserBuf[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / this.analyserBuf.length);
    return Math.min(1, rms);
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('pointerdown', this.boundUnlock);
    window.removeEventListener('keydown', this.boundUnlock);
    document.removeEventListener('visibilitychange', this.boundVisibility);

    for (const unsub of this.unsubs) unsub();
    this.unsubs.length = 0;

    for (const node of this.ambientNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.ambientNodes.length = 0;

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      void ctx.close().catch(() => {});
    }
  }
}
