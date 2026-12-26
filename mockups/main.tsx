/* Screens that are drawn but not connected yet. They use the app's own parts, so a phase
   can move one into src/app and connect it. `npm run mockups`, then ?screen=settings
   and &group=ai for one group of Settings. */

import { createRoot } from 'react-dom/client';
import '../src/app/styles/tokens.css';
import '../src/app/styles/controls.css';
import '../src/app/styles/shell.css';
import '../src/app/styles/note-view.css';

window.aven = {
  call: async () => null,
  ask: async () => null,
  onNews: () => undefined,
  onFlush: () => undefined,
  setTheme: () => undefined,
  setScale: () => undefined,
  platform: 'win32',
  takeFiles: async () => ({ files: [], tooLarge: [], failed: [], without: [] }),
};
const { GROUPS, Settings } = await import('../src/app/settings/Settings');
type Group = (typeof GROUPS)[number];

const Empty = () => <p className="set-note">Drawn in its own phase.</p>;
const more = (id: string, name: string, icon: Group['icon'], body: Group['body'] = Empty): Group => ({
  id,
  name,
  icon,
  body,
});
const ALL: Group[] = [
  ...GROUPS.slice(0, 4), // up to the Drive copy
  more('ai', 'AI helper', 'sparkle'),
  ...GROUPS.slice(4),
  more('about', 'About Aven', 'info'),
];

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get('theme') ?? 'light';
createRoot(document.getElementById('root') as HTMLElement).render(
  <div className="window">
    <Settings groups={ALL} first={q.get('group') ?? 'ai'} />
  </div>,
);
