import React, { useEffect, useState } from 'react';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import IconButton from '../ui/IconButton';
import Modal from '../ui/Modal';
import Spinner from '../ui/Spinner';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { isIOS, isIOSSafari, pwaInstall } from '../../services/pwaInstall';
import { ShareIcon, PlusIcon, CopyIcon } from '../ui/icons';
import { toast } from '../../utils/toast';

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

/** A step with a small picture of the button to look for. */
function GuideStep({ number, children, icon: StepIcon }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-3 text-sm text-foreground">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{number}</span>
      <span className="flex-1">{children}</span>
      {StepIcon && (
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-background text-primary">
          <StepIcon className="size-5" />
        </span>
      )}
    </li>
  );
}

/**
 * iPhone / iPad: Apple lets no website ask "Install?", so this is the shortest way there is: three taps in Safari.
 * Opened inside another app (WhatsApp, Gmail ...), it first asks to open the link in Safari, with a Copy link button.
 */
function IosInstallGuide() {
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      toast.success('Link copied. Open Safari, paste it in the address bar and open it.');
    } catch {
      toast.info(`Open Safari and go to ${window.location.origin}`);
    }
  };
  if (!isIOSSafari) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-foreground">On iPhone the app is added from <b>Safari</b>. Open this link in Safari first:</p>
        <ol className="space-y-2">
          <GuideStep number={1} icon={CopyIcon}>Copy the link with the button below.</GuideStep>
          <GuideStep number={2}>Open <b>Safari</b>, paste it in the address bar and open it.</GuideStep>
          <GuideStep number={3}>Tap <b>Install app</b> again there.</GuideStep>
        </ol>
        <Button variant="primary" size="sm" onClick={copyLink} className="w-full gap-2">
          <CopyIcon className="size-4" />
          Copy link
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">iPhone adds the app in three taps:</p>
      <ol className="space-y-2">
        <GuideStep number={1} icon={ShareIcon}>Tap the <b>Share</b> button in Safari's bottom bar (or top, on iPad).</GuideStep>
        <GuideStep number={2} icon={PlusIcon}>Scroll down and tap <b>Add to Home Screen</b>.</GuideStep>
        <GuideStep number={3}>Tap <b>Add</b>. The app is now on your home screen: open it from there and sign in.</GuideStep>
      </ol>
      <p className="flex items-center justify-center gap-1.5 pt-1 text-xs font-medium text-primary">
        <ShareIcon className="size-4" /> The Share button is below
      </p>
    </div>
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
    body = <IosInstallGuide />;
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
