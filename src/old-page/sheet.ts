/* An old note on the old app's page: the same words in the same places as on the day a pen was used on it. */

import { Editor, type Extension, type NodeViewRendererProps } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { wordBoxes } from '../editor/pen/words';
import type { Page } from '../editor/pen/importInk';
import { noteSchema } from '../editor/schema';
import { Picture } from '../editor/schema/nodes';
import type { Age, OldPageJob } from '../shared/ink/oldPage';
import type { Box } from '../shared/ink/settle';

type Sizes = OldPageJob['sizes'];

/** Pictures as the old page had them. One that is not here takes the room it had. */
function oldPicture(sizes: Sizes, waiting: Promise<void>[], counts: { missing: number; unsized: number }) {
  return ({ node }: NodeViewRendererProps) => {
    const { id, width, px } = node.attrs as { id: string | null; width: number | null; px: number | null };
    const dom = document.createElement('span');
    dom.className = 'old-pic';
    if (width) dom.style.width = `${width}%`;
    else if (px) dom.style.width = `${px}px`;
    const missing = () => {
      counts.missing += 1;
      const size = id ? sizes[id] : undefined;
      if (!size) counts.unsized += 1;
      const { width: w, height: h } = size ?? { width: 320, height: 180 };
      dom.classList.add('is-missing');
      dom.replaceChildren();
      if (!width && !px) dom.style.width = `${w}px`;
      dom.style.aspectRatio = `${w} / ${h}`;
    };
    if (!id || !/^[0-9a-f]{32}$/.test(id)) missing();
    else {
      const img = document.createElement('img');
      img.src = `/file/${id}`;
      dom.append(img);
      waiting.push(img.decode().catch(missing));
    }
    return { dom, ignoreMutation: () => true };
  };
}

export class Sheet {
  readonly root = document.createElement('div');
  readonly sheet = document.createElement('div');
  readonly editor: Editor;
  readonly counts = { missing: 0, unsized: 0 };
  private readonly waiting: Promise<void>[] = [];

  constructor(job: OldPageJob) {
    const { root, sheet } = this;
    root.className = 'old-page';
    sheet.className = 'old-sheet';
    sheet.style.width = `${job.width}px`;
    if (job.a4) sheet.dataset.page = 'a4';
    const title = document.createElement('div');
    title.className = 'old-title';
    title.textContent = job.title;
    const page = document.createElement('div');
    sheet.append(title, page);
    root.append(sheet);
    document.body.replaceChildren(root);
    const view = oldPicture(job.sizes, this.waiting, this.counts);
    this.editor = new Editor({
      element: page,
      editable: false,
      injectCSS: false,
      extensions: noteSchema().map((e) => {
        if (e.name === 'picture') return Picture.extend({ addNodeView: () => view });
        // It gives every block an id a moment after the start. The ids must be those of the note, or none.
        return e.name === 'uniqueID' ? (e as Extension).extend({ onCreate: () => undefined }) : e;
      }),
    });
    // Without the editor's plugins: nothing may be added to the note, no id and no last empty line.
    const { schema } = this.editor;
    this.editor.view.updateState(EditorState.create({ schema, doc: schema.nodeFromJSON(job.doc), plugins: [] }));
  }

  /** Every picture has its size. */
  async ready(): Promise<void> {
    await Promise.all(this.waiting);
  }
  async as(age: Age): Promise<void> {
    this.sheet.dataset.age = age;
    void this.sheet.offsetHeight; // laying it out is what asks for the letters
    await document.fonts.ready;
  }
  /** The note's own font and size. Whether the old page followed them is not known, so both ways are tried. */
  own(job: OldPageJob | null): void {
    const { style } = this.editor.view.dom;
    style.fontFamily = job?.font ?? '';
    style.fontSize = job?.size ? `${job.size}px` : '';
  }

  measure(): Page {
    const { view } = this.editor;
    const at = this.sheet.getBoundingClientRect();
    const words = wordBoxes(view).map((w) => ({
      ...w,
      left: w.left - at.left,
      right: w.right - at.left,
      top: w.top - at.top,
      bottom: w.bottom - at.top,
    }));
    const pictures: Box[] = [];
    const places: number[] = [];
    view.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'picture') return;
      const b = (view.nodeDOM(pos) as HTMLElement).getBoundingClientRect();
      if (b.width < 1 || b.height < 1) return;
      pictures.push({
        left: b.left - at.left,
        right: b.right - at.left,
        top: b.top - at.top,
        bottom: b.bottom - at.top,
      });
      places.push(pos);
    });
    const style = getComputedStyle(view.dom);
    return { words, pictures, places, em: parseFloat(style.fontSize), line: parseFloat(style.lineHeight) };
  }
  close(): void {
    this.editor.destroy();
  }
}
