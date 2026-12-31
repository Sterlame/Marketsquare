// Private messages between two members: buyers asking sellers, and sellers answering.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import type { About, Message } from '../api/types';
import { Art, Empty, Loading, NeedLogin, errText, front, printing, useLoad, useMarket } from '../ui/bits';

/** What the next message is about, set by whichever button opened the conversation. */
export const draft: { to: string; about?: About } = { to: '' };
const when = (d: string) => { const x = new Date(d), today = new Date().toDateString() === x.toDateString(); return today ? x.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }) : x.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }); };

export function Inbox({ who }: { who?: string }) {
  const { api, user, me, go } = useMarket(), l = useLoad(async () => (user && me.name && !who ? api.threads() : []), [api, user?.id, me.name, who]);
  if (!user) return <NeedLogin>Messages are between you and one other member.</NeedLogin>;
  if (who) return <Thread key={who} id={who} />;
  if (!l.data) return <Loading error={l.error} retry={l.reload} what="Fetching your messages" />;
  return <div className="gg-wrap gg-narrow"><h1 className="gg-title" style={{ padding: '26px 0 14px' }}>Messages</h1>
    {!l.data.length ? <Empty icon="letter" title="No messages yet" action={<button className="gg-btn main" onClick={() => go('/')}>Browse the stalls</button>}>Open any card and choose "Ask about this card" to write to its seller.</Empty> :
      l.data.map((t) => <button key={t.id} className="gg-item pick gg-thread" onClick={() => go('/inbox/' + t.id)}><span><b>{t.who}</b><span className={'ln' + (t.unread ? ' new' : '')}>{t.mine && 'You: '}{t.last}</span></span><span className="gg-dim gg-small">{when(t.at)}{t.unread > 0 && <><br /><span className="gg-badge">{t.unread}</span></>}</span></button>)}
  </div>;
}

function Thread({ id }: { id: string }) {
  const { api, go, toast, poke } = useMarket(), l = useLoad(() => api.messages(id), [api, id]), [text, setText] = useState(''), [about, setAbout] = useState(draft.to === id ? draft.about : undefined), [sending, setSending] = useState<Message[]>([]), end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  const list = [...(l.data?.list || []), ...sending], n = list.length, theirs = l.data?.list.filter((m) => !m.mine).length || 0;
  useEffect(() => { draft.to = ''; draft.about = undefined; }, []);
  useLayoutEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [n, !!about]);
  useEffect(() => { if (theirs) api.readThread(id).then(poke).catch(() => {}); }, [theirs, id, api]);
  // Look for replies while the conversation is on screen.
  useEffect(() => { const t = setInterval(() => document.visibilityState === 'visible' && l.reload(), 15000); return () => clearInterval(t); }, [api, id]);
  if (!l.data) return <Loading error={l.error} retry={l.reload} what="Opening the conversation" />;
  const send = async () => {
    const body = text.trim(); if (!body) return;
    const m: Message = { id: 'new' + Date.now(), mine: true, body, at: new Date().toISOString(), about }, a = about; setSending((s) => [...s, m]); setText(''); setAbout(undefined);
    try { await api.send(id, body, a); await l.reload(); } catch (e) { toast(errText(e)); setText(body); setAbout(a); }
    setSending((s) => s.filter((x) => x.id !== m.id)); box.current?.focus();
  };
  return <div className="gg-wrap gg-narrow gg-chat" ref={end}>
    <div className="top"><button className="gg-x" aria-label="All messages" onClick={() => go('/inbox')}><ChevronLeft /></button><h1 className="gg-title">{l.data.who}</h1>{l.data.slug && <button className="gg-btn sm" onClick={() => go('/s/' + l.data!.slug)}>See stall</button>}</div>
    <div className="ls" aria-live="polite">{!n && <p className="gg-dim" style={{ textAlign: 'center' }}>Say hello, ask about condition, or sort out where to meet.</p>}
      {list.map((m) => <div key={m.id} className={'gg-msg' + (m.mine ? ' mine' : '')}>{m.about && <Card a={m.about} open={m.about.slug && m.about.item ? () => go(`/s/${m.about!.slug}/${m.about!.item}`) : undefined} />}<p>{m.body}</p><time>{m.id.startsWith('new') ? 'Sending' : when(m.at)}</time></div>)}</div>
    <form className="cp" onSubmit={(e) => { e.preventDefault(); send(); }}>{about && <div className="ab"><Card a={about} /><button type="button" className="gg-x" aria-label="Don't mention this card" onClick={() => setAbout(undefined)}><X size={18} /></button></div>}
      <div className="in"><textarea ref={box} rows={1} maxLength={1000} value={text} aria-label={`Message to ${l.data.who}`} placeholder={`Message ${l.data.who}`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(); } }} /><button className="gg-btn main" disabled={!text.trim()}>Send</button></div>
      <p className="gg-dim gg-small">Don't send passwords or bank details. Whoever runs the market can read messages.</p></form>
  </div>;
}
const Card = ({ a, open }: { a: About; open?: () => void }) => { const x = <><Art id={a.card_id} name={a.name} tiny /><span><b>{front(a.name)}</b><br /><span className="gg-small">{printing(a)}</span></span></>; return open ? <button type="button" className="gg-about" onClick={open}>{x}</button> : <div className="gg-about">{x}</div>; };
