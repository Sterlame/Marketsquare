// A stall's crest, drawn from a few parts. The database accepts only these: see market_crest_ok in the migration.
import { useId, useState } from 'react';
import { Anchor, Axe, Beer, Bird, Bug, Castle, Cat, Cog, Coins, Crown, Dices, Droplet, Eye, Feather, Fish, Flame, FlaskConical, Gem, Ghost, Hammer, Key, Leaf, Moon, Mountain, PawPrint, Rabbit, Scroll, Shield, Shuffle, Skull, Snowflake, Star, Sun, Swords, TreePine, WandSparkles, Zap } from 'lucide-react';
import { Sheet } from './bits';

export interface CrestSpec { shape: string; pattern: string; a: string; b: string; ink: string; /** An emblem's name, '=' and one or two letters, or 'none'. */ icon: string; /** Emblem size in percent, 50 to 150. Left out at 100. */ size?: number }
const SHAPES: Record<string, { d: string; y: number }> = {
  cape: { d: 'M0 0H100V92L50 116L0 92Z', y: 49 }, shield: { d: 'M0 0H100V58C100 88 76 106 50 116C24 106 0 88 0 58Z', y: 51 }, pennant: { d: 'M0 0H100V116L50 92L0 116Z', y: 47 },
  round: { d: 'M50 8a50 50 0 1 0 0 100a50 50 0 1 0 0-100Z', y: 58 }, hex: { d: 'M50 2L99 30V86L50 114L1 86V30Z', y: 58 },
};
const PATTERNS: Record<string, string> = { plain: '', halves: 'M50 0H100V116H50Z', stripe: 'M34 0H66V116H34Z', sash: 'M0 0H26L100 86V116H74L0 30Z', chevron: 'M0 78L50 42L100 78V116L50 80L0 116Z', quarters: 'M50 0H100V54H50ZM0 54H50V116H0Z', cross: 'M39 0H61V40H100V62H61V116H39V62H0V40H39Z', border: '' };
const ICONS = { flame: Flame, leaf: Leaf, skull: Skull, crown: Crown, gem: Gem, coins: Coins, swords: Swords, axe: Axe, hammer: Hammer, shield: Shield, castle: Castle, key: Key, scroll: Scroll, wand: WandSparkles, flask: FlaskConical, dice: Dices, beer: Beer, cog: Cog, sun: Sun, moon: Moon, star: Star, zap: Zap, droplet: Droplet, snowflake: Snowflake, mountain: Mountain, tree: TreePine, feather: Feather, anchor: Anchor, eye: Eye, ghost: Ghost, cat: Cat, paw: PawPrint, bird: Bird, fish: Fish, rabbit: Rabbit, bug: Bug };
const LOOK: Record<string, string> = { cape: 'Cape', shield: 'Shield', pennant: 'Pennant', round: 'Round', hex: 'Hexagon', plain: 'Plain', halves: 'Halves', stripe: 'Stripe', sash: 'Sash', chevron: 'Chevron', quarters: 'Quarters', cross: 'Cross', border: 'Border' };
const COLOURS = [['#b3451a', 'Ember'], ['#8c1f1f', 'Crimson'], ['#c98a1b', 'Gold'], ['#4b6d30', 'Moss'], ['#1f4d3a', 'Forest'], ['#28637b', 'River'], ['#23375e', 'Navy'], ['#5b3a86', 'Violet'], ['#8a3b63', 'Plum'], ['#5d6672', 'Slate'], ['#1c1916', 'Black'], ['#f3ead6', 'Ivory']];
const pick = <T,>(l: T[]): T => l[Math.floor(Math.random() * l.length)];
export function randomCrest(name = ''): CrestSpec {
  const a = pick(COLOURS.slice(0, 11))[0], b = pick(COLOURS.filter((c) => c[0] !== a))[0];
  return { shape: pick(Object.keys(SHAPES)), pattern: pick(Object.keys(PATTERNS)), a, b, ink: b === '#f3ead6' ? '#1c1916' : '#ffffff', icon: name ? '=' + initial(name) : pick(Object.keys(ICONS)) };
}
const initial = (n: string) => (n.replace(/^the /i, '').trim()[0] || 'M').toUpperCase();

export function Crest({ crest: c, size = 52 }: { crest: CrestSpec; size?: number }) {
  const id = useId(), s = SHAPES[c.shape] || SHAPES.cape, k = (c.size || 100) / 100, I = ICONS[c.icon as keyof typeof ICONS], text = c.icon[0] === '=' ? c.icon.slice(1) : '';
  return <svg className="gg-crest" width={size} height={size * 1.16} viewBox="0 0 100 116" aria-hidden="true">
    <clipPath id={id}><path d={s.d} /></clipPath>
    <g clipPath={`url(#${id})`}><path d={s.d} fill={c.a} />{PATTERNS[c.pattern] && <path d={PATTERNS[c.pattern]} fill={c.b} />}{c.pattern === 'border' && <path d={s.d} fill="none" stroke={c.b} strokeWidth="20" />}<path d={s.d} fill="none" stroke="#fff" strokeOpacity=".2" strokeWidth="4" />
      {I ? <I x={50 - 26 * k} y={s.y - 26 * k} width={52 * k} height={52 * k} color={c.ink} strokeWidth={2} /> : text && <text x="50" y={s.y} fill={c.ink} textAnchor="middle" dominantBaseline="central" fontSize={(text.length > 1 ? 42 : 58) * k} fontWeight="700" fontFamily="Almendra, Georgia, serif">{text}</text>}</g>
  </svg>;
}

export function CrestEditor({ value, name, save, close }: { value: CrestSpec; name: string; save: (c: CrestSpec) => void; close: () => void }) {
  const [c, set] = useState(value), up = (p: Partial<CrestSpec>) => set({ ...c, ...p }), letters = c.icon[0] === '=' ? c.icon.slice(1) : '';
  const row = (k: 'shape' | 'pattern', l: string[]) => <section><h3>{k === 'shape' ? 'Shape' : 'Pattern'}</h3><div className="gg-opts">{l.map((x) => <button key={x} type="button" aria-pressed={c[k] === x} aria-label={LOOK[x]} title={LOOK[x]} onClick={() => up({ [k]: x })}><Crest crest={{ ...c, [k]: x, icon: k === 'shape' ? c.icon : 'none' }} size={34} /></button>)}</div></section>;
  const colour = (k: 'a' | 'b' | 'ink', label: string) => <section><h3>{label}</h3><div className="gg-cols-pick">{(k === 'ink' ? [['#ffffff', 'White'], ...COLOURS] : COLOURS).map(([v, t]) => <button key={v} type="button" aria-label={t} title={t} aria-pressed={c[k] === v} style={{ background: v }} onClick={() => up({ [k]: v })} />)}<label title="Any colour"><input type="color" value={c[k]} aria-label={`${label}, any colour`} onChange={(e) => up({ [k]: e.target.value.toLowerCase() })} /></label></div></section>;
  return <Sheet wide title="Your crest" onClose={close} foot={<><button className="gg-btn" onClick={() => set(randomCrest())}><Shuffle size={18} />Surprise me</button><button className="gg-btn main" onClick={() => save(c)}>Use this crest</button></>}>
    <div className="gg-crest-ed"><div className="pv"><Crest crest={c} size={132} /><Crest crest={c} size={40} /></div>
      <div className="gg-fset">{row('shape', Object.keys(SHAPES))}{row('pattern', Object.keys(PATTERNS))}{colour('a', 'Main colour')}{c.pattern !== 'plain' && colour('b', 'Second colour')}
        <section><h3>Emblem</h3><div className="gg-opts"><button type="button" className="gg-small" aria-pressed={c.icon === 'none'} onClick={() => up({ icon: 'none' })}>None</button>{Object.entries(ICONS).map(([k, I]) => <button key={k} type="button" aria-label={k} title={k} aria-pressed={c.icon === k} onClick={() => up({ icon: k })}><I size={22} /></button>)}</div>
          <label className="gg-row" style={{ marginTop: 10 }}><span className="gg-small">Or one or two letters</span><input style={{ width: 76, textAlign: 'center' }} maxLength={2} value={letters} placeholder={initial(name)} onChange={(e) => up({ icon: '=' + (e.target.value.trim().toUpperCase() || initial(name)) })} /></label></section>
        {c.icon !== 'none' && <><section><h3><label htmlFor="gg-emblem">Emblem size</label></h3><div className="gg-row" style={{ flexWrap: 'nowrap' }}><input id="gg-emblem" className="gg-grow" type="range" min={50} max={150} step={5} value={c.size || 100} onChange={(e) => { const n = Number(e.target.value); up({ size: n === 100 ? undefined : n }); }} /><span className="gg-num gg-dim" style={{ width: 48, textAlign: 'right' }}>{c.size || 100}%</span></div></section>{colour('ink', 'Emblem colour')}</>}</div></div>
  </Sheet>;
}
