import type { ButtonHTMLAttributes } from 'react';
import { ice } from './ice';
import './ice.css';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** The main action. */
  main?: boolean;
  small?: boolean;
};

/** A button alone. Buttons beside each other are cells of one group, see `ice.ts`. */
export function Button({ main, small, children, ...rest }: Props) {
  return (
    <button type="button" {...rest} ref={ice} data-ice="one" data-main={main || undefined} data-size={small ? 's' : undefined}>
      <span className="ice-cell">{children}</span>
    </button>
  );
}

export function Switch({ checked, label, busy, onChange }: {
  checked: boolean;
  label: string;
  busy?: boolean;
  onChange: () => void;
}) {
  return (
    <button type="button" role="switch" data-ice="switch" ref={ice} aria-checked={checked} aria-label={label}
      aria-busy={busy || undefined} onClick={() => busy || onChange()}>
      <span className="ice-cell" /><span className="ice-cell" />
    </button>
  );
}
