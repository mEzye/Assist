// Asks before deleting, in a small panel at the place of the click.
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { useT } from './i18n';
import { ice } from './ice/ice';
import { Popover } from './Popover';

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
  const fallback = () => document.querySelector<HTMLElement>(request.fallback);
  const [anchor] = useState(() => {
    const focused = document.activeElement;
    return focused instanceof HTMLElement && focused !== document.body ? focused : fallback() ?? document.body;
  });
  const running = useRef(false);
  useEffect(() => () => {
    if (!anchor.isConnected) fallback()?.focus({ preventScroll: true });
  }, []);

  return (
    <Popover title={request.title} compact anchor={anchor} close={close}>
      {(dismiss) => {
        // The second click of a double click that opened the panel must not answer it.
        const answer = (scope?: 'one' | 'all') => (event: MouseEvent) => {
          if (event.detail > 1 || running.current) return;
          running.current = true;
          void request.run(scope).finally(dismiss);
        };
        return (
          // Nor must the key that opened it while it is held.
          <div className="confirm-delete" onKeyDown={(event) => event.repeat && event.preventDefault()}>
            <strong>{request.title}</strong>
            {request.detail && <p>{request.detail}</p>}
            <div data-ice="group" ref={ice}>
              <button type="button" className="ice-cell" data-text onClick={(event) => event.detail <= 1 && dismiss()}>
                {t('remove.cancel')}
              </button>
              {request.repeating && (
                <button type="button" className="ice-cell" data-text data-danger="" onClick={answer('all')}>{t('repeat.all')}</button>
              )}
              <button type="button" className="ice-cell" data-text data-danger="" data-first
                onClick={answer(request.repeating ? 'one' : undefined)}>
                {t(request.repeating ? 'repeat.one' : 'common.delete')}
              </button>
            </div>
          </div>
        );
      }}
    </Popover>
  );
}
