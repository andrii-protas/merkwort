// Что и каким голосом звучит в уроке. Один источник правды для плеера и для заранее озвученных mp3.
import type { ContentBundle } from './types';

export type Lang = 'de-DE' | 'ru-RU';
export interface Utterance { text: string; lang: Lang }

export const FIXED_PHRASES: Utterance[] = [
  { text: "Los geht's!", lang: 'de-DE' },
  { text: 'Super gemacht!', lang: 'de-DE' },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => ({ text: `${n} neue Wörter. Los geht's!`, lang: 'de-DE' as Lang })),
];

/** Нормализация текста перед озвучкой: скобки как паузы, многоточия как запятые. */
export function speakable(text: string): string {
  return text.replace(/…|\.\.\./g, ', ').replace(/\s*\(([^)]*)\)/g, ', $1,').replace(/,\s*,/g, ',').replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
}

/** Предложения рассказа: показываются и озвучиваются по одному, как субтитры. */
export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+(?=[A-ZА-ЯЁÄÖÜ])/u).map(t => t.trim()).filter(Boolean);
}

/** Русский текст с немецкими вставками: каждый кусок своим голосом. */
export function splitMixed(text: string): Utterance[] {
  const re = /[A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß0-9 ,'’-]*[A-Za-zÄÖÜäöüß0-9]|[A-Za-zÄÖÜäöüß]/g;
  const out: Utterance[] = [];
  let last = 0;
  const ru = (s: string) => { const t = s.replace(/^[\s,.:;!?]+|[\s,:;]+$/g, ''); if (/[а-яё]/i.test(t)) out.push({ text: t, lang: 'ru-RU' }); };
  for (const m of text.matchAll(re)) {
    ru(text.slice(last, m.index));
    out.push({ text: m[0], lang: 'de-DE' });
    last = m.index! + m[0].length;
  }
  ru(text.slice(last));
  return out;
}

/** Все фразы, которые могут прозвучать в уроках по этому контенту. */
/** mixedWhole: русские фразы с немецкими вставками целиком (многоязычный голос) или кусками по языкам. */
export function allUtterances(content: ContentBundle, opts: { mixedWhole?: boolean } = {}): Utterance[] {
  const lex = new Map(content.lexemes.map(l => [l.id, l]));
  const ex = new Map<string, ContentBundle['examples']>();
  for (const e of content.examples) ex.set(e.sense_id, [...(ex.get(e.sense_id) ?? []), e]);
  const st = new Map((content.stories ?? []).map(x => [x.sense_id, x]));
  const out: Utterance[] = [...FIXED_PHRASES];
  // По порядку колоды: первые уроки озвучиваются первыми, даже если лимит закончится посередине.
  for (const s of content.senses) {
    const l = lex.get(s.lexeme_id); if (!l) continue;
    out.push({ text: l.gender ? `${l.gender} ${l.lemma}` : l.lemma, lang: 'de-DE' });
    out.push({ text: s.translation, lang: 'ru-RU' });
    if (l.forms.plural) out.push({ text: l.forms.plural, lang: 'de-DE' });
    for (const e of ex.get(s.id) ?? []) {
      out.push({ text: e.text, lang: 'de-DE' });
      if (e.translation) out.push({ text: e.translation, lang: 'ru-RU' });
    }
    const story = st.get(s.id);
    if (story) for (const t of sentences(story.text)) out.push(...(opts.mixedWhole ? [{ text: t, lang: 'ru-RU' as Lang }] : splitMixed(t)));
  }
  const seen = new Set<string>();
  return out.map(u => ({ ...u, text: speakable(u.text) })).filter(u => u.text && !seen.has(u.lang + u.text) && seen.add(u.lang + u.text));
}

/** Настройки озвучки: лежат в audio/index.json, чтобы браузер считал те же имена файлов, что и скрипт. */
export interface VoiceConfig { provider: string; model: string; voices: Record<Lang, string> }

/** Строка, из которой считается имя mp3 (sha1, первые 16 hex). Смена голоса = новые файлы. */
export function audioKeySource(u: Utterance, cfg: VoiceConfig): string {
  return `${cfg.provider}|${cfg.model}|${cfg.voices[u.lang]}|${speakable(u.text)}`;
}
