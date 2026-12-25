import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useT } from './i18n';

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const t = useT();
  return (
    // The second click of a double click that opened the dialog must not close it.
    <div className="overlay" onClick={(event) => event.detail <= 1 && close()}>
      <section
        className="modal panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close();
        }}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-button quiet" aria-label={t('common.close')} onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
