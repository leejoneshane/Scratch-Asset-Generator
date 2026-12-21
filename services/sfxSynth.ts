// Multi-Layer Procedural DSP Sound Effect Synthesizer (44.1kHz 16-bit Mono WAV)
// Supports oscillators, FM synthesis (bells/metal/glass), Karplus-Strong plucked strings,
// colored noise (white/pink/brown), stochastic crackle, time-varying biquad filters,
// LFO modulation, multi-burst rhythmic/granular repeats, overdrive, bitcrush, delay, and Schroeder reverb.

export type SfxSourceType =
  | 'sine'
  | 'triangle'
  | 'sawtooth'
  | 'square'
  | 'pulse'
  | 'fm'
  | 'pluck'
  | 'white_noise'
  | 'pink_noise'
  | 'brown_noise'
  | 'crackle';

export type PitchCurveType = 'linear' | 'exponential' | 'arch' | 'stepped';
export type FilterType = 'none' | 'lowpass' | 'highpass' | 'bandpass' | 'notch';
export type LfoTarget = 'none' | 'pitch' | 'amp' | 'filter';

export interface SfxLayer {
  name?: string;
  source: SfxSourceType;
  startTime: number;
  duration: number;
  gain: number;

  // Pitch / Frequency
  freqStart?: number;
  freqEnd?: number;
  freqMid?: number;
  pitchCurve?: PitchCurveType;
  notes?: number[];

  // Synthesis-specific parameters
  fmRatio?: number;
  fmIndex?: number;
  fmDecay?: number;
  pulseWidth?: number;
  pluckDamping?: number;
  crackleDensity?: number;

  // Amplitude Envelope
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;

  // Filter
  filterType?: FilterType;
  filterFreqStart?: number;
  filterFreqEnd?: number;
  filterQ?: number;

  // LFO Modulation
  lfoRate?: number;
  lfoTarget?: LfoTarget;
  lfoDepth?: number;

  // Rhythmic / Granular Repetition
  repeatCount?: number;
  repeatInterval?: number;
  repeatJitter?: number;
  repeatPitchStep?: number;
  repeatGainDecay?: number;
}

export interface SfxRecipe {
  summary: string;
  category: string;
  totalDuration: number;
  reverbMix?: number;
  reverbSize?: number;
  delayTime?: number;
  delayFeedback?: number;
  delayMix?: number;
  distortion?: number;
  bitcrush?: number;
  layers: SfxLayer[];
}

const SAMPLE_RATE = 44100;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

// Biquad Filter (Direct Form II Transposed)
class BiquadFilter {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z1 = 0;
  private z2 = 0;

  setParams(type: FilterType, freq: number, q: number, sampleRate: number) {
    if (type === 'none') {
      this.b0 = 1;
      this.b1 = 0;
      this.b2 = 0;
      this.a1 = 0;
      this.a2 = 0;
      return;
    }

    const safeFreq = clamp(freq, 30, sampleRate * 0.44);
    const safeQ = clamp(q, 0.5, 18);
    const w0 = (2 * Math.PI * safeFreq) / sampleRate;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * safeQ);

    let b0 = 1;
    let b1 = 0;
    let b2 = 0;
    let a0 = 1;
    let a1 = 0;
    let a2 = 0;

    if (type === 'lowpass') {
      b0 = (1 - cosW0) / 2;
      b1 = 1 - cosW0;
      b2 = (1 - cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
    } else if (type === 'highpass') {
      b0 = (1 + cosW0) / 2;
      b1 = -(1 + cosW0);
      b2 = (1 + cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
    } else if (type === 'bandpass') {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
    } else if (type === 'notch') {
      b0 = 1;
      b1 = -2 * cosW0;
      b2 = 1;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
    }

    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    // Stability guard against denormals/NaNs
    if (!Number.isFinite(y)) {
      this.z1 = 0;
      this.z2 = 0;
      return 0;
    }
    return y;
  }
}

// Compute ADSR envelope amplitude at local time t within burst of length dur
function computeEnvelope(
  t: number,
  dur: number,
  attack: number,
  decay: number,
  sustain: number,
  release: number
): number {
  if (dur <= 0) return 0;
  const a = clamp(attack, 0.0015, dur * 0.7);
  const r = clamp(release, 0.003, dur * 0.8);
  const d = clamp(decay, 0.001, Math.max(0.001, dur - a));
  const s = clamp(sustain, 0, 1);

  let env = 1;
  if (t < a) {
    // Smooth cosine attack
    env = 0.5 - 0.5 * Math.cos((Math.PI * t) / a);
  } else if (t < a + d) {
    const dt = (t - a) / d;
    env = 1 - (1 - s) * (1 - Math.pow(1 - dt, 1.8));
  } else {
    env = s;
  }

  // Apply release fade near end of burst
  const relStart = Math.max(0, dur - r);
  if (t > relStart) {
    const rt = clamp((t - relStart) / r, 0, 1);
    const relMult = 0.5 + 0.5 * Math.cos(Math.PI * rt);
    env *= relMult;
  }

  return clamp(env, 0, 1);
}

// Render one single burst of a layer into target mix buffer
function renderBurst(
  mix: Float32Array,
  layer: SfxLayer,
  burstStartSec: number,
  burstDurSec: number,
  pitchMult: number,
  gainMult: number
) {
  const startSample = Math.max(0, Math.floor(burstStartSec * SAMPLE_RATE));
  const burstSamples = Math.max(1, Math.floor(burstDurSec * SAMPLE_RATE));
  const endSample = Math.min(mix.length, startSample + burstSamples);
  if (startSample >= mix.length || endSample <= startSample) return;

  const actualSamples = endSample - startSample;
  const baseGain = clamp(layer.gain ?? 0.5, 0, 1.2) * gainMult;
  if (baseGain <= 0.0001) return;

  const f0 = clamp((layer.freqStart ?? 440) * pitchMult, 20, 18000);
  const f1 = clamp((layer.freqEnd ?? layer.freqStart ?? 440) * pitchMult, 20, 18000);
  const fMid =
    layer.freqMid !== undefined
      ? clamp(layer.freqMid * pitchMult, 20, 18000)
      : (f0 + f1) * 0.5;
  const pitchCurve: PitchCurveType = layer.pitchCurve ?? 'exponential';

  const notes =
    Array.isArray(layer.notes) && layer.notes.length > 0
      ? layer.notes.map((n) => clamp(n * pitchMult, 20, 18000))
      : null;

  const attack = layer.attack ?? 0.01;
  const decay = layer.decay ?? Math.min(0.15, burstDurSec * 0.4);
  const sustain = layer.sustain ?? 0.5;
  const release = layer.release ?? Math.min(0.12, burstDurSec * 0.4);

  // Synthesis params
  const fmRatio = clamp(layer.fmRatio ?? 2.0, 0.1, 16);
  const fmIndex = clamp(layer.fmIndex ?? 3.0, 0, 25);
  const fmDecay = clamp(layer.fmDecay ?? 2.0, 0, 12);
  const pulseWidth = clamp(layer.pulseWidth ?? 0.25, 0.05, 0.95);
  const pluckDamping = clamp(layer.pluckDamping ?? 0.992, 0.85, 0.9992);
  const crackleDensity = clamp(layer.crackleDensity ?? 60, 2, 500);

  // Filter setup
  const filterType: FilterType = layer.filterType ?? 'none';
  const filtF0 = clamp(layer.filterFreqStart ?? 2000, 30, SAMPLE_RATE * 0.44);
  const filtF1 = clamp(layer.filterFreqEnd ?? filtF0, 30, SAMPLE_RATE * 0.44);
  const filtQ = clamp(layer.filterQ ?? 1.2, 0.5, 18);
  const filter = new BiquadFilter();
  if (filterType !== 'none') {
    filter.setParams(filterType, filtF0, filtQ, SAMPLE_RATE);
  }

  // LFO setup
  const lfoTarget: LfoTarget = layer.lfoTarget ?? 'none';
  const lfoRate = clamp(layer.lfoRate ?? 6, 0.1, 80);
  const lfoDepth = clamp(layer.lfoDepth ?? 0.3, 0, 1);

  // Oscillator / noise internal states
  let phase = 0;
  let modPhase = 0;

  // Pink noise Voss-McCartney state
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  // Brown noise state
  let brownLast = 0;
  // Crackle impulse state
  let crackleVal = 0;
  const crackleProb = crackleDensity / SAMPLE_RATE;

  // Karplus-Strong plucked string ring buffer
  let ksBuf: Float32Array | null = null;
  let ksIdx = 0;
  let ksLen = 0;
  if (layer.source === 'pluck') {
    const initFreq = notes ? notes[0] : f0;
    ksLen = clamp(Math.round(SAMPLE_RATE / initFreq), 2, Math.floor(SAMPLE_RATE / 25));
    ksBuf = new Float32Array(ksLen);
    // Warm excitation: blend filtered noise + half-sine impulse
    let prev = 0;
    for (let k = 0; k < ksLen; k++) {
      const n = Math.random() * 2 - 1;
      prev = 0.65 * n + 0.35 * prev;
      const sineKick = Math.sin((2 * Math.PI * k) / ksLen) * 0.35;
      ksBuf[k] = clamp(prev * 0.8 + sineKick, -1, 1);
    }
  }

  let prevNoteIdx = 0;

  for (let i = 0; i < actualSamples; i++) {
    const t = i / SAMPLE_RATE;
    const progress = i / burstSamples; // 0 -> 1

    // LFO value in [-1, 1]
    const lfo = lfoTarget !== 'none' ? Math.sin(2 * Math.PI * lfoRate * t) : 0;

    // Frequency calculation
    let freq = f0;
    let noteEnv = 1;
    if (notes) {
      const notePos = progress * notes.length;
      const noteIdx = Math.min(notes.length - 1, Math.floor(notePos));
      const noteLocal = notePos - noteIdx;
      freq = notes[noteIdx];
      // Soft per-note micro envelope so arpeggios articulate cleanly
      const microA = Math.min(1, noteLocal / 0.06);
      const microR = noteLocal > 0.85 ? (1 - noteLocal) / 0.15 : 1;
      noteEnv = microA * microR;

      // Re-pluck string if note changed on pluck source
      if (layer.source === 'pluck' && noteIdx !== prevNoteIdx) {
        prevNoteIdx = noteIdx;
        ksLen = clamp(Math.round(SAMPLE_RATE / freq), 2, Math.floor(SAMPLE_RATE / 25));
        ksBuf = new Float32Array(ksLen);
        ksIdx = 0;
        for (let k = 0; k < ksLen; k++) {
          ksBuf[k] = (Math.random() * 2 - 1) * 0.85;
        }
      }
    } else if (pitchCurve === 'linear') {
      freq = f0 + (f1 - f0) * progress;
    } else if (pitchCurve === 'exponential') {
      freq = f0 * Math.pow(f1 / f0, progress);
    } else if (pitchCurve === 'arch') {
      const inv = 1 - progress;
      freq = inv * inv * f0 + 2 * inv * progress * fMid + progress * progress * f1;
    } else if (pitchCurve === 'stepped') {
      const steps = 6;
      const stepProg = Math.floor(progress * steps) / Math.max(1, steps - 1);
      freq = f0 * Math.pow(f1 / f0, clamp(stepProg, 0, 1));
    }

    if (lfoTarget === 'pitch') {
      freq *= 1 + lfo * lfoDepth * 0.45;
    }
    freq = clamp(freq, 20, 18000);

    // Generate raw source sample
    let raw = 0;
    switch (layer.source) {
      case 'sine': {
        phase += freq / SAMPLE_RATE;
        raw = Math.sin(2 * Math.PI * phase);
        break;
      }
      case 'triangle': {
        phase += freq / SAMPLE_RATE;
        const p = phase - Math.floor(phase);
        raw = 4 * Math.abs(p - 0.5) - 1;
        break;
      }
      case 'sawtooth': {
        phase += freq / SAMPLE_RATE;
        const p = phase - Math.floor(phase);
        raw = 2 * p - 1;
        break;
      }
      case 'square': {
        phase += freq / SAMPLE_RATE;
        const p = phase - Math.floor(phase);
        raw = p < 0.5 ? 0.8 : -0.8;
        break;
      }
      case 'pulse': {
        phase += freq / SAMPLE_RATE;
        const p = phase - Math.floor(phase);
        raw = p < pulseWidth ? 0.85 : -0.85;
        break;
      }
      case 'fm': {
        phase += freq / SAMPLE_RATE;
        modPhase += (freq * fmRatio) / SAMPLE_RATE;
        const dynIndex = fmIndex * Math.exp(-fmDecay * progress);
        raw = Math.sin(2 * Math.PI * phase + dynIndex * Math.sin(2 * Math.PI * modPhase));
        break;
      }
      case 'pluck': {
        if (ksBuf && ksLen >= 2) {
          const nextIdx = (ksIdx + 1) % ksLen;
          const out = ksBuf[ksIdx];
          ksBuf[ksIdx] = pluckDamping * 0.5 * (out + ksBuf[nextIdx]);
          ksIdx = nextIdx;
          raw = out;
        }
        break;
      }
      case 'white_noise': {
        raw = Math.random() * 2 - 1;
        break;
      }
      case 'pink_noise': {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        raw = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
        b6 = white * 0.115926;
        break;
      }
      case 'brown_noise': {
        const white = Math.random() * 2 - 1;
        brownLast = (brownLast + 0.025 * white) / 1.025;
        raw = clamp(brownLast * 4.2, -1, 1);
        break;
      }
      case 'crackle': {
        if (Math.random() < crackleProb) {
          crackleVal = (Math.random() * 2 - 1) * (0.4 + Math.random() * 0.6);
        } else {
          crackleVal *= 0.975;
        }
        raw = crackleVal;
        break;
      }
    }

    // Update biquad filter every 16 samples for smooth sweeps
    if (filterType !== 'none') {
      if ((i & 15) === 0) {
        let cutoff = filtF0 * Math.pow(filtF1 / filtF0, progress);
        if (lfoTarget === 'filter') {
          cutoff *= Math.pow(2, lfo * lfoDepth * 1.4);
        }
        filter.setParams(filterType, cutoff, filtQ, SAMPLE_RATE);
      }
      raw = filter.process(raw);
    }

    // Envelope & LFO Tremolo
    let env = computeEnvelope(t, burstDurSec, attack, decay, sustain, release) * noteEnv;
    if (lfoTarget === 'amp') {
      env *= 1 - lfoDepth * (0.5 - 0.5 * lfo);
    }

    mix[startSample + i] += raw * env * baseGain;
  }
}

// Schroeder Room/Cavern Reverb (4 damped comb filters + 2 allpass diffusers)
function applyReverb(buffer: Float32Array, mix: number, size: number) {
  const wetMix = clamp(mix, 0, 0.75);
  if (wetMix <= 0.01) return;

  const sz = clamp(size, 0.1, 1.0);
  const scale = 0.45 + sz * 1.15;
  const feedback = 0.68 + sz * 0.22; // up to 0.90 for large cavern
  const damp = 0.28 + (1 - sz) * 0.25;

  const combDelays = [1557, 1617, 1491, 1422].map((d) => Math.max(64, Math.round(d * scale)));
  const allpassDelays = [225, 556].map((d) => Math.max(32, Math.round(d * scale)));

  const combBufs = combDelays.map((len) => new Float32Array(len));
  const combIdx = new Int32Array(combDelays.length);
  const combFilterStore = new Float32Array(combDelays.length);

  const apBufs = allpassDelays.map((len) => new Float32Array(len));
  const apIdx = new Int32Array(allpassDelays.length);

  const dryMix = 1 - wetMix * 0.45;

  for (let i = 0; i < buffer.length; i++) {
    const input = buffer[i];
    let wet = 0;

    // 4 Parallel Damped Comb Filters
    for (let c = 0; c < combDelays.length; c++) {
      const buf = combBufs[c];
      const idx = combIdx[c];
      const delayed = buf[idx];
      combFilterStore[c] = delayed * (1 - damp) + combFilterStore[c] * damp;
      buf[idx] = input + combFilterStore[c] * feedback;
      combIdx[c] = (idx + 1) % buf.length;
      wet += delayed;
    }
    wet *= 0.28;

    // 2 Series Allpass Diffusers
    for (let a = 0; a < allpassDelays.length; a++) {
      const buf = apBufs[a];
      const idx = apIdx[a];
      const delayed = buf[idx];
      const out = -wet + delayed;
      buf[idx] = wet + delayed * 0.5;
      apIdx[a] = (idx + 1) % buf.length;
      wet = out;
    }

    buffer[i] = input * dryMix + wet * wetMix;
  }
}

// Feedback Delay / Echo
function applyDelay(buffer: Float32Array, delayTime: number, feedback: number, mix: number) {
  const wet = clamp(mix, 0, 0.65);
  if (wet <= 0.01) return;
  const delaySamples = clamp(Math.round(delayTime * SAMPLE_RATE), 400, Math.floor(SAMPLE_RATE * 0.6));
  const fb = clamp(feedback, 0, 0.72);
  const ring = new Float32Array(delaySamples);
  let idx = 0;

  for (let i = 0; i < buffer.length; i++) {
    const dry = buffer[i];
    const delayed = ring[idx];
    ring[idx] = dry + delayed * fb;
    idx = (idx + 1) % delaySamples;
    buffer[i] = dry + delayed * wet;
  }
}

// Soft-clipping overdrive saturation
function applyDistortion(buffer: Float32Array, amount: number) {
  const amt = clamp(amount, 0, 1);
  if (amt <= 0.01) return;
  const drive = 1 + amt * 9;
  const norm = Math.tanh(drive);
  for (let i = 0; i < buffer.length; i++) {
    buffer[i] = Math.tanh(buffer[i] * drive) / norm;
  }
}

// Optional retro lo-fi bitcrusher (3 to 10 bits)
function applyBitcrush(buffer: Float32Array, bits: number) {
  if (!bits || bits <= 0 || bits >= 12) return;
  const safeBits = clamp(Math.round(bits), 3, 10);
  const steps = Math.pow(2, safeBits - 1);
  const hold = safeBits <= 5 ? 4 : 2;
  let held = 0;
  for (let i = 0; i < buffer.length; i++) {
    if (i % hold === 0) {
      held = Math.round(buffer[i] * steps) / steps;
    }
    buffer[i] = held;
  }
}

// High-pass DC Blocker (~20Hz) + Peak Normalization + Soft Safety Limiter
function finalizeBuffer(buffer: Float32Array) {
  // 1. DC Blocker
  let x1 = 0;
  let y1 = 0;
  const R = 0.997;
  let peak = 0;
  for (let i = 0; i < buffer.length; i++) {
    const x = Number.isFinite(buffer[i]) ? buffer[i] : 0;
    const y = x - x1 + R * y1;
    x1 = x;
    y1 = y;
    buffer[i] = y;
    const abs = Math.abs(y);
    if (abs > peak) peak = abs;
  }

  // 2. Normalize to -1 dBFS (0.89) if audible
  if (peak > 0.0005) {
    const gain = 0.89 / peak;
    for (let i = 0; i < buffer.length; i++) {
      // Gentle tanh ceiling safety
      const v = buffer[i] * gain;
      buffer[i] = v > 0.95 || v < -0.95 ? Math.tanh(v) : v;
    }
  }

  // 3. Micro anti-click fade on first/last 2ms (88 samples)
  const edge = Math.min(88, Math.floor(buffer.length / 4));
  for (let i = 0; i < edge; i++) {
    const m = i / edge;
    buffer[i] *= m;
    buffer[buffer.length - 1 - i] *= m;
  }
}

// Encode Float32Array [-1, 1] into a standard 16-bit Mono RIFF WAV Buffer
function encodeWav(samples: Float32Array, sampleRate: number): Buffer {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const fileLength = 44 + dataSize;
  const buffer = Buffer.alloc(fileLength);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(fileLength - 8, 4);
  buffer.write('WAVE', 8);

  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);

  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = clamp(samples[i], -1, 1);
    const intSample = Math.round(s < 0 ? s * 32768 : s * 32767);
    buffer.writeInt16LE(clamp(intSample, -32768, 32767), offset);
    offset += 2;
  }

  return buffer;
}

export function synthesizeSfxWav(recipe: SfxRecipe, requestedDuration?: number): Buffer {
  const totalSec = clamp(requestedDuration || recipe.totalDuration || 1.0, 0.1, 10.0);
  const totalSamples = Math.max(Math.floor(SAMPLE_RATE * 0.1), Math.floor(SAMPLE_RATE * totalSec));
  const mix = new Float32Array(totalSamples);

  const layers = Array.isArray(recipe.layers) ? recipe.layers.slice(0, 8) : [];

  for (const layer of layers) {
    const repeatCount = clamp(Math.round(layer.repeatCount ?? 1), 1, 24);
    const repeatInterval = clamp(
      layer.repeatInterval ?? (repeatCount > 1 ? Math.max(0.03, (totalSec * 0.8) / repeatCount) : 0),
      0.015,
      4.0
    );
    const repeatJitter = clamp(layer.repeatJitter ?? 0, 0, 1);
    const repeatPitchStep = clamp(layer.repeatPitchStep ?? 1.0, 0.5, 2.0);
    const repeatGainDecay = clamp(layer.repeatGainDecay ?? 1.0, 0.35, 1.15);

    const baseStart = clamp(layer.startTime ?? 0, 0, Math.max(0, totalSec - 0.02));
    const baseDur = clamp(layer.duration ?? Math.max(0.05, totalSec - baseStart), 0.015, totalSec);

    for (let r = 0; r < repeatCount; r++) {
      const jitterTime =
        r === 0 ? 0 : (Math.random() * 2 - 1) * repeatInterval * 0.32 * repeatJitter;
      const startSec = Math.max(0, baseStart + r * repeatInterval + jitterTime);
      if (startSec >= totalSec) break;

      const jitterPitch = 1 + (Math.random() * 2 - 1) * 0.22 * repeatJitter;
      const pitchMult = Math.pow(repeatPitchStep, r) * jitterPitch;

      const jitterGain = 1 + (Math.random() * 2 - 1) * 0.18 * repeatJitter;
      const gainMult = Math.pow(repeatGainDecay, r) * jitterGain;

      const burstDur = Math.min(baseDur, totalSec - startSec);
      renderBurst(mix, layer, startSec, burstDur, pitchMult, gainMult);
    }
  }

  // Master FX Chain
  if (recipe.distortion && recipe.distortion > 0.01) {
    applyDistortion(mix, recipe.distortion);
  }
  if (recipe.bitcrush && recipe.bitcrush > 0) {
    applyBitcrush(mix, recipe.bitcrush);
  }
  if (recipe.delayMix && recipe.delayMix > 0.01 && recipe.delayTime) {
    applyDelay(mix, recipe.delayTime, recipe.delayFeedback ?? 0.3, recipe.delayMix);
  }
  if (recipe.reverbMix && recipe.reverbMix > 0.01) {
    applyReverb(mix, recipe.reverbMix, recipe.reverbSize ?? 0.45);
  }

  finalizeBuffer(mix);
  return encodeWav(mix, SAMPLE_RATE);
}
