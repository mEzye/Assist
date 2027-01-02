import type { ButtonHTMLAttributes, Ref } from 'react';
import { useCallback } from 'react';
import { ice } from './ice';
import './ice.css';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>;
  /** The main action. */
  main?: boolean;
  danger?: boolean;
  small?: boolean;
};

/** A button alone. Buttons beside each other are cells of one group, see `ice.ts`. */
export function Button({ ref, main, danger, small, children, ...rest }: Props) {
  const both = useCallback((node: HTMLButtonElement) => {
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
    return ice(node);
  }, [ref]);
  return (
    <button type="button" {...rest} ref={both} data-ice="one" data-main={main || undefined}
      data-danger={danger || undefined} data-size={small ? 's' : undefined}>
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
