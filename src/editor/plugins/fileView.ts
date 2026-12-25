/* A file or recording kept with a note: a chip with its name and size. A press opens a copy of it; a right press
   offers the rest. A program can only be saved. */
import type { NodeViewRendererProps } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { isProgram, sizeName } from '../../shared/files';

export interface FileSource {
  size: (id: string) => Promise<number | null>;
}

export interface FileAsk {
  do: 'open' | 'menu';
  id: string;
  name: string;
  pos: number;
  at: { x: number; y: number } | null;
}

export function fileView(source: FileSource, icon: () => Node) {
  return ({ node: start, getPos }: NodeViewRendererProps) => {
    let node = start;
    const dom = document.createElement('span');
    dom.className = 'file-chip';
    dom.contentEditable = 'false';
    const press = document.createElement('button');
    press.type = 'button';
    press.className = 'file-press';
    const name = document.createElement('span');
    name.className = 'file-name';
    const size = document.createElement('span');
    size.className = 'file-size';
    press.append(icon(), name, size);
    dom.append(press);
    let shown = '';
    const draw = () => {
      const file = String(node.attrs.name ?? '') || (node.type.name === 'recording' ? 'Recording' : 'File');
      name.textContent = file;
      press.dataset.tip = isProgram(file)
        ? 'A program is not opened from a note. Press to save a copy'
        : 'Press to open a copy';
      press.setAttribute('aria-label', `${file}: ${press.dataset.tip}`);
      const id = String(node.attrs.id ?? '');
      if (id !== shown) {
        shown = id;
        size.textContent = '';
        if (id)
          void source.size(id).then((bytes) => {
            if (shown === id) size.textContent = bytes === null ? 'not on this computer' : sizeName(bytes);
          });
      }
    };
    const ask = (what: FileAsk['do'], at: FileAsk['at']) => {
      const pos = getPos();
      if (pos === undefined) return;
      const detail: FileAsk = {
        do: what,
        id: String(node.attrs.id ?? ''),
        name: name.textContent ?? '',
        pos,
        at,
      };
      dom.dispatchEvent(new CustomEvent<FileAsk>('file-ask', { bubbles: true, detail }));
    };
    press.addEventListener('click', () => ask('open', null));
    press.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      ask('menu', { x: e.clientX, y: e.clientY });
    });
    draw();
    return {
      dom,
      update: (next: PMNode) => {
        if (next.type !== node.type) return false;
        node = next;
        draw();
        return true;
      },
      stopEvent: (e: Event) => press.contains(e.target as Node) && e.type !== 'dragstart',
      ignoreMutation: () => true,
    };
  };
}
