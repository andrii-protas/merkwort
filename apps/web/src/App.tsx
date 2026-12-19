import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuthUser } from '@merkwort/core';
import type { LessonScript } from '@merkwort/core';
import { APP_VERSION, addTestEvent, auth, backendConfigured, content, newLesson, store, sync } from './services';
import { LessonPlayer } from './player/LessonPlayer';
import { stopAudio, unlockAudio, unlockOnFirstTouch } from './adapters/audio';
import { Login } from './screens/Login';

export function App() {
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [counts, setCounts] = useState({ total: 0, unsynced: 0 });
  const [msg, setMsg] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [lesson, setLesson] = useState<LessonScript | null>(null);
  const startLesson = useCallback(async () => {
    const l = await newLesson(5);
    if (!l.sense_ids.length) { setMsg('Alle Wörter schon gesehen 🎉'); return; }
    setLesson(l);
  }, []);

  const refresh = useCallback(async () => setCounts(await store.countEvents()), []);
  const doSync = useCallback(async (u: AuthUser) => {
    try { const r = await sync(u.id); setMsg(`Synchronisiert: ↑ ${r.pushed} · ↓ ${r.pulled}`); }
    catch (e) { setMsg(`Sync-Fehler: ${(e as Error).message}`); }
    refresh();
  }, [refresh]);

  useEffect(() => {
    auth.current().then(setUser);
    const off = auth.onChange(setUser);
    const on = () => setOnline(navigator.onLine);
    addEventListener('online', on); addEventListener('offline', on);
    refresh();
    return () => { off(); removeEventListener('online', on); removeEventListener('offline', on); };
  }, [refresh]);

  // Как в ленте: урок стартует сам при открытии приложения, звук с первого касания.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || user === undefined || (!user && backendConfigured)) return;
    autoStarted.current = true;
    unlockOnFirstTouch();
    startLesson();
  }, [user, startLesson]);

  // Синхронизация при входе, при появлении сети и при возврате в приложение.
  useEffect(() => {
    if (!user) return;
    doSync(user);
    const vis = () => { if (!document.hidden) doSync(user); };
    const on = () => doSync(user);
    document.addEventListener('visibilitychange', vis); addEventListener('online', on);
    return () => { document.removeEventListener('visibilitychange', vis); removeEventListener('online', on); };
  }, [user, doSync]);

  if (user === undefined) return <main className="wrap"><p className="sub">Lädt …</p></main>;
  if (!user && backendConfigured) return <Login onDone={setUser} />;

  if (lesson) return (
    <LessonPlayer key={lesson.id} script={lesson} userId={user?.id ?? null}
      onExit={() => { stopAudio(); setLesson(null); refresh(); if (user) doSync(user); }}
      onMore={async () => { setLesson(null); await startLesson(); refresh(); }} />
  );

  return (
    <main className="wrap">
      <h1>Merkwort <span className="tag">v2 · alpha</span></h1>
      <button className="hero" onClick={() => { unlockAudio("Los geht's!"); startLesson(); }}>
        <span className="play">▶</span>
        <span><b>Lektion starten</b><small>5 neue Wörter · ca. 5 Minuten · mit Ton 🔊</small></span>
      </button>
      <section className="grid">
        <Stat label="Wörter im Bestand" value={content.senses.length} />
        <Stat label="Ereignisse im Protokoll" value={counts.total} />
        <Stat label="Noch nicht synchronisiert" value={counts.unsynced} />
        <Stat label="Netz" value={online ? 'online' : 'offline'} />
      </section>
      <section className="panel">
        <div className="row"><span>Konto</span><b>{user?.email ?? (backendConfigured ? '–' : 'Backend nicht konfiguriert')}</b></div>
        <div className="row"><span>Version</span><b>{APP_VERSION}</b></div>
        <div className="actions">
          <button className="btn" onClick={async () => { await addTestEvent(user?.id ?? null); await refresh(); if (user) doSync(user); }}>Test-Ereignis</button>
          {user && <button className="btn" onClick={() => doSync(user)}>Jetzt synchronisieren</button>}
          {user && <button className="btn" onClick={async () => { try { await auth.registerPasskey(); setMsg('Passkey gespeichert ✓'); } catch (e) { setMsg(`Passkey-Fehler: ${(e as Error).message}`); } }}>Passkey hinzufügen</button>}
          {user && <button className="btn ghost" onClick={() => auth.signOut()}>Abmelden</button>}
        </div>
        {msg && <p className="sub">{msg}</p>}
      </section>
      <p className="sub">Lernen geht vorerst in Merkwort v1 weiter. Diese Seite prüft Anmeldung, Protokoll und Synchronisierung.</p>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="stat"><div className="v">{value}</div><div className="l">{label}</div></div>;
}
