import { useState } from 'react';
import type { AuthUser } from '@merkwort/core';
import { auth } from '../services';

export function Login({ onDone }: { onDone: (u: AuthUser) => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <main className="wrap narrow">
      <h1>Merkwort</h1>
      <p className="sub">Anmelden, damit iPad und iPhone denselben Stand haben.</p>
      <section className="panel">
        <button className="btn primary wide" disabled={busy} onClick={() => run(async () => onDone(await auth.signInWithPasskey()))}>
          Mit Passkey anmelden (Face ID)
        </button>
        <div className="or">oder per E-Mail-Code</div>
        {step === 'email' ? (
          <form onSubmit={e => { e.preventDefault(); run(async () => { await auth.sendEmailCode(email.trim()); setStep('code'); }); }}>
            <input type="email" required autoComplete="email" placeholder="E-Mail" value={email} onChange={e => setEmail(e.target.value)} />
            <button className="btn wide" disabled={busy}>Code senden</button>
          </form>
        ) : (
          <form onSubmit={e => { e.preventDefault(); run(async () => onDone(await auth.verifyEmailCode(email.trim(), code.trim()))); }}>
            <input inputMode="numeric" autoComplete="one-time-code" placeholder="6-stelliger Code" value={code} onChange={e => setCode(e.target.value)} />
            <button className="btn wide" disabled={busy}>Anmelden</button>
            <button type="button" className="btn ghost wide" onClick={() => setStep('email')}>Andere E-Mail</button>
          </form>
        )}
        {err && <p className="err">{err}</p>}
      </section>
      <p className="sub">Nach der ersten Anmeldung kannst du einen Passkey hinzufügen. Danach reicht Face ID.</p>
    </main>
  );
}
