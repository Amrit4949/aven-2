/* A link to a note as it is shown: under the name the note has today, grey if that note is in the trash or
   not in the library. A link to a heading says the heading's words of today after it, grey if the heading is gone.
   The note that holds the link keeps the name as it was: nothing here changes it. */

import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type NodeView } from '@tiptap/pm/view';
import { headingKey, isHeadingLink, linkSays } from '../../shared/doc/headings';

/** What is known of a linked note; null when it is not in the library. */
export type NowNamed = { name: string; trashed: boolean } | null;
interface Names {
  names: ReadonlyMap<string, NowNamed>;
  /** By `headingKey`: the heading's words today, or null where it is gone. */
  headings: ReadonlyMap<string, string | null>;
  set: DecorationSet;
}
/** What is newly known, handed to the plugin. */
export interface Known {
  names?: [string, NowNamed][];
  headings?: [string, string | null][];
}
export const namesKey = new PluginKey<Names>('noteNames');
/** What a press on a link hands to the window. */
export interface Pressed {
  id: string | null;
  title: string;
  anchor: string | null;
}

declare module '@tiptap/core' {
  interface Storage {
    noteLinks: { open: ((link: Pressed) => void) | null };
  }
}

/** A press on a link is told to `open`, until the answer is called. */
export function onLinkPress(editor: Editor, open: (link: Pressed) => void): () => void {
  editor.storage.noteLinks.open = open;
  return () => {
    editor.storage.noteLinks.open = null;
  };
}

/** The ids of all notes linked to in this one. */
export function linkedIds(doc: PMNode): string[] {
  const ids = new Set<string>();
  doc.descendants((node) => {
    if (node.type.name === 'noteLink' && node.attrs.id) ids.add(node.attrs.id as string);
    return true;
  });
  return [...ids];
}

/** The links of this note that were made to a heading, as pairs of note and anchor. Asked at every key, so the
    note is walked as it stands. */
export function headingLinks(doc: PMNode): [string, string][] {
  const out = new Map<string, [string, string]>();
  doc.descendants((node) => {
    const { id, anchor } = node.attrs as { id?: string | null; anchor?: string };
    if (node.type.name === 'noteLink' && id && isHeadingLink(node.attrs))
      out.set(headingKey(id, anchor!), [id, anchor!]);
    return true;
  });
  return [...out.values()];
}

function draw(doc: PMNode, names: Names['names'], headings: Names['headings']): Names {
  const list: Decoration[] = [];
  if (names.size)
    doc.descendants((node, pos) => {
      const id = node.type.name === 'noteLink' ? (node.attrs.id as string | null) : null;
      if (!id || !names.has(id)) return true;
      const key = isHeadingLink(node.attrs) ? headingKey(id, String(node.attrs.anchor)) : '';
      list.push(Decoration.node(pos, pos + 1, {}, { now: names.get(id), head: headings.get(key) }));
      return true;
    });
  return { names, headings, set: DecorationSet.create(doc, list) };
}

type Seen = { now?: NowNamed; head?: string | null };

function view(first: PMNode, decorations: readonly Decoration[]): NodeView {
  const dom = document.createElement('span');
  dom.dataset.chip = 'noteLink';
  dom.contentEditable = 'false';
  const name = document.createElement('span');
  const state = document.createElement('span');
  state.className = 'link-state';
  dom.append(name, state);
  const show = (node: PMNode, { now, head }: Seen) => {
    const gone = now === null || Boolean(now?.trashed);
    const headGone = !gone && head === null;
    // The writer's own words for the link stay; else the name of the note as it is now, with its heading's.
    name.textContent = String(node.attrs.label ?? linkSays(node.attrs, now?.name, head));
    state.textContent = now === null ? 'not found' : now?.trashed ? 'in the trash' : '';
    dom.classList.toggle('is-gone', gone || headGone);
    dom.dataset.tip = gone
      ? state.textContent!
      : headGone
        ? 'This heading is gone. A press opens the note at its top'
        : isHeadingLink(node.attrs)
          ? 'Open this note at this heading'
          : 'Open this note';
  };
  const today = (list: readonly Decoration[]): Seen => (list.find((d) => 'now' in d.spec)?.spec as Seen) ?? {};
  show(first, today(decorations));
  return {
    dom,
    update: (node, list) => {
      if (node.type.name !== 'noteLink') return false;
      show(node, today(list));
      return true;
    },
    ignoreMutation: () => true,
  };
}

export const NoteLinks = Extension.create<object, { open: ((link: Pressed) => void) | null }>({
  name: 'noteLinks',
  addStorage: () => ({ open: null }),
  addProseMirrorPlugins() {
    const storage = this.storage;
    return [
      new Plugin<Names>({
        key: namesKey,
        state: {
          init: (_, s) => draw(s.doc, new Map(), new Map()),
          apply: (tr, old) => {
            const more = tr.getMeta(namesKey) as Known | undefined;
            if (more) {
              const names = new Map([...old.names, ...(more.names ?? [])]);
              return draw(tr.doc, names, new Map([...old.headings, ...(more.headings ?? [])]));
            }
            return tr.docChanged ? draw(tr.doc, old.names, old.headings) : old;
          },
        },
        props: {
          decorations: (s) => namesKey.getState(s)?.set,
          nodeViews: { noteLink: (node, _view, _pos, decorations) => view(node, decorations) },
          handleClickOn: (_view, _pos, node, _nodePos, event, direct) => {
            if (!direct || node.type.name !== 'noteLink' || event.button !== 0) return false;
            if (event.ctrlKey || event.shiftKey || event.metaKey) return false;
            const { id, title, anchor } = node.attrs as { id: string | null; title: string; anchor: string | null };
            storage.open?.({ id, title, anchor });
            return true;
          },
        },
      }),
    ];
  },
});
