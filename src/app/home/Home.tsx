/* The first page: what was open last, what is to be done, and a place to write at once. */

import { useEffect, useRef, useState } from 'react';
import { textDoc } from '../../shared/doc/types';
import { fileUrl } from '../note/pictures';
import { when } from '../list/NoteList';
import { ALL, beforeClosing, useApp } from '../state/app';
import { library } from '../state/library';
import { Button, Tick } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { useNow } from '../ui/useNow';

export function greeting(hour: number): string {
  return hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}
export function Home() {
  const { recent, openNote, go } = useApp();
  const time = useNow();
  const now = new Date(time);
  return (
    <div className="home">
      <header className="home-head">
        <h1>{greeting(now.getHours())}</h1>
        <span>{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
      </header>
      <section className="widget widget-wide" aria-label="Recent notes">
        <h2>
          Recent notes
          <button type="button" className="widget-all" onClick={() => go(ALL)}>
            See all
          </button>
        </h2>
        <div className="cards">
          {recent.slice(0, 6).map((n) => (
            <button type="button" className="card note-card" key={n.id} onClick={() => openNote(n.id)}>
              <b>{n.title || n.firstLine || 'Untitled'}</b>
              <span className="card-text">{n.snippet}</span>
              {n.cover && <img src={fileUrl(n.cover)} alt="" />}
              <span className="card-foot">{when(n.updatedAt, time)}</span>
            </button>
          ))}
        </div>
      </section>
      <div className="widgets">
        <Tasks most={7} />
        <QuickNote />
        <ScratchPad />
      </div>
    </div>
  );
}

/** All tasks on a page of their own. */
export function TasksPage() {
  return (
    <div className="home tasks-page">
      <Tasks />
    </div>
  );
}

function Tasks({ most = Infinity }: { most?: number }) {
  const { tasks, refresh } = useApp();
  const [typed, setTyped] = useState('');
  const today = new Date(useNow()).toLocaleDateString('en-CA');
  const add = () => {
    const words = typed;
    setTyped('');
    // A task that could not be written comes back into the field, unless a new one is being typed there.
    if (words.trim())
      void library.addTask(words).then(refresh, (e: unknown) => {
        setTyped((now) => now || words);
        throw e;
      });
  };
  return (
    <section className="widget" aria-label="My tasks">
      <h2>My tasks</h2>
      <div className="card">
        <form
          className="task-add"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Icon name="plus" size={16} />
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Add a task"
            aria-label="Add a task"
          />
        </form>
        {tasks.slice(0, most).map((t) => (
          <div className={`task${t.doneAt ? ' is-done' : ''}`} key={t.id}>
            <Tick
              done={t.doneAt !== null}
              label={t.text}
              onToggle={(done) => void library.tickTask(t.id, done).then(refresh)}
            />
            <span>{t.text}</span>
            {t.dueOn && !t.doneAt && (
              <em className={t.dueOn < today ? 'is-late' : ''}>
                {t.dueOn === today
                  ? 'Today'
                  : new Date(`${t.dueOn}T12:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </em>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/** What is typed on Home is kept as a setting while it is typed, so leaving the page or closing Aven loses nothing. */
function useKept(key: string): [string, (value: string) => void, () => string] {
  const { settings, setSetting } = useApp();
  const [text, setText] = useState(String(settings[key] ?? ''));
  const latest = useRef(text);
  const unsaved = useRef<string>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = useRef(() => {
    clearTimeout(timer.current);
    if (unsaved.current !== undefined) setSetting(key, unsaved.current);
    unsaved.current = undefined;
  });
  useEffect(() => {
    const now = save.current;
    beforeClosing.add(now);
    return () => {
      beforeClosing.delete(now);
      now();
    };
  }, []);
  const type = (value: string) => {
    setText(value);
    latest.current = value;
    unsaved.current = value;
    clearTimeout(timer.current);
    timer.current = setTimeout(save.current, 400);
  };
  return [text, type, () => latest.current];
}

function QuickNote() {
  const { refresh, set } = useApp();
  const [text, setText, latest] = useKept('quickNote');
  const save = () =>
    void library.createNote({ doc: textDoc(text.trim()) }).then(async () => {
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

function ScratchPad() {
  const [text, setText] = useKept('scratchPad');
  return (
    <section className="widget" aria-label="Scratch pad">
      <h2>Scratch pad</h2>
      <div className="card scratch">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Always here, on every visit"
          aria-label="Scratch pad"
        />
      </div>
    </section>
  );
}
