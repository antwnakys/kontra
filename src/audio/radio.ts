/** Notes are MIDI numbers; null is a pause. */
interface Station {
  bpm: number;
  /** Steps per bar; one step is half a beat. */
  steps: number;
  bass: (number | null)[];
  /** Notes the melody may use, low to high. */
  scale: number[];
  lead: { type: OscillatorType; level: number; chance: number; length: number; double: boolean };
  drums: { kick: number[]; snare: number[]; hat: number[] };
}

/**
 * Three stations that write their own music while they play. All rhythms and
 * scales are common property; every melody is made up on the spot.
 */
export const STATIONS: Station[] = [
  {
    // Slow nine-beat rhythm with a plucked, bouzouki-like double string.
    bpm: 66, steps: 18,
    bass: [38, null, null, null, 38, null, 45, null, 38, null, null, null, 43, null, 45, null, 37, null],
    scale: [62, 63, 66, 67, 69, 70, 73, 74, 75, 78],
    lead: { type: 'triangle', level: 0.32, chance: 0.62, length: 0.32, double: true },
    drums: { kick: [0, 8], snare: [4, 12, 16], hat: [2, 6, 10, 14] },
  },
  {
    // Driving four-to-the-floor.
    bpm: 132, steps: 16,
    bass: [33, null, 33, 33, null, 33, 36, null, 33, null, 33, 33, null, 40, 38, null],
    scale: [57, 60, 62, 64, 67, 69, 72],
    lead: { type: 'sawtooth', level: 0.1, chance: 0.42, length: 0.13, double: false },
    drums: { kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14] },
  },
  {
    // Late-night and lazy.
    bpm: 78, steps: 16,
    bass: [41, null, null, 41, null, null, 48, null, 39, null, null, 39, null, null, 46, null],
    scale: [65, 68, 70, 72, 75, 77, 80],
    lead: { type: 'sine', level: 0.24, chance: 0.36, length: 0.55, double: false },
    drums: { kick: [0, 7, 8], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
  },
];

const LOOK_AHEAD = 0.25;

export class Radio {
  private readonly output: GainNode;
  private readonly boost: BiquadFilterNode;
  private readonly noise: AudioBuffer;
  private station: Station | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private step = 0;
  private nextTime = 0;
  private note = 3;

  constructor(private readonly context: AudioContext, master: AudioNode) {
    this.output = context.createGain();
    this.output.gain.value = 0.3;
    this.boost = context.createBiquadFilter();
    this.boost.type = 'lowshelf';
    this.boost.frequency.value = 130;
    this.boost.connect(this.output).connect(master);
    this.noise = context.createBuffer(1, context.sampleRate / 4, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  /** 0 = off, then 1 to the number of stations. */
  play(number: number): void {
    clearInterval(this.timer);
    this.station = STATIONS[number - 1] ?? null;
    if (!this.station) return;
    this.step = 0;
    this.nextTime = this.context.currentTime + 0.1;
    // Notes are planned a little ahead, so that a slow frame never makes the music stumble.
    this.timer = setInterval(() => this.schedule(), 80);
  }

  update(soundSystem: number, inside: boolean): void {
    const now = this.context.currentTime;
    this.output.gain.setTargetAtTime((0.2 + soundSystem * 0.08) * (inside ? 1.35 : 0.8), now, 0.1);
    this.boost.gain.setTargetAtTime(soundSystem * 3.5, now, 0.1);
  }

  private schedule(): void {
    const { station, context } = this;
    if (!station || context.state !== 'running') return;
    // After a pause, do not play everything that was missed.
    this.nextTime = Math.max(this.nextTime, context.currentTime);
    while (this.nextTime < context.currentTime + LOOK_AHEAD) {
      this.playStep(station, this.step, this.nextTime);
      this.step = (this.step + 1) % station.steps;
      this.nextTime += 60 / station.bpm / 2;
    }
  }

  private playStep({ bass, scale, lead, drums }: Station, step: number, time: number): void {
    const low = bass[step];
    if (low != null) this.tone('sawtooth', low, time, 0.24, 0.3, 420);
    if (Math.random() < lead.chance) {
      // Mostly small steps up and down the scale, as melodies do.
      const move = Math.round((Math.random() - 0.5) * 4);
      this.note = Math.min(Math.max(this.note + move, 0), scale.length - 1);
      const pitch = scale[this.note]!;
      this.tone(lead.type, pitch, time, lead.length, lead.level, 3200);
      if (lead.double) this.tone(lead.type, pitch + 12.08, time + 0.012, lead.length * 0.8, lead.level * 0.45, 4200);
    }
    if (drums.kick.includes(step)) this.kick(time);
    if (drums.snare.includes(step)) this.hit(time, 1700, 0.13, 0.28);
    if (drums.hat.includes(step)) this.hit(time, 8000, 0.04, 0.12);
  }

  private tone(type: OscillatorType, note: number, time: number, length: number, level: number, brightness: number): void {
    const { context } = this;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = 440 * 2 ** ((note - 69) / 12);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = brightness;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(level, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    oscillator.connect(filter).connect(gain).connect(this.boost);
    oscillator.start(time);
    oscillator.stop(time + length + 0.05);
  }

  private kick(time: number): void {
    const { context } = this;
    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(130, time);
    oscillator.frequency.exponentialRampToValueAtTime(42, time + 0.11);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.7, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    oscillator.connect(gain).connect(this.boost);
    oscillator.start(time);
    oscillator.stop(time + 0.26);
  }

  private hit(time: number, frequency: number, length: number, level: number): void {
    const { context } = this;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const filter = context.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + length);
    source.connect(filter).connect(gain).connect(this.boost);
    source.start(time);
    source.stop(time + length + 0.02);
  }
}
