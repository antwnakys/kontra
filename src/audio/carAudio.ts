import { Gearbox } from './gearbox';

const VOLUME = 0.55;

export interface CarSoundState {
  speed: number;
  throttle: number;
  /** 0..1, how hard the tyres are sliding. */
  skid: number;
  nitro: boolean;
  /** Distance to the closest police siren in metres, or null. */
  siren: number | null;
}

interface Voices {
  context: AudioContext;
  master: GainNode;
  noise: AudioBuffer;
  engineOscillators: { node: OscillatorNode; ratio: number }[];
  engineFilter: BiquadFilterNode;
  engineGain: GainNode;
  screechFilter: BiquadFilterNode;
  screechGain: GainNode;
  nitroFilter: BiquadFilterNode;
  nitroGain: GainNode;
  sirenTone: OscillatorNode;
  sirenGain: GainNode;
}

/** All car sounds, generated live. There are no sound files. */
export class CarAudio {
  private readonly gearbox = new Gearbox();
  private voices: Voices | null = null;

  constructor(target: Window, private muted: boolean) {
    // Browsers only allow sound after the player has pressed something.
    const start = () => {
      this.voices ??= createVoices(this.muted ? 0 : VOLUME);
      if (!document.hidden) void this.voices.context.resume();
    };
    target.addEventListener('keydown', start);
    target.addEventListener('pointerdown', start);
    // The game pauses in a hidden tab, so the engine must go quiet too.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.voices?.context.suspend();
      else void this.voices?.context.resume();
    });
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.voices) glide(this.voices, this.voices.master.gain, this.muted ? 0 : VOLUME);
    return this.muted;
  }

  /** A bang; strength from 0 to 1. */
  crash(strength: number): void {
    const { voices } = this;
    if (!voices || strength <= 0) return;
    const { context, noise, master } = voices;
    const now = context.currentTime;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900 + strength * 3500, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.35);
    const gain = context.createGain();
    gain.gain.setValueAtTime(strength * 0.9, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25 + strength * 0.4);
    const source = context.createBufferSource();
    source.buffer = noise;
    source.connect(filter).connect(gain).connect(master);
    source.start(now, Math.random());
    source.stop(now + 0.8);
  }

  update({ speed, throttle, skid, nitro, siren }: CarSoundState, dt: number): void {
    this.gearbox.update(speed, throttle, skid, dt);
    const { voices } = this;
    if (!voices) return;
    const { rpm, revs } = this.gearbox;

    // A six-cylinder engine fires three times per turn.
    const firing = (rpm / 60) * 3;
    for (const { node, ratio } of voices.engineOscillators) {
      glide(voices, node.frequency, firing * ratio, 0.02);
    }
    glide(voices, voices.engineFilter.frequency, 260 + revs * 1300 + throttle * 1100);
    glide(voices, voices.engineGain.gain, 0.1 + throttle * 0.14 + revs * 0.05);

    const screech = Math.max(0, skid - 0.25) / 0.75;
    glide(voices, voices.screechGain.gain, screech * Math.min(speed / 10, 1) * 0.32);
    glide(voices, voices.screechFilter.frequency, 850 + speed * 14 + screech * 250);

    glide(voices, voices.nitroGain.gain, nitro ? 0.3 : 0, nitro ? 0.05 : 0.15);
    glide(voices, voices.nitroFilter.frequency, nitro ? 2600 : 700, 0.25);

    // A slow rising and falling wail.
    const wail = 0.5 + 0.5 * Math.sin(voices.context.currentTime * 2.4);
    glide(voices, voices.sirenTone.frequency, 620 + wail * 640);
    glide(voices, voices.sirenGain.gain, siren === null ? 0 : 0.11 / (1 + (siren / 28) ** 2), 0.12);
  }
}

function createVoices(volume: number): Voices {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = volume;
  const limiter = context.createDynamicsCompressor();
  master.connect(limiter).connect(context.destination);

  const engineGain = context.createGain();
  engineGain.gain.value = 0;
  const engineFilter = context.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.Q.value = 1.2;
  const grit = context.createWaveShaper();
  grit.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.2));
  grit.connect(engineFilter).connect(engineGain).connect(master);
  // The half-speed voice gives the uneven rumble, the detuned one adds width.
  const engineOscillators = (
    [['sawtooth', 1, 0.45], ['square', 0.5, 0.3], ['sawtooth', 1.007, 0.25], ['triangle', 2, 0.2]] as const
  ).map(([type, ratio, level]) => {
    const node = context.createOscillator();
    node.type = type;
    const gain = context.createGain();
    gain.gain.value = level;
    node.connect(gain).connect(grit);
    node.start();
    return { node, ratio };
  });

  const noise = createNoise(context);
  const hiss = context.createBufferSource();
  hiss.buffer = noise;
  hiss.loop = true;
  hiss.start();
  const createNoiseVoice = (type: BiquadFilterType, q: number) => {
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.value = 0;
    hiss.connect(filter).connect(gain).connect(master);
    return { filter, gain };
  };
  const screech = createNoiseVoice('bandpass', 9);
  const nitro = createNoiseVoice('bandpass', 0.8);
  const sirenTone = context.createOscillator();
  sirenTone.type = 'square';
  const sirenFilter = context.createBiquadFilter();
  sirenFilter.type = 'lowpass';
  sirenFilter.frequency.value = 1700;
  const sirenGain = context.createGain();
  sirenGain.gain.value = 0;
  sirenTone.connect(sirenFilter).connect(sirenGain).connect(master);
  sirenTone.start();
  return {
    context, master, sirenTone, sirenGain, noise, engineOscillators, engineFilter, engineGain,
    screechFilter: screech.filter, screechGain: screech.gain,
    nitroFilter: nitro.filter, nitroGain: nitro.gain,
  };
}

function createNoise(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
}

/** Sudden jumps in sound values click, so always slide to the new value. */
function glide({ context }: Voices, param: AudioParam, value: number, time = 0.04): void {
  param.setTargetAtTime(value, context.currentTime, time);
}
