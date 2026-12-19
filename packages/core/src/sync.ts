import type { LocalStore, SyncRemote } from './ports';
import type { Uuid } from './types';

/**
 * Синхронизация: сначала отправить своё (идемпотентно по id), затем забрать новое с курсора.
 * Конфликтов нет по построению: события только добавляются.
 */
export async function syncOnce(store: LocalStore, remote: SyncRemote, userId: Uuid, batch = 200): Promise<{ pushed: number; pulled: number }> {
  let pushed = 0;
  for (;;) {
    const pending = await store.unsyncedEvents(batch);
    if (!pending.length) break;
    const stamped = pending.map(e => ({ ...e, user_id: e.user_id ?? userId }));
    await remote.push(stamped);
    await store.appendEvents(stamped); // проставить user_id локально
    await store.markSynced(stamped.map(e => e.id));
    pushed += stamped.length;
    if (pending.length < batch) break;
  }
  let pulled = 0;
  let cursor = (await store.getMeta<number>('pull_cursor')) ?? 0;
  for (;;) {
    const res = await remote.pull(cursor);
    if (res.events.length) {
      await store.appendEvents(res.events);
      await store.markSynced(res.events.map(e => e.id));
      pulled += res.events.length;
    }
    if (res.cursor === cursor) break;
    cursor = res.cursor;
    await store.setMeta('pull_cursor', cursor);
    if (res.events.length < batch) break;
  }
  return { pushed, pulled };
}
