// Адаптер SpeechPort: голос iPad/iPhone (Web Speech) сейчас, Azure TTS с кэшем позже. Ждёт конца фразы.
import type { SpeechPort } from '@merkwort/core';
import { isAudioUnlocked } from './audio';

const cache: Record<string, SpeechSynthesisVoice | null> = {};
function pick(lang: string) {
  if (lang in cache && cache[lang]) return cache[lang];
  if (!('speechSynthesis' in window)) return null;
  const p = lang.slice(0, 2);
  const vs = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(p));
  const best = vs.find(v => /(Enhanced|Premium|Erweitert|улучш)/i.test(v.name) && /(Anna|Milena|Katya|Yuri)/i.test(v.name))
    ?? vs.find(v => /(Enhanced|Premium|Erweitert|улучш)/i.test(v.name))
    ?? vs.find(v => v.lang.replace('_', '-') === lang) ?? vs[0] ?? null;
  return (cache[lang] = best);
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', () => { for (const k in cache) delete cache[k]; });

export const speech: SpeechPort & { stop(): void } = {
  speak(text, lang = 'de-DE') {
    return new Promise(resolve => {
      if (!('speechSynthesis' in window) || !text) return resolve();
      // Звук ещё не разрешён: субтитры идут в темпе речи, голос включится с первого касания.
      if (!isAudioUnlocked()) { setTimeout(resolve, 600 + text.length * 65); return; }
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/…|\.\.\./g, ', ').replace(/\(([^)]*)\)/g, ', $1,'));
      u.lang = lang; const v = pick(lang); if (v) u.voice = v;
      u.rate = lang.startsWith('de') ? 0.9 : 1.0;
      const done = () => { clearTimeout(t); resolve(); };
      // Safari иногда не присылает onend: страховка по длине текста.
      const t = setTimeout(resolve, 1500 + text.length * 95);
      u.onend = done; u.onerror = done;
      speechSynthesis.speak(u);
    });
  },
  stop() { if ('speechSynthesis' in window) speechSynthesis.cancel(); },
};
