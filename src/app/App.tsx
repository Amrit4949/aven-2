import { useEffect } from 'react';
import { BringBack } from './back/BringBack';
import { Customize } from './home/Customize';
import { Home } from './home/Home';
import { listenForKeys } from './keys';
import { NoteList } from './list/NoteList';
import { useKeptEditor } from './note/held';
import { History } from './note/History';
import { NoteView } from './note/NoteView';
import { BringIn } from './old/BringIn';
import { PrintDialog } from './print/PrintDialog';
import { ExportDialog } from './export/ExportDialog';
import { FilesIn } from './files-in/FilesIn';
import { WebPage } from './files-in/WebPage';
import { SearchDialog } from './search/SearchDialog';
import { Copies } from './settings/Copies';
import { Settings } from './settings/Settings';
import { Sidebar } from './shell/Sidebar';
import { TasksPage } from './tasks/TasksPage';
import { Toast } from './shell/Toast';
import { TroubleBar } from './shell/TroubleBar';
import { TitleBar } from './shell/TitleBar';
import { inTrash, useApp } from './state/app';
import { useHelper } from './state/helper';
import { VoiceStrip } from './voice/Strip';
import { Button } from './ui/controls';
import { Icon } from './ui/Icon';
import { Tips } from './ui/Tips';
import { useWindowSize } from './ui/useWindowSize';

export function App() {
  const { spot, look, full, dialog, newNote } = useApp();
  useEffect(listenForKeys, []);
  // Whether there is a key; the key itself never comes to the window. Nothing is asked of the internet.
  useEffect(
    () =>
      void useHelper
        .getState()
        .look()
        .catch(() => undefined),
    [],
  );
  const editor = useKeptEditor();
  const notes = spot.place.view === 'notes';
  const size = useWindowSize();
  const small = size === 'small';
  const wide = notes && spot.noteId !== null && (full || small);
  const listOnly = small && notes && !wide;
  return (
    <div className="window" data-size={size} data-full={wide ? '' : undefined}>
      <TitleBar />
      <TroubleBar />
      <div className="columns">
        {!wide && <Sidebar />}
        {!wide && notes && (look.listOpen || small) && <NoteList />}
        <main className="panel" hidden={listOnly}>
          {spot.place.view === 'home' && <Home />}
          {spot.place.view === 'tasks' && <TasksPage />}
          {notes && spot.noteId && <NoteView editor={editor} />}
          {notes && !spot.noteId && !inTrash(spot.place) && (
            <div className="nothing">
              <Icon name="notes" size={20} />
              <p>Choose a note from the list, or start a new one.</p>
              <Button kind="primary" icon="plus" label="New note" onClick={newNote} />
            </div>
          )}
          {notes && !spot.noteId && inTrash(spot.place) && (
            <div className="nothing">
              <Icon name="trash" size={20} />
              <p>Notes moved to the trash wait here. Choose one to read it or bring it back.</p>
            </div>
          )}
          {!listOnly && <VoiceStrip />}
        </main>
      </div>
      {listOnly && <VoiceStrip />}
      {dialog === 'search' && <SearchDialog />}
      {dialog === 'settings' && <Settings />}
      {dialog === 'history' && spot.noteId && <History noteId={spot.noteId} />}
      {dialog === 'copies' && <Copies />}
      {dialog === 'customize' && <Customize />}
      {dialog === 'bring' && <BringIn />}
      {dialog === 'back' && <BringBack />}
      {dialog === 'print' && <PrintDialog />}
      {dialog === 'export' && <ExportDialog />}
      {dialog === 'files' && <FilesIn />}
      {dialog === 'web' && <WebPage />}
      <Toast />
      <Tips />
    </div>
  );
}
