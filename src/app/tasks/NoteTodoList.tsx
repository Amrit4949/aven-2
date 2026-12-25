/* "In your notes": the open to-dos of all notes, by note. */

import { useEffect } from 'react';
import { useApp } from '../state/app';
import { readTodos, tickTodo, useTodos } from '../state/todos';
import { Tick } from '../ui/controls';

export function NoteTodoList() {
  const { notes, more } = useTodos();
  const openNote = useApp((s) => s.openNote);
  useEffect(() => void readTodos(true), []);
  // Something was done to notes while the page is open.
  useEffect(() => useApp.subscribe((s, before) => void (s.touched !== before.touched && readTodos(false))), []);
  if (!notes?.length) return null;
  const count = notes.reduce((n, note) => n + note.items.filter((i) => !i.done).length, 0);
  return (
    <section className="task-group" aria-label="In your notes">
      <h2>
        In your notes <span className="tnum">{count}</span>
      </h2>
      {more > 0 && (
        <p className="todos-more">
          From the 200 notes changed last. {more === 1 ? '1 more note has' : `${more} more notes have`} open to-dos: to
          see them all, search for has:open-todo.
        </p>
      )}
      {notes.map((note) => (
        <div className="card note-todos" key={note.noteId}>
          <button type="button" className="note-todos-name" onClick={() => openNote(note.noteId)}>
            {note.title || 'Untitled'}
          </button>
          {note.items.map((item) => (
            <div className={`task task-full${item.done ? ' is-done' : ''}`} key={`${item.place} ${item.text}`}>
              <Tick
                done={item.done}
                label={item.text}
                onToggle={(on) => void tickTodo(note.noteId, item.place, item.text, on)}
              />
              <span>{item.text}</span>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
