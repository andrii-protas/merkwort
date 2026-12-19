import { describe, expect, it } from 'vitest';
import { effectiveEvents, importLegacy, makeEvent, reviewEvent, syncOnce, undoEvent } from '../src';
import type { LearningEvent, LocalStore, SyncRemote } from '../src';
import deck from '../../../apps/web/src/content/deck.json';

let n = 0;
const ctx = { deviceId: 'dev-1', userId: null, appVersion: 'test', uuid: () => `id-${++n}` };

describe('events', () => {
  it('undo убирает событие из эффективного журнала, но ничего не удаляет', () => {
    const a = reviewEvent({ ...ctx, now: new Date('2026-12-19T10:00:00Z') }, 's1', 'de_ru', 3, 1200);
    const b = reviewEvent({ ...ctx, now: new Date('2026-12-19T10:01:00Z') }, 's2', 'de_ru', 1, 900);
    const u = undoEvent(ctx, b);
    const log = [a, b, u];
    expect(effectiveEvents(log).map(e => e.id)).toEqual([a.id]);
    expect(log).toHaveLength(3);
    expect(a.correct).toBe(true);
    expect(b.correct).toBe(false);
  });
});

describe('content import', () => {
  it('все 203 карточки v1 перенесены с устойчивыми UUIDv5', () => {
    expect(deck.senses).toHaveLength(203);
    const s = deck.senses.find(x => x.legacy_id === 'b:die Bewerbung');
    expect(s?.lexeme_id).toBe('f5daad60-bb05-52a4-91fd-33c6adc0ba9c'); // закреплено: смена NS сломала бы прогресс
    expect(new Set(deck.senses.map(x => x.id)).size).toBe(203);
    expect(deck.senses.every(x => /^[0-9a-f-]{36}$/.test(x.id) && x.id[14] === '5')).toBe(true);
  });
  it('журнал v1 мапится на значения v2', () => {
    const { events, skipped } = importLegacy([
      { id: 'L1', ts: Date.parse('2026-12-19T10:00:00Z'), tz: 60, device: 'old', type: 'review', card: 'b:die Bewerbung', dir: 'de', grade: 3, ms_answer: 800, app: '1.1' },
      { id: 'L2', ts: Date.parse('2026-12-19T10:01:00Z'), tz: 60, device: 'old', type: 'review', card: 'u:selbst', dir: 'de', grade: 2 },
    ], deck.senses as never, 'user-1');
    expect(skipped).toBe(1);
    expect(events[0]).toMatchObject({ id: 'L1', direction: 'de_ru', rating: 3, correct: true, user_id: 'user-1', app_version: 'v1-1.1' });
  });
});

describe('sync', () => {
  function memStore(): LocalStore & { synced: Set<string>; ev: Map<string, LearningEvent> } {
    const ev = new Map<string, LearningEvent>(), synced = new Set<string>(), meta = new Map<string, unknown>();
    return {
      ev, synced,
      async appendEvents(es) { es.forEach(e => ev.set(e.id, e)); },
      async allEvents() { return [...ev.values()]; },
      async unsyncedEvents(limit) { return [...ev.values()].filter(e => !synced.has(e.id)).slice(0, limit); },
      async markSynced(ids) { ids.forEach(i => synced.add(i)); },
      async countEvents() { return { total: ev.size, unsynced: ev.size - synced.size }; },
      async getMeta(k) { return meta.get(k) as never; },
      async setMeta(k, v) { meta.set(k, v); },
    };
  }
  function memServer(): SyncRemote & { rows: LearningEvent[] } {
    const rows: LearningEvent[] = [];
    return {
      rows,
      async push(es) { es.forEach(e => { if (!rows.some(r => r.id === e.id)) rows.push(e); }); },
      async pull(cursor) { const out = rows.slice(cursor); return { events: out, cursor: rows.length }; },
    };
  }
  it('ответ на iPhone без сети появляется на iPad после синхронизации, повтор не дублирует', async () => {
    const server = memServer(), phone = memStore(), ipad = memStore();
    await phone.appendEvents([makeEvent({ ...ctx, deviceId: 'phone' }, 'review', { sense_id: 's1', rating: 3 })]);
    await syncOnce(phone, server, 'u1');
    await syncOnce(phone, server, 'u1');
    expect(server.rows).toHaveLength(1);
    expect(server.rows[0]?.user_id).toBe('u1');
    const r = await syncOnce(ipad, server, 'u1');
    expect(r.pulled).toBe(1);
    expect((await ipad.allEvents())[0]?.device_id).toBe('phone');
    expect((await ipad.countEvents()).unsynced).toBe(0);
  });
});

import { AttentionTracker } from '../src';
describe('attention', () => {
  it('время вне приложения и простой не засчитываются', () => {
    const t = new AttentionTracker({ idleAfterMs: 20_000 });
    t.begin(0);
    t.activity(3_000);
    t.hidden(5_000);          // ушёл в другое приложение
    t.visible(65_000);        // вернулся через минуту
    const r = t.finish(70_000);
    expect(r).toEqual({ ms_answer: 70_000, ms_active: 10_000, interruptions: 1 });
  });
  it('долгий простой без касаний обрезается до порога', () => {
    const t = new AttentionTracker({ idleAfterMs: 20_000 });
    t.begin(0);
    const r = t.finish(50_000);
    expect(r).toEqual({ ms_answer: 50_000, ms_active: 20_000, interruptions: 1 });
  });
  it('обычный быстрый ответ не трогается', () => {
    const t = new AttentionTracker();
    t.begin(0); t.activity(1_500);
    expect(t.finish(2_400)).toEqual({ ms_answer: 2_400, ms_active: 2_400, interruptions: 0 });
  });
});

import { buildLesson, pickNewSenses } from '../src';
describe('lesson', () => {
  const content = deck as never as import('../src').ContentBundle;
  it('урок на 5 слов: слово, пример, отложенное вспоминание, 5 вопросов ABCD', () => {
    let k = 0; let seed = 1;
    const senses = pickNewSenses(content, [], 5);
    const l = buildLesson(content, senses, { uuid: () => `L${++k}`, random: () => ((seed = (seed * 16807) % 2147483647) / 2147483647) });
    const kinds = l.steps.map(s => s.kind);
    expect(kinds.filter(k => k === 'word')).toHaveLength(5);
    expect(kinds.filter(k => k === 'recall')).toHaveLength(5);
    expect(kinds.filter(k => k === 'quiz')).toHaveLength(5);
    expect(kinds[0]).toBe('intro'); expect(kinds.at(-1)).toBe('summary');
    // вспоминание слова идёт после показа следующего слова
    const firstRecall = l.steps.findIndex(s => s.kind === 'recall');
    expect(l.steps.slice(0, firstRecall).filter(s => s.kind === 'word')).toHaveLength(2);
    for (const q of l.steps.filter(s => s.kind === 'quiz')) {
      if (q.kind !== 'quiz') continue;
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.correct).toBeGreaterThanOrEqual(0);
    }
  });
  it('новые слова не повторяют уже виденные', () => {
    const first = pickNewSenses(content, [], 5);
    const ev = first.map(s => ({ sense_id: s.id }) as never);
    const next = pickNewSenses(content, ev, 5);
    expect(next.some(s => first.includes(s))).toBe(false);
  });
});

import { allUtterances, splitMixed } from '../src';
describe('narration', () => {
  it('немецкие вставки в русском рассказе уходят немецкому голосу', () => {
    expect(splitMixed('Корень тут werben, добиваться.')).toEqual([
      { text: 'Корень тут', lang: 'ru-RU' }, { text: 'werben', lang: 'de-DE' }, { text: 'добиваться.', lang: 'ru-RU' },
    ]);
  });
  it('весь банк озвучки умещается в бесплатный лимит', () => {
    const u = allUtterances(deck as never);
    const chars = u.reduce((a, x) => a + x.text.length, 0);
    expect(u.length).toBeGreaterThan(800);
    expect(chars).toBeLessThan(200_000);
  });
});
