import { useEffect, useState } from 'react';

/** The current moment, renewed like on the timeline, so that a page left open goes on to the new day. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const renew = () => setNow(new Date());
    const timer = window.setInterval(renew, 15_000);
    document.addEventListener('visibilitychange', renew);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', renew);
    };
  }, []);
  return now;
}
