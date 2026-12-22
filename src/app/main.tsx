import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/controls.css';
import './styles/shell.css';
import './styles/note.css';
import './styles/note-view.css';
import './styles/home.css';
import { App } from './App';
import { useApp } from './state/app';

await useApp.getState().start();
createRoot(document.getElementById('root') as HTMLElement).render(<App />);
