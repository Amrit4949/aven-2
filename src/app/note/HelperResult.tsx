/* The answer in the box, and what can be done with it. */

import type { Editor } from '@tiptap/core';
import { useMemo } from 'react';
import { askedKey } from '../../editor/plugins/askedRange';
import { troubleWords } from '../../shared/ai';
import { questionsBegun, questionsDoc, readAnswer } from '../../shared/ai/answer';
import { toMarkdown } from '../../shared/ai/send';
import { readFacts } from '../../shared/doc/read';
import { couldNot } from '../../shared/trouble';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { asTrouble } from '../state/trouble';
import { ModelPick } from '../settings/ModelPick';
import type { Box } from '../state/helper';
import { Button } from '../ui/controls';
import { AnswerView } from './AnswerView';
import { cannotReplace, insertBelow, replace } from './helperPut';
import type { Run } from './useAsking';

/** The jobs whose answer may take the place of the words. */
const REPLACES = ['shorten', 'correct', 'translate'];

interface Props {
  editor: Editor;
  box: Box;
  run: Run;
  stop: () => void;
  again: () => void;
  close: () => void;
}

export function HelperResult({ editor, box, run, stop, again, close }: Props) {
  const { answer, job, text } = run;
  const running = answer === null;
  const stopped = answer !== null && !answer.ok && answer.why === 'stopped';
  // A trouble leaves nothing to put in; an answer that was stopped keeps what had come.
  const whole = answer?.ok === true;
  const doc = useMemo(() => {
    if (!text || !(running || whole || stopped)) return null;
    if (job !== 'questions') return readAnswer(text);
    return running || stopped ? null : (questionsDoc(text) ?? readAnswer(text));
  }, [text, job, running, whole, stopped]);
  const range = box.about === 'note' ? null : (askedKey.getState(editor.state) ?? null);
  const cut = stopped || (answer?.ok === true && answer.cut !== null);
  const trouble = answer && !answer.ok && !stopped ? answer : null;

  const put = () => {
    insertBelow(editor, box.about === 'note' ? null : (range?.to ?? null), doc!);
    close();
  };
  const offersReplace = REPLACES.includes(job) && box.about !== 'picture';
  // Asked of a whole answer only: it reads the whole part anew.
  const whyNot =
    offersReplace && doc && !running
      ? cut
        ? 'The answer is not whole, so it cannot take the place of the words.'
        : box.about === 'words' && !range
          ? 'The chosen words are gone.'
          : cannotReplace(editor, box.about === 'note' ? null : range, run.sent.text ?? '')
      : null;
  const takeOver = () => {
    replace(editor, box.about === 'note' ? null : range, doc!);
    close();
  };
  const copy = () => {
    void navigator.clipboard.writeText(toMarkdown(doc!)).then(
      () => useApp.getState().set({ toast: { text: 'Copied' } }),
      () => useApp.getState().set({ toast: { text: 'The answer could not be copied' } }),
    );
  };
  const keepWords = () => {
    void library
      .savePictureWords(box.picture!.id, readFacts(doc!).text)
      .then(() => {
        useApp.getState().set({ toast: { text: 'Kept as the words of this picture' } });
        close();
      })
      .catch((e: unknown) => useApp.getState().set({ toast: { text: couldNot(asTrouble(e).why) } }));
  };
  const typed = answer?.ok === true && answer.typed;

  return (
    <>
      {(running || doc) && (
        <div className="helper-answer" tabIndex={0} aria-busy={running}>
          {doc ? (
            <AnswerView doc={doc} />
          ) : (
            <p className="set-note" role="status">
              {job === 'questions' && questionsBegun(text)
                ? `Writing questions: ${questionsBegun(text)} of ${run.count} begun…`
                : 'Waiting for Google…'}
            </p>
          )}
        </div>
      )}
      {stopped && (
        <p className="helper-note" role="status">
          Stopped.
        </p>
      )}
      {answer?.ok === true && answer.cut && (
        <p className="helper-note" role="alert">
          {answer.cut === 'length' ? 'The answer was cut short.' : 'The connection broke: the answer is not whole.'}
        </p>
      )}
      {trouble && (
        <div className="helper-note" role="alert">
          <p>{troubleWords(trouble)}</p>
          {(trouble.why === 'model' || trouble.why === 'nomodel') && <ModelPick onPicked={again} />}
          {(trouble.why === 'key' || trouble.why === 'nokey') && (
            <Button
              label="Open Settings"
              onClick={() => useApp.getState().set({ dialog: 'settings', settingsAt: 'ai' })}
            />
          )}
        </div>
      )}
      {whyNot && <p className="helper-note">{whyNot}</p>}
      <div className="helper-do">
        {running ? (
          <Button label="Stop" onClick={stop} />
        ) : (
          <>
            {doc && <Button kind="primary" label="Insert below" onClick={put} />}
            {doc && offersReplace && (
              <Button
                label="Replace"
                disabled={whyNot !== null}
                {...(whyNot ? { 'data-tip': whyNot } : {})}
                onClick={takeOver}
              />
            )}
            {doc && box.about === 'picture' && (
              <Button
                label="Keep as the picture's words"
                disabled={typed || cut}
                {...(typed
                  ? { 'data-tip': 'You typed the words of this picture yourself. Change them under Copy text.' }
                  : {})}
                onClick={keepWords}
              />
            )}
            {doc && <Button label="Copy" onClick={copy} />}
            <Button label="Again" onClick={again} />
          </>
        )}
        <span className="grow" />
        <Button kind="quiet" label="Close" onClick={close} />
      </div>
    </>
  );
}
