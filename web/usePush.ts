// Browser notifications of this browser: whether they are on, and the switch.
import { useEffect, useState } from 'react';
import { api } from './model';
import { useT } from './i18n';

export function usePush(pushKey: string | undefined, report: (error: unknown) => void) {
  const t = useT();
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const canUse = Boolean(pushKey &&
    'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistration('/')
        .then((registration) => registration?.pushManager.getSubscription())
        .then((subscription) => setActive(Boolean(subscription)))
        .catch(() => {});
    }
  }, []);

  async function disable() {
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await api('/push', 'DELETE', { endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      setActive(false);
    } catch (error) {
      report(error);
    }
  }
  async function enable() {
    if (!canUse || !pushKey)
      return report(t('notifications.unavailable'));
    try {
      if ((await Notification.requestPermission()) !== 'granted')
        return report(t('notifications.notGranted'));
      await navigator.serviceWorker.register('/sw.js');
      const registration = await navigator.serviceWorker.ready;
      const key = pushKey.replace(/-/g, '+').replace(/_/g, '/');
      const applicationServerKey = Uint8Array.from(atob(key), (char) =>
        char.charCodeAt(0),
      );
      const subscription =
        (await registration.pushManager.getSubscription()) ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        }));
      await api('/push', 'POST', subscription.toJSON());
      setActive(true);
    } catch (error) {
      report(error);
    }
  }
  async function toggle() {
    setBusy(true);
    await (active ? disable() : enable());
    setBusy(false);
  }

  return { canUse, active, busy, toggle };
}
