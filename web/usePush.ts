// Browser notifications of this browser: whether they are on, and the switch.
import { useEffect, useState } from 'react';
import { api } from './model';
import { useT } from './i18n';

const keyBytes = (key: string) =>
  Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, index) => byte === b[index]);

export function usePush(pushKey: string | undefined, report: (error: unknown) => void) {
  const t = useT();
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const canUse = Boolean(pushKey &&
    'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window);

  useEffect(() => {
    if (!canUse || !pushKey) return;
    void (async () => {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      setActive(Boolean(subscription));
      // The server has other keys now, so reminders no longer reach the old subscription.
      const key = subscription?.options.applicationServerKey;
      if (key && !sameBytes(new Uint8Array(key), keyBytes(pushKey))) {
        await disable();
        await enable();
      }
    })().catch(() => {});
  }, [canUse, pushKey]);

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
      const subscription =
        (await registration.pushManager.getSubscription()) ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(pushKey),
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
