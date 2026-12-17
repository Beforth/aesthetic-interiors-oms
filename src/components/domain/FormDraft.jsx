import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Button from '../ui/Button';
import { USER_KEY } from '../../services/apiClient';
import { useTabVisible } from '../../context/TabVisibleContext';

const PREFIX = 'osm_draft_';
const KEEP_MS = 7 * 24 * 60 * 60 * 1000; // an unfinished form is offered for a week

// how many times each draft was cleared by a successful save: a form still on screen stops saving
const cleared = new Map();

// Forms that can be opened again from their page (useDraftOpener), the ones on screen now, and the one being brought
// back by the strip at the top of the page (DraftOffer).
const openers = new Map();
const onScreen = new Map();
const restoring = new Set();
const listeners = new Set();
let version = 0;
const changed = () => {
  version += 1;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function storageKey(formKey) {
  let userId = 'anon';
  try {
    userId = JSON.parse(localStorage.getItem(USER_KEY))?.id ?? 'anon';
  } catch {
    /* not signed in */
  }
  return `${PREFIX}${userId}_${formKey}`;
}

// passwords, Aadhaar numbers and attached files are never kept
const serialize = (data) =>
  JSON.stringify(data, (key, value) => {
    if (/password|aadhaar/i.test(key)) return undefined;
    if (typeof Blob !== 'undefined' && value instanceof Blob) return undefined;
    if (typeof value === 'string' && /^(data|blob):/.test(value)) return undefined;
    return value;
  });

function readDraft(formKey) {
  try {
    const draft = JSON.parse(localStorage.getItem(storageKey(formKey)));
    return draft && Date.now() - draft.savedAt < KEEP_MS ? draft : null;
  } catch {
    return null;
  }
}

function removeDraft(formKey) {
  try {
    localStorage.removeItem(storageKey(formKey));
  } catch {
    /* storage unavailable */
  }
  changed();
}

/** Call after the form was saved successfully, so it is not offered again. */
export function clearDraft(formKey) {
  cleared.set(formKey, (cleared.get(formKey) || 0) + 1);
  removeDraft(formKey);
}

const whenText = (savedAt) =>
  new Date(savedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Offer({ text, onRestore, onDelete, className = '' }) {
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 ${className}`}
    >
      <p className="text-xs text-foreground">{text}</p>
      <div className="flex items-center gap-1.5">
        <Button type="button" variant="primary" size="sm" onClick={onRestore}>
          Restore
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDelete}>
          Delete
        </Button>
      </div>
    </div>
  );
}

/**
 * Keeps what is typed in a form, and when the form is opened again offers to restore or delete it. A form that was
 * only opened, with nothing filled in, is not kept. Render it inside the form: it works for as long as it is on screen.
 *
 * @param {Object} props
 * @param {string} props.formKey - one per form, e.g. "new-client"; for editing include the record, e.g. "edit-client-12"
 * @param {Object} props.data - the form's current values
 * @param {function(Object): void} props.onRestore - puts the saved values back
 */
export function FormDraft(props) {
  return <Draft key={props.formKey} {...props} />;
}

function Draft({ formKey, data, onRestore, className }) {
  const current = serialize(data);
  const [pending, setPending] = useState(() => {
    const draft = readDraft(formKey);
    // back in a tab whose form was left open: everything typed is still there, so there is nothing to bring back
    return draft && JSON.stringify(draft.data) !== current ? draft : null;
  });
  const latest = useRef(current);
  latest.current = current;
  const restore = useRef(onRestore);
  restore.current = onRestore;
  const baseline = useRef(null);
  const typed = useRef(false);
  const touched = useRef(false); // the person did something, so a change is theirs and not the form filling its defaults
  const clearedAtOpen = useRef(cleared.get(formKey) || 0);

  useEffect(() => {
    const touch = () => {
      touched.current = true;
    };
    document.addEventListener('pointerdown', touch, true);
    document.addEventListener('keydown', touch, true);
    onScreen.set(formKey, (onScreen.get(formKey) || 0) + 1);
    changed();
    return () => {
      document.removeEventListener('pointerdown', touch, true);
      document.removeEventListener('keydown', touch, true);
      onScreen.set(formKey, onScreen.get(formKey) - 1);
      changed();
    };
  }, [formKey]);

  // what the untouched form holds, read once its own opening resets have run
  useEffect(() => {
    const timer = setTimeout(() => {
      baseline.current = latest.current;
      if (!restoring.delete(formKey)) return;
      const draft = readDraft(formKey);
      if (draft) {
        touched.current = true;
        restore.current(draft.data);
        setPending(null);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [formKey]);

  useEffect(() => {
    if (baseline.current === null || (cleared.get(formKey) || 0) !== clearedAtOpen.current) return;
    if (!touched.current) {
      baseline.current = current; // a list that loaded late filled in a default
      return;
    }
    if (current !== baseline.current) {
      typed.current = true;
      try {
        localStorage.setItem(storageKey(formKey), `{"savedAt":${Date.now()},"data":${current}}`);
      } catch {
        /* storage full or unavailable: the form still works */
      }
    } else if (typed.current) {
      typed.current = false;
      removeDraft(formKey);
    }
  }, [current, formKey]);

  if (!pending) return null;

  return (
    <Offer
      className={className}
      text={`You have an unfinished form from ${whenText(pending.savedAt)}.`}
      onRestore={() => {
        onRestore(pending.data);
        setPending(null);
      }}
      onDelete={() => {
        if (!typed.current) removeDraft(formKey);
        setPending(null);
      }}
    />
  );
}

/**
 * Lets the page bring an unfinished pop-up back by itself: on returning to the page, the strip at its top offers to
 * restore it (the pop-up opens, filled in as it was) or to delete it.
 *
 * @param {string} formKey - the same key as the pop-up's FormDraft
 * @param {string} label - what the person calls it, e.g. "Record wastage"
 * @param {function(): void} open - opens the pop-up, empty
 */
export function useDraftOpener(formKey, label, open) {
  const visible = useTabVisible();
  const latest = useRef(open);
  latest.current = open;
  useEffect(() => {
    if (!visible) return undefined;
    const opener = { label, open: () => latest.current() };
    openers.set(formKey, opener);
    changed();
    return () => {
      if (openers.get(formKey) === opener) openers.delete(formKey);
      changed();
    };
  }, [formKey, label, visible]);
}

/** The strip at the top of the page: one line per unfinished pop-up of the page on screen. */
export function DraftOffer() {
  useSyncExternalStore(subscribe, () => version);
  const rows = [...openers]
    .filter(([formKey]) => !onScreen.get(formKey))
    .map(([formKey, opener]) => ({ formKey, ...opener, draft: readDraft(formKey) }))
    .filter((row) => row.draft);
  if (rows.length === 0) return null;
  return (
    <div className="mb-4 space-y-2">
      {rows.map((row) => (
        <Offer
          key={row.formKey}
          text={
            <>
              <span className="font-semibold">{row.label}</span> was not finished ({whenText(row.draft.savedAt)}).
            </>
          }
          onRestore={() => {
            restoring.add(row.formKey);
            row.open();
          }}
          onDelete={() => removeDraft(row.formKey)}
        />
      ))}
    </div>
  );
}

export default FormDraft;
