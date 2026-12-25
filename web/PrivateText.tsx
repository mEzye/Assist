// Text blurred until a click, such as the email in the settings. Shown text can be selected with the mouse.
import { useRef, useState } from 'react';
import { useT } from './i18n';

export function PrivateText({ text }: { text: string }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  const hadSelection = useRef(false);
  const selecting = () => getSelection()?.isCollapsed === false;
  return (
    // Not a <button>: browsers do not let its text be selected.
    <span
      role="button"
      tabIndex={0}
      className={'private-text' + (shown ? ' shown' : '')}
      aria-label={shown ? undefined : t('settings.showEmail')}
      title={t(shown ? 'settings.hideEmail' : 'settings.showEmail')}
      onPointerDown={() => { hadSelection.current = selecting(); }}
      onClick={(event) => {
        // A double click leaves the text shown and selects no word: the first click has hidden it.
        if (event.detail > 1) setShown(true);
        // A drag selects, and a click on a selection only clears it.
        else if (!shown || !(hadSelection.current || selecting())) setShown(!shown);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        setShown(!shown);
      }}
    >
      {text}
    </span>
  );
}
