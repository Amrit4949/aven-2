/* What pasting and dropping need of the app: the library, the settings and the toast. */

import type { PasteHost } from '../../editor/plugins/paste';
import { probeVideo } from '../../editor/plugins/videoFacts';
import { fileUrl } from '../../shared/files';
import { useApp } from '../state/app';
import { ask } from '../state/ask';
import { library } from '../state/library';
import { written } from '../state/savers';
import { shown } from '../state/shown';
import { writingOf, writingPage } from '../state/writing';

export const say: PasteHost['say'] = (text, action) =>
  useApp.getState().set({ toast: { text, ...(action ? { action } : {}) } });

export const pasteHost: PasteHost = {
  addBytes: (bytes, name) => ask('file.add', bytes, name),
  takeFiles: (files) => window.aven.takeFiles(files),
  playsVideo: async (id) => {
    const facts = await probeVideo(fileUrl(id));
    if (facts) await library.setVideoFacts(id, facts);
    return facts !== null;
  },
  tidyOn: () => writingOf(useApp.getState().settings).tidy ?? true,
  say,
  note: () => shown.note,
  append: async (noteId, notebookId, blocks) => {
    if (!(await written(noteId))) throw new Error('Words of that note wait to be saved');
    // The look is for a note that was never written and is made here; one that is there keeps its own.
    await library.appendBlocks(noteId, notebookId, blocks, writingPage());
    // Also where the window only keeps it, out of sight: it lets go of it then.
    if (useApp.getState().spot.noteId === noteId || shown.note?.id === noteId) useApp.getState().reopen();
    void useApp.getState().refresh();
  },
};
