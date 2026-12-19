// Звук на iOS: голос и Web Audio работают только после касания, а беззвучный режим их глушит.
// unlock() вызывается синхронно в обработчике тапа «Lektion starten».

let ctx: AudioContext | null = null;
let keepAlive: HTMLAudioElement | null = null;

// 0,5 с тишины, WAV 8 кГц. Играет по кругу: держит аудиосессию в режиме «медиа», как у видео.
function silentWav(): string {
  const n = 4000, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  let bin = ''; new Uint8Array(buf).forEach(b => (bin += String.fromCharCode(b)));
  return 'data:audio/wav;base64,' + btoa(bin);
}

let unlocked = false;
const listeners = new Set<(u: boolean) => void>();
let unlockedAt = 0;
export const isAudioUnlocked = () => unlocked;
/** Касание, которое только что включило звук, не должно ещё и ставить паузу. */
export const justUnlocked = () => performance.now() - unlockedAt < 700;
export function onAudioUnlock(cb: (u: boolean) => void) { listeners.add(cb); return () => { listeners.delete(cb); }; }

/** Первое касание где угодно включает звук. Браузеры не дают сайту звучать до первого касания. */
export function unlockOnFirstTouch() {
  const h = () => { unlockAudio(); window.removeEventListener('pointerdown', h, true); window.removeEventListener('keydown', h, true); };
  window.addEventListener('pointerdown', h, true);
  window.addEventListener('keydown', h, true);
}

export function unlockAudio(greeting?: string) {
  const first = !unlocked;
  unlocked = true;
  if (first) unlockedAt = performance.now();
  if (first) listeners.forEach(l => l(true));
  // Safari 16.4+: звук как у плеера, игнорирует переключатель «без звука».
  try { (navigator as unknown as { audioSession?: { type: string } }).audioSession!.type = 'playback'; } catch { /* нет API */ }
  try {
    if (!keepAlive) { keepAlive = new Audio(silentWav()); keepAlive.loop = true; keepAlive.setAttribute('playsinline', ''); }
    keepAlive.play().catch(() => {});
  } catch { /* ignore */ }
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx ??= new AC();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
  } catch { /* ignore */ }
  // Первый вызов голоса обязан быть внутри касания, иначе iOS молчит весь урок.
  if ('speechSynthesis' in window) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(greeting ?? ' ');
    u.lang = 'de-DE'; u.volume = greeting ? 1 : 0;
    speechSynthesis.speak(u);
  }
}

export function stopAudio() { keepAlive?.pause(); }

type Sfx = 'whoosh' | 'good' | 'bad' | 'tick' | 'pop' | 'done';
export function sfx(kind: Sfx) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, out = ctx.createGain(); out.connect(ctx.destination);
  const tone = (f: number, start: number, dur: number, vol: number, type: OscillatorType = 'sine', f2?: number) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t + start); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + start + dur);
    g.gain.setValueAtTime(0.0001, t + start); g.gain.exponentialRampToValueAtTime(vol, t + start + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
    o.connect(g); g.connect(out); o.start(t + start); o.stop(t + start + dur + 0.05);
  };
  switch (kind) {
    case 'whoosh': tone(220, 0, 0.35, 0.05, 'triangle', 660); break;
    case 'pop': tone(660, 0, 0.12, 0.08); tone(990, 0.05, 0.12, 0.05); break;
    case 'tick': tone(1200, 0, 0.05, 0.04, 'square'); break;
    case 'good': tone(660, 0, 0.18, 0.12); tone(880, 0.1, 0.18, 0.1); tone(1320, 0.2, 0.3, 0.08); break;
    case 'bad': tone(300, 0, 0.25, 0.1, 'sawtooth', 200); break;
    case 'done': [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.4, 0.09)); break;
  }
}
