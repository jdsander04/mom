import { useEffect, useState } from 'react';

/** Keeps the screen on while `active`. Returns false if that is not possible here. */
export const useWakeLock = (active: boolean): boolean => {
  const supported = 'wakeLock' in navigator;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!active || !supported) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (cancelled) await next.release();
        else {
          lock = next;
          setFailed(false);
        }
      } catch {
        setFailed(true); // e.g. low battery
      }
    };

    acquire();
    // The browser drops the lock when the tab is hidden
    document.addEventListener('visibilitychange', acquire);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', acquire);
      lock?.release().catch(() => {});
    };
  }, [active, supported]);

  return supported && !failed;
};
