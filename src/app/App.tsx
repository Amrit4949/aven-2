import { useEffect } from 'react';
import { Home, TasksPage } from './home/Home';
import { listenForKeys } from './keys';
import { NoteList } from './list/NoteList';
import { NoteView } from './note/NoteView';
import { SearchDialog } from './search/SearchDialog';
import { Settings } from './settings/Settings';
import { Sidebar } from './shell/Sidebar';
import { TroubleBar } from './shell/TroubleBar';
import { TitleBar } from './shell/TitleBar';
import { useApp } from './state/app';
import { Button, IconButton } from './ui/controls';
import { Icon } from './ui/Icon';
import { Tips } from './ui/Tips';
import { useWindowSize } from './ui/useWindowSize';

export function App() {
  const { spot, look, full, dialog, toast, set, newNote } = useApp();
  useEffect(listenForKeys, []);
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
          {notes && spot.noteId && <NoteView />}
          {notes && !spot.noteId && (
            <div className="nothing">
              <Icon name="notes" size={20} />
              <p>Choose a note from the list, or start a new one.</p>
              <Button kind="primary" icon="plus" label="New note" onClick={newNote} />
            </div>
          )}
        </main>
      </div>
      {dialog === 'search' && <SearchDialog />}
      {dialog === 'settings' && <Settings />}
      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          <IconButton icon="close" label="Close" small onClick={() => set({ toast: null })} />
        </div>
      )}
      <Tips />
    </div>
  );
}
