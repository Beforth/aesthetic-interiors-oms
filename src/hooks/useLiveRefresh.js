import { useEffect, useRef } from 'react';

/**
 * Keeps a read-only screen current: calls `refresh` again when the person comes back to the tab and every
 * `intervalMs` while the tab is visible, so what staff change (payments, reports, stages) shows up by itself.
 */
export function useLiveRefresh(refresh, intervalMs = 60000) {
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    const run = () => {
      if (document.visibilityState === 'visible') latest.current?.();
    };
    const timer = window.setInterval(run, intervalMs);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('focus', run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('focus', run);
    };
  }, [intervalMs]);
}

export default useLiveRefresh;
