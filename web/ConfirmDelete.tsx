// Asks before deleting tasks or notes, in place of the browser's own window.
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { useT } from './i18n';

export type DeleteRequest = {
  title: string;
  /** What else goes away with it. */
  detail?: string;
  /** Asks "This one" or "All" of a repeating task. */
  repeating?: boolean;
  /** Takes the focus when the element that had it is gone. */
  fallback: string;
  /** `scope` is set only when `repeating`. */
  run: (scope?: 'one' | 'all') => Promise<unknown>;
};

export function ConfirmDelete({ request, close }: { request: DeleteRequest; close: () => void }) {
  const t = useT();
  const [returnTo] = useState(() => document.activeElement as HTMLElement | null);
  const running = useRef(false);
  const dialog = useRef<HTMLElement>(null);
  const main = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    main.current?.focus();
    return () => {
      const target = returnTo?.isConnected && returnTo !== document.body
        ? returnTo
        : document.querySelector<HTMLElement>(request.fallback);
      target?.focus({ preventScroll: true });
    };
  }, []);

  function confirm(scope?: 'one' | 'all') {
    if (running.current) return;
    running.current = true;
    void request.run(scope).finally(close);
  }
  // The second click of a double click that opened the dialog must not answer it.
  const once = (event: MouseEvent, answer: () => void) => {
    if (event.detail <= 1) answer();
  };

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Nothing below the dialog reacts to keys.
    event.stopPropagation();
    const onButton = event.target instanceof HTMLButtonElement;
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) return event.preventDefault();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!running.current) close();
    } else if (event.key === 'Enter' && !onButton) {
      event.preventDefault();
      confirm(request.repeating ? 'one' : undefined);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      const buttons = [...dialog.current!.querySelectorAll('button')];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = at < 0 ? 0 : (at + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
      buttons[next].focus();
    }
  }

  return (
    <div
      className="overlay confirm-overlay"
      onKeyDown={onKeyDown}
      onMouseDown={(event) => event.target === event.currentTarget && event.preventDefault()}
      onClick={(event) => event.target === event.currentTarget && !running.current && once(event, close)}
    >
      <section ref={dialog} className="modal panel confirm-delete" role="dialog" aria-modal="true"
        aria-labelledby="confirm-delete-title" tabIndex={-1}>
        <h2 id="confirm-delete-title">{request.title}</h2>
        {request.detail && <p>{request.detail}</p>}
        <div className="modal-actions">
          <button type="button" className="button subtle" onClick={(event) => once(event, close)}>
            {t('remove.cancel')}
          </button>
          {request.repeating ? (
            <>
              <button type="button" className="button danger" onClick={(event) => once(event, () => confirm('all'))}>
                {t('repeat.all')}
              </button>
              <button type="button" ref={main} className="button danger"
                onClick={(event) => once(event, () => confirm('one'))}>
                {t('repeat.one')}
              </button>
            </>
          ) : (
            <button type="button" ref={main} className="button danger"
              onClick={(event) => once(event, () => confirm())}>
              {t('common.delete')}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
