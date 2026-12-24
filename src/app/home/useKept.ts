/* What is typed on Home is saved while it is typed, so leaving the page or closing Aven loses nothing. */

import { useEffect, useRef, useState } from 'react';
import { beforeClosing } from '../state/app';

/** `save` is called 400 ms after the last key, and at once when the page is left or the window closes. */
export function useKept(start: string, save: (value: string) => void): [string, (value: string) => void, () => string] {
  const [text, setText] = useState(start);
  const latest = useRef(text);
  const unsaved = useRef<string>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const write = useRef(save);
  const now = useRef(() => {
    clearTimeout(timer.current);
    const value = unsaved.current;
    unsaved.current = undefined;
    if (value !== undefined) write.current(value);
  });
  useEffect(() => {
    write.current = save;
  });
  useEffect(() => {
    const flush = now.current;
    beforeClosing.add(flush);
    return () => {
      beforeClosing.delete(flush);
      flush();
    };
  }, []);
  const type = (value: string) => {
    setText(value);
    latest.current = value;
    unsaved.current = value;
    clearTimeout(timer.current);
    timer.current = setTimeout(now.current, 400);
  };
  return [text, type, () => latest.current];
}
