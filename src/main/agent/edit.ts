/* The actions that change a note's words: new notes, blocks written anew from Markdown, and words changed where they
   stand. Nothing is written over that Markdown cannot give back as it was (`shared/agent/survives.ts`). */

import { randomUUID } from 'node:crypto';
import { withHeadingIds } from '../../editor/openDoc';
import { fits } from '../../shared/import/fits';
import { cleanText, readAppMarkdown, type Refs } from '../../shared/agent/read';
import { carried, lostBy, refsOf } from '../../shared/agent/survives';
import { FORMATS, markWords, replaceWords, type Format } from '../../shared/agent/words';
import { WITH_ID } from '../../shared/doc/ids';
import type { DocMark, DocNode, NoteDoc } from '../../shared/doc/types';
import { isSafeUrl } from '../../shared/legacy/tags';
import { tagName } from '../../shared/text/tagName';
import type { Note } from '../library/library';
import {
  beside,
  blockIds,
  blockKey,
  freshIds,
  keepIds,
  newWebAddresses,
  noteOf,
  notebookOf,
  oneLine,
  sameDoc,
  short,
  theSchema,
} from './content';
import { Refusal, type Action, type Deps, type Input, type Plan, type Who } from './types';

const id = { type: 'string' as const, minLength: 1, maxLength: 100 };
const rev = { type: 'integer' as const, minimum: 0, maximum: Number.MAX_SAFE_INTEGER, description: 'The "rev" that read_note gave.' }; // prettier-ignore
const block = { type: 'string' as const, minLength: 1, maxLength: 100, description: 'The "block" id that read_note gave.' }; // prettier-ignore
const quoted = { type: 'string' as const, minLength: 1, maxLength: 2000, description: 'Words of that block as they read, without Markdown signs.' }; // prettier-ignore
const nth = { type: 'integer' as const, minimum: 1, maximum: 10_000, description: 'Which one, where the words stand more than once.' }; // prettier-ignore
export const MARKDOWN_MOST = 100_000;
const EDIT_MOST = 40_000;
const BLOCKS_MOST = 50;

/** Said with every action that takes Markdown. */
const MARKDOWN = 'Markdown: # headings, lists, - [ ] to-dos, > quotes, > [!tip] notes (note, tip, warning, question), tables with a head row, `code`, ``` blocks, ***, [[title of a note]], <details><summary>question</summary> answer</details> for a hidden answer, and <u>, <mark data-color="green">, <sup>, <sub>, <span style="color:red" data-size="20">. No other HTML.'; // prettier-ignore

/** The note a change is made of: it is there, not in the trash, and still the one that was read. Its headings have their
    ids, which the change then writes with it: a link to one of them goes on leading there. */
export function fresh(deps: Deps, noteId: unknown, seen: unknown): Note {
  const note = noteOf(deps.library(), noteId);
  if (note.trashedAt !== null) throw new Refusal('That note is in the trash. Restore it first.');
  if (note.rev !== seen) throw new Refusal('Read the note again: it was changed since you read it.');
  return { ...note, doc: withHeadingIds(note.doc) };
}

const indexOf = (ids: string[], asked: unknown): number => {
  const at = ids.indexOf(String(asked));
  if (at < 0) throw new Refusal('There is no block with that id. Read the note again.');
  return at;
};

const refsFor = (deps: Deps, noteId: string, doc: NoteDoc): Refs => {
  const files = new Set<string>();
  const comments = new Set(
    deps
      .library()
      .comments(noteId)
      .map((c) => c.id),
  );
  const own = refsOf(doc, { files, comments, notes: new Set() });
  return {
    files: own.files,
    comments,
    noteTitle: (n) => deps.library().titles([n])[0]?.name ?? null,
    noteByTitle: (t) => deps.library().noteByTitle(t),
  };
};

/** Markdown from the app as blocks that the editor takes as they are. */
function blocksOf(markdown: string, refs: Refs): DocNode[] {
  const read = readAppMarkdown(markdown, refs);
  const { blocks, plain } = fits(theSchema(), read);
  if (plain) throw new Refusal('Part of that Markdown has no place in a note, such as a picture in the line seen of a hidden answer. Nothing was written.'); // prettier-ignore
  return blocks;
}

/** A change of words as a plan: `next` holds what is to be written. */
function textPlan(deps: Deps, who: Who, action: string, note: Note, next: NoteDoc, what: string, extra: { comment?: { id: string; quote: string; text: string }; result?: () => Record<string, unknown> } = {}): Plan {
  if (sameDoc(next, note.doc)) throw new Refusal('That changes nothing: the note says so already.');
  return {
    kind: 'text',
    rev: note.rev,
    base: note.doc,
    next,
    commit: (doc) => {
      const done = deps.library().aiText(who, action, note.id, note.rev, { doc }, what, extra.comment, beside(doc, next));
      return { rev: done.rev, result: { change: done.change, note: note.id, rev: done.rev, ...extra.result?.() } };
    },
  };
} // prettier-ignore

interface Edit {
  do: 'replace' | 'before' | 'after' | 'remove';
  block: string;
  markdown?: string;
}

/** The names of the pictures, files, links and comments in these blocks. */
const holds = (blocks: DocNode[]): Set<string> => {
  const all = { files: new Set<string>(), comments: new Set<string>(), notes: new Set<string>() };
  blocks.forEach((b) => refsOf(b, all));
  return new Set([...all.files, ...all.comments, ...all.notes]);
};

function editPlan(deps: Deps, who: Who, input: Input): Plan {
  const note = fresh(deps, input.note, input.rev);
  const edits = input.edits as Edit[];
  const doc = note.doc;
  const ids = blockIds(doc);
  const refs = refsFor(deps, note.id, doc);
  const before = new Map<number, DocNode[]>();
  const after = new Map<number, DocNode[]>();
  const put = new Map<number, DocNode[]>(); // [] where taken out
  const replaced: DocNode[] = [];
  const written: DocNode[] = [];
  let count = 0;
  for (const edit of edits) {
    const at = indexOf(ids, edit.block);
    const old = doc.content[at]!;
    if (edit.do !== 'remove' && edit.markdown === undefined) throw new Refusal(`"${edit.do}" needs "markdown".`);
    if (edit.do === 'remove' || edit.do === 'replace') {
      if (put.has(at)) throw new Refusal('One block is written anew or taken out twice.');
      if (edit.do === 'remove') {
        if (edit.markdown !== undefined) throw new Refusal('"remove" takes no "markdown".');
        put.set(at, []);
        count += 1;
        continue;
      }
      const lost = lostBy(old, theSchema());
      if (lost) throw new Refusal(`The block "${edit.block}" cannot be written anew: it holds ${lost}, which Markdown cannot keep. Change its words in place with replace_words or format_text, or take it out with "remove".`); // prettier-ignore
      const blocks = freshIds(blocksOf(edit.markdown!, refs));
      if (!blocks.length) throw new Refusal('To take a block out, use "remove".');
      // It keeps its own id, also as another kind of block, and what Markdown leaves out on purpose.
      const [first, ...rest] = blocks;
      let kept = keepIds(old, first!);
      const bid = old.attrs?.bid ?? (ids[at]!.startsWith('~') ? undefined : ids[at]);
      if (bid && WITH_ID.includes(kept.type)) kept = { ...kept, attrs: { ...kept.attrs, bid } };
      if (first!.type === 'heading' && old.attrs?.folded) kept = { ...kept, attrs: { ...kept.attrs, folded: true } };
      put.set(at, [kept, ...rest]);
      replaced.push(carried(old));
      written.push(...blocks);
      count += blocks.length;
      continue;
    }
    const blocks = freshIds(blocksOf(edit.markdown!, refs));
    const into = edit.do === 'before' ? before : after;
    into.set(at, [...(into.get(at) ?? []), ...blocks]);
    written.push(...blocks);
    count += blocks.length;
  }
  if (count > BLOCKS_MOST) throw new Refusal(`At most ${BLOCKS_MOST} blocks are written or taken out in one call.`);
  // What the blocks written over held must still be somewhere: a picture, a file, a link, a comment on words.
  const gone = [...holds(replaced)].filter((x) => !holds(written).has(x));
  if (gone.length) throw new Refusal('The new Markdown must keep every picture, file, link to a note and comment of what it replaces (as read_note showed them). To take them out, remove the block.'); // prettier-ignore
  const content = doc.content.flatMap((b, i) => [...(before.get(i) ?? []), ...(put.get(i) ?? [b]), ...(after.get(i) ?? [])]); // prettier-ignore
  const next: NoteDoc = { ...doc, content: content.length ? content : [{ type: 'paragraph' }] };
  const refused = deps.noWebPictures(who, newWebAddresses(doc, next));
  if (refused) throw new Refusal(refused);
  const what = count === 1 ? 'Changed a block' : `Changed ${count} blocks`;
  return textPlan(deps, who, 'edit_note', note, next, what, {
    result: () => ({ blocks: written.map((b) => b.attrs?.bid).filter(Boolean) }),
  });
}

/** One block changed in place, by words quoted from it. */
function inPlace(deps: Deps, who: Who, action: string, input: Input, what: string, change: (old: DocNode) => DocNode, comment?: { id: string; quote: string; text: string }): Plan {
  const note = fresh(deps, input.note, input.rev);
  const at = indexOf(blockIds(note.doc), input.block);
  const old = note.doc.content[at]!;
  const changed = change(old);
  if (blockKey(changed) === blockKey(old)) throw new Refusal('That changes nothing: the note says so already.');
  const next: NoteDoc = { ...note.doc, content: note.doc.content.map((b, i) => (i === at ? changed : b)) };
  return textPlan(deps, who, action, note, next, what, { comment, result: () => (comment ? { comment: comment.id } : {}) }); // prettier-ignore
} // prettier-ignore

function markOf(input: Input): DocMark {
  const type = input.format as Format;
  if (type === 'highlight') return { type, attrs: { color: String(input.colour ?? 'yellow') } };
  if (type !== 'link') return { type, ...(type === 'underline' ? { attrs: { color: null } } : {}) };
  const href = String(input.link ?? '').trim();
  if (!input.off && !isSafeUrl(href)) throw new Refusal('A link needs "link": an address beginning with https://, http:// or mailto:.'); // prettier-ignore
  return { type, attrs: { href } };
}

export function editActions(deps: Deps): Action[] {
  const lib = () => deps.library();
  const action = (name: string, words: string, properties: Record<string, object>, required: string[], run: Action['run'], destroys = true): Action => ({
    name,
    words,
    input: { type: 'object', properties: properties as never, required, additionalProperties: false },
    reads: false,
    destroys,
    run,
  }); // prettier-ignore
  const onNote = (plan: (who: Who, input: Input) => Plan): Action['run'] => async (who, input) => ({
    result: await deps.change(who, String(input.note), () => plan(who, input)),
  }); // prettier-ignore

  return [
    action(
      'make_note',
      `Makes a new note. Example: {"title": "Money bills", "notebook": "Polity", "tags": ["polity"], "markdown": "## Article 110\\n- …"}. ${MARKDOWN} It changes no other note.`,
      {
        title: { type: 'string', maxLength: 300 },
        markdown: { type: 'string', maxLength: MARKDOWN_MOST },
        notebook: { type: 'string', maxLength: 200, description: 'A name or an id; without it, the Inbox.' },
        tags: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 100 } },
      },
      [],
      async (who, input) => {
        deps.mayMake(who);
        const notebookId = input.notebook ? notebookOf(lib(), String(input.notebook)).id : 'inbox';
        const title = input.title ? oneLine(String(input.title), 'A title') : '';
        const tags = ((input.tags as string[] | undefined) ?? []).map((t) => tagName(oneLine(t, 'A tag'))).filter(Boolean); // prettier-ignore
        const none: Refs = { files: new Set(), comments: new Set(), noteTitle: (n) => lib().titles([n])[0]?.name ?? null, noteByTitle: (t) => lib().noteByTitle(t) }; // prettier-ignore
        const blocks = input.markdown ? freshIds(blocksOf(String(input.markdown), none)) : [];
        const doc: NoteDoc = { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] };
        const refused = deps.noWebPictures(who, newWebAddresses({ type: 'doc', content: [] }, doc));
        if (refused) throw new Refusal(refused);
        const made = lib().aiMake(who, { notebookId, title, doc, tags }, 'Made this note');
        deps.wrote(made.note);
        return { result: { change: made.change, note: made.note, rev: made.rev } };
      },
      false,
    ),
    action(
      'make_notebook',
      'Makes a new notebook, in a space if one is named. Example: {"name": "Economy"}. It does not rename or remove notebooks.',
      { name: { type: 'string', minLength: 1, maxLength: 200 }, space: { type: 'string', maxLength: 200 } },
      ['name'],
      async (who, input) => {
        const name = oneLine(String(input.name), 'A name');
        if (!name) throw new Refusal('The name is empty.');
        const same = lib()
          .notebooks()
          .find((b) => b.name.trim().toLowerCase() === name.toLowerCase());
        if (same) throw new Refusal(`There is a notebook of that name already (id ${same.id}).`);
        const space = input.space ? lib().spaces().find((s) => s.name.toLowerCase() === String(input.space).trim().toLowerCase() || s.id === input.space) : undefined; // prettier-ignore
        if (input.space && !space) throw new Refusal('There is no space of that name.');
        const made = lib().aiNotebook(who, name, space?.id ?? null, `Made the notebook “${short(name, 80)}”`);
        deps.wrote(null);
        return { result: { change: made.change, notebook: made.notebook } };
      },
      false,
    ),
    action(
      'edit_note',
      `Changes a note's blocks: "replace" writes a block anew from Markdown, "before" and "after" put new blocks beside it, "remove" takes it out. Give the "rev" from read_note; at most ${BLOCKS_MOST} blocks a call. Example: {"note": "…", "rev": 4, "edits": [{"do": "after", "block": "k3f9", "markdown": "A new line."}]}. A block can be written anew only if Markdown can hold all it has; else use replace_words or format_text, which keep every mark. It changes no other block, and no other note. ${MARKDOWN}`,
      {
        note: id,
        rev,
        edits: {
          type: 'array',
          minItems: 1,
          maxItems: BLOCKS_MOST,
          items: {
            type: 'object',
            properties: {
              do: { type: 'string', enum: ['replace', 'before', 'after', 'remove'] },
              block,
              markdown: { type: 'string', maxLength: EDIT_MOST },
            },
            required: ['do', 'block'],
            additionalProperties: false,
          },
        },
      },
      ['note', 'rev', 'edits'],
      onNote((who, input) => editPlan(deps, who, input)),
    ),
    action(
      'replace_words',
      'Replaces words quoted from one block, where they stand; every mark around them stays. Example: {"note": "…", "rev": 4, "block": "k3f9", "words": "1950", "with": "1949"}. It changes one place (give "nth" if the words stand more than once), in one line only.',
      { note: id, rev, block, words: quoted, with: { type: 'string', maxLength: 5000 }, nth },
      ['note', 'rev', 'block', 'words', 'with'],
      onNote((who, input) => {
        const next = cleanText(String(input.with));
        return inPlace(deps, who, 'replace_words', input, 'Changed words', (old) => replaceWords(old, String(input.words), next, input.nth as number | undefined)); // prettier-ignore
      }),
    ),
    action(
      'format_text',
      'Marks words quoted from one block: bold, italic, underline, strike, highlight (with "colour"), superscript, subscript, code or link (with "link"); "off": true takes it off. Example: {"note": "…", "rev": 4, "block": "k3f9", "words": "Money Bill", "format": "highlight", "colour": "green"}. It changes no words.',
      {
        note: id,
        rev,
        block,
        words: quoted,
        nth,
        format: { type: 'string', enum: [...FORMATS] },
        colour: { type: 'string', enum: ['yellow', 'green', 'blue', 'pink', 'orange'] },
        link: { type: 'string', maxLength: 2000 },
        off: { type: 'boolean' },
      },
      ['note', 'rev', 'block', 'words', 'format'],
      onNote((who, input) => {
        const mark = markOf(input);
        const off = input.off === true;
        return inPlace(deps, who, 'format_text', input, off ? 'Took formatting off' : 'Formatted words', (old) =>
          markWords(old, { words: String(input.words), nth: input.nth as number | undefined, mark, off }, theSchema()),
        );
      }),
    ),
    action(
      'add_comment',
      'Puts a comment on words quoted from one block; it begins with your name. Example: {"note": "…", "rev": 4, "block": "k3f9", "words": "fourteen days", "text": "Check: Article 109."}. It changes no words.',
      { note: id, rev, block, words: quoted, nth, text: { type: 'string', minLength: 1, maxLength: 5000 } },
      ['note', 'rev', 'block', 'words', 'text'],
      onNote((who, input) => {
        const said = cleanText(String(input.text)).trim();
        if (!said) throw new Refusal('The comment is empty.');
        const text = said.startsWith(`${who.name}: `) ? said : `${who.name}: ${said}`;
        const comment = { id: randomUUID(), quote: String(input.words), text };
        const mark: DocMark = { type: 'comment', attrs: { id: comment.id } };
        return inPlace(deps, who, 'add_comment', input, 'Added a comment', (old) => markWords(old, { words: comment.quote, nth: input.nth as number | undefined, mark }, theSchema()), comment); // prettier-ignore
      }),
      false,
    ),
  ];
}
