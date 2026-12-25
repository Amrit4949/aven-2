/* The first page: what was open last, what is to be done, and a place to write at once. Which of these it shows,
   and in which order, is the person's own choice. */

import { useState, type ReactNode } from 'react';
import type { NoteHead } from '../../main/library/library';
import { textDoc } from '../../shared/doc/types';
import { fileUrl } from '../../shared/files';
import { NoteMenu } from '../list/NoteMenu';
import { when } from '../list/when';
import { ALL, useApp } from '../state/app';
import { library } from '../state/library';
import { writingPage } from '../state/writing';
import { Button } from '../ui/controls';
import { menuAt, Popover, type Anchor } from '../ui/layers';
import { useNow } from '../ui/useNow';
import { Customize } from './Customize';
import { HomeTasks } from './HomeTasks';
import { ScratchPads } from './ScratchPads';
import { useKept } from './useKept';
import { readHome, type WidgetId } from './widgets';

export function greeting(hour: number): string {
  return hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}
export function Home() {
  const { settings, dialog, set } = useApp();
  const now = new Date(useNow());
  const look = readHome(settings.home);
  const shown = look.order.filter((id) => !look.hidden.includes(id));
  const parts: Record<WidgetId, () => ReactNode> = {
    recent: () => <Recent key="recent" />,
    pinned: () => <Pinned key="pinned" />,
    tasks: () => <HomeTasks key="tasks" />,
    quick: () => <QuickNote key="quick" />,
    scratch: () => <ScratchPads key="scratch" />,
  };
  return (
    <div className="home">
      <header className="home-head">
        <h1>{greeting(now.getHours())}</h1>
        <span>{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        <Button
          kind="quiet"
          icon="settings"
          label="Customize"
          className="home-custom"
          onClick={() => set({ dialog: 'customize' })}
        />
      </header>
      <div className="widgets">{shown.map((id) => parts[id]())}</div>
      {!shown.length && <p className="home-empty">Home shows nothing now. Press Customize to bring its parts back.</p>}
      {dialog === 'customize' && <Customize />}
    </div>
  );
}

/** Notes as cards. A right press on one gives the menu of the list. */
function Cards({ notes, wrap }: { notes: NoteHead[]; wrap?: boolean }) {
  const openNote = useApp((s) => s.openNote);
  const time = useNow();
  const [menu, setMenu] = useState<{ at: Anchor; note: NoteHead } | null>(null);
  const close = () => setMenu(null);
  return (
    <div className={`cards${wrap ? ' cards-all' : ''}`}>
      {notes.map((n) => (
        <button
          type="button"
          className="card note-card"
          key={n.id}
          onClick={() => openNote(n.id)}
          onContextMenu={(e) => setMenu({ at: menuAt(e), note: n })}
        >
          <b>{n.title || n.firstLine || 'Untitled'}</b>
          <span className="card-text">{n.snippet}</span>
          {n.cover && <img src={fileUrl(n.cover)} alt="" />}
          <span className="card-foot">{when(n.updatedAt, time)}</span>
        </button>
      ))}
      {menu && (
        <Popover at={menu.at} onClose={close}>
          <NoteMenu ids={[menu.note.id]} notes={[menu.note]} onOpen={() => openNote(menu.note.id)} close={close} />
        </Popover>
      )}
    </div>
  );
}

function Recent() {
  const { recent, go } = useApp();
  return (
    <section className="widget widget-wide" aria-label="Recent notes">
      <h2>
        Recent notes
        <button type="button" className="widget-all" onClick={() => go(ALL)}>
          See all
        </button>
      </h2>
      <Cards notes={recent.slice(0, 6)} />
      {!recent.length && <p className="home-none">The notes you open are shown here.</p>}
    </section>
  );
}

function Pinned() {
  const pinned = useApp((s) => s.pinned);
  return (
    <section className="widget widget-wide" aria-label="Pinned notes">
      <h2>Pinned notes</h2>
      <Cards notes={pinned} wrap />
      {!pinned.length && <p className="home-none">Pin a note from its right-press menu, and it stands here.</p>}
    </section>
  );
}

function QuickNote() {
  const { refresh, set, settings, setSetting } = useApp();
  const [text, setText, latest] = useKept(String(settings.quickNote ?? ''), (v) => setSetting('quickNote', v));
  const save = () =>
    void library.createNote({ doc: textDoc(text.trim()), page: writingPage() }).then(async () => {
      // Whatever was typed while it was being saved stays.
      const now = latest();
      setText(now.startsWith(text) ? now.slice(text.length).trimStart() : now);
      await refresh();
      set({ toast: { text: 'Saved to the Inbox' } });
    });
  return (
    <section className="widget" aria-label="Quick note">
      <h2>Quick note</h2>
      <div className="card quick">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write something down before it is gone"
          aria-label="Quick note"
        />
        <div className="quick-foot">
          <span>Goes to the Inbox</span>
          <Button kind="secondary" label="Save" disabled={!text.trim()} onClick={save} />
        </div>
      </div>
    </section>
  );
}
