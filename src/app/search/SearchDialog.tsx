/* Ctrl+K: notes, notebooks and actions in one box. Arrow keys choose, Enter opens, Ctrl+Enter shows all that was
   found in the list. */

import { useEffect, useRef, useState } from 'react';
import type { Listed } from '../../main/library/library';
import type { Found } from '../../shared/search/found';
import { withoutJoiners } from '../../shared/text/joiners';
import { APP_KEYS } from '../keys';
import { when } from '../list/when';
import { useWeb } from '../files-in/web';
import { saveSearch } from '../state/actions';
import { inNotebook, searchPlace, TRASH, useApp } from '../state/app';
import { library } from '../state/library';
import { Kbd } from '../ui/controls';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';
import { useNow } from '../ui/useNow';
import { FoundText, Marked, UnknownWords } from './found';
import { offersFor } from './offers';

interface Hit {
  id: string;
  icon: IconName;
  title: string;
  text?: string;
  found?: Found;
  side?: string;
  keys?: string;
  /** It leads somewhere else, so the focus does not go back to where it was before the box. */
  away?: boolean;
  run: () => void;
}
const SEARCHES_KEPT = 8;
/** The special words at the foot, each with what a press puts into the field. */
const SPECIAL = [
  ['#tag', '#'],
  ['in:notebook', 'in:'],
  ['has:table', 'has:table'],
  ['has:open-todo', 'has:open-todo'],
  ['hl:green', 'hl:green'],
  ['updated:week', 'updated:week'],
  ['-word', '-'],
] as const;

export function SearchDialog() {
  const { recent, notebooks, tags, look, openNote, go, set, setLook } = useApp();
  const [typed, setTyped] = useState({ text: '', caret: 0 });
  const [answer, setAnswer] = useState<(Listed & { of: string }) | null>(null);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  /** One has gone somewhere from here, so the focus is not to go back to where it was. */
  const left = useRef(false);
  const box = useDialog(() => left.current);
  const time = useNow();
  const close = () => set({ dialog: null });
  useLayer(close);
  const query = typed.text;
  useEffect(() => {
    let old = false;
    if (query.trim())
      void library.list({ query }, 'updated', 20).then((r) => {
        if (!old) setAnswer({ ...r, of: query });
      });
    return () => {
      old = true;
    };
  }, [query]);
  // Where the caret is to stand after the field was filled from here.
  useEffect(() => {
    const field = input.current;
    if (field && document.activeElement === field && field.selectionStart !== typed.caret)
      field.setSelectionRange(typed.caret, typed.caret);
  }, [typed]);

  const q = query.trim();
  const low = withoutJoiners(q).toLowerCase();
  const fill = (text: string, caret = text.length) => {
    setTyped({ text, caret });
    setAt(0);
  };
  const remember = () => {
    if (q) setLook({ searched: [q, ...look.searched.filter((s) => s !== q)].slice(0, SEARCHES_KEPT) });
  };
  const total = q ? (answer?.total ?? 0) : 0;
  const showAll = () => {
    remember();
    close();
    go(searchPlace(q));
  };

  const names = new Map(notebooks.map((b) => [b.id, b.name]));
  const notes: Hit[] = (q ? (answer?.notes ?? []) : recent.slice(0, 5)).map((n) => ({
    id: n.id,
    icon: 'notes',
    title: n.title || n.firstLine || 'Untitled',
    text: n.snippet,
    found: q ? n.found : undefined,
    side: `${names.get(n.notebookId) ?? ''} · ${when(n.updatedAt, time)}`,
    // The words looked for are lit in the note that opens.
    away: true,
    run: () => {
      remember();
      if (n.trashedAt === null) return openNote(n.id, q ? { find: query } : undefined);
      close();
      go(TRASH, n.id);
    },
  }));
  const books: Hit[] = (q ? notebooks.filter((b) => withoutJoiners(b.name).toLowerCase().includes(low)) : [])
    .slice(0, 4)
    .map((b) => ({
      id: b.id,
      icon: 'notebook',
      title: b.name,
      side: `${b.count} notes`,
      away: true,
      run: () => {
        remember();
        close();
        go(inNotebook(b));
      },
    }));
  const actions: Hit[] = APP_KEYS.filter((k) => k.id !== 'search' && k.label.toLowerCase().includes(low))
    .slice(0, q ? 4 : 3)
    .map((k) => ({
      id: k.id,
      icon: k.id === 'new' ? 'plus' : k.id === 'settings' ? 'settings' : 'keyboard',
      title: k.label,
      keys: k.keys,
      away: true,
      run: () => {
        close();
        k.run();
      },
    }));
  // Found by its words, as the other actions are; it has no key of its own.
  if (low && 'bring in a web page'.includes(low))
    actions.push({
      id: 'web',
      icon: 'globe',
      title: 'Bring in a web page',
      away: true,
      run: () => {
        close();
        useWeb.getState().open();
      },
    });
  const before: Hit[] =
    q || !look.searched.length
      ? []
      : [
          ...look.searched.map((s) => ({ id: `again:${s}`, icon: 'history' as const, title: s, run: () => fill(s) })),
          { id: 'forget', icon: 'close' as const, title: 'Forget these', run: () => setLook({ searched: [] }) },
        ];
  const offered = offersFor(query, typed.caret, tags, notebooks);
  const offers: Hit[] = offered.offers.map(({ id, icon, title, side, text, caret }) => ({
    id,
    icon,
    title,
    side,
    run: () => fill(text, caret),
  }));
  const groups = [
    { title: offered.title, hits: offers },
    { title: q ? 'Notes' : 'Opened last', hits: notes },
    { title: 'Searched before', hits: before },
    { title: 'Notebooks', hits: books },
    { title: 'Actions', hits: actions },
  ].filter((g) => g.hits.length);
  const last: Hit[] = q
    ? [
        ...(total
          ? [
              {
                id: 'all',
                icon: 'notes' as const,
                title: `Show all ${total.toLocaleString('en-IN')} in the list`,
                keys: 'Ctrl+Enter',
                away: true,
                run: showAll,
              },
            ]
          : []),
        {
          id: 'keep',
          icon: 'plus' as const,
          title: 'Save this search',
          away: true,
          run: () => {
            remember();
            close();
            void saveSearch(q);
          },
        },
      ]
    : [];
  const all = [...groups.flatMap((g) => g.hits), ...last];
  const under = all[Math.min(at, all.length - 1)];
  // With nothing else there, Enter must not save a search that was only being typed: Tab and a press still do.
  const now = all.length === 1 && under?.id === 'keep' ? undefined : under;

  const pick = (h: Hit) => {
    if (h.away) left.current = true;
    else input.current?.focus();
    h.run();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % Math.max(1, all.length));
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = e.ctrlKey || e.metaKey ? all.find((h) => h.id === 'all') : now;
      if (chosen) pick(chosen);
    }
  };
  const row = (h: Hit, className = 'palette-row') => (
    <button
      type="button"
      role="option"
      aria-selected={h === now}
      key={h.id}
      className={className}
      ref={(el) => {
        if (h === now) el?.scrollIntoView({ block: 'nearest' });
      }}
      onPointerMove={() => setAt(all.indexOf(h))}
      onClick={() => pick(h)}
    >
      <Icon name={h.icon} size={16} />
      <span className="palette-words">
        <b>{h.found?.title ? <Marked text={h.found.title} /> : h.title}</b>
        {h.found?.text ? <FoundText found={{ ...h.found, text: h.found.text }} /> : h.text && <span>{h.text}</span>}
      </span>
      {h.side && <span className="palette-side">{h.side}</span>}
      {h.keys && <Kbd keys={h.keys} />}
    </button>
  );
  return (
    <div
      className="scrim scrim-top"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section ref={box} className="dialog palette" role="dialog" aria-modal="true" aria-label="Search">
        <div className="palette-field">
          <Icon name="search" size={18} />
          <input
            ref={input}
            data-first
            value={query}
            onChange={(e) => {
              setTyped({ text: e.target.value, caret: e.target.selectionStart ?? e.target.value.length });
              setAt(0);
            }}
            // The caret moved by itself: what is offered goes with it.
            onSelect={(e) => {
              const caret = e.currentTarget.selectionStart ?? 0;
              if (e.currentTarget.value === typed.text && caret !== typed.caret) setTyped({ ...typed, caret });
            }}
            onKeyDown={keys}
            placeholder="Search notes, notebooks and actions"
            aria-label="Search"
          />
          <Kbd keys="Esc" />
        </div>
        <div className="palette-list" role="listbox" aria-label="Results">
          {q && <UnknownWords unknown={answer?.unknown} leftOut={answer?.leftOut} total={total} />}
          {groups.map((g) => (
            <div key={g.title}>
              <div className="menu-title">{g.title}</div>
              {g.hits.map((h) => row(h))}
            </div>
          ))}
          {!groups.length && (!q || answer?.of === query) && (
            <p className="list-empty">Nothing found. Try fewer words, or one of the ways below.</p>
          )}
          {last.length > 0 && <div className="palette-last">{last.map((h) => row(h, 'palette-row palette-end'))}</div>}
        </div>
        <footer className="palette-foot">
          {SPECIAL.map(([word, put]) => (
            <button
              type="button"
              key={word}
              data-tip="Put it into the field"
              onClick={() => {
                input.current?.focus();
                fill(`${query}${query && !query.endsWith(' ') ? ' ' : ''}${put}`);
              }}
            >
              {word}
            </button>
          ))}
        </footer>
      </section>
    </div>
  );
}
