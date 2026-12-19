// Адаптер LocalStore на IndexedDB (Dexie). Работает в Safari, WKWebView (Capacitor) и Android WebView.
import Dexie, { type Table } from 'dexie';
import type { LearningEvent, LocalStore, Uuid } from '@merkwort/core';

type Row = LearningEvent & { synced: 0 | 1 };

class MerkwortDB extends Dexie {
  events!: Table<Row, string>;
  meta!: Table<{ key: string; value: unknown }, string>;
  constructor() {
    super('merkwort-v2');
    this.version(1).stores({ events: 'id, synced, ts_device', meta: 'key' });
  }
}

export function createLocalStore(): LocalStore {
  const db = new MerkwortDB();
  return {
    async appendEvents(events) {
      await db.transaction('rw', db.events, async () => {
        for (const e of events) {
          const old = await db.events.get(e.id);
          await db.events.put({ ...e, synced: old?.synced ?? 0 });
        }
      });
    },
    async allEvents() {
      return (await db.events.orderBy('ts_device').toArray()).map(({ synced: _s, ...e }) => e);
    },
    async unsyncedEvents(limit) {
      return (await db.events.where('synced').equals(0).limit(limit).toArray()).map(({ synced: _s, ...e }) => e);
    },
    async markSynced(ids: Uuid[]) {
      await db.events.where('id').anyOf(ids).modify({ synced: 1 });
    },
    async countEvents() {
      const [total, unsynced] = await Promise.all([db.events.count(), db.events.where('synced').equals(0).count()]);
      return { total, unsynced };
    },
    async getMeta<T>(key: string) {
      return (await db.meta.get(key))?.value as T | undefined;
    },
    async setMeta<T>(key: string, value: T) {
      await db.meta.put({ key, value });
    },
  };
}

export function deviceId(): Uuid {
  const K = 'merkwort.device';
  let id = localStorage.getItem(K);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(K, id); }
  return id;
}
