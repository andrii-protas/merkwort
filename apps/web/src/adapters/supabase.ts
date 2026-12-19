// Адаптеры AuthPort и SyncRemote на Supabase. Единственное место в приложении, которое знает про Supabase.
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { AuthPort, AuthUser, LearningEvent, SyncRemote } from '@merkwort/core';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && key
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, experimental: { passkey: true } } as never })
  : null;

const toUser = (u: User | null | undefined): AuthUser | null => (u ? { id: u.id, email: u.email ?? null } : null);
const need = () => { if (!supabase) throw new Error('Supabase ist nicht konfiguriert (.env.local)'); return supabase; };
const ok = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };

export const auth: AuthPort = {
  async current() { return supabase ? toUser((await supabase.auth.getSession()).data.session?.user) : null; },
  // Код из письма, а не ссылка: ссылка на iOS открывается в Safari, а не в установленной PWA.
  async sendEmailCode(email) { ok(await need().auth.signInWithOtp({ email, options: { shouldCreateUser: true } })); },
  async verifyEmailCode(email, token) {
    const d = ok(await need().auth.verifyOtp({ email, token, type: 'email' }));
    return toUser(d.user)!;
  },
  async registerPasskey() { ok(await (need().auth as never as { registerPasskey(): Promise<{ data: unknown; error: unknown }> }).registerPasskey()); },
  async signInWithPasskey() {
    const d = ok(await (need().auth as never as { signInWithPasskey(): Promise<{ data: { user: User | null }; error: unknown }> }).signInWithPasskey());
    return toUser(d.user)!;
  },
  async signOut() { if (supabase) await supabase.auth.signOut(); },
  onChange(cb) {
    if (!supabase) return () => {};
    const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(toUser(s?.user)));
    return () => data.subscription.unsubscribe();
  },
};

export const remote: SyncRemote = {
  async push(events: LearningEvent[]) {
    // ignoreDuplicates → ON CONFLICT DO NOTHING: повтор той же пачки безопасен.
    ok(await need().from('events').upsert(events, { onConflict: 'id', ignoreDuplicates: true }));
  },
  async pull(cursor: number) {
    const rows = ok(await need().from('events').select('*').gt('seq', cursor).order('seq').limit(200)) as (LearningEvent & { seq: number; ts_server: string })[];
    const next = rows.length ? rows[rows.length - 1]!.seq : cursor;
    return { events: rows.map(({ seq: _q, ts_server: _t, ...e }) => e), cursor: next };
  },
};
