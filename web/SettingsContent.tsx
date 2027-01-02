// What the settings popover holds: Obsidian pairing, notifications, widgets and the account.
import { Bell, CircleUser, FileText, Image, Images, LayoutGrid, LogOut, Plus, Shapes, Wind } from 'lucide-react';
import { backdrop } from './background';
import { useBackdropName, useSamples } from './BackgroundPicker';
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
  onPickBackground,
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
  onPickBackground: (from: HTMLElement) => void;
  /** How two widgets lie; unset when the board has another number of them. */
  pair?: { vertical: boolean; turn: () => void; swap: () => void };
  onError: (error: unknown) => void;
}) {
  const t = useT();
  const blurOff = motionBlurOff.use();
  const square = squareButtons.use();
  const behind = backdrop.use();
  const backdropName = useBackdropName();
  const sample = useSamples([behind])[behind];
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
        <Button aria-haspopup="dialog" onClick={(event) => onPickBackground(event.currentTarget)}>
          <span className="backdrop-thumb" style={{ backgroundImage: sample }} /> {backdropName(behind)}
        </Button>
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
