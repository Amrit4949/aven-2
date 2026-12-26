/* One question at a time: what was asked, the pieces of the answer as they come, and how it ended. */

import { useEffect, useRef, useState } from 'react';
import type { AiAnswer, JobId } from '../../shared/ai';
import { ask } from '../state/ask';
import { asking } from '../state/asking';
import type { Sent } from './helperSent';

export interface Run {
  id: string;
  job: JobId;
  sent: Sent;
  exam?: 'prelims' | 'mains';
  count?: number;
  /** The answer so far. */
  text: string;
  /** Null while it is coming. */
  answer: AiAnswer | null;
}
export interface Wanted {
  job: JobId;
  sent: Sent;
  question: string;
  exam?: 'prelims' | 'mains';
  count?: number;
}

/** How often the answer is drawn anew while it grows, in ms. */
const PACE = 120;

export function useAsking() {
  const [run, setRun] = useState<Run | null>(null);
  const now = useRef<{ id: string; text: string; timer?: ReturnType<typeof setTimeout> } | null>(null);
  const end = () => {
    const current = now.current;
    now.current = null;
    if (!current) return;
    clearTimeout(current.timer);
    asking.piece = null;
  };
  // A box that is closed stops its question.
  useEffect(
    () => () => {
      const id = now.current?.id;
      if (id) void ask('ai.stop', id);
      end();
    },
    [],
  );

  const start = ({ job, sent, question, exam, count }: Wanted) => {
    end();
    const id = crypto.randomUUID();
    const mine: NonNullable<typeof now.current> = { id, text: '' };
    now.current = mine;
    asking.piece = (from, text) => {
      if (from !== id) return;
      mine.text += text;
      mine.timer ??= setTimeout(() => {
        mine.timer = undefined;
        setRun((r) => (r?.id === id && !r.answer ? { ...r, text: mine.text } : r));
      }, PACE);
    };
    setRun({ id, job, sent, exam, count, text: '', answer: null });
    const over = (answer: AiAnswer) => {
      // A newer question has taken its place, or the box is gone.
      if (now.current !== mine) return;
      end();
      setRun({ id, job, sent, exam, count, text: answer.ok ? answer.text : mine.text, answer });
    };
    void ask('ai.ask', {
      id,
      job,
      ...(sent.title ? { title: sent.title } : {}),
      ...(sent.text ? { text: sent.text } : {}),
      ...(sent.picture ? { picture: sent.picture } : {}),
      ...(question ? { question } : {}),
      ...(exam ? { exam } : {}),
      ...(count ? { count } : {}),
    }).then(over, () => over({ ok: false, why: 'other' }));
  };
  const stop = () => {
    if (now.current) void ask('ai.stop', now.current.id);
  };
  return { run, start, stop };
}
