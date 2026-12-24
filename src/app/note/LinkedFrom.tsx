/* Under the note, outside the editor: the notes that point here, folded away with their number. Nothing at all
   when there are none. */

import { useEffect, useState } from 'react';
import type { LinkFrom } from '../../main/library/library';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { Icon } from '../ui/Icon';

export function LinkedFrom({ id }: { id: string }) {
  const touched = useApp((s) => s.touched);
  const openNote = useApp((s) => s.openNote);
  const [from, setFrom] = useState<LinkFrom[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let old = false;
    void library.linksTo(id).then((list) => {
      if (!old) setFrom(list);
    });
    return () => {
      old = true;
    };
  }, [id, touched]);
  if (!from.length) return null;
  return (
    <section className="linked-from" aria-label="Linked from">
      <button type="button" className="linked-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'down' : 'right'} size={14} />
        Linked from
        <span className="tnum">{from.length.toLocaleString('en-IN')}</span>
      </button>
      {open && (
        <ul>
          {from.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => openNote(f.id)}>
                <b>{f.name}</b>
                <span>{f.line}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
