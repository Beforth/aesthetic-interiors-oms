import React, { useEffect, useState } from 'react';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import IconButton from '../ui/IconButton';
import Modal from '../ui/Modal';
import Spinner from '../ui/Spinner';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { isIOS, pwaInstall } from '../../services/pwaInstall';

const WAIT_MS = 35000; // Chrome can hold its install offer back for the first 30 seconds of a first visit

/** "Install app", for the login page and every role's top bar (`iconOnly` where room is short). Gone once installed. */
export function InstallAppButton({ label = 'Install app', iconOnly = false, className = '' }) {
  const { installed } = usePWAInstall();
  if (installed) return null;
  if (iconOnly) {
    return <IconButton icon="download" size="md" variant="outline" ariaLabel="Install app" title="Install app" onClick={pwaInstall.request} className={className} />;
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      leadingIcon="download"
      onClick={pwaInstall.request}
      aria-label="Install app"
      className={className}
    >
      {label}
    </Button>
  );
}

function Steps({ items }) {
  return (
    <ol className="space-y-2.5">
      {items.map((text, i) => (
        <li key={text} className="flex items-start gap-2.5 text-sm text-foreground">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
          <span className="pt-0.5">{text}</span>
        </li>
      ))}
    </ol>
  );
}

/** Shown when the browser has no install question ready: waits for it, or gives the steps. Mounted once, in App. */
export function InstallAppDialog() {
  const { ready, dialogOpen } = usePWAInstall();
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    if (!dialogOpen) return undefined;
    setWaited(false);
    const timer = setTimeout(() => setWaited(true), WAIT_MS);
    return () => clearTimeout(timer);
  }, [dialogOpen]);

  let body;
  if (ready) {
    body = (
      <div className="flex items-center gap-3 text-sm text-foreground">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon name="download" size={20} />
        </span>
        Do you want to install this app?
      </div>
    );
  } else if (isIOS) {
    body = (
      <Steps
        items={[
          'Open this page in Safari and tap the Share button.',
          'Choose "Add to Home Screen".',
          'Tap Add, then open the app from your home screen and sign in.',
        ]}
      />
    );
  } else if (!window.isSecureContext) {
    body = <p className="text-sm text-foreground">The app can only be installed from a secure (https) address. Open the https link and try again.</p>;
  } else if (!waited) {
    body = (
      <div className="flex items-center gap-3 text-sm text-foreground" role="status">
        <Spinner />
        Getting the app ready to install. This can take up to 30 seconds the first time.
      </div>
    );
  } else {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Your browser did not offer to install the app. If it is already installed, open it from your home screen. Otherwise:
        </p>
        <Steps items={['Open this page in Chrome and tap the menu (⋮).', 'Choose "Install app" or "Add to Home screen".', 'Tap Install.']} />
      </div>
    );
  }

  return (
    <Modal
      isOpen={dialogOpen}
      onClose={pwaInstall.closeDialog}
      title="Install Aesthetic OMS"
      size="sm"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={pwaInstall.closeDialog}>
            {ready ? 'No' : 'Close'}
          </Button>
          {ready && (
            <Button variant="primary" size="sm" onClick={pwaInstall.install}>
              Yes, install
            </Button>
          )}
        </>
      }
    >
      {body}
    </Modal>
  );
}
