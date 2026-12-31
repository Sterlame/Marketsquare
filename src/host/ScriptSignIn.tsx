import { useState } from 'react';
import type { ScriptAuth } from '../market/api/appsScript';

/** Sign-in for the Google Sheet backend: a name and password, plus an invite code the first time. */
export function ScriptSignIn({ auth, invite, done }: { auth: ScriptAuth; invite: string; done: () => void }) {
  const [view, setView] = useState<'in' | 'up' | 'forgot'>(invite ? 'up' : 'in'), [name, setName] = useState(''), [pw, setPw] = useState(''), [code, setCode] = useState(invite), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = (v: typeof view) => { setView(v); setErr(''); setCode(v === 'up' ? invite : ''); };
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await (view === 'in' ? auth.signIn(name, pw) : view === 'up' ? auth.join(name, pw, code) : auth.reset(name, pw, code)); done(); } catch (x) { setErr(x instanceof Error ? x.message : 'Something went wrong. Try again.'); } setBusy(false); };
  return <div className="gg-market"><div className="gg-wrap" style={{ maxWidth: 440, paddingTop: 34 }}><form className="gg-panel gg-stack" onSubmit={submit}><h1 className="gg-title" style={{ fontSize: 32 }}>{{ in: 'Welcome back', up: 'Create an account', forgot: 'Set a new password' }[view]}</h1>
    {view === 'forgot' && <p className="gg-dim">Ask whoever runs this market for a reset code, then use it here.</p>}
    <label className="gg-field"><span>Name</span><input required minLength={2} maxLength={30} autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} />{view === 'up' && <span className="gg-dim gg-small" style={{ display: 'block', fontWeight: 400, margin: '6px 0 0' }}>Shown at your stall and on cards you call dibs on. You can't change it later.</span>}</label>
    {view !== 'in' && <label className="gg-field"><span>{view === 'up' ? 'Invite code' : 'Reset code'}</span><input required={view === 'forgot'} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /></label>}
    <label className="gg-field"><span>{view === 'forgot' ? 'New password' : 'Password'}</span><input type="password" required minLength={view === 'in' ? 1 : 8} autoComplete={view === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
    {err && <div className="gg-note err" role="alert">{err}</div>}
    <button className="gg-btn main" style={{ width: '100%' }} disabled={busy}>{busy ? 'One moment' : { in: 'Sign in', up: 'Create account', forgot: 'Save password' }[view]}</button>
    <div className="gg-row">{view !== 'in' && <button type="button" className="gg-btn quiet" onClick={() => go('in')}>I have an account</button>}{view === 'in' && <><button type="button" className="gg-btn quiet" onClick={() => go('up')}>Create an account</button><button type="button" className="gg-btn quiet" onClick={() => go('forgot')}>Forgot password?</button></>}</div>
  </form><button className="gg-btn quiet" style={{ marginTop: 10 }} onClick={done}>Back to the market</button></div></div>;
}
