import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

export function SignIn({ db, mode, done }: { db: SupabaseClient; mode: 'in' | 'reset'; done: () => void }) {
  const [view, setView] = useState<'in' | 'up' | 'forgot' | 'reset'>(mode), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null), [busy, setBusy] = useState(false);
  const back = location.origin + location.pathname, google = import.meta.env.VITE_GOOGLE_SIGN_IN === 'true';
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const r = view === 'in' ? await db.auth.signInWithPassword({ email, password: pw }) : view === 'up' ? await db.auth.signUp({ email, password: pw, options: { emailRedirectTo: back } }) : view === 'forgot' ? await db.auth.resetPasswordForEmail(email, { redirectTo: back }) : await db.auth.updateUser({ password: pw });
    setBusy(false);
    if (r.error) return setMsg({ t: r.error.message, err: true });
    if (view === 'forgot') return setMsg({ t: 'Check your email for a link to set a new password.' });
    if (view === 'up' && !(r.data as any).session) return setMsg({ t: 'Check your email and open the link to finish signing up.' });
    done();
  };
  const T = { in: 'Welcome back', up: 'Create an account', forgot: 'Reset your password', reset: 'Choose a new password' }, B = { in: 'Sign in', up: 'Create account', forgot: 'Send reset link', reset: 'Save password' };
  return <div className="gg-market"><div className="gg-wrap" style={{ maxWidth: 440, paddingTop: 34 }}><form className="gg-panel gg-stack" onSubmit={submit}><h1 className="gg-title" style={{ fontSize: 27 }}>{T[view]}</h1>
    {view !== 'reset' && <label className="gg-field"><span>Email</span><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>}
    {view !== 'forgot' && <label className="gg-field"><span>Password</span><input type="password" required minLength={view === 'in' ? 1 : 8} autoComplete={view === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} /></label>}
    {msg && <div className={'gg-note' + (msg.err ? ' err' : '')} role="status">{msg.t}</div>}
    <button className="gg-btn main" style={{ width: '100%' }} disabled={busy}>{B[view]}</button>
    {google && (view === 'in' || view === 'up') && <button type="button" className="gg-btn" style={{ width: '100%' }} onClick={() => db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back } })}>Continue with Google</button>}
    {view !== 'reset' && <div className="gg-row">{view !== 'in' && <button type="button" className="gg-btn quiet" onClick={() => { setView('in'); setMsg(null); }}>I have an account</button>}{view === 'in' && <><button type="button" className="gg-btn quiet" onClick={() => { setView('up'); setMsg(null); }}>Create an account</button><button type="button" className="gg-btn quiet" onClick={() => { setView('forgot'); setMsg(null); }}>Forgot password?</button></>}</div>}
  </form><button className="gg-btn quiet" style={{ marginTop: 10 }} onClick={done}>Back to the market</button></div></div>;
}
