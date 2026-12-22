/* A picture in a line of text, with a handle to size it. Its width is a share of the
   text column, so it keeps its look in a narrow pane, a wide page and on paper. */
import type { NodeViewRendererProps } from '@tiptap/core';
import { pathElements, type Stroke } from '../../shared/ink/draw';

export interface PictureSource {
  url: (id: string) => Promise<string | null>;
}

/** "example.org": a pasted page can hold dozens of pictures whose addresses are long. */
const siteOf = (address: string) => /^https?:\/\/(?:www\.)?([^/:?#\s]+)/i.exec(address)?.[1] ?? 'the web';

export function pictureView(source: PictureSource) {
  return ({ node: start, editor, getPos }: NodeViewRendererProps) => {
    let node = start;
    const dom = document.createElement('span');
    dom.className = 'pic';
    dom.contentEditable = 'false';
    const img = document.createElement('img');
    img.draggable = false;
    const grab = document.createElement('span');
    grab.className = 'pic-grab';
    const marks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    marks.setAttribute('class', 'pic-ink');
    marks.setAttribute('fill', 'none');
    const drawInk = () => {
      const all = (node.attrs.ink as (Stroke & { color: string })[] | null) ?? [];
      marks.setAttribute(
        'viewBox',
        `0 0 1000 ${Math.max(1, Math.round((1000 * (img.naturalHeight || 1)) / (img.naturalWidth || 1)))}`,
      );
      marks.replaceChildren(
        ...all.flatMap((stroke) =>
          pathElements([stroke], 22, 10).map((path) => {
            path.style.stroke = `var(--${stroke.tool === 'pen' ? 'pen' : 'hl'}-${/^[a-z]+$/.test(stroke.color) ? stroke.color : 'red'})`;
            if (stroke.tool !== 'pen') path.style.opacity = '.55';
            return path;
          }),
        ),
      );
    };
    img.addEventListener('load', drawInk);
    img.addEventListener('error', () => {
      dom.classList.add('is-missing');
      dom.textContent = 'This picture is not on this computer';
    });
    const draw = (width = node.attrs.width as number | null) => {
      dom.style.width = width ? `${width}%` : node.attrs.px ? `${node.attrs.px as number}px` : 'fit-content';
    };
    const load = async () => {
      const url = node.attrs.id ? await source.url(node.attrs.id as string) : null;
      dom.classList.toggle('is-missing', !url);
      if (url) {
        img.src = url;
        img.alt = (node.attrs.caption as string) || 'Picture';
        dom.replaceChildren(img, marks, grab);
      } else
        dom.textContent = node.attrs.src
          ? `Picture from ${siteOf(node.attrs.src as string)}`
          : 'This picture is not on this computer';
    };
    draw();
    void load();

    grab.addEventListener('pointerdown', (e) => {
      if (!editor.isEditable || e.button) return;
      e.preventDefault();
      e.stopPropagation();
      const column = dom.parentElement!.clientWidth || 1;
      const from = dom.getBoundingClientRect().width;
      const x = e.clientX;
      let width = (from / column) * 100;
      grab.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent) => {
        width = Math.max(8, Math.min(100, ((from + m.clientX - x) / column) * 100));
        draw(width);
      };
      const end = (save: boolean) => {
        grab.removeEventListener('pointermove', move);
        window.removeEventListener('keydown', key, true);
        const pos = getPos();
        if (save && pos !== undefined)
          editor.view.dispatch(
            editor.state.tr.setNodeMarkup(
              pos,
              null,
              { ...node.attrs, width: Math.round(width * 10) / 10, px: null },
              node.marks,
            ),
          );
        else draw();
      };
      const key = (k: KeyboardEvent) => {
        if (k.key === 'Escape') {
          k.preventDefault();
          k.stopPropagation();
          end(false);
        }
      };
      grab.addEventListener('pointermove', move);
      grab.addEventListener('pointerup', () => end(true), { once: true });
      window.addEventListener('keydown', key, true);
    });
    return {
      dom,
      update: (next: typeof node) => {
        if (next.type !== node.type) return false;
        const other = next.attrs.id !== node.attrs.id;
        node = next;
        draw();
        drawInk();
        if (other) void load();
        return true;
      },
      stopEvent: (e: Event) => e.target === grab,
      ignoreMutation: () => true,
    };
  };
}
