import { useId } from 'react';

/* Engraved brass: one metal, lit from above like the corners on the card slots. Each icon is a silhouette (d) with lines cut
   into it (cut), and sometimes a boss drawn over the top. To use other artwork, return an <img> from Icon for each name. */
interface Glyph { d: string; cut: string; /** cut is brass wire, not a groove */ wire?: boolean; boss?: string; mark?: string; turn?: number }
const GLYPHS = {
  stall: { d: 'M9 7H39L45 20v2a4.2 4.2 0 0 1-8.4 0 4.2 4.2 0 0 1-8.4 0 4.2 4.2 0 0 1-8.4 0 4.2 4.2 0 0 1-8.4 0A4.2 4.2 0 0 1 3 22v-2zM7 29h4.5v3.5h25V29H41v14h-4.5v-5.5h-25V43H7z', cut: 'M15 7L11.4 20v3M21 7L19.8 20v3M27 7l1.2 13v3M33 7l3.6 13v3' },
  spyglass: { d: 'M2 19.5h9v9H2zM12.5 17.5h12v13h-12zM26 15h14v18H26zM41.5 13H46v22h-4.5z', cut: 'M15 17.5v13M29.5 15v18', turn: -38 },
  seal: { d: 'M10 4h27a4 4 0 0 1 0 8h-2v18.5a8.5 8.5 0 0 0-4 13.5H11a4 4 0 0 1 0-8h2V12h-3a4 4 0 0 1 0-8zM36 32a6.8 6.8 0 1 1 0 13.6A6.8 6.8 0 0 1 36 32z', cut: 'M18 18h12M18 23.5h12M18 29h7M13 12h22', boss: 'M36 32a6.8 6.8 0 1 1 0 13.6A6.8 6.8 0 0 1 36 32z', mark: 'M33 38.8l2.2 2.2 3.8-4.4' },
  chest: { d: 'M4 22.5C4 13 8 8.5 14.5 8.5h19C40 8.5 44 13 44 22.5zM4 25h15v3.5l5 4 5-4V25h15v16H4zM21 21.5h6V27l-3 2.5-3-2.5z', cut: 'M12 9v13.5M36 9v13.5M12 25v16M36 25v16', boss: 'M21 21.5h6V27l-3 2.5-3-2.5z' },
  scales: { d: 'M22.3 10h3.4v27h-3.4zM13 43c0-4.5 5-6 11-6s11 1.5 11 6zM5 11.5h38v3.3H5zM24 3.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM1.5 27h17c0 5-4 7.5-8.5 7.5S1.5 32 1.5 27zM29.5 27h17c0 5-4 7.5-8.5 7.5S29.5 32 29.5 27z', cut: 'M10 14.5L3.5 27M10 14.5L16.5 27M38 14.5L31.5 27M38 14.5L44.5 27', wire: true },
  letter: { d: 'M4 10h40v28H4zM24 21.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12z', cut: 'M4.5 10.5L19 24M43.5 10.5L29 24M4.5 37.5L18.5 28.5M43.5 37.5L29.5 28.5', boss: 'M24 21.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12z' },
  lantern: { d: 'M17.5 11a6.5 6.5 0 0 1 13 0h-3.2a3.3 3.3 0 0 0-6.6 0zM14 11.5h20l2.5 5h-25zM14 18h20l-2.5 19.5h-15zM11.5 39h25v5h-25z', cut: 'M24 21.5c3.5 4 4.8 6.2 4.8 8.7a4.8 4.8 0 0 1-9.6 0c0-2.5 1.3-4.7 4.8-8.7z' },
} satisfies Record<string, Glyph>;
const GROOVE = '#4a2d0d', INK = '#1a1008', LIT = '#ffeeb8';
export type IconName = keyof typeof GLYPHS;
export function Icon({ name, size = 32 }: { name: IconName; size?: number }) {
  const g: Glyph = GLYPHS[name], id = useId().replace(/:/g, ''), brass = `url(#${id})`;
  return <svg className="gg-icon" width={size} height={size} viewBox="0 -1 48 50" fill="none" strokeLinejoin="round" aria-hidden="true">
    <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="4" x2="0" y2="44"><stop stopColor="#f6dd98" /><stop offset=".5" stopColor="#cfa04a" /><stop offset="1" stopColor="#8f6223" /></linearGradient></defs>
    <g transform={g.turn ? `rotate(${g.turn} 24 24)` : undefined}>
      <path d={g.d} fill={brass} stroke={INK} strokeWidth=".9" />
      {g.wire ? <><path d={g.cut} stroke={INK} strokeWidth="3" /><path d={g.cut} stroke="#d9b25c" strokeWidth="1.5" /></> : <><path d={g.cut} transform="translate(.7 .9)" stroke={LIT} opacity=".75" /><path d={g.cut} stroke={GROOVE} strokeWidth="1.8" /></>}
      {g.boss && <path d={g.boss} fill={brass} stroke={GROOVE} strokeWidth="1.8" />}{g.mark && <path d={g.mark} stroke={GROOVE} strokeWidth="2" />}
    </g>
  </svg>;
}
