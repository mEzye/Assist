import { CSSProperties } from 'react';
import './themeIcon.css';

const rays = [0, 1, 2, 3, 4, 5, 6, 7];

// Sun <-> moon glyph; the motion lives in themeIcon.css and is driven by data-icon / data-phase.
export function ThemeIcon({ dark, phase, onPhaseEnd }: { dark: boolean; phase: boolean; onPhaseEnd: () => void }) {
  return (
    <svg className="theme-icon" data-icon={dark ? 'sun' : 'moon'} data-phase={phase || undefined} onAnimationEnd={onPhaseEnd} width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <mask id="theme-moon-mask" maskUnits="userSpaceOnUse" x="-4" y="-4" width="32" height="32">
          <rect x="-4" y="-4" width="32" height="32" fill="#fff" />
          <g className="theme-bite-move">
            <circle className="theme-bite" cx="7" cy="17" r="6.5" fill="#000" />
          </g>
        </mask>
      </defs>
      <g className="theme-spin">
        <g className="theme-rays" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          {rays.map((i) => (
            <line key={i} className="theme-ray" x1="12" y1="1.5" x2="12" y2="3.5" style={{ '--i': i, rotate: `${i * 45}deg` } as CSSProperties} />
          ))}
        </g>
        <g mask="url(#theme-moon-mask)">
          <circle className="theme-core" cx="12" cy="12" r="4.5" fill="currentColor" />
        </g>
      </g>
    </svg>
  );
}
