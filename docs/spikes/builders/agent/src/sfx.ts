// Tiny synthesized sound effects. The audio context starts on the first key press.
let ctx: AudioContext | undefined;
let muted = false;

export const unlock = () => {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
};
export const toggleMute = () => (muted = !muted);
export const isMuted = () => muted;

function tone(from: number, to: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}
const tune = (notes: number[], step: number, vol = 0.1) =>
  notes.forEach((n, i) => tone(n, n, step * 1.8, 'triangle', vol, i * step));

export const sfx = {
  jump: () => tone(300, 620, 0.13, 'triangle', 0.12),
  berry: (n: number) => tune([660 + n * 35, 990 + n * 52], 0.07),
  squash: () => {
    tone(260, 70, 0.18, 'sine', 0.3);
    tone(500, 160, 0.09, 'square', 0.04);
  },
  hurt: () => tone(420, 110, 0.28, 'sawtooth', 0.09),
  fall: () => tone(500, 120, 0.4, 'sine', 0.12),
  door: () => tune([392, 523, 659, 784], 0.1),
  win: () => tune([523, 659, 784, 1047, 784, 1047], 0.12),
  lose: () => tune([392, 349, 311, 262], 0.17),
};
