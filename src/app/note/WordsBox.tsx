/* The words of one picture, to look at, copy and correct. They are read now if they were not yet. What is typed
   over them is kept however the box goes (Done, a press elsewhere, another note, the window closing), and nothing
   reads over it again. Only Escape throws it away. */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PictureWords } from '../../shared/ocr/words';
import { ask } from '../state/ask';
import { beforeClosing } from '../state/app';
import { keepPictureWords } from '../state/savers';
import { Button, IconButton } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';
import { say } from './pasteHost';

const copy = (words: string) =>
  navigator.clipboard.writeText(words).then(
    () => say('Words copied'),
    () => say('The words could not be copied. Press Copy to try again.'),
  );

export function WordsBox({ id, onClose }: { id: string; onClose: () => void }) {
  const [read, setRead] = useState<PictureWords | null>(null);
  const [text, setText] = useState('');
  /* What the box was given, what stands in it now, and whether it was thrown away. */
  const now = useRef({ given: null as string | null, text: '', thrown: false });
  const box = useDialog<HTMLElement>();
  useLayer(() => {
    now.current.thrown = true;
    onClose();
  });

  useEffect(() => {
    let left = false;
    const got = (answer: PictureWords) => {
      if (left) return;
      now.current.given = now.current.text = answer.words;
      setText(answer.words);
      setRead(answer);
      if (answer.words) void copy(answer.words);
    };
    ask('picture.words', id).then(got, () => got({ words: '', failed: true }));
    const keep = () => {
      const { given, text: typed, thrown } = now.current;
      if (thrown || given === null || typed === given) return;
      now.current.given = typed;
      void keepPictureWords(id, typed);
    };
    beforeClosing.add(keep);
    return () => {
      left = true;
      beforeClosing.delete(keep);
      keep();
    };
  }, [id]);

  const none = read?.failed
    ? 'The words could not be read just now. You can type them here.'
    : 'No words were found. You can type them here.';
  return createPortal(
    <div className="scrim layer words-scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label="Words in this picture"
        className="dialog words-box"
      >
        <header className="dialog-head">
          <h2>Words in this picture</h2>
          <IconButton icon="close" label="Close" keys="Esc" onClick={onClose} />
        </header>
        <div className="dialog-body">
          {read ? (
            <textarea
              data-first
              ref={(el) => {
                if (!el || el.dataset.ready) return;
                el.dataset.ready = 'yes';
                el.focus();
              }}
              value={text}
              placeholder={none}
              aria-label="Words in this picture"
              onChange={(e) => {
                now.current.text = e.target.value;
                setText(e.target.value);
              }}
            />
          ) : (
            <p className="words-wait" role="status">
              <i className="wheel" aria-hidden="true" />
              Reading the words…
            </p>
          )}
        </div>
        <footer className="dialog-foot">
          <Button
            kind="secondary"
            icon="copy"
            label="Copy"
            disabled={!text.trim()}
            {...(text.trim() ? {} : { 'data-tip': 'There are no words to copy' })}
            onClick={() => void copy(text)}
          />
          <Button kind="primary" label="Done" onClick={onClose} />
        </footer>
      </section>
    </div>,
    document.body,
  );
}
