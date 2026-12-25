/* Above a note that has several pictures still on the web: get them all, or take the chips away. */

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { chipsIn, getAll, removeChips } from '../state/webPictures';
import { Button } from '../ui/controls';
import { Icon } from '../ui/Icon';

export function WebBar({ editor }: { editor: Editor }) {
  const count = useEditorState({ editor, selector: ({ editor: e }) => chipsIn(e.state.doc).length });
  if (count < 2) return null;
  return (
    // The keys stay with the note, so that Ctrl+Z takes back what comes.
    <div className="web-bar" role="status" onMouseDown={(e) => e.preventDefault()}>
      <Icon name="globe" size={16} />
      <span>{count} pictures are still on the web</span>
      <Button kind="secondary" label="Get all" onClick={() => getAll(editor)} />
      <Button kind="quiet" label="Remove all chips" onClick={() => removeChips(editor)} />
    </div>
  );
}
