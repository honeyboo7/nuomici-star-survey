// 程序合成音效：全部由 Web Audio 现场生成，没有任何外部音频文件，离线可用。
let ac = null;
function ctx() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } }
  return ac;
}
function beep(freq, len, kind = 'sine', vol = 0.05, delay = 0, slideTo = 0) {
  const c = ctx(); if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator(); const amp = c.createGain();
  osc.type = kind; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + len);
  amp.gain.setValueAtTime(vol, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
  osc.connect(amp); amp.connect(c.destination);
  osc.start(t0); osc.stop(t0 + len + 0.02);
}
export const sfx = {
  tap() { beep(620, 0.06, 'triangle', 0.05); },
  jump() { beep(180, 0.55, 'sawtooth', 0.028, 0, 920); beep(90, 0.55, 'sine', 0.05, 0, 460); },
  ping() { [440, 587, 880].forEach((f, i) => beep(f, 0.14, 'sine', 0.05, i * 0.13)); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, 0.18, 'triangle', 0.055, i * 0.09)); },
  err() { beep(170, 0.28, 'square', 0.04); },
};
