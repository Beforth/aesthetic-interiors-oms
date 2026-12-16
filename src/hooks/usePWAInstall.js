import { useSyncExternalStore } from 'react';
import { pwaInstall } from '../services/pwaInstall';

/** `{ ready, installed, dialogOpen }` of the app's installation; see services/pwaInstall. */
export function usePWAInstall() {
  return useSyncExternalStore(pwaInstall.subscribe, pwaInstall.getState);
}

export default usePWAInstall;
