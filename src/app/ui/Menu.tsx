/* A menu. With `search` it has a field at its top: what is typed leaves only the rows that hold all of those
   words, the arrows choose among them and Enter picks. */

import { useEffect, useId, useRef, useState } from 'react';
import { Kbd } from './controls';
import { Icon } from './Icon';
import type { IconName } from './icons';

export interface MenuRow {
  /** Only needed where two rows may carry the same words. */
  id?: string;
  icon?: IconName;
  label: string;
  /** A second line that says what a press will do. */
  hint?: string;
  /** A long name goes on to a second line in place of being cut. */
  wrap?: boolean;
  keys?: string;
  on?: boolean;
  danger?: boolean;
  sub?: boolean;
  off?: boolean;
  /** Why it cannot act now, shown as its tip while it is greyed. */
  why?: string;
  swatch?: string;
  onPick?: () => void;
}
export interface MenuSection {
  title?: string;
  rows: MenuRow[];
  /** Repeats rows that stand further down, so it goes while something is typed. */
  shortcut?: boolean;
}
interface Props {
  sections: MenuSection[];
  search?: string;
  /** A last row made from what was typed, when no row is named just so. */
  create?: (typed: string) => MenuRow;
  className?: string;
  label: string;
}

const plain = (s: string) => s.normalize('NFC').toLocaleLowerCase('en-IN');

/** The rows that stand for what is typed. */
export function matching(sections: MenuSection[], typed: string, create?: Props['create']): MenuSection[] {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  if (!words.length) return sections;
  const found = sections
    .filter((s) => !s.shortcut)
    .map((s) => ({ ...s, rows: s.rows.filter((r) => words.every((w) => plain(r.label).includes(w))) }))
    .filter((s) => s.rows.length);
  const name = typed.trim();
  const there = found.some((s) => s.rows.some((r) => plain(r.label) === plain(name)));
  return create && !there ? [...found, { rows: [create(name)] }] : found;
}

/** Sections of rows. A row with nothing to do is never shown: `off` is only for "not possible here". */
export function Menu({ sections, search, create, className, label }: Props) {
  const [typed, setTyped] = useState('');
  const [cursor, setCursor] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const shown = search ? matching(sections, typed, create) : sections;
  const rows = shown.flatMap((s) => s.rows).filter((r) => !r.off);
  const current = search ? rows[Math.min(cursor, rows.length - 1)] : undefined;
  const rowId = (r: MenuRow) => `${id}-${rows.indexOf(r)}`;

  // The field takes the keys at once, and they go back to where they were when the menu is gone.
  useEffect(() => {
    if (!field.current) return undefined;
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    field.current.focus();
    return () => {
      const lost = document.activeElement === document.body || el?.contains(document.activeElement);
      if (lost && before?.isConnected) before.focus();
    };
  }, []);

  const keys = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const by = e.key === 'ArrowDown' ? 1 : rows.length - 1;
      setCursor((i) => (Math.min(i, rows.length - 1) + by) % Math.max(1, rows.length));
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      current?.onPick?.();
    }
  };

  return (
    <div ref={box} className={['menu', className].filter(Boolean).join(' ')} role="menu" aria-label={label}>
      {search && (
        <div className="menu-search field">
          <Icon name="search" size={16} />
          <input
            ref={field}
            value={typed}
            placeholder={search}
            aria-label={search}
            aria-activedescendant={current && rowId(current)}
            onChange={(e) => {
              setTyped(e.target.value);
              setCursor(0);
            }}
            onKeyDown={keys}
          />
        </div>
      )}
      {shown.map((s, i) => (
        <div className="menu-section" role="group" aria-label={s.title} key={s.title ?? i}>
          {s.title && <div className="menu-title">{s.title}</div>}
          {s.rows.map((r) => (
            <button
              type="button"
              key={r.id ?? r.label}
              id={search ? rowId(r) : undefined}
              role={r.on === undefined ? 'menuitem' : 'menuitemcheckbox'}
              aria-checked={r.on}
              disabled={r.off}
              data-tip={r.off ? r.why : undefined}
              className={[
                'menu-row',
                r.on && 'is-on',
                r.danger && 'is-danger',
                (r.hint || r.wrap) && 'is-tall',
                r.wrap && 'is-wrap',
                r === current && 'is-cursor',
              ]
                .filter(Boolean)
                .join(' ')}
              ref={(el) => {
                if (r === current) el?.scrollIntoView({ block: 'nearest' });
              }}
              onPointerMove={search ? () => setCursor(rows.indexOf(r)) : undefined}
              onClick={r.onPick}
            >
              {r.swatch ? (
                <i className="swatch" style={{ background: r.swatch }} />
              ) : (
                r.icon && <Icon name={r.icon} size={16} />
              )}
              <span className="menu-label">
                {r.label}
                {r.hint && <span className="menu-hint">{r.hint}</span>}
              </span>
              {r.keys && <Kbd keys={r.keys} />}
              {r.sub && <Icon name="right" size={14} />}
              {r.on && !r.keys && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      ))}
      {search && !rows.length && <p className="menu-none">Nothing by that name.</p>}
    </div>
  );
}
