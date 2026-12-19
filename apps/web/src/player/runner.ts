// Таймлайн шага: ожидания и голос, которые встают на паузу, когда человек уходит из приложения.
import { speech } from '../adapters/speech';

export class Cancelled extends Error {}

export class Runner {
  private paused = false;
  private cancelled = false;
  private waiters = new Set<() => void>();

  pause() { this.paused = true; speech.stop(); }
  resume() { this.paused = false; this.waiters.forEach(w => w()); this.waiters.clear(); }
  cancel() { this.cancelled = true; speech.stop(); this.resume(); }
  get isPaused() { return this.paused; }

  private check() { if (this.cancelled) throw new Cancelled(); }
  private untilResumed() { return this.paused ? new Promise<void>(r => this.waiters.add(r)) : Promise.resolve(); }

  /** Ждать ms активного времени (пауза не считается). */
  async wait(ms: number) {
    let left = ms;
    while (left > 0) {
      this.check();
      await this.untilResumed();
      this.check();
      const t0 = performance.now();
      const step = Math.min(left, 100);
      await new Promise(r => setTimeout(r, step));
      if (!this.paused) left -= performance.now() - t0;
    }
    this.check();
  }

  /** Сказать фразу; если на паузе прервали, после возврата фраза звучит заново. */
  async say(text: string, lang?: string) {
    for (;;) {
      this.check();
      await this.untilResumed();
      await speech.speak(text, lang);
      this.check();
      if (!this.paused) return;
    }
  }
}
