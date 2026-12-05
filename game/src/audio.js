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

// ============ 原创环境配乐（Web Audio 现场合成，无任何音频素材） ============
// 灵感是「时间流淌、星辰在前」的极简循环：慢和声垫 + 稀疏琶音，旋律与和声
// 全部由代码按音阶生成，不引用任何既有作品。默认关闭，玩家点开关才响
// （也符合浏览器必须由用户手势启动音频的规则）。
const CHORDS = [
  [130.81, 196.00, 246.94, 329.63],  // C3 G3 B3 E4 — Cmaj7
  [110.00, 164.81, 261.63, 329.63],  // A2 E3 C4 E4 — Am7
  [87.31, 174.61, 220.00, 329.63],   // F2 F3 A3 E4 — Fmaj7
  [98.00, 196.00, 293.66, 392.00],   // G2 G3 D4 G4 — G
];
const ARP = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33];
let musicOn = false; let musicTimer = null; let chordIdx = 0; let arpIdx = 0;
function padChord(freqs) {
  const c = ctx(); if (!c) return;
  const t0 = c.currentTime;
  for (const f of freqs) {
    const osc = c.createOscillator(); const amp = c.createGain(); const flt = c.createBiquadFilter();
    osc.type = 'triangle'; osc.frequency.value = f;
    flt.type = 'lowpass'; flt.frequency.value = 900;
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(0.016, t0 + 1.6);
    amp.gain.setValueAtTime(0.016, t0 + 4.4);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + 6.2);
    osc.connect(flt); flt.connect(amp); amp.connect(c.destination);
    osc.start(t0); osc.stop(t0 + 6.3);
  }
}
function musicStep() {
  if (!musicOn) return;
  padChord(CHORDS[chordIdx % CHORDS.length]); chordIdx++;
  // 每小节洒两颗琶音，像远处的星星眨眼
  beep(ARP[arpIdx % ARP.length], 1.4, 'sine', 0.012, 0.8); arpIdx++;
  beep(ARP[arpIdx % ARP.length], 1.4, 'sine', 0.010, 2.9); arpIdx++;
  musicTimer = setTimeout(musicStep, 6000);
}
export const music = {
  toggle() {
    musicOn = !musicOn;
    if (musicOn) { chordIdx = 0; musicStep(); }
    else if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; }
    return musicOn;
  },
};
