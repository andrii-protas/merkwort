// Адаптер SpeechPort. Сначала заранее озвученный mp3 (нейроголос), если его нет, голос браузера.
import { audioKeySource, type Lang, type SpeechPort, type VoiceConfig } from '@merkwort/core';
import { isAudioUnlocked } from './audio';

const BASE = import.meta.env.BASE_URL;
type Bank = { cfg: VoiceConfig | null; keys: Set<string> };
let bank: Promise<Bank> | null = null;
const loadBank = () => (bank ??= fetch(`${BASE}audio/index.json`)
  .then(r => (r.ok ? r.json() : {}))
  .then((d: Partial<VoiceConfig> & { keys?: string[] }) => ({ cfg: d.voices ? (d as VoiceConfig) : null, keys: new Set(d.keys ?? []) }))
  .catch(() => ({ cfg: null, keys: new Set<string>() })));
loadBank();

async function sha16(s: string) {
  const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}
export async function audioUrl(text: string, lang: string): Promise<string | null> {
  if (lang !== 'de-DE' && lang !== 'ru-RU') return null;
  const b = await loadBank();
  if (!b.cfg) return null;
  const k = await sha16(audioKeySource({ text, lang: lang as Lang }, b.cfg));
  return b.keys.has(k) ? `${BASE}audio/${k}.mp3` : null;
}

let player: HTMLAudioElement | null = null;
function playFile(url: string) {
  return new Promise<boolean>(resolve => {
    player ??= Object.assign(new Audio(), { preload: 'auto' });
    player.setAttribute('playsinline', '');
    const p = player;
    const end = (ok: boolean) => { p.onended = p.onerror = p.onpause = null; resolve(ok); };
    p.onended = () => end(true); p.onerror = () => end(false); p.onpause = () => { if (!p.ended) end(true); };
    p.src = url;
    p.play().catch(() => end(false));
  });
}

const cache: Record<string, SpeechSynthesisVoice | null> = {};
function pick(lang: string) {
  if (cache[lang]) return cache[lang];
  if (!('speechSynthesis' in window)) return null;
  const vs = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(lang.slice(0, 2)));
  return (cache[lang] = vs.find(v => /(Enhanced|Premium|Erweitert|улучш)/i.test(v.name)) ?? vs.find(v => v.lang.replace('_', '-') === lang) ?? vs[0] ?? null);
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', () => { for (const k in cache) delete cache[k]; });

function browserSpeak(text: string, lang: string) {
  return new Promise<void>(resolve => {
    if (!('speechSynthesis' in window)) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/…|\.\.\./g, ', ').replace(/\(([^)]*)\)/g, ', $1,'));
    u.lang = lang; const v = pick(lang); if (v) u.voice = v; u.rate = lang.startsWith('de') ? 0.9 : 1.0;
    const t = setTimeout(resolve, 1500 + text.length * 95);
    u.onend = u.onerror = () => { clearTimeout(t); resolve(); };
    speechSynthesis.speak(u);
  });
}

export const speech: SpeechPort & { stop(): void; prefetch(items: { text: string; lang: string }[]): void } = {
  async speak(text, lang = 'de-DE') {
    if (!text) return;
    // Звук ещё не разрешён: субтитры идут в темпе речи, голос включится с первого касания.
    if (!isAudioUnlocked()) { await new Promise(r => setTimeout(r, 600 + text.length * 65)); return; }
    const url = await audioUrl(text, lang);
    if (url && (await playFile(url))) return;
    await browserSpeak(text, lang);
  },
  stop() {
    player?.pause();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  },
  /** Скачать озвучку урока заранее: дальше урок играет и без сети. */
  prefetch(items) {
    for (const it of items) audioUrl(it.text, it.lang).then(u => { if (u) fetch(u).catch(() => {}); });
  },
};
