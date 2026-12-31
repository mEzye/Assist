// What the settings popover holds: Obsidian pairing, notifications, widgets and the account.
import { Bell, CircleUser, FileText, Images, LayoutGrid, LogOut, Plus, Wind } from 'lucide-react';
import { useT } from './i18n';
import { setMotionBlur, useMotionBlur } from './motionBlur';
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
  onAddWidget: () => void;
  /** How two widgets lie; unset when the board has another number of them. */
  pair?: { vertical: boolean; turn: () => void; swap: () => void };
  onError: (error: unknown) => void;
}) {
  const t = useT();
  const motionBlur = useMotionBlur();
  return (
    <>
      <div className="integration">
        <span className="tile-icon lavender">
          <FileText size={17} />
        </span>
        <div>
          <strong>Obsidian</strong>
          <p>{t('settings.obsidianSync')}</p>
        </div>
        <button
          className="button primary"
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
        </button>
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
            <Bell size={17} />
          </span>
          <div>
            <strong>{t('settings.notifications')}</strong>
            <p>{t('settings.notificationsFor')}</p>
          </div>
          <button
            type="button"
            role="switch"
            className="switch"
            aria-checked={pushActive}
            aria-label={t('settings.notifications')}
            aria-busy={pushBusy || undefined}
            onClick={() => !pushBusy && onTogglePush()}
          />
        </div>
      )}
      <div className="integration">
        <span className="tile-icon lavender">
          <Images size={17} />
        </span>
        <div>
          <strong>{t('widget.add')}</strong>
          <p>{t('widgets.openHint')}</p>
        </div>
        <button type="button" className="button subtle" disabled={!board} onClick={onAddWidget}>
          <Plus size={15} /> {t('widgets.open')}
        </button>
      </div>
      {pair && <div className="integration">
        <span className="tile-icon lavender">
          <LayoutGrid size={17} />
        </span>
        <div>
          <strong>{t('settings.layout')}</strong>
          <p>
            {pair.vertical ? t('settings.vertical') : t('settings.horizontal')}
          </p>
        </div>
        <div className="tile-settings-actions">
          <button className="button subtle" onClick={pair.turn}>
            {t('settings.changeDirection')}
          </button>
          <button className="button subtle" onClick={pair.swap}>
            {t('widget.swap')}
          </button>
        </div>
      </div>}
      <div className="integration">
        <span className="tile-icon mint">
          <Wind size={17} />
        </span>
        <div>
          <strong>{t('settings.motionBlur')}</strong>
          <p>{t('settings.motionBlurFor')}</p>
        </div>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={motionBlur}
          aria-label={t('settings.motionBlur')}
          onClick={() => setMotionBlur(!motionBlur)}
        />
      </div>
      <div className="integration">
        <span className="tile-icon blue">
          <CircleUser size={17} />
        </span>
        <div>
          <strong>{user.name}</strong>
          <p><PrivateText text={user.email} /></p>
        </div>
        <button
          className="button subtle"
          onClick={async () => {
            try {
              await fetch('/auth/logout', { method: 'POST' });
              location.reload();
            } catch (error) {
              onError(error);
            }
          }}
        >
          <LogOut size={15} /> {t('settings.signOut')}
        </button>
      </div>
    </>
  );
}
