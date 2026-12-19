// Порты: всё, что ядро просит у внешнего мира. Реализации (адаптеры) живут в приложении.
import type { LearningEvent, Uuid } from './types';

/** Локальное хранилище на устройстве (сейчас IndexedDB, позже можно SQLite или нативное). */
export interface LocalStore {
  appendEvents(events: LearningEvent[]): Promise<void>;
  allEvents(): Promise<LearningEvent[]>;
  unsyncedEvents(limit: number): Promise<LearningEvent[]>;
  markSynced(ids: Uuid[]): Promise<void>;
  countEvents(): Promise<{ total: number; unsynced: number }>;
  getMeta<T>(key: string): Promise<T | undefined>;
  setMeta<T>(key: string, value: T): Promise<void>;
}

/** Сервер: приём и выдача событий. Реализация на Supabase сейчас, на своём API потом. */
export interface SyncRemote {
  push(events: LearningEvent[]): Promise<void>;
  pull(cursor: number): Promise<{ events: LearningEvent[]; cursor: number }>;
}

export interface AuthUser { id: Uuid; email: string | null }
export interface AuthPort {
  current(): Promise<AuthUser | null>;
  sendEmailCode(email: string): Promise<void>;
  verifyEmailCode(email: string, code: string): Promise<AuthUser>;
  registerPasskey(): Promise<void>;
  signInWithPasskey(): Promise<AuthUser>;
  signOut(): Promise<void>;
  onChange(cb: (u: AuthUser | null) => void): () => void;
}

/** Озвучка: Web Speech сейчас, Azure TTS с кэшем на этапе 3. */
export interface SpeechPort { speak(text: string, lang?: string): Promise<void> }
