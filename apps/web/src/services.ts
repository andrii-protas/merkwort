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
