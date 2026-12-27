/* The hidden page that reads what is brought in: files and web pages. It reads HTML with DOMParser, which runs no
   script and loads nothing, and gives blocks a note can hold. It has no bridge: the main process hands it words
   and takes its answer. */

import { getSchema } from '@tiptap/core';
import { Readability } from '@mozilla/readability';
import { noteSchema } from '../editor/schema';
import { readDom, treeOf } from '../editor/plugins/readDom';
import type { DocNode } from '../shared/doc/types';
import { enmlBlocks, htmlBlocks } from '../shared/import/html';
import { readMarkdown } from '../shared/import/markdown';
import type { NoteText, PageRead, ReadPageCalls } from '../shared/import/page';
import { readText } from '../shared/import/plainText';
import { stemOf, type Incoming, type Ref } from '../shared/import/types';
import { fits } from '../shared/import/fits';

const schema = getSchema(noteSchema());

async function words(job: string): Promise<string> {
  const answer = await fetch(job);
  if (!answer.ok) throw new Error('No words');
  return answer.text();
}

function readHtmlFile(html: string, name: string): Incoming {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const refs: Ref[] = [];
  const { blocks, lost } = htmlBlocks(readDom(html), refs);
  const heading = blocks.find((b) => b.type === 'heading');
  const title =
    doc.title.replace(/\s+/g, ' ').trim() ||
    (heading?.content ?? [])
      .map((n) => n.text ?? '')
      .join('')
      .trim() ||
    stemOf(name);
  return {
    title,
    blocks,
    refs,
    tags: [],
    createdAt: null,
    updatedAt: null,
    url: null,
    clip: false,
    pinned: false,
    trashed: false,
    troubles: lost ? ['no-picture'] : [],
  };
}

/** Every address of the page written whole, so that what is kept of it still leads there. */
function whole(doc: Document, url: string): void {
  let base = url;
  try {
    base = new URL(doc.querySelector('base[href]')?.getAttribute('href') ?? '', url).href;
  } catch {
    // A base that is no address is no base.
  }
  for (const name of ['src', 'href', 'data-src'])
    for (const el of doc.querySelectorAll(`[${name}]`)) {
      let to: URL | null = null;
      try {
        to = new URL(el.getAttribute(name)!, base);
      } catch {
        // No address at all.
      }
      if (to && /^(https?|mailto):$/.test(to.protocol)) el.setAttribute(name, to.href);
      else el.removeAttribute(name);
    }
}

const lettersOf = (blocks: DocNode[]): number =>
  blocks.reduce((n, b) => n + (b.text?.length ?? 0) + lettersOf(b.content ?? []), 0);

function readWeb(html: string, url: string): PageRead {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const scripted = doc.querySelector('script, noscript') !== null;
  whole(doc, url);
  // The article as the elements themselves, not written out again.
  const made = new Readability<Element>(doc.cloneNode(true) as Document, {
    serializer: (node) => node as Element,
  }).parse();
  const read = (part: Element) => fits(schema, htmlBlocks(treeOf(part), []).blocks).blocks;
  let blocks = made?.content ? read(made.content) : [];
  // A page that is a list or a table, not an article: all that is shown on it.
  if (lettersOf(blocks) < 200) {
    for (const gone of doc.querySelectorAll('nav, header, footer, aside, form, [aria-hidden="true"]')) gone.remove();
    const all = read(doc.body);
    if (lettersOf(all) > 2 * lettersOf(blocks)) blocks = all;
  }
  const title = (made?.title || doc.title).replace(/\s+/g, ' ').trim() || new URL(url).hostname;
  return { title, blocks, letters: lettersOf(blocks), scripted };
}

const calls: ReadPageCalls = {
  file: async (job, kind, name) => {
    const text = await words(job);
    const parse = readDom;
    const got =
      kind === 'markdown'
        ? readMarkdown(text, name, parse)
        : kind === 'text'
          ? readText(text, name)
          : readHtmlFile(text, name);
    const { blocks, plain } = fits(schema, got.blocks);
    return { ...got, blocks, plain };
  },
  note: async (job): Promise<NoteText> => {
    const refs: Ref[] = [];
    const got = enmlBlocks(await words(job), readDom, refs);
    const { blocks, plain } = fits(schema, got.blocks);
    return { blocks, refs, lost: got.lost, locked: got.locked, plain };
  },
  web: async (job, url) => readWeb(await words(job), url),
};

Object.assign(window, { readPage: calls });
