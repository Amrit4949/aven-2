/* What can be dragged in the sidebar, and what each row takes. */

import type { Notebook, Space } from '../../main/library/places';
import { addTag, arrangeNotebooks, moveNotebook, moveNotes, setSections } from '../state/actions';
import { useApp } from '../state/app';
import { dragged, dropOn, type Rules } from '../ui/drag';
import { movedSection, readSections, SECTIONS, type SectionId } from './sections';

/** Notes dropped on a notebook move there; a notebook dropped beside this one takes its place in the order. */
export function notebookDrag(book: Notebook) {
  const rules: Rules = {
    'aven/notes': {
      spot: ({ books }) => (books.length === 1 && books[0] === book.id ? null : 'on'),
      drop: ({ ids }) => void moveNotes(ids, { id: book.id }),
    },
    'aven/notebook': {
      // Nothing goes above the Inbox.
      spot: (id, upper) => (id === book.id ? null : book.id !== 'inbox' && upper ? 'before' : 'after'),
      drop: (id, spot) => {
        const all = useApp.getState().notebooks;
        const moved = all.find((b) => b.id === id);
        if (!moved) return;
        const ids = all.map((b) => b.id).filter((x) => x !== id);
        ids.splice(ids.indexOf(book.id) + (spot === 'after' ? 1 : 0), 0, id);
        void arrangeNotebooks(ids, moved, book.spaceId);
      },
    },
  };
  return { ...(book.id === 'inbox' ? {} : dragged('aven/notebook', book.id)), ...dropOn(rules) };
}

export function spaceDrop(space: Space) {
  return dropOn({
    'aven/notebook': {
      spot: (id) => (useApp.getState().notebooks.find((b) => b.id === id)?.spaceId === space.id ? null : 'on'),
      drop: (id) => {
        const book = useApp.getState().notebooks.find((b) => b.id === id);
        if (book) void moveNotebook(book, { id: space.id });
      },
    },
  });
}

export function tagDrop(path: string) {
  return dropOn({ 'aven/notes': { spot: () => 'on', drop: ({ ids }) => void addTag(ids, path) } });
}

export function sectionDrag(id: SectionId) {
  return {
    ...dragged('aven/section', id),
    ...dropOn({
      'aven/section': {
        spot: (other, upper) => (other === id ? null : upper ? 'before' : 'after'),
        drop: (other, spot) => {
          const now = readSections(useApp.getState().settings.sections);
          const rest = now.order.filter((x) => x !== other);
          const to = rest.indexOf(id) + (spot === 'after' ? 1 : 0);
          const moved = other as SectionId;
          setSections(movedSection(now, moved, to), `${SECTIONS[moved]} moved`);
        },
      },
    }),
  };
}
