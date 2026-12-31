// A thin stand-in for the site this will live in: header, sign-in and routing. None of it moves to the real site.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { MarketApp, createAppsScript, createSupabaseApi } from '../market';
import { DEMO_USERS, createDemoApi } from '../market/api/demo';
import { SignIn } from './SignIn';
import { ScriptSignIn } from './ScriptSignIn';
import { SCRIPT_URL } from './config';
import './host.css';
import logo from './logo.svg';

const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const db: SupabaseClient | null = url && key ? createClient(url, key) : null;
// Supabase if it's set up, else the Google Sheet, else the sample market.
const sheet = !db && SCRIPT_URL ? createAppsScript(SCRIPT_URL) : null, live = !!(db || sheet);
const here = () => { const h = location.hash; return h.startsWith('#/') ? decodeURIComponent(h.slice(1)) : '/'; };

export function App() {
  const [path, setPath] = useState(here), [user, setUser] = useState<{ id: string } | null | undefined>(db ? undefined : sheet?.auth.user() ? { id: sheet.auth.user()! } : null), [invite, setInvite] = useState(''), [signing, setSigning] = useState<false | 'in' | 'reset'>(false);
  useEffect(() => { const f = () => setPath(here()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { if (!db) return; const s = db.auth.onAuthStateChange((ev, x) => { setUser((u) => (x ? (u?.id === x.user.id ? u : { id: x.user.id }) : null)); if (ev === 'PASSWORD_RECOVERY') setSigning('reset'); else if (ev === 'SIGNED_IN') setSigning((v) => (v === 'reset' ? v : false)); }); return () => s.data.subscription.unsubscribe(); }, []);
  useEffect(() => sheet?.auth.onChange(() => { const id = sheet.auth.user(); setUser(id ? { id } : null); if (id) setInvite(''); }), []);
  // An invite link looks like #/join/CODE
  useEffect(() => { const m = /^\/join\/([\w-]+)/.exec(path); if (m && sheet) { setInvite(m[1].toUpperCase()); setSigning('in'); location.hash = '/'; } }, [path]);
  const [demo] = useState(() => ({ uid: null as string | null }));
  const api = useMemo(() => (db ? createSupabaseApi(db) : sheet ? sheet.api : createDemoApi(() => demo.uid)), [demo]);
  const as = (id: string | null) => { demo.uid = id; setUser(id ? { id } : null); };
  const navigate = useCallback((to: string) => { location.hash = to; setSigning(false); }, []);
  const onSignIn = useCallback(() => { if (live) setSigning('in'); else { demo.uid = 'mira'; setUser({ id: 'mira' }); } }, [demo]);
  return <>
    {!live && <div className="host-demo"><span>Sample market. You are</span><select aria-label="View as" value={user?.id || ''} onChange={(e) => as(e.target.value || null)}><option value="">a visitor</option>{DEMO_USERS.map((u) => <option key={u.id} value={u.id}>{u.name}, {u.label}</option>)}</select></div>}
    <header className="host-top"><a href="#/" className="host-name" onClick={() => setSigning(false)}><img src={logo} alt="Market Square" width="247" height="46" /></a>{live && user !== undefined && (user ? <button onClick={() => (db ? db.auth.signOut() : sheet!.auth.signOut())}>Sign out</button> : <button onClick={() => setSigning('in')}>Sign in</button>)}</header>
    {user === undefined ? null : signing && db ? <SignIn db={db} mode={signing} done={() => setSigning(false)} /> : signing && sheet ? <ScriptSignIn auth={sheet.auth} invite={invite} done={() => setSigning(false)} /> : <MarketApp api={api} user={user} path={path} navigate={navigate} onSignIn={onSignIn} />}
    <footer className="host-foot">Card data and images from Scryfall. Prices from Face to Face Games. Unofficial fan content, not approved or endorsed by Wizards of the Coast.</footer>
  </>;
}
