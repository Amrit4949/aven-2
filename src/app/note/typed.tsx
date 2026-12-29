/* The field a comment is typed into. What was typed is kept however the field goes: by Enter, Save, a press
   elsewhere, another note or the window closing. Only Escape throws it away. */

import { useEffect, useRef, useState } from 'react';
import { beforeClosing, useApp } from '../state/app';
import { Button } from '../ui/controls';

export interface Typed {
  text: string;
  type: (text: string) => void;
  /** Keeps the words and closes the field. */
  save: () => void;
  cancel: () => void;
}

/** `keep` is told the words once, and only if they are new and not empty. */
export function useTyped(initial: string, keep: (text: string) => void, close: () => void): Typed {
  const [text, setText] = useState(initial);
  const now = useRef({ text: initial, keep, close });
  useEffect(() => {
    now.current.keep = keep;
    now.current.close = close;
  });
  const over = useRef(false);
  const [calls] = useState(() => {
    const finish = () => {
      if (over.current) return;
      const words = now.current.text.trim();
      if (!words) return;
      over.current = true;
      if (words !== initial.trim()) now.current.keep(words);
    };
    return {
      finish,
      save: () => {
        finish();
        now.current.close();
      },
      cancel: () => {
        over.current = true;
        now.current.close();
      },
    };
  });
  useEffect(() => {
    beforeClosing.add(calls.save);
    // Another note, or this one read anew: the words are kept while the old one still stands in the editor.
    const stop = useApp.subscribe((s, before) => {
      if (s.spot.noteId !== before.spot.noteId || s.opened !== before.opened) calls.save();
    });
    return () => {
      beforeClosing.delete(calls.save);
      stop();
      calls.finish();
    };
  }, [calls]);
  return {
    text,
    type: (next) => {
      now.current.text = next;
      setText(next);
    },
    save: calls.save,
    cancel: calls.cancel,
  };
}

export function TypedField({ typed, label }: { typed: Typed; label: string }) {
  return (
    <form
      className="typed"
      onSubmit={(e) => {
        e.preventDefault();
        typed.save();
      }}
    >
      <textarea
        ref={(el) => {
          if (!el || el.dataset.ready) return;
          el.dataset.ready = 'yes';
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }}
        rows={2}
        value={typed.text}
        placeholder={label}
        aria-label={label}
        onChange={(e) => typed.type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          typed.save();
        }}
      />
      <div className="typed-foot">
        <Button
          kind="secondary"
          label="Save"
          type="submit"
          disabled={!typed.text.trim()}
          {...(typed.text.trim() ? {} : { 'data-tip': 'Write something first' })}
        />
      </div>
    </form>
  );
}
