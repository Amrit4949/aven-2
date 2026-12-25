/* One row of the sidebar, with the ⋯ that shows on hover where there is something to do with it, and the
   same row while its name is typed. */

import { useEffect, useRef, useState, type HTMLAttributes } from 'react';
import { useApp } from '../state/app';
import { IconButton } from '../ui/controls';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { menuAt, useLayer, type Anchor } from '../ui/layers';
import { onlyWindowLeft } from '../ui/onlyWindowLeft';

interface Props {
  icon: IconName;
  label: string;
  count?: number;
  on?: boolean;
  onClick: () => void;
  inner?: boolean;
  /** Opens what can be done with this row. */
  onMenu?: (at: Anchor) => void;
  /** Keeps its place for the focus to come back to after renaming. */
  id?: string;
  /** Dragging and being dragged onto. */
  drag?: HTMLAttributes<HTMLDivElement>;
}

export function Row({ icon, label, count, on, onClick, inner, onMenu, id, drag }: Props) {
  return (
    <div className={`side-item${onMenu ? ' has-menu' : ''}`} {...drag}>
      <button
        type="button"
        className={`side-row${on ? ' is-on' : ''}${inner ? ' is-inner' : ''}`}
        aria-current={on ? 'page' : undefined}
        data-row={id}
        data-cut={label}
        onClick={onClick}
        onContextMenu={onMenu && ((e) => onMenu(menuAt(e)))}
      >
        <Icon name={icon} size={16} />
        <span className="side-label cut">{label}</span>
        {count ? <span className="side-count tnum">{count}</span> : null}
      </button>
      {onMenu && (
        <IconButton
          icon="more"
          label={`Options for ${label}`}
          small
          className="side-more"
          onClick={(e) => onMenu(e.currentTarget)}
        />
      )}
    </div>
  );
}

/** The row while it is renamed: Enter or leaving keeps the name, Escape does not. */
export function RenameRow({
  icon,
  name,
  label,
  id,
  inner,
  onKeep,
}: {
  icon: IconName;
  name: string;
  label: string;
  id: string;
  inner?: boolean;
  onKeep: (typed: string) => void;
}) {
  const [typed, setTyped] = useState(name);
  const over = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const end = (keep: boolean, byKey: boolean) => {
    if (over.current) return;
    over.current = true;
    useApp.getState().set({ editing: null });
    // From the field itself: leaving it ends a word that is still composed, and that word counts.
    if (keep) onKeep(field.current?.value ?? typed);
    // After a key the focus goes back to the row; after a click it stays where the click put it.
    if (byKey) setTimeout(() => document.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)?.focus());
  };
  useLayer(() => end(false, true));
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  return (
    <div className="side-item">
      <div className={`side-row is-editing${inner ? ' is-inner' : ''}`}>
        <Icon name={icon} size={16} />
        <input
          ref={field}
          className="side-name"
          aria-label={label}
          value={typed}
          maxLength={200}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.key !== 'Enter') return;
            e.preventDefault();
            end(true, true);
          }}
          onBlur={(e) => {
            if (!onlyWindowLeft(e)) end(true, false);
          }}
        />
      </div>
    </div>
  );
}
