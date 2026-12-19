// Адаптер SpeechPort: голос iPad/iPhone (Web Speech) сейчас, Azure TTS с кэшем позже. Ждёт конца фразы.
import type { SpeechPort } from '@merkwort/core';

let voice: SpeechSynthesisVoice | null = null;
function pick() {
  if (voice || !('speechSynthesis' in window)) return voice;
  const vs = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').startsWith('de'));
  voice = vs.find(v => /Anna.*(Enhanced|Erweitert|Premium)/i.test(v.name)) ?? vs.find(v => /Enhanced|Premium|Erweitert/i.test(v.name)) ?? vs.find(v => v.lang === 'de-DE') ?? vs[0] ?? null;
  return voice;
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', () => { voice = null; pick(); });

export const speech: SpeechPort & { stop(): void } = {
  speak(text, lang = 'de-DE') {
    return new Promise(resolve => {
      if (!('speechSynthesis' in window) || !text) return resolve();
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/…|\.\.\./g, ', '));
      u.lang = lang; const v = lang.startsWith('de') ? pick() : null; if (v) u.voice = v; u.rate = 0.92;
      const done = () => { clearTimeout(t); resolve(); };
      // Safari иногда не присылает onend: страховка по длине текста.
      const t = setTimeout(resolve, 1500 + text.length * 90);
      u.onend = done; u.onerror = done;
      speechSynthesis.speak(u);
    });
  },
  stop() { if ('speechSynthesis' in window) speechSynthesis.cancel(); },
};
