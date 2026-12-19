// Внимание во время карточки: долгий ответ из-за того, что человек отвернулся, не должен портить модель памяти.
// Чистая логика: приложение сообщает о событиях (visible/hidden, активность), трекер считает активное время.

export interface AttentionOptions {
  /** Без касаний и нажатий дольше этого считается простоем, время сверх порога не засчитывается. */
  idleAfterMs: number;
}
export const DEFAULT_ATTENTION: AttentionOptions = { idleAfterMs: 20_000 };

export class AttentionTracker {
  private start = 0;
  private lastActivity = 0;
  private hiddenSince: number | null = null;
  private inactive = 0;
  private count = 0;
  constructor(private opts: AttentionOptions = DEFAULT_ATTENTION) {}

  begin(now: number) { this.start = now; this.lastActivity = now; this.hiddenSince = null; this.inactive = 0; this.count = 0; }

  /** Касание, нажатие клавиши, скролл. */
  activity(now: number) {
    if (this.hiddenSince !== null) return;
    this.closeIdle(now);
    this.lastActivity = now;
  }

  hidden(now: number) {
    if (this.hiddenSince !== null) return;
    this.closeIdle(now);
    this.hiddenSince = now;
    this.count++;
  }

  visible(now: number) {
    if (this.hiddenSince === null) return;
    this.inactive += now - this.hiddenSince;
    this.hiddenSince = null;
    this.lastActivity = now;
  }

  /** Итог на момент ответа. */
  finish(now: number): { ms_answer: number; ms_active: number; interruptions: number } {
    if (this.hiddenSince !== null) this.visible(now);
    this.closeIdle(now);
    const total = now - this.start;
    return { ms_answer: total, ms_active: Math.max(0, total - this.inactive), interruptions: this.count };
  }

  private closeIdle(now: number) {
    const gap = now - this.lastActivity;
    if (gap > this.opts.idleAfterMs) {
      this.inactive += gap - this.opts.idleAfterMs;
      this.count++;
    }
    this.lastActivity = now;
  }
}
