// Сборка приложения из ядра и адаптеров (composition root). Заменить адаптер = поменять одну строку здесь.
import { makeEvent, syncOnce, type EventContext } from '@merkwort/core';
import content from './content/deck.json';
import { createLocalStore, deviceId } from './adapters/localStore';
import { auth, remote, supabase } from './adapters/supabase';

export const APP_VERSION = '2.0.0-alpha.1';
export const store = createLocalStore();
export { auth, content };
export const backendConfigured = !!supabase;

export function eventContext(userId: string | null): EventContext {
  return { deviceId: deviceId(), userId, appVersion: APP_VERSION, uuid: () => crypto.randomUUID() };
}

export async function addTestEvent(userId: string | null) {
  await store.appendEvents([makeEvent(eventContext(userId), 'review', {
    sense_id: content.senses[0]!.id, direction: 'de_ru', rating: 3, correct: true, payload: { diagnostic: true },
  })]);
}

export async function sync(userId: string) {
  if (!navigator.onLine) return { pushed: 0, pulled: 0 };
  return syncOnce(store, remote, userId);
}

// ───────── журнал урока ─────────
import type { LessonScript, LessonStep } from '@merkwort/core';
type Att = { ms_answer: number; ms_active: number; interruptions: number };

export function lessonLog(script: LessonScript, userId: string | null) {
  const ctx = () => eventContext(userId);
  const put = (type: Parameters<typeof makeEvent>[1], f: Parameters<typeof makeEvent>[2]) =>
    store.appendEvents([makeEvent(ctx(), type, { lesson_id: script.id, ...f })]).catch(e => console.warn('log', e));
  const base = (s: LessonStep) => ({ sense_id: s.sense_id ?? null, payload: { step: s.id, kind: s.kind } });
  return {
    session: (state: 'start' | 'end', extra: Record<string, unknown> = {}) =>
      put('session', { payload: { state, mode: 'lesson', format_version: script.format_version, words: script.sense_ids.length, ...extra } }),
    step: (s: LessonStep) => put(s.kind === 'word' ? 'card_shown' : 'lesson_step', base(s)),
    reveal: (s: LessonStep, a: Att) => put('reveal', { ...base(s), ms_answer: a.ms_answer, ms_active: a.ms_active, interruptions: a.interruptions }),
    recall: (s: LessonStep, knew: boolean) => put('review', { ...base(s), direction: 'ru_de', rating: knew ? 3 : 1, correct: knew }),
    quiz: (s: LessonStep & { kind: 'quiz' }, chosen: number, ok: boolean, a: Att) =>
      put('test_answer', { sense_id: s.sense_id, direction: s.prompt_lang === 'ru' ? 'ru_de' : 'de_ru', correct: ok,
        ms_answer: a.ms_answer, ms_active: a.ms_active, interruptions: a.interruptions,
        payload: { step: s.id, kind: 'quiz', chosen, correct_index: s.correct, options: s.options } }),
    interaction: (target: string, s: LessonStep) => put('interaction', { sense_id: s.sense_id ?? null, payload: { target, step: s.id, kind: s.kind } }),
    attention: (state: 'hidden' | 'visible', s: LessonStep) => put('attention', { sense_id: s.sense_id ?? null, payload: { state, step: s.id } }),
  };
}

export async function newLesson(size = 5) {
  const { buildLesson, pickNewSenses } = await import('@merkwort/core');
  const events = await store.allEvents();
  const senses = pickNewSenses(content as never, events, size);
  return buildLesson(content as never, senses, { uuid: () => crypto.randomUUID() });
}
