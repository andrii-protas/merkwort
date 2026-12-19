// Ядро Merkwort: чистый TypeScript, ничего не знает про Supabase, IndexedDB или браузер.

export type Uuid = string;
export type Rating = 1 | 2 | 3 | 4; // Again, Hard, Good, Easy
export type Direction = 'de_ru' | 'ru_de' | 'type';

export type EventType =
  | 'card_shown'   // карточка показана
  | 'reveal'       // ответ открыт
  | 'review'       // оценка карточки (итог попытки)
  | 'interaction'  // любой другой тап: озвучка, подсказка, пропуск (что именно, в payload.target)
  | 'attention'    // ушёл из приложения / вернулся / простой (payload.state)
  | 'session'      // начало и конец учебной сессии
  | 'undo'         // отмена события (ref в payload)
  | 'test_answer'  // отложенный тест
  | 'lesson_step'  // шаг урока («знал» / «не знал»)
  | 'item_added';  // слово добавлено в обучение

/** Одно неизменяемое событие журнала. Поля 1:1 с таблицей public.events. */
export interface LearningEvent {
  id: Uuid;                 // создаётся на устройстве: повторная отправка не дублирует
  user_id: Uuid | null;     // null, пока устройство не вошло; проставляется при синхронизации
  device_id: Uuid;
  type: EventType;
  sense_id: Uuid | null;
  lesson_id: Uuid | null;
  direction: Direction | null;
  rating: Rating | null;
  correct: boolean | null;
  ms_answer: number | null;      // от показа до ответа, «сырое» время
  ms_active: number | null;      // то же, но без времени вне приложения и простоя (для модели)
  interruptions: number | null;  // сколько раз отвлекался во время карточки
  ts_device: string;        // ISO, время на устройстве (нужно FSRS)
  tz_offset_min: number;
  app_version: string;
  arms: Record<string, string> | null;
  payload: Record<string, unknown>;
}

export interface Lexeme {
  id: Uuid; key: string; lang: string; lemma: string;
  pos: 'noun' | 'verb' | 'adj' | 'expr';
  gender: 'der' | 'die' | 'das' | null;
  forms: Record<string, string>;
}
export interface Sense {
  id: Uuid; key: string; lexeme_id: Uuid; idx: number;
  translation: string; translation_lang: string;
  topic: string | null; grammar: string | null; legacy_id: string | null;
}
export interface Example {
  id: Uuid; sense_id: Uuid; text: string; translation: string | null; source: string;
}
/** Короткий рассказ о слове: происхождение, ловушки, где встречается. Озвучивается в уроке. */
export interface Story { sense_id: Uuid; lang: string; text: string }
export interface ContentBundle { lexemes: Lexeme[]; senses: Sense[]; examples: Example[]; stories?: Story[] }
