// Сценарий урока: данные, а не видеофайл. Плеер проигрывает его как видео, MP4 можно собрать из него же.
// Хранится в public.lessons.steps (jsonb) с format_version, чтобы старый плеер не ломался от нового формата.
import type { ContentBundle, LearningEvent, Sense, Uuid } from './types';

export const LESSON_FORMAT_VERSION = 1;

interface Base { id: string; sense_id?: Uuid }
export type LessonStep =
  | (Base & { kind: 'intro'; title: string; subtitle: string })
  | (Base & { kind: 'word'; sense_id: Uuid; article: string | null; lemma: string; plural: string | null; grammar: string | null; ru: string; say: string })
  | (Base & { kind: 'example'; sense_id: Uuid; de: string; ru: string | null; highlight: string; say: string })
  | (Base & { kind: 'story'; sense_id: Uuid; headline: string; text: string; lang: string })
  | (Base & { kind: 'recall'; sense_id: Uuid; prompt_ru: string; answer: string; article: string | null; think_ms: number; say: string })
  | (Base & { kind: 'quiz'; sense_id: Uuid; prompt: string; prompt_lang: 'ru' | 'de'; options: string[]; correct: number; think_ms: number; say: string | null })
  | (Base & { kind: 'summary' });

export interface LessonScript {
  id: Uuid;
  format_version: number;
  title: string;
  sense_ids: Uuid[];
  steps: LessonStep[];
}

export interface BuildOptions { uuid: () => Uuid; random?: () => number; thinkMs?: number; size?: number }

const shuffle = <T>(a: T[], rnd: () => number) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; }
  return b;
};

/** Слова, которых ещё не было ни в уроках, ни в повторах. Порядок колоды = порядок плана. */
export function pickNewSenses(content: ContentBundle, events: LearningEvent[], n: number, topics?: string[]): Sense[] {
  const seen = new Set(events.map(e => e.sense_id).filter(Boolean));
  return content.senses.filter(s => !seen.has(s.id) && (!topics || topics.includes(s.topic ?? ''))).slice(0, n);
}

/** Найти слово в примере, чтобы подсветить: «abgeschickt» для «abschicken» не найдётся, тогда подсветки нет. */
function findHighlight(sentence: string, lemma: string): string {
  const stem = lemma.split(/\s+/).find(w => w.length > 3) ?? lemma;
  const re = new RegExp(`\\b${stem.slice(0, Math.max(4, stem.length - 2)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\w*`, 'i');
  return sentence.match(re)?.[0] ?? '';
}

export function buildLesson(content: ContentBundle, senses: Sense[], opts: BuildOptions): LessonScript {
  const rnd = opts.random ?? Math.random;
  const think = opts.thinkMs ?? 3000;
  const lex = new Map(content.lexemes.map(l => [l.id, l]));
  const ex = new Map<string, (typeof content.examples)[number]>();
  for (const e of content.examples) if (!ex.has(e.sense_id)) ex.set(e.sense_id, e);
  const story = new Map((content.stories ?? []).map(st => [st.sense_id, st]));
  const full = (s: Sense) => { const l = lex.get(s.lexeme_id)!; return l.gender ? `${l.gender} ${l.lemma}` : l.lemma; };

  const steps: LessonStep[] = [{ id: 'intro', kind: 'intro', title: `${senses.length} neue Wörter`, subtitle: 'Schau zu, hör zu, erinnere dich.' }];

  senses.forEach((s, i) => {
    const l = lex.get(s.lexeme_id)!;
    steps.push({ id: `w${i}`, kind: 'word', sense_id: s.id, article: l.gender, lemma: l.lemma, plural: l.forms.plural ?? null, grammar: s.grammar, ru: s.translation, say: full(s) });
    const e = ex.get(s.id);
    const st = story.get(s.id);
    if (st) steps.push({ id: `s${i}`, kind: 'story', sense_id: s.id, headline: full(s), text: st.text, lang: st.lang });
    if (e) steps.push({ id: `e${i}`, kind: 'example', sense_id: s.id, de: e.text, ru: e.translation, highlight: findHighlight(e.text, l.lemma), say: e.text });
    // Вспоминание идёт с задержкой: слово i проверяется после показа слова i+1 (интервал внутри урока).
    if (i > 0) steps.push(recall(senses[i - 1]!, i - 1));
  });
  if (senses.length) steps.push(recall(senses[senses.length - 1]!, senses.length - 1));

  // Финал: ABCD вперемешку, половина RU → DE, половина DE → RU.
  const pool = content.senses;
  shuffle(senses, rnd).forEach((s, i) => {
    const l = lex.get(s.lexeme_id)!;
    const samePos = pool.filter(o => o.id !== s.id && lex.get(o.lexeme_id)?.pos === l.pos);
    const distract = shuffle(samePos.length >= 3 ? samePos : pool.filter(o => o.id !== s.id), rnd).slice(0, 3);
    const ruToDe = i % 2 === 0;
    const opts4 = shuffle([s, ...distract], rnd);
    steps.push({
      id: `q${i}`, kind: 'quiz', sense_id: s.id,
      prompt: ruToDe ? s.translation : full(s), prompt_lang: ruToDe ? 'ru' : 'de',
      options: opts4.map(o => (ruToDe ? full(o) : o.translation)), correct: opts4.indexOf(s),
      think_ms: 8000, say: ruToDe ? null : full(s),
    });
  });
  steps.push({ id: 'summary', kind: 'summary' });

  function recall(s: Sense, i: number): LessonStep {
    const l = lex.get(s.lexeme_id)!;
    return { id: `r${i}`, kind: 'recall', sense_id: s.id, prompt_ru: s.translation, answer: l.lemma, article: l.gender, think_ms: think, say: full(s) };
  }

  return { id: opts.uuid(), format_version: LESSON_FORMAT_VERSION, title: steps[0]!.kind === 'intro' ? (steps[0] as { title: string }).title : '', sense_ids: senses.map(s => s.id), steps };
}
