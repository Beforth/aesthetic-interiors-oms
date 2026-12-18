import { toast } from '../utils/toast';

/**
 * Installing the app on the device (PWA), shared by every Install button.
 *
 * The browser announces "this can be installed" once, often before anyone has signed in, so this file listens from the
 * moment the app loads (it is imported first in main.jsx) and keeps the offer until a button uses it.
 *  - Offer ready: the button opens the browser's own "Install app?" question; Install there puts it on the phone.
 *  - Not ready yet, or a browser that never offers (iPhone): InstallAppDialog opens and helps from there.
 */

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
// an iPad calls itself a Mac, but a Mac has no touch screen
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
// On an iPhone only Safari can surely add the app to the home screen: the browsers inside other apps (WhatsApp, Instagram,
// Gmail, Facebook ...) cannot, and Apple lets no website show an "Install?" question, so the person is guided instead.
export const isIOSSafari = isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|Line\/|WhatsApp/.test(ua);

const runningAsApp = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true);

let offer = null;
let state = { ready: false, installed: runningAsApp(), dialogOpen: false };
const listeners = new Set();

function update(changes) {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // no banner of the browser's own: our button asks
    offer = event;
    update({ ready: true, installed: false });
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    update({ ready: false, installed: true, dialogOpen: false });
    toast.success('App installed. Open Aesthetic OMS from your home screen.');
  });
}

/** Opens the browser's install question. Must be called straight from a tap: browsers refuse it otherwise. */
async function install() {
  const event = offer;
  if (!event) return;
  offer = null; // the browser lets each offer be used once, and sends a new one if the person says no
  update({ ready: false, dialogOpen: false });
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') toast.info('Installing the app. It will appear on your home screen in a moment.');
  } catch (err) {
    console.warn('[PWA] Install failed:', err);
    toast.error('The app could not be installed. Please try again.');
  }
}

export const pwaInstall = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getState: () => state,
  install,
  /** What every Install button does. */
  request: () => (offer ? install() : update({ dialogOpen: true })),
  closeDialog: () => update({ dialogOpen: false }),
};

export default pwaInstall;
