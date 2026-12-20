import {
  computeSoundscapeMix,
  type SoundscapeMixProfile,
  type SoundscapeSceneState,
} from './soundscapeLogic';

interface ContinuousSoundscapeGraph {
  masterGain: GainNode;
  compressor: DynamicsCompressorNode;
  sources: AudioBufferSourceNode[];
  lfos: OscillatorNode[];
  bedFilter: BiquadFilterNode;
  bedGain: GainNode;
  windFilter: BiquadFilterNode;
  windGain: GainNode;
  windLfo: OscillatorNode;
  windFilterLfoGain: GainNode;
  foliageFilter: BiquadFilterNode;
  foliageGain: GainNode;
  rainHp: BiquadFilterNode;
  rainLp: BiquadFilterNode;
  rainSheetGain: GainNode;
  rainBodyFilter: BiquadFilterNode;
  rainBodyGain: GainNode;
  snowFilter: BiquadFilterNode;
  snowGain: GainNode;
  fogFilter: BiquadFilterNode;
  fogGain: GainNode;
  pondFilter: BiquadFilterNode;
  pondGain: GainNode;
  brownBuffer: AudioBuffer;
  whiteBuffer: AudioBuffer;
}

const DEFAULT_SCENE_STATE: SoundscapeSceneState = {
  weather: 'sunny',
  timeOfDay: 'day',
  windStrength: 0.7,
  rainIntensity: 0.9,
  snowIntensity: 0.9,
  snowDepth: 0,
  pondIceCoverage: 0,
  seasonalWarmth: 0.75,
  cameraAltitude: 5.5,
  pondDistance: 12,
  activeGustStrength: 0,
};

/**
 * Generates a seamless crossfaded stereo AudioBuffer for continuous ambient noise
 * with zero loop clicks.
 */
function createSeamlessNoiseBuffer(
  ctx: AudioContext,
  durationSec: number,
  kind: 'white' | 'pink' | 'brown',
): AudioBuffer {
  const length = Math.max(4096, Math.floor(ctx.sampleRate * durationSec));
  const fadeSamples = Math.min(Math.floor(ctx.sampleRate * 0.25), Math.floor(length / 4));
  const totalGen = length + fadeSamples;
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(totalGen);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let lastBrown = 0;

    for (let i = 0; i < totalGen; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'white') {
        raw[i] = white * 0.36;
      } else if (kind === 'pink') {
        // Paul Kellet 7-pole pink noise filter — silky & organic
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        b6 = white * 0.115926;
        raw[i] = pink * 0.09;
      } else {
        // Warm leaky brown noise with gentle containment
        lastBrown = (lastBrown + 0.022 * white) / 1.022;
        raw[i] = Math.max(-1, Math.min(1, lastBrown * 2.8));
      }
    }

    // Equal-power crossfade tail into head for click-free looping
    const out = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      out[i] = raw[i];
    }
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const headWeight = Math.sin(t * Math.PI * 0.5);
      const tailWeight = Math.cos(t * Math.PI * 0.5);
      out[i] = raw[i] * headWeight + raw[length + i] * tailWeight;
    }
  }

  return buffer;
}

/**
 * Zero-dependency Web Audio API procedural soundscape engine:
 * - Continuous multi-layered stereo white/pink/brown noise synced live to weather,
 *   day/night, seasons, snow/ice, wind gusts, and camera vantage.
 * - Sparse organic woodland accents (raindrops, distant songbirds, summer crickets, muffled thunder).
 * - Gentle storybook physics chimes and wind-gust swells.
 * Starts muted and unlocks cleanly only upon explicit user interaction.
 */
export class WoodlandAudio {
  private ctx: AudioContext | null = null;
  private graph: ContinuousSoundscapeGraph | null = null;
  private enabled = false;
  private volume = 0.72;
  private lastNoteTime = 0;
  private suspendTimer: number | null = null;

  private lastSceneState: SoundscapeSceneState = { ...DEFAULT_SCENE_STATE };
  private lastMix: SoundscapeMixProfile = computeSoundscapeMix(DEFAULT_SCENE_STATE);
  private mixSyncAccum = 0;
  private dropAccum = 0;
  private birdCooldown = 2.4;
  private cricketCooldown = 1.6;
  private thunderCooldown = 9.0;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }

    if (enabled) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.ensureGraph(ctx);
      this.applyMixToGraph(this.lastMix, 0.25);
      this.rampMasterGain(this.volume, 0.24);
    } else if (this.ctx && this.graph) {
      this.rampMasterGain(0, 0.14);
      const capturedCtx = this.ctx;
      this.suspendTimer = window.setTimeout(() => {
        this.suspendTimer = null;
        if (!this.enabled && capturedCtx.state === 'running') {
          capturedCtx.suspend().catch(() => {});
        }
      }, 520);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.enabled && this.ctx && this.graph) {
      this.rampMasterGain(this.volume, 0.08);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public getProfileLabel(): string {
    return this.lastMix.profileLabel;
  }

  /**
   * Synchronizes the continuous white-noise layers & sparse living accents with
   * the live 3D weather, season, time of day, wind, and camera position.
   */
  public updateScene(dt: number, sceneState: SoundscapeSceneState): SoundscapeMixProfile {
    this.lastSceneState = sceneState;
    const mix = computeSoundscapeMix(sceneState);
    this.lastMix = mix;

    if (!this.enabled || !this.ctx || !this.graph) {
      return mix;
    }

    const safeDt = Math.min(Math.max(dt, 0), 0.2);

    // Smoothly ramp continuous white-noise & filter parameters (~8Hz cadence)
    this.mixSyncAccum += safeDt;
    if (this.mixSyncAccum >= 0.12) {
      this.mixSyncAccum = 0;
      this.applyMixToGraph(mix, 0.28);
    }

    // Only emit subtle stochastic accents while AudioContext is actively running
    if (this.ctx.state !== 'running') {
      return mix;
    }

    // 1. Delicate raindrops on foliage & pond surface
    if (mix.rainDropRate > 0.1) {
      this.dropAccum += safeDt * mix.rainDropRate;
      const dropsToEmit = Math.min(2, Math.floor(this.dropAccum));
      if (dropsToEmit > 0) {
        this.dropAccum -= dropsToEmit;
        for (let i = 0; i < dropsToEmit; i++) {
          this.playRaindrop(mix.rainSheetGain, i * 0.04);
        }
      }
    } else {
      this.dropAccum = 0;
    }

    // 2. Distant warm daytime songbird chirps
    if (mix.birdRate > 0.01) {
      this.birdCooldown -= safeDt * (0.65 + mix.birdRate * 2.5);
      if (this.birdCooldown <= 0) {
        this.birdCooldown = 3.2 + Math.random() * 5.8;
        this.playDistantBird(mix.acousticDamping);
      }
    } else {
      this.birdCooldown = Math.max(this.birdCooldown, 1.5);
    }

    // 3. Soft warm-night valley cricket shimmer
    if (mix.cricketRate > 0.01) {
      this.cricketCooldown -= safeDt * (0.7 + mix.cricketRate * 1.8);
      if (this.cricketCooldown <= 0) {
        this.cricketCooldown = 1.4 + Math.random() * 2.8;
        this.playNightCricket(mix.cricketRate);
      }
    } else {
      this.cricketCooldown = Math.max(this.cricketCooldown, 1.2);
    }

    // 4. Occasional distant muffled storm thunder during heavy downpour
    if (mix.thunderRate > 0.01) {
      this.thunderCooldown -= safeDt * (0.6 + mix.thunderRate * 8.0);
      if (this.thunderCooldown <= 0) {
        this.thunderCooldown = 11.0 + Math.random() * 14.0;
        this.playDistantThunder();
      }
    } else {
      this.thunderCooldown = Math.max(this.thunderCooldown, 6.0);
    }

    return mix;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureGraph(ctx: AudioContext): ContinuousSoundscapeGraph {
    if (this.graph) return this.graph;

    const now = ctx.currentTime;
    const pinkBuffer = createSeamlessNoiseBuffer(ctx, 5.5, 'pink');
    const brownBuffer = createSeamlessNoiseBuffer(ctx, 6.0, 'brown');
    const whiteBuffer = createSeamlessNoiseBuffer(ctx, 4.5, 'white');

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, now);
    compressor.knee.setValueAtTime(18, now);
    compressor.ratio.setValueAtTime(4, now);
    compressor.attack.setValueAtTime(0.015, now);
    compressor.release.setValueAtTime(0.22, now);

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    const sources: AudioBufferSourceNode[] = [];
    const lfos: OscillatorNode[] = [];

    const makeLoop = (buf: AudioBuffer, offsetSec: number): AudioBufferSourceNode => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.start(now, offsetSec % buf.duration);
      sources.push(src);
      return src;
    };

    // 1. Valley Room-Tone Bed (Pink noise through warm lowpass)
    const bedSrc = makeLoop(pinkBuffer, 0.0);
    const bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.setValueAtTime(720, now);
    bedFilter.Q.setValueAtTime(0.6, now);
    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, now);
    bedSrc.connect(bedFilter);
    bedFilter.connect(bedGain);
    bedGain.connect(masterGain);

    // 2. Valley Wind (Pink noise through LFO-modulated bandpass)
    const windSrc = makeLoop(pinkBuffer, 1.9);
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(420, now);
    windFilter.Q.setValueAtTime(1.2, now);
    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.0001, now);

    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.setValueAtTime(0.16, now);
    const windFilterLfoGain = ctx.createGain();
    windFilterLfoGain.gain.setValueAtTime(85, now);
    windLfo.connect(windFilterLfoGain);
    windFilterLfoGain.connect(windFilter.frequency);
    windLfo.start(now);
    lfos.push(windLfo);

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);

    // 3. Canopy Foliage Rustle (Soft white noise through high-mid breathing bandpass)
    const foliageSrc = makeLoop(whiteBuffer, 0.7);
    const foliageFilter = ctx.createBiquadFilter();
    foliageFilter.type = 'bandpass';
    foliageFilter.frequency.setValueAtTime(2200, now);
    foliageFilter.Q.setValueAtTime(1.25, now);
    const foliageGain = ctx.createGain();
    foliageGain.gain.setValueAtTime(0.0001, now);

    const foliageLfo = ctx.createOscillator();
    foliageLfo.type = 'sine';
    foliageLfo.frequency.setValueAtTime(0.24, now);
    const foliageLfoGain = ctx.createGain();
    foliageLfoGain.gain.setValueAtTime(320, now);
    foliageLfo.connect(foliageLfoGain);
    foliageLfoGain.connect(foliageFilter.frequency);
    foliageLfo.start(now);
    lfos.push(foliageLfo);

    foliageSrc.connect(foliageFilter);
    foliageFilter.connect(foliageGain);
    foliageGain.connect(masterGain);

    // 4. Rain Layer: Crisp White-Noise Rain Curtain + Warm Brown-Noise Rain Body
    const rainSheetSrc = makeLoop(whiteBuffer, 2.3);
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.setValueAtTime(850, now);
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.setValueAtTime(5600, now);
    const rainSheetGain = ctx.createGain();
    rainSheetGain.gain.setValueAtTime(0.0001, now);
    rainSheetSrc.connect(rainHp);
    rainHp.connect(rainLp);
    rainLp.connect(rainSheetGain);
    rainSheetGain.connect(masterGain);

    const rainBodySrc = makeLoop(brownBuffer, 0.5);
    const rainBodyFilter = ctx.createBiquadFilter();
    rainBodyFilter.type = 'lowpass';
    rainBodyFilter.frequency.setValueAtTime(460, now);
    const rainBodyGain = ctx.createGain();
    rainBodyGain.gain.setValueAtTime(0.0001, now);
    rainBodySrc.connect(rainBodyFilter);
    rainBodyFilter.connect(rainBodyGain);
    rainBodyGain.connect(masterGain);

    // 5. Falling Snow / Crystalline Frost Drift
    const snowSrc = makeLoop(whiteBuffer, 3.1);
    const snowFilter = ctx.createBiquadFilter();
    snowFilter.type = 'bandpass';
    snowFilter.frequency.setValueAtTime(2400, now);
    snowFilter.Q.setValueAtTime(1.05, now);
    const snowGain = ctx.createGain();
    snowGain.gain.setValueAtTime(0.0001, now);
    snowSrc.connect(snowFilter);
    snowFilter.connect(snowGain);
    snowGain.connect(masterGain);

    // 6. Valley Mist / Fog Velvety Resonance
    const fogSrc = makeLoop(brownBuffer, 2.7);
    const fogFilter = ctx.createBiquadFilter();
    fogFilter.type = 'lowpass';
    fogFilter.frequency.setValueAtTime(300, now);
    const fogGain = ctx.createGain();
    fogGain.gain.setValueAtTime(0.0001, now);
    fogSrc.connect(fogFilter);
    fogFilter.connect(fogGain);
    fogGain.connect(masterGain);

    // 7. Meadow Pond Lapping (Undulating soft shoreline ripples)
    const pondSrc = makeLoop(pinkBuffer, 3.4);
    const pondFilter = ctx.createBiquadFilter();
    pondFilter.type = 'bandpass';
    pondFilter.frequency.setValueAtTime(860, now);
    pondFilter.Q.setValueAtTime(2.1, now);
    const pondGain = ctx.createGain();
    pondGain.gain.setValueAtTime(0.0001, now);

    const pondLfo = ctx.createOscillator();
    pondLfo.type = 'sine';
    pondLfo.frequency.setValueAtTime(0.21, now);
    const pondLfoGain = ctx.createGain();
    pondLfoGain.gain.setValueAtTime(140, now);
    pondLfo.connect(pondLfoGain);
    pondLfoGain.connect(pondFilter.frequency);
    pondLfo.start(now);
    lfos.push(pondLfo);

    pondSrc.connect(pondFilter);
    pondFilter.connect(pondGain);
    pondGain.connect(masterGain);

    this.graph = {
      masterGain,
      compressor,
      sources,
      lfos,
      bedFilter,
      bedGain,
      windFilter,
      windGain,
      windLfo,
      windFilterLfoGain,
      foliageFilter,
      foliageGain,
      rainHp,
      rainLp,
      rainSheetGain,
      rainBodyFilter,
      rainBodyGain,
      snowFilter,
      snowGain,
      fogFilter,
      fogGain,
      pondFilter,
      pondGain,
      brownBuffer,
      whiteBuffer,
    };

    return this.graph;
  }

  private rampMasterGain(target: number, tau: number): void {
    if (!this.ctx || !this.graph) return;
    const now = this.ctx.currentTime;
    this.graph.masterGain.gain.setTargetAtTime(Math.max(0.0001, target), now, tau);
  }

  private applyMixToGraph(mix: SoundscapeMixProfile, tau: number): void {
    if (!this.ctx || !this.graph) return;
    const now = this.ctx.currentTime;
    const g = this.graph;

    g.bedGain.gain.setTargetAtTime(mix.bedGain, now, tau);
    g.bedFilter.frequency.setTargetAtTime(mix.bedLowpassHz, now, tau);

    g.windGain.gain.setTargetAtTime(mix.windBaseGain, now, tau);
    g.windFilter.frequency.setTargetAtTime(mix.windFilterHz, now, tau);
    g.windFilter.Q.setTargetAtTime(mix.windQ, now, tau);
    g.windLfo.frequency.setTargetAtTime(mix.windModRateHz, now, tau);
    g.windFilterLfoGain.gain.setTargetAtTime(mix.windFilterHz * 0.22, now, tau);

    g.foliageGain.gain.setTargetAtTime(mix.foliageRustleGain, now, tau);
    g.foliageFilter.frequency.setTargetAtTime(mix.foliageFilterHz, now, tau);

    g.rainSheetGain.gain.setTargetAtTime(mix.rainSheetGain, now, tau);
    g.rainHp.frequency.setTargetAtTime(mix.rainHighpassHz, now, tau);
    g.rainLp.frequency.setTargetAtTime(mix.rainLowpassHz, now, tau);
    g.rainBodyGain.gain.setTargetAtTime(mix.rainBodyGain, now, tau);

    g.snowGain.gain.setTargetAtTime(mix.snowDriftGain, now, tau);
    g.snowFilter.frequency.setTargetAtTime(mix.snowFilterHz, now, tau);

    g.fogGain.gain.setTargetAtTime(mix.fogHumGain, now, tau);
    g.fogFilter.frequency.setTargetAtTime(mix.fogFilterHz, now, tau);

    g.pondGain.gain.setTargetAtTime(mix.pondLapGain, now, tau);
    g.pondFilter.frequency.setTargetAtTime(mix.pondFilterHz, now, tau);
  }

  private connectWithOptionalPan(ctx: AudioContext, node: AudioNode, pan: number): void {
    const dest = this.graph ? this.graph.masterGain : ctx.destination;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), ctx.currentTime);
      node.connect(panner);
      panner.connect(dest);
    } else {
      node.connect(dest);
    }
  }

  private playRaindrop(rainSheetGain: number, delaySec: number): void {
    if (!this.ctx || !this.graph) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delaySec;

    // Gentle resonant water droplet plip blended softly with the rain sheet
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const baseFreq = 900 + Math.random() * 1900;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, start);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.42, start + 0.032);

    const peak = Math.min(0.022, 0.006 + rainSheetGain * 0.045) * (0.6 + Math.random() * 0.6);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);

    osc.connect(gain);
    this.connectWithOptionalPan(ctx, gain, (Math.random() - 0.5) * 1.5);
    osc.start(start);
    osc.stop(start + 0.05);
  }

  private playDistantBird(acousticDamping: number): void {
    if (!this.ctx || !this.graph) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.4;
    const notes = Math.random() < 0.55 ? 2 : 3;
    const baseFreq = 2250 + Math.random() * 1150;
    const volScale = Math.max(0.45, 1 - acousticDamping * 0.85);

    for (let i = 0; i < notes; i++) {
      const t0 = now + i * (0.11 + Math.random() * 0.05);
      const dur = 0.075 + Math.random() * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const f0 = baseFreq * (i === 1 ? 1.16 : 1.0);
      const f1 = f0 * (Math.random() < 0.5 ? 1.18 : 0.88);
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur);

      const peak = (0.011 + Math.random() * 0.008) * volScale;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + dur * 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      this.connectWithOptionalPan(ctx, gain, pan);
      osc.start(t0);
      osc.stop(t0 + dur + 0.015);
    }
  }

  private playNightCricket(cricketRate: number): void {
    if (!this.ctx || !this.graph) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.45;
    const carrierHz = 4150 + Math.random() * 520;
    const pulses = 3 + Math.floor(Math.random() * 2);
    const peak = Math.min(0.016, 0.007 + cricketRate * 0.014);

    for (let i = 0; i < pulses; i++) {
      const t0 = now + i * 0.052;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(carrierHz, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.036);

      osc.connect(gain);
      this.connectWithOptionalPan(ctx, gain, pan);
      osc.start(t0);
      osc.stop(t0 + 0.042);
    }
  }

  private playDistantThunder(): void {
    if (!this.ctx || !this.graph) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.graph.brownBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(125, now);
    filter.frequency.exponentialRampToValueAtTime(58, now + 2.7);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 1.4);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.9);

    src.connect(filter);
    filter.connect(gain);
    this.connectWithOptionalPan(ctx, gain, (Math.random() - 0.5) * 0.9);
    src.start(now, Math.random() * 2.0);
    src.stop(now + 3.0);
  }

  /**
   * Soft pentatonic marimba/kalimba chime scaled to collision intensity.
   */
  public playBounce(intensity: number): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureGraph(ctx);

    const now = ctx.currentTime;
    if (now - this.lastNoteTime < 0.055) return;
    this.lastNoteTime = now;

    // Gentle G-major pentatonic frequencies
    const scale = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99];
    const freq = scale[Math.floor(Math.random() * scale.length)];

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.015, now + 0.14);

    const vol = Math.min(0.12, 0.025 + intensity * 0.085);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    this.connectWithOptionalPan(ctx, gain, (Math.random() - 0.5) * 0.5);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  /**
   * Soft filtered breeze whoosh when a wind gust sweeps through the valley.
   */
  public playWindGust(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const graph = this.ensureGraph(ctx);

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = graph.whiteBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseCutoff = this.lastSceneState.weather === 'snow' ? 310 : 380;
    filter.frequency.setValueAtTime(baseCutoff, now);
    filter.frequency.exponentialRampToValueAtTime(baseCutoff * 2.25, now + 0.26);
    filter.frequency.exponentialRampToValueAtTime(baseCutoff * 0.78, now + 0.72);
    filter.Q.value = 1.65;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.085, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.74);

    src.connect(filter);
    filter.connect(gain);
    this.connectWithOptionalPan(ctx, gain, (Math.random() - 0.5) * 0.7);
    src.start(now, Math.random() * 2.0);
    src.stop(now + 0.78);
  }

  /**
   * Rustling chord when shaking the lone oval tree.
   */
  public playTreeShake(): void {
    if (!this.enabled) return;
    this.playWindGust();
    this.playBounce(0.65);
  }

  /**
   * Cheerful two-syllable Eurasian tree sparrow chirp when clicking or startling a sparrow.
   */
  public playSparrowChirp(pitchScale = 1.0): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureGraph(ctx);

    const now = ctx.currentTime;
    const baseHz = (2750 + Math.random() * 480) * Math.max(0.85, Math.min(1.2, pitchScale));
    const pan = (Math.random() - 0.5) * 0.7;

    for (let i = 0; i < 2; i++) {
      const t0 = now + i * 0.105;
      const dur = 0.068;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const fStart = baseHz * (i === 0 ? 1.0 : 1.12);
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fStart * 1.24, t0 + dur * 0.42);
      osc.frequency.exponentialRampToValueAtTime(fStart * 0.86, t0 + dur);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.055, t0 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      this.connectWithOptionalPan(ctx, gain, pan);
      osc.start(t0);
      osc.stop(t0 + dur + 0.015);
    }
  }

  public dispose(): void {
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    if (this.graph) {
      for (const src of this.graph.sources) {
        try {
          src.stop();
        } catch {
          // already stopped
        }
      }
      for (const lfo of this.graph.lfos) {
        try {
          lfo.stop();
        } catch {
          // already stopped
        }
      }
      this.graph = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
