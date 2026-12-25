/* Dragging with the browser's own events. What is carried has a type of its own, so that nothing from outside
   Aven is taken for it and no text field takes it in. A row that can take what is carried is tinted, or shows
   a line where it would go. Escape ends the drag and nothing happens. */

import type { DragEvent } from 'react';

export interface Carried {
  /** `books` are the notebooks the notes are in, as far as that is known. */
  'aven/notes': { ids: string[]; books: string[] };
  'aven/notebook': string;
  'aven/section': string;
  'aven/task': string;
  'aven/widget': string;
}
export type Kind = keyof Carried;
export type Spot = 'on' | 'before' | 'after';

let carried: { kind: Kind; data: unknown } | null = null;

const clear = () => document.querySelectorAll('[data-drop]').forEach((el) => el.removeAttribute('data-drop'));
function end(): void {
  carried = null;
  clear();
}

/** What a thing that can be dragged needs. `count` is shown at the pointer when more than one go together. */
export function dragged<K extends Kind>(kind: K, data: Carried[K], count = 1) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.stopPropagation();
      carried = { kind, data };
      e.dataTransfer.setData(kind, JSON.stringify(data));
      e.dataTransfer.effectAllowed = 'move';
      if (count > 1) {
        const chip = document.body.appendChild(document.createElement('div'));
        chip.className = 'drag-chip';
        chip.textContent = `${count.toLocaleString('en-IN')} notes`;
        e.dataTransfer.setDragImage(chip, -12, -4);
        setTimeout(() => chip.remove());
      }
      // The row that was taken may be gone by the end (the list is read again), so the window listens too.
      window.addEventListener('dragend', end, { once: true });
      window.addEventListener('drop', end, { once: true });
    },
    onDragEnd: end,
  };
}

export type Rules = {
  [K in Kind]?: {
    /** Where on this row it would go; null if the row cannot take it. */
    spot: (data: Carried[K], upperHalf: boolean) => Spot | null;
    drop: (data: Carried[K], spot: Spot) => void;
  };
};

function judge(e: DragEvent, rules: Rules) {
  if (!carried || !e.dataTransfer.types.includes(carried.kind)) return null;
  const rule = rules[carried.kind] as { spot: (d: unknown, u: boolean) => Spot | null; drop: unknown } | undefined;
  if (!rule) return null;
  const box = e.currentTarget.getBoundingClientRect();
  const spot = rule.spot(carried.data, e.clientY < box.top + box.height / 2);
  return spot && { spot, data: carried.data, drop: rule.drop as (d: unknown, s: Spot) => void };
}

/** What a row that takes things needs. */
export function dropOn(rules: Rules) {
  const over = (e: DragEvent) => {
    const hit = judge(e, rules);
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    const el = e.currentTarget as HTMLElement;
    if (el.dataset.drop !== hit.spot) {
      clear();
      el.dataset.drop = hit.spot;
    }
  };
  return {
    onDragEnter: over,
    onDragOver: over,
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.removeAttribute('data-drop');
    },
    onDrop: (e: DragEvent) => {
      const hit = judge(e, rules);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      end();
      hit.drop(hit.data, hit.spot);
    },
  };
}
