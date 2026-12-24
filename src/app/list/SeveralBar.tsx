/* The bar that takes the place of the list's head while notes are chosen. */

import type { NoteHead } from '../../main/library/library';
import { addTag, moveNotes, pinNotes, restoreNotes, trashNotes } from '../state/actions';
import { useApp } from '../state/app';
import { IconButton } from '../ui/controls';
import { Popover, useLayer, useMenu } from '../ui/layers';
import { MovePicker, TagPicker } from '../ui/pickers';

export function SeveralBar({ ids, notes, trash }: { ids: string[]; notes: NoteHead[]; trash: boolean }) {
  const set = useApp((s) => s.set);
  const move = useMenu();
  const tag = useMenu();
  const none = () => set({ chosen: [] });
  useLayer(none);
  const pinned = notes.length === ids.length && notes.every((n) => n.pinnedAt !== null);
  return (
    <header className="list-head several">
      <span className="several-count tnum" role="status">
        {ids.length.toLocaleString('en-IN')} chosen
      </span>
      <span className="grow" />
      {trash ? (
        <IconButton
          icon="back"
          label="Restore"
          small
          onClick={() => {
            none();
            void restoreNotes(ids);
          }}
        />
      ) : (
        <>
          <IconButton icon="notebook" label="Move to" small onClick={move.toggle} />
          <IconButton icon="tag" label="Add tag" small onClick={tag.toggle} />
          <IconButton icon="pin" label={pinned ? 'Unpin' : 'Pin'} small onClick={() => void pinNotes(ids, !pinned)} />
          <IconButton
            icon="trash"
            label="Move to trash"
            keys="Delete"
            small
            onClick={() => {
              none();
              void trashNotes(ids);
            }}
          />
        </>
      )}
      <IconButton icon="close" label="Stop choosing" keys="Esc" small onClick={none} />
      {move.anchor && (
        <Popover at={move.anchor} onClose={move.close} placement="bottom-end">
          <MovePicker
            current={null}
            onPick={(to) => {
              move.close();
              none();
              void moveNotes(ids, to);
            }}
          />
        </Popover>
      )}
      {tag.anchor && (
        <Popover at={tag.anchor} onClose={tag.close} placement="bottom-end">
          <TagPicker
            onPick={(name) => {
              tag.close();
              void addTag(ids, name);
            }}
          />
        </Popover>
      )}
    </header>
  );
}
