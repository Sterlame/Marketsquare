import type { Claim } from '../api/types';
import { front, Art, CondTag, Empty, Loading, NeedLogin, day, money, plural, printing, useBusy, useLoad, useMarket } from '../ui/bits';

export const claimSum = (l: Claim[]) => (l.some((k) => k.est) ? '~' : '') + money(l.reduce((t, k) => t + k.qty * k.price, 0));
export const ClaimRow = ({ k, sub, children }: { k: Claim; sub?: React.ReactNode; children?: React.ReactNode }) => <div className="gg-item"><Art id={k.card.card_id} name={k.card.name} tiny /><div><b>{k.qty > 1 && `${k.qty} × `}{front(k.card.name)}</b><div className="gg-dim gg-small">{printing(k.card)} <CondTag c={k.card.cond} /></div>{sub}</div><b className="gg-num gg-cad">{k.est && '~'}{money(k.price * k.qty)}</b>{children && <div className="acts">{children}</div>}</div>;
const WORD = { held: 'Dibs', sold: 'Bought', traded: 'Traded', cleared: 'Cleared by the seller', cancelled: 'You cancelled', expired: 'Ran out' };

export function MyDibs() {
  const { api, user, me, go } = useMarket(), { busy, run } = useBusy();
  const l = useLoad(async () => (user && me.name ? (await api.claims()).filter((k) => k.role === 'buyer') : []), [api, user?.id, me.name]);
  if (!user) return <NeedLogin>Your dibs are kept with your account.</NeedLogin>;
  if (!l.data) return <Loading error={l.error} retry={l.reload} what="Fetching your dibs" />;
  const held = l.data.filter((k) => k.status === 'held'), past = l.data.filter((k) => k.status !== 'held');
  if (!l.data.length) return <Empty icon="seal" title="No dibs yet" action={<button className="gg-btn main" onClick={() => go('/')}>Browse the stalls</button>}>Add cards to your basket at any stall and call dibs on them.</Empty>;
  const by = new Map<string, Claim[]>(); held.forEach((k) => by.set(k.who, [...(by.get(k.who) || []), k]));
  return <div className="gg-wrap gg-narrow">
    {[...by].map(([who, k]) => <section className="gg-block" key={who}><h2>From {who}</h2><p className="gg-num" style={{ margin: '4px 0 12px' }}><b>{plural(k.reduce((t, x) => t + x.qty, 0), 'card')}, {claimSum(k)} CAD</b> to settle in person{k[0].area && `, ${k[0].area}`}</p>{k.map((x) => <ClaimRow key={x.id} k={x} sub={<div className="gg-small gg-dim">Yours until {day(x.expires)}</div>}><button className="gg-btn sm" disabled={busy} onClick={() => run(async () => { await api.setClaims([x.id], 'cancelled'); await l.reload(); }, 'Dibs cancelled')}>Cancel dibs</button></ClaimRow>)}</section>)}
    {past.length > 0 && <section className="gg-block"><h2 style={{ marginBottom: 12 }}>Earlier</h2>{past.map((x) => <ClaimRow key={x.id} k={x} sub={<div className="gg-small"><b>{WORD[x.status]}</b>, {x.who}, {day(x.updated)}</div>} />)}</section>}
  </div>;
}
