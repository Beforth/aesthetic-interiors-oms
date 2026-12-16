import { useEffect, useRef } from 'react';

/**
 * Makes the phone's Back button (and the browser's) close an open pop-up, panel or menu instead of leaving the page,
 * the way every Android app behaves. While `isOpen`, one extra history step sits on top; Back removes it and closes.
 * Closing with the X or Cancel removes that step again, so Back never has to be pressed twice.
 *
 * Several can be open at once (a confirm on top of a form): Back closes the top one first.
 */

const open = []; // the open pop-ups, newest last
let skip = 0; // popstate events we caused ourselves (when closed by a button)
let seq = 0;

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (skip > 0) {
      skip -= 1;
      return;
    }
    const top = open.pop();
    if (top) {
      top.closedByBack = true;
      top.close();
    }
  });
}

export function useBackToClose(isOpen, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return undefined;
    seq += 1;
    const entry = { id: `overlay-${seq}`, closedByBack: false, close: () => closeRef.current?.() };
    open.push(entry);
    // keep the router's own state (key, idx) so the page itself does not change
    window.history.pushState({ ...(window.history.state || {}), overlayId: entry.id }, '');

    return () => {
      const i = open.indexOf(entry);
      if (i >= 0) open.splice(i, 1);
      if (entry.closedByBack) return;
      // closed by a button: take our history step off again, but only if we are still on it
      // (after a save that moved to another page, the step is no longer on top and must stay)
      if (window.history.state?.overlayId === entry.id) {
        skip += 1;
        window.history.back();
      }
    };
  }, [isOpen]);
}

export default useBackToClose;
