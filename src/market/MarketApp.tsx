import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MarketApi } from './api/types';
import { Field, MarketCtx, NeedLogin, useBusy, useMarket, type Ctx, type MarketUser } from './ui/bits';
import { Icon } from './ui/Icons';
import { Row } from './screens/Row';
import { Stall } from './screens/Stall';
import { Iso } from './screens/Iso';
import { Inbox, draft } from './screens/Inbox';
import { MyDibs } from './screens/MyDibs';
import { MyStall } from './screens/MyStall';
import { Sell } from './screens/Sell';
import { Shop } from './screens/Shop';
import { Trades } from './screens/Trades';
import './market.css';

export interface MarketAppProps {
  api: MarketApi;
  /** The signed-in member, or null. Only the id is used. */
  user: MarketUser | null;
  /** Where we are inside the market: "/", "/s/<stall>", "/s/<stall>/<card>", "/shop", "/sell", "/iso", "/dibs", "/mine/<tab>", "/trades", "/inbox/<person>". */
  path: string;
  navigate: (to: string) => void;
  /** Send the visitor to the host's sign-in screen. */
  onSignIn: () => void;
  /** 'dark' is the default. 'parchment' is the same design for a light page. */
  theme?: 'dark' | 'parchment';
}
const TABS = [['/', 'Market', 'stall'], ['/iso', 'ISO', 'spyglass'], ['/dibs', 'My dibs', 'seal'], ['/mine', 'My stall', 'chest'], ['/trades', 'Trades', 'scales'], ['/inbox', 'Inbox', 'letter']] as const;

/** The whole market. It brings its own styles, and gets its user, router and backend from the host app. */
export function MarketApp({ api, user, path, navigate, onSignIn, theme = 'dark' }: MarketAppProps) {
  const [me, setMe] = useState<Ctx['me'] | null>(null), [msg, setMsg] = useState(''), pop = useRef<HTMLDivElement>(null), [todo, setTodo] = useState({ sell: 0, trade: 0, iso: 0, msg: 0 }), known = useRef<number | null>(null), knownMsg = useRef<number | null>(null), [tick, setTick] = useState(0);
  const refreshMe = useCallback(async () => { try { setMe(user ? await api.me() : { name: null, slug: null }); } catch { setMe({ name: null, slug: null }); } }, [api, user?.id]);
  useEffect(() => { setMe(null); refreshMe(); }, [refreshMe]);
  // Badges, refreshed as you move around, when you come back to the tab, and every two minutes while it's open.
  useEffect(() => {
    if (!user || !me?.name) { known.current = null; knownMsg.current = null; return setTodo({ sell: 0, trade: 0, iso: 0, msg: 0 }); }
    let on = true;
    Promise.all([me.slug ? api.claims() : [], api.trades(), api.alerts(), api.threads().catch(() => [])]).then(([k, t, a, m]) => {
      if (!on) return;
      const fresh = a.filter((x) => x.unseen && !x.gone);
      if (known.current !== null && fresh.length > known.current && path !== '/iso') setMsg(fresh[0].kind === 'have' ? `${fresh[0].who} has ${fresh[0].name}` : `${fresh[0].name} just turned up at ${fresh[0].stall}`);
      known.current = fresh.length;
      const news = m.filter((x) => x.unread), msgs = news.reduce((n, x) => n + x.unread, 0);
      if (knownMsg.current !== null && msgs > knownMsg.current && !path.startsWith('/inbox')) setMsg(`${news[0].who}: ${news[0].last.length > 80 ? news[0].last.slice(0, 78) + '…' : news[0].last}`);
      knownMsg.current = msgs;
      setTodo({ msg: msgs, sell: k.filter((x) => x.role === 'seller' && x.status === 'held').length, trade: t.filter((x) => x.my_turn).length, iso: path === '/iso' ? 0 : fresh.length });
    }).catch(() => {});
    return () => { on = false; };
  }, [api, user?.id, me?.name, me?.slug, path, tick]);
  useEffect(() => { const go = () => document.visibilityState === 'visible' && setTick((n) => n + 1), t = setInterval(go, 120000); document.addEventListener('visibilitychange', go); return () => { clearInterval(t); document.removeEventListener('visibilitychange', go); }; }, []);
  useEffect(() => { if (!msg) return; const p = pop.current as any; try { p?.hidePopover?.(); p?.showPopover?.(); } catch { /* older browsers show it in place */ } const t = setTimeout(() => { setMsg(''); try { p?.hidePopover?.(); } catch { /* already gone */ } }, 3800); return () => clearTimeout(t); }, [msg]);
  useEffect(() => { if (msg) setTick((n) => n + 1); }, [msg]);
  const go = useCallback((to: string) => { navigate(to); window.scrollTo(0, 0); }, [navigate]);
  const poke = useCallback(() => setTick((n) => n + 1), []), dm = useCallback<Ctx['dm']>((person, about) => { if (!user) return onSignIn(); draft.to = person; draft.about = about; go('/inbox/' + person); }, [user, onSignIn, go]);
  const ctx = useMemo<Ctx>(() => ({ api, user, me: me || { name: null, slug: null }, path, go, dm, poke, signIn: onSignIn, toast: setMsg, refreshMe }), [dm, poke, api, user, me, path, go, onSignIn, refreshMe]);
  const p = path.split('/').filter(Boolean), tab = !p[0] || ['s', 'shop', 'sell'].includes(p[0]) ? '/' : '/' + p[0];
  const needName = user && me && !me.name && tab !== '/';
  return <MarketCtx.Provider value={ctx}><div className={'gg-market ' + theme}>
    <nav className="gg-nav" aria-label="Market"><div className="gg-wrap gg-tabs">{TABS.map(([to, t, I]) => { const n = to === '/mine' ? todo.sell : to === '/iso' ? todo.iso : to === '/trades' ? todo.trade : to === '/inbox' ? todo.msg : 0; return <button key={to} className="gg-tab" aria-current={tab === to ? 'page' : undefined} onClick={() => go(to)}><Icon name={I} />{t}{n > 0 && <span className="gg-badge">{n}</span>}</button>; })}</div></nav>
    <main>{!me ? <div style={{ minHeight: '60vh' }} /> : needName ? <NameForm /> : tab === '/iso' ? <Iso /> : tab === '/dibs' ? <MyDibs /> : tab === '/mine' ? <MyStall tab={p[1] || ''} dibs={todo.sell} /> : tab === '/inbox' ? <Inbox who={p[1]} /> : tab === '/trades' ? <Trades rest={p.slice(1)} /> : p[0] === 's' && p[1] ? <Guard><Stall key={p[1]} slug={p[1]} card={p[2]} /></Guard> : p[0] === 'shop' ? <Guard><Shop /></Guard> : p[0] === 'sell' ? <Guard><Sell /></Guard> : <Row />}</main>
    <div ref={pop} className="gg-toast" {...({ popover: 'manual' } as any)}>{msg && <div role="status">{msg}</div>}</div>
  </div></MarketCtx.Provider>;
}
/** Signed in but nameless: ask before they can call dibs, since the name goes on the card. */
function Guard({ children }: { children: React.ReactNode }) { const { user, me } = useMarket(); return user && !me.name ? <NameForm /> : <>{children}</>; }
function NameForm() {
  const { api, refreshMe, user } = useMarket(), { busy, run } = useBusy(), [n, setN] = useState('');
  if (!user) return <NeedLogin>You'll need an account for this.</NeedLogin>;
  return <form className="gg-wrap gg-narrow gg-block gg-stack" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.saveName(n.trim()); await refreshMe(); }); }}><h1 className="gg-title">What should people call you?</h1><p className="gg-dim">This shows on cards you call dibs on and at your stall. Use a name your playgroup knows.</p><Field label="Display name"><input required minLength={2} maxLength={30} value={n} onChange={(e) => setN(e.target.value)} /></Field><button className="gg-btn main" disabled={busy}>Save name</button></form>;
}
