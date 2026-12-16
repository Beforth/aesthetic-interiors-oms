import { useEffect, useState } from 'react';

/**
 * useState that survives leaving the screen and reloading, until the browser tab is closed.
 * For how a list is being viewed (search, filter, page), never for form values or anything private.
 */
export function useRememberedState(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const saved = sessionStorage.getItem(key);
      return saved === null ? initial : JSON.parse(saved);
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable: it just is not remembered */
    }
  }, [key, value]);

  return [value, setValue];
}

export default useRememberedState;
