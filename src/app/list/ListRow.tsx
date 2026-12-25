/* One row of the list. A list may hold thousands, so a row is drawn again only when what it shows changes. */

import { memo, type DragEvent, type MouseEvent } from 'react';
import type { NoteHead } from '../../main/library/library';
import { fileUrl } from '../../shared/files';
import { Icon } from '../ui/Icon';

export interface RowActions {
  click: (e: MouseEvent, note: NoteHead) => void;
  menu: (e: MouseEvent, note: NoteHead) => void;
  drag: (e: DragEvent, note: NoteHead) => void;
}
interface Props {
  note: NoteHead;
  /** The note open beside the list. */
  open: boolean;
  chosen: boolean;
  /** Whether anything is chosen: then the chosen rows are the selected ones, not the open one. */
  choosing: boolean;
  /** The one row Tab leads to; the arrows go on from it. */
  tabStop: boolean;
  /** When it was changed, in words. */
  time: string;
  notebook: string | undefined;
  draggable: boolean;
  actions: RowActions;
}

function Row({ note, open, chosen, choosing, tabStop, time, notebook, draggable, actions }: Props) {
  const title = note.title || note.firstLine || 'Untitled';
  return (
    <button
      type="button"
      role="option"
      aria-selected={choosing ? chosen : open}
      className={`list-row${chosen ? ' is-chosen' : ''}${open ? ' is-open' : ''}`}
      tabIndex={tabStop ? 0 : -1}
      data-note={note.id}
      data-cut={title}
      draggable={draggable}
      onDragStart={(e) => actions.drag(e, note)}
      onClick={(e) => actions.click(e, note)}
      // The right button, and the menu key or Shift+F10 on a row that has the focus.
      onContextMenu={(e) => actions.menu(e, note)}
    >
      <span className="list-meta">
        {note.pinnedAt && <Icon name="pin" size={14} />}
        {notebook && (
          <>
            <span className="list-book">{notebook}</span> ·{' '}
          </>
        )}
        {time}
      </span>
      <span className="list-title cut">{title}</span>
      <span className="list-text">{note.snippet}</span>
      {note.cover && <img className="list-cover" src={fileUrl(note.cover)} alt="" loading="lazy" draggable={false} />}
    </button>
  );
}

const SHOWN = ['id', 'title', 'firstLine', 'snippet', 'cover', 'pinnedAt'] as const;
export const ListRow = memo(Row, (a, b) =>
  (Object.keys(b) as (keyof Props)[]).every((key) =>
    key === 'note' ? SHOWN.every((part) => a.note[part] === b.note[part]) : a[key] === b[key],
  ),
);
