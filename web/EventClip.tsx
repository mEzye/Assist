import { useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { useT } from './i18n';

// The wire of a paperclip: the outer loop and the top arc are in front of the card, the inner loop behind it.
const outer = 'M2 10V22.5a5 5 0 0 0 10 0V5.75';
const top = 'M12 5.75a3.75 3.75 0 0 0-7.5 0';
const inner = 'M4.5 5.75V20a2.5 2.5 0 0 0 5 0V9.5';

/** The metal of every clip, in the theme's colours. Render once beside the clips. */
export function EventClipDefs() {
  return (
    <svg className="event-clip-defs" width="0" height="0" aria-hidden="true">
      <linearGradient id="event-clip-metal" gradientUnits="userSpaceOnUse" x1="1" x2="13" y1="0" y2="0">
        <stop className="event-clip-hi" />
        <stop className="event-clip-mid" offset=".5" />
        <stop className="event-clip-lo" offset="1" />
      </linearGradient>
    </svg>
  );
}

function Wire({ className, d }: { className?: string; d: string[] }) {
  return (
    <svg className={className} viewBox="0 0 14 30" aria-hidden="true">
      {d.map((path) => <path d={path} key={path} />)}
    </svg>
  );
}

/** The paperclip on the corner of a card: opens the note of the event, or creates it. */
export function EventClip({ item, title, has, className, style, onClick }: {
  /** The key of the task: a right click here is a right click on its card. */
  item: string;
  title: string;
  has: boolean;
  className?: string;
  /** `left` is the right edge of the card, `top` its top. */
  style: CSSProperties;
  onClick: () => void;
}) {
  const t = useT();
  const label = t(has ? 'eventNote.open' : 'eventNote.create', { title });
  const button = useRef<HTMLButtonElement>(null);
  // A point in time has no card to pin to: its clip comes back from the empty end to stand after the text.
  useLayoutEffect(() => {
    const clip = button.current!;
    const card = clip.previousElementSibling as HTMLElement;
    if (!card.classList.contains('point')) return;
    const ends = [...card.querySelectorAll<HTMLElement>(':scope > .board-tag, :scope > .time-task-title, .time-text')]
      .map((text) => text.offsetLeft + text.offsetWidth);
    clip.style.setProperty('--clip-pull', `${Math.max(0, card.offsetWidth - Math.max(...ends) - 27)}px`);
  });
  return (
    <button
      ref={button}
      type="button"
      data-item={item}
      className={['event-clip', !has && 'empty', className].filter(Boolean).join(' ')}
      style={style}
      aria-label={label}
      title={label}
      tabIndex={has ? undefined : -1}
      onClick={(event) => {
        // Not a click on the card or the time scale.
        event.stopPropagation();
        onClick();
      }}
    >
      <span className="event-clip-back"><Wire d={[top, inner]} /></span>
      <span className="event-clip-through"><Wire d={[inner]} /></span>
      <Wire className="event-clip-front" d={[outer, top]} />
    </button>
  );
}
