import type { Direction, EventType, LearningEvent, Rating, Uuid } from './types';

export interface EventContext { deviceId: Uuid; userId: Uuid | null; appVersion: string; now?: Date; uuid: () => Uuid }

export function makeEvent(ctx: EventContext, type: EventType, fields: Partial<Omit<LearningEvent, 'id' | 'type'>> = {}): LearningEvent {
  const now = ctx.now ?? new Date();
  return {
    id: ctx.uuid(),
    user_id: ctx.userId,
    device_id: ctx.deviceId,
    type,
    sense_id: null,
    lesson_id: null,
    direction: null,
    rating: null,
    correct: null,
    ms_answer: null,
    ms_active: null,
    interruptions: null,
    ts_device: now.toISOString(),
    tz_offset_min: -now.getTimezoneOffset(),
    app_version: ctx.appVersion,
    arms: null,
    payload: {},
    ...fields,
  };
}

export function reviewEvent(ctx: EventContext, senseId: Uuid, direction: Direction, rating: Rating, msAnswer: number | null,
  attention?: { ms_active: number; interruptions: number }): LearningEvent {
  return makeEvent(ctx, 'review', { sense_id: senseId, direction, rating, correct: rating > 1, ms_answer: msAnswer,
    ms_active: attention?.ms_active ?? null, interruptions: attention?.interruptions ?? null });
}

export function undoEvent(ctx: EventContext, ref: LearningEvent): LearningEvent {
  return makeEvent(ctx, 'undo', { sense_id: ref.sense_id, direction: ref.direction, payload: { ref: ref.id } });
}

/** Журнал без отменённых событий, по времени устройства. Отмена тоже событие, ничего не удаляется. */
export function effectiveEvents(events: LearningEvent[]): LearningEvent[] {
  const undone = new Set(events.filter(e => e.type === 'undo').map(e => String(e.payload.ref)));
  return events
    .filter(e => e.type !== 'undo' && !undone.has(e.id))
    .sort((a, b) => a.ts_device.localeCompare(b.ts_device) || a.id.localeCompare(b.id));
}
