/* Screens that are drawn but not connected yet. They use the app's own parts, so a phase
   can move one into src/app and connect it. `npm run mockups`, then ?screen=settings
   or ?screen=bring-in or ?screen=report, and &group=library for one group of Settings. */

import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import '../src/app/styles/tokens.css';
import '../src/app/styles/controls.css';
import '../src/app/styles/shell.css';
import '../src/app/styles/note-view.css';
import './mockups.css';

window.aven = {
  call: async () => null,
  ask: async () => null,
  onNews: () => undefined,
  onFlush: () => undefined,
  setTheme: () => undefined,
  setScale: () => undefined,
  platform: 'win32',
};
const { GROUPS, Settings, SettingRow } = await import('../src/app/settings/Settings');
const { Button, Segmented, Stepper, Switch, IconButton } = await import('../src/app/ui/controls');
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
const LibraryGroup = () => (
  <>
    <h3>Trash</h3>
    <SettingRow name="14 notes in the trash" note="Aven never empties the trash by itself.">
      <Button label="Open trash" />
    </SettingRow>
    <h3>Safety</h3>
    <SettingRow name="Safety copies" note="Last copy: today, 9:12 am. Opened and checked.">
      <Button label="See copies" />
    </SettingRow>
    <SettingRow name="Older versions" note="Open a note, then Note options, History.">
      <span className="set-ok">
        <Icon name="check" size={16} />
        On
      </span>
    </SettingRow>
    <h3>Where your library is</h3>
    <SettingRow name="On this computer" note="412 notes, 236 files, 128 MB">
      <Button label="Open folder" />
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
  more('library', 'Library and trash', 'folder', LibraryGroup),
  more('drive', 'Drive copy', 'cloudOk', Drive),
  more('ai', 'AI helper', 'sparkle'),
  more('import', 'Import and export', 'bringIn'),
  GROUPS[1] as Group,
  more('about', 'About Aven', 'info'),
];

function Count({ icon, n, what }: { icon: Group['icon']; n: string; what: string }) {
  return (
    <div className="bring-count">
      <Icon name={icon} size={18} />
      <b className="tnum">{n}</b>
      <span>{what}</span>
    </div>
  );
}
function Sheet({ title, children, foot }: { title: string; children: ReactNode; foot: ReactNode }) {
  return (
    <div className="scrim">
      <section className="dialog bring" role="dialog" aria-label={title}>
        <header className="dialog-head">
          <h2>{title}</h2>
          <IconButton icon="close" label="Close" />
        </header>
        <div className="dialog-body">{children}</div>
        <footer className="dialog-foot">{foot}</footer>
      </section>
    </div>
  );
}
const BringIn = () => (
  <Sheet
    title="Bring in your old notes"
    foot={
      <>
        <Button kind="quiet" label="Not now" />
        <Button kind="primary" label="Bring them in" />
      </>
    }
  >
    <p>
      Aven found your old library on this computer. It will be copied. The old Aven and everything in it stay exactly as
      they are.
    </p>
    <div className="bring-counts">
      <Count icon="notes" n="412" what="notes" />
      <Count icon="notebook" n="9" what="notebooks" />
      <Count icon="picture" n="236" what="pictures and files" />
      <Count icon="pen" n="15" what="notes with pen marks" />
    </div>
    <SettingRow name="Leave out empty notes" note="31 notes have no title, no words and no picture.">
      <Switch on label="Leave out empty notes" />
    </SettingRow>
    <SettingRow name="Leave out the old sample notes" note="12 notes came with the old app. They go to the trash.">
      <Switch on label="Leave out the old sample notes" />
    </SettingRow>
  </Sheet>
);
const Report = () => (
  <Sheet title="Your notes are here" foot={<Button kind="primary" label="Start writing" />}>
    <div className="bring-good">
      <Icon name="check" size={20} />
      <div>
        <b>369 of 369 notes, every word checked</b>
        <p>Each note was read again after copying and compared with the old one, letter by letter.</p>
      </div>
    </div>
    <div className="bring-counts">
      <Count icon="picture" n="236" what="pictures and files" />
      <Count icon="underline" n="214" what="pen lines made real" />
      <Count icon="pen" n="96" what="drawings kept on their words" />
      <Count icon="task" n="18" what="tasks" />
    </div>
    <h3>Worth a look</h3>
    <SettingRow
      name="Mock test 2: History"
      note="The old pen marks could not be placed surely. The note is here, and a picture of the old page is kept with it."
    >
      <Button label="Open" />
    </SettingRow>
    <SettingRow name="2 pictures were already missing in the old app" note="Their places are marked in the notes.">
      <Button label="Show" />
    </SettingRow>
  </Sheet>
);

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get('theme') ?? 'light';
const screen = q.get('screen') ?? 'settings';
createRoot(document.getElementById('root') as HTMLElement).render(
  <div className="window">
    {screen === 'settings' ? (
      <Settings groups={ALL} first={q.get('group') ?? 'library'} />
    ) : screen === 'report' ? (
      <Report />
    ) : (
      <BringIn />
    )}
  </div>,
);
