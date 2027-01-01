import type { GameStateStore } from '../state/GameState';
import type { AudioCueName, AudioSettings, SurfaceType, Vec3 } from '../types';
import { WATERFALL_SPEC, getRiverDistance, getRiverWidth } from '../world/TerrainHeight';

// Vietnamese / East-Asian major pentatonic (D ngũ cung: D, E, F#, A, B)
const PENTATONIC_HZ = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0, // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0, // A5
] as const;

const DUCK_LINEAR_GAIN = Math.pow(10, -10 / 20); // ~ -10 dB under dialogue

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Perceptual slider mapping: square 0..1 slider before applying linear gain, mute at 0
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
  private cricketGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];

  private currentSettings: AudioSettings;
  private unlocked = false;
  private disposed = false;
  private dialogueDucking = false;

  // Generative music scheduler state
  private nextPhraseTimer = 2.4;
  private cricketPulseTimer = 0;
  private lastNoteIdx = 2;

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

    // Auto-unlock cleanly on first user gesture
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
    );
  }

  isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null && this.ctx.state === 'running';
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

    // Post-master AnalyserNode for automated audio energy verification
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyserBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

    // Subtle pastoral echo send on Music bus (gives đàn tranh & sáo trúc airy valley depth)
    this.musicEchoSend = ctx.createGain();
    this.musicEchoSend.gain.value = 0.28;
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

    // Wire buses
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
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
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

    // 2. River water murmur (volume modulated by player distance to river)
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

    // 3. Waterfall ambient murmur (soft filtered roar + mist shimmer fading in near Thác Bạc)
    const wfSrc = ctx.createBufferSource();
    wfSrc.buffer = this.noiseBuffer;
    wfSrc.loop = true;
    wfSrc.playbackRate.value = 1.07; // Avoid phase correlation with river bed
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

    // 4. Dusk/night soft crickets bed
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

    if (!this.ctx || !this.masterGain || !this.musicGain || !this.ambienceGain || !this.sfxGain || !this.uiGain) {
      return;
    }

    const now = this.ctx.currentTime;
    const masterVal = this.currentSettings.muted ? 0 : sliderToGain(this.currentSettings.master);
    const tau = 0.02;

    this.masterGain.gain.setTargetAtTime(masterVal, now, tau);
    this.musicGain.gain.setTargetAtTime(sliderToGain(this.currentSettings.music) * 0.55, now, tau);
    this.ambienceGain.gain.setTargetAtTime(sliderToGain(this.currentSettings.ambience) * 0.65, now, tau);
    this.sfxGain.gain.setTargetAtTime(sliderToGain(this.currentSettings.sfx) * 0.85, now, tau);
    this.uiGain.gain.setTargetAtTime(sliderToGain(this.currentSettings.ui) * 0.72, now, tau);
  }

  setDialogueDucking(active: boolean): void {
    this.dialogueDucking = active;
    if (!this.ctx || !this.musicDuckGain) return;
    const now = this.ctx.currentTime;
    // Dip ~-10 dB over ~0.25s on open; gently release over ~0.45s on close
    const target = active ? DUCK_LINEAR_GAIN : 1.0;
    const timeConstant = active ? 0.08 : 0.15;
    this.musicDuckGain.gain.setTargetAtTime(target, now, timeConstant);
  }

  update(dt: number, playerPos: Vec3, nightFactor: number): void {
    if (this.disposed || !this.ctx || this.ctx.state !== 'running') return;
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    const now = this.ctx.currentTime;
    const nf = clamp01(nightFactor);

    // Update dynamic ambience: river murmur grows louder near riverbank
    if (this.riverGain) {
      const dist = getRiverDistance(playerPos.x, playerPos.z);
      const halfW = getRiverWidth(playerPos.z) * 0.5;
      const bankDist = Math.max(0, dist - halfW);
      const riverProx = Math.max(0, 1 - bankDist / 34);
      const targetRiver = 0.015 + riverProx * riverProx * 0.24;
      this.riverGain.gain.setTargetAtTime(targetRiver, now, 0.25);
    }

    if (this.waterfallGain) {
      const distWf = Math.hypot(
        playerPos.x - WATERFALL_SPEC.poolCenter.x,
        playerPos.z - WATERFALL_SPEC.poolCenter.z,
      );
      const wfEdgeDist = Math.max(0, distWf - WATERFALL_SPEC.poolRadius * 0.5);
      const wfProx = Math.max(0, 1 - wfEdgeDist / 56);
      const targetWf = wfProx * wfProx * 0.34;
      this.waterfallGain.gain.setTargetAtTime(targetWf, now, 0.25);
    }

    if (this.breezeGain) {
      // Gentle breeze softens slightly at night
      const targetBreeze = 0.16 - nf * 0.045;
      this.breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.4);
    }

    if (this.cricketGain) {
      const nightBed = nf > 0.35 ? Math.min(1, (nf - 0.35) / 0.45) : 0;
      if (nightBed > 0.01) {
        this.cricketPulseTimer += clampedDt * 2.9;
        // Soft rhythmic cricket chirping pulses
        const wave = Math.sin(this.cricketPulseTimer * Math.PI * 2);
        const burst = Math.sin(this.cricketPulseTimer * 0.42);
        const chirp = wave > 0.3 && burst > -0.1 ? 1.0 : 0.08;
        this.cricketGain.gain.setTargetAtTime(nightBed * chirp * 0.022, now, 0.02);
      } else {
        this.cricketGain.gain.setTargetAtTime(0, now, 0.25);
      }
    }

    // Generative pentatonic pastoral soundtrack (spaced calm phrases with generous silence)
    this.nextPhraseTimer -= clampedDt;
    if (this.nextPhraseTimer <= 0) {
      this.scheduleAmbientPhrase(nf);
      this.nextPhraseTimer = nf > 0.5 ? randomRange(6.5, 11.5) : randomRange(4.8, 9.2);
    }
  }

  private scheduleAmbientPhrase(nightFactor: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const roll = Math.random();

    if (roll < 0.68) {
      // Plucked đàn tranh zither phrase (2..4 calm notes)
      const count = 2 + Math.floor(Math.random() * 3);
      let cursor = now + 0.05;
      for (let i = 0; i < count; i++) {
        const step = Math.floor(randomRange(-2, 3));
        this.lastNoteIdx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, this.lastNoteIdx + step));
        const freq = PENTATONIC_HZ[this.lastNoteIdx] * (nightFactor > 0.6 ? 0.5 : 1.0);
        this.playZitherNote(freq, cursor, randomRange(1.8, 2.9), randomRange(0.16, 0.24));
        cursor += randomRange(0.45, 0.95);
      }
    } else {
      // Airy bamboo flute (sáo trúc) lyrical pair
      const idxA = Math.floor(randomRange(2, 7));
      const idxB = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, idxA + (Math.random() < 0.5 ? -1 : 1)));
      this.playFluteNote(PENTATONIC_HZ[idxA], now + 0.08, randomRange(2.1, 3.0), 0.12);
      if (Math.random() < 0.72) {
        this.playFluteNote(PENTATONIC_HZ[idxB], now + randomRange(1.9, 2.6), randomRange(2.0, 2.8), 0.1);
      }
    }
  }

  private playZitherNote(freq: number, startTime: number, dur: number, peakGain: number): void {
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
    filter.frequency.setValueAtTime(Math.min(2800, freq * 5.2), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(520, freq * 1.4), startTime + dur * 0.75);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    const h2Gain = ctx.createGain();
    h2Gain.gain.value = 0.25;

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

  private playFluteNote(freq: number, startTime: number, dur: number, peakGain: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.992, startTime);
    osc.frequency.linearRampToValueAtTime(freq, startTime + 0.14);

    // Subtle lyrical vibrato
    const vib = ctx.createOscillator();
    vib.frequency.value = 4.9;
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(0, startTime);
    vibGain.gain.linearRampToValueAtTime(freq * 0.0085, startTime + 0.55);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(2400, freq * 3.1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.28);
    env.gain.setValueAtTime(peakGain * 0.88, startTime + dur * 0.6);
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
    const resolvedCue: AudioCueName = surface && cue.startsWith('footstep_')
      ? mapSurfaceToCue(surface)
      : cue;

    const now = this.ctx.currentTime;
    const vol = clamp01(volumeScale);

    switch (resolvedCue) {
      case 'footstep_grass':
        this.playFilteredNoise(now, 0.09, 680 * randomRange(0.88, 1.16), 0.7, 0.14 * vol, 'bandpass', this.sfxGain);
        break;
      case 'footstep_stone':
        this.playTone(now, 240 * randomRange(0.9, 1.14), 110, 0.055, 0.12 * vol, 'triangle', this.sfxGain);
        this.playFilteredNoise(now, 0.045, 2200 * randomRange(0.9, 1.15), 1.4, 0.09 * vol, 'highpass', this.sfxGain);
        break;
      case 'footstep_dirt':
        this.playFilteredNoise(now, 0.085, 420 * randomRange(0.88, 1.16), 0.9, 0.16 * vol, 'bandpass', this.sfxGain);
        break;
      case 'footstep_wood':
        this.playTone(now, 165 * randomRange(0.92, 1.1), 78, 0.095, 0.18 * vol, 'sine', this.sfxGain);
        this.playFilteredNoise(now, 0.05, 920 * randomRange(0.9, 1.1), 1.2, 0.08 * vol, 'bandpass', this.sfxGain);
        break;
      case 'footstep_water':
        this.playFilteredNoise(now, 0.19, 1150 * randomRange(0.85, 1.2), 1.1, 0.17 * vol, 'bandpass', this.sfxGain);
        this.playTone(now, 520 * randomRange(0.9, 1.15), 320, 0.09, 0.05 * vol, 'sine', this.sfxGain);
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
    }
  }

  private playFestivalDrum(now: number, vol: number): void {
    if (!this.ctx || !this.sfxGain) return;
    // Deep warm resonant body (Trống hội Chợ Phiên)
    this.playTone(now, 118 * randomRange(0.97, 1.03), 56, 0.58, 0.34 * vol, 'sine', this.sfxGain);
    this.playTone(now, 182 * randomRange(0.96, 1.04), 96, 0.28, 0.16 * vol, 'triangle', this.sfxGain);
    // Soft leather mallet attack
    this.playFilteredNoise(now, 0.065, 340, 0.9, 0.19 * vol, 'lowpass', this.sfxGain);
  }

  private playSingingBowl(now: number, vol: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const base = 329.63; // E4 serene meditation bowl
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
    const base = 174.61; // Deep warm temple bell fundamental
    const partials: Array<{ ratio: number; gain: number; decay: number }> = [
      { ratio: 1.0, gain: 0.36, decay: 5.5 },
      { ratio: 2.0, gain: 0.18, decay: 4.2 },
      { ratio: 2.756, gain: 0.14, decay: 3.1 },
      { ratio: 3.0, gain: 0.09, decay: 2.8 },
      { ratio: 4.07, gain: 0.07, decay: 2.0 },
    ];
    // Wooden striker thud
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
