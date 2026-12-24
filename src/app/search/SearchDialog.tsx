/* Ctrl+K: notes, notebooks and actions in one box. Arrow keys choose, Enter opens. */

import { useEffect, useState } from 'react';
import type { NoteHead } from '../../main/library/library';
import { APP_KEYS } from '../keys';
import { when } from '../list/when';
import { inNotebook, useApp } from '../state/app';
import { library } from '../state/library';
import { Kbd } from '../ui/controls';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { useLayer } from '../ui/layers';
import { useNow } from '../ui/useNow';

interface Hit {
  id: string;
  icon: IconName;
  title: string;
  text?: string;
  side?: string;
  keys?: string;
  run: () => void;
}

export function SearchDialog() {
  const { recent, notebooks, openNote, go, set } = useApp();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<NoteHead[]>([]);
  const [at, setAt] = useState(0);
  const time = useNow();
  const close = () => set({ dialog: null });
  useLayer(close);
  useEffect(() => {
    let old = false;
    if (query.trim())
      void library.list({ query }, 'updated', 20).then((r) => {
        if (!old) setFound(r.notes);
      });
    return () => {
      old = true;
    };
  }, [query]);
  const q = query.trim().toLowerCase();
  const names = new Map(notebooks.map((b) => [b.id, b.name]));
  const notes: Hit[] = (q ? found : recent.slice(0, 5)).map((n) => ({
    id: n.id,
    icon: 'notes',
    title: n.title || n.firstLine || 'Untitled',
    text: n.snippet,
    side: `${names.get(n.notebookId) ?? ''} · ${when(n.updatedAt, time)}`,
    // The words looked for are lit in the note that opens.
    run: () => openNote(n.id, q ? { find: query } : undefined),
  }));
  const books: Hit[] = (q ? notebooks.filter((b) => b.name.toLowerCase().includes(q)) : []).slice(0, 4).map((b) => ({
    id: b.id,
    icon: 'notebook',
    title: b.name,
    side: `${b.count} notes`,
    run: () => go(inNotebook(b)),
  }));
  const actions: Hit[] = APP_KEYS.filter((k) => k.id !== 'search' && k.label.toLowerCase().includes(q))
    .slice(0, q ? 4 : 3)
    .map((k) => ({
      id: k.id,
      icon: k.id === 'new' ? 'plus' : k.id === 'settings' ? 'settings' : 'keyboard',
      title: k.label,
      keys: k.keys,
      run: () => {
        close();
        k.run();
      },
    }));
  const groups = [
    { title: q ? 'Notes' : 'Opened last', hits: notes },
    { title: 'Notebooks', hits: books },
    { title: 'Actions', hits: actions },
  ].filter((g) => g.hits.length);
  const all = groups.flatMap((g) => g.hits);
  const now = all[Math.min(at, all.length - 1)];
  const keys = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % Math.max(1, all.length));
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      now?.run();
    }
  };
  return (
    <div
      className="scrim scrim-top"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className="dialog palette" role="dialog" aria-modal="true" aria-label="Search">
        <div className="palette-field">
          <Icon name="search" size={18} />
          <input
            ref={(el) => el?.focus()}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
            onKeyDown={keys}
            placeholder="Search notes, notebooks and actions"
            aria-label="Search"
          />
          <Kbd keys="Esc" />
        </div>
        <div className="palette-list" role="listbox" aria-label="Results">
          {groups.map((g) => (
            <div key={g.title}>
              <div className="menu-title">{g.title}</div>
              {g.hits.map((h) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={h === now}
                  key={h.id}
                  className="palette-row"
                  ref={(el) => {
                    if (h === now) el?.scrollIntoView({ block: 'nearest' });
                  }}
                  onPointerMove={() => setAt(all.indexOf(h))}
                  onClick={h.run}
                >
                  <Icon name={h.icon} size={16} />
                  <span className="palette-words">
                    <b>{h.title}</b>
                    {h.text && <span>{h.text}</span>}
                  </span>
                  {h.side && <span className="palette-side">{h.side}</span>}
                  {h.keys && <Kbd keys={h.keys} />}
                </button>
              ))}
            </div>
          ))}
          {!all.length && <p className="list-empty">Nothing found. Try fewer words, or one of the ways below.</p>}
        </div>
        <footer className="palette-foot">
          {['#tag', 'in:notebook', 'has:table', 'has:open-todo', 'hl:green', 'updated:week', '-word'].map((t) => (
            <code key={t}>{t}</code>
          ))}
        </footer>
      </section>
    </div>
  );
}
