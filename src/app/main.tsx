import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/controls.css';
import './styles/shell.css';
import './styles/note.css';
import './styles/note-view.css';
import './styles/home.css';
import { App } from './App';
import { useApp } from './state/app';
import { ask } from './state/ask';

await useApp.getState().start();
createRoot(document.getElementById('root') as HTMLElement).render(<App />);
const state = await ask('library.state');
if (state.ok && state.back)
  useApp.getState().set({
    toast:
      state.back === 1
        ? 'Words that were not saved are back, in a note marked (rescued).'
        : `Words that were not saved are back, in ${state.back} notes marked (rescued).`,
  });
