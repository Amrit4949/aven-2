/* A picture in a line of text, with a handle to size it, its pen marks and its caption. Its width is a share of
   the text column, so it keeps its look in a narrow pane, a wide page and on paper.

   A picture still on the web is a small chip with "Get it": nothing is fetched without a press. */
import type { NodeViewRendererProps } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { pathElements, type Stroke } from '../../shared/ink/draw';
import { WEB_SAYS, type WebWhy } from '../../shared/files';
import { letter } from '../composing';

export interface PictureSource {
  url: (id: string) => Promise<string | null>;
  /** Whether a web picture is being got just now, or why it did not come. */
  web: (address: string) => 'getting' | WebWhy | null;
  /** Calls `again` whenever that may have changed; the answer stops it. */
  watch: (again: () => void) => () => void;
}

/** What a picture asks of the app. The event bubbles up from the picture. */
export interface PictureAsk {
  do: 'get' | 'large';
  pos: number;
}

/** "example.org": a pasted page can hold dozens of pictures whose addresses are long. */
export const siteOf = (address: string) => /^https?:\/\/(?:www\.)?([^/:?#\s]+)/i.exec(address)?.[1] ?? 'the web';

/** The words of the caption go into the note as they are typed: a line, without breaks. */
function captionField(value: () => string, put: (words: string) => void, leave: () => void): HTMLTextAreaElement {
  const field = document.createElement('textarea');
  field.className = 'pic-caption';
  field.rows = 1;
  field.placeholder = 'Caption';
  field.setAttribute('aria-label', 'Caption');
  field.value = value();
  // Also while a word is composed, as in the note itself: closing then keeps it too.
  const typed = () => put(field.value.replace(/\s*[\r\n]+\s*/g, ' '));
  field.addEventListener('input', typed);
  field.addEventListener('compositionend', typed);
  field.addEventListener('blur', typed);
  field.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      typed();
      leave();
    }
  });
  return field;
}

export function pictureView(source: PictureSource) {
  return ({ node: start, editor, getPos }: NodeViewRendererProps) => {
    let node = start;
    const dom = document.createElement('span');
    dom.className = 'pic';
    dom.contentEditable = 'false';
    const frame = document.createElement('span');
    frame.className = 'pic-frame';
    const img = document.createElement('img');
    img.draggable = false;
    const grab = document.createElement('span');
    grab.className = 'pic-grab';
    const marks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    marks.setAttribute('class', 'pic-ink');
    marks.setAttribute('fill', 'none');
    frame.append(img, marks, grab);
    const sign = letter();
    let field: HTMLTextAreaElement | null = null;
    let gone = false;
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
      gone = true;
      draw();
    });
    const ask = (what: PictureAsk['do']) => {
      const pos = getPos();
      if (pos === undefined) return;
      dom.dispatchEvent(new CustomEvent<PictureAsk>('picture-ask', { bubbles: true, detail: { do: what, pos } }));
    };
    const putCaption = (words: string) => {
      const pos = getPos();
      if (pos === undefined || !editor.isEditable || words === (node.attrs.caption ?? '')) return;
      const { state } = editor.view;
      // A field left because another note was opened must not write into that one.
      if (state.doc.nodeAt(pos) !== node) return;
      editor.view.dispatch(state.tr.setNodeMarkup(pos, null, { ...node.attrs, caption: words }, node.marks));
    };
    const leaveCaption = () => {
      const pos = getPos();
      if (pos === undefined) return;
      const { state } = editor.view;
      editor.view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(pos + 1), 1)));
      editor.view.focus();
      drawCaption(false);
    };
    /** The caption stands while it has words, or while it is being typed. */
    const drawCaption = (wanted = document.activeElement === field && field !== null) => {
      const words = String(node.attrs.caption ?? '');
      if (!words && !wanted) {
        field?.remove();
        field = null;
        return;
      }
      if (!field) {
        field = captionField(() => String(node.attrs.caption ?? ''), putCaption, leaveCaption);
        field.addEventListener('blur', () => queueMicrotask(() => drawCaption(false)));
        dom.append(field);
      }
      field.readOnly = !editor.isEditable;
      // Never under the hands of the one typing.
      if (document.activeElement !== field) field.value = words;
    };
    dom.addEventListener('caption-focus', () => {
      if (!editor.isEditable) return;
      drawCaption(true);
      field?.focus();
    });

    const chip = () => {
      const address = String(node.attrs.src ?? '');
      const state = address ? source.web(address) : null;
      const says = document.createElement('span');
      if (!address) says.textContent = 'This picture is not on this computer';
      else if (state === 'getting') says.textContent = `Getting a picture from ${siteOf(address)}…`;
      else says.textContent = `Picture from ${siteOf(address)}${state ? ` ${WEB_SAYS[state]}` : ''}`;
      const parts: Node[] = [says];
      if (address && state !== 'getting' && editor.isEditable) {
        const get = document.createElement('button');
        get.type = 'button';
        get.className = 'pic-get';
        get.textContent = state && state !== 'small' ? 'Try again' : 'Get it';
        // The keys stay with the note, so that Ctrl+Z takes back what comes.
        get.addEventListener('mousedown', (e) => e.preventDefault());
        get.addEventListener('click', () => ask('get'));
        parts.push(get);
      }
      if (node.attrs.caption) {
        const words = document.createElement('span');
        words.className = 'pic-words';
        words.textContent = String(node.attrs.caption);
        parts.push(words);
      }
      dom.replaceChildren(...parts);
    };
    const draw = (width = node.attrs.width as number | null) => {
      const missing = !node.attrs.id || gone;
      dom.classList.toggle('is-missing', missing);
      dom.classList.toggle('is-web', !node.attrs.id && Boolean(node.attrs.src));
      // A chip is as small as its words; a picture as wide as was chosen.
      dom.style.width = missing
        ? ''
        : width
          ? `${width}%`
          : node.attrs.px
            ? `${node.attrs.px as number}px`
            : 'fit-content';
      if (node.attrs.id) dom.dataset.id = String(node.attrs.id);
      else delete dom.dataset.id;
      if (!node.attrs.id) {
        field = null;
        chip();
      } else if (gone) {
        field = null;
        dom.textContent = 'This picture is not on this computer';
      } else {
        if (frame.parentNode !== dom) dom.replaceChildren(frame, sign);
        img.alt = (node.attrs.caption as string) || 'Picture';
        drawCaption();
      }
    };
    const load = async () => {
      gone = false;
      const url = node.attrs.id ? await source.url(node.attrs.id as string) : null;
      if (url) img.src = url;
      draw();
    };
    void load();
    const unwatch = source.watch(() => {
      if (!node.attrs.id) draw();
    });
    dom.addEventListener('dblclick', (e) => {
      if (node.attrs.id && !gone && (e.target === img || e.target === frame)) ask('large');
    });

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
      update: (next: PMNode) => {
        if (next.type !== node.type) return false;
        const other = next.attrs.id !== node.attrs.id;
        node = next;
        if (other) void load();
        draw();
        drawInk();
        return true;
      },
      selectNode: () => dom.classList.add('ProseMirror-selectednode'),
      deselectNode: () => dom.classList.remove('ProseMirror-selectednode'),
      stopEvent: (e: Event) => {
        const t = e.target as Element;
        return t === grab || t === field || Boolean(t.closest?.('.pic-get'));
      },
      ignoreMutation: () => true,
      destroy: () => unwatch(),
    };
  };
}

/** The picture chosen in the note, if one is. */
export const chosenPicture = (selection: unknown): { node: PMNode; pos: number } | null =>
  selection instanceof NodeSelection && selection.node.type.name === 'picture'
    ? { node: selection.node, pos: selection.from }
    : null;
