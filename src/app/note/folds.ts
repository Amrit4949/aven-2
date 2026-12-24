/* Which headings of the open note are folded is remembered apart from the note, in the setting `folds`, so that
   reading a note never changes it. */

import type { Editor } from '@tiptap/core';
import { useEffect } from 'react';
import { foldingKey, toKeep, type Kept } from '../../editor/plugins/folding';
import { useApp } from '../state/app';

const SETTING = 'folds';
const all = () => (useApp.getState().settings[SETTING] ?? {}) as Record<string, Kept>;

/** Told once a note has been put into the editor. */
export function loadFolds(editor: Editor, noteId: string): void {
  const load = { note: noteId, folds: all()[noteId] ?? {} };
  editor.view.dispatch(editor.state.tr.setMeta(foldingKey, { load }).setMeta('addToHistory', false));
}

export function useKeptFolds(editor: Editor): void {
  useEffect(() => {
    let last = foldingKey.getState(editor.state);
    const heard = () => {
      const now = foldingKey.getState(editor.state);
      const before = last;
      last = now;
      // Another note, or this one read anew, has only been told what was kept.
      if (!now?.note || now.note !== before?.note || now.own === before.own) return;
      const { [now.note]: was, ...rest } = all();
      const kept = toKeep(editor.state.doc, now.own);
      const next = Object.keys(kept).length ? { ...rest, [now.note]: kept } : rest;
      if (was || Object.keys(kept).length) useApp.getState().setSetting(SETTING, next);
    };
    editor.on('transaction', heard);
    return () => {
      editor.off('transaction', heard);
    };
  }, [editor]);
}
