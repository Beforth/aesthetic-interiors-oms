import React, { useEffect, useRef, useState } from 'react';
import Button from '../ui/Button';
import { USER_KEY } from '../../services/apiClient';

const PREFIX = 'osm_draft_';
const KEEP_MS = 7 * 24 * 60 * 60 * 1000; // an unfinished form is offered for a week

// how many times each draft was cleared by a successful save: a form still on screen stops saving
const cleared = new Map();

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
}

/** Call after the form was saved successfully, so it is not offered again. */
export function clearDraft(formKey) {
  cleared.set(formKey, (cleared.get(formKey) || 0) + 1);
  removeDraft(formKey);
}

/**
 * Keeps what is typed in a form, and when the form is opened again offers to restore or delete it.
 * Render it inside the form: it works for as long as the form is on screen.
 *
 * @param {Object} props
 * @param {string} props.formKey - one per form, e.g. "new-client"
 * @param {Object} props.data - the form's current values
 * @param {function(Object): void} props.onRestore - puts the saved values back
 */
export function FormDraft({ formKey, data, onRestore, className = '' }) {
  const [pending, setPending] = useState(() => readDraft(formKey));
  const current = serialize(data);
  const latest = useRef(current);
  latest.current = current;
  const baseline = useRef(null);
  const typed = useRef(false);
  const clearedAtOpen = useRef(cleared.get(formKey) || 0);

  // what the untouched form holds, read once its own opening resets have run
  useEffect(() => {
    const timer = setTimeout(() => {
      baseline.current = latest.current;
    }, 300);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (baseline.current === null || (cleared.get(formKey) || 0) !== clearedAtOpen.current) return;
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

  const when = new Date(pending.savedAt).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 ${className}`}
    >
      <p className="text-xs text-foreground">You have an unfinished form from {when}.</p>
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={() => {
            onRestore(pending.data);
            setPending(null);
          }}
        >
          Restore
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            if (!typed.current) removeDraft(formKey);
            setPending(null);
          }}
        >
          Delete
        </Button>
      </div>
    </div>
  );
}

export default FormDraft;
