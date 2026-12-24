/* Screens that are drawn but not connected yet. They use the app's own parts, so a phase
   can move one into src/app and connect it. `npm run mockups`, then ?screen=settings
   and &group=writing for one group of Settings. */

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
};
const { GROUPS, Settings } = await import('../src/app/settings/Settings');
const { SettingRow } = await import('../src/app/settings/SettingRow');
const { Button, Segmented, Stepper, Switch } = await import('../src/app/ui/controls');
const { Icon } = await import('../src/app/ui/Icon');
type Group = (typeof GROUPS)[number];

const Writing = () => (
  <>
    <h3>New notes</h3>
    <SettingRow name="Usual text size" note="Every note without a size of its own follows this.">
      <Stepper value={16} label="Usual text size" />
    </SettingRow>
    <SettingRow name="Page width">
      <Segmented
        label="Page width"
        value="standard"
        options={[
          { id: 'standard', label: 'Standard' },
          { id: 'wide', label: 'Wide' },
        ]}
      />
    </SettingRow>
    <h3>While writing</h3>
    <SettingRow
      name="Tidy up text pasted from a PDF"
      note="Joins broken lines and makes real bullets. One undo brings the raw text back."
    >
      <Switch on label="Tidy up text pasted from a PDF" />
    </SettingRow>
    <SettingRow name="Smart lines" note="A pen line under words becomes a real underline, a loop becomes a ring.">
      <Switch on label="Smart lines" />
    </SettingRow>
  </>
);
const Drive = () => (
  <>
    <h3>Copy to Google Drive</h3>
    <SettingRow
      name="Keep a copy in Drive"
      note="Every note as a readable file, with its pictures. Aven only adds and updates files in its own folder."
    >
      <Switch on label="Keep a copy in Drive" />
    </SettingRow>
    <SettingRow name="Folder" note="Google Drive, My Drive, Aven Library">
      <Button label="Change" />
    </SettingRow>
    <SettingRow name="Everything is copied" note="Last file written 2 minutes ago.">
      <span className="set-ok">
        <Icon name="cloudOk" size={16} />
        Up to date
      </span>
    </SettingRow>
    <h3>If this computer is lost</h3>
    <SettingRow name="Bring notes back from the copy" note="Adds what is missing here. It never replaces a newer note.">
      <Button label="Bring back" />
    </SettingRow>
  </>
);
const Empty = () => <p className="set-note">Drawn in its own phase.</p>;
const more = (id: string, name: string, icon: Group['icon'], body: Group['body'] = Empty): Group => ({
  id,
  name,
  icon,
  body,
});
const ALL: Group[] = [
  GROUPS[0] as Group,
  more('writing', 'Writing', 'pen', Writing),
  more('drive', 'Drive copy', 'cloudOk', Drive),
  more('ai', 'AI helper', 'sparkle'),
  GROUPS[2] as Group,
  GROUPS[3] as Group,
  more('about', 'About Aven', 'info'),
];

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get('theme') ?? 'light';
createRoot(document.getElementById('root') as HTMLElement).render(
  <div className="window">
    <Settings groups={ALL} first={q.get('group') ?? 'writing'} />
  </div>,
);
