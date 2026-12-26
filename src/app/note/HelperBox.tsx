/* The helper's box, beside the words it was asked about. It proposes; the owner decides. Opening it, asking and
   closing it change nothing in the note; nothing goes in without a press. While an answer grows the keys stay where
   they are: nothing here ever takes them by itself. */

import { autoUpdate } from '@floating-ui/dom';
import { posToDOMRect, type Editor } from '@tiptap/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { askedKey } from '../../editor/plugins/askedRange';
import { aiSettings, hasRead, type JobId } from '../../shared/ai';
import { GoogleMay } from '../settings/GoogleMay';
import { useApp } from '../state/app';
import { useHelper, useReady, type Box } from '../state/helper';
import { Button, IconButton, Segmented } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { useLayer } from '../ui/layers';
import { HelperResult } from './HelperResult';
import { sentOf, type Sent } from './helperSent';
import { useAsking } from './useAsking';

export function HelperBox({ editor, noteId, title }: { editor: Editor; noteId: string; title: string }) {
  const box = useHelper((s) => s.box);
  const close = useHelper((s) => s.close);
  const dialog = useApp((s) => s.dialog);
  const ready = useReady();
  // It belongs to the note it was opened in, and goes with it, under a dialog, or with the helper switched off.
  const gone = box !== null && (box.noteId !== noteId || dialog !== null || !ready);
  useEffect(() => {
    if (gone) close();
  }, [gone, close]);
  // The light on the words goes with the box, not with a box that only takes its place.
  useEffect(() => {
    const unlight = () => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(askedKey, { range: null }));
    };
    const off = useHelper.subscribe((now, before) => {
      if (before.box && !now.box) unlight();
    });
    return () => {
      off();
      close();
      unlight();
    };
  }, [editor, close]);
  return box && !gone ? <Open key={box.n} editor={editor} box={box} title={title} close={close} /> : null;
}

const JOBS: { job: JobId; label: string }[] = [
  { job: 'explain', label: 'Explain' },
  { job: 'shorten', label: 'Shorten' },
  { job: 'points', label: 'Make points' },
  { job: 'translate', label: 'Translate' },
  { job: 'correct', label: 'Correct' },
];

/** What a press would send, kept up to date while the note is written in or its answers are opened. */
function useSent(editor: Editor, box: Box, title: string): Sent {
  const [, again] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => again((n) => n + 1), 250);
    };
    editor.on('transaction', soon);
    return () => {
      clearTimeout(timer);
      editor.off('transaction', soon);
    };
  }, [editor]);
  return sentOf(editor, box, title);
}

function Open({ editor, box, title, close }: { editor: Editor; box: Box; title: string; close: () => void }) {
  const [question, setQuestion] = useState('');
  const [quiz, setQuiz] = useState<{ count: number; exam: 'prelims' | 'mains' } | null>(null);
  const { run, start, stop } = useAsking();
  const sent = useSent(editor, box, title);
  const el = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const leave = () => {
    // The keys go back to the note only when they were in the box.
    if (el.current?.contains(document.activeElement)) editor.view.focus();
    close();
  };
  useLayer(leave);
  usePlace(editor, box, el);
  const read = useApp((s) => hasRead(aiSettings(s.settings.ai)));
  useEffect(() => {
    // Not the button that says it was read: Enter must not say so by itself.
    if (box.byKey) (field.current ?? el.current?.querySelector<HTMLElement>('.google-may button'))?.focus();
  }, [box.byKey, read]);

  const picture = box.about === 'picture';
  const asked = picture ? '' : question.trim();
  const press = (job: JobId, more: { exam?: 'prelims' | 'mains'; count?: number } = {}) => {
    // Read at the press, so that what goes is what stands there now.
    const now = sentOf(editor, box, title);
    if (now.empty) return;
    start({ job, sent: now, question: asked, ...more });
  };
  const why = sent.empty ? 'There are no words here to send' : undefined;
  const off = sent.empty ? { disabled: true, 'data-tip': why } : {};

  return createPortal(
    <div
      ref={el}
      className="layer helper-box"
      role="dialog"
      aria-label="Ask"
      onMouseDown={(e) => {
        if (!(e.target as Element).closest('input, textarea, .helper-answer')) e.preventDefault();
      }}
    >
      <header>
        <Icon name="sparkle" size={16} />
        <b>Ask</b>
        <span className="grow" />
        <IconButton icon="close" label="Close" keys="Esc" small onClick={leave} />
      </header>
      {!read ? (
        // The first time: before anything of a note is sent, what Google may do with it.
        <GoogleMay />
      ) : picture ? (
        <div className="helper-jobs">
          <Button label="Read the picture" onClick={() => press('picture')} {...off} />
        </div>
      ) : (
        <>
          <div className="helper-jobs">
            {JOBS.map((j) => (
              <Button
                key={j.job}
                label={j.label}
                onClick={() => {
                  setQuiz(null);
                  press(j.job);
                }}
                {...off}
              />
            ))}
            <Button
              label="Make questions"
              aria-pressed={quiz !== null}
              onClick={() => setQuiz((q) => (q ? null : { count: 5, exam: 'prelims' }))}
              {...off}
            />
          </div>
          {quiz && !sent.empty && (
            <div className="helper-quiz">
              <Segmented
                label="How many"
                value={String(quiz.count)}
                options={['5', '10', '20'].map((n) => ({ id: n, label: n }))}
                onPick={(count) => setQuiz({ ...quiz, count: Number(count) })}
              />
              <Segmented
                label="For which examination"
                value={quiz.exam}
                options={[
                  { id: 'prelims' as const, label: 'Prelims' },
                  { id: 'mains' as const, label: 'Mains' },
                ]}
                onPick={(exam) => setQuiz({ ...quiz, exam })}
              />
              <Button label="Make" onClick={() => press('questions', quiz)} />
            </div>
          )}
          <form
            className="helper-ask"
            onSubmit={(e) => {
              e.preventDefault();
              if (asked) press('ask');
            }}
          >
            <div className="field">
              <input
                ref={field}
                value={question}
                maxLength={2000}
                placeholder={box.about === 'note' ? 'Ask something about this note' : 'Ask something about these words'}
                aria-label="Your question"
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  // Enter that ends a composed word is not yet the question.
                  if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
                }}
              />
            </div>
            <Button label="Ask" type="submit" disabled={!asked || sent.empty} />
          </form>
        </>
      )}
      {run && (
        <HelperResult
          editor={editor}
          box={box}
          run={run}
          stop={stop}
          again={() => press(run.job, { exam: run.exam, count: run.count })}
          close={leave}
        />
      )}
      {read && (
        <p className="helper-sent">
          Sent to Google: {sent.line}
          {asked ? ', and your question' : ''}
        </p>
      )}
    </div>,
    document.body,
  );
}

/** The least height in which the box can still be used, its answer scrolling. */
const ROOM = 340;

/** Under the chosen words or the picture; above them where there is no room below; for the whole note at the top
    of its page. It never leaves the window. */
function usePlace(editor: Editor, box: Box, ref: React.RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const el = ref.current!;
    const view = editor.view;
    const scroller = view.dom.closest('.note-scroll') ?? view.dom;
    const rect = (): DOMRect => {
      const range = box.about === 'note' ? null : askedKey.getState(editor.state);
      if (!range) return scroller.getBoundingClientRect();
      const node = box.about === 'picture' ? view.nodeDOM(range.from) : null;
      return node instanceof Element ? node.getBoundingClientRect() : posToDOMRect(view, range.from, range.to);
    };
    const anchor = { getBoundingClientRect: rect, contextElement: view.dom };
    const place = () => {
      const at = rect();
      const w = el.offsetWidth;
      // Under the words where there is room enough for it, and then no taller than that room; else above them.
      const under = window.innerHeight - at.bottom - 16;
      const over = at.top - 56;
      const room = box.about === 'note' ? 0 : under >= ROOM ? under : over >= ROOM ? over : 0;
      el.style.maxHeight = room ? `${room}px` : '';
      const h = el.offsetHeight;
      let left = at.left;
      let top = at.bottom + 8;
      if (box.about === 'note') [left, top] = [at.right - w - 16, at.top + 8];
      else if (under < ROOM && over >= ROOM) top = at.top - 8 - h;
      el.style.left = `${Math.max(8, Math.min(left, window.innerWidth - w - 8))}px`;
      el.style.top = `${Math.max(48, Math.min(top, window.innerHeight - h - 8))}px`;
      el.style.opacity = '1';
    };
    return autoUpdate(anchor, el, place);
  }, [editor, box, ref]);
}
