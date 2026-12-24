/* Moving to the trash and back. Nothing is ever destroyed: it is a mark on the note. */

import { useApp, type Place } from './app';
import { library } from './library';
import { flushAll } from './savers';
import { noSuchNote } from './trouble';

export async function restore(ids: string[]): Promise<void> {
  await library.restore(ids);
  const app = useApp.getState();
  app.reopen(); // the open note may be one of them
  await app.refresh();
}

/** Moves the open note to the trash, goes to `then`, and offers to take it back. */
export async function moveToTrash(id: string, then: Place): Promise<void> {
  await flushAll(); // the last words go with it
  const app = useApp.getState();
  // A new note with nothing typed in it is not in the library, so there is nothing to move.
  const there = await library.readNote(id).then(
    () => true,
    (e: unknown) => {
      if (noSuchNote(e)) return false;
      throw e; // said in the bar; the note stays open and is not called moved
    },
  );
  if (there) await library.trash([id]);
  const from = app.spot.place;
  app.go(then);
  await app.refresh();
  if (!there) return;
  app.set({
    toast: {
      text: 'Moved to trash',
      action: {
        label: 'Undo',
        run: async () => {
          await restore([id]);
          useApp.getState().go(from, id);
        },
      },
    },
  });
}
