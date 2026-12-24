/* A short word about what just happened, sometimes with a way to take it back. It goes after six
   seconds, but waits while the pointer or the keyboard is on it. */

import { useEffect, useState } from 'react';
import { useApp } from '../state/app';
import { IconButton } from '../ui/controls';

const TIME = 6000;

export function Toast() {
  const toast = useApp((s) => s.toast);
  const set = useApp((s) => s.set);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!toast || held) return undefined;
    const t = setTimeout(() => set({ toast: null }), TIME);
    return () => clearTimeout(t);
  }, [toast, held, set]);
  if (!toast) return null;
  const close = () => {
    setHeld(false);
    set({ toast: null });
  };
  return (
    <div
      className="toast"
      role="status"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          className="toast-act"
          onClick={() => {
            close();
            void toast.action?.run();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <IconButton icon="close" label="Close" small onClick={close} />
    </div>
  );
}
