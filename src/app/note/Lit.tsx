/* The words lit after a search have no bar and no button. Escape puts them out, once nothing lies above the page. */

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { findKey, type FindAsk } from '../../editor/plugins/find';
import { useLayer } from '../ui/layers';

export function Lit({ editor }: { editor: Editor }) {
  const lit = useEditorState({
    editor,
    selector: ({ editor: e }) => Boolean(findKey.getState(e.state)?.lit),
  });
  return lit ? <Out editor={editor} /> : null;
}

function Out({ editor }: { editor: Editor }) {
  useLayer(() => editor.view.dispatch(editor.state.tr.setMeta(findKey, { do: 'off' } satisfies FindAsk)));
  return null;
}
