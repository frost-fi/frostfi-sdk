// YetiFM: a lofi loop made in the browser with Web Audio. No files to load, nothing to license.
// Four jazzy seventh chords at 72 bpm with swung hats, a soft kick and snare, a round bass, vinyl crackle and tape wobble.

const BPM = 72;
const BEAT = 60 / BPM;
const SWING = 0.6;

// Each bar: chord tones in MIDI, and the bass root.
const BARS = [
  { chord: [53, 57, 60, 64, 67], root: 41 }, // Fmaj9
  { chord: [52, 55, 59, 62, 66], root: 40 }, // Em9
  { chord: [50, 53, 57, 60, 64], root: 38 }, // Dm9
  { chord: [48, 52, 55, 59, 62], root: 36 }, // Cmaj9
];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class LofiRadio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private tone?: BiquadFilterNode;
  private noise?: AudioBuffer;
  private wobble?: OscillatorNode;
  private wobbleDepth?: GainNode;
  private crackle?: AudioBufferSourceNode;
  private timer?: ReturnType<typeof setInterval>;
  private nextTime = 0;
  private step = 0; // eighth notes since start
  analyser?: AnalyserNode;
  playing = false;
  private volume = 0.6;

  async start() {
    if (this.playing) return;
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    await ctx.resume();
    this.master!.gain.cancelScheduledValues(ctx.currentTime);
    this.master!.gain.setTargetAtTime(this.volume * 0.5, ctx.currentTime, 0.4);
    this.nextTime = ctx.currentTime + 0.1;
    this.step = 0;
    this.playing = true;
    this.timer = setInterval(() => this.schedule(), 25);
  }

  stop() {
    if (!this.playing || !this.ctx) return;
    this.playing = false;
    clearInterval(this.timer);
    const ctx = this.ctx;
    this.master!.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    setTimeout(() => !this.playing && void ctx.suspend(), 1200);
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.ctx && this.playing) this.master!.gain.setTargetAtTime(v * 0.5, this.ctx.currentTime, 0.1);
  }

  dispose() {
    this.stop();
    void this.ctx?.close();
    this.ctx = undefined;
  }

  private build() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 2600;
    this.tone.Q.value = 0.4;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 64;
    this.analyser.smoothingTimeConstant = 0.82;
    this.tone.connect(this.master).connect(this.analyser).connect(ctx.destination);

    // White noise, shared by the drums.
    const length = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    // Vinyl: a quiet hiss with sparse pops, looped.
    const vinyl = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const v = vinyl.getChannelData(0);
    for (let i = 0; i < v.length; i++) {
      v[i] = (Math.random() * 2 - 1) * 0.012;
      if (Math.random() < 0.00012) {
        const pop = 0.25 + Math.random() * 0.35;
        for (let j = 0; j < 40 && i + j < v.length; j++) v[i + j] += pop * (Math.random() * 2 - 1) * (1 - j / 40);
      }
    }
    this.crackle = ctx.createBufferSource();
    this.crackle.buffer = vinyl;
    this.crackle.loop = true;
    const vinylTone = ctx.createBiquadFilter();
    vinylTone.type = 'bandpass';
    vinylTone.frequency.value = 3000;
    vinylTone.Q.value = 0.6;
    const vinylGain = ctx.createGain();
    vinylGain.gain.value = 0.55;
    this.crackle.connect(vinylTone).connect(vinylGain).connect(this.master);
    this.crackle.start();

    // Tape wobble: a slow wander in pitch on the keys.
    this.wobble = ctx.createOscillator();
    this.wobble.frequency.value = 0.35;
    this.wobbleDepth = ctx.createGain();
    this.wobbleDepth.gain.value = 9; // cents
    this.wobble.connect(this.wobbleDepth);
    this.wobble.start();
  }

  private schedule() {
    const ctx = this.ctx!;
    while (this.nextTime < ctx.currentTime + 0.15) {
      this.play(this.step, this.nextTime);
      const eighth = BEAT / 2;
      // Swing: the first eighth of each beat is long, the second short.
      this.nextTime += this.step % 2 === 0 ? eighth * 2 * SWING : eighth * 2 * (1 - SWING);
      this.step++;
    }
  }

  private play(step: number, t: number) {
    const inBar = step % 8;
    const bar = BARS[Math.floor(step / 8) % BARS.length];
    if (inBar === 0) {
      bar.chord.forEach((n, i) => this.key(hz(n), t + i * 0.018, BEAT * 3.6, i === 0 ? 0.05 : 0.04));
      this.bass(hz(bar.root), t, BEAT * 1.6);
    }
    if (inBar === 5) this.bass(hz(bar.root + 7), t, BEAT * 0.9);
    if (inBar === 6 && Math.floor(step / 8) % 2 === 1) this.key(hz(bar.chord[3] + 12), t, BEAT * 1.2, 0.02);
    if (inBar === 0 || inBar === 5) this.kick(t);
    if (inBar === 2 || inBar === 6) this.snare(t);
    this.hat(t, inBar % 2 === 0 ? 0.05 : 0.03);
  }

  private key(freq: number, t: number, dur: number, level: number) {
    const ctx = this.ctx!;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.04);
    env.gain.setTargetAtTime(level * 0.6, t + 0.05, 0.4);
    env.gain.setTargetAtTime(0, t + dur, 0.35);
    env.connect(this.tone!);
    for (const [type, detune] of [['triangle', -6], ['sine', 5]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      this.wobbleDepth!.connect(osc.detune);
      osc.connect(env);
      osc.start(t);
      osc.stop(t + dur + 1.6);
      osc.onended = () => this.wobbleDepth?.disconnect(osc.detune);
    }
  }

  private bass(freq: number, t: number, dur: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.16, t + 0.02);
    env.gain.setTargetAtTime(0, t + dur * 0.7, 0.12);
    osc.connect(env).connect(this.tone!);
    osc.start(t);
    osc.stop(t + dur + 0.6);
  }

  private kick(t: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.42, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(env).connect(this.tone!);
    osc.start(t);
    osc.stop(t + 0.35);
  }

  private snare(t: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1700;
    band.Q.value = 0.8;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.16, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(band).connect(env).connect(this.tone!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.2);
  }

  private hat(t: number, level: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 7000;
    const env = ctx.createGain();
    env.gain.setValueAtTime(level, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(high).connect(env).connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.06);
  }
}
