// Перенос журнала Merkwort v1 (store.js, ветка event-log) в события v2.
import type { Direction, LearningEvent, Rating, Sense, Uuid } from './types';

export interface LegacyEvent {
  id: string; ts: number; tz: number; device: string; type: 'review' | 'undo';
  card: string; dir?: 'de' | 'ru' | 'type'; grade?: number; ms_answer?: number | null; ref?: string; app?: string;
  [k: string]: unknown;
}

const DIR: Record<string, Direction> = { de: 'de_ru', ru: 'ru_de', type: 'type' };

export function importLegacy(events: LegacyEvent[], senses: Sense[], userId: Uuid | null): { events: LearningEvent[]; skipped: number } {
  const byLegacy = new Map(senses.filter(s => s.legacy_id).map(s => [s.legacy_id!, s.id]));
  const out: LearningEvent[] = [];
  let skipped = 0;
  for (const e of events) {
    const senseId = byLegacy.get(e.card) ?? null;
    if (!senseId && e.type === 'review') { skipped++; continue; } // свои слова v1 пока не переносятся
    const { id, ts, tz, device, type, card, dir, grade, ms_answer, ref, app, ...rest } = e;
    out.push({
      id, user_id: userId, device_id: device, type,
      sense_id: senseId, lesson_id: null,
      direction: dir ? DIR[dir] ?? null : null,
      rating: type === 'review' ? (grade as Rating) : null,
      correct: type === 'review' ? (grade ?? 0) > 1 : null,
      ms_answer: ms_answer ?? null,
      ms_active: typeof rest.ms_active === 'number' ? rest.ms_active : null,
      interruptions: typeof rest.interruptions === 'number' ? rest.interruptions : null,
      ts_device: new Date(ts).toISOString(),
      tz_offset_min: tz,
      app_version: `v1-${app ?? '?'}`,
      arms: null,
      payload: type === 'undo' ? { ref, legacy_card: card } : { legacy_card: card, legacy: rest },
    });
  }
  return { events: out, skipped };
}
