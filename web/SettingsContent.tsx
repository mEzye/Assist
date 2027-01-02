// What the settings popover holds: Obsidian pairing, notifications, widgets and the account.
import { useEffect, useRef } from 'react';
import { Bell, CircleUser, FileText, Image, Images, LayoutGrid, LogOut, Plus, Shapes, Sparkles, Wind } from 'lucide-react';
import { backdrop, backdrops, glint, hasOwnBackdrop, prepareBackdrops, setGlint, takeOwnBackdrop } from './background';
import { useT } from './i18n';
import { Button, Switch } from './ice/Button';
import { ice, squareButtons } from './ice/ice';
import { motionBlurOff } from './motionBlur';
import { PrivateText } from './PrivateText';
import { api } from './model';
import type { Board, Session } from './model';

export function SettingsContent({
  user,
  board,
  pairCode,
  onPairCode,
  canUsePush,
  pushActive,
  pushBusy,
  onTogglePush,
  onAddWidget,
  pair,
  onError,
}: {
  user: NonNullable<Session['user']>;
  /** The open board; without one there is nothing to pair or lay out. */
  board: Board | undefined;
  pairCode: string;
  onPairCode: (code: string) => void;
  canUsePush: boolean;
  pushActive: boolean;
  pushBusy: boolean;
  onTogglePush: () => void;
  onAddWidget: (from: HTMLElement) => void;
  /** How two widgets lie; unset when the board has another number of them. */
  pair?: { vertical: boolean; turn: () => void; swap: () => void };
  onError: (error: unknown) => void;
}) {
  const t = useT();
  const blurOff = motionBlurOff.use();
  const square = squareButtons.use();
  const behind = backdrop.use();
  const glinting = glint.use();
  useEffect(prepareBackdrops, []);
  const file = useRef<HTMLInputElement>(null);
  const names = { none: 'settings.backgroundNone', assist: 'settings.backgroundAssist', hills: 'settings.backgroundHills', own: 'settings.backgroundOwn' } as const;
  return (
    <>
      <div className="integration">
        <span className="tile-icon lavender">
          <FileText size={18} />
        </span>
        <div>
          <strong>Obsidian</strong>
          <p>{t('settings.obsidianSync')}</p>
        </div>
        <Button
          disabled={!board}
          onClick={() => {
            void api<{ code: string }>('/obsidian/pair', 'POST', {
              boardId: board!.id,
            })
              .then((result) => onPairCode(result.code))
              .catch(onError);
          }}
        >
          {t('settings.getCode')}
        </Button>
      </div>
      {pairCode && (
        <p className="pair-code">
          {t('settings.address')} <code>{location.origin}</code>
          <br />
          {t('settings.code')} <code>{pairCode}</code>
        </p>
      )}
      {canUsePush && (
        <div className="integration">
          <span className="tile-icon mint">
            <Bell size={18} />
          </span>
          <div>
            <strong>{t('settings.notifications')}</strong>
            <p>{t('settings.notificationsFor')}</p>
          </div>
          <Switch checked={pushActive} label={t('settings.notifications')} busy={pushBusy} onChange={onTogglePush} />
        </div>
      )}
      <div className="integration">
        <span className="tile-icon lavender">
          <Images size={18} />
        </span>
        <div>
          <strong>{t('widget.add')}</strong>
          <p>{t('widgets.openHint')}</p>
        </div>
        <Button disabled={!board} onClick={(event) => onAddWidget(event.currentTarget)}>
          <Plus size={16} /> {t('widgets.open')}
        </Button>
      </div>
      {pair && <div className="integration">
        <span className="tile-icon lavender">
          <LayoutGrid size={18} />
        </span>
        <div>
          <strong>{t('settings.layout')}</strong>
          <p>
            {pair.vertical ? t('settings.vertical') : t('settings.horizontal')}
          </p>
        </div>
        <div data-ice="group" ref={ice}>
          <button className="ice-cell" data-text onClick={pair.turn}>
            {t('settings.changeDirection')}
          </button>
          <button className="ice-cell" data-text onClick={pair.swap}>
            {t('widget.swap')}
          </button>
        </div>
      </div>}
      <div className="integration">
        <span className="tile-icon mint">
          <Wind size={18} />
        </span>
        <div>
          <strong>{t('settings.motionBlur')}</strong>
          <p>{t('settings.motionBlurFor')}</p>
        </div>
        <Switch checked={!blurOff} label={t('settings.motionBlur')} onChange={() => motionBlurOff.set(!blurOff)} />
      </div>
      <div className="integration">
        <span className="tile-icon blue">
          <Shapes size={18} />
        </span>
        <div>
          <strong>{t('settings.buttons')}</strong>
          <p>{t('settings.buttonsFor')}</p>
        </div>
        <div data-ice="pick" role="group" aria-label={t('settings.buttons')} ref={ice}>
          {[false, true].map((value) => (
            <button type="button" className="ice-cell" data-text key={String(value)} aria-pressed={square === value}
              onClick={() => squareButtons.set(value)}>
              {t(value ? 'settings.square' : 'settings.round')}
            </button>
          ))}
        </div>
      </div>
      <div className="integration">
        <span className="tile-icon lavender">
          <Image size={18} />
        </span>
        <div>
          <strong>{t('settings.background')}</strong>
          <p>{t('settings.backgroundFor')}</p>
        </div>
        <div data-ice="pick" role="group" aria-label={t('settings.background')} ref={ice}>
          {backdrops.map((value) => (
            <button type="button" className="ice-cell" data-text key={value} aria-pressed={behind === value}
              onClick={async () => {
                if (value !== 'own') return backdrop.set(value);
                // A saved photo is one click away; a click on the chosen one asks for another.
                if (behind !== 'own' && await hasOwnBackdrop()) backdrop.set('own');
                else file.current?.click();
              }}>
              {t(names[value])}
            </button>
          ))}
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = '';
          if (chosen) void takeOwnBackdrop(chosen).catch(() => onError(new Error(t('settings.backgroundFailed'))));
        }} />
      </div>
      <div className="integration">
        <span className="tile-icon mint">
          <Sparkles size={18} />
        </span>
        <div>
          <strong>{t('settings.glint')}</strong>
          <p>{t('settings.glintFor')}</p>
        </div>
        <Switch checked={glinting} label={t('settings.glint')} onChange={() => setGlint(!glinting)} />
      </div>
      <div className="integration">
        <span className="tile-icon blue">
          <CircleUser size={18} />
        </span>
        <div>
          <strong>{user.name}</strong>
          <p><PrivateText text={user.email} /></p>
        </div>
        <Button
          onClick={async () => {
            try {
              await fetch('/auth/logout', { method: 'POST' });
              location.reload();
            } catch (error) {
              onError(error);
            }
          }}
        >
          <LogOut size={16} /> {t('settings.signOut')}
        </Button>
      </div>
    </>
  );
}
